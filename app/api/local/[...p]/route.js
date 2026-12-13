// 내 컴퓨터 시험 전용 — .data/blob 에 저장한 파일 보여 주기 (인터넷에 올라가면 쓰지 않음)
import fs from 'node:fs/promises';
import path from 'node:path';
import { LOCAL_DIR } from '../../../../lib/store.js';
export const dynamic = 'force-dynamic';
export async function GET(req, { params }) {
  if (process.env.VERCEL) return new Response('no', { status: 404 });
  const rel = (params.p || []).join('/');
  if (!/^[a-z0-9/._-]+$/i.test(rel) || rel.includes('..')) return new Response('bad', { status: 400 });
  try { const buf = await fs.readFile(path.join(LOCAL_DIR, rel)); return new Response(buf, { headers: { 'content-type': rel.endsWith('.json') ? 'application/json' : 'image/jpeg' } }); }
  catch { return new Response('none', { status: 404 }); }
}
