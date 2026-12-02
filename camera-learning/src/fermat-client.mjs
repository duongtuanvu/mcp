// Fermat public browser contract. Never persist or log lookup inputs or responses.
// The phone option is observed in the user-supplied network trace; option1 is inferred
// from the two-option form and requires a real, authorized response test before release.
export const FERMAT_AJAX = 'https://olympic.fermat.edu.vn/wp-admin/admin-ajax.php';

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
    const m = typeof birthday === 'string' && /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(birthday.trim());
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

const normalize = s => String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[:\s]+$/,'').trim();
// Only score/award fields are accepted. Unknown response shapes fail closed.
// Never render or forward passwords, candidate identities, school, phone, or raw markup.
const safeLabels = new Map([['diem','Điểm'],['diem thi','Điểm thi'],['tong diem','Tổng điểm'],['ket qua','Kết quả'],['giai','Giải'],['giai thuong','Giải thưởng'],['huy chuong','Huy chương'],['xep hang','Xếp hạng'],['score','Điểm'],['total score','Tổng điểm'],['award','Giải thưởng'],['rank','Xếp hạng']]);
export function safeResultValue(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s=String(value).trim();
  // Intentionally narrow until an actual redacted result schema is available.
  return /^(?:\d{1,5}(?:[.,]\d{1,3})?(?:\s*\/\s*\d{1,5}(?:[.,]\d{1,3})?)?|(?:gold|silver|bronze|perfect scorer|honou?rable mention|participation|qualified|not qualified|vàng|bạc|đồng|giải vàng|giải bạc|giải đồng|khuyến khích|giải khuyến khích|điểm tuyệt đối|đạt|không đạt))$/iu.test(s) ? s : null;
}
export function normalizePairs(pairs) {
  const result=[];
  for (const [key,value] of pairs) {
    const label=safeLabels.get(normalize(key));
    const text=safeResultValue(value);
    if (label && text) {
      if (result.some(r=>r.label===label)) return []; // ambiguous multiple records
      result.push({label,value:text});
    }
  }
  return result;
}
export function resultFields(raw, parseHtml) {
  if (typeof raw !== 'string' || raw.length > 128000) return [];
  let value=raw.trim();
  if (!value || value==='0' || value==='-1') return [];
  try {
    const parsed=JSON.parse(value);
    const data=parsed?.data ?? parsed;
    if (typeof data==='string') value=data;
    else if (data && !Array.isArray(data) && typeof data==='object') {
      if (typeof data.html==='string') value=data.html;
      else return normalizePairs(Object.entries(data));
    } else return [];
  } catch { /* WordPress may return an HTML fragment instead of JSON. */ }
  return normalizePairs(parseHtml(value));
}

export async function requestLookup(payload,{ signal, fetcher=fetch }={}) {
  const response=await fetcher(FERMAT_AJAX,{
    method:'POST',mode:'cors',credentials:'omit',redirect:'error',
    cache:'no-store',referrerPolicy:'no-referrer',signal,
    body:payload
  });
  if(!response.ok) throw Error('Fermat chưa trả về kết quả hợp lệ.');
  const reader=response.body?.getReader();
  if(!reader) throw Error('Fermat không trả dữ liệu.');
  const decoder=new TextDecoder();
  let size=0, text='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>128000) throw Error('Kết quả vượt giới hạn hiển thị an toàn.');
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
