import { readBook, pageUrl, okCode } from '../../../lib/store.js';
import Flipbook from './Flipbook.js';
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const bk = okCode(params.code) ? await readBook(params.code) : null;
  const t = bk ? [bk.center, bk.title].filter(Boolean).join(' ') : '전자책';
  return { title: t, description: '책장을 넘기며 읽어 보세요.', openGraph: bk ? { title: t, description: '책장을 넘기며 읽어 보세요.', images: [pageUrl(bk.code, bk.ver, 1)] } : undefined };
}

export default async function Page({ params }) {
  const bk = okCode(params.code) ? await readBook(params.code) : null;
  if (!bk) return (<main className="none"><div className="nonebox"><h2>📖 전자책을 찾지 못했어요</h2><p>주소가 바뀌었거나 책이 내려갔을 수 있어요.<br />어린이집에 다시 물어봐 주세요.</p></div></main>);
  const pages = Array.from({ length: bk.n }, (_, i) => pageUrl(bk.code, bk.ver, i + 1));
  return <Flipbook title={bk.title} center={bk.center} pages={pages} w={bk.w} h={bk.h} />;
}
