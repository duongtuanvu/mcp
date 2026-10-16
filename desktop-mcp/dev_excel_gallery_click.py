"""Use UI Automation for Excel gallery choices that ignore injected mouse clicks.

Excel's NetUI color gallery exposes each swatch as an invokable ListItem.
On this desktop, injected clicks move the hover/focus to the swatch but do not
commit it. Invoke the exact item under the requested point instead. All other
clicks continue through the installed provider's ordinary mouse path.
"""

from windows_mcp.desktop.service import Desktop
from windows_mcp.tools._window_identity import foreground_info
from windows_mcp.uia import ControlFromPoint


def _gallery_item_at(x: int, y: int, foreground: dict | None):
    if not foreground or foreground.get("process", "").casefold() != "excel.exe":
        return None

    control = ControlFromPoint(x, y)
    for _ in range(6):
        if control is None or control.ProcessId != foreground["pid"]:
            return None
        if control.ClassName == "NetUIGalleryCategoryContainer":
            for child in control.GetChildren():
                if (child.ProcessId == foreground["pid"]
                        and child.ControlTypeName == "ListItemControl"
                        and child.BoundingRectangle.contains(x, y)):
                    return child
            return None
        control = control.GetParentControl()
    return None


def install() -> None:
    original = Desktop.click
    if getattr(original, "_dev_excel_gallery_click", False):
        return

    def click(self, loc, button="left", clicks=1):
        if button == "left" and clicks == 1:
            x, y = loc
            try:
                item = _gallery_item_at(x, y, foreground_info())
            except Exception:
                # A transient UIA read must not disable ordinary mouse clicks.
                item = None
            if item is not None:
                try:
                    pattern = item.GetInvokePattern()
                except Exception:
                    pattern = None
                if pattern is not None:
                    if not pattern.Invoke(waitTime=0.05):
                        raise RuntimeError("Excel gallery item Invoke returned false")
                    return
        return original(self, loc, button=button, clicks=clicks)

    click._dev_excel_gallery_click = True
    Desktop.click = click
