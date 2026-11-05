// Reject PEM private keys in releases without treating a standalone marker
// embedded in compiled executables as a secret. Preserve strict scanning for
// scripts/configuration, and require a complete PEM block in native binaries.
const HEADER=/-----BEGIN ((?:[A-Z]+ )*PRIVATE KEY)-----/g;
const EXECUTABLE=/\.(?:exe|dll|node|pyd|so|dylib)$/i;
const MAX_PEM_BODY=1024*1024;

export function containsPrivateKeyMaterial(bytes,relativePath=''){
  const text=Buffer.isBuffer(bytes)?bytes.toString('latin1'):String(bytes);
  // Keep original fail-closed guard for scripts, text, JSON and documentation.
  if(!EXECUTABLE.test(relativePath))return /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/.test(text);
  for(const match of text.matchAll(HEADER)){
    const from=match.index+match[0].length;
    const footer='-----END '+match[1]+'-----';
    const to=text.indexOf(footer,from);
    if(to<0||to-from>MAX_PEM_BODY)continue;
    const raw=text.slice(from,to).trim();
    const body=raw.replace(/^(?:(?:Proc-Type|DEK-Info):[^\r\n]*\r?\n)+\r?\n/i,'');
    const base64=body.replace(/\s+/g,'');
    if(base64.length>=64&&base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return true;
  }
  return false;
}
