// MCP JSON-RPC POST request limits. OAuth endpoints have independent limits.
export const MAX_MCP_BODY_BYTES = 8 * 1024 * 1024;
export class RequestBodyTooLarge extends Error {
  constructor() { super('Request body too large'); this.name = 'RequestBodyTooLarge'; }
}

export function readBoundedBody(req, maxBytes = MAX_MCP_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const declared = req.headers?.['content-length'];
    if (declared !== undefined && (!/^\d+$/.test(String(declared))
        || !Number.isSafeInteger(Number(declared)) || Number(declared) > maxBytes)) {
      req.pause?.();
      reject(new RequestBodyTooLarge());
      return;
    }
    let size = 0, settled = false;
    const chunks = [];
    const clean = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAbort);
    };
    const fail = error => {
      if (settled) return;
      settled = true;
      clean();
      req.pause?.();
      reject(error);
    };
    const onData = chunk => {
      size += chunk.byteLength;
      if (size > maxBytes) { fail(new RequestBodyTooLarge()); return; }
      chunks.push(chunk);
    };
    const onEnd = () => {
      if (settled) return;
      settled = true;
      clean();
      resolve(Buffer.concat(chunks, size).toString('utf8'));
    };
    const onError = error => fail(error);
    const onAbort = () => fail(new Error('request_aborted'));
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onError);
    req.once('aborted', onAbort);
  });
}
