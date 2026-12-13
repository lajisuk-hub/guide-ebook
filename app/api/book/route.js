// 원장님 화면용 창구 — 들어오기 · 전자책 만들기 시작 · 마무리 · 지우기
import { checkMember } from '../../../lib/og.js';
import { sign, ownerKey, okCode, okVer, makeCode, readBook, writeBook, readOwner, writeOwner, removePages, removeBook, blobBase } from '../../../lib/store.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => Response.json({ error }, { status });
const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export async function POST(req) {
  try {
    const b = await req.json();
    if (!blobBase()) return bad('보관함이 아직 연결되지 않았어요.', 500);

    if (b.action === 'login') {
      const who = await checkMember(b.name, b.phone);
      if (who.error) return bad(who.error, who.status || 400);
      const owner = ownerKey(who.phone);
      const mine = await readOwner(owner);
      return Response.json({ ok: true, name: who.name, owner, tok: sign('o:' + owner), center: who.center, ogBook: who.book, making: who.making, books: mine.books || [] });
    }

    // 여기부터는 들어올 때 받은 표(tok)가 있어야 한다
    if (!/^[0-9a-f]{24}$/.test(String(b.owner || '')) || b.tok !== sign('o:' + b.owner)) return bad('다시 들어와 주세요.', 401);
    const mine = await readOwner(b.owner);
    // 방금 만든 책이 목록 파일에 아직 안 보일 수 있어, 화면이 알고 있는 목록도 함께 본다(책 파일의 주인 표시로 다시 확인)
    const owns = async (code) => { if (!okCode(code)) return null; const bk = await readBook(code); return bk && bk.owner === b.owner ? bk : null; };

    if (b.action === 'start') {
      const n = Number(b.count) || 0;
      if (n < 1 || n > 400) return bad('쪽수가 1~400쪽인 PDF만 올릴 수 있어요.');
      let code = '';
      if (b.code) { if (!(await owns(b.code))) return bad('바꿀 전자책을 찾지 못했어요.', 404); code = b.code; }
      else {
        if ((mine.books || []).length >= 20) return bad('전자책은 20권까지 만들 수 있어요. 안 쓰는 책을 지워 주세요.');
        for (let i = 0; i < 6 && !code; i += 1) { const c = makeCode(); if (!(await readBook(c))) code = c; }
        if (!code) code = makeCode(8);
      }
      const ver = makeCode(8);
      return Response.json({ ok: true, code, ver, up: sign(`u:${b.owner}:${code}:${ver}`) });
    }

    if (b.action === 'finish') {
      if (!okCode(b.code) || !okVer(b.ver) || b.up !== sign(`u:${b.owner}:${b.code}:${b.ver}`)) return bad('올리기 표가 맞지 않아요. 처음부터 다시 해 주세요.', 403);
      const old = await readBook(b.code);
      if (old && old.owner !== b.owner) return bad('다른 분의 전자책이에요.', 403);
      const n = Number(b.count) || 0;
      if (n < 1 || n > 400) return bad('쪽수를 확인하지 못했어요.');
      const now = new Date().toISOString();
      const rec = { code: b.code, ver: b.ver, n, w: Math.round(Number(b.w) || 1240), h: Math.round(Number(b.h) || 1754), title: clip(b.title, 60) || '운영안내서', center: clip(b.center, 40), from: b.from === 'og' ? 'og' : 'file', owner: b.owner, createdAt: old?.createdAt || now, updatedAt: now };
      await writeBook(b.code, rec);
      const item = { code: rec.code, title: rec.title, center: rec.center, n: rec.n, updatedAt: now, from: rec.from };
      const books = [item, ...(Array.isArray(b.known) ? b.known : mine.books || []).filter((x) => x && okCode(x.code) && x.code !== rec.code)].slice(0, 20);
      await writeOwner(b.owner, { books: books.map((x) => ({ code: x.code, title: clip(x.title, 60), center: clip(x.center, 40), n: Number(x.n) || 0, updatedAt: String(x.updatedAt || ''), from: x.from === 'og' ? 'og' : 'file' })) });
      if (old && old.ver !== rec.ver) await removePages(b.code, rec.ver).catch(() => {});
      return Response.json({ ok: true, book: item, books });
    }

    if (b.action === 'rename') {
      const bk = await owns(b.code); if (!bk) return bad('전자책을 찾지 못했어요.', 404);
      const rec = { ...bk, title: clip(b.title, 60) || bk.title, center: clip(b.center, 40), updatedAt: new Date().toISOString() };
      await writeBook(b.code, rec);
      const books = (Array.isArray(b.known) ? b.known : mine.books || []).map((x) => (x.code === b.code ? { ...x, title: rec.title, center: rec.center } : x));
      await writeOwner(b.owner, { books });
      return Response.json({ ok: true, books });
    }

    if (b.action === 'delete') {
      const bk = await owns(b.code); if (!bk) return bad('전자책을 찾지 못했어요.', 404);
      await removeBook(b.code);
      const books = (Array.isArray(b.known) ? b.known : mine.books || []).filter((x) => x.code !== b.code);
      await writeOwner(b.owner, { books });
      return Response.json({ ok: true, books });
    }
    return bad('알 수 없는 요청이에요.');
  } catch (e) {
    console.error('book', e);
    return bad('잠시 문제가 생겼어요. 다시 눌러 주세요.', 500);
  }
}
