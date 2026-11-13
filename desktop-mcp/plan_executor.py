"""LinSuMi deterministic desktop plan orchestrator.

Only communicates with the authorized MCP aggregator via private stdio. This
process never imports desktop libraries, executes arbitrary model Python, or
calls GUI APIs. The aggregator owns the GUI lease, observations and actions.
"""
from __future__ import annotations

import json
import re
import sys
import time
from typing import Any, Callable


class PlanError(Exception):
    pass


class PlanStopped(Exception):
    pass


TOOLS = frozenset({"Click", "Type", "Shortcut", "Move", "Scroll"})
MAX_STEPS = 20
MAX_BYTES = 16_000
ID = re.compile(r"^[a-z][a-z0-9_-]{0,39}$", re.I)
ARG_KEY = re.compile(r"^[A-Za-z_][A-Za-z_0-9]{0,40}$")
RESTRICTED_KEYS = {"expected_pid", "expected_hwnd", "command", "shell", "code", "python", "script"}


def pos_int(value: Any) -> bool:
    return type(value) is int and value > 0


def foreground(meta: Any) -> tuple[int, int]:
    if not isinstance(meta, dict) or not isinstance(meta.get("foreground"), dict):
        raise PlanStopped("FOREGROUND_UNAVAILABLE")
    pid, hwnd = meta["foreground"].get("pid"), meta["foreground"].get("hwnd")
    if not pos_int(pid) or not pos_int(hwnd):
        raise PlanStopped("FOREGROUND_INVALID")
    return pid, hwnd


def validate_plan(plan: Any) -> dict[str, Any]:
    if not isinstance(plan, dict) or set(plan) != {"version", "target", "steps"}:
        raise PlanError("PLAN_SCHEMA_INVALID")
    if type(plan["version"]) is not int or plan["version"] != 1:
        raise PlanError("PLAN_VERSION_UNSUPPORTED")
    target = plan["target"]
    if not isinstance(target, dict) or set(target) != {"pid", "hwnd"}:
        raise PlanError("PLAN_TARGET_INVALID")
    if not pos_int(target["pid"]) or not pos_int(target["hwnd"]):
        raise PlanError("PLAN_TARGET_INVALID")
    steps = plan["steps"]
    if not isinstance(steps, list) or not 1 <= len(steps) <= MAX_STEPS:
        raise PlanError("PLAN_STEP_COUNT_INVALID")
    seen = set()
    for step in steps:
        if not isinstance(step, dict) or set(step) != {"id", "tool", "arguments"}:
            raise PlanError("PLAN_STEP_SCHEMA_INVALID")
        sid, tool, args = step["id"], step["tool"], step["arguments"]
        if not isinstance(sid, str) or not ID.fullmatch(sid) or sid in seen:
            raise PlanError("PLAN_STEP_ID_INVALID")
        seen.add(sid)
        if not isinstance(tool, str) or tool not in TOOLS:
            raise PlanError("PLAN_TOOL_NOT_ALLOWED")
        if not isinstance(args, dict) or len(args) > 12:
            raise PlanError("PLAN_ARGUMENTS_INVALID")
        if not all(isinstance(key, str) and ARG_KEY.fullmatch(key) and
                   key.lower() not in RESTRICTED_KEYS for key in args):
            raise PlanError("PLAN_ARGUMENT_KEYS_INVALID")
        if len(json.dumps(args, ensure_ascii=False)) > 6000:
            raise PlanError("PLAN_ARGUMENTS_TOO_LARGE")
        if "text" in args and (not isinstance(args["text"], str) or len(args["text"]) > 4000):
            raise PlanError("PLAN_TEXT_TOO_LARGE")
    if len(json.dumps(plan, ensure_ascii=False).encode("utf-8")) > MAX_BYTES:
        raise PlanError("PLAN_TOO_LARGE")
    return plan


def run(plan: dict[str, Any], request: Callable[[dict[str, Any]], dict[str, Any]],
        timeout_seconds: float = 55.0) -> dict[str, Any]:
    """Run steps; the host verifies the lease, one-use observation, PID/HWND.

    Host action failure is uncertain: never replay it, including after timeout.
    """
    validate_plan(plan)
    start = time.monotonic()
    target = (plan["target"]["pid"], plan["target"]["hwnd"])
    completed: list[str] = []
    attempted = 0
    for step in plan["steps"]:
        sid = step["id"]
        uncertain = False
        try:
            if time.monotonic() - start >= timeout_seconds:
                raise PlanStopped("PLAN_TIMEOUT")
            observed = request({"op": "observe"})
            if foreground(observed) != target:
                raise PlanStopped("TARGET_WINDOW_CHANGED")
            observation_id = observed.get("observationId")
            if not isinstance(observation_id, str) or not observation_id:
                raise PlanStopped("OBSERVATION_ID_MISSING")
            uncertain = True
            attempted += 1
            acted = request({"op": "act", "observationId": observation_id,
                             "tool": step["tool"], "arguments": step["arguments"]})
            if not isinstance(acted, dict) or acted.get("actionCompleted") is not True:
                raise PlanStopped("ACTION_UNCONFIRMED")
            if acted.get("observationError"):
                raise PlanStopped("POST_ACTION_OBSERVATION_FAILED")
            if foreground(acted) != target:
                raise PlanStopped("POST_ACTION_WINDOW_CHANGED")
            completed.append(sid)
        except Exception as error:
            return {"status": "stopped", "completed": completed, "stoppedAt": sid,
                    "reason": str(error)[:250], "actionsAttempted": attempted,
                    "actionMayHaveExecuted": uncertain,
                    "elapsedMs": round((time.monotonic() - start) * 1000)}
    return {"status": "completed", "completed": completed, "stoppedAt": None,
            "reason": None, "actionsAttempted": attempted,
            "actionMayHaveExecuted": False,
            "elapsedMs": round((time.monotonic() - start) * 1000)}


def host_request(payload: dict[str, Any]) -> dict[str, Any]:
    sys.stdout.write(json.dumps({"kind": "request", **payload}, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    reply = sys.stdin.readline()
    if not reply or len(reply) > MAX_BYTES:
        raise PlanStopped("HOST_RESPONSE_MISSING")
    decoded = json.loads(reply)
    if not isinstance(decoded, dict) or decoded.get("ok") is not True:
        reason = decoded.get("error", "HOST_ACTION_FAILED") if isinstance(decoded, dict) else "HOST_RESPONSE_INVALID"
        raise PlanStopped(str(reason)[:250])
    return decoded.get("value")


def main() -> None:
    try:
        line = sys.stdin.readline()
        if not line or len(line.encode("utf-8")) > MAX_BYTES + 256:
            raise PlanError("PLAN_INPUT_TOO_LARGE")
        incoming = json.loads(line)
        if not isinstance(incoming, dict) or set(incoming) != {"plan"}:
            raise PlanError("PLAN_INPUT_INVALID")
        plan = validate_plan(incoming["plan"])
        report = run(plan, host_request)
    except Exception as error:
        report = {"status": "rejected", "completed": [], "stoppedAt": None,
                  "reason": str(error)[:250], "actionsAttempted": 0,
                  "actionMayHaveExecuted": False, "elapsedMs": 0}
    sys.stdout.write(json.dumps({"kind": "result", "report": report}, ensure_ascii=False) + "\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
