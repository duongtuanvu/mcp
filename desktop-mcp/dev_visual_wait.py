"""Add bounded screenshot OCR fallback to WaitFor when UI Automation has no node."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import win32gui

from mcp.types import ToolAnnotations
from windows_mcp.desktop import screenshot as screenshot_capture
from windows_mcp.infrastructure import with_analytics
from windows_mcp.tools import _window_identity as identity
from windows_mcp.tools import input as input_tools
import windows_mcp.uia as uia


_OCR_SCRIPT = Path(__file__).with_name("visual-ocr.ps1")
_MIN_TEXT_CONTRAST = 160


def _text_contrast(image, words: list[dict]) -> int:
    boxes = [
        (int(word["x"]), int(word["y"]),
         int(word["x"] + word["width"]), int(word["y"] + word["height"]))
        for word in words if word.get("width", 0) > 0 and word.get("height", 0) > 0
    ]
    if not boxes:
        return 0
    left = max(0, min(box[0] for box in boxes))
    top = max(0, min(box[1] for box in boxes))
    right = min(image.width, max(box[2] for box in boxes))
    bottom = min(image.height, max(box[3] for box in boxes))
    if right <= left or bottom <= top:
        return 0
    pixels = sorted(image.convert("L").crop((left, top, right, bottom)).get_flattened_data())
    if not pixels:
        return 0
    return pixels[int(len(pixels) * 0.9)] - pixels[int(len(pixels) * 0.1)]


def _ocr_lines(image, *, timeout: float) -> list[dict]:
    fd, path = tempfile.mkstemp(prefix="mcp-visual-wait-", suffix=".png")
    os.close(fd)
    try:
        image.save(path)
        completed = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy",
             "Bypass", "-File", str(_OCR_SCRIPT), "-ImagePath", path],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=timeout, check=False,
        )
        if completed.returncode != 0:
            raise RuntimeError(completed.stderr.strip()[-400:] or "Windows OCR failed")
        result = json.loads(completed.stdout)
        return result if isinstance(result, list) else [result]
    finally:
        Path(path).unlink(missing_ok=True)


def _visual_match(condition: str, text: str, window_name: str | None,
                  *, timeout: float) -> tuple[bool, str]:
    before = identity.foreground_info()
    if not before or before.get("minimized"):
        return False, "no active window for visual OCR"
    if window_name and window_name.casefold() not in before["title"].casefold():
        return False, f"active window was {before['title']!r}"
    left, top, right, bottom = win32gui.GetWindowRect(before["hwnd"])
    virtual_left, virtual_top, virtual_right, virtual_bottom = uia.GetVirtualScreenRect()
    left, top = max(left, virtual_left), max(top, virtual_top)
    right, bottom = min(right, virtual_right), min(bottom, virtual_bottom)
    if right <= left or bottom <= top:
        return False, "active window was outside the visible desktop"
    image, _ = screenshot_capture.capture(uia.Rect(left, top, right, bottom))
    image.thumbnail((2048, 2048))
    lines = _ocr_lines(image, timeout=max(0.5, min(3.0, timeout)))
    after = identity.foreground_info()
    if not after or (before["pid"], before["hwnd"]) != (after["pid"], after["hwnd"]):
        return False, "foreground changed during visual OCR"
    for line in lines:
        if text.casefold() not in str(line.get("text", "")).casefold():
            continue
        if condition == "text_exists":
            return True, f"visual OCR found text {text!r}"
        contrast = _text_contrast(image, line.get("words", []))
        if contrast >= _MIN_TEXT_CONTRAST:
            return True, f"visual OCR found enabled-looking text {text!r} (contrast {contrast})"
        return False, f"visual OCR found {text!r}, but it still looks disabled (contrast {contrast})"
    return False, f"visual OCR did not find {text!r}"


def wait_for(desktop, condition: str, text: str | None = None,
             window_name: str | None = None, timeout: float = 10.0,
             interval: float = 0.25, use_dom: bool | str = False) -> str:
    normalized = input_tools._validate_wait_for_args(condition, text, window_name, timeout, interval)
    use_dom_bool = input_tools._as_bool(use_dom, "use_dom")
    started_at = time.monotonic()
    deadline = started_at + timeout
    attempts = 0
    visual_confirmations = 0
    last_detail = "condition was not evaluated"
    last_visual_detail = None
    visual_unavailable = False

    while True:
        attempts += 1
        state = desktop.get_state(
            use_vision=False, use_dom=use_dom_bool, use_ui_tree=True,
            use_annotation=False,
        )
        matched, last_detail = input_tools._matches_wait_condition(
            desktop_state=state, condition=normalized, text=text,
            window_name=window_name,
        )
        if matched:
            elapsed = time.monotonic() - started_at
            return (f"WaitFor condition '{normalized}' satisfied via UIA after "
                    f"{elapsed:.2f}s and {attempts} attempt(s): {last_detail}.")

        if normalized == "active_window":
            foreground = identity.foreground_info()
            expected = window_name or text
            if (foreground and not foreground.get("minimized") and expected
                    and expected.casefold() in foreground.get("title", "").casefold()):
                elapsed = time.monotonic() - started_at
                return (f"WaitFor condition '{normalized}' satisfied via Windows foreground "
                        f"after {elapsed:.2f}s and {attempts} attempt(s): "
                        f"PID {foreground['pid']}/HWND {foreground['hwnd']} "
                        f"matched {foreground['title']!r}.")

        remaining = deadline - time.monotonic()
        if (remaining > 0.5 and not visual_unavailable and not use_dom_bool and text
                and normalized in {"text_exists", "element_enabled"}):
            try:
                visual_match, visual_detail = _visual_match(
                    normalized, text, window_name, timeout=remaining,
                )
                last_detail = visual_detail
                last_visual_detail = visual_detail
                visual_confirmations = visual_confirmations + 1 if visual_match else 0
                required = 2 if normalized == "element_enabled" else 1
                if visual_confirmations >= required:
                    elapsed = time.monotonic() - started_at
                    return (f"WaitFor condition '{normalized}' satisfied via visual OCR after "
                            f"{elapsed:.2f}s and {attempts} attempt(s): {last_detail}.")
            except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as error:
                visual_unavailable = True
                last_detail = f"visual OCR unavailable: {error}"
                last_visual_detail = last_detail

        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(
                f"Timed out after {timeout:.2f}s waiting for '{normalized}': "
                f"{last_visual_detail or last_detail}."
            )
        time.sleep(min(interval, remaining))


class _WithoutOriginalWaitFor:
    def __init__(self, mcp):
        self._mcp = mcp

    def tool(self, *args, **kwargs):
        if kwargs.get("name") == "WaitFor":
            return lambda fn: fn
        return self._mcp.tool(*args, **kwargs)

    def __getattr__(self, name):
        return getattr(self._mcp, name)


def install() -> None:
    original = input_tools.register
    if getattr(original, "_dev_visual_wait", False) is True:
        return

    def register(mcp, *, get_desktop, get_analytics):
        original(_WithoutOriginalWaitFor(mcp), get_desktop=get_desktop,
                 get_analytics=get_analytics)

        @mcp.tool(
            name="WaitFor",
            description=(
                "Wait for text, an active window, or an enabled element. Uses UIA first "
                "and the Windows foreground HWND for active_window; "
                "when UIA cannot see text or an enabled element, polls local screenshot OCR "
                "of the foreground window. Visual enabled detection is conservative and "
                "must be confirmed by a fresh Observe before acting."
            ),
            annotations=ToolAnnotations(
                title="WaitFor", readOnlyHint=True, destructiveHint=False,
                idempotentHint=True, openWorldHint=False,
            ),
        )
        @with_analytics(get_analytics(), "WaitFor-Tool")
        def wait_for_tool(condition: str, text: str | None = None,
                          window_name: str | None = None, timeout: float = 10.0,
                          interval: float = 0.25, use_dom: bool | str = False):
            return wait_for(get_desktop(), condition, text, window_name,
                            timeout, interval, use_dom)

    register._dev_visual_wait = True
    input_tools.register = register
