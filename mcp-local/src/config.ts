import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotEnv } from 'dotenv';

// GIT_WRITE_ENABLED is the sole configurable .env setting.
// Absolute paths are accepted on any filesystem location readable by the MCP process.
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv({ path: path.join(projectRoot, '.env') });
export const config = {
  projectRoot,
  sourceRoot: projectRoot,
  databasesFile: path.join(projectRoot, 'databases.json'),
  gitWriteEnabled: process.env.GIT_WRITE_ENABLED?.trim().toLowerCase() === 'true',
};
