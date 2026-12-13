'use client';
// 부모님이 보는 화면 — 책장처럼 넘겨 보는 전자책
import { useEffect, useRef, useState } from 'react';

const loadScript = (src) => new Promise((ok, no) => {
  if (document.querySelector(`script[src="${src}"]`)) return window.St ? ok() : setTimeout(ok, 300);
  const t = document.createElement('script'); t.src = src; t.onload = ok; t.onerror = () => no(new Error('load')); document.head.appendChild(t);
});

export default function Flipbook({ title, center, pages, w, h }) {
  const stage = useRef(null), pfRef = useRef(null), curRef = useRef(0), modeRef = useRef('');
  const [cur, setCur] = useState(0);
  const [two, setTwo] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [hint, setHint] = useState(true);
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState(false); // 넘기는 중
  const N = pages.length, ratio = w / h;

  useEffect(() => {
    let dead = false, timer = null;
    const feed = (holder, at) => { // 지금 쪽 가까이의 그림만 불러온다
      holder.querySelectorAll('img[data-src]').forEach((im) => { const i = +im.dataset.i; if (i >= at - 3 && i <= at + 6) { im.src = im.dataset.src; im.removeAttribute('data-src'); } });
    };
    const build = () => {
      const el = stage.current; if (!el || dead) return;
      const availW = el.clientWidth, availH = el.clientHeight;
      const wantTwo = availW >= 700 && availW > availH * 1.05;
      const mode = (wantTwo ? 'L' : 'P') + availW + 'x' + availH;
      if (mode === modeRef.current) return; modeRef.current = mode;
      if (pfRef.current) { try { pfRef.current.destroy(); } catch (e) {} pfRef.current = null; }
      el.innerHTML = '';
      const bw = Math.floor(Math.min(availW, availH * ratio * (wantTwo ? 2 : 1)) / 4) * 4; // 4의 배수 → 표지를 가운데로 옮길 때 소수점 픽셀이 안 생겨 그림이 안 흐려짐
      const box = document.createElement('div'); box.className = 'bookbox'; box.style.width = bw + 'px'; box.style.setProperty('--shift', (bw / 4) + 'px');
      const holder = document.createElement('div'); box.appendChild(holder); el.appendChild(box);
      pages.forEach((u, i) => { const d = document.createElement('div'); d.className = 'pg'; d.innerHTML = `<span class="pgn">${i + 1}</span><img alt="${i + 1}쪽" data-i="${i}" data-src="${u}" draggable="false">`; holder.appendChild(d); });
      feed(holder, curRef.current);
      const pf = new window.St.PageFlip(holder, { width: 600, height: Math.round(600 / ratio), size: 'stretch', minWidth: wantTwo ? 100 : Math.ceil(bw / 2) + 2, maxWidth: 3000, minHeight: 100, maxHeight: 4000, showCover: true, usePortrait: true, mobileScrollSupport: true, maxShadowOpacity: 0.35, flippingTime: 750, startPage: curRef.current, drawShadow: true, swipeDistance: 20 });
      pf.loadFromHTML(holder.querySelectorAll('.pg'));
      pf.on('flip', (e) => { curRef.current = e.data; setCur(e.data); setHint(false); feed(holder, e.data); });
      // 넘기기 시작하는 순간 책을 가운데로 — 표지가 열리면서 자연스럽게 펼쳐지게(12-14)
      pf.on('changeState', (e) => setBusy(e.data === 'flipping' || e.data === 'user_fold'));
      pfRef.current = pf; setTwo(wantTwo); setCur(curRef.current);
    };
    loadScript('/page-flip.js').then(() => { if (!dead) build(); }).catch(() => setFail(true));
    const onResize = () => { clearTimeout(timer); timer = setTimeout(build, 250); };
    window.addEventListener('resize', onResize);
    const onKey = (e) => { if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') pfRef.current?.flipNext(); if (e.key === 'ArrowLeft' || e.key === 'PageUp') pfRef.current?.flipPrev(); if (e.key === 'Escape') setZoom(false); };
    window.addEventListener('keydown', onKey);
    const t2 = setTimeout(() => setHint(false), 6000);
    return () => { dead = true; clearTimeout(timer); clearTimeout(t2); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); try { pfRef.current?.destroy(); } catch (e) {} pfRef.current = null; modeRef.current = ''; };
  }, []);

  // 두 쪽 펼침일 때 지금 보이는 쪽들 (표지는 혼자)
  const shown = !two ? [cur] : cur === 0 ? [0] : (() => { const a = cur % 2 === 1 ? cur : cur - 1; return [a, a + 1].filter((i) => i < N); })();
  const label = shown.map((i) => i + 1).join('–');
  const go = (i) => { const pf = pfRef.current; if (!pf) return; pf.turnToPage(i); curRef.current = i; setCur(i); setHint(false); const hd = stage.current; if (hd) hd.querySelectorAll('img[data-src]').forEach((im) => { const k = +im.dataset.i; if (k >= i - 3 && k <= i + 6) { im.src = im.dataset.src; im.removeAttribute('data-src'); } }); };
  const full = () => { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen?.(); else d.requestFullscreen?.().catch(() => {}); };

  if (fail) return (<main className="viewer"><div className="plain">{pages.map((u, i) => <img key={i} src={u} alt={`${i + 1}쪽`} loading="lazy" />)}</div></main>);
  return (
    <main className="viewer">
      <header className="vhead"><b>{center}</b><span>{title}</span></header>
      <div className={'stage' + (busy ? '' : two && cur === 0 ? ' atcover' : two && N % 2 === 0 && cur >= N - 1 ? ' atend' : '')} ref={stage} />
      {hint && <div className="hint">👆 책 모서리를 누르거나 옆으로 밀어 넘겨 보세요</div>}
      <footer className="vbar">
        <button type="button" onClick={() => pfRef.current?.flipPrev()} disabled={cur === 0} aria-label="앞 쪽">◀</button>
        <input type="range" min="0" max={N - 1} value={cur} onChange={(e) => go(+e.target.value)} aria-label="쪽 이동" />
        <span className="pno">{label} <i>/ {N}</i></span>
        <button type="button" onClick={() => pfRef.current?.flipNext()} disabled={shown[shown.length - 1] >= N - 1} aria-label="다음 쪽">▶</button>
        <button type="button" className="tool" onClick={() => setZoom(true)}>🔍<em> 크게</em></button>
        <button type="button" className="tool full" onClick={full}>⛶<em> 전체 화면</em></button>
      </footer>
      {zoom && (<div className="zoom" onClick={() => setZoom(false)}>
        <button type="button" className="zx">✕ 닫기</button>
        <div className="zin" onClick={(e) => e.stopPropagation()}>{shown.map((i) => <img key={i} src={pages[i]} alt={`${i + 1}쪽`} />)}</div>
      </div>)}
    </main>
  );
}
