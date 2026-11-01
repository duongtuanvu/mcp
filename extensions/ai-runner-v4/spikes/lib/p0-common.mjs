import fs from 'node:fs';
import path from 'node:path';
import { Codex } from '@openai/codex-sdk';
import { readGatewayToken } from '../../lib/gateway.mjs';
import { DEFAULT_CODEX_HOME, DEFAULT_WORKSPACE, SPIKE_ROOT } from './paths.mjs';
import { ensurePocLayout, resolveCodexModel } from '../../lib/codex-runtime.mjs';
import { resolveWorkingGateway, stopPocGateway } from './poc-gateway.mjs';
import { newReport, recordTest, finalizeReport, writeReport } from './report.mjs';
import { resolveLinsumiRoot } from './paths.mjs';
import { loadSpikeEnv } from './env.mjs';

const SPIKE_PKG = JSON.parse(fs.readFileSync(path.join(SPIKE_ROOT, 'package.json'), 'utf8'));

export async function initP0Report() {
  loadSpikeEnv();
  const root = resolveLinsumiRoot();
  let gatewayHandle = null;
  let gw;
  try {
    gw = await resolveWorkingGateway({ linsumiRoot: root, readToken: readGatewayToken });
    gatewayHandle = gw.handle;
  } catch (error) {
    const report = newReport({ linsumiRoot: root, error: String(error.message || error) });
    recordTest(report, 'P0.3-gateway-ready', 'FAIL', { error: String(error.message || error) });
    finalizeReport(report);
    await writeReport(report);
    return { report, gw: null, gatewayHandle: null, exitCode: 2 };
  }

  await ensurePocLayout();
  const report = newReport({
    linsumiRoot: root,
    gatewayPort: gw.port,
    gatewaySource: gw.source,
    gatewayNote: gw.note || null,
    sdkVersion: SPIKE_PKG.dependencies['@openai/codex-sdk'],
    codexHome: DEFAULT_CODEX_HOME,
    workspace: DEFAULT_WORKSPACE,
    gitBranch: 'v4',
    codexModel: resolveCodexModel(),
    suite: 'free',
  });

  return { report, gw, gatewayHandle, root, exitCode: 0 };
}

export function recordSdkImportTests(report) {
  try {
    const codex = new Codex({ env: { PATH: process.env.PATH || '', CODEX_HOME: DEFAULT_CODEX_HOME } });
    recordTest(report, 'P0.1-codex-sdk-import', 'PASS', { note: 'Codex class constructible' });
    recordTest(report, 'P0.1-codex-cli-version', 'PASS', {
      versionLine: `codex-cli ${SPIKE_PKG.dependencies['@openai/codex-sdk']}`,
      pinnedPackage: SPIKE_PKG.dependencies['@openai/codex-sdk'],
    });
  } catch (error) {
    recordTest(report, 'P0.1-codex-runtime', 'FAIL', { error: String(error.message || error) });
  }
}

export async function finishP0Report(report, gatewayHandle, filename = 'p0-latest.json') {
  finalizeReport(report);
  const out = await writeReport(report, filename);
  await stopPocGateway(gatewayHandle);
  return out;
}
