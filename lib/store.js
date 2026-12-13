// 전자책 보관 — Vercel Blob 보관함
//   b/<코드>.json          전자책 한 권의 정보(제목·쪽수·크기·판 번호)
//   p/<코드>/<판>/<쪽>.jpg  쪽 그림
//   o/<주인 열쇠>.json      그 원장님이 만든 전자책 목록
// 읽을 때는 list()를 쓰지 않는다(무료·유료 모두 「고급 작업」 횟수를 아끼려고) — 주소를 계산해서 바로 읽는다.
import { put, del, list } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

// 보관함 열쇠가 없을 때(내 컴퓨터 시험)는 .data/blob 폴더에 저장하고 /api/local 로 읽는다 — 실제 보관함은 안 건드림
const LOCAL = () => !process.env.BLOB_READ_WRITE_TOKEN && !process.env.VERCEL;
export const LOCAL_DIR = path.join(process.cwd(), '.data', 'blob');
const lput = async (p, body) => { const f = path.join(LOCAL_DIR, p); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };

const TOKEN = () => process.env.BLOB_READ_WRITE_TOKEN || '';
// 열쇠 모양: vercel_blob_rw_<보관함ID>_<비밀> → 공개 주소 https://<보관함id>.public.blob.vercel-storage.com
export const blobBase = () => {
  if (LOCAL()) return '/api/local';
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(TOKEN());
  return m ? `https://${m[1].toLowerCase()}.public.blob.vercel-storage.com` : '';
};
const SECRET = () => process.env.EBOOK_SECRET || 'guide-ebook-dev';
export const sign = (s) => crypto.createHmac('sha256', SECRET()).update(String(s)).digest('hex').slice(0, 32);
export const ownerKey = (phone) => crypto.createHash('sha256').update(SECRET() + ':owner:' + phone).digest('hex').slice(0, 24);
export const okCode = (c) => /^[a-z0-9]{6,8}$/.test(String(c || ''));
export const okVer = (v) => /^[a-z0-9]{6,12}$/.test(String(v || ''));
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const makeCode = (n = 6) => Array.from(crypto.randomBytes(n), (b) => ABC[b % ABC.length]).join('');

async function readJson(p) {
  if (LOCAL()) { try { return JSON.parse(await fs.readFile(path.join(LOCAL_DIR, p), 'utf8')); } catch { return null; } }
  const base = blobBase(); if (!base) return null;
  try {
    const r = await fetch(`${base}/${p}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
const writeJson = (p, obj) => LOCAL() ? lput(p, JSON.stringify(obj)) : put(p, JSON.stringify(obj), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });

export const readBook = (code) => (okCode(code) ? readJson(`b/${code}.json`) : null);
export const writeBook = (code, obj) => writeJson(`b/${code}.json`, obj);
export const readOwner = async (key) => (await readJson(`o/${key}.json`)) || { books: [] };
export const writeOwner = (key, obj) => writeJson(`o/${key}.json`, obj);
export const pageUrl = (code, ver, i) => `${blobBase()}/p/${code}/${ver}/${String(i).padStart(3, '0')}.jpg`;
export const putPage = (code, ver, i, buf) => LOCAL() ? lput(`p/${code}/${ver}/${String(i).padStart(3, '0')}.jpg`, buf) : put(`p/${code}/${ver}/${String(i).padStart(3, '0')}.jpg`, buf, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'image/jpeg', cacheControlMaxAge: 31536000 });

// 예전 판의 쪽 그림 지우기(책을 새로 바꿨을 때) · 책 지우기
export async function removePages(code, keepVer) {
  if (LOCAL()) { const d = path.join(LOCAL_DIR, 'p', code); const vs = await fs.readdir(d).catch(() => []); for (const v of vs) if (v !== keepVer) await fs.rm(path.join(d, v), { recursive: true, force: true }); return vs.length; }
  let cursor; const urls = [];
  do {
    const r = await list({ prefix: `p/${code}/`, cursor, limit: 1000 });
    for (const b of r.blobs) if (!keepVer || !b.pathname.startsWith(`p/${code}/${keepVer}/`)) urls.push(b.url);
    cursor = r.hasMore ? r.cursor : null;
  } while (cursor);
  for (let i = 0; i < urls.length; i += 200) await del(urls.slice(i, i + 200));
  return urls.length;
}
export const removeBook = async (code) => { await removePages(code, ''); if (LOCAL()) { await fs.rm(path.join(LOCAL_DIR, 'b', code + '.json'), { force: true }); return; } await del(`${blobBase()}/b/${code}.json`).catch(() => {}); };
