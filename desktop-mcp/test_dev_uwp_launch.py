"""Regression tests for Settings launch identity on a UWP frame host."""

import unittest
from unittest.mock import Mock, patch

import dev_uwp_launch
from windows_mcp.tools import app as app_tools


class UwpLaunchTests(unittest.TestCase):
    def setUp(self):
        self.original = app_tools._resolve_launched

    def tearDown(self):
        app_tools._resolve_launched = self.original

    def test_verifies_visible_foreground_settings_frame(self):
        app_tools._resolve_launched = Mock(side_effect=ValueError("No matching application window"))
        frame = {"hwnd": 100, "pid": 20, "process": "ApplicationFrameHost.exe",
                 "title": "Settings", "visible": True, "minimized": False}
        with (patch.object(app_tools, "foreground_info", return_value=frame),
              patch.object(dev_uwp_launch, "is_cloaked", return_value=False)):
            dev_uwp_launch.install()
            self.assertIs(app_tools._resolve_launched("Settings", None, set()), frame)

    def test_rejects_unrelated_or_cloaked_foreground(self):
        app_tools._resolve_launched = Mock(side_effect=ValueError("No matching application window"))
        frame = {"hwnd": 100, "pid": 20, "process": "ApplicationFrameHost.exe",
                 "title": "Settings", "visible": True, "minimized": False}
        with (patch.object(app_tools, "foreground_info", return_value=frame),
              patch.object(dev_uwp_launch, "is_cloaked", return_value=True)):
            dev_uwp_launch.install()
            with self.assertRaisesRegex(ValueError, "No matching"):
                app_tools._resolve_launched("Settings", None, set())
        with (patch.object(app_tools, "foreground_info", return_value=frame),
              patch.object(dev_uwp_launch, "is_cloaked", return_value=False)):
            with self.assertRaisesRegex(ValueError, "No matching"):
                app_tools._resolve_launched("Calculator", None, set())

    def test_preserves_normal_launch_identity(self):
        expected = {"hwnd": 7, "pid": 4}
        app_tools._resolve_launched = Mock(return_value=expected)
        dev_uwp_launch.install()
        self.assertIs(app_tools._resolve_launched("Excel", 4, set()), expected)


if __name__ == "__main__":
    unittest.main()
