// V4 policy: LinSuMi only supplies interactive Desktop/Browser tools to
// Codex and other MCP clients. File, folder, Git, terminal, database and
// image-processing work belongs to the Codex runtime, not LinSuMi MCP.
// Desktop/browser screenshots are retained as observation evidence.
export const GUI_TOOL_NAMES = Object.freeze([
  'desktop__WaitFor',
  'desktop__Health',
  'desktop__Observe',
  'desktop__Act',
  'desktop__Plan',
  'browser__Profile',
  'browser__Tabs',
  'browser__Open',
  'browser__Focus',
  'browser__Observe',
  'browser__Act',
  'remote__Status',
  'remote__Finish',
]);
export const GATEWAY_TOOL_NAMES = Object.freeze([
  'gateway_status',
  'gateway_desktop_acquire',
  'gateway_desktop_release',
]);
const GUI = new Set(GUI_TOOL_NAMES);
const ALLOWED = new Set([...GUI_TOOL_NAMES, ...GATEWAY_TOOL_NAMES]);
export function isGuiToolAllowed(name) {
  return typeof name === 'string' && GUI.has(name);
}
export function isMcpToolAllowed(name) {
  return typeof name === 'string' && ALLOWED.has(name);
}
export function filterAllowedMcpTools(tools) {
  return tools.filter(tool => isMcpToolAllowed(tool?.name));
}
