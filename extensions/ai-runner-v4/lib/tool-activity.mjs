import { redactSecrets } from './sanitize.mjs';

// User-facing descriptions of Codex, Claude and Pi tool events. Keep raw
// arguments in local tool-trace only; Cloud events receive a short, allowlisted label.
function argumentsObject(value) {
  if (typeof value === 'string') {
    if (value.length > 20000) return {};
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function shortText(value, max = 90) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : text.slice(0, max - 1) + '…';
}

function redactActivitySecrets(value) {
  if (typeof value !== 'string') return '';
  return redactSecrets(value)
    .replace(/\b(?:api[_-]?key|token|secret|password|cookie|authorization)\s*[:=]\s*\S+/gi, '[REDACTED]')
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]');
}

function field(source, keys) {
  for (const key of keys) {
    const value = shortText(source?.[key]);
    if (value) return value;
  }
  return '';
}

function fileName(value) {
  if (typeof value !== 'string' || value.length > 4096) return '';
  const text = value.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (!text || /^(?:https?:|data:|javascript:)/i.test(text)) return '';
  const name = text.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1);
  if (!name || /\b(?:password|token|secret|api[_-]?key)\b/i.test(name)) return '';
  return shortText(name, 90);
}

function fileTarget(args) {
  for (const key of [
    'filePath','file_path','filename','fileName','file','path','sourcePath',
    'source','destination','destPath','targetPath','workbookPath',
    'workbook','excelFile','outputPath'
  ]) {
    const name = fileName(args?.[key]);
    if (name) return name;
  }
  return '';
}

function fileKind(target) {
  if (!target) return 'file';
  if (/\.(?:py|mjs|cjs|js|jsx|ts|tsx|ps1|sh|cmd|bat|css|html|sql)$/i.test(target)) return 'source';
  if (/\.(?:xls|xlsx|xlsm|csv|ods)$/i.test(target)) return 'spreadsheet';
  return 'file';
}

function inspectSafeCommand(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return 'execute';
  const text = raw.slice(0, 4000);
  if (/\b(?:pytest|vitest|jest|mocha|cargo\s+test|go\s+test|npm\s+(?:run\s+)?test|pnpm\s+(?:run\s+)?test|yarn\s+test|node\s+--test)\b/i.test(text))
    return 'test';
  if (/\b(?:recalc\.py|soffice(?:\.exe)?|libreoffice)\b/i.test(text))
    return 'recalc';
  if (/\b(?:testzip|verify_output|check_workbook)\b|(?:python|LINSUMI_PYTHON)[\s\S]*\b(?:load_workbook|assert\s+|zipfile\.ZipFile)\b/i.test(text))
    return 'verify';
  if (/(?:^|[;&|]\s*|\b(?:env|cmd|powershell)\b[^\n]*?\s)["']*(?:\$?\{?LINSUMI_PYTHON\}?|%LINSUMI_PYTHON%|(?:[^\s"']*[\\/])?python(?:3(?:\.\d+)?)?(?:\.exe)?|py(?:\.exe)?)["']*\s+/i.test(text))
    return 'python';
  return 'execute';
}

function sheetTarget(args) {
  const sheet = field(args, ['sheet','sheetName','sheet_name','worksheet','worksheetName']);
  return sheet && !/\b(?:password|token|secret|key)\b/i.test(sheet) ? shortText(sheet, 65) : '';
}

function webTarget(value) {
  if (typeof value !== 'string' || value.length > 4096) return '';
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return shortText(u.hostname, 100);
  } catch {
    return '';
  }
}

function toolName(item) {
  if (item?.type === 'command_execution') return 'terminal';
  if (item?.type === 'file_change') return 'file_edit';
  return typeof item?.tool === 'string' ? item.tool : '';
}

function activity(item) {
  const name = toolName(item);
  const lower = name.toLowerCase();
  const args = argumentsObject(item?.arguments);
  const nested = argumentsObject(args.arguments);
  const file = fileTarget(args);
  const suffix = file ? ' "' + file + '"' : '';
  const sheet = sheetTarget(args);
  const sheetSuffix = sheet ? ', sheet "' + sheet + '"' : '';

  // Exact namespaces take precedence: browser__Open must NEVER be treated as
  // opening a local file just because its name contains "Open".
  if (/^(?:.*__)?browser__(?:open|tabs|focus|observe|act|profile)$/i.test(name) || lower.startsWith('browser__')) {
    if (lower.endsWith('__open')) {
      const host = webTarget(args.url);
      return ['mở trang', host ? ' ' + host : '', ' trên trình duyệt'].join('');
    }
    if (lower.endsWith('__tabs')) return 'kiểm tra các tab trình duyệt';
    if (lower.endsWith('__focus')) return 'chuyển sang tab trình duyệt';
    if (lower.endsWith('__observe')) return 'xem nội dung trang web';
    if (lower.endsWith('__profile')) return 'kiểm tra hồ sơ trình duyệt';
    if (lower.endsWith('__act')) {
      const action = String(args.action || '').toLowerCase();
      const label = field(args, ['name']);
      const safeLabel = !/\b(?:password|token|secret|api.?key|cookie|authorization)\b/i.test(label);
      const target = safeLabel && label ? ' "' + label.slice(0, 65) + '"' : '';
      if (action === 'click') return 'nhấn' + (target || ' một mục') + ' trên trang web';
      if (action === 'fill') return 'nhập dữ liệu vào trường' + target + ' trên trang web';
      if (action === 'press') return 'gửi phím thao tác trên trang web';
      if (action === 'close') return 'đóng tab trình duyệt';
      return 'thao tác trên trang web';
    }
    return 'làm việc với trình duyệt';
  }
  if (lower.startsWith('desktop__')) {
    if (lower.endsWith('__observe')) return 'quan sát màn hình máy tính';
    if (lower.endsWith('__health')) return 'kiểm tra kết nối điều khiển máy tính';
    const operation = lower.endsWith('__act')
      ? String(args.tool || '').toLowerCase()
      : lower.slice(lower.lastIndexOf('__') + 2);
    if (operation === 'app') {
      const app = field(nested, ['name','executable']);
      const display = fileName(app).replace(/\.exe$/i, '') || 'ứng dụng';
      const mode = String(nested.mode || '').toLowerCase();
      return (mode === 'switch' ? 'chuyển sang ' : 'mở ') + display;
    }
    if (operation === 'click') return 'nhấn chuột trên màn hình';
    if (operation === 'type') return 'nhập nội dung trên máy tính';
    if (operation === 'shortcut') return 'sử dụng phím tắt trên máy tính';
    if (operation === 'scroll') return 'cuộn màn hình';
    if (operation === 'move') return 'di chuyển chuột';
    return 'thao tác trên máy tính';
  }
  if (lower === 'terminal' || /^(?:.*__)?terminal_(?:preview|execute)$/.test(lower)) {
    return lower.endsWith('preview') ? 'chuẩn bị lệnh trên máy tính' : 'chạy lệnh trên máy tính';
  }
  if (lower === 'bash' || lower === 'powershell') {
    const sub = inspectSafeCommand(args.command || args.cmd || item?.command || '');
    if (sub === 'test') return 'chạy kiểm thử';
    if (sub === 'recalc') return 'tính toán lại công thức bảng tính';
    if (sub === 'verify') return 'kiểm tra file kết quả';
    if (sub === 'python') return 'chạy script Python';
    return 'chạy lệnh trên máy tính';
  }
  if (lower === 'read') {
    const kind = fileKind(file);
    if (kind === 'spreadsheet') return 'đọc bảng tính' + suffix + sheetSuffix;
    return 'đọc file' + suffix;
  }
  if (lower === 'write') {
    const kind = fileKind(file);
    if (kind === 'spreadsheet') return 'tạo bảng tính' + suffix + sheetSuffix;
    if (kind === 'source') return 'tạo script' + suffix;
    return 'tạo file' + suffix;
  }
  if (lower === 'edit') {
    const kind = fileKind(file);
    if (kind === 'spreadsheet') return 'cập nhật bảng tính' + suffix + sheetSuffix;
    if (kind === 'source') return 'cập nhật script' + suffix;
    return 'chỉnh sửa file' + suffix;
  }
  if (lower === 'grep' || lower === 'glob' || lower === 'find') {
    return 'tìm kiếm trong mã nguồn' + suffix;
  }
  if (lower === 'ls') {
    return 'kiểm tra thư mục' + suffix;
  }
  if (lower === 'gateway_status') {
    return 'kiểm tra kết nối công cụ máy tính';
  }
  if (lower === 'file_edit') {
    const changes = Array.isArray(item?.changes) ? item.changes : [];
    const changeFile = fileName(changes.find(x => typeof x?.path === 'string')?.path || '');
    return 'chỉnh sửa file' + (changeFile ? ' "' + changeFile + '"' : '');
  }
  if (/^(?:.*__)?folder_(?:list|create_preview|delete_preview|copy_preview|move_preview|rename_preview)$/.test(lower)) {
    if (lower.endsWith('_list')) return 'xem thư mục' + suffix;
    return 'thao tác với thư mục' + suffix;
  }
  if (/(?:excel|spreadsheet|workbook|worksheet|sheet)/.test(lower)) {
    const action = /(?:write|edit|modify|transform|update|save|fill)/.test(lower)
      ? 'cập nhật bảng tính' : /(?:read|list|describe|get)/.test(lower) ? 'đọc bảng tính' : 'xử lý bảng tính';
    return action + suffix + sheetSuffix;
  }
  if (/(?:^|__)git_/.test(lower)) {
    if (lower.endsWith('status')) return 'kiểm tra thay đổi Git';
    if (lower.endsWith('diff')) return 'xem các thay đổi mã nguồn';
    return 'kiểm tra mã nguồn Git';
  }
  if (/(?:^|__)(?:db_|postgres_)/.test(lower)) return 'làm việc với cơ sở dữ liệu';
  if (/(?:^|__)file_/.test(lower) || lower === 'read_source_file') {
    if (/(?:read|search|find)/.test(lower)) return 'đọc file' + suffix;
    if (lower.endsWith('_preview'))
      return /delete/.test(lower) ? 'xem trước việc xóa file' + suffix : 'chuẩn bị thay đổi file' + suffix;
    if (/(?:write|copy|move|rename|create|overwrite)/.test(lower)) return 'cập nhật file' + suffix;
    if (/delete/.test(lower)) return 'xóa file' + suffix;
    return 'xử lý file' + suffix;
  }
  if (lower === 'search_source') return 'tìm kiếm trong mã nguồn';
  if (/(?:^|__)remote__finish$/.test(lower)) return 'kết thúc phiên điều khiển';
  return 'sử dụng công cụ trên máy tính';
}

export function describeToolActivity(item, eventType) {
  if (!['tool.started','tool.completed','tool.failed'].includes(eventType)) return '';
  const prefix = eventType === 'tool.started' ? 'Đang ' :
    eventType === 'tool.completed' ? 'Đã ' : 'Không thể ';
  return shortText(prefix + activity(item), 220);
}


// A bounded, factual classification for the Chat summary. This is NOT a model
// interpretation of tool output: unnamed terminal commands remain technical.
// Raw command arguments/results stay in the local trace, never in Cloud events.
export function classifyToolActivity(item) {
  const name=toolName(item);
  const lower=name.toLowerCase();
  const args=argumentsObject(item?.arguments);
  const nested=argumentsObject(args.arguments);
  const changes=Array.isArray(item?.changes)?item.changes:[];
  const target=fileTarget(args)||fileName(changes.find(x=>typeof x?.path==='string')?.path);
  const sheet=sheetTarget(args);
  const kind=fileKind(target);
  const result=(category,action,subject='')=>({category,action,target:shortText(subject,90),sheet});
  if(lower==='terminal'||lower.includes('terminal_'))return result('technical','execute');
  if(lower==='bash'||lower==='powershell'){
    const sub=inspectSafeCommand(args.command||args.cmd||item?.command||'');
    return result('technical',sub);
  }
  if(lower==='read')return result(target?kind:'file','read',target);
  if(lower==='write')return result(target?kind:'file','create',target);
  if(lower==='edit')return result(target?kind:'file','update',target);
  if(lower==='grep'||lower==='glob'||lower==='find'||lower==='search_source')
    return result('source','search',target);
  if(lower==='ls'||lower==='gateway_status')return result('technical','inspect',target);
  if(lower==='file_edit') {
    const created=changes.some(x=>['add','added','create','created'].includes(String(x?.kind||x?.type||'').toLowerCase()));
    return result(kind,created?'create':'update',target);
  }
  if(lower.startsWith('browser__')||lower.includes('__browser__')) {
    if(lower.endsWith('__open'))return result('browser','open',webTarget(args.url));
    if(lower.endsWith('__act')){
      const label=field(args,['name']);
      if(label&&!/\b(?:password|token|secret|api.?key|cookie|authorization)\b/i.test(label))
        return result('browser',String(args.action||'interact').toLowerCase(),label);
    }
    return result('technical','inspect');
  }
  if(lower.startsWith('desktop__')||lower.includes('__desktop__')) {
    const operation=String(args.tool||lower.slice(lower.lastIndexOf('__')+2)).toLowerCase();
    if(operation==='app')return result('application','open',fileName(field(nested,['name','executable'])).replace(/\.exe$/i,''));
    return result('technical','interact');
  }
  if(/(?:excel|spreadsheet|workbook|worksheet|sheet)/.test(lower))
    return result('spreadsheet',/(?:write|edit|modify|transform|update|save|fill)/.test(lower)?'update'
      :/(?:read|list|describe|get)/.test(lower)?'read':'process',target);
  if(/(?:^|__)file_/.test(lower)||lower==='read_source_file') {
    // A preview is not a completed file modification.
    if(lower.endsWith('_preview'))return result('technical','preview');
    const action=/(?:read|search|find)/.test(lower)?'read'
      :/(?:create|copy|write|overwrite|move|rename)/.test(lower)?'update'
      :/delete/.test(lower)?'delete':'process';
    return result(target?kind:'technical',action,target);
  }
  if(/(?:^|__)folder_/.test(lower))return result('technical','inspect');
  return result('technical','other');
}

export function summarizeToolError(item) {
  const err = item?.error;
  const rawBlob = redactActivitySecrets(
    typeof err?.detail === 'string' && err.detail
      ? err.detail
      : typeof err?.message === 'string' && err.message && !/^(?:PI|CLAUDE)_TOOL_FAILED$/i.test(err.message)
      ? err.message
      : JSON.stringify(err || item?.result || '')
  );
  const exitMatch = rawBlob.match(/exited with code (\d+)|exit code[:\s]+(\d+)/i);
  const exitCode = Number.isInteger(err?.exitCode)
    ? err.exitCode
    : Number.isInteger(item?.exit_code)
    ? item.exit_code
    : exitMatch
    ? Number(exitMatch[1] ?? exitMatch[2])
    : null;

  if (/CDP_ATTACH_PENDING|CDP_CONSENT_REQUIRED|CDP_CONSENT_UNRESOLVED/i.test(rawBlob)) {
    return { errorCode: 'CDP_ATTACH_PENDING', errorSummary: 'Đang chờ xác nhận quyền điều khiển trình duyệt (CDP)' };
  }
  if (/Unknown tool/i.test(rawBlob)) {
    return { errorCode: 'UNKNOWN_TOOL', errorSummary: 'Công cụ không khả dụng trong phiên này' };
  }
  if (/\b(?:timed?\s*out|timeout|ETIMEDOUT)\b/i.test(rawBlob)) {
    return { errorCode: 'TOOL_TIMEOUT', errorSummary: 'Thao tác vượt quá thời gian chờ (timeout)' };
  }
  if (/AF_UNIX/i.test(rawBlob)) {
    return { errorCode: 'ENV_INCOMPATIBLE', errorSummary: 'Công cụ phụ trợ không tương thích môi trường Windows (AF_UNIX)' };
  }
  if (/AssertionError/i.test(rawBlob)) {
    return { errorCode: 'ASSERTION_FAILED', errorSummary: 'Kiểm tra dữ liệu/công thức chưa khớp điều kiện (AssertionError)' };
  }
  if (/\b(?:SyntaxError|IndentationError)\b/i.test(rawBlob)) {
    return { errorCode: 'SCRIPT_SYNTAX_ERROR', errorSummary: 'Lỗi cú pháp trong script thực thi' };
  }
  if (/\b(?:ModuleNotFoundError|ImportError)\b/i.test(rawBlob)) {
    return { errorCode: 'MODULE_MISSING', errorSummary: 'Thiếu thư viện Python trong môi trường thực thi' };
  }
  if (/\b(?:FileNotFoundError|ENOENT)\b/i.test(rawBlob)) {
    return { errorCode: 'FILE_NOT_FOUND', errorSummary: 'Không tìm thấy file hoặc đường dẫn yêu cầu' };
  }
  if (/\b(?:PermissionError|EACCES|EPERM)\b/i.test(rawBlob)) {
    return { errorCode: 'PERMISSION_DENIED', errorSummary: 'Không đủ quyền truy cập file hoặc tài nguyên' };
  }
  if (exitCode === 127 || /command not found|not recognized as an internal or external command/i.test(rawBlob)) {
    return { errorCode: 'EXIT_127', errorSummary: 'Không tìm thấy lệnh hoặc môi trường thực thi (mã lỗi 127)' };
  }
  if (exitCode !== null && exitCode !== 0) {
    return { errorCode: `EXIT_${exitCode}`, errorSummary: `Lệnh trả về mã lỗi ${exitCode}` };
  }
  const fallbackCode = shortText(String(err?.code || err?.message || 'TOOL_FAILED'), 48) || 'TOOL_FAILED';
  return { errorCode: fallbackCode, errorSummary: 'Thao tác công cụ thất bại' };
}

export function buildUnifiedToolPayload(item, eventType, options = {}) {
  const tool = toolName(item) || 'unknown';
  const classified = classifyToolActivity(item);
  const description = describeToolActivity(item, eventType);
  const runtime = typeof options.runtime === 'string' && options.runtime ? options.runtime : 'codex';
  const toolCallId = typeof item?.id === 'string' && item.id
    ? item.id
    : typeof options.toolCallId === 'string' && options.toolCallId
    ? options.toolCallId
    : null;
  const startedAt = options.startedAt || null;
  const endedAt = eventType === 'tool.started' ? null : (options.endedAt || new Date().toISOString());
  const startMs = startedAt ? (typeof startedAt === 'number' ? startedAt : Date.parse(startedAt)) : NaN;
  const endMs = endedAt ? (typeof endedAt === 'number' ? endedAt : Date.parse(endedAt)) : NaN;
  const durationMs = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
    ? Math.round(endMs - startMs)
    : null;
  const isFailed = eventType === 'tool.failed';
  const errInfo = isFailed ? summarizeToolError(item) : { errorCode: null, errorSummary: null };
  const status = eventType === 'tool.started'
    ? 'in_progress'
    : isFailed
    ? 'failed'
    : (item?.status || 'completed');

  return {
    toolCallId,
    runtime,
    tool,
    server: item?.server ?? null,
    status,
    category: classified.category,
    action: classified.action,
    target: classified.target,
    startedAt,
    endedAt,
    durationMs,
    description,
    activity: classified,
    errorCode: errInfo.errorCode,
    errorSummary: errInfo.errorSummary,
    recoveryStatus: isFailed ? (options.recoveryStatus || 'pending') : null,
  };
}
