import { jobFailureText } from '../../public/job-errors.mjs';

export const KNOWN_STAGES = [
  ['job.created', 'Đã tiếp nhận yêu cầu'],
  ['thread.started', 'Đã bắt đầu thực hiện yêu cầu'],
  ['job.cancel.requested', 'Đang dừng tác vụ'],
  ['job.completed', 'Đã hoàn thành yêu cầu'],
  ['job.cancelled', 'Đã dừng xử lý'],
  ['job.failed', 'Tác vụ gặp lỗi'],
];

export function redactUiText(value, max = 220) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/Bearer\s+\S+/gi, '[REDACTED]')
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
    .replace(/\b(?:api[_-]?key|token|secret|password|cookie|authorization)\s*[:=]\s*\S+/gi, '[REDACTED]')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function formatActivityDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
  const totalSec = Math.round(ms / 100) / 10;
  if (totalSec < 60) return `${totalSec % 1 === 0 ? Math.round(totalSec) : totalSec.toFixed(1)}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function resolveToolRecovery(rawTools, { hasRecoveredEvent = false, active = false, cloudStatus = '' } = {}) {
  const isTerminal = ['completed', 'failed', 'cancelled', 'needs_review'].includes(cloudStatus);
  let lastFailedIdx = -1;
  for (let i = 0; i < rawTools.length; i++) {
    if (rawTools[i].phase === 'failed') lastFailedIdx = i;
  }
  for (let i = 0; i < rawTools.length; i++) {
    const step = rawTools[i];
    if (step.phase !== 'failed') {
      step.recoveryStatus = null;
      continue;
    }
    if (step.explicitRecoveryStatus === 'recovered') {
      step.recoveryStatus = 'recovered';
      continue;
    }
    const category = step.activity?.category || '';
    const hasLaterSuccess = rawTools.slice(i + 1).some(later =>
      later.phase === 'done' && (
        later.tool === step.tool ||
        (category && later.activity?.category === category)
      )
    );
    const recoveredByCompletion = cloudStatus === 'completed' && (hasLaterSuccess || hasRecoveredEvent);
    const blockedByTerminalFailure = ['failed', 'needs_review'].includes(cloudStatus) && i === lastFailedIdx && !hasLaterSuccess;
    if ((hasLaterSuccess || recoveredByCompletion || (hasRecoveredEvent && !blockedByTerminalFailure)) && !blockedByTerminalFailure) {
      step.recoveryStatus = 'recovered';
    } else if (!isTerminal && active) {
      step.recoveryStatus = 'pending';
    } else {
      step.recoveryStatus = 'unrecovered';
    }
  }
  return rawTools;
}

export function summarizeJobActivityStatus({
  cloudStatus = '',
  active = false,
  recoveredCount = 0,
  unrecoveredCount = 0,
  failureCode = '',
  deliverables = [],
} = {}) {
  if (cloudStatus === 'completed') {
    if (recoveredCount > 0) {
      return { code: 'recovered', label: 'Hoàn thành · Đã khắc phục lỗi', tone: 'recovered' };
    }
    return { code: 'completed', label: 'Hoàn thành', tone: 'done' };
  }
  if (cloudStatus === 'cancelled') {
    return { code: 'cancelled', label: 'Đã hủy', tone: 'cancelled' };
  }
  if (cloudStatus === 'needs_review') {
    if (failureCode === 'VERIFY_FAILED') {
      return { code: 'unverified', label: 'Chưa xác minh kết quả', tone: 'warning' };
    }
    if (/CDP|CONSENT|PERMISSION|APPROVAL/i.test(failureCode)) {
      return { code: 'needs_user_action', label: 'Cần người dùng xác nhận', tone: 'warning' };
    }
    return { code: 'unverified', label: 'Cần kiểm tra lại', tone: 'warning' };
  }
  if (cloudStatus === 'failed') {
    return { code: 'failed', label: 'Thất bại', tone: 'error' };
  }
  if (cloudStatus === 'verifying') {
    return { code: 'verifying', label: 'Đang xác minh kết quả', tone: 'running' };
  }
  if (active || ['queued', 'starting', 'running'].includes(cloudStatus)) {
    return { code: 'running', label: 'Đang thực hiện', tone: 'running' };
  }
  if (unrecoveredCount > 0) {
    return { code: 'failed', label: 'Gặp lỗi công cụ', tone: 'error' };
  }
  return { code: 'running', label: 'Đang xử lý', tone: 'running' };
}

export function filterDeveloperTrace(steps, filter = 'all') {
  const list = Array.isArray(steps) ? steps : [];
  if (filter === 'failed') {
    return list.filter(s => s.kind === 'tool' && s.phase === 'failed' && s.recoveryStatus !== 'recovered');
  }
  if (filter === 'recovered') {
    return list.filter(s => s.kind === 'tool' && s.phase === 'failed' && s.recoveryStatus === 'recovered');
  }
  return list;
}

export function correlateActivityEvents({ events, active = false, cloudStatus = '', artifacts = [], task = '' } = {}) {
  const source = Array.isArray(events) ? events : [];
  const persistedSources = new Set(source.filter(e => e?.sourceSeq != null).map(e => String(e.sourceSeq)));
  const seenKeys = new Set();
  const deduped = [];
  for (let i = 0; i < source.length; i++) {
    const e = source[i];
    if (!e || typeof e !== 'object') continue;
    if (e.sourceSeq == null && e.seq != null && persistedSources.has(String(e.seq))) continue;
    const dedupKey = e.sourceSeq != null
      ? `src:${e.sourceSeq}`
      : e.seq != null
      ? `seq:${e.seq}`
      : null;
    if (dedupKey) {
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
    }
    deduped.push({ event: e, index: i });
  }
  const toMs = value => (typeof value === 'number' ? value * 1000 : Date.parse(value) || 0);
  const ordered = deduped.sort((a, b) => {
    const diff = toMs(a.event.at) - toMs(b.event.at);
    if (diff !== 0) return diff;
    const seqA = Number(a.event.sourceSeq ?? a.event.seq ?? a.index);
    const seqB = Number(b.event.sourceSeq ?? b.event.seq ?? b.index);
    return seqA - seqB || a.index - b.index;
  });

  const details = [];
  const pending = new Map();
  const pendingById = new Map();
  const stages = new Set();
  let hasRecoveredEvent = false;
  let failureCode = '';
  let minAtMs = Infinity;
  let maxAtMs = 0;

  for (const { event, index } of ordered) {
    const evMs = toMs(event.at);
    if (evMs > 0) {
      if (evMs < minAtMs) minAtMs = evMs;
      if (evMs > maxAtMs) maxAtMs = evMs;
    }
    const type = String(event.type || event.event_type || '');
    if (type === 'tool.recovered') {
      hasRecoveredEvent = true;
      continue;
    }
    if (['tool.started', 'tool.completed', 'tool.failed'].includes(type)) {
      const description = typeof event.payload?.description === 'string'
        ? redactUiText(event.payload.description, 220)
        : '';
      const tool = typeof event.payload?.tool === 'string' && event.payload.tool ? event.payload.tool : 'unknown';
      const runtime = typeof event.payload?.runtime === 'string' ? event.payload.runtime : '';
      const toolCallId = typeof event.payload?.toolCallId === 'string' && event.payload.toolCallId
        ? event.payload.toolCallId
        : typeof event.payload?.id === 'string' && event.payload.id
        ? event.payload.id
        : '';
      const meta = event.payload?.activity;
      const fallbackCat = typeof event.payload?.category === 'string' ? event.payload.category : '';
      const rawCat = meta?.category || fallbackCat;
      const activity = ['technical', 'file', 'source', 'spreadsheet', 'browser', 'application'].includes(rawCat)
        ? {
            category: rawCat,
            action: String(meta?.action || event.payload?.action || '').slice(0, 35),
            target: redactUiText(typeof (meta?.target ?? event.payload?.target) === 'string' ? (meta?.target ?? event.payload?.target) : '', 90),
            sheet: redactUiText(typeof meta?.sheet === 'string' ? meta.sheet : '', 65),
          }
        : null;
      const errorCode = typeof event.payload?.errorCode === 'string' ? redactUiText(event.payload.errorCode, 48) : '';
      const errorSummary = typeof event.payload?.errorSummary === 'string' ? redactUiText(event.payload.errorSummary, 160) : '';
      const durationMs = Number.isFinite(event.payload?.durationMs) ? Number(event.payload.durationMs) : null;
      const explicitRecovery = typeof event.payload?.recoveryStatus === 'string' ? event.payload.recoveryStatus : '';

      if (type === 'tool.started') {
        const step = {
          key: 'tool-' + (toolCallId || index),
          toolCallId,
          runtime,
          label: description || 'Đang sử dụng công cụ',
          kind: 'tool',
          tool,
          activity,
          phase: 'running',
          startedAtMs: toMs(event.payload?.startedAt) || evMs || 0,
          durationMs: null,
          errorCode: '',
          errorSummary: '',
          explicitRecoveryStatus: '',
          recoveryStatus: null,
        };
        details.push(step);
        if (toolCallId) pendingById.set(toolCallId, step);
        if (!pending.has(tool)) pending.set(tool, []);
        pending.get(tool).push(step);
      } else {
        let started = toolCallId ? pendingById.get(toolCallId) : null;
        if (started) {
          pendingById.delete(toolCallId);
          const q = pending.get(tool);
          if (q) {
            const idx = q.indexOf(started);
            if (idx >= 0) q.splice(idx, 1);
          }
        } else if (!toolCallId) {
          started = pending.get(tool)?.shift() || null;
          if (started?.toolCallId) pendingById.delete(started.toolCallId);
        }
        const computedDuration = durationMs != null
          ? durationMs
          : (started?.startedAtMs && evMs >= started.startedAtMs ? evMs - started.startedAtMs : null);
        if (started) {
          started.label = description || started.label;
          started.phase = type === 'tool.failed' ? 'failed' : 'done';
          started.activity = activity || started.activity;
          started.runtime = runtime || started.runtime;
          started.durationMs = computedDuration;
          started.errorCode = errorCode || started.errorCode;
          started.errorSummary = errorSummary || started.errorSummary;
          started.explicitRecoveryStatus = explicitRecovery || started.explicitRecoveryStatus;
        } else {
          details.push({
            key: 'tool-' + (toolCallId || index),
            toolCallId,
            runtime,
            label: description || 'Thao tác công cụ',
            kind: 'tool',
            tool,
            activity,
            phase: type === 'tool.failed' ? 'failed' : 'done',
            startedAtMs: evMs || 0,
            durationMs: computedDuration,
            errorCode,
            errorSummary,
            explicitRecoveryStatus: explicitRecovery,
            recoveryStatus: null,
          });
        }
      }
      continue;
    }

    const stage = type === 'job.completed.recovered' ? 'job.completed' : type;
    if (stage === 'job.failed' && event.payload?.errorCode) {
      failureCode = String(event.payload.errorCode);
    }
    const entry = KNOWN_STAGES.find(([name]) => name === stage);
    if (!entry || stages.has(stage)) continue;
    if (
      ['job.completed', 'job.cancelled', 'job.failed'].includes(stage) &&
      !(
        (stage === 'job.completed' && cloudStatus === 'completed') ||
        (stage === 'job.cancelled' && cloudStatus === 'cancelled') ||
        (stage === 'job.failed' && ['failed', 'needs_review'].includes(cloudStatus))
      )
    ) {
      continue;
    }
    stages.add(stage);
    details.push({
      key: 'stage-' + stage,
      kind: stage,
      label: stage === 'job.failed' ? jobFailureText(event.payload?.errorCode, event.payload?.httpStatus) : entry[1],
      phase: stage === 'job.failed' ? 'failed' : stage === 'job.cancel.requested' ? 'running' : 'done',
    });
  }

  const rawTools = details.filter(s => s.kind === 'tool');
  resolveToolRecovery(rawTools, { hasRecoveredEvent, active, cloudStatus });

  const failures = rawTools.filter(s => s.phase === 'failed').length;
  const recoveredCount = rawTools.filter(s => s.phase === 'failed' && s.recoveryStatus === 'recovered').length;
  const unrecoveredTools = rawTools.filter(s => s.phase === 'failed' && s.recoveryStatus === 'unrecovered');
  const pendingErrorCount = rawTools.filter(s => s.phase === 'failed' && s.recoveryStatus === 'pending').length;
  const unrecoveredCount = unrecoveredTools.length;
  const lastUnrecovered = unrecoveredTools.at(-1) || null;

  const grouped = new Map();
  const showSource = /(?:\bcode\b|\bscript\b|\bpython\b|\bjavascript\b|\btypescript\b|\brefactor\b|\bdebug\b|lập trình|mã nguồn|sửa code|viết code|chỉnh code|fix bug)/i.test(task);
  const hasDomainTool = rawTools.some(s => s.activity && ['spreadsheet', 'browser', 'application'].includes(s.activity.category));
  const labelFor = meta => {
    const subject = meta.target ? ' "' + meta.target + '"' : '';
    const sheet = meta.sheet ? ' (sheet ' + meta.sheet + ')' : '';
    if (meta.category === 'source') {
      if (meta.action === 'create') return 'Tạo script' + subject;
      if (meta.action === 'search') return 'Tìm kiếm trong mã nguồn' + subject;
      if (meta.action === 'read') return 'Đọc mã nguồn' + subject;
      return 'Cập nhật script' + subject;
    }
    if (meta.category === 'spreadsheet') {
      return (meta.action === 'read' ? 'Đọc bảng tính' : meta.action === 'create' ? 'Tạo bảng tính' : meta.action === 'update' ? 'Cập nhật bảng tính' : 'Xử lý bảng tính') + subject + sheet;
    }
    if (meta.category === 'file') {
      return (meta.action === 'read' ? 'Đọc file' : meta.action === 'create' ? 'Tạo file' : meta.action === 'delete' ? 'Xóa file' : 'Cập nhật file') + subject;
    }
    if (meta.category === 'browser') {
      return meta.action === 'open' ? 'Mở ' + (meta.target || 'trình duyệt') : meta.action === 'fill' ? 'Nhập dữ liệu trên trang web' : meta.action === 'click' ? 'Chọn mục trên trang web' : 'Thao tác trên trang web';
    }
    if (meta.category === 'application') return 'Mở ' + (meta.target || 'ứng dụng');
    if (meta.category === 'technical') {
      if (meta.action === 'python') return 'Chạy script Python';
      if (meta.action === 'recalc') return 'Tính toán lại công thức bảng tính';
      if (meta.action === 'verify') return 'Kiểm tra file kết quả';
      if (meta.action === 'test') return 'Chạy kiểm thử';
    }
    return '';
  };

  for (const step of rawTools) {
    const meta = step.activity;
    if (!meta || step.phase === 'failed') continue;
    if (meta.category === 'technical' && !['python', 'recalc', 'verify', 'test'].includes(meta.action)) continue;
    if ((meta.category === 'source' && !showSource) && hasDomainTool) continue;
    const label = labelFor(meta);
    if (!label) continue;
    const key = [meta.category, meta.action, meta.target, meta.sheet].join('|');
    const existing = grouped.get(key);
    if (existing) {
      existing.count++;
      if (step.phase === 'running') existing.phase = 'running';
      else if (existing.phase !== 'running') existing.phase = 'done';
    } else {
      grouped.set(key, { key, label, phase: step.phase, count: 1 });
    }
  }

  const meaningful = [...grouped.values()].slice(-5);
  const deliverables = Array.isArray(artifacts) ? artifacts.filter(f => typeof f?.name === 'string') : [];
  const spanMs = maxAtMs > minAtMs && Number.isFinite(minAtMs) ? maxAtMs - minAtMs : 0;
  const sumDurationMs = rawTools.reduce((acc, s) => acc + (Number.isFinite(s.durationMs) ? s.durationMs : 0), 0);
  const totalDurationText = formatActivityDuration(spanMs > 0 ? spanMs : sumDurationMs > 0 ? sumDurationMs : NaN);
  const statusSummary = summarizeJobActivityStatus({
    cloudStatus,
    active,
    recoveredCount,
    unrecoveredCount,
    failureCode,
    deliverables,
  });

  return {
    details,
    rawTools,
    meaningful,
    failures,
    recoveredCount,
    unrecoveredCount,
    pendingErrorCount,
    lastUnrecovered,
    deliverables,
    totalDurationText,
    statusSummary,
  };
}
