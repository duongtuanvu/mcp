import fs from 'node:fs/promises';
import path from 'node:path';
import { resolvePackRoot } from '../paths.mjs';

const packs = {
  excel: {
    desc: 'Read, analyze, create and edit Excel workbooks (.xlsx) with formula and formatting preservation when required. Use for multi-sheet tasks, charts, and integrity checks — not for claiming openpyxl recalculates all Excel features.',
    tools: 'File/Terminal MCP, python openpyxl/pandas/xlsxwriter in LinSuMi venv, desktop Excel COM only with user consent via MCP V2.',
    verify: 'Re-open workbook; spot-check formulas, named ranges, sheet count; compare key cell values; never assume calc engine parity with Excel.',
    limits: 'openpyxl does not evaluate all formulas; macros/pivot/COM features may need Excel COM or manual review.',
  },
  word: {
    desc: 'Create and edit Word DOCX with structure, tables, headers/footers and formatting preserved. Use for reports and document assembly.',
    tools: 'python-docx in LinSuMi venv, File MCP, optional render check via LibreOffice if installed.',
    verify: 'Save/reopen; validate paragraph/table counts and styles; confirm images embedded.',
    limits: 'Complex Word features (content controls, tracked changes) may degrade; ask before mass replace.',
  },
  pdf: {
    desc: 'Extract text/tables, create, merge and split PDFs; classify searchable vs scanned pages; use OCR only when optional engine is READY.',
    tools: 'pymupdf, pypdf, pdfplumber, reportlab in venv; File MCP.',
    verify: 'Page count, extracted text sample, table row counts; render page image when needed.',
    limits: 'Scanned PDFs need OCR; layout-heavy PDFs may lose structure in extraction.',
  },
  powerpoint: {
    desc: 'Build and edit PPTX slides with text, shapes, tables, images and charts; validate structure after save.',
    tools: 'python-pptx in venv; File MCP.',
    verify: 'Slide count, shape/text presence after reopen; chart data source unchanged unless requested.',
    limits: 'Advanced animations and some chart types may not round-trip.',
  },
  image: {
    desc: 'Resize, crop, convert, composite and read metadata for images; optional OCR. Do not treat Pillow/OpenCV as vision understanding — use model vision only with explicit approval.',
    tools: 'Pillow, optional OpenCV/OCR; File MCP.',
    verify: 'Output dimensions, format, file size; metadata fields.',
    limits: 'Semantic image understanding requires model vision + budget approval.',
  },
  'data-analysis': {
    desc: 'Analyze CSV/JSON/tabular data: filtering, aggregation, statistics, quality checks, charts and reports.',
    tools: 'pandas, numpy, matplotlib in venv; File/Terminal MCP.',
    verify: 'Row/column counts, dtype checks, aggregate sanity bounds, chart file exists.',
    limits: 'Large files: sample or chunk; confirm encoding and null handling.',
  },
  coding: {
    desc: 'Use Codex native coding: read/edit code, git, tests, builds. No separate code agent — follow repo conventions.',
    tools: 'File, Terminal, git, Gateway MCP as allowed by job profile.',
    verify: 'Tests/build exit codes, git diff scope, no secrets in commits.',
    limits: 'Respect sandbox and tool allowlists; no destructive git without confirmation.',
  },
  database: {
    desc: 'Explore PostgreSQL via LinSuMi MCP: schemas, tables, read-only queries, export when permitted. Never run destructive SQL without explicit approval.',
    tools: 'postgres_* MCP tools; optional psycopg in venv for scripts.',
    verify: 'EXPLAIN or LIMIT on probes; row counts; read-only connection role.',
    limits: 'Write operations require user approval and configured credentials.',
  },
  desktop: {
    desc: 'Automate Windows desktop apps via MCP V2 desktop tools and GUI Agent with user consent and lease rules.',
    tools: 'desktop__* MCP, GUI bridge; no new desktop engine.',
    verify: 'Observe before act; confirm window identity; respect consent overlays.',
    limits: 'No bypass of UAC/consent; one GUI lease per PC policy.',
  },
  browser: {
    desc: 'Automate browser via MCP V2 browser tools/CDP with disposable profiles — never personal Chrome profile.',
    tools: 'browser__* MCP, CDP helpers; consent flows intact.',
    verify: 'Tab URL/title, snapshot before click; no credential exfiltration.',
    limits: 'User must approve debugging attachment; iframes may be inaccessible.',
  },
};

const packRoot = resolvePackRoot();
for (const [name, p] of Object.entries(packs)) {
  const dir = path.join(packRoot, name);
  await fs.mkdir(dir, { recursive: true });
  const body = `---
name: ${name}
description: ${p.desc}
---

# LinSuMi skill: ${name}

## When to use
Use when the user task clearly involves ${name.replace(/-/g, ' ')} workflows and MCP/File/Terminal tools are available.

## Inputs and outputs
- **Inputs:** user goal, file paths inside workspace or allowed roots, constraints (preserve formulas, read-only DB, etc.).
- **Outputs:** modified files, summaries, counts, verification notes, and explicit UNKNOWN when a feature is unsupported.

## Workflow
1. Confirm scope, paths and whether the task is read-only or mutating.
2. Choose tools: ${p.tools}
3. Execute minimal changes; prefer small diffs and snapshots before/after.
4. ${p.verify}
5. Report limitations encountered.

## User confirmation
Ask before: overwriting originals, write SQL, GUI actions on unrelated apps, enabling COM Excel, or using paid vision model.

## Errors and limits
${p.limits}

## References
LinSuMi library manifest and \`npm run capabilities:doctor\` on the PC.
`;
  await fs.writeFile(path.join(dir, 'SKILL.md'), body, 'utf8');
}
console.log('skills written', Object.keys(packs).length);
