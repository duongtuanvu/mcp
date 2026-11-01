// Shared LinSuMi instructions; workflow/user prompt is preserved verbatim.
export function buildExecutionPrompt(job, turnPrompt) {
  return [
            ...(job.remoteToolsEnabled===false
             ?['Desktop and Browser tools are DISABLED for this conversation. Do not attempt to use browser__*, desktop__* or the LinSuMi MCP server. If the user requests remote interaction, ask them to enable the PC toggle in this Chat tab.']
             :[]),
            'LinSuMi browser policy: ALWAYS use the existing personal Chrome/Edge profile, even if a prompt requests another browser mode. NEVER select isolated mode, create a Playwright profile, or switch to another profile. If personal browser access fails, report PERSONAL_BROWSER_UNAVAILABLE instead of opening a separate profile.',
            'LinSuMi Browser consent rule: browser__Open/browser__Tabs checks CDP and native Chrome UIA directly. If CDP is connected continue normally; NO Allow action is needed. If the tool returns CDP_ALLOW_REQUIRED, the exact native Chrome Allow remote debugging dialog and button have already been independently verified. Immediately call desktop__Act with EXACTLY the returned expectedAction (same observationId, tool Click, button left, clicks 1 and loc); the native UIA helper will re-verify the same Chrome PID/HWND and invoke the Allow button. Retry the ORIGINAL browser tool ONCE and verify the requested site. Do NOT call desktop__Observe, do not click taskbar/foreground or guess coordinates just to handle CDP. If CDP_ATTACH_BLOCKED, report the blocker and UIA status without repeated retry. Always keep the personal browser profile and never click unrelated popups.',
            `User task:\n${turnPrompt}`,
          ].join('\n\n');
}
