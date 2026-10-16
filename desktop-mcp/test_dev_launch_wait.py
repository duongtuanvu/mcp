"""Regression tests for delayed GUI window creation."""

import unittest
from unittest.mock import Mock, patch

import dev_launch_wait
from windows_mcp.tools import app as app_tools


class LaunchWaitTests(unittest.TestCase):
    def setUp(self):
        self.original = app_tools._resolve_launched

    def tearDown(self):
        app_tools._resolve_launched = self.original

    def test_waits_for_new_window_from_launch_pid(self):
        app_tools._resolve_launched = Mock(side_effect=ValueError("No matching application window detected"))
        target = {"hwnd": 44, "pid": 22}
        with (patch.object(app_tools, "resolve_window", side_effect=[
                  ValueError("No matching application window detected"), target
              ]) as resolve,
              patch.object(dev_launch_wait.time, "sleep")):
            dev_launch_wait.install()
            self.assertIs(app_tools._resolve_launched("python.exe", 22, {11}), target)
            self.assertEqual(resolve.call_count, 2)

    def test_does_not_wait_without_launch_pid_or_on_ambiguity(self):
        for pid, message in ((None, "No matching application window detected"),
                             (22, "Ambiguous application windows")):
            with self.subTest(pid=pid, message=message):
                app_tools._resolve_launched = Mock(side_effect=ValueError(message))
                with patch.object(app_tools, "resolve_window") as resolve:
                    dev_launch_wait.install()
                    with self.assertRaisesRegex(ValueError, message):
                        app_tools._resolve_launched("python.exe", pid, set())
                    resolve.assert_not_called()


if __name__ == "__main__":
    unittest.main()
