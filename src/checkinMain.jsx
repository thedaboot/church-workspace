import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { BTN_CONFIRM, BTN_CONFIRM_QUIET } from './components/buttons.js';
import logoLight from './assets/logo-light.webp';
import logoDark from './assets/logo-dark.webp';

// ============================================================================
// 주일 출석 — NFC 스티커·QR이 여는 로그인 없는 페이지 (사용자 결정 2026-11-28 · 시안 https://claude.ai/artifact/Wb2wDsmABe3gGELB1QrkRo)
// ----------------------------------------------------------------------------
// 입구 checkin.html(주소 /checkin) · 서버 api/checkin.js가 판정과 쓰기를 다 한다. **Supabase에 붙지 않는다.**
// 주소 끝 ?tag=1(NFC 스티커 · 안드로이드용 같은 주소 QR) · ?qr=1(포스터 QR)은 들어온 길로만 읽고 바로 지운다 —
// 탭이 다시 열리거나 방문 기록으로 들어와도 자동 출석되지 않게(옛 Netlify 페이지와 같은 판단).
// 폰은 사람을 기억한다(localStorage) — 스티커·QR로 들어오면 이름 입력 없이 바로 출석하고 그날 주보로 넘어간다.
// 문구는 사용자가 시안에서 고친 그대로다(2026-11-28).
// ============================================================================

const KEY = 'daboot_checkin_v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (patch) => { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch })); } catch { /* 저장 못 해도 출석은 된다 */ } };
function deviceId() {
  let d = load().device;
  if (!d) {
    d = (crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).slice(0, 64);
    save({ device: d });
  }
  return d;
}
// 들어온 길 — 읽고 주소에서 지운다
function takeVia() {
  try {
    const q = new URLSearchParams(location.search);
    const via = q.has('tag') ? 'tag' : q.has('qr') ? 'qr' : 'link';
    if (via !== 'link') {
      q.delete('tag'); q.delete('qr');
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    }
    return via;
  } catch { return 'link'; }
}
const VIA = takeVia();

const dayLabel = (date) => { const [, m, d] = String(date || '').split('-'); return m ? `${Number(m)}월 ${Number(d)}일` : ''; };
const timeLabel = (hm) => {
  const [h, mm] = String(hm || '').split(':').map(Number);
  if (Number.isNaN(h)) return '';
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(mm).padStart(2, '0')}`;
};

async function post(body) {
  const r = await fetch('/api/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, device: deviceId(), via: VIA }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || '출석을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  return j;
}

const CARD = 'bg-surface border border-line rounded-xl p-5 flex flex-col gap-3.5';
const BIG = `${BTN_CONFIRM} w-full min-h-12 text-[16px]`;
const BIG_QUIET = `${BTN_CONFIRM_QUIET} w-full min-h-12 text-[16px] border border-line bg-surface text-fg`;

// phase가 바뀌면 key가 바뀌어 안쪽이 다시 붙고, 그때 `.dc-screen`(index.css · 앱의 화면 전환과 같은 것)이 한 번 돈다.
// 위 여백은 화면 높이를 따라가고(작은 폰에서 2rem까지 줄어든다), 아래는 아이폰 홈 바를 피한다.
function Shell({ date, phase, children, center = false }) {
  return (
    <main className="min-h-dvh bg-canvas text-fg flex justify-center">
      <div key={phase} className={`dc-screen w-full max-w-[26rem] flex flex-col px-6 pt-[clamp(2rem,7vh,3.5rem)] pb-[max(2rem,env(safe-area-inset-bottom))] gap-7 ${center ? 'items-center' : ''}`}>
        {date && !center && <span className="text-[14px] font-semibold text-fg-muted">{dayLabel(date)} 주일 예배</span>}
        {children}
        <div className="flex-1" />
        {/* 맨 아래는 글자 대신 로고(사용자 지적 2026-11-28) — 앱 머리줄과 같은 라이트·다크 두 장 */}
        <span className="self-center" data-checkin-logo="">
          <img src={logoLight} alt="더다붓" className="h-9 w-auto dark:hidden" />
          <img src={logoDark} alt="더다붓" className="h-9 w-auto hidden dark:block" />
        </span>
      </div>
    </main>
  );
}

function App() {
  const [s, setS] = useState({ phase: 'loading' });
  const [name, setName] = useState(load().name || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const date = useRef('');

  const apply = (out) => {
    if (out.date) date.current = out.date;
    if (out.state === 'done') {
      save({ personId: out.personId, name: out.name });
      setS({ phase: 'done', ...out });
      // 잠시 뒤 그날 주보로(시안 '잠시 뒤에 주보로 넘어가요')
      setTimeout(() => { location.href = out.url; }, 2500);
    } else if (out.state === 'ask') {
      save({ personId: null });
      setS({ phase: 'form' });
    } else setS({ phase: out.state, ...out });
  };
  const run = async (body) => {
    setBusy(true); setErr('');
    try { apply(await post(body)); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/checkin', { cache: 'no-store' });
        const j = await r.json();
        date.current = j.date || '';
        if (j.state !== 'open') { setS({ phase: j.state }); return; }
        const mem = load();
        if (VIA !== 'link' && mem.personId) { setS({ phase: 'loading' }); await run({ personId: mem.personId, name: mem.name }); return; }
        setS({ phase: 'form' });
      } catch { setS({ phase: 'form' }); setErr('인터넷 연결을 확인하고 다시 시도해 주세요.'); }
    })();
  }, []);

  const d = date.current;
  const errLine = err && <p role="alert" className="text-[14px] font-semibold text-tag-red-fg">{err}</p>;

  if (s.phase === 'loading') return <Shell date={d} phase="loading"><p className="text-[15px] text-fg-muted" aria-live="polite">불러오는 중…</p></Shell>;

  if (s.phase === 'closed' || s.phase === 'noService') {
    const closed = s.phase === 'closed';
    return (
      <Shell phase={s.phase}>
        <div className={CARD} data-checkin={s.phase}>
          <h1 className="m-0 text-[20px] font-bold">{closed ? '지금은 출석 시간이 아니에요' : '아직 오늘 주보가 없어요'}</h1>
          <p className="m-0 text-[15px] leading-relaxed text-fg-secondary">{closed ? '주일 예배 전에 출석할 수 있어요.' : '주보가 등록되면 출석할 수 있어요.'}</p>
        </div>
      </Shell>
    );
  }

  if (s.phase === 'already') {
    return (
      <Shell date={d} phase="already">
        <div className={CARD} data-checkin="already">
          <h1 className="m-0 text-[20px] font-bold">{s.name} 님은 오늘 출석했어요</h1>
          <p className="m-0 text-[15px] leading-relaxed text-fg-secondary">본인은 한 번만 출석할 수 있어요.</p>
          <a href={s.url} className={BIG}>오늘 주보 확인</a>
        </div>
      </Shell>
    );
  }

  if (s.phase === 'done') {
    return (
      <Shell center phase="done">
        <div className="flex-1" />
        <div data-checkin="done" className="flex flex-col items-center gap-6 text-center">
          <svg viewBox="0 0 48 48" className="w-[72px] h-[72px]" aria-hidden="true">
            <circle className="dc-draw-ring" cx="24" cy="24" r="24" fill="var(--app-accent-weak)" style={{ transformOrigin: 'center' }} />
            <path className="dc-draw" pathLength="1" d="M15 24.5 21.5 31 34 18" style={{ animationDelay: '.28s' }}
              fill="none" stroke="var(--app-accent)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[clamp(21px,6.2vw,26px)] font-bold leading-snug">{s.name} 님, 출석했어요</h1>
            <span className="text-[15px] text-fg-muted">{dayLabel(s.date)} 주일 · {timeLabel(s.at)}</span>
          </div>
        </div>
        <div className="self-stretch flex flex-col items-center gap-2.5">
          <a href={s.url} className={BIG}>오늘 주보 확인</a>
          <span className="text-[13px] text-fg-muted">잠시 뒤에 주보로 넘어가요</span>
        </div>
      </Shell>
    );
  }

  if (s.phase === 'choose') {
    return (
      <Shell date={d} phase="choose">
        <h1 className="m-0 text-[clamp(21px,6.2vw,26px)] font-bold leading-snug">{s.name} 님, 어느 나무신가요?</h1>
        <div className="flex flex-col gap-2.5" data-checkin="choose">
          {s.choices.map(c => (
            <button key={c.id} type="button" disabled={busy} onClick={() => run({ personId: c.id, name: s.name })}
              className="min-h-14 px-[18px] rounded-xl border border-line bg-surface text-left text-[17px] font-semibold text-fg transition active:scale-[.98] disabled:opacity-40">{c.sun}</button>
          ))}
        </div>
        {errLine}
        <button type="button" className="self-start py-2.5 text-[15px] font-medium text-accent-text" onClick={() => setS({ phase: 'form' })}>이름 다시 입력</button>
      </Shell>
    );
  }

  if (s.phase === 'confirmNew') {
    return (
      <Shell date={d} phase="confirmNew">
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-[clamp(21px,6.2vw,26px)] font-bold leading-snug">{s.name} 님, 최근에 오셨나요?</h1>
          <p className="mt-1.5 mb-0 text-[15px] leading-relaxed text-fg-secondary">명단에 없는 이름이에요.<br />최근에 오셨으면 새가족으로 등록하고 출석할게요.</p>
        </div>
        <div className="flex flex-col gap-2.5" data-checkin="confirmNew">
          <button type="button" className={BIG} disabled={busy} onClick={() => run({ name: s.name, confirmNew: true })}>최근에 왔어요</button>
          <button type="button" className={BIG_QUIET} disabled={busy} onClick={() => setS({ phase: 'form' })}>이름 다시 입력</button>
        </div>
        {errLine}
      </Shell>
    );
  }

  // 이름 입력(첫 화면)
  return (
    <Shell date={d} phase="form">
      <h1 className="m-0 -mt-5 text-[clamp(21px,6.2vw,26px)] font-bold leading-snug">출석</h1>
      <form className={CARD} data-checkin="form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run({ name }); }}>
        <label htmlFor="checkin-name" className="text-[14px] font-semibold text-fg-secondary">이름</label>
        <input id="checkin-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={20} enterKeyHint="done"
          className="h-12 px-3.5 rounded-lg border border-line bg-surface text-[17px] text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-weak" />
        <button type="submit" className={BIG} disabled={busy || !name.trim()}>출석하기</button>
      </form>
      {errLine}
      <p className="m-0 text-[13px] leading-relaxed text-fg-muted">다음 주부터는 찍기만 하면 출석 완료 :)</p>
    </Shell>
  );
}

createRoot(document.getElementById('root')).render(<App />);
