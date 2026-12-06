// Fermat public browser contract. Never persist or log lookup inputs or responses.
// Both option1 (name/date) and option2 (phone) are confirmed in supplied network traces.
export const FERMAT_AJAX = 'https://olympic.fermat.edu.vn/wp-admin/admin-ajax.php';

// Keep a numeric keyboard on mobile; users never need to type a slash.
export function formatBirthday(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function lookupPayload({ exam, mode, phone, name, birthday, consent }) {
  if (consent !== true || typeof exam !== 'string' || !/^\d{1,9}$/.test(exam))
    throw Error('Chọn kỳ thi và xác nhận quyền tra cứu.');
  const body = new URLSearchParams({ action:'my_special_ajax_call', name:'', birthday:'', thi:exam, phone:'', option:'' });
  if (mode === 'phone') {
    if (typeof phone !== 'string' || !/^0\d{9}$/.test(phone.trim()))
      throw Error('Nhập số điện thoại đăng ký gồm 10 chữ số.');
    body.set('phone', phone.trim());
    body.set('option','option2');
  } else if (mode === 'name') {
    const n = typeof name === 'string' ? name.trim() : '';
    const m = typeof birthday === 'string' && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(/^\d{8}$/.test(birthday.trim()) ? formatBirthday(birthday) : birthday.trim());
    if (n.length < 2 || n.length > 120 || !/^[\p{L}\p{M} .'-]+$/u.test(n) || !m)
      throw Error('Nhập họ tên và ngày sinh theo định dạng dd/mm/yyyy.');
    const [d,month,y]=m.slice(1).map(Number);
    const date=new Date(Date.UTC(y,month-1,d));
    if (y < 1900 || date.getTime() > Date.now() || date.getUTCFullYear() !== y ||
        date.getUTCMonth() !== month-1 || date.getUTCDate() !== d)
      throw Error('Ngày sinh không hợp lệ.');
    body.set('name',n); body.set('birthday',m[0]); body.set('option','option1');
  } else throw Error('Hình thức tra cứu không hợp lệ.');
  return body;
}

export function parseFermatRecords(raw, payload) {
  const failure = status => ({status, records:[]});
  if (typeof raw !== 'string' || raw.length > 128000) return failure('unrecognized');
  let html=raw.trim();
  if(!html || html==='0' || html==='-1') return failure('unrecognized');
  if(html.startsWith('{') || html.startsWith('"')) {
    try {
      const decoded=JSON.parse(html);
      if(decoded?.success===false) return failure('unrecognized');
      html=typeof decoded==='string'?decoded:typeof decoded?.data==='string'?decoded.data:decoded?.data?.html;
      if(typeof html!=='string'||html.length>128000) return failure('unrecognized');
    } catch { return failure('unrecognized'); }
  }
  // This is a narrow parser for the observed Fermat UL/LI/SPAN/STRONG contract,
  // not a general HTML sanitizer. No upstream markup is ever mounted in the DOM.
  const decodeText = input => input.replace(/<br\s*\/?>/gi,' ').replace(/<[^>]*>/g,' ')
    .replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos|nbsp);/gi,(full,token)=>{
      const key=token.toLowerCase();
      if(key[0]!=='#') return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[key]??full;
      const cp=key.startsWith('#x')?parseInt(key.slice(2),16):Number(key.slice(1));
      return cp>0&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):'';
    }).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
  const labelKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[:\s]+$/,'').trim();
  const identityKey = value => value.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g,' ').trim();
  const chunks=[];
  for(const match of html.matchAll(/<ul\b([^>]*)>([\s\S]*?)<\/ul\s*>/gi)){
    const cls=/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(match[1]);
    if(!(cls?.[1]??cls?.[2]??'').split(/\s+/).includes('view-ts')) continue;
    chunks.push(match[2]);
    if(chunks.length>24) return failure('ambiguous');
  }
  if(!chunks.length) return failure('unrecognized');
  const records=[], identities=new Set();
  const allowed = new Map([['khoi / cap do thi','Khối / Cấp độ thi'],['vong thi','Vòng thi'],['diem','Điểm'],['giai','Giải'],['thoi gian thi','Thời gian thi']]);
  const valuesOk = v => v.length>0 && v.length<=240 && !/[<>]/.test(v);
  for(const chunk of chunks){
    const map=new Map();
    for(const li of chunk.matchAll(/<li\b[^>]*>\s*<span\b[^>]*>([\s\S]*?)<\/span\s*>\s*<strong\b[^>]*>([\s\S]*?)<\/strong\s*>\s*<\/li\s*>/gi)){
      const key=labelKey(decodeText(li[1]));
      if(map.has(key)) return failure('unrecognized');
      map.set(key,decodeText(li[2]));
    }
    const id=map.get('sbd(id exam)'), name=map.get('ho ten'), birthday=map.get('ngay sinh');
    if(!id || !/^[\p{L}\d_-]{1,40}$/u.test(id) || !name || !birthday || !/^\d{2}\/\d{2}\/\d{4}$/.test(birthday)) return failure('unrecognized');
    identities.add(JSON.stringify([id.toUpperCase(),identityKey(name),birthday]));
    if(payload?.get('option')==='option1' && (identityKey(name)!==identityKey(payload.get('name')||'')||birthday!==payload.get('birthday'))) return failure('ambiguous');
    const round=map.get('vong thi'), score=map.get('diem'), award=map.get('giai');
    if(!round || !score || !award || ![round,score,award].every(valuesOk)) return failure('unrecognized');
    if(!/^(?:\d{1,5}(?:[.,]\d{1,3})?(?:\s*\/\s*\d{1,5}(?:[.,]\d{1,3})?)?|chưa có kết quả)$/iu.test(score)) return failure('unrecognized');
    const fields=[];
    for(const [key,label] of allowed){
      const value=map.get(key);
      if(value && value!=='/' && valuesOk(value)) fields.push({label,value});
    }
    const status=labelKey(score)==='chua co ket qua'?'pending':'scored';
    // School, venue, Zoom credentials, candidate identity and ticket URLs are
    // deliberately not included. The organizer link remains the route to these.
    records.push({round,status,fields});
  }
  if(identities.size!==1) return failure('ambiguous');
  return {status:'ok',records};
}

// Worker-to-provider fetch. Browser-only options are intentionally absent.
// Manual redirects work on older Workers runtimes and never forward the POST.
export class FermatUpstreamError extends Error {
  constructor(code, upstreamStatus = null) {
    super(code);
    this.name = 'FermatUpstreamError';
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}
export async function requestLookup(payload,{ signal, fetcher=fetch }={}) {
  let response;
  try {
    response = await fetcher(FERMAT_AJAX,{
      method:'POST',redirect:'manual',cache:'no-store',signal,
      headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},
      body:payload.toString()
    });
  } catch {
    throw new FermatUpstreamError(signal?.aborted ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_NETWORK');
  }
  if(response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(()=>{});
    throw new FermatUpstreamError('UPSTREAM_REDIRECT', response.status);
  }
  if(!response.ok) {
    await response.body?.cancel().catch(()=>{});
    throw new FermatUpstreamError('UPSTREAM_HTTP', response.status);
  }
  const reader=response.body?.getReader();
  if(!reader) throw new FermatUpstreamError('UPSTREAM_BODY');
  const decoder=new TextDecoder();
  let size=0, text='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>128000) throw new FermatUpstreamError('UPSTREAM_TOO_LARGE');
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } catch(error) {
    if(error instanceof FermatUpstreamError) throw error;
    throw new FermatUpstreamError(signal?.aborted ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_BODY');
  } finally { await reader.cancel().catch(()=>{}); }
}

export async function requestLookupViaWorker(payload, { signal, fetcher = fetch } = {}) {
  const response = await fetcher('/api/exams/fermat/lookup', {
    method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
    cache: 'no-store', referrerPolicy: 'no-referrer', signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      exam: payload.get('thi'), mode: payload.get('option') === 'option1' ? 'name' : 'phone',
      name: payload.get('name'), birthday: payload.get('birthday'), phone: payload.get('phone'), consent: true
    })
  });
  if (response.status === 503) throw Error('Tra cứu nội bộ chưa khả dụng. Hãy tra cứu trực tiếp trên Fermat.');
  if (response.status === 429) throw Error('Quá nhiều yêu cầu. Hãy thử lại sau hoặc tra cứu trực tiếp trên Fermat.');
  if (!response.ok) {
    const data = await response.json().catch(()=>null);
    const code = data?.code;
    const status = data?.upstreamStatus;
    const messages = {
      UPSTREAM_REDIRECT:'Fermat yêu cầu chuyển hướng',
      UPSTREAM_HTTP:'Fermat trả lỗi HTTP',
      UPSTREAM_TIMEOUT:'Fermat phản hồi quá thời gian',
      UPSTREAM_NETWORK:'Không kết nối được máy chủ Fermat',
      UPSTREAM_BODY:'Không đọc được phản hồi Fermat',
      UPSTREAM_TOO_LARGE:'Phản hồi Fermat vượt giới hạn'
    };
    const detail = typeof code === 'string' && Object.hasOwn(messages, code) ? messages[code] : 'Không đọc được kết quả từ Fermat';
    const suffix = Number.isInteger(status) && status >= 300 && status <= 599 ? ' ('+status+')' : '';
    throw Error('Lỗi tra cứu: '+detail+suffix+'. Hãy tra cứu trực tiếp trên Fermat.');
  }
  return response.json();
}
