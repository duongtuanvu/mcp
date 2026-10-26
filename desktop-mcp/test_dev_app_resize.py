"""Regression tests for the App.resize pywin32 compatibility shim."""

import types
import unittest
from unittest.mock import patch

import dev_app_resize
from windows_mcp.tools import app as app_tools


class AppResizeCompatibilityTests(unittest.TestCase):
    def test_adds_missing_is_zoomed_using_window_placement(self):
        fake_gui = types.SimpleNamespace(GetWindowPlacement=lambda hwnd: (0, 3 if hwnd == 10 else 1))
        with patch.object(app_tools, "win32gui", fake_gui):
            dev_app_resize.install()
            self.assertTrue(fake_gui.IsZoomed(10))
            self.assertFalse(fake_gui.IsZoomed(20))

    def test_preserves_existing_is_zoomed(self):
        original = lambda hwnd: True
        fake_gui = types.SimpleNamespace(IsZoomed=original)
        with patch.object(app_tools, "win32gui", fake_gui):
            dev_app_resize.install()
            self.assertIs(fake_gui.IsZoomed, original)


if __name__ == "__main__":
    unittest.main()
