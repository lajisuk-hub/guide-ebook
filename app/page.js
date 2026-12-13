'use client';
// 원장님 화면 — 운영안내서 PDF를 전자책으로 만들고 부모님용 QR·링크 받기
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

const WHO_KEY = 'guide-ebook-who';
const OG = 'https://operation-guide-2027.vercel.app';
const PAGE_W = 1400; // 쪽 그림 가로 크기(px)

const loadScript = (src) => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const t = document.createElement('script'); t.src = src; t.onload = ok; t.onerror = () => no(new Error('PDF 읽는 도구를 받지 못했어요. 인터넷을 확인해 주세요.')); document.head.appendChild(t);
});
const kdate = (s) => { const d = new Date(s); return isNaN(d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

async function post(body) {
  const r = await fetch('/api/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '연결이 잠시 끊겼어요. 다시 눌러 주세요.');
  return j;
}

export default function Home() {
  // (새 useState는 늘 맨 위에 — 일찍 끝내는 return보다 앞)
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState(null);          // {name, phone, owner, tok, center, ogBook, making}
  const [books, setBooks] = useState([]);
  const [gName, setGName] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [gErr, setGErr] = useState('');
  const [gBusy, setGBusy] = useState(false);
  const [center, setCenter] = useState('');
  const [title, setTitle] = useState('2027학년도 운영안내서');
  const [job, setJob] = useState(null);        // {msg, done, total}
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);  // 방금 만든 책 {code, title…}
  const [show, setShow] = useState('');        // QR을 펼쳐 볼 책 코드
  const [qr, setQr] = useState({});            // code → dataURL
  const [replace, setReplace] = useState(null); // 새 PDF로 바꿀 책
  const [copied, setCopied] = useState('');
  const fileRef = useRef(null);
  const makeRef = useRef(null);

  const urlOf = (code) => `${typeof window !== 'undefined' ? window.location.origin : ''}/b/${code}`;

  async function login(name, phone, quiet) {
    setGBusy(true); setGErr('');
    try {
      const j = await post({ action: 'login', name, phone });
      setMe({ name: j.name, phone, owner: j.owner, tok: j.tok, center: j.center, ogBook: j.ogBook, making: j.making });
      setBooks(j.books || []);
      setCenter((c) => c || j.center || (j.books && j.books[0] && j.books[0].center) || '');
      localStorage.setItem(WHO_KEY, JSON.stringify({ name, phone }));
    } catch (e) { if (!quiet) setGErr(e.message); else localStorage.removeItem(WHO_KEY); }
    setGBusy(false);
  }
  useEffect(() => {
    let who = null; try { who = JSON.parse(localStorage.getItem(WHO_KEY) || 'null'); } catch (e) {}
    if (who && who.name && who.phone) login(who.name, who.phone, true).finally(() => setReady(true)); else setReady(true);
    loadScript('/pdf.min.js').catch(() => {}); // 미리 받아 두기
  }, []);

  // QR 그림 만들기
  async function needQr(code) {
    if (qr[code]) return;
    const d = await QRCode.toDataURL(urlOf(code), { width: 720, margin: 2, errorCorrectionLevel: 'M' });
    setQr((q) => ({ ...q, [code]: d }));
  }
  useEffect(() => { if (result) needQr(result.code); }, [result]);
  useEffect(() => { if (show) needQr(show); }, [show]);

  // ── PDF → 쪽 그림 → 올리기 ──
  async function make(getBytes, from) {
    setErr(''); setResult(null);
    if (!center.trim()) { setErr('어린이집 이름을 먼저 적어 주세요.'); return; }
    const auth = { owner: me.owner, tok: me.tok };
    try {
      setJob({ msg: 'PDF를 읽고 있어요…', done: 0, total: 0 });
      const data = await getBytes();
      // ① 크롬과 같은 방식(PDFium)으로 그린다 — pdf.js 는 운영안내서의 형광펜(무늬 채움)을 분홍색으로 잘못 그린다(12-14)
      let fium = null;
      try {
        const m = await import(/* webpackIgnore: true */ '/pdfium/pdfium.js');
        if (!window.__fium) window.__fium = await m.PDFiumLibrary.init({ wasmUrl: '/pdfium/pdfium.wasm' });
        const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
        fium = await window.__fium.loadDocument(u8);
        if (!(fium.getPageCount() > 0)) { try { fium.destroy(); } catch (e2) {} fium = null; }
      } catch (e) { fium = null; }
      // ② 안 되면 예전 방식(pdf.js)
      let pdf = null;
      if (!fium) try { await loadScript('/pdf.min.js'); const pdfjsLib = window.pdfjsLib; pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js'; pdf = await pdfjsLib.getDocument({ data }).promise; } catch (e) { throw new Error(/password/i.test(String(e && e.message)) ? '암호가 걸린 PDF는 올릴 수 없어요. 암호를 풀어 다시 저장해 주세요.' : 'PDF 파일을 읽지 못했어요. 다른 PDF로 해 보시겠어요?'); }
      const total = fium ? fium.getPageCount() : pdf.numPages;
      if (total > 400) throw new Error('400쪽이 넘는 PDF는 올릴 수 없어요.');
      const st = await post({ action: 'start', ...auth, count: total, code: replace ? replace.code : undefined });
      let done = 0, w0 = 0, h0 = 0; const running = new Set();
      const upload = async (i, blob) => {
        const q = `/api/page?c=${st.code}&v=${st.ver}&o=${me.owner}&up=${st.up}&i=${i}`;
        for (let t = 0; ; t += 1) {
          try { const r = await fetch(q, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }); if (r.ok) break; if (r.status === 403) throw new Error('STOP'); throw new Error('retry'); }
          catch (e) { if (e.message === 'STOP' || t >= 3) throw new Error(`${i}쪽을 올리지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.`); await new Promise((s) => setTimeout(s, 1200 * (t + 1))); }
        }
        done += 1; setJob({ msg: '쪽 그림을 만들어 올리고 있어요', done, total });
      };
      setJob({ msg: '쪽 그림을 만들어 올리고 있어요', done: 0, total });
      const canvas = document.createElement('canvas');
      for (let i = 1; i <= total; i += 1) {
        if (fium) {
          const pg = fium.getPage(i - 1);
          const ow = pg.getOriginalSize().originalWidth || 595;
          const r = await pg.render({ scale: Math.min(3, PAGE_W / ow), render: 'bitmap' });
          canvas.width = r.width; canvas.height = r.height;
          canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.data.buffer, r.data.byteOffset, r.width * r.height * 4).slice(), r.width, r.height), 0, 0);
          try { pg.close(); } catch (e2) {}
        } else {
        const page = await pdf.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: Math.min(3, PAGE_W / v1.width) });
        canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise; // print: 탭을 숨겨도 멈추지 않게
        page.cleanup();
        }
        if (i === 1) { w0 = canvas.width; h0 = canvas.height; }
        let blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.84));
        if (blob && blob.size > 3.8 * 1024 * 1024) blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.6));
        if (!blob) throw new Error(`${i}쪽을 그림으로 바꾸지 못했어요.`);
        const p = upload(i, blob).finally(() => running.delete(p)); running.add(p);
        if (running.size >= 4) await Promise.race(running);
      }
      if (fium) { try { fium.destroy(); } catch (e2) {} }
      await Promise.all(running);
      setJob({ msg: '마무리하고 있어요…', done: total, total });
      const fin = await post({ action: 'finish', ...auth, code: st.code, ver: st.ver, up: st.up, count: total, w: w0, h: h0, title: title.trim(), center: center.trim(), from, known: books });
      setBooks(fin.books); setResult(fin.book); setReplace(null); setShow('');
      setTimeout(() => document.getElementById('result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (e) { setErr(e.message || '만들지 못했어요. 다시 눌러 주세요.'); }
    setJob(null);
  }
  const fromFile = (file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { setErr('PDF 파일만 올릴 수 있어요. 한글·파워포인트는 「PDF로 저장」한 뒤 올려 주세요.'); return; }
    if (file.size > 300 * 1024 * 1024) { setErr('300MB가 넘는 파일은 올릴 수 없어요.'); return; }
    make(async () => new Uint8Array(await file.arrayBuffer()), 'file');
  };
  const fromOg = () => make(async () => {
    const u = me.ogBook.pdfUrl;
    let r = await fetch(u).catch(() => null);
    if (!r || !r.ok) r = await fetch('/api/pdf?u=' + encodeURIComponent(u));
    if (!r.ok) throw new Error('만드신 책을 가져오지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    return new Uint8Array(await r.arrayBuffer());
  }, 'og');

  async function removeBook(b) {
    if (!window.confirm(`「${b.title}」 전자책을 지울까요?\n\n지우면 부모님께 보낸 QR과 링크가 더는 열리지 않아요. 되돌릴 수 없어요.`)) return;
    try { const j = await post({ action: 'delete', owner: me.owner, tok: me.tok, code: b.code, known: books }); setBooks(j.books); if (result && result.code === b.code) setResult(null); if (show === b.code) setShow(''); }
    catch (e) { alert(e.message); }
  }
  const copy = (text, key) => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => { setCopied(key); setTimeout(() => setCopied(''), 2000); }).catch(() => window.prompt('아래 글을 복사해 주세요.', text)); };
  const startReplace = (b) => { setReplace(b); setTitle(b.title); setCenter(b.center || center); setResult(null); setErr(''); setTimeout(() => makeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const logout = () => { localStorage.removeItem(WHO_KEY); setMe(null); setBooks([]); setResult(null); setShow(''); setReplace(null); };

  const Share = ({ b }) => {
    const u = urlOf(b.code);
    const msg = `[${b.center || center}] ${b.title}\n아래 주소를 누르면 책장을 넘기며 보실 수 있어요.\n${u}`;
    return (<div>
      <div className="qrrow">
        {qr[b.code] ? <img src={qr[b.code]} alt="전자책 QR" /> : <div style={{ width: 170, height: 170 }} />}
        <div style={{ flex: 1, minWidth: 230 }}>
          <div className="mute" style={{ fontWeight: 800 }}>부모님께 보낼 주소</div>
          <div className="link"><input readOnly value={u} onFocus={(e) => e.target.select()} /><button type="button" className="btn sm" onClick={() => copy(u, 'u' + b.code)}>{copied === 'u' + b.code ? '복사됨 ✔' : '복사'}</button></div>
          <div className="tools">
            <a className="btn sm gold" href={u} target="_blank" rel="noreferrer">📖 전자책 열어 보기</a>
            {qr[b.code] && <a className="btn sm" href={qr[b.code]} download={`${b.center || center || '어린이집'}_운영안내서_QR.png`}>⬇ QR 그림 저장</a>}
            <button type="button" className="btn sm gray" onClick={() => copy(msg, 'm' + b.code)}>{copied === 'm' + b.code ? '복사됨 ✔' : '💬 보낼 안내 글 복사'}</button>
          </div>
        </div>
      </div>
      <p className="mute" style={{ marginTop: 10 }}>· QR 그림은 가정통신문·현관 안내문·알림장에 넣어 쓰세요. 부모님은 휴대폰 카메라로 찍기만 하면 돼요(로그인 없음).<br />· 책 내용이 바뀌면 아래 「내 전자책」에서 <b>새 PDF로 바꾸기</b>를 누르세요. QR과 주소는 그대로예요.</p>
    </div>);
  };

  if (!ready) return (<main className="wrap"><p className="mute" style={{ textAlign: 'center', marginTop: 60 }}>잠시만 기다려 주세요…</p></main>);

  const Top = (<div className="top"><div className="in"><a className="homebtn" href={OG}>🏠 운영안내서 홈</a><h1>📖 운영안내서 전자책 만들기</h1><p>완성한 운영안내서를 <b>책장처럼 넘겨 보는 전자책</b>으로 만들어, 부모님께 <b>QR·링크</b>로 전해요.</p></div></div>);

  if (!me) return (<>{Top}<main className="wrap"><div className="card center">
    <h2>들어가기</h2><p className="mute">운영안내서 과정 홈페이지에 들어갈 때와 같은 <b>이름·전화번호</b>를 넣어 주세요.</p>
    <label className="f">이름</label><input className="t" value={gName} onChange={(e) => setGName(e.target.value)} placeholder="예) 홍길동" />
    <label className="f">전화번호</label><input className="t" value={gPhone} onChange={(e) => setGPhone(e.target.value)} placeholder="010-0000-0000" inputMode="tel" onKeyDown={(e) => { if (e.key === 'Enter') login(gName.trim(), gPhone); }} />
    <button type="button" className="btn wide" disabled={gBusy} onClick={() => login(gName.trim(), gPhone)}>{gBusy ? '확인하는 중…' : '들어가기'}</button>
    {gErr && <div className="err">{gErr}</div>}
  </div></main></>);

  const og = me.ogBook;
  const newer = og && og.doneAt ? books.find((b) => b.from === 'og' && b.updatedAt && Date.parse(og.doneAt) > Date.parse(b.updatedAt)) : null;

  return (<>{Top}<main className="wrap">
    <p className="mute" style={{ margin: '0 0 12px' }}>👤 {me.name} 원장님 · <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>다른 이름으로</a></p>

    {result && (<div className="card done" id="result">
      <h2>✅ 전자책이 만들어졌어요!</h2>
      <p><b>{result.title}</b> · {result.n}쪽</p>
      <Share b={result} />
    </div>)}

    {newer && !job && !replace && (<div className="note">🔔 운영안내서를 새로 만드셨네요. 전자책 「{newer.title}」은 예전 책이에요. <button type="button" className="btn sm gold" style={{ marginLeft: 6 }} onClick={() => startReplace(newer)}>새 책으로 바꾸기</button></div>)}

    <div className="card" ref={makeRef}>
      <h2>{replace ? '🔄 전자책을 새 책으로 바꾸기' : '① 전자책 만들기'}</h2>
      {replace && <div className="note" style={{ marginTop: 8 }}>「{replace.title}」의 내용만 새 책으로 바꿔요. <b>이미 보낸 QR과 주소는 그대로</b> 쓸 수 있어요. <button type="button" className="btn sm gray" style={{ marginLeft: 6 }} onClick={() => setReplace(null)}>바꾸지 않기</button></div>}
      <div className="two">
        <div><label className="f">어린이집 이름</label><input className="t" value={center} onChange={(e) => setCenter(e.target.value)} placeholder="예) 햇살어린이집" disabled={!!job} /></div>
        <div><label className="f">책 제목</label><input className="t" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="2027학년도 운영안내서" disabled={!!job} /></div>
      </div>
      <p className="mute">전자책 맨 위와 카톡으로 보냈을 때 보이는 이름이에요.</p>

      {job ? (<div style={{ marginTop: 12 }}>
        <b>⏳ {job.msg}{job.total ? ` (${job.done} / ${job.total}쪽)` : ''}</b>
        <div className="bar"><i style={{ width: `${job.total ? Math.max(3, (job.done / job.total) * 100) : 3}%` }} /></div>
        <div className="mute">100쪽이면 3~5분쯤 걸려요. 이 화면을 닫지 말고 기다려 주세요.</div>
      </div>) : (<div className="two" style={{ marginTop: 12 }}>
        <div className="pick">
          <h3>📘 만든 운영안내서 바로 가져오기</h3>
          {og ? (<><p className="mute grow">운영안내서 만들기에서 완성한 책이 있어요.<br /><b>{og.fileName || '운영안내서.pdf'}</b>{og.doneAt ? ` · ${kdate(og.doneAt)}에 만듦` : ''}</p>
            <button type="button" className="btn gold" onClick={fromOg}>이 책으로 {replace ? '바꾸기' : '전자책 만들기'}</button></>)
            : (<><p className="mute grow">{me.making ? '지금 운영안내서를 만드는 중이에요. 다 만들어진 뒤(15분쯤) 이 화면을 새로 고치면 가져올 수 있어요.' : '아직 완성한 운영안내서가 없어요. 「우리 원 운영안내서 만들기」에서 ③ 공백 맞추기까지 마치면 여기서 바로 가져올 수 있어요.'}</p>
              <a className="btn gray" href={OG + '/edit'} target="_blank" rel="noreferrer">운영안내서 만들기 열기 ↗</a></>)}
        </div>
        <div className="pick">
          <h3>📎 완성된 PDF 파일 올리기</h3>
          <p className="mute grow">컴퓨터에 있는 운영안내서 PDF를 올려요. 직접 만든 책이나 고쳐서 다시 저장한 PDF도 돼요. (400쪽·300MB까지)</p>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>PDF 골라서 {replace ? '바꾸기' : '전자책 만들기'}</button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; fromFile(f); }} />
        </div>
      </div>)}
      {err && <div className="err">⚠ {err}</div>}
    </div>

    <div className="card">
      <h2>② 내 전자책 <span className="mute">({books.length}권)</span></h2>
      {!books.length && <p className="mute">아직 만든 전자책이 없어요. 위에서 만들어 보세요.</p>}
      {books.map((b) => (<div key={b.code}>
        <div className="item">
          <div className="nm"><b>{b.title}</b><span className="mute">{b.center} · {b.n}쪽 · {kdate(b.updatedAt)} {b.from === 'og' ? '· 운영안내서에서 가져옴' : ''}</span></div>
          <div className="tools" style={{ marginTop: 0 }}>
            <a className="btn sm gold" href={urlOf(b.code)} target="_blank" rel="noreferrer">📖 열기</a>
            <button type="button" className="btn sm" onClick={() => setShow(show === b.code ? '' : b.code)}>{show === b.code ? 'QR 닫기' : 'QR·주소'}</button>
            <button type="button" className="btn sm gray" disabled={!!job} onClick={() => startReplace(b)}>🔄 새 PDF로 바꾸기</button>
            <button type="button" className="btn sm red" disabled={!!job} onClick={() => removeBook(b)}>지우기</button>
          </div>
        </div>
        {show === b.code && <div style={{ padding: '0 0 14px' }}><Share b={b} /></div>}
      </div>))}
    </div>

    <div className="card">
      <h2>💡 이렇게 쓰세요</h2>
      <p>1. 위에서 전자책을 만들어요. (운영안내서 만들기에서 완성한 책은 단추 하나로 가져와요)<br />2. <b>QR 그림</b>을 가정통신문이나 현관 안내문에 넣거나, <b>주소</b>를 알림장·카톡으로 보내요.<br />3. 부모님은 휴대폰으로 찍거나 눌러서, 책장을 넘기며 읽어요.</p>
      <p className="mute">주소를 아는 사람은 누구나 볼 수 있어요. 아이 얼굴이 나온 사진은 사용 동의를 받은 것만 넣어 주세요.</p>
    </div>
  </main></>);
}
