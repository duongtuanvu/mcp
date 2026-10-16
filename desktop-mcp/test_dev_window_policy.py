"""Regression tests for development provider window selection."""

import unittest
from unittest.mock import Mock, patch

import dev_window_policy
from windows_mcp.tools import _snapshot_helpers, _window_identity, app


class WindowPolicyTests(unittest.TestCase):
    def setUp(self):
        self.original = {
            (module, name): getattr(module, name)
            for module, names in (
                (_window_identity, ("window_info", "list_windows", "resolve_window", "focus_window")),
                (app, ("list_windows", "resolve_window", "focus_window")),
                (_snapshot_helpers, ("list_windows",)),
            )
            for name in names
        }

    def tearDown(self):
        for (module, name), value in self.original.items():
            setattr(module, name, value)

    def test_cloaked_windows_are_hidden_and_explicit_switch_explains_failure(self):
        def info(hwnd):
            return {"hwnd": hwnd, "pid": hwnd, "process": "app.exe", "title": "App"}

        _window_identity.window_info = info
        _window_identity.list_windows = lambda: [
            _window_identity.window_info(hwnd) for hwnd in (10, 20)
        ]
        with patch.object(dev_window_policy, "is_cloaked", side_effect=lambda hwnd: hwnd == 10):
            dev_window_policy.install()
            self.assertEqual([x["hwnd"] for x in app.list_windows()], [20])
            self.assertEqual([x["hwnd"] for x in _snapshot_helpers.list_windows()], [20])
            with self.assertRaisesRegex(ValueError, "cloaked by Windows"):
                app.resolve_window(hwnd=10)

    def test_focus_rejects_window_that_cloaks_after_discovery(self):
        _window_identity.window_info = lambda hwnd: {
            "hwnd": hwnd, "pid": 7, "process": "app.exe", "title": "App"
        }
        _window_identity.focus_window = lambda desktop, target, attempts=4: target
        with patch.object(dev_window_policy, "is_cloaked", return_value=True):
            dev_window_policy.install()
            with self.assertRaisesRegex(ValueError, "became cloaked"):
                app.focus_window(None, {"hwnd": 10, "pid": 7})

    def test_focus_retries_after_settings_releases_foreground(self):
        target = {"hwnd": 10, "pid": 7, "process": "explorer.exe", "title": "Downloads"}
        _window_identity.window_info = lambda hwnd: target
        success = {**target, "keyboardFocusVerified": True}
        first_focus = Mock(side_effect=[None, success])
        _window_identity.focus_window = first_focus
        settings = {"hwnd": 20, "pid": 8, "process": "ApplicationFrameHost.exe", "title": "Settings"}
        with (patch.object(dev_window_policy, "is_cloaked", return_value=False),
              patch.object(_window_identity, "foreground_info", return_value=settings)):
            dev_window_policy.install()
            desktop = Mock()
            self.assertIs(app.focus_window(desktop, target), success)
            desktop.shortcut.assert_called_once_with("alt")
            self.assertEqual(first_focus.call_count, 2)

    def test_focus_does_not_send_alt_for_other_foreground(self):
        target = {"hwnd": 10, "pid": 7, "process": "explorer.exe", "title": "Downloads"}
        _window_identity.window_info = lambda hwnd: target
        first_focus = Mock(return_value=None)
        _window_identity.focus_window = first_focus
        chrome = {"hwnd": 20, "pid": 8, "process": "chrome.exe", "title": "Chrome"}
        with (patch.object(dev_window_policy, "is_cloaked", return_value=False),
              patch.object(_window_identity, "foreground_info", return_value=chrome)):
            dev_window_policy.install()
            desktop = Mock()
            self.assertIsNone(app.focus_window(desktop, target))
            desktop.shortcut.assert_not_called()
            first_focus.assert_called_once()

    def test_focus_refuses_disabled_parent_with_modal_dialog(self):
        parent = {"hwnd": 10, "pid": 7, "process": "notepad.exe", "title": "Untitled - Notepad"}
        _window_identity.window_info = lambda hwnd: parent
        original_focus = Mock(return_value=parent)
        _window_identity.focus_window = original_focus
        with (patch.object(dev_window_policy, "is_cloaked", return_value=False),
              patch.object(dev_window_policy, "blocking_modal", return_value=20)):
            dev_window_policy.install()
            with self.assertRaisesRegex(ValueError, "blocked by modal HWND 20"):
                app.focus_window(Mock(), parent)
            original_focus.assert_not_called()


if __name__ == "__main__":
    unittest.main()
