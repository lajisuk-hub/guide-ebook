// 운영안내서 과정에서 만든 책 PDF를 브라우저가 읽을 수 있게 건네주는 창구 (보관함 주소만 허용)
export const runtime = 'edge';
export async function GET(req) {
  const u = new URL(req.url).searchParams.get('u') || '';
  let t; try { t = new URL(u); } catch { return new Response('bad', { status: 400 }); }
  if (t.protocol !== 'https:' || !t.hostname.endsWith('.public.blob.vercel-storage.com')) return new Response('bad', { status: 400 });
  const r = await fetch(t.toString(), { cache: 'no-store' });
  if (!r.ok) return new Response('not found', { status: 404 });
  return new Response(r.body, { headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store', ...(r.headers.get('content-length') ? { 'content-length': r.headers.get('content-length') } : {}) } });
}
