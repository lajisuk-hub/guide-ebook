// 운영안내서 과정 사이트(operation-guide-2027)에 「이 분이 수강생인지」·「만든 책이 있는지」 물어본다
const OG = () => process.env.OG_URL || 'https://operation-guide-2027.vercel.app';
export const digits = (s) => { const d = String(s || '').replace(/[^0-9]/g, ''); if (/^821[0-9]{8,9}$/.test(d)) return '0' + d.slice(2); if (/^8201[0-9]{8,9}$/.test(d)) return d.slice(2); return d; };

async function ask(action, name, phone) {
  const r = await fetch(OG() + '/api/iv', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, name, phone }), cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

// → { error } 또는 { center, book: {pdfUrl, fileName, doneAt, pages} | null, making }
export async function checkMember(name, phone) {
  name = String(name || '').trim(); const num = digits(phone);
  if (!name) return { error: '이름을 넣어 주세요.' };
  if (!num) return { error: '전화번호를 넣어 주세요.' };
  if (process.env.DEV_SKIP_CHECK === '1' && !process.env.VERCEL) return { name, phone: num, center: '', book: null, making: false };
  let a;
  try { a = await ask('bookStatus', name, phone); } catch { return { error: '수강생 확인을 하지 못했어요. 잠시 뒤 다시 해 주세요.', status: 503 }; }
  if (!a.ok) return { error: a.j.error || '수강생 확인을 하지 못했어요. 잠시 뒤 다시 해 주세요.', status: a.status };
  const b = a.j.book;
  const book = b && b.status === 'done' && b.pdfUrl ? { pdfUrl: b.pdfUrl, fileName: b.fileName || '', doneAt: b.doneAt || '', pages: b.pages || 0 }
    : b && b.last && b.last.pdfUrl ? { pdfUrl: b.last.pdfUrl, fileName: b.last.fileName || '', doneAt: b.last.doneAt || '', pages: 0 } : null;
  const making = Boolean(b && (b.status === 'queued' || b.status === 'building'));
  let center = '';
  try { const e = await ask('edits', name, phone); center = (e.j.basic && e.j.basic.name) || ''; } catch {}
  return { name, phone: num, center, book, making };
}
