/**
 * Per-job MCP tool allowlists. Codex SDK 0.164.0 exposes the full gateway tool list unless filtered.
 * Profiles keep schemas out of the model context (~49 tools → typically 4–12 per turn).
 */

const GATEWAY_META = [
  'gateway_status',
  'gateway_desktop_acquire',
  'gateway_desktop_release',
];

export const TOOL_PROFILES = {
  smoke_mcp: [...GATEWAY_META],
  file: [
    'folder_list',
    'list_source_files',
    'read_source_file',
    'file_write_preview',
    'file_write_execute',
    ...GATEWAY_META,
  ],
  terminal: [
    'terminal_preview',
    'terminal_execute',
    ...GATEWAY_META,
  ],
  // Explicitly test-only profiles. Do not use for product Chat routing.
  desktop_benchmark_legacy: [
    'gateway_desktop_acquire',
    'gateway_desktop_release',
    'desktop__Observe',
    'desktop__Act',
  ],
  desktop_benchmark_plan: [
    'gateway_desktop_acquire',
    'gateway_desktop_release',
    'desktop__Observe',
    'desktop__Plan',
  ],
  desktop: [
    'gateway_desktop_acquire',
    'gateway_desktop_release',
    'desktop__Health',
    'desktop__Observe',
    'desktop__Act',
    'desktop__Plan',
    ...GATEWAY_META.filter((t) => t !== 'gateway_desktop_acquire' && t !== 'gateway_desktop_release'),
  ],
  browser: [
    'browser__Tabs',
    'browser__Open',
    'browser__Observe',
    'browser__Act',
    'desktop__Observe',
    'desktop__Act',
    'remote__Finish',
    'gateway_desktop_acquire',
    'gateway_desktop_release',
    'gateway_status',
  ],
  agent_loop: [
    'read_source_file',
    'file_write_preview',
    'file_write_execute',
    'folder_list',
    ...GATEWAY_META,
  ],
  sandbox_probe: [
    'file_write_preview',
    'file_write_execute',
    'read_source_file',
    'gateway_status',
  ],
  cancel_only: [],
  resume_smoke: [],
};

export function resolveAllowlist(profileName, extra = []) {
  const base = TOOL_PROFILES[profileName];
  if (!base) throw new Error(`Unknown tool profile: ${profileName}`);
  return [...new Set([...base, ...extra])].sort();
}

export function toolCountForProfiles(profileNames) {
  const set = new Set();
  for (const name of profileNames) {
    for (const t of resolveAllowlist(name)) set.add(t);
  }
  return set.size;
}
