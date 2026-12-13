// 쪽 그림 한 장 올리기 — 「만들기 시작」에서 받은 표(up)가 있어야 한다
import { sign, okCode, okVer, putPage } from '../../../lib/store.js';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req) {
  try {
    const q = new URL(req.url).searchParams;
    const code = q.get('c'), ver = q.get('v'), owner = q.get('o'), i = Number(q.get('i'));
    if (!okCode(code) || !okVer(ver) || !/^[0-9a-f]{24}$/.test(owner || '') || q.get('up') !== sign(`u:${owner}:${code}:${ver}`)) return Response.json({ error: '올리기 표가 맞지 않아요.' }, { status: 403 });
    if (!Number.isInteger(i) || i < 1 || i > 400) return Response.json({ error: '쪽 번호가 올바르지 않아요.' }, { status: 400 });
    const buf = Buffer.from(await req.arrayBuffer());
    if (buf.length < 100 || buf.length > 4 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return Response.json({ error: '쪽 그림을 읽지 못했어요.' }, { status: 400 });
    await putPage(code, ver, i, buf);
    return Response.json({ ok: true });
  } catch (e) {
    console.error('page', e);
    return Response.json({ error: '올리지 못했어요.' }, { status: 500 });
  }
}
