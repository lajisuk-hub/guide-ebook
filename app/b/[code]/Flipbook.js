'use client';
// 부모님이 보는 화면 — 책장처럼 넘겨 보는 전자책
// 넘김은 직접 만든 것(12-14): 종이 한 장이 책등을 축으로 살짝 휘면서 넘어간다(잡고 끌면 손을 따라옴).
import { useEffect, useRef, useState } from 'react';

const K = 16;         // 종이 한 장을 세로로 나눈 조각 수(휘어 보이게)
const BEND = 78;     // 가장 많이 휠 때의 각도
const TIME = 980;    // 한 장 넘기는 시간(ms)
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
// 종이는 책등 쪽은 덜 휘고 바깥쪽(잡는 쪽)이 더 많이 휜다 — 조각마다 휘는 몫
const WT = (() => { const a = []; let sum = 0; for (let i = 1; i < K; i += 1) { const v = Math.pow(i / (K - 1), 1.6) + 0.15; a.push(v); sum += v; } return a.map((v) => v / sum); })();

// 종이 넘기는 소리 — 녹음 파일 없이 그 자리에서 만든다(바스락 + 스윽). 누른 뒤에만 소리가 나므로 브라우저가 막지 않는다.
let actx = null;
function paperSound(len) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!actx) actx = new AC(); if (actx.state === 'suspended') actx.resume();
    const dur = Math.max(0.22, Math.min(0.55, 0.5 * len)), sr = actx.sampleRate, n = Math.floor(sr * dur);
    const buf = actx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / n;
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 1.6) * (0.55 + 0.45 * Math.sin(t * 38) * Math.sin(t * 11)); // 스윽 하고 커졌다 작아짐 + 잔떨림
      const crackle = Math.random() < 0.012 ? (Math.random() * 2 - 1) * 0.9 : 0;                                              // 바스락
      const w = Math.random() * 2 - 1; last = last * 0.35 + w * 0.65;
      d[i] = (last * 0.8 + crackle) * env;
    }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    const now = actx.currentTime; bp.frequency.setValueAtTime(1500, now); bp.frequency.linearRampToValueAtTime(4200, now + dur * 0.55); bp.frequency.linearRampToValueAtTime(2400, now + dur);
    const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const g = actx.createGain(); g.gain.value = 0.32;
    src.connect(bp); bp.connect(hp); hp.connect(g); g.connect(actx.destination); src.start();
  } catch (e) {}
}

export default function Flipbook({ title, center, pages, w, h }) {
  const stage = useRef(null), eng = useRef(null), curRef = useRef(0);
  const [cur, setCur] = useState(0);
  const [two, setTwo] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [hint, setHint] = useState(true);
  const [snd, setSnd] = useState(true); const sndRef = useRef(true);
  const N = pages.length, ratio = w / h;

  useEffect(() => {
    let dead = false, timer = null, mode = '';
    const el = stage.current;
    const warm = {}; // 미리 불러 둔 그림
    const feed = (at) => { for (let i = Math.max(0, at - 3); i <= Math.min(N - 1, at + 6); i += 1) if (!warm[i]) { const im = new Image(); im.src = pages[i]; warm[i] = im; } };

    const build = () => {
      if (!el || dead) return;
      const availW = el.clientWidth, availH = el.clientHeight;
      const isTwo = availW >= 700 && availW > availH * 1.05;
      const m = (isTwo ? 'L' : 'P') + availW + 'x' + availH;
      if (m === mode) return; mode = m;
      if (eng.current) eng.current.stop();
      el.innerHTML = '';
      const pw = Math.floor(Math.min(isTwo ? availW / 2 : availW, availH * ratio) / 2) * 2, ph = Math.round(pw / ratio);
      const S = isTwo ? Math.floor(N / 2) + 1 : N;                      // 펼침 수
      const L = (s) => (isTwo ? (2 * s - 1 < N ? 2 * s - 1 : -1) : -1); // 그 펼침의 왼쪽 쪽
      const R = (s) => { const i = isTwo ? 2 * s : s; return i < N ? i : -1; };
      const shiftOf = (s) => (!isTwo ? 0 : L(s) < 0 ? -pw / 2 : R(s) < 0 ? pw / 2 : 0); // 표지·끝 쪽은 혼자 가운데로
      let s = Math.min(S - 1, isTwo ? Math.ceil(curRef.current / 2) : curRef.current);

      const clip = document.createElement('div'); clip.className = 'bclip'; clip.style.cssText = `width:${isTwo ? pw * 2 : pw}px;height:${ph}px;${isTwo ? '' : 'overflow:hidden;'}`;
      const bk = document.createElement('div'); bk.className = 'bk'; bk.style.cssText = `width:${pw * 2}px;height:${ph}px;perspective:${pw * 6}px;${isTwo ? '' : `margin-left:${-pw}px;`}`;
      const mk = (cls) => { const d = document.createElement('div'); d.className = 'sp ' + cls; d.style.width = pw + 'px'; d.innerHTML = '<span class="pgn"></span><img alt="" draggable="false"><i class="shade"></i>'; bk.appendChild(d); return d; };
      const sl = mk('l'), sr = mk('r'); sr.style.left = pw + 'px';
      const leaf = document.createElement('div'); leaf.className = 'leaf'; leaf.style.cssText = `left:${pw}px;width:${pw}px;height:${ph}px;display:none`;
      const sw = pw / K, strips = []; let parent = leaf;
      for (let i = 0; i < K; i += 1) {
        const st = document.createElement('div'); st.className = 'strip'; st.style.cssText = `left:${i === 0 ? 0 : sw}px;width:${sw + 0.6}px;height:${ph}px`;
        st.innerHTML = '<i class="f"></i><i class="b"></i>';
        parent.appendChild(st); parent = st; strips.push(st);
      }
      bk.appendChild(leaf); clip.appendChild(bk); el.appendChild(clip);

      const put = (box, i) => { const im = box.querySelector('img'); box.style.visibility = i < 0 ? 'hidden' : 'visible'; if (i >= 0) { box.querySelector('.pgn').textContent = i + 1; if (im.dataset.i !== String(i)) { im.dataset.i = i; im.src = pages[i]; im.alt = `${i + 1}쪽`; } } box.classList.toggle('more', i >= 0 && (box === sr ? i < N - 1 : i > 0)); };
      const face = (sel, i, back) => strips.forEach((st, k) => { const f = st.querySelector(sel); f.style.backgroundImage = i < 0 ? 'none' : `linear-gradient(rgba(0,0,0,var(--sh)),rgba(0,0,0,var(--sh))),url("${pages[i]}")`; f.style.backgroundSize = `${pw}px ${ph}px`; f.style.backgroundPosition = `${-(back ? pw - (k + 1) * sw : k * sw)}px 0`; });
      const rest = () => { leaf.style.display = 'none'; put(sl, L(s)); put(sr, R(s)); sl.querySelector('.shade').style.opacity = 0; sr.querySelector('.shade').style.opacity = 0; bk.style.transform = `translateX(${shiftOf(s)}px)`; const c = isTwo ? (s === 0 ? 0 : L(s)) : s; curRef.current = c; setCur(c); feed(c); };

      let base = -1, raf = 0, anim = null;
      // 넘기는 중의 한 장면: base 펼침에서 base+1 로 p(0~1)만큼, dir 은 움직이는 방향(휘는 쪽)
      const frame = (b, p, dir) => {
        if (base !== b) { base = b; put(sl, L(b)); put(sr, R(b + 1)); face('.f', R(b), false); face('.b', L(b + 1), true); leaf.style.display = 'block'; }
        const sn = Math.sin(Math.PI * p), bend = BEND * sn * dir;
        let ang = -180 * p + bend * 0.42; // 책등에 붙은 첫 조각의 각도
        ang = Math.min(0, Math.max(-180, ang));
        strips[0].style.transform = `rotateY(${ang}deg)`;
        let tip = 0; // 종이 끝이 화면에서 어디까지 오는지(쪽 너비의 몇 배, 오른쪽 +)
        const light = (a) => { const c = Math.cos(a * Math.PI / 180); return c; };
        for (let i = 0; i < K; i += 1) {
          if (i > 0) { const d = -bend * WT[i - 1]; ang += d; strips[i].style.transform = `rotateY(${d}deg)`; }
          const c = light(ang); tip += c / K;
          // 빛을 마주 보는 조각은 밝고, 옆으로 선 조각은 어둡다 → 휜 면이 둥글게 보인다
          strips[i].style.setProperty('--shf', (c > 0 ? 0.02 + 0.30 * (1 - c) : 0).toFixed(3));
          strips[i].style.setProperty('--shb', (c < 0 ? 0.03 + 0.26 * (1 + c) : 0).toFixed(3));
        }
        // 종이가 아래 쪽에 드리우는 그림자 — 종이 끝을 따라 움직인다
        const shR = sr.querySelector('.shade'), shL = sl.querySelector('.shade');
        shR.style.width = Math.min(100, Math.max(0, tip) * 100 + 14) + '%'; shR.style.opacity = (tip > 0 ? 0.55 * sn : 0).toFixed(3);
        shL.style.width = Math.min(100, Math.max(0, -tip) * 100 + 14) + '%'; shL.style.opacity = (tip < 0 ? 0.55 * sn : 0).toFixed(3);
        bk.style.transform = `translateX(${shiftOf(b) + (shiftOf(b + 1) - shiftOf(b)) * ease(p)}px)`;
      };
      const settle = (b, p) => { cancelAnimationFrame(raf); anim = null; base = -1; s = p >= 0.5 ? b + 1 : b; rest(); };
      const run = (b, from, to, dir) => {
        const t0 = performance.now(), dur = Math.max(160, TIME * Math.abs(to - from));
        anim = { b, to };
        if (sndRef.current && Math.abs(to - from) > 0.25) paperSound(Math.abs(to - from));
        const step = (now) => { const t = Math.min(1, (now - t0) / dur), p = from + (to - from) * ease(t); frame(b, p, dir); if (t < 1) raf = requestAnimationFrame(step); else settle(b, to); };
        raf = requestAnimationFrame(step);
      };
      const finish = () => { if (anim) settle(anim.b, anim.to); };
      const next = () => { finish(); setHint(false); if (s < S - 1) run(s, 0, 1, 1); };
      const prev = () => { finish(); setHint(false); if (s > 0) run(s - 1, 1, 0, -1); };
      const goto = (i) => { finish(); setHint(false); s = Math.max(0, Math.min(S - 1, isTwo ? Math.ceil(i / 2) : i)); rest(); };

      // 손가락·마우스로 잡고 끌기
      let drag = null;
      const span = pw * (isTwo ? 1.7 : 0.9);
      const down = (e) => { if (e.button > 0) return; finish(); drag = { x: e.clientX, t: performance.now(), moved: false, dir: 0, b: -1, p: 0, lx: e.clientX, lt: performance.now(), v: 0 }; };
      const move = (e) => {
        if (!drag) return; const dx = e.clientX - drag.x;
        if (!drag.moved) { if (Math.abs(dx) < 8) return; drag.moved = true; drag.dir = dx < 0 ? 1 : -1; drag.b = drag.dir > 0 ? (s < S - 1 ? s : -1) : (s > 0 ? s - 1 : -1); setHint(false); try { bk.setPointerCapture(e.pointerId); } catch (e2) {} }
        if (drag.b < 0) return;
        const now = performance.now(); drag.v = (e.clientX - drag.lx) / Math.max(1, now - drag.lt); drag.lx = e.clientX; drag.lt = now;
        const q = Math.max(0, Math.min(1, Math.abs(dx) / span)) * (Math.sign(dx) === -drag.dir ? 1 : 0);
        drag.p = drag.dir > 0 ? q : 1 - q; frame(drag.b, Math.max(0.001, Math.min(0.999, drag.p)), drag.dir);
      };
      const up = (e) => {
        const d = drag; drag = null; if (!d) return;
        if (!d.moved) { // 그냥 누름 → 오른쪽은 다음, 왼쪽은 앞
          const r = bk.getBoundingClientRect(), x = e.clientX - r.left - pw; // 책등 기준
          if (isTwo ? x > 0 : x > pw * 0.35) next(); else prev(); return;
        }
        if (d.b < 0) return;
        const fast = Math.abs(d.v) > 0.45 && Math.sign(d.v) === -d.dir;
        const goOn = fast || (d.dir > 0 ? d.p > 0.3 : d.p < 0.7);
        const to = d.dir > 0 ? (goOn ? 1 : 0) : (goOn ? 0 : 1);
        run(d.b, d.p, to, to > d.p ? 1 : -1);
      };
      bk.addEventListener('pointerdown', down); bk.addEventListener('pointermove', move); bk.addEventListener('pointerup', up); bk.addEventListener('pointercancel', () => { if (drag && drag.moved && drag.b >= 0) run(drag.b, drag.p, drag.dir > 0 ? 0 : 1, -drag.dir); drag = null; });

      eng.current = { next, prev, goto, stop: () => { cancelAnimationFrame(raf); } };
      setTwo(isTwo); rest();
    };

    build();
    const onResize = () => { clearTimeout(timer); timer = setTimeout(build, 250); };
    window.addEventListener('resize', onResize);
    const onKey = (e) => { if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') eng.current?.next(); if (e.key === 'ArrowLeft' || e.key === 'PageUp') eng.current?.prev(); if (e.key === 'Escape') setZoom(false); };
    window.addEventListener('keydown', onKey);
    try { if (localStorage.getItem('ebook-sound') === 'off') { sndRef.current = false; setSnd(false); } } catch (e) {}
    const t2 = setTimeout(() => setHint(false), 6000);
    return () => { dead = true; clearTimeout(timer); clearTimeout(t2); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey); eng.current?.stop(); eng.current = null; };
  }, []);

  // 두 쪽 펼침일 때 지금 보이는 쪽들 (표지는 혼자)
  const shown = !two ? [cur] : cur === 0 ? [0] : [cur, cur + 1].filter((i) => i < N);
  const label = shown.map((i) => i + 1).join('–');
  const toggleSnd = () => { const v = !sndRef.current; sndRef.current = v; setSnd(v); try { localStorage.setItem('ebook-sound', v ? 'on' : 'off'); } catch (e) {} if (v) paperSound(0.6); };
  const full = () => { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen?.(); else d.requestFullscreen?.().catch(() => {}); };

  return (
    <main className="viewer">
      <header className="vhead"><b>{center}</b><span>{title}</span></header>
      <div className="stage" ref={stage} />
      {hint && <div className="hint">👆 책장을 누르거나 옆으로 밀어 넘겨 보세요</div>}
      <footer className="vbar">
        <button type="button" onClick={() => eng.current?.prev()} disabled={cur === 0} aria-label="앞 쪽">◀</button>
        <input type="range" min="0" max={N - 1} value={cur} onChange={(e) => eng.current?.goto(+e.target.value)} aria-label="쪽 이동" />
        <span className="pno">{label} <i>/ {N}</i></span>
        <button type="button" onClick={() => eng.current?.next()} disabled={shown[shown.length - 1] >= N - 1} aria-label="다음 쪽">▶</button>
        <button type="button" className="tool" onClick={toggleSnd} aria-label={snd ? '소리 끄기' : '소리 켜기'} title={snd ? '종이 소리 끄기' : '종이 소리 켜기'}>{snd ? '🔊' : '🔇'}</button>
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
