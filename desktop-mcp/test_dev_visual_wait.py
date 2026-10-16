"""Regression tests for WaitFor screenshot OCR fallback."""

import asyncio
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from fastmcp import FastMCP

import dev_visual_wait
from windows_mcp.tools import input as input_tools


def state(active_name="MCP Dev Slow UI Probe"):
    return SimpleNamespace(
        active_window=SimpleNamespace(name=active_name),
        windows=[],
        tree_state=SimpleNamespace(
            interactive_nodes=[], scrollable_nodes=[], dom_informative_nodes=[]
        ),
    )


class VisualWaitTests(unittest.TestCase):
    def test_uia_match_does_not_capture_screenshot(self):
        desktop = Mock()
        desktop.get_state.return_value = state("Settings")
        with patch.object(dev_visual_wait, "_visual_match") as visual:
            result = dev_visual_wait.wait_for(
                desktop, "active_window", window_name="Settings", timeout=1
            )
        self.assertIn("via UIA", result)
        visual.assert_not_called()

    def test_active_window_uses_foreground_when_uia_omits_shell(self):
        desktop = Mock()
        desktop.get_state.return_value = state("")
        foreground = {"pid": 42, "hwnd": 100, "title": "Program Manager", "minimized": False}
        with (patch.object(dev_visual_wait.identity, "foreground_info", return_value=foreground),
              patch.object(dev_visual_wait, "_visual_match") as visual):
            result = dev_visual_wait.wait_for(
                desktop, "active_window", window_name="Program Manager", timeout=1
            )
        self.assertIn("via Windows foreground", result)
        self.assertIn("PID 42/HWND 100", result)
        visual.assert_not_called()

    def test_active_window_does_not_match_background_window(self):
        desktop = Mock()
        desktop.get_state.return_value = state("")
        foreground = {"pid": 42, "hwnd": 100, "title": "Other app", "minimized": False}
        with patch.object(dev_visual_wait.identity, "foreground_info", return_value=foreground):
            with self.assertRaises(TimeoutError):
                dev_visual_wait.wait_for(
                    desktop, "active_window", window_name="Program Manager",
                    timeout=0.05, interval=0.01,
                )

    def test_visual_enabled_waits_until_two_ready_frames(self):
        desktop = Mock()
        desktop.get_state.return_value = state()
        with (patch.object(dev_visual_wait, "_visual_match", side_effect=[
                  (False, "disabled"), (True, "enabled"), (True, "enabled")
              ]) as visual,
              patch.object(dev_visual_wait.time, "sleep")):
            result = dev_visual_wait.wait_for(
                desktop, "element_enabled", text="Run action", timeout=2
            )
        self.assertIn("via visual OCR", result)
        self.assertEqual(visual.call_count, 3)

    def test_disabled_visual_text_does_not_satisfy_enabled(self):
        desktop = Mock()
        desktop.get_state.return_value = state()
        with patch.object(dev_visual_wait, "_visual_match", return_value=(False, "still disabled")):
            with self.assertRaisesRegex(TimeoutError, "still disabled"):
                dev_visual_wait.wait_for(
                    desktop, "element_enabled", text="Run action",
                    timeout=0.65, interval=0.05,
                )

    def test_registers_one_waitfor_with_visual_description(self):
        original = input_tools.register
        try:
            dev_visual_wait.install()
            mcp = FastMCP("visual-wait-test")
            input_tools.register(mcp, get_desktop=lambda: None, get_analytics=lambda: None)
            tools = asyncio.run(mcp.list_tools())
            matches = [tool for tool in tools if tool.name == "WaitFor"]
            self.assertEqual(len(matches), 1)
            self.assertIn("OCR", matches[0].description)
        finally:
            input_tools.register = original


if __name__ == "__main__":
    unittest.main()
