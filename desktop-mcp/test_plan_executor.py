import unittest
from plan_executor import PlanError, run, validate_plan


def plan():
    return {"version": 1, "target": {"pid": 42, "hwnd": 100}, "steps": [
        {"id": "click", "tool": "Click", "arguments": {"loc": [4, 6]}},
        {"id": "type", "tool": "Type", "arguments": {"text": "hello"}},
    ]}


class FakeHost:
    def __init__(self, window=(42, 100), fail_on=None, changed_after=None):
        self.window = window
        self.calls = []
        self.fail_on = fail_on
        self.changed_after = changed_after
        self.count = 0

    def __call__(self, request):
        self.calls.append(request)
        if request["op"] == "observe":
            return {"observationId": f"obs-{len(self.calls)}",
                    "foreground": {"pid": self.window[0], "hwnd": self.window[1]}}
        self.count += 1
        if self.fail_on == self.count:
            raise RuntimeError("HOST_ACTION_FAILED")
        if self.changed_after == self.count:
            self.window = (42, 200)
        return {"actionCompleted": True, "foreground": {"pid": self.window[0], "hwnd": self.window[1]}}


class Tests(unittest.TestCase):
    def test_completed(self):
        host = FakeHost()
        report = run(plan(), host)
        self.assertEqual(report["status"], "completed")
        self.assertEqual(report["completed"], ["click", "type"])
        self.assertEqual(report["actionsAttempted"], 2)

    def test_wrong_window_prevents_actions(self):
        host = FakeHost(window=(33, 100))
        report = run(plan(), host)
        self.assertEqual(report["status"], "stopped")
        self.assertEqual(report["actionsAttempted"], 0)

    def test_post_change_stops(self):
        host = FakeHost(changed_after=1)
        report = run(plan(), host)
        self.assertEqual(report["actionsAttempted"], 1)
        self.assertEqual(report["completed"], [])
        self.assertTrue(report["actionMayHaveExecuted"])

    def test_no_retry_on_action_failure(self):
        host = FakeHost(fail_on=1)
        report = run(plan(), host)
        self.assertEqual(host.count, 1)
        self.assertTrue(report["actionMayHaveExecuted"])

    def test_reject_script(self):
        p = plan()
        p["steps"][0]["tool"] = "Python"
        with self.assertRaises(PlanError):
            validate_plan(p)

    def test_reject_reserved_keys(self):
        p = plan()
        p["steps"][0]["arguments"]["expected_pid"] = 999
        with self.assertRaises(PlanError):
            validate_plan(p)

    def test_reject_many_steps(self):
        p = plan()
        p["steps"] *= 11
        with self.assertRaises(PlanError):
            validate_plan(p)

    def test_reject_unexpected_fields(self):
        p = plan()
        p["shell"] = "cmd"
        with self.assertRaises(PlanError):
            validate_plan(p)

    def test_reject_wrong_target(self):
        p = plan()
        p["target"]["hwnd"] = False
        with self.assertRaises(PlanError):
            validate_plan(p)


if __name__ == '__main__':
    unittest.main()
