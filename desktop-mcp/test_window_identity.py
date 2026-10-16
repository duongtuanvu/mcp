"""Read-only regression tests for PID/HWND window identity."""
import unittest
from unittest.mock import Mock, patch

from windows_mcp.tools import _window_identity as identity


def win(hwnd, pid, process, title):
    return {
        "hwnd": hwnd, "pid": pid, "process": process, "title": title,
        "visible": True, "minimized": False, "threadId": 1,
    }


class WindowIdentityTests(unittest.TestCase):
    def test_launch_does_not_confuse_browser_tab_with_excel(self):
        browser = win(11, 100, "chrome.exe", "Excel Agent - Google Chrome")
        with patch.object(identity, "list_windows", return_value=[browser]):
            with self.assertRaisesRegex(ValueError, "No matching"):
                identity.resolve_window(name="Excel", allow_title_fallback=False)

    def test_exact_process_match_ignores_browser_title(self):
        browser = win(11, 100, "chrome.exe", "Excel Agent - Google Chrome")
        excel = win(12, 200, "EXCEL.EXE", "Book1 - Excel")
        with patch.object(identity, "list_windows", return_value=[browser, excel]):
            self.assertEqual(
                identity.resolve_window(name="Excel", allow_title_fallback=False)["hwnd"], 12
            )

    def test_two_workbooks_same_pid_requires_hwnd(self):
        sheets = [
            win(12, 200, "EXCEL.EXE", "Book1 - Excel"),
            win(13, 200, "EXCEL.EXE", "Book2 - Excel"),
        ]
        with patch.object(identity, "list_windows", return_value=sheets):
            with self.assertRaisesRegex(ValueError, "Ambiguous"):
                identity.resolve_window(pid=200)

    def test_new_hwnd_selected_when_existing_workbook_open(self):
        sheets = [
            win(12, 200, "EXCEL.EXE", "Book1 - Excel"),
            win(13, 200, "EXCEL.EXE", "Book2 - Excel"),
        ]
        with patch.object(identity, "list_windows", return_value=sheets):
            self.assertEqual(
                identity.resolve_window(pid=200, previous_hwnds={12})["hwnd"], 13
            )

    def test_explicit_hwnd_must_match_pid(self):
        with patch.object(identity, "window_info", return_value=win(13, 200, "EXCEL.EXE", "Book")):
            with self.assertRaisesRegex(ValueError, "different processes"):
                identity.resolve_window(hwnd=13, pid=999)

    def test_foreground_verified_by_hwnd_and_pid(self):
        target = win(13, 200, "EXCEL.EXE", "Book")
        desktop = Mock()
        with (
            patch.object(identity, "window_info", return_value=target),
            patch.object(identity.win32gui, "GetForegroundWindow", return_value=13),
            patch.object(identity, "foreground_info", return_value={
                **target, "foregroundVerified": True, "keyboardFocusVerified": True,
            }),
        ):
            result = identity.focus_window(desktop, target, attempts=1)
        self.assertEqual(result["pid"], 200)
        desktop.bring_window_to_top.assert_not_called()

    def test_pid_mismatch_never_verifies_foreground(self):
        target = win(13, 200, "EXCEL.EXE", "Book")
        desktop = Mock()
        with (
            patch.object(identity, "window_info", return_value=target),
            patch.object(identity.win32gui, "GetForegroundWindow", return_value=13),
            patch.object(identity, "foreground_info", return_value={
                **target, "pid": 999,
            }),
        ):
            self.assertIsNone(identity.focus_window(desktop, target, attempts=1))



class ToolContractTests(unittest.TestCase):
    class FakeMcp:
        def tool(self, **kwargs):
            def decorator(fn):
                if kwargs.get("name") in {"App", "Click"}:
                    self.call = fn
                return fn
            return decorator

    def test_app_launch_reports_hwnd_and_pid(self):
        from windows_mcp.tools import app as app_tools

        target = win(45, 123, "EXCEL.EXE", "Workbook - Excel")
        desktop = Mock()
        desktop.app.return_value = "Excel launched."
        desktop._last_launch_pid = 123
        mcp = self.FakeMcp()
        with (
            patch.object(app_tools, "with_analytics", return_value=lambda fn: fn),
            patch.object(app_tools, "list_windows", return_value=[]),
            patch.object(app_tools, "_resolve_launched", return_value=target),
            patch.object(app_tools, "focus_window", return_value={
                **target, "foregroundVerified": True, "keyboardFocusVerified": True,
            }),
        ):
            app_tools.register(mcp, get_desktop=lambda: desktop, get_analytics=lambda: None)
            result = mcp.call(mode="launch", name="Excel")
        self.assertIn('"pid": 123', result)
        self.assertIn('"hwnd": 45', result)
        self.assertIn('"foregroundVerified": true', result)

    def test_click_guard_refuses_foreign_window_without_click(self):
        from windows_mcp.tools import input as input_tools

        desktop = Mock()
        mcp = self.FakeMcp()
        with (
            patch.object(input_tools, "with_analytics", return_value=lambda fn: fn),
            patch.object(input_tools, "foreground_info", return_value=win(46, 777, "chrome.exe", "Chrome")),
        ):
            input_tools.register(mcp, get_desktop=lambda: desktop, get_analytics=lambda: None)
            with self.assertRaisesRegex(ValueError, "Click not performed"):
                mcp.call(loc=[500, 300], expected_hwnd=45, expected_pid=123)
        desktop.click.assert_not_called()

    def test_click_returns_focus_status_without_claiming_cell_focus(self):
        from windows_mcp.tools import input as input_tools

        desktop = Mock()
        mcp = self.FakeMcp()
        focused = {
            **win(45, 123, "EXCEL.EXE", "Book"),
            "keyboardFocusVerified": True,
            "focusedControlHwnd": 50,
        }
        with (
            patch.object(input_tools, "with_analytics", return_value=lambda fn: fn),
            patch.object(input_tools, "foreground_info", return_value=focused),
        ):
            input_tools.register(mcp, get_desktop=lambda: desktop, get_analytics=lambda: None)
            result = mcp.call(loc=[500, 300], expected_hwnd=45, expected_pid=123)
        self.assertIn('"expectedTargetMatched": true', result)
        self.assertIn('"focusedControlHwnd": 50', result)
        desktop.click.assert_called_once()


if __name__ == "__main__":
    unittest.main()
