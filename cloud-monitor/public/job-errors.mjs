export function jobFailureText(code, httpStatus = null) {
  if (code === 'OPENAI_AUTH_FAILED') {
    const status = Number(httpStatus) === 403 ? 403 : 401;
    return `Không thể xác thực OpenAI API key (${status}). Vui lòng kiểm tra cấu hình API key trên PC.`;
  }
  if (code === 'OPENAI_API_KEY_MISSING') return 'Chưa cấu hình OpenAI API key trên PC. LinSuMi không thể gọi mô hình.';
  if (code === 'BYOK_CREDENTIAL_UNAVAILABLE') return 'Không lấy được API Key cá nhân cho job này. Kiểm tra Key trong Settings → AI.';
  if (code === 'BYOK_CREDENTIAL_REQUIRED') return 'Job yêu cầu API Key cá nhân nhưng Agent chưa nhận được Key.';
  if (code === 'BYOK_JOB_METADATA_INVALID') return 'Cấu hình job API Key cá nhân không hợp lệ. Hãy tạo job mới.';
  if (code === 'byok_agent_upgrade_required') return 'PC Agent cần cập nhật để hỗ trợ API Key cá nhân.';
  if (code === 'OPENAI_CONNECTION_FAILED') return 'Không kết nối được tới OpenAI. Vui lòng kiểm tra mạng trên PC.';
  if (code === 'MCP_SESSION_EXPIRED') return 'Phiên MCP trên PC đã hết hạn (404). Đây không phải lỗi xác thực OpenAI.';
  if (code === 'needs_review' || code === 'VERIFY_FAILED') return 'Cần kiểm tra trước khi tiếp tục.';
  if (!code) return 'Không hoàn thành.';
  return `Không hoàn thành: ${code}`;
}

export function adminJobStatus({ status, errorCode, stage, finishedAt, jobId, httpStatus, relatedCode } = {}) {
  const when = finishedAt ? new Date(Number(finishedAt) * 1000).toLocaleString('vi-VN') : '';
  return ['Trạng thái:', status, errorCode, stage, when, jobId, httpStatus ? String(httpStatus) : '', relatedCode]
    .filter(Boolean)
    .join(' · ');
}
