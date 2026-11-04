// User-facing descriptions of Codex tool events. Keep raw arguments in local
// tool-trace only; Cloud events receive a short, allowlisted label.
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
  const kind=target&&/\.(?:py|mjs|cjs|js|jsx|ts|tsx|ps1|sh|cmd|bat|css|html|sql)$/i.test(target)?'source'
    :target&&/\.(?:xls|xlsx|xlsm|csv|ods)$/i.test(target)?'spreadsheet':'file';
  const result=(category,action,subject='')=>({category,action,target:shortText(subject,90),sheet});
  if(lower==='terminal'||lower.includes('terminal_'))return result('technical','execute');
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
