// Shared LinSuMi instructions; workflow/user prompt is preserved verbatim.
export function buildExecutionPrompt(job, turnPrompt) {
  return [
            // Each Job carries an immutable per-tab snapshot. A resumed Codex
            // thread can contain an older OFF instruction, so always provide
            // the CURRENT job policy in both directions.
            (job.remoteToolsEnabled===true
             ? 'LinSuMi PC permission for THIS JOB: ON. Browser/Desktop MCP tools are permitted for this job. Any OFF restrictions in earlier turns of this same Codex thread were only for those earlier jobs and DO NOT apply to this job. Use browser__* or desktop__* when the task calls for them, and report actual tool errors rather than assuming a previous OFF state.'
             : 'LinSuMi PC permission for THIS JOB: OFF. Browser/Desktop MCP tools are disabled for this job. An earlier ON state or tool access in the same Codex thread does NOT grant permission now. Do not call browser__*, desktop__* or LinSuMi MCP tools; if remote interaction is needed, ask the user to enable the PC toggle in this Chat tab.'),
            'LinSuMi browser policy: ALWAYS use the existing personal Chrome/Edge profile, even if a prompt requests another browser mode. NEVER select isolated mode, create a Playwright profile, or switch to another profile. If personal browser access fails, report PERSONAL_BROWSER_UNAVAILABLE instead of opening a separate profile.',
            'LinSuMi Browser consent rule: browser__Open/browser__Tabs checks CDP and native Chrome UIA directly. If CDP is connected continue normally; NO Allow action is needed. If the tool returns CDP_ALLOW_REQUIRED, the exact native Chrome Allow remote debugging dialog and button have already been independently verified. Immediately call desktop__Act with EXACTLY the returned expectedAction (same observationId, tool Click, button left, clicks 1 and loc); the native UIA helper will re-verify the same Chrome PID/HWND and invoke the Allow button. Retry the ORIGINAL browser tool ONCE and verify the requested site. Do NOT call desktop__Observe, do not click taskbar/foreground or guess coordinates just to handle CDP. If CDP_ATTACH_BLOCKED, report the blocker and UIA status without repeated retry. Always keep the personal browser profile and never click unrelated popups.',
            'LinSuMi Excel/OpenXML compatibility rule: When creating or editing .xlsx files with openpyxl, NEVER set worksheet ws.auto_filter.ref on a sheet where you also add an Excel Table via ws.add_table(Table(...)); openpyxl Table already emits an <autoFilter> inside xl/tables/table*.xml, and adding a duplicate worksheet-level <autoFilter> corrupts xl/tables/table*.xml in Microsoft Excel (triggering Recovery and stripping the Table and AutoFilter). On formula columns that can evaluate to empty string "", use SUMPRODUCT(--(range<>"")) instead of COUNTIF(range,"<>").',
            `User task:\n${turnPrompt}`,
          ].join('\n\n');
}
