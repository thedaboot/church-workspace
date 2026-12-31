// 홈 — 앱의 첫 화면(모바일 하단 바 첫 탭). 히어로(캐릭터 마크 · 공동체 이름 · 인사말 ·
// 태그라인) · 카드 넷(오늘의 QT · 예배 · 내 업무 · 내 순) · 카드마다의 이동 ·
// 스켈레톤 · 빈 자리 · 375px · 다크.
//
// 홈은 자기 저장 자리가 없다 — 말씀(word_qt_schedule·word_qt_entries) · 예배
// (church_worship_v1) · 모임(church_groups_v1) · 업무(church_app_v4) **네 곳에 심고**
// 그것들이 한 화면에 모이는지를 본다. 클라우드에서는 같은 함수가 DB를 보고 RLS가
// 경계를 긋는다(HANDOFF §3-6 — 클라우드 경로는 사람이 확인한다).
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const URL_BASE = process.argv[2] || 'http://localhost:4174';
const CHROME = (process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const PORT = 9591;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prof = mkdtempSync(join(tmpdir(), 'chome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
async function tg() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(x => x.type === 'page'); if (p?.webSocketDebuggerUrl) return p; } catch {} await sleep(250); } throw new Error('fail'); }
const page = await tg();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
ws.send(JSON.stringify({ id: 0, method: 'Browser.setDownloadBehavior', params: { behavior: 'deny' } }));   // 누른 내려받기(.ics·공유 이미지)가 사용자 다운로드 폴더에 쌓이지 않게(2026-10-22)
let id = 0; const pend = new Map(); const evs = []; const logs = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push(m.params.args.map(a => a.value || a.description).join(' '));
  else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description || 'exception');
  else if (m.method) evs.push(m);
});
const send = (m, p = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const wait = async (m, to = 20000) => { const s = Date.now(); while (Date.now() - s < to) { const i = evs.findIndex(e => e.method === m); if (i >= 0) return evs.splice(i, 1)[0]; await sleep(50); } throw new Error(m); };
const ev = async (e, a = false) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: a, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const results = [];
const check = (n, p, d = '') => {
  const line = `${p ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`;
  results.push(line);
  if (process.env.LIVE) console.log(line);
};

// ── 날짜 (앱과 같은 셈: 한국 시간 · UTC로 더하기) ───────────────────────────
const TODAY = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const shortDayLabel = (iso) => `${+iso.slice(5, 7)}월 ${+iso.slice(8, 10)}일 (${WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()]})`;
// 홈 카드의 날짜 표기 — **두 자리 연도**다(사용자 결정 2026-09-03).
// views/homeView.jsx의 homeDueLabel·homeDateLabel과 같은 셈이어야 한다.
const mdLabel = (iso) => `${iso.slice(2, 4)}. ${+iso.slice(5, 7)}. ${+iso.slice(8, 10)}.`;
const svcDate = (iso) => `${iso.slice(2, 4)}년 ${+iso.slice(5, 7)}월 ${+iso.slice(8, 10)}일 (${WEEK[new Date(`${iso}T00:00:00Z`).getUTCDay()]})`;
const Y = Number(TODAY.slice(0, 4));
// 인사말은 시각에 따라 바뀐다(views/homeView.jsx heroSlot) — 검사도 같은 경계로 기대값을
// 만든다. 시각을 박아 두면 밤 열한 시에 돌릴 때만 깨지는 검사가 된다.
const KST_HOUR = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }));
const wantGreeting = (KST_HOUR >= 6 && KST_HOUR < 10) ? '좋은 아침이에요, 노준석님'
  : (KST_HOUR >= 10 && KST_HOUR < 18) ? '노준석님, 기쁜 날이에요'
  : (KST_HOUR >= 18 && KST_HOUR < 23) ? '노준석님, 아름다운 밤이에요'
  : '고생이 많아요, 노준석님';

// ── 가짜 데이터 네 벌 ───────────────────────────────────────────────────────
const TASKS = [
  { id: 't1', title: '수련회 예산 정리', status: '진행 중', due: shift(TODAY, 1) },
  { id: 't2', title: '주보 인쇄 맡기기', status: '시작 전', due: shift(TODAY, -2) },
  { id: 't3', title: '포스터 시안 만들기', status: '완료', due: shift(TODAY, 2) },
  { id: 't4', title: '단체 티셔츠 주문', status: '보류 중', due: shift(TODAY, 5) },
  { id: 't5', title: '남이 맡은 업무', status: '진행 중', due: TODAY, assignees: ['조해리'] },
];
const mkTask = (t) => ({
  id: t.id, projectId: 'p1', title: t.title, content: '', status: t.status,
  assignees: t.assignees || ['노준석'], teams: ['찬양팀'], startDate: '', dueDate: t.due,
  position: 0, author: '노준석', createdAt: '2026-07-01T00:00:00Z', updatedAt: '2026-07-01T00:00:00Z',
  comments: [], attachments: [], activityLog: [],
});
const APP = {
  currentUser: { name: '노준석', team: '임원진', teams: ['임원진'] },
  members: [],
  projects: { byId: { p1: { id: 'p1', title: '2026 하계 수련회', pinnedLinks: [] } }, allIds: ['p1'] },
  tasks: { byId: Object.fromEntries(TASKS.map(t => [t.id, mkTask(t)])), allIds: TASKS.map(t => t.id) },
};
const APP_NO_TASKS = { ...APP, tasks: { byId: {}, allIds: [] } };
// 내 업무를 다 끝낸 사람 — 카드는 남고 줄 자리에 상태 한 줄이 선다
const APP_ALL_DONE = {
  ...APP,
  tasks: {
    byId: Object.fromEntries(TASKS.map(t => [t.id, mkTask({ ...t, status: '완료' })])),
    allIds: TASKS.map(t => t.id),
  },
};

// 마감 표기가 **가장 긴** 업무들 — 달과 일이 둘 다 두 자리다('27. 11. 28.').
// 날짜 칸이 좁으면 여기서 줄이 접혀 21px짜리 줄 밖으로 삐져나온다(사용자 지적
// 2026-09-06 · '26. 9.' / '13.' 두 줄로 갈라졌다). 아래 6-b가 그것을 붙잡는다.
const APP_LONG_DUE = {
  ...APP,
  tasks: {
    byId: {
      t1: mkTask({ id: 't1', title: '10월 첫 주 찬양예배', status: '진행 중', due: '2027-10-13' }),
      t2: mkTask({ id: 't2', title: '수련회 장소 답사', status: '시작 전', due: '2027-11-28' }),
      t3: mkTask({ id: 't3', title: '연말 결산', status: '진행 중', due: '2027-12-31' }),
    },
    allIds: ['t1', 't2', 't3'],
  },
};

const QT = { [TODAY]: { passage_ref: '빌립보서 4:4-9', label: '항상 기뻐하라' } };
const ENTRIES = { [TODAY]: { body: '오늘 묵상 한 줄', shared: false } };

const WORSHIP = {
  services: [
    { id: 's0', kind: 'sunday', service_date: shift(TODAY, -7), status: 'published', title: '지난 주일', passage_ref: '', preacher: '' },
    { id: 's1', kind: 'sunday', service_date: shift(TODAY, 3), status: 'published', title: '흔들리지 않는 기쁨', passage_ref: '빌립보서 4:4-7', preacher: '김승찬', praise_leader: '조해리' },
    { id: 's2', kind: 'sunday', service_date: shift(TODAY, 10), status: 'draft', title: '', passage_ref: '', preacher: '' },
  ],
};
// 메타 한 줄이 카드보다 **긴** 주보 — 예배 이름이 길고 담당자·찬양까지 다 찼다.
// 이 줄이 카드 밖으로 흘러나가면 격자 한 칸(모바일은 auto 트랙)이 그만큼 넓어져서
// 카드 넉 장이 통째로 오른쪽으로 밀린다 — 왼쪽 여백만 남고 오른쪽이 사라진다
// (사용자 지적 2026-09-06 · 430pt에서 카드 406→416px). 아래 6-b가 그것을 붙잡는다.
// 메타 한 줄이 **반드시 넘치도록** 만든 씨앗이다 — 종류와 설교자를 둘 다 길게 둔다.
// 2026-09-14에 메타가 `종류 · 날짜 · 담당자 N · 찬양 N`에서 `종류 · 날짜 · 설교자`로
// 짧아지면서 옛 씨앗으로는 더 이상 안 넘쳤고, 잘림 검사가 아무것도 단정하지 못했다.
// 종류 이름에 '수요'를 쓰지 않는다 — 수요 예배는 하지 않기로 한 것이다(HANDOFF §7).
const WORSHIP_LONG = { services: [{
  id: 's1', kind: '주일 4부 젊은이 연합 감사 예배', service_date: shift(TODAY, 3), status: 'published',
  title: '흔들리지 않는 기쁨', passage_ref: '빌립보서 4:4-7', preacher: '김승찬 전도사님', praise_leader: '조해리',
  roles: [{ role: '사회', name: '가' }, { role: '기도', name: '나' }],
  songs: [{ title: '1' }, { title: '2' }, { title: '3' }, { title: '4' }, { title: '5' }],
}] };
// 발행된 주일 주보가 **오늘 것 하나뿐**인 경우 — 주일 당일 아침의 홈이다.
// 예전에는 '가장 최근 발행 주일'을 골라서, 오늘 주보를 '지난 주일'이라 부르며 참석 수를
// 세었다(사용자 지적 2026-09-06: "이건 당장 오늘이거든? 표기도 하지 않는 게 …").
const WORSHIP_TODAY = { services: [
  { id: 's1', kind: 'sunday', service_date: TODAY, status: 'published', title: '오늘 주보', passage_ref: '', preacher: '' },
] };
// 앞으로 잡힌 것이 '작성 중' 하나뿐인 경우 — 발행 전 표시가 서야 한다
const WORSHIP_DRAFT = {
  services: [
    { id: 'd1', kind: '금요 열정 예배', service_date: shift(TODAY, 2), status: 'draft', title: '깨어 기도하라', passage_ref: '', preacher: '' },
  ],
};

// notes: 우리 순에 공유된 예배 노트 수 — 홈 '내 순' 메타의 마지막 도막이다.
// 기본은 0이라 그 도막이 아예 안 그려진다(다른 검사의 기대값이 그대로다).
// **카드가 세는 주보(지난 주일 s0)의 노트다.** other는 다른 주보(s1)에 공유된 노트 수 — 카드가
// 전 기간 합계를 세던 때(2026-09-25에 고침)에는 이것까지 더해졌다.
const groupsSeed = (personId, notes = 0, other = 0) => ({
  service_notes: [
    ...Array.from({ length: notes }, (_, i) => ({
      id: `n${i}`, service_id: 's0', profile_id: `u${i}`, shared_to_sun: true, body: '노트 한 줄',
    })),
    ...Array.from({ length: other }, (_, i) => ({
      id: `o${i}`, service_id: 's1', profile_id: `v${i}`, shared_to_sun: true, body: '다른 주보의 노트',
    })),
  ],
  people: [
    { id: 'p1', name: '김윤주', profile_id: 'u1' },
    { id: 'p2', name: '천진영', profile_id: null },
    { id: 'p6', name: '노준석', profile_id: 'u2' },
    // 주보의 찬양 인도자다. 올해 부장이라 호칭이 붙는 이름인데, **홈 카드에는
    // 아예 안 실린다**(사용자 결정 2026-09-06) — 아래에서 그것을 본다.
    { id: 'p7', name: '조해리', profile_id: null },
  ],
  people_roles: [{ person_id: 'p7', year: Y, role: 'director' }],
  groups: [{ id: 'g1', type: 'sun', name: '꼬순', year: Y, leader_person_id: 'p1' }],
  group_members: [
    { group_id: 'g1', person_id: 'p1' }, { group_id: 'g1', person_id: 'p2' }, { group_id: 'g1', person_id: 'p6' },
  ],
  me: { personId, isMaster: false, roles: [] },
});
const GROUPS = groupsSeed('p6');

const plant = (o = {}) => {
  const v = { app: APP, qt: QT, entries: ENTRIES, worship: WORSHIP, groups: GROUPS, theme: 'light', ...o };
  return `(() => {
    localStorage.clear();
    const v = JSON.parse(${JSON.stringify(JSON.stringify(v))});
    localStorage.setItem('church_app_v4', JSON.stringify(v.app));
    if (v.qt) localStorage.setItem('word_qt_schedule', JSON.stringify(v.qt));
    if (v.entries) localStorage.setItem('word_qt_entries', JSON.stringify(v.entries));
    if (v.shared) localStorage.setItem('word_qt_shared', JSON.stringify(v.shared));
    if (v.worship) localStorage.setItem('church_worship_v1', JSON.stringify(v.worship));
    if (v.groups) localStorage.setItem('church_groups_v1', JSON.stringify(v.groups));
    if (v.now) localStorage.setItem('test_kst_now', v.now);
    if (v.bible) localStorage.setItem('word_bible_state', JSON.stringify(v.bible));
    localStorage.setItem('theme', v.theme);
  })()`;
};
const enter = async (o) => {
  await ev(plant(o));
  await send('Page.navigate', { url: URL_BASE });
  await wait('Page.loadEventFired');
  await sleep(1500);
};
// 데스크톱 상단의 '홈'. 로고 버튼은 이미지뿐이라 글자로 찾으면 걸리지 않는다.
const goHome = async () => {
  await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '홈').click()`);
  await sleep(900);
};
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`);
const cardClasses = () => ev(`[...document.querySelectorAll('.home-card')].map(c => [...c.classList].find(k => k.startsWith('home-') && k !== 'home-card'))`);

await send('Page.enable'); await send('Runtime.enable');
// 스켈레톤은 게스트에서 한 프레임만 서 있다(localStorage는 곧바로 답한다) — 지나간
// 뒤에 물어보면 언제나 없다. 문서가 만들어지기 전에 감시자를 심어 두고 나중에 묻는다.
// **첫 그림의 자리 차례를 통째로 적어 둔다**(2026-09-07): 예전에는 '스켈레톤이 있었나'만
// 봤는데, 진짜로 지켜야 하는 것은 **아직 안 온 갈래도 제 자리를 잡고 있는가**다.
// 홈의 '지금'(주일 모드 · 지난 해의 오늘 · 발자취)은 개발 서버에서 window.__kstNow로 정할 수 있다
// (homeView momentNow). **기본은 오늘 07:00** — 오늘 주보를 심는 검사(3b·3c)가 돌리는 시각에 따라
// 주일 모드(08:00~)로 바뀌지 않게. 시각을 정하는 검사는 plant({ now })로 넘긴다(아래 '은혜와 리듬').
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__kstNow = localStorage.getItem('test_kst_now') || '${TODAY} 07:00:00';`,
});
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    window.__firstSlots = null; window.__firstSkel = 0;
    const ob = new MutationObserver(() => {
      const grid = document.querySelector('.home-cards');
      if (!grid) return;
      const cells = [...grid.querySelectorAll('[data-slot]')];
      if (!cells.length) return;
      window.__firstSlots = cells.map(c => c.dataset.slot + ':' + c.dataset.state);
      window.__firstSkel = grid.querySelectorAll('.home-skel').length;
      ob.disconnect();
    });
    // 이 스크립트는 문서가 만들어지기 **전에** 돈다 — documentElement는 아직 null이다
    ob.observe(document, { childList: true, subtree: true });
    setTimeout(() => ob.disconnect(), 8000);
  `,
});
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_BASE });
await wait('Page.loadEventFired');

// ── 0) 순수 로직 — 어느 예배가 홈에 서는가 ─────────────────────────────────
const pure = await ev(`(async () => {
  const m = await import('/src/views/homeView.jsx');
  const w = await import('/src/services/worship.js');
  const list = [
    { id: 'a', status: 'published', service_date: '2026-08-23' },
    { id: 'b', status: 'published', service_date: '2026-09-13' },
    { id: 'c', status: 'draft', service_date: '2026-09-20' },
    { id: 'x', status: 'published', service_date: '' },
  ];
  return {
    latest: m.pickService(list)?.id || null,
    draftOnly: m.pickService([list[2]]),
    past: m.pickService([list[0]])?.id || null,
    bad: m.pickService([list[3]]),
    none: m.pickService([]),
    greets: [0, 5, 6, 9, 10, 17, 18, 22, 23].map(h => m.heroGreeting(h, '노준석')),
    noNames: [7, 12, 20, 23].map(h => m.heroGreeting(h, '')),
    dates: ['2026-09-06', '2027-01-01', '2025-12-31', 'bad'].map(d => m.homeDateLabel(d)),
    // 홈 카드의 날짜와 주보 카드의 날짜는 **한 벌**이어야 한다(예전에는 요일 표와
    // 정규식이 두 곳에 있었다) — 못 읽는 값에서만 갈린다(홈은 빈 글자, 주보는 적힌 그대로)
    svcDates: ['2026-09-06', '2027-01-01', '2025-12-31'].map(d => w.formatServiceDate(d)),
    dues: ['2026-09-04', '2027-01-01', ''].map(d => m.homeDueLabel(d)),
    // 카드 자리의 차례 — 갈래마다 (아직 안 옴 / 있음 / 없음)을 넣고 무엇이 서는지
    slots: (() => {
      const of = (o) => m.orderedSlots(o).map(s => s.key + ':' + s.state);
      const wait = { loading: true }, yes = { has: true }, no = {};
      return {
        allWait: of({ qt: wait, worship: wait, tasks: wait, sun: wait }),
        // 셋이 먼저 와도 늦은 갈래(qt)가 **맨 앞자리를 지킨다** — 이게 이 함수의 이유다
        lateQt: of({ qt: wait, worship: yes, tasks: yes, sun: yes }),
        lateSun: of({ qt: yes, worship: yes, tasks: yes, sun: wait }),
        // 와서 보니 없는 것만 빠진다(명단에 안 이어진 계정 · 주보 없음)
        noSun: of({ qt: yes, worship: yes, tasks: yes, sun: no }),
        noneYet: of({ qt: wait, worship: no, tasks: no, sun: wait }),
        empty: of({ qt: no, worship: no, tasks: no, sun: no }),
      };
    })(),
  };
})()`, true);
check('발행본 중 날짜가 가장 최근인 것이 선다', pure.latest === 'b', String(pure.latest));
check('작성 중인 주보는 홈에 오르지 않는다', pure.draftOnly === null, String(pure.draftOnly));
check('발행본이 지난 것뿐이어도 그것이 선다', pure.past === 'a', String(pure.past));
check('날짜가 없는 행은 세지 않는다', pure.bad === null && pure.none === null, `${pure.bad}/${pure.none}`);
// 인사말은 시각으로 **네 구간**으로 갈린다(사용자 결정 2026-09-03).
// 경계가 어긋나면 아침 인사가 하루 종일 남는다 — 6·10·18·23시를 다 짚는다.
// (캐릭터는 시각과 무관한 한 장이다 — "홈에 딱 하나만")
const MORN = '좋은 아침이에요, 노준석님';
const DAY = '노준석님, 기쁜 날이에요';
const EVE = '노준석님, 아름다운 밤이에요';
const NIGHT = '고생이 많아요, 노준석님';
check('인사말은 한국 시간의 네 구간으로 갈린다',
  JSON.stringify(pure.greets) === JSON.stringify([
    NIGHT, NIGHT,   // 0시 · 5시
    MORN, MORN,     // 6시 · 9시
    DAY, DAY,       // 10시 · 17시
    EVE, EVE,       // 18시 · 22시
    NIGHT,          // 23시
  ]), JSON.stringify(pure.greets));
check('이름이 없으면 이름 자리를 비운 문장이다',
  JSON.stringify(pure.noNames) === JSON.stringify(['좋은 아침이에요', '기쁜 날이에요', '아름다운 밤이에요', '고생이 많아요']),
  JSON.stringify(pure.noNames));

// 날짜는 **두 자리 연도**다(사용자 결정 2026-09-03). 문자열을 그대로 쪼개므로 연도가
// 바뀌는 자리(12월 31일 → 1월 1일)에서도 하루가 밀리지 않는다.
check('카드 날짜는 두 자리 연도로 적는다',
  JSON.stringify(pure.dates) === JSON.stringify(['26년 9월 6일 (일)', '27년 1월 1일 (금)', '25년 12월 31일 (수)', '']),
  JSON.stringify(pure.dates));
// 홈과 예배가 같은 날짜를 다르게 적을 수 있는 짝을 없앤다(2026-09-08 · homeDateLabel이
// worship.formatServiceDate를 그대로 부른다). **되돌리기**: homeView에 요일 표를 다시
// 두고 한쪽 형식만 고치면 이 줄이 바로 깨진다.
check('홈 카드 날짜는 주보 화면의 날짜와 같은 한 벌이다',
  JSON.stringify(pure.dates.slice(0, 3)) === JSON.stringify(pure.svcDates),
  `${JSON.stringify(pure.dates.slice(0, 3))} / ${JSON.stringify(pure.svcDates)}`);
check('마감 날짜도 두 자리 연도로, 없으면 미정',
  JSON.stringify(pure.dues) === JSON.stringify(['26. 9. 4.', '27. 1. 1.', '미정']), JSON.stringify(pure.dues));

// 카드 차례는 **처음부터 고정**이다(사용자 지적 2026-09-07 — 늦게 오는 갈래가 나중에
// 앞자리로 끼어들어 이미 읽던 카드가 아래로 밀렸다). 아직 안 온 갈래는 'wait'으로
// 그 자리에 남고, **와서 보니 없는 것만** 빠진다.
// 되돌리기 검사: orderedSlots의 filter에서 'wait'까지 빼면 lateQt·lateSun이 바로 깨진다.
check('아직 안 온 갈래도 제 자리를 지킨다(차례는 V2 §3 고정)',
  JSON.stringify(pure.slots.allWait) === JSON.stringify(['qt:wait', 'worship:wait', 'tasks:wait', 'sun:wait'])
  && JSON.stringify(pure.slots.lateQt) === JSON.stringify(['qt:wait', 'worship:ready', 'tasks:ready', 'sun:ready'])
  && JSON.stringify(pure.slots.lateSun) === JSON.stringify(['qt:ready', 'worship:ready', 'tasks:ready', 'sun:wait']),
  JSON.stringify(pure.slots));
check('와서 보니 없는 갈래만 자리를 뺀다',
  JSON.stringify(pure.slots.noSun) === JSON.stringify(['qt:ready', 'worship:ready', 'tasks:ready'])
  && JSON.stringify(pure.slots.noneYet) === JSON.stringify(['qt:wait', 'sun:wait'])
  && JSON.stringify(pure.slots.empty) === '[]',
  JSON.stringify(pure.slots));

// ── 1) 첫 화면이 홈이다 ─────────────────────────────────────────────────────
await enter();
const head = await ev(`(() => ({
  screen: !!document.querySelector('.home-screen'),
  greeting: document.querySelector('.home-greeting')?.textContent.trim() || '',
  date: document.querySelector('.home-date')?.textContent.trim() || '',
  slots: window.__firstSlots, skelN: window.__firstSkel,
}))()`);
check('앱을 열면 아무것도 누르지 않아도 홈이다', head.screen === true);
check('머리줄 인사말은 그 시각의 문구다', head.greeting === wantGreeting, `${head.greeting} / ${wantGreeting}`);
check('머리줄 날짜는 한국 시간 오늘이다', head.date === shortDayLabel(TODAY), `${head.date} / ${shortDayLabel(TODAY)}`);
// 첫 그림에서 이미 카드 자리 넷이 차례대로 서 있고, 아직 안 온 갈래(QT·예배·내 순)는
// 스켈레톤 카드다. 업무는 스토어 값이라 기다릴 것이 없어 처음부터 내용이다.
check('첫 그림부터 카드 자리 넷이 차례대로 서고 안 온 갈래는 스켈레톤이다',
  JSON.stringify(head.slots) === JSON.stringify(['qt:wait', 'worship:wait', 'tasks:ready', 'sun:wait'])
  && head.skelN === 3, `${JSON.stringify(head.slots)} / 스켈레톤 ${head.skelN}장`);

// ── 1a) 두 번째 진입에는 스켈레톤이 없다 (services/cache.js · 사용자 요청 2026-09-03) ──
// "매번 스켈레톤이 아니라 캐시된 값이 먼저 보이게." 홈 → 다른 탭 → 홈으로 돌아올 때
// 캐시가 곧바로 그려져야 한다. **새로고침 없이** 오가야 하는 검사다 — 게스트 모드의
// 캐시는 메모리라(cache.js) 새로고침하면 사라지고, 그게 첫 진입과 같은 상태다.
await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '말씀')?.click()`);
await sleep(1000);
await goHome();
const again = await ev(`(() => ({
  skel: document.querySelectorAll('.home-skel').length,
  bones: document.querySelectorAll('.home-cards .dc-skeleton').length,
  cards: document.querySelectorAll('.home-card').length,
  // 캐시로 곧바로 선 카드는 순번 지연을 받으며 떠오른다(.dc-card) — 스켈레톤을 거친
  // 것만 그 자리에서 밝아진다(.dc-fade). 재진입에는 거칠 스켈레톤이 없다.
  enter: [...document.querySelectorAll('.home-cards > [data-slot]')]
    .map(e => [...e.classList].filter(k => k === 'dc-card' || k === 'dc-fade').join()),
}))()`);
check('홈으로 돌아오면 스켈레톤 없이 곧바로 카드가 그려진다',
  again.skel === 0 && again.bones === 0 && again.cards === 4, JSON.stringify(again));
check('캐시로 곧바로 선 카드는 순번 지연을 받으며 떠오른다',
  again.enter.length === 4 && again.enter.every(k => k === 'dc-card'), JSON.stringify(again.enter));

// ── 1b) 히어로 (사용자 피드백 2026-09-02 "너무 휑하다" → 09-03 "밍밍하다" → "하나만") ──
// 랜딩 히어로: 큰 인사말 + 날짜 칩 한 줄 · 태그라인 · **캐릭터 한 장**.
// 컷은 화면 전체에 **다섯 장**이다 — 히어로 하나 + 쇼케이스 넷. 그 이상이면 무리로
// 돌아간 것이다(사용자 결정 "캐릭터는 홈에 딱 하나만" + 쇼케이스 블록은 예외).
//
// **원본보다 크게 그리지 않는지**를 dpr까지 곱해서 본다 — 원본이 200px 남짓뿐이라
// 레티나에서 CSS 140px로 두면 280 디바이스 px로 늘어나 흐려진다(사용자 지적
// 2026-09-03 "화질이 구려 보인다"). 그래서 재는 값은 `CSS 높이 × dpr`이다.
// **naturalHeight는 밀도가 이미 나뉜 값이다.** srcset의 `2x` 서술자로 고른 파일은
// 336px짜리여도 naturalHeight가 168로 보고된다(규격) — 브라우저가 CSS 픽셀로 환산해
// 준다. 그래서 여기에 dpr을 곱하면 안 된다. 잰다: `CSS 높이 ≤ naturalHeight`.
// 실제 디바이스 픽셀은 그 두 배이고, @2x 파일이 그만큼 크다.
// 상단바의 다붓이 입구 얼굴(.dab-face · 0088)은 홈 컷이 아니다 — 셈에서 뺀다.
const cutInfo = `(() => {
  const dpr = window.devicePixelRatio || 1;
  const all = [...document.querySelectorAll('img[src*="/chars/"]:not(.dab-face)')];
  return {
    count: all.length,
    srcs: all.map(c => c.getAttribute('src')),
    drawn: all.every(c => c.complete && c.naturalWidth > 0),
    // 화면 배율에 맞는 파일을 실제로 받았는가 (2x 화면이면 currentSrc가 @2x여야 한다)
    picked: all.map(c => (c.currentSrc || '').split('/').pop()),
    hasSet: all.every(c => (c.getAttribute('srcset') || '').includes('@2x.webp 2x')),
    // 그려지는 크기가 받은 파일(밀도 보정 후)보다 큰 것들 = 늘려 그린 것들
    upscaled: all.filter(c => Math.round(c.getBoundingClientRect().height) > c.naturalHeight + 1)
      .map(c => (c.currentSrc || '').split('/').pop() + ' ' + Math.round(c.getBoundingClientRect().height) + '/' + c.naturalHeight),
    sized: all.every(c => c.getAttribute('width') && c.getAttribute('height')),
    // 등장 연출은 **그림이 도착한 뒤에** 걸린다(homeView의 Cut) — 도착 전에는 opacity-0이라
    // 모션이 빈 자리에서 먼저 끝나는 일이 없다. 다 받은 뒤에는 전부 보여야 한다.
    revealed: all.every(c => c.classList.contains('dc-card') && getComputedStyle(c).opacity === '1'),
    hidden: all.filter(c => !c.classList.contains('dc-card')).map(c => c.getAttribute('src')),
    dpr,
  };
})()`;
const hero = await ev(`(() => {
  const one = document.querySelector('.home-cut');
  const t = (s) => document.querySelector(s)?.textContent.trim() || '';
  return {
    cuts: ${cutInfo},
    heroSrc: one?.getAttribute('src') || '',
    heroEager: one?.getAttribute('loading') || '',
    heroDecode: one?.getAttribute('decoding') || '',
    heroPriority: one?.getAttribute('fetchpriority') || '',
    tagline: t('.home-tagline'), greeting: t('.home-greeting'),
    fontPx: Math.round(parseFloat(getComputedStyle(document.querySelector('.home-greeting')).fontSize)),
    glow: !!document.querySelector('.home-hero-glow'),
    glowBg: document.querySelector('.home-hero-glow') ? getComputedStyle(document.querySelector('.home-hero-glow')).backgroundImage : '',
    name: !!document.querySelector('.home-hero-name'),
    mark: t('.home-mark'),
    logos: [...document.querySelectorAll('.home-mark-logo')].map(i => ({
      src: i.getAttribute('src'), drawn: i.complete && i.naturalWidth > 0,
      shown: i.getBoundingClientRect().height > 1,
    })),
  };
})()`);
check('히어로 캐릭터는 sparkle-wave 한 장이다',
  hero.heroSrc === '/chars/sparkle-wave.webp', hero.heroSrc);
check('컷은 화면 전체에 다섯 장(히어로 1 + 쇼케이스 4)이고 다 그려진다',
  hero.cuts.count === 5 && hero.cuts.drawn === true, `${hero.cuts.count}장 / drawn ${hero.cuts.drawn}`);
check('어느 컷도 받은 파일보다 크게 그려지지 않는다(dpr · currentSrc 기준)',
  hero.cuts.upscaled.length === 0, `dpr ${hero.cuts.dpr} / ${JSON.stringify(hero.cuts.upscaled)}`);
check('컷마다 1x·2x srcset이 걸려 있다', hero.cuts.hasSet === true, JSON.stringify(hero.cuts.picked));
check('컷마다 width·height가 적혀 있다(그림이 늦게 와도 아래가 밀리지 않는다)',
  hero.cuts.sized === true);
check('히어로 컷은 미루지 않고 먼저 받는다(eager · async · 높은 우선순위)',
  hero.heroEager === 'eager' && hero.heroDecode === 'async' && hero.heroPriority === 'high',
  `${hero.heroEager}/${hero.heroDecode}/${hero.heroPriority}`);
// 모바일에서 "캐릭터가 안 뜬다"의 정체는 **모션이 그림보다 먼저 끝나는 것**이었다
// (사용자 2026-09-06). 도착 뒤에 연출을 걸어서 빈 자리가 남지 않게 한다.
check('컷은 그림이 도착한 뒤에 등장 연출이 걸린다(빈 자리에서 모션이 끝나지 않게)',
  hero.cuts.revealed === true, JSON.stringify(hero.cuts.hidden));
check('인사말은 디스플레이급 크기다', hero.fontPx >= 34, `${hero.fontPx}px`);
check('태그라인이 사용자가 정한 문구다',
  hero.tagline === '정답게, 매우 가깝게 붙어 함께 걷는 공동체', hero.tagline);
check("'더다붓' 글씨는 빠졌다(사용자 요청 2026-09-03)", hero.name === false);
check('배경 글로우는 토큰으로 만든다(생색을 박아 두지 않는다)',
  hero.glow === true && hero.glowBg.includes('gradient'), hero.glowBg.slice(0, 60));
// 발문은 글자가 아니라 로고다(사용자 요청 2026-09-03). 헤더와 같은 자산 두 장을 두고
// `dark:`로 가르므로 DOM에는 둘이 있고 그중 하나만 보인다.
check('발문은 THE DABOOT MINISTRY 글자가 아니라 로고 그림이다',
  hero.mark === '' && hero.logos.length === 2 && hero.logos.every(l => l.drawn)
  && hero.logos.filter(l => l.shown).length === 1,
  `'${hero.mark}' / ${JSON.stringify(hero.logos)}`);

// 인사말과 날짜는 **데스크톱에서 반드시 한 줄**이고 글자 밑선이 같다. 히어로는
// 가운데 정렬이다(랜딩) — 카드 줄의 왼쪽에 맞추지 않는다.
const heroWide = await ev(`(() => {
  const g = document.querySelector('.home-greeting').getBoundingClientRect();
  const d = document.querySelector('.home-date').getBoundingClientRect();
  const s = document.querySelector('.home-screen').getBoundingClientRect();
  const t = document.querySelector('.home-hero-text').getBoundingClientRect();
  const c = document.querySelector('.home-cut').getBoundingClientRect();
  return {
    sameRow: d.left >= g.right - 1 && Math.abs(d.bottom - g.bottom) < g.height,
    offCenter: Math.round(Math.abs((t.left + t.right) / 2 - (s.left + s.right) / 2)),
    cutOff: Math.round(Math.abs((c.left + c.right) / 2 - (s.left + s.right) / 2)),
    cutBelow: c.top >= t.bottom - 1,
  };
})()`);
check('데스크톱은 인사말 오른쪽에 날짜가 같은 줄로 선다', heroWide.sameRow === true, JSON.stringify(heroWide));
check('히어로는 가운데 정렬이다', heroWide.offCenter <= 2 && heroWide.cutOff <= 2, JSON.stringify(heroWide));
check('캐릭터는 글 아래에 앉는다', heroWide.cutBelow === true, JSON.stringify(heroWide));

// ── 2) 카드 넷 ──────────────────────────────────────────────────────────────
const order = await cardClasses();
check('카드가 넷, docs/V2.md §3 차례로 선다',
  JSON.stringify(order) === '["home-qt","home-worship","home-tasks","home-sun"]', JSON.stringify(order));

const qt = await ev(`(() => ({
  ref: document.querySelector('.home-qt-ref')?.textContent.trim() || '',
  first: document.querySelector('.home-qt-first')?.textContent.trim() || '',
  done: document.querySelector('.home-qt-done')?.textContent.trim() || '',
}))()`);
check('오늘의 QT — 초점은 오늘 구절', qt.ref === '빌립보서 4:4-9', JSON.stringify(qt));
// 메타 한 줄 = **성경 본문 첫 절**(bible.js) + 묵상을 썼으면 그 한 마디.
// 구절 번호만 있으면 이 자리가 비었고, 칩으로 줄을 따로 쌓으면 읽을 순서가 흐려진다.
check('오늘의 QT — 메타 줄에 본문 첫 절이 온다',
  qt.first.includes('주 안에서') || qt.first.includes('기뻐하라'), qt.first);
check('묵상을 쓴 날에는 메타 줄 끝에 한 마디가 붙는다',
  qt.done === '· 묵상 기록함' && qt.first.endsWith('· 묵상 기록함'), `${qt.done} / ${qt.first}`);

const worship = await ev(`(() => {
  const c = document.querySelector('.home-worship');
  return {
    all: c ? c.innerText.replace(/\\n+/g, ' | ') : '',
    title: document.querySelector('.home-worship-title')?.textContent.trim() || '',
    sub: document.querySelector('.home-worship-sub')?.textContent.trim() || '',
    draft: !!document.querySelector('.home-worship-draft'),
  };
})()`);
check('예배 카드 — 초점은 설교 제목', worship.title === '흔들리지 않는 기쁨', worship.title);
// 메타 한 줄 — 예배 종류 · 날짜 · 설교자. 칩으로 쌓지 않는다.
// **끝은 설교자다**(사용자 결정 2026-09-14 — 담당자 N · 찬양 N을 뺐다. 숫자 둘은 홈에서
// 할 일을 알려주지 않았고 '누구의 설교인가'가 제목 다음으로 궁금한 것이다).
check('메타 줄에 예배 종류 · 날짜 · 설교자가 한 줄로',
  worship.sub === `주일 4부 젊은이 예배 · ${svcDate(shift(TODAY, 3))} · 김승찬`,
  `${worship.sub} / 주일 4부 젊은이 예배 · ${svcDate(shift(TODAY, 3))} · 김승찬`);
check('발행된 주보에는 작성 중 표시가 없다', worship.draft === false);
// 인도자는 평소 카드에 싣지 않는다(사용자 결정 2026-09-06 · 09-30에 실었다가 10-02에 다시 뺐다).
check('예배 카드 — 인도자는 홈 메타 줄에 없다',
  !worship.sub.includes('인도') && !worship.sub.includes('조해리'), worship.sub);

const mine = await ev(`(() => ({
  count: document.querySelector('.home-task-count')?.textContent.trim() || '',
  rows: [...document.querySelectorAll('.home-task-row')].map(r => r.innerText.replace(/\\n+/g, ' | ')),
  late: getComputedStyle(document.querySelectorAll('.home-task-row')[0].firstElementChild).color,
  soon: getComputedStyle(document.querySelectorAll('.home-task-row')[1].firstElementChild).color,
}))()`);
check('내 업무 — 완료가 아닌 것만 센다(남의 업무는 빼고)', mine.count === '3건', mine.count);
check('가까운 마감이 마감 순으로 (최대 세 줄)',
  mine.rows.length === 3
  && mine.rows[0].includes(mdLabel(shift(TODAY, -2))) && mine.rows[0].includes('주보 인쇄 맡기기')
  && mine.rows[1].includes(mdLabel(shift(TODAY, 1))) && mine.rows[1].includes('수련회 예산 정리'),
  JSON.stringify(mine.rows));
check('마감이 지난 줄은 색으로 갈린다', mine.late !== mine.soon, `${mine.late} / ${mine.soon}`);

const sun = await ev(`(() => ({
  name: document.querySelector('.home-sun-name')?.textContent.trim() || '',
  leader: document.querySelector('.home-sun-leader')?.textContent.trim() || '',
  meta: document.querySelector('.home-sun-meta')?.textContent.trim() || '',
}))()`);
check('내 순 — 초점은 순 이름 + 순장(같은 줄)',
  sun.name === '꼬순' && sun.leader === '숲지기 김윤주', JSON.stringify(sun));
// 메타 한 줄 — 인원 · 지난 주일 참석 · 공유된 노트. 우리 순의 사실만 말한다.
check('내 순 — 메타 줄에 인원과 지난 주일 참석이 한 줄로',
  sun.meta.startsWith('3명') && sun.meta.includes('지난 주일') && sun.meta.includes('참석'), sun.meta);

// 노트 도막의 이름은 **'공유된 노트'**다(사용자 지시 2026-09-07 — '공유 노트'에서 고쳤다).
// 노트의 종류 이름이 아니라 '공유된 상태'를 말하는 자리다.
// 세는 것은 **카드가 가리키는 그 주보(참석 수를 센 주일)의 노트만**이다 — 다른 주보에 공유된 셋은 빠진다.
// 되돌리기 검사: homeView의 `sunQ.data.notes[lastSundayId]`를 모든 값의 합으로 바꾸면 깨진다.
await enter({ groups: groupsSeed('p6', 2, 3) });
const notesMeta = await text('.home-sun-meta');
check("내 순 — 노트 도막은 '공유된 노트 N'이다(그 주보의 것만)",
  notesMeta.endsWith('공유된 노트 2') && !notesMeta.includes('공유 노트'), String(notesMeta));

// 오늘의 QT 카드의 '오늘의 나눔 N'(사용자 요청 2026-09-25) — 그 날 더다붓에 공유된 묵상 수. 누가 썼는지는
// 말하지 않고, 0이면 도막째 없다(위 기본 씨앗 — 내 묵상은 비공개). 꼬리는 첫 절이 길어도 잘리지 않는다.
// 되돌리기 검사: homeView의 `church.qtShared > 0 &&`를 지우면 첫째가, qtQ의 countSharedEntries를 빼면 둘째가 깨진다.
check("나눔이 없는 날에는 '오늘의 나눔'이 없다",
  qt.first.indexOf('오늘의 나눔') < 0 && !(await ev(`!!document.querySelector('.home-qt-shared')`)), qt.first);
await enter({
  entries: { [TODAY]: { body: '오늘 묵상 한 줄', shared: true } },
  shared: { [TODAY]: [{ id: 'x1', name: '김윤주', body: '나눔 하나' }, { id: 'x2', name: '천진영', body: '나눔 둘' }] },
});
const qtShared = await ev(`(() => {
  const line = document.querySelector('.home-qt-first');
  const tail = document.querySelector('.home-qt-shared');
  const card = document.querySelector('.home-qt');
  if (!line || !tail || !card) return { ok: false };
  const t = tail.getBoundingClientRect(), c = line.getBoundingClientRect();
  return { ok: true, text: line.textContent.replace(/\u00a0/g, ' ').trim(), tail: tail.textContent.trim(),
    inside: t.right <= c.right + 0.5 && t.width > 0, names: /김윤주|천진영/.test(card.innerText) };
})()`);
check("나눔이 있으면 메타 끝에 '오늘의 나눔 N'(내 공유 포함 · 이름은 없다)",
  qtShared.ok && qtShared.tail === '· 오늘의 나눔 3' && qtShared.text.endsWith('· 묵상 기록함 · 오늘의 나눔 3') && !qtShared.names,
  JSON.stringify(qtShared));
check('꼬리는 줄 안에 다 보인다(첫 절만 말줄임)', qtShared.inside === true, JSON.stringify(qtShared));
await enter();

// ── 2b) 카드 넷이 같은 구조·같은 높이인가 (사용자 지적 2026-09-03) ──────────
// "내 업무가 쌓이면 카드가 계속 커지고, 오늘의 QT·내 순은 아래가 빈다." 이제 카드마다
// 제목 줄 + 본문 자리 + 꼬리 한 줄이고 높이가 같다. 업무를 여섯 건 심어도 카드는
// 자라지 않고 마지막 줄이 '+3건 더'로 접힌다.
const cardBox = `(() => {
  const cs = [...document.querySelectorAll('.home-card')];
  return {
    h: cs.map(c => Math.round(c.getBoundingClientRect().height)),
    rows: document.querySelectorAll('.home-task-row').length,
    more: document.querySelector('.home-tasks-more')?.textContent.trim() || '',
    grew: cs.some(c => c.scrollHeight > c.clientHeight + 1),
  };
})()`;
const box3 = await ev(cardBox);
// 카드는 **내용만큼만** 서고 같은 행의 둘만 서로 높이를 맞춘다(사용자 지적 2026-09-03,
// 두 번 — 고정 min-height를 걸었더니 줄이 둘뿐인 카드 아래가 통째로 비었다).
// 위아래 패딩이 같아야 아래가 남아 보이지 않는다.
const pad = await ev(`(() => [...document.querySelectorAll('.home-card')].map(c => {
  const r = c.getBoundingClientRect();
  const head = c.querySelector('.home-card-head').getBoundingClientRect();
  const kids = [...c.querySelectorAll('.home-card-meta, .home-task-row, .home-tasks-more, .home-tasks-clear')]
    .map(e => e.getBoundingClientRect()).filter(x => x.height > 0);
  const last = Math.max(...kids.map(x => x.bottom));
  return { top: Math.round(head.top - r.top), bottom: Math.round(r.bottom - last) };
}))()`);
// 행의 높이를 정하는 카드(그 행에서 가장 높은 것)는 위아래 패딩이 같아야 한다.
// 같은 행의 낮은 카드는 늘어나므로 아래에 여백이 남는다 — 그것은 items-stretch의
// 몫이고, 대신 **위보다 좁아지는 일은 없어야** 한다(아래가 답답해 보이면 안 된다).
const rowPad = [[0, 1], [2, 3]].map(([a, b]) => {
  const tall = box3.h[a] >= box3.h[b] ? a : b;
  return { tall: Math.abs(pad[tall].bottom - pad[tall].top), other: pad[a === tall ? b : a] };
});
check('행 높이를 정하는 카드의 위아래 패딩이 같고, 늘어난 카드도 좁아지지 않는다',
  rowPad.every(r => r.tall <= 4 && r.other.bottom >= r.other.top - 1),
  JSON.stringify({ pad, rowPad }));

// 초점 한 줄 + 메타 한 줄이다(사용자 지적 2026-09-03 — 줄바꿈이 너무 많았다).
// 초점은 굵고 크고, 메타는 그보다 작다 — 눈이 어디에 먼저 닿을지가 정해져 있어야 한다.
const focusMeta = await ev(`(() => [...document.querySelectorAll('.home-card')]
  .filter(c => c.querySelector('.home-card-focus'))
  .map(c => {
    const f = c.querySelector('.home-card-focus'), m = c.querySelector('.home-card-meta');
    const fs = getComputedStyle(f), ms = getComputedStyle(m);
    return {
      lines: [Math.round(f.getBoundingClientRect().height / parseFloat(fs.lineHeight)),
              Math.round(m.getBoundingClientRect().height / parseFloat(ms.lineHeight))],
      bigger: parseFloat(fs.fontSize) > parseFloat(ms.fontSize) + 2,
      bold: Number(fs.fontWeight) >= 700,
    };
  }))()`);
check('카드 본문은 초점 한 줄 + 메타 한 줄이다',
  focusMeta.length === 3 && focusMeta.every(c => c.lines[0] === 1 && c.lines[1] === 1),
  JSON.stringify(focusMeta.map(c => c.lines)));
check('초점 줄이 메타 줄보다 크고 굵다',
  focusMeta.every(c => c.bigger && c.bold), JSON.stringify(focusMeta));
check('같은 행의 두 카드가 서로 높이를 맞춘다(행끼리는 달라도 된다)',
  Math.abs(box3.h[0] - box3.h[1]) <= 2 && Math.abs(box3.h[2] - box3.h[3]) <= 2, JSON.stringify(box3.h));
check('카드 안에서 내용이 넘치지 않는다', box3.grew === false);

// 업무 여섯 건 — 줄은 셋까지, 나머지는 '+3건 더'
const SIX = Array.from({ length: 6 }, (_, i) => ({
  id: `x${i}`, title: `여섯 중 ${i + 1}번째 업무`, status: '진행 중', due: shift(TODAY, i - 1),
}));
await enter({ app: { ...APP, tasks: { byId: Object.fromEntries(SIX.map(t => [t.id, mkTask(t)])), allIds: SIX.map(t => t.id) } } });
const box6 = await ev(cardBox);
check('업무가 여섯 건이어도 그 행이 더 자라지 않는다(줄 상한이 막는다)',
  Math.abs(box6.h[2] - box6.h[3]) <= 2 && box6.h[2] <= box3.h[2] + 24,
  `${JSON.stringify(box6.h)} / 3건 ${JSON.stringify(box3.h)}`);
check("줄은 셋까지 서고 나머지는 '+3건'으로 접힌다",
  box6.rows === 3 && box6.more === '+3건', `${box6.rows}줄 / ${box6.more}`);

// '+N건 더'는 **오른쪽 끝 한 줄**이고 제목 줄의 화살표와 같은 세로선에 선다
// (사용자 지적 2026-09-07 — 왼쪽에 붙은 글자가 네 번째 업무 줄처럼 읽혔다).
// 화살표가 붙어 있으니 눌려야 한다(§6-9-j) — 누르면 내 업무 목록으로 간다.
const moreGo = await ev(`(() => {
  const b = document.querySelector('.home-tasks-more-go');
  if (!b) return null;
  const card = document.querySelector('.home-tasks');
  const head = card.querySelector('.home-card-go');
  const r = b.getBoundingClientRect(), c = card.getBoundingClientRect();
  const rows = [...card.querySelectorAll('.home-task-row')].map(x => x.getBoundingClientRect());
  return {
    tag: b.tagName,
    // 제목 줄 화살표와 오른쪽 끝이 같은가 (카드 오른쪽 끝에서 잰다)
    rightGap: Math.round(c.right - r.right),
    headGap: Math.round(c.right - head.getBoundingClientRect().right),
    // 한 줄인가 (두 줄로 접히면 높이가 배가 된다)
    h: Math.round(r.height),
    lines: Math.round(r.height / parseFloat(getComputedStyle(b).lineHeight)),
    // 마지막 업무 줄 아래에 있는가
    below: r.top >= rows[rows.length - 1].bottom - 0.5,
    // 화살표가 있는가
    arrow: !!b.querySelector('svg'),
    size: Math.round(parseFloat(getComputedStyle(b).fontSize) * 10) / 10,
  };
})()`);
check("'+N건 더'는 화살표가 붙은 버튼이고 한 줄로 선다",
  moreGo && moreGo.tag === 'BUTTON' && moreGo.arrow === true && moreGo.lines === 1 && moreGo.size === 11.5,
  JSON.stringify(moreGo));
check("'+N건 더'는 마지막 줄 아래 오른쪽 끝, 제목 줄 화살표와 같은 세로선에 선다",
  moreGo && moreGo.below === true && Math.abs(moreGo.rightGap - moreGo.headGap) <= 1,
  JSON.stringify(moreGo));
// 못 찾으면 던지지 말고 FAIL로 남긴다(§6-40) — 던지면 러너가 CRASH로만 찍는다
await ev(`document.querySelector('.home-tasks-more-go')?.click()`); await sleep(1000);
check("'+N건 더'를 누르면 내 업무 목록으로 간다",
  (await ev(`document.body.innerText.includes('노준석님의 업무')`)) === true);
await enter();

// 화살표는 **제목 줄 안, 오른쪽 끝**에 있다(사용자 지적 2026-09-03 — 카드마다 높이가
// 달랐다). 버튼은 내용을 세로 가운데에 놓는 상자를 갖고 있어서, 같은 행의 옆 카드가
// 더 높으면 늘어난 카드의 제목 줄이 통째로 내려간다. flex-col + justify-start로 막는다.
const arrowRow = await ev(`(() => {
  const cards = [...document.querySelectorAll('.home-card')];
  return {
    // 화살표가 그 카드의 제목 줄과 같은 줄인가 (제목 줄 top과의 차)
    offHead: cards.map(c => {
      const h = c.querySelector('.home-card-head').getBoundingClientRect();
      const g = c.querySelector('.home-card-go').getBoundingClientRect();
      return Math.round((g.top + g.bottom) / 2 - (h.top + h.bottom) / 2);
    }),
    // 카드 위 끝에서 화살표까지의 거리 — 네 카드가 같아야 한다
    fromTop: cards.map(c => Math.round(c.querySelector('.home-card-go').getBoundingClientRect().top
      - c.getBoundingClientRect().top)),
    // 같은 행(세로로 겹치는) 두 카드의 화살표 y가 같은가
    rowSame: (() => {
      const gy = cards.map(c => Math.round(c.querySelector('.home-card-go').getBoundingClientRect().top));
      const cy = cards.map(c => Math.round(c.getBoundingClientRect().top));
      const bad = [];
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
        if (Math.abs(cy[i] - cy[j]) <= 2 && Math.abs(gy[i] - gy[j]) > 1) bad.push([gy[i], gy[j]]);
      }
      return bad;
    })(),
  };
})()`);
check('화살표는 카드 제목 줄과 같은 줄에 있다',
  arrowRow.offHead.every(v => Math.abs(v) <= 1), JSON.stringify(arrowRow.offHead));
check('네 카드의 화살표가 카드 위 끝에서 같은 거리에 있다',
  new Set(arrowRow.fromTop).size === 1, JSON.stringify(arrowRow.fromTop));
check('같은 행 카드의 화살표 높이가 같다', arrowRow.rowSame.length === 0, JSON.stringify(arrowRow.rowSame));

// 카드를 여는 표시는 hover 없이 언제나 보인다(§8 — 터치 기기에는 hover가 없다)
const arrows = await ev(`(() => [...document.querySelectorAll('.home-card')].map(c => {
  const s = c.querySelector('svg');
  if (!s) return 'no-svg';
  const r = s.getBoundingClientRect();
  return (r.width > 6 && r.height > 6 && Number(getComputedStyle(s).opacity) > 0.3) ? 'ok' : 'hidden';
}))()`);
check('카드를 여는 표시가 hover 없이 보인다', arrows.every(a => a === 'ok'), JSON.stringify(arrows));

// ── 3) 카드마다의 이동 ──────────────────────────────────────────────────────
await ev(`document.querySelector('.home-qt').click()`); await sleep(1200);
const toWord = await ev(`(() => { const t = [...document.querySelectorAll('button')].map(b => b.textContent.trim());
  return t.includes('QT') && t.includes('성경 읽기'); })()`);
check('오늘의 QT를 누르면 말씀으로 간다', toWord === true);
await goHome();

// 예배 카드는 **목록이 아니라 그 주보 상세**로 간다(사용자 결정 2026-09-18). 길은 알림
// 딥링크와 한 벌이다 — App.handleOpenLink가 `/?p=worship&s=<주보 id>`를 받아 entryQuery에
// 싣고, worshipView의 진입 이펙트가 목록이 도착하면 그 주보를 연다. 목록이 온 뒤에야
// 열리므로 기다렸다 묻는다.
// **되돌리기**(§3-5): homeView 예배 카드의 `onOpenLink(...)`를 `onNavigate('worship')`로
// 되돌리면 목록(.worship-list)에서 멈춰 상세가 없다.
await ev(`document.querySelector('.home-worship').click()`); await sleep(2200);
const toService = await ev(`(() => ({
  detail: !!document.querySelector('.worship-detail'),
  list: !!document.querySelector('.worship-list'),
  title: document.querySelector('.worship-detail')?.innerText.includes('흔들리지 않는 기쁨') || false,
}))()`);
check('예배 카드를 누르면 그 주보 상세로 곧장 간다',
  toService.detail === true && toService.list === false && toService.title === true,
  JSON.stringify(toService));
await goHome();

await ev(`document.querySelector('.home-tasks button').click()`); await sleep(1000);
check('내 업무 머리를 누르면 내 업무 목록으로 간다',
  (await ev(`document.body.innerText.includes('노준석님의 업무')`)) === true);
await goHome();

await ev(`document.querySelector('.home-sun').click()`); await sleep(1200);
check('내 순을 누르면 모임으로 간다', (await ev(`!!document.querySelector('.groups-screen')`)) === true);
await goHome();

await ev(`document.querySelectorAll('.home-task-row')[0].click()`); await sleep(900);
const modal = await ev(`(() => {
  const m = document.querySelector('.fixed.inset-0.z-50');
  return { open: !!m, title: m ? m.innerText.includes('주보 인쇄 맡기기') : false };
})()`);
check('업무 줄을 누르면 그 업무 창이 열린다', modal.open === true && modal.title === true, JSON.stringify(modal));

// ── 3b) '지난 주일'은 **오늘보다 앞선** 주보다 (사용자 지적 2026-09-06) ────────
// 오늘 주보의 출석은 홈에 오지 않는다 — 출석 화면에서 본다. 앞선 발행 주일이 없으면
// 그 도막을 **아예 그리지 않는다**(문구도 넣지 않는다).
await enter({ worship: WORSHIP_TODAY });
const todayOnly = await ev(`(() => ({
  meta: document.querySelector('.home-sun-meta')?.textContent.trim() || '',
  title: document.querySelector('.home-worship-title')?.textContent.trim() || '',
}))()`);
check("오늘이 주일이면 오늘 주보를 '지난 주일'이라 부르지 않는다",
  todayOnly.meta === '3명' && !todayOnly.meta.includes('지난 주일') && !todayOnly.meta.includes('참석'),
  JSON.stringify(todayOnly));
check('그래도 오늘 주보는 예배 카드에 그대로 선다',
  todayOnly.title === '오늘 주보', JSON.stringify(todayOnly));

// ── 3c) 오늘 주보에 출석이 **들어왔으면** '이번 주일 N명 참석' (사용자 결정 2026-09-08) ──
// 출석을 부른 뒤에는 오늘 주보가 참석 수의 기준이 되므로 '지난 주일'이 아니라 '이번 주일'이다.
// 그 날이 지나면 같은 주보가 '지난 주일'로 불린다(groups.attendanceSunday · homeView latestToday).
await enter({ worship: { ...WORSHIP_TODAY, attendance: [{ service_id: 's1', person_id: 'p1' }, { service_id: 's1', person_id: 'p2' }] } });
const todayCalled = await ev(`document.querySelector('.home-sun-meta')?.textContent.trim() || ''`);
check("오늘 주보에 출석이 있으면 '이번 주일 2명 참석'",
  todayCalled.includes('이번 주일 2명 참석') && !todayCalled.includes('지난 주일'), todayCalled);

// ── 4) 안 쓴 날 · 작성 중 주보 · 명단에 안 이어진 계정 ──────────────────────
await enter({ app: APP_ALL_DONE, entries: null, worship: WORSHIP_DRAFT, groups: groupsSeed(null) });
const variant = await ev(`(() => ({
  cards: [...document.querySelectorAll('.home-card')].map(c => [...c.classList].find(k => k.startsWith('home-') && k !== 'home-card')),
  ref: document.querySelector('.home-qt-ref')?.textContent.trim() || '',
  done: !!document.querySelector('.home-qt-done'),
  draft: document.querySelector('.home-worship-draft')?.textContent.trim() || '',
  kind: document.querySelector('.home-worship')?.innerText.includes('금요 열정 예배'),
  count: document.querySelector('.home-task-count')?.textContent.trim() || '',
  clear: document.querySelector('.home-tasks-clear')?.textContent.trim() || '',
  rows: document.querySelectorAll('.home-task-row').length,
}))()`);
check('묵상을 안 쓴 날에는 상태 줄을 두지 않는다', variant.ref === '빌립보서 4:4-9' && variant.done === false, JSON.stringify(variant));
// **작성 중인 주보만 있으면 예배 카드가 아예 서지 않는다**(사용자 결정 2026-09-14) —
// 홈은 정해진 것을 보는 자리라, 아직 손보는 중인 주보가 설교 제목을 내걸면 안 된다.
// 예전에는 메타 줄 머리에 '작성 중 ·' 표시를 붙였고 그 자리(.home-worship-draft)는
// 이제 죽은 코드다(tests/logcheck가 없다를 단정한다).
check('작성 중인 주보만 있으면 예배 카드가 서지 않는다',
  variant.draft === '' && !variant.cards.includes('home-worship'), JSON.stringify(variant));
check('명단에 안 이어진 계정에는 내 순 카드가 없다',
  JSON.stringify(variant.cards) === '["home-qt","home-tasks"]', JSON.stringify(variant.cards));
check('맡은 업무를 다 끝냈으면 줄 자리에 상태 한 줄',
  variant.count === '0건' && variant.rows === 0 && variant.clear === '다 정리되었어요', JSON.stringify(variant));

// ── 5) 아무것도 없을 때 (게스트 · 클라우드 꺼짐) ────────────────────────────
await enter({ app: APP_NO_TASKS, qt: null, entries: null, worship: null, groups: null });
const empty = await ev(`(() => ({
  cards: document.querySelectorAll('.home-card').length,
  greeting: document.querySelector('.home-greeting')?.textContent.trim() || '',
  empty: document.querySelector('.home-empty')?.textContent.trim() || '',
  boom: !!document.querySelector('.error-boundary') || document.body.innerText.includes('문제가 생겼어요'),
}))()`);
check('데이터가 하나도 없어도 홈이 깨지지 않는다', empty.cards === 0 && empty.boom === false, JSON.stringify(empty));
check('인사말은 남고 빈 자리는 한 줄이다',
  empty.greeting === wantGreeting
  && empty.empty === '예배 · 말씀 · 모임 소식이 아직 올라오지 않았어요', JSON.stringify(empty));

// ── 5b) 랜딩 쇼케이스 (사용자 요청 2026-09-03) ──────────────────────────────
// 카드 넷 아래 네 블록(예배 · 말씀 · 모임 · 업무). **카드가 하나도 없는 날에도 선다** —
// 여기는 '오늘 무엇이 있는지'가 아니라 '여기서 무엇을 할 수 있는지'를 말하는 자리다.
// 화면 밖에서는 안 보이는 것이 정상이라(스크롤로 내려올 때 한 번 나타난다) 먼저
// 굴려 놓고 묻는다.
const showAt = async () => {
  await ev(`document.querySelector('.home-show').scrollIntoView({ block: 'center' })`);
  await sleep(900);
  return ev(`(() => {
    const items = [...document.querySelectorAll('.home-show-item')];
    return {
      keys: items.map(b => [...b.classList].find(k => k.startsWith('home-show-') && k !== 'home-show-item')),
      shown: items.filter(b => Number(getComputedStyle(b).opacity) > 0.9).length,
      cuts: items.map(b => b.querySelector('.home-show-cut')?.getAttribute('src') || ''),
      drawn: items.every(b => { const i = b.querySelector('.home-show-cut'); return i && i.complete && i.naturalWidth > 0; }),
      titles: items.map(b => b.querySelector('.home-show-name')?.textContent.trim() || ''),
      descs: items.map(b => (b.querySelector('.home-show-desc')?.textContent || '').replace(/\s+/g, ' ').trim()),
      motions: items.map(b => b.querySelectorAll('.home-mo').length),
      // 차례는 컷 → 제목 → 설명이다. 모션 그래픽은 **뺐다**(사용자 결정 2026-09-03).
      order: items.every(b => {
        const q = (k) => b.querySelector(k).getBoundingClientRect();
        const cut = q('.home-show-cut'), name = q('.home-show-name'), desc = q('.home-show-desc');
        return name.top >= cut.bottom - 1 && desc.top >= name.bottom - 1;
      }),
      motions: items.map(b => b.querySelectorAll('.home-mo').length),
      cols: getComputedStyle(document.querySelector('.home-show-grid')).gridTemplateColumns.split(' ').filter(Boolean).length,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`);
};
const show = await showAt();
check('쇼케이스는 예배 · 말씀 · 모임 · 업무 네 블록이다',
  JSON.stringify(show.keys) === '["home-show-worship","home-show-word","home-show-groups","home-show-work"]',
  JSON.stringify(show.keys));
check('스크롤로 내려오면 네 블록이 다 나타난다', show.shown === 4, `${show.shown}장`);
check('블록마다 캐릭터 컷이 있고 히어로 컷과 겹치지 않는다',
  show.drawn === true && show.cuts.every(c => c.includes('/chars/'))
  && !show.cuts.includes(hero.heroSrc), `${JSON.stringify(show.cuts)} / 히어로 ${hero.heroSrc}`);
// 문구는 사용자가 준 그대로여야 한다(2026-09-03) — 임의로 다듬으면 안 된다
check('블록의 제목·설명이 사용자가 준 문구 그대로다',
  JSON.stringify(show.titles) === '["예배","말씀","모임","업무"]'
  && JSON.stringify(show.descs) === JSON.stringify([
    '이번 주 주보를 확인하고 예배 중 예배 노트를 남겨요',
    '오늘 QT 본문을 읽고 묵상을 기록해요',
    '우리 나무, 우리 소모임의 명단과 나무모임 가이드를 확인해요',
    '내가 맡은 업무와 프로젝트를 이어서 진행해요',
  ]), JSON.stringify(show.descs));
// 모션 그래픽은 되살리지 말 것(사용자 결정 2026-09-03 — 글을 읽는 자리다)
check('블록에 모션 그래픽이 없다', show.motions.every(n => n === 0), JSON.stringify(show.motions));
check('블록의 차례는 컷 → 제목 → 설명이다', show.order === true, String(show.order));

// 눌러서 가는 것이 **hover 없이도** 보인다(§8) — 위 카드 넷과 같은 화살표다.
const showGo = await ev(`(() => {
  const arrows = [...document.querySelectorAll('.home-show-go')];
  return {
    n: arrows.length,
    visible: arrows.every(a => { const r = a.getBoundingClientRect();
      return r.width > 6 && r.height > 6 && Number(getComputedStyle(a).opacity) > 0.3; }),
    // transition에 all이 걸려 있으면 안 된다(§6-17-b) — 자리까지 전이되어 미끄러진다
    props: [...new Set([...document.querySelectorAll('.home-show-item')]
      .map(b => getComputedStyle(b).transitionProperty))],
  };
})()`);
check('블록마다 화살표가 hover 없이 보인다', showGo.n === 4 && showGo.visible === true, JSON.stringify(showGo));
check('블록의 전이 대상이 all이 아니다(§6-17-b)',
  showGo.props.every(p => !p.includes('all')), JSON.stringify(showGo.props));

// 호버에서 살짝 떠오르고 화살표가 오른쪽으로 미끄러진다
const hoverAt = async (on) => {
  const box = await ev(`(() => { const r = document.querySelector('.home-show-worship').getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 20) }; })()`);
  await send('Input.dispatchMouseEvent', on
    ? { type: 'mouseMoved', x: box.x, y: box.y }
    : { type: 'mouseMoved', x: 2, y: 2 });
  await sleep(420);
  // 테일윈드 4의 translate 유틸리티는 **transform이 아니라 `translate` 속성**을 쓴다 —
  // transform만 읽으면 값이 바뀌어도 내내 matrix(1,0,0,1,0,0)으로 보인다(실측).
  return ev(`(() => {
    const c = getComputedStyle(document.querySelector('.home-show-worship'));
    const a = getComputedStyle(document.querySelector('.home-show-worship .home-show-go'));
    return { card: c.translate + '|' + c.transform, arrow: a.translate + '|' + a.transform,
      cardTr: c.transitionProperty, arrowTr: a.transitionProperty };
  })()`);
};
const hoverOff = await hoverAt(false);
const hoverOn = await hoverAt(true);
check('호버에서 블록이 떠오르고 화살표가 미끄러진다',
  hoverOn.card !== hoverOff.card && hoverOn.arrow !== hoverOff.arrow,
  `카드 ${hoverOff.card} → ${hoverOn.card} / 화살표 ${hoverOff.arrow} → ${hoverOn.arrow}`);
// 값만 바뀌고 전이가 안 걸리면 툭 튄다 — 전이 목록에 translate가 있어야 한다
check('호버 전이가 translate에 걸려 있다',
  hoverOn.cardTr.includes('translate') && hoverOn.arrowTr.includes('translate'),
  `${hoverOn.cardTr} / ${hoverOn.arrowTr}`);
await hoverAt(false);

// 설명은 **사용자가 정한 자리**에서 두 줄로 나뉜다(1440). 두 도막을 각자 span으로
// 감싸 두었으니 두 span이 서로 다른 줄에 있는지만 보면 된다.
const showLines = await ev(`(() => [...document.querySelectorAll('.home-show-item')].map(b => {
  const a = b.querySelector('.home-show-l1').getBoundingClientRect();
  const c = b.querySelector('.home-show-l2').getBoundingClientRect();
  return { two: c.top >= a.bottom - 1, a: Math.round(a.height), c: Math.round(c.height) };
}))()`);
check('1440에서 설명이 정한 자리에서 두 줄로 나뉜다',
  showLines.every(l => l.two === true), JSON.stringify(showLines));
check('1440px에서 4열이고 가로로 넘치지 않는다', show.cols === 4 && show.over <= 0, `${show.cols}열 / 넘침 ${show.over}px`);
check('섹션 제목이 사용자가 정한 문구다',
  (await ev(`document.querySelector('.home-show-title')?.textContent.trim()`)) === '더다붓 워크스페이스에서 할 수 있는 것');

// 블록을 누르면 그 화면으로 간다. '업무'는 업무 대시보드다(하단 바가 업무 모드로 바뀐다).
await ev(`document.querySelector('.home-show-word').click()`); await sleep(1200);
const showToWord = await ev(`(() => { const t = [...document.querySelectorAll('button')].map(b => b.textContent.trim());
  return t.includes('QT') && t.includes('성경 읽기'); })()`);
check('쇼케이스 블록을 누르면 그 화면으로 간다', showToWord === true);
await goHome();
await ev(`document.querySelector('.home-show').scrollIntoView({ block: 'center' })`); await sleep(500);
await ev(`document.querySelector('.home-show-work').click()`); await sleep(1200);
check("'업무' 블록은 업무 대시보드로 간다",
  (await ev(`document.body.innerText.includes('업무 대시보드') || !!document.querySelector('.kpi-grid')`)) === true);
await goHome();

// 소식이 하나도 없는 날 — 카드는 없어도 쇼케이스는 남는다
await enter({ app: APP_NO_TASKS, qt: null, entries: null, worship: null, groups: null });
const showEmpty = await showAt();
check('소식이 없는 날에도 쇼케이스는 선다',
  showEmpty.keys.length === 4 && showEmpty.shown === 4, JSON.stringify(showEmpty.keys));

// ── 5c) 쇼케이스가 폭마다 예쁘게 서는가 (사용자 요청 2026-09-03) ───────────
// 다섯 폭에서 본다: 넘침 0 · 열 수 · 블록 안 요소가 가운데 · 모션 부품이 서로 안 겹침.
// 모션 상자는 고정 높이라 어느 폭에서도 잘리거나 이웃을 밀지 않아야 한다.
const showFit = async (w, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await sleep(700);
  await ev(`document.querySelector('.home-show').scrollIntoView({ block: 'center' })`);
  await sleep(400);
  return ev(`(() => {
    const items = [...document.querySelectorAll('.home-show-item')];
    const mid = (r) => (r.left + r.right) / 2;
    return {
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cols: getComputedStyle(document.querySelector('.home-show-grid')).gridTemplateColumns.split(' ').filter(Boolean).length,
      // 컷·제목·문장의 가운데가 블록의 가운데와 같은가
      offCenter: Math.max(...items.map(b => {
        const r = b.getBoundingClientRect();
        return Math.max(...['.home-show-cut', '.home-show-name', '.home-show-desc']
          .map(k => Math.abs(mid(b.querySelector(k).getBoundingClientRect()) - mid(r))));
      })).toFixed(1),
      // 글이 블록 밖으로 나가지 않았는가
      clipped: items.filter(b => {
        const r = b.getBoundingClientRect(), d = b.querySelector('.home-show-desc').getBoundingClientRect();
        return d.left < r.left - 0.5 || d.right > r.right + 0.5 || d.bottom > r.bottom + 0.5;
      }).length,
      cutH: [...new Set(items.map(b => Math.round(b.querySelector('.home-show-cut').getBoundingClientRect().height)))],
    };
  })()`);
};
await enter();
for (const [w, mobile, wantCols] of [[375, true, 1], [414, true, 1], [768, false, 2], [1024, false, 2], [1440, false, 4]]) {
  const f = await showFit(w, mobile);
  check(`쇼케이스 ${w}px — 넘침 없이 ${wantCols}열로 선다`,
    f.over <= 0 && f.cols === wantCols, `${f.cols}열 / 넘침 ${f.over}px`);
  check(`쇼케이스 ${w}px — 블록 안 요소가 가운데이고 글이 안 잘린다`,
    Number(f.offCenter) <= 2 && f.clipped === 0 && f.cutH.length === 1 && f.cutH[0] === 96,
    `중심차 ${f.offCenter}px / 잘림 ${f.clipped} / 컷 ${JSON.stringify(f.cutH)}`);
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(500);

// ── 6) 폭 — 데스크톱 2열 · 375px 1열 ────────────────────────────────────────
await enter();
const cols = (sel) => ev(`(() => {
  const e = document.querySelector(${JSON.stringify(sel)});
  return e ? getComputedStyle(e).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
})()`);
const wideCols = await cols('.home-cards');
const sameWidth = await ev(`(() => {
  const s = document.querySelector('.home-screen').getBoundingClientRect();
  const c = document.querySelector('.home-cards').getBoundingClientRect();
  return [Math.round(c.left - s.left), Math.round(s.right - c.right)];
})()`);
check('데스크톱은 2열', wideCols === 2, String(wideCols));
check('카드 줄이 화면 폭을 그대로 쓴다(따로 좁히지 않는다)',
  JSON.stringify(sameWidth) === '[0,0]', JSON.stringify(sameWidth));

await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(900);
const mob = await ev(`(() => {
  const dpr = window.devicePixelRatio || 1;
  const all = [...document.querySelectorAll('img[src*="/chars/"]:not(.dab-face)')];
  const t = document.querySelector('.home-hero-text').getBoundingClientRect();
  const one = document.querySelector('.home-cut').getBoundingClientRect();
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    // **넘침은 main에서 잰다.** 스크롤하는 상자가 main(overflow-auto)이라 그 안이
    // 넘쳐도 documentElement의 scrollWidth는 그대로다 - 위의 over 하나만 보다가
    // 예배 카드의 긴 메타 줄이 카드 밖으로 흘러나간 것을 놓쳤다(2026-09-06).
    mainOver: (() => { const m = document.querySelector('main'); return m ? m.scrollWidth - m.clientWidth : -1; })(),
    // 좌우 여백이 같은가 - 사용자가 본 증상은 '오른쪽만 여백이 없다'였다
    gutter: (() => {
      const r = document.querySelector('.home-card').getBoundingClientRect();
      return [Math.round(r.left), Math.round(window.innerWidth - r.right)];
    })(),
    cards: document.querySelectorAll('.home-card').length,
    wide: [...document.querySelectorAll('.home-card')].some(c => c.getBoundingClientRect().right > window.innerWidth + 0.5),
    // 한 줄로 자르는 줄들이 정말 잘리는가 - 인라인 상자에는 overflow가 걸리지 않아
    // whitespace-nowrap만 남으면 글이 카드 밖으로 나간다(views/homeView.jsx ONE_LINE)
    spill: ['.home-qt-first', '.home-worship-sub', '.home-sun-meta']
      .map(q => document.querySelector(q)).filter(Boolean)
      .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible')
      .map(e => e.className.split(' ')[0]),
    cuts: all.length,
    // 컷의 rect로 잰다 - 담는 상자는 블록이라 내용과 무관하게 폭이 꽉 차서, 그것으로
    // 재면 컷이 화면을 넘어도 언제나 0으로 나온다.
    // (이 주석에 역따옴표를 쓰지 말 것 - 이 블록 전체가 템플릿 문자열이라 거기서 끊긴다)
    cutOver: (() => {
      const r = all.map(c => c.getBoundingClientRect());
      return Math.round(Math.max(Math.max(...r.map(x => x.right)) - window.innerWidth, -Math.min(...r.map(x => x.left))));
    })(),
    // 레티나에서 받은 파일보다 크게 그려지는 컷 (naturalHeight는 밀도 보정된 값)
    upscaled: all.filter(c => Math.round(c.getBoundingClientRect().height) > c.naturalHeight + 1)
      .map(c => (c.currentSrc || '').split('/').pop() + ' ' + Math.round(c.getBoundingClientRect().height) + '/' + c.naturalHeight),
    retina: all.every(c => (c.currentSrc || '').includes('@2x.webp')),
    cutBelow: one.top >= t.bottom - 1,
    dpr,
  };
})()`);
const mobCols = await cols('.home-cards');
check('모바일 375px — 가로로 넘치지 않는다', mob.over <= 0 && mob.mainOver <= 0,
  `문서 ${mob.over}px / main ${mob.mainOver}px`);
check('모바일 375px — 카드 좌우 여백이 같다', mob.gutter[0] === mob.gutter[1], JSON.stringify(mob.gutter));
check('한 줄 메타는 카드 밖으로 흘러나가지 않는다', mob.spill.length === 0, JSON.stringify(mob.spill));
check('모바일 375px — 카드가 한 줄에 하나씩', mobCols === 1 && mob.cards === 4 && mob.wide === false, `${mobCols}열 / ${mob.cards}장`);
const showCols = await cols('.home-show-grid');
check('모바일 375px — 쇼케이스는 한 줄에 하나씩', showCols === 1, `${showCols}열`);
check('모바일 375px — 컷 다섯 장이 가로로 넘치지 않는다',
  mob.cuts === 5 && mob.cutOver <= 0 && mob.cutBelow === true,
  `${mob.cuts}장 / 넘침 ${mob.cutOver}px`);
// 레티나(dpr 2)가 진짜 시험대다 — 원본이 200px 남짓이라 여기서 넘기면 흐려진다
check('레티나에서는 @2x 컷을 받고, 받은 파일보다 크게 그리지 않는다',
  mob.retina === true && mob.upscaled.length === 0,
  `dpr ${mob.dpr} / @2x ${mob.retina} / ${JSON.stringify(mob.upscaled)}`);

// ── 6b) 긴 메타 한 줄 — 카드가 오른쪽으로 밀리지 않는가 ─────────────────────
// 375px에서 자를 수밖에 없는 줄을 심는다. 세 가지를 같이 본다:
//   · 줄이 정말 잘리는가(안 잘리면 아래 둘은 우연히 통과할 수 있다)
//   · 카드 좌우 여백이 같은가 — 사용자가 본 증상이 '오른쪽만 없다'였다
//   · 카드 안의 어떤 것도 카드 밖으로 나가지 않는가
await enter({ worship: WORSHIP_LONG, app: APP_LONG_DUE });
await sleep(600);
const long = await ev(`(() => {
  const cards = [...document.querySelectorAll('.home-card')];
  const c0 = cards[0].getBoundingClientRect();
  const sub = document.querySelector('.home-worship-sub');
  const spill = [];
  cards.forEach(c => {
    const cr = c.getBoundingClientRect();
    c.querySelectorAll('*').forEach(e => {
      if (e.getBoundingClientRect().right > cr.right + 0.5) spill.push(String(e.className).split(' ')[0]);
    });
  });
  return {
    text: sub ? sub.textContent.trim() : '',
    cut: sub ? sub.scrollWidth > sub.clientWidth : false,
    gutter: [Math.round(c0.left), Math.round(window.innerWidth - c0.right)],
    widths: [...new Set(cards.map(c => Math.round(c.getBoundingClientRect().width)))],
    spill: [...new Set(spill)],
  };
})()`);
check('긴 메타 한 줄은 카드 안에서 잘린다', long.cut === true, `${long.text} / 잘림 ${long.cut}`);
check('긴 메타가 있어도 카드 좌우 여백이 같다',
  long.gutter[0] === long.gutter[1] && long.widths.length === 1,
  `여백 ${JSON.stringify(long.gutter)} / 폭 ${JSON.stringify(long.widths)}`);
check('긴 메타가 있어도 카드 밖으로 나가는 것이 없다',
  long.spill.length === 0, JSON.stringify(long.spill));

// 업무 줄의 마감 날짜 — 가장 긴 표기에서도 한 줄이고 줄 높이를 넘지 않는다
const due = await ev(`(() => {
  const cells = [...document.querySelectorAll('.home-task-due')];
  const rows = [...document.querySelectorAll('.home-task-row')];
  return {
    texts: cells.map(c => c.textContent.trim()),
    // 두 줄로 접히면 높이가 한 줄(약 17px)의 두 배가 된다
    tall: cells.filter(c => c.getBoundingClientRect().height > 25).map(c => c.textContent.trim()),
    // 줄(21px) 밖으로 삐져나온 칸
    out: cells.filter((c, i) => c.getBoundingClientRect().bottom > rows[i].getBoundingClientRect().bottom + 0.5)
      .map(c => c.textContent.trim()),
    // 제목이 날짜를 덮지 않는가 — 폭을 못 박는 이유가 이 정렬이다
    starts: [...new Set(rows.map(r => Math.round(r.lastElementChild.getBoundingClientRect().left)))],
    rowH: [...new Set(rows.map(r => Math.round(r.getBoundingClientRect().height)))],
  };
})()`);
check('가장 긴 마감 날짜도 한 줄로 선다', due.tall.length === 0 && due.out.length === 0,
  `${JSON.stringify(due.texts)} / 접힘 ${JSON.stringify(due.tall)} / 넘침 ${JSON.stringify(due.out)}`);
check('업무 줄 높이와 제목 시작 자리는 그대로다',
  JSON.stringify(due.rowH) === '[21]' && due.starts.length === 1,
  `높이 ${JSON.stringify(due.rowH)} / 제목 시작 ${JSON.stringify(due.starts)}`);
await enter();

await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ── 6c) 한 갈래가 늦게 와도 자리가 안 밀린다 (사용자 지적 2026-09-07) ─────────
// 게스트에서는 네 갈래가 거의 같은 프레임에 답해서 실물의 느린 회선을 못 본다. 하나만
// 진짜로 늦추면 된다: **오늘의 QT는 성경 본문 첫 절까지 싣느라 `/bible/*`를 받는다**
// (services/bible.js). 그 요청을 잡아 두면 QT 갈래만 'wait'에 머문다.
// 보는 것 셋: ① 자리 차례가 그대로인가 ② 그 칸에 같은 크기의 스켈레톤이 서 있는가
// ③ 도착하면 **그 자리에서** 내용으로 바뀌는가(.dc-fade — 다시 떠오르지 않는다).
// 되돌리기 검사: homeView의 orderedSlots에서 'wait'을 빼면(=예전 동작) QT 칸이 아예
// 없어져서 첫 단정의 차례가 ['worship','tasks','sun']이 되고 바로 깨진다.
// services/bible.js가 본문을 Cache Storage(`bible-*`)에 남기므로(2026-09-08) 두 번째 진입부터는
// `/bible/*`가 네트워크로 안 나간다 — 가로챌 요청이 있으려면 새로고침 **전에** 비워야 한다.
await ev(`(async () => { try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('bible')).map(k => caches.delete(k))); } catch {} })()`);
await sleep(200);
await send('Fetch.enable', { patterns: [{ urlPattern: '*/bible/*' }] });
await ev(plant());
await send('Page.navigate', { url: URL_BASE });
const held = await wait('Fetch.requestPaused', 15000);
await sleep(1400);
const late = await ev(`(() => {
  const cells = [...document.querySelectorAll('.home-cards > [data-slot]')];
  const skel = document.querySelector('.home-skel');
  const real = document.querySelector('.home-card');
  const h = (e) => e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null;
  const line = (e, k) => e ? Math.round(e.querySelector(k).getBoundingClientRect().height * 10) / 10 : null;
  return {
    slots: cells.map(c => c.dataset.slot + ':' + c.dataset.state),
    skelH: h(skel), realH: h(real),
    // 스켈레톤의 줄 상자가 진짜 카드와 같은가 — 라벨 자리 · 초점 줄 · 메타 줄
    rows: [line(skel, '.home-skel-head'), line(skel, '.home-skel-focus'), line(skel, '.home-skel-meta')],
    realRows: [line(real, '.home-card-head'), line(real, '.home-card-focus'), line(real, '.home-card-meta')],
    // 기다리는 중임이 보이는가(훑고 지나가는 빛 · §6-9-e)
    shimmer: document.querySelectorAll('.home-skel .dc-skeleton').length,
  };
})()`);
check('늦게 오는 갈래는 제 자리에서 기다린다(차례가 안 밀린다)',
  JSON.stringify(late.slots) === JSON.stringify(['qt:wait', 'worship:ready', 'tasks:ready', 'sun:ready']),
  JSON.stringify(late.slots));
check('기다리는 칸은 카드와 같은 크기·같은 줄 상자다',
  Math.abs(late.skelH - late.realH) <= 1
  && JSON.stringify(late.rows) === JSON.stringify(late.realRows) && late.shimmer === 3,
  `${late.skelH}/${late.realH} · ${JSON.stringify(late.rows)} vs ${JSON.stringify(late.realRows)}`);
// 잡아 둔 것을 놓아 준다 — `/bible`은 목차 + 책 파일이라 한 건이 아니다
await send('Fetch.continueRequest', { requestId: held.params.requestId });
for (let i = 0; i < 6; i++) {
  try {
    const next = await wait('Fetch.requestPaused', 500);
    await send('Fetch.continueRequest', { requestId: next.params.requestId }).catch(() => {});
  } catch { /* 더 잡힌 것이 없다 */ }
}
await send('Fetch.disable');
await sleep(900);
const arrived = await ev(`(() => {
  const cells = [...document.querySelectorAll('.home-cards > [data-slot]')];
  const qt = document.querySelector('.home-qt');
  return {
    slots: cells.map(c => c.dataset.slot + ':' + c.dataset.state),
    enter: qt ? [...qt.classList].filter(k => k === 'dc-card' || k === 'dc-fade').join() : '',
    delay: qt ? getComputedStyle(qt).animationDelay : '',
    ref: document.querySelector('.home-qt-ref')?.textContent.trim() || '',
  };
})()`);
check('늦은 갈래가 도착하면 그 자리에서 내용으로 바뀐다',
  JSON.stringify(arrived.slots) === JSON.stringify(['qt:ready', 'worship:ready', 'tasks:ready', 'sun:ready'])
  && arrived.ref === '빌립보서 4:4-9', JSON.stringify(arrived));
check('그 칸은 다시 떠오르지 않고 그 자리에서 밝아진다(.dc-fade · 지연 0)',
  arrived.enter === 'dc-fade' && arrived.delay === '0s', JSON.stringify(arrived));

// reduced-motion에서 `.dc-fade`도 같이 꺼진다(§4.2 — 새 클래스는 그 블록에 같이 적는다)
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await enter();
const rm = await ev(`(() => {
  const el = document.createElement('div');
  el.className = 'dc-fade'; document.body.appendChild(el);
  const a = getComputedStyle(el).animationName;
  el.remove();
  const card = document.querySelector('.home-card');
  return { fade: a, card: card ? getComputedStyle(card).animationName : null };
})()`);
check('reduced-motion에서 홈 카드 등장 모션이 꺼진다',
  rm.fade === 'none' && rm.card === 'none', JSON.stringify(rm));
await send('Emulation.setEmulatedMedia', { features: [] });
await enter();

// ── 7) 다크 — 색을 박아 두지 않았는가 ───────────────────────────────────────
// "예쁜가"가 아니라 **읽을 수 있는가**만 본다(themefit·groups와 같은 기준 2.0).
const paint = () => ev(`(() => {
  const grab = (s) => { const e = document.querySelector(s); if (!e) return null;
    const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color }; };
  return {
    card: grab('.home-card'), ref: grab('.home-qt-ref'), title: grab('.home-worship-title'),
    count: grab('.home-task-count'), sun: grab('.home-sun-name'), date: grab('.home-date'),
    done: grab('.home-qt-done'),
    // 히어로는 카드가 아니라 **화면 바탕** 위에 선다 — 배경은 body에서 잰다
    page: { bg: getComputedStyle(document.body).backgroundColor, fg: '' },
    greeting: grab('.home-greeting'), tagline: grab('.home-tagline'), chip: grab('.home-date'),
  };
})()`);
const lum = (s) => {
  const [r, g, b] = (String(s).match(/[\d.]+/g) || ['0', '0', '0']).slice(0, 3)
    .map(v => { const x = Number(v) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const lightPaint = await paint();
await enter({ theme: 'dark' });
const darkPaint = await paint();
check('다크에서 카드가 색을 바꾼다(토큰을 쓴다)',
  !!darkPaint.card && darkPaint.card.bg !== lightPaint.card.bg && darkPaint.ref.fg !== lightPaint.ref.fg,
  `${lightPaint.card?.bg} → ${darkPaint.card?.bg}`);
const dc = [
  ['오늘 구절', contrast(darkPaint.ref.fg, darkPaint.card.bg)],
  ['설교 제목', contrast(darkPaint.title.fg, darkPaint.card.bg)],
  ['업무 건수', contrast(darkPaint.count.fg, darkPaint.card.bg)],
  ['순 이름', contrast(darkPaint.sun.fg, darkPaint.card.bg)],
  ['기록 상태', contrast(darkPaint.done.fg, darkPaint.card.bg)],
];
check('다크에서도 카드 글자가 배경에 묻히지 않는다', dc.every(([, v]) => v >= 2),
  dc.map(([n, v]) => `${n} ${v.toFixed(1)}`).join(' · '));
// 히어로는 카드 밖(화면 바탕 위)이라 따로 잰다 — 여기서 색을 박아 두면 다크에서
// 인사말이 바탕에 묻힌다(캐릭터 그림은 투명 배경이라 그대로 얹힌다).
const dh = [
  ['인사말', contrast(darkPaint.greeting.fg, darkPaint.page.bg)],
  ['태그라인', contrast(darkPaint.tagline.fg, darkPaint.page.bg)],
  ['날짜 칩', contrast(darkPaint.chip.fg, darkPaint.chip.bg)],
];
check('다크에서도 히어로 글자가 바탕에 묻히지 않는다', dh.every(([, v]) => v >= 2),
  dh.map(([n, v]) => `${n} ${v.toFixed(1)}`).join(' · '));
check('다크에서 히어로 글자도 색을 바꾼다(토큰을 쓴다)',
  darkPaint.greeting.fg !== lightPaint.greeting.fg && darkPaint.tagline.fg !== lightPaint.tagline.fg,
  `${lightPaint.greeting?.fg} → ${darkPaint.greeting?.fg}`);

// ── 은혜와 리듬(2026-09-25 · 목업 3·7·8번) — 오늘의 예배 · 지난 해의 오늘 · 발자취 ──────────────
// 시각은 plant({ now })로 정한다(homeView momentNow · 개발 서버에서만 듣는다).
// 되돌리기 검사: orderedSlots의 sunday 갈래를 지우면 '예배가 맨 앞 두 칸'·'내 순 카드는 빠진다'가,
// TodayWorshipCard의 order 뒤집기를 지우면 '13:30 뒤에는 출석이 앞'이, 광고 줄의 번호 칸을 지우면 '광고는 종이처럼'이,
// 알약 자리를 지우면 '작년 이맘때'·'발자취 입구'가 깨진다.
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const WORSHIP_SUN = { services: [
  { id: 's0', kind: 'sunday', service_date: shift(TODAY, -7), status: 'published', title: '지난 주일', passage_ref: '', preacher: '' },
  { id: 's1', kind: 'sunday', service_date: TODAY, status: 'published', title: '당신은 기름을 들고 있습니다', passage_ref: '사사기 9:7-15',
    preacher: '임성빈 전도사님', praise_leader: '조해리', praise_playlist_url: '',
    songs: [{ title: '마커스워십 - 나의 맘 받으소서', link: 'https://www.youtube.com/watch?v=abc' }, { title: 'WELOVE - 모든 상황 속에서' }],
    notices: [
      { title: '다음 주 예배 위원', body: '대표기도: 이수빈 형제\n헌금봉헌: 윤현서 자매' },
      { title: '다음 주 예배 안내', body: '' },
      { title: '교우동정', body: '생일자: 조현재 형제' },
      { title: '', body: '' },
    ] },
] };
const todayCard = () => ev(`(() => {
  const grid = document.querySelector('.home-cards');
  const c = document.querySelector('.home-today');
  const cells = grid ? [...grid.children].map(x => x.dataset.slot) : [];
  if (!c) return { none: true, cells, sun: !!document.querySelector('.home-sun') };
  const g = grid.getBoundingClientRect(), r = c.getBoundingClientRect();
  const lis = [...c.querySelectorAll('[data-notice]')];
  const titleX = lis.map(li => { const s = li.querySelector('span.min-w-0 > span') || li.lastElementChild; return Math.round(s.getBoundingClientRect().left); });
  const cut = document.querySelector('.home-cut');
  return {
    first: cells[0], cells, wide: Math.abs(r.width - g.width) < 2, today: c.dataset.today,
    label: c.querySelector('.home-card-head')?.textContent.trim(),
    parts: [...c.querySelectorAll('[data-part]')].map(p => p.dataset.part),
    sun: !!document.querySelector('.home-sun'),
    lock: c.querySelector('[data-att-lock]')?.textContent.trim() || '',
    count: c.querySelector('[data-att-count]')?.textContent.trim() || '',
    btns: [...c.querySelectorAll('[data-part="att"] button')].map(b => b.textContent.trim()),
    notices: lis.map(li => li.textContent.trim()), titleX,
    align: lis.map(li => getComputedStyle(li).textAlign),
    nums: lis.map(li => li.firstElementChild.textContent.trim()),
    songs: [...c.querySelectorAll('.home-today-song')].map(s => s.textContent.trim()),
    songLink: !!c.querySelector('[data-part="songs"] a[href*="youtube"]'),
    leader: c.querySelector('.home-today-songs-head')?.textContent.trim() || '',
    cut: !!cut && cut.getBoundingClientRect().height > 50,
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  };
})()`);
await enter({ worship: WORSHIP_SUN, now: `${TODAY} 11:40:00` });
const sunBefore = await todayCard();
check('예배 날 08:00 뒤에는 오늘의 예배가 격자 맨 앞 두 칸', sunBefore.first === 'worship' && sunBefore.wide && sunBefore.label === '오늘 예배', JSON.stringify(sunBefore));
check('내 순 카드는 출석 칸으로 들어가 격자에서 빠진다', !sunBefore.sun && sunBefore.cells.join(',') === 'worship,qt,tasks', JSON.stringify(sunBefore.cells));
check('13:30 전에는 찬양이 앞 · 출석은 잠긴 표시만', sunBefore.today === 'before' && sunBefore.parts.join(',') === 'songs,notices,att' && sunBefore.lock === '13:30부터',
  JSON.stringify({ parts: sunBefore.parts, lock: sunBefore.lock }));
// 찬양 칸 머리에 인도자(사용자 결정 2026-09-25 — 오늘의 예배 카드에서만). 게스트는 명단이 없어 적힌 글자 그대로다.
// 되돌리기 검사: TodayWorshipCard에 leader를 넘기지 않으면 머리가 '찬양'만 남아 깨진다.
check('찬양은 주보의 제목 한 줄 그대로 · 링크가 있으면 연다 · 머리에 찬양 인도자',
  sunBefore.songs.join('|') === '마커스워십 - 나의 맘 받으소서|WELOVE - 모든 상황 속에서' && sunBefore.songLink
  && sunBefore.leader === '찬양 인도 조해리', JSON.stringify({ songs: sunBefore.songs, head: sunBefore.leader }));
check('광고는 종이처럼 — 번호 · 왼쪽 정렬 · 본문이 빈 광고도 같은 들여쓰기 · 빈 줄은 뺀다',
  sunBefore.notices.length === 3 && sunBefore.nums.join(',') === '1,2,3' && sunBefore.align.every(a => a === 'left' || a === 'start')
  && new Set(sunBefore.titleX).size === 1 && sunBefore.notices[1] === '2다음 주 예배 안내', JSON.stringify({ n: sunBefore.notices, x: sunBefore.titleX }));
check('히어로 캐릭터는 그대로 선다', sunBefore.cut === true);
await enter({ worship: { ...WORSHIP_SUN, attendance: [{ service_id: 's1', person_id: 'p1' }, { service_id: 's1', person_id: 'p2' }, { service_id: 's1', person_id: 'x9' }] },
  now: `${TODAY} 15:10:00` });
const sunAfter = await todayCard();
check('13:30 뒤에는 출석이 앞 · 우리 순 오늘 참석 수', sunAfter.today === 'after' && sunAfter.parts[0] === 'att' && sunAfter.count.replace(/\s+/g, ' ') === '2 / 3명 참석',
  JSON.stringify({ parts: sunAfter.parts, count: sunAfter.count }));
check('출석 체크는 순장에게만 · 예배 노트는 누구나', !sunAfter.btns.includes('출석 체크') && sunAfter.btns.includes('예배 노트'), JSON.stringify(sunAfter.btns));
await enter({ worship: WORSHIP_SUN, now: `${TODAY} 07:59:00` });
const sunEarly = await todayCard();
check('07:59에는 평소 홈(카드 넷 그대로)', sunEarly.none === true && sunEarly.sun === true, JSON.stringify(sunEarly));
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await enter({ worship: WORSHIP_SUN, now: `${TODAY} 11:40:00` });
const sunPhone = await todayCard();
check('375에서도 오늘의 예배가 맨 앞 · 가로로 넘치지 않는다', sunPhone.first === 'worship' && !sunPhone.overflow && sunPhone.cut, JSON.stringify({ first: sunPhone.first, overflow: sunPhone.overflow }));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// 주일 모드의 뼈대 — 예배 목록이 아직 없는 첫 그림에도 예배 자리가 **맨 앞 두 칸**으로 선다(19차 묶음 J ★).
// 예전에는 뼈대가 평소 차례(QT · 예배 한 칸 …)로 섰다가 목록이 오면 예배 카드가 앞으로 오며 격자가 다시 짜였다.
// 판정은 실제 카드와 같은 sundayMode이고, 재료는 지난 날 열쇠에 남은 목록이다 — 오늘 열쇠를 비우고 어제 열쇠로
// 옮겨 둔 뒤 홈에 다시 들어와 **첫 그림**의 예배 뼈대를 잰다.
// 되돌리기 검사: homeView의 `sunday`를 `sundayMode(todayService, nowK)`로 되돌리면(뼈대가 평소 차례) 이 단정이 깨진다.
await enter({ worship: WORSHIP_SUN, now: `${TODAY} 11:40:00` });
await ev(`(async () => {
  const c = await import('/src/services/cache.js');
  const v = c.readCache('home:services:${TODAY}');
  c.dropCache('home:services');
  c.writeCache('home:services:${shift(TODAY, -1)}', v);
})()`);
await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '말씀')?.click()`);
await sleep(700);
await ev(`(() => {
  window.__sunSkel = null;
  const ob = new MutationObserver(() => {
    const grid = document.querySelector('.home-cards');
    const sk = grid?.querySelector('.home-skel-worship');
    if (!sk) return;
    window.__sunSkel = { first: grid.firstElementChild?.dataset.slot || '', w: Math.round(sk.getBoundingClientRect().width) };
    ob.disconnect();
  });
  ob.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => ob.disconnect(), 5000);
})()`);
await goHome();
await sleep(600);
const sunSkel = await ev(`({ skel: window.__sunSkel, real: Math.round(document.querySelector('.home-today')?.getBoundingClientRect().width || 0),
  cells: [...document.querySelectorAll('.home-cards > [data-slot]')].map(x => x.dataset.slot) })`);
check('주일 모드의 뼈대도 예배가 맨 앞 두 칸 — 첫 칸 폭이 실제 오늘의 예배 카드 폭과 같다',
  sunSkel.skel?.first === 'worship' && sunSkel.real > 0 && Math.abs(sunSkel.skel.w - sunSkel.real) <= 1
  && sunSkel.cells.join(',') === 'worship,qt,tasks', JSON.stringify(sunSkel));

// 지난 해의 오늘 — 작년 오늘 ±7일 activity가 가장 많은 작년 프로젝트 하나 · 모두에게 같은 줄
const LOG = (iso) => [{ id: `l${iso}`, action: '상태를 바꿨습니다.', author: '조해리', timestamp: iso }];
const YA_APP = {
  ...APP,
  projects: { byId: {
    old: { id: 'old', title: '2026 하계 수련회', year: 2026, archived: true, pinnedLinks: [] },
    now: { id: 'now', title: '2027 하계 수련회', year: 2027, pinnedLinks: [] },
  }, allIds: ['old', 'now'] },
  tasks: { byId: {
    y1: { ...mkTask({ id: 'y1', title: '수련회 포스터 제작', status: '완료', due: '2026-08-03' }), projectId: 'old', activityLog: [...LOG('2026-07-30T03:00:00Z'), ...LOG('2026-07-31T03:00:00Z')] },
    y2: { ...mkTask({ id: 'y2', title: '기도카드 제작', status: '완료', due: '2026-07-26' }), projectId: 'old', activityLog: LOG('2026-07-28T03:00:00Z') },
    y3: { ...mkTask({ id: 'y3', title: '올해 포스터', status: '진행 중', due: '2027-07-30' }), projectId: 'now', activityLog: [...LOG('2026-07-30T01:00:00Z'), ...LOG('2026-07-30T02:00:00Z'), ...LOG('2026-07-30T04:00:00Z'), ...LOG('2026-07-30T05:00:00Z')] },
  }, allIds: ['y1', 'y2', 'y3'] },
};
await enter({ app: YA_APP, now: '2027-07-29 10:00:00' });
const ya = await ev(`(() => { const b = document.querySelector('[data-year-ago]'); return b ? b.textContent.trim() : null; })()`);
check("태그라인 아래 '작년 이맘때' + 작년 프로젝트(보관이어도) — 올해 프로젝트는 고르지 않는다", ya === '작년 이맘때2026 하계 수련회', String(ya));
await ev(`document.querySelector('[data-year-ago]')?.click()`);
await sleep(300);
const yaOpen = await ev(`(() => ({
  head: document.querySelector('[data-year-ago-project]')?.textContent.trim() || '',
  rows: [...document.querySelectorAll('[data-year-ago-task]')].map(b => b.textContent.trim()),
}))()`);
check('누르면 그 창에 마감·완료가 걸린 업무가 날짜순으로 펴진다', yaOpen.head === '2026 · 2026 하계 수련회' && yaOpen.rows.join('|') === '7. 26.기도카드 제작|8. 3.수련회 포스터 제작',
  JSON.stringify(yaOpen));
await ev(`document.querySelector('[data-year-ago-task="y2"]')?.click()`);
await sleep(700);
const yaModal = await ev(`(() => { const m = document.querySelector('.fixed.inset-0.z-50'); return !!m && m.innerText.includes('기도카드 제작'); })()`);
check('줄을 누르면 그 업무 창이 열린다', yaModal === true);
await enter({ app: YA_APP });
check('지금(기본 시각 · 작년 창에 활동 없음)은 알약이 서지 않는다', await ev(`!document.querySelector('[data-year-ago], [data-footprint]')`));

// 발자취 — 12월 둘째 주일 ~ 1월 6일 · 나만 보는 한 장
const FOOT_APP = {
  ...APP,
  projects: { byId: { p1: { id: 'p1', title: '2026 하계 수련회', year: 2026, pinnedLinks: [] } }, allIds: ['p1'] },
  tasks: { byId: { f1: { ...mkTask({ id: 'f1', title: '포스터', status: '완료', due: '2026-08-01' }), assignees: ['노준석', '조해리', '김승찬'] } }, allIds: ['f1'] },
};
const FOOT_BIBLE = { lastRef: '', recentSearches: [],
  highlights: [{ ref: 'jdg 3:1', at: '2026-09-08T01:00:00Z', color: 'yellow' }, { ref: 'jdg 3:2', at: '2026-09-08T01:00:00Z', color: 'yellow' }, { ref: 'psa 23:1', at: '2025-05-01T01:00:00Z', color: 'green' }],
  bookmarks: [{ ref: 'luk 2', label: '누가복음 2장', at: '2026-09-12T01:00:00Z' }] };
await enter({ app: FOOT_APP, bible: FOOT_BIBLE, now: '2026-12-20 10:00:00' });
const footPill = await ev(`document.querySelector('[data-footprint]')?.textContent.trim() || null`);
check("12월 둘째 주일부터 같은 자리에 '2026년의 발자취' 입구", footPill === '2026년의 발자취' && await ev(`!document.querySelector('[data-year-ago]')`), String(footPill));
await ev(`document.querySelector('[data-footprint]')?.click()`);
await waitFoot();
async function waitFoot() { for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('[data-foot]')`)) return; await sleep(150); } }
const foot = await ev(`(() => {
  const page = document.querySelector('.home-foot-page');
  return {
    home: !!document.querySelector('.home-cards'),
    title: page?.querySelector('h2')?.textContent.trim(), sub: page?.querySelector('header p')?.textContent.trim(),
    secs: [...document.querySelectorAll('[data-foot]')].map(s => s.querySelector('h4').textContent.trim()),
    verse: document.querySelector('[data-foot="verses"] blockquote')?.textContent.trim() || '',
    verses: document.querySelectorAll('[data-foot="verses"] blockquote').length,
    marks: document.querySelector('[data-foot="bookmarks"]')?.textContent || '',
    faces: document.querySelectorAll('[data-foot="projects"] .rounded-full').length,
    back: document.querySelector('[data-foot-back]')?.textContent.trim(),
    counts: /\\d+\\s*(개|건|번|회|명)/.test(page?.innerText || ''),
  };
})()`);
check("발자취는 창이 아니라 화면 — '2026년의 발자취' · '예수님과 함께 걸어온 한 해' · 홈으로",
  !foot.home && foot.title === '2026년의 발자취' && foot.sub === '예수님과 함께 걸어온 한 해' && foot.back === '홈으로', JSON.stringify(foot));
check('구역은 마음에 남긴 구절 · 다시금 펼치게 된 말씀 · 더다붓과 함께한 프로젝트(쓴 노트가 없으면 그 구역은 없다)',
  foot.secs.join('|') === '마음에 남긴 구절|다시금 펼치게 된 말씀|더다붓과 함께한 프로젝트', JSON.stringify(foot.secs));
check('형광펜 구절은 본문까지 · 이어진 절은 한 줄 · 다른 해는 빠진다', foot.verses === 1 && foot.verse.includes('사사기 3:1-2') && foot.verse.length > 30, foot.verse.slice(0, 60));
check('북마크한 장 · 같이 한 얼굴 · 합계·횟수 글자 없음', foot.marks.includes('누가복음 2장') && foot.faces === 2 && !foot.counts, JSON.stringify({ faces: foot.faces, counts: foot.counts }));
await ev(`document.querySelector('[data-foot-back]')?.click()`);
await sleep(400);
check("'홈으로'로 돌아온다", await ev(`!!document.querySelector('.home-cards') && !document.querySelector('[data-foot]')`));
await enter({ app: FOOT_APP, bible: FOOT_BIBLE, now: '2027-01-07 10:00:00' });
check('1월 7일부터는 발자취 입구가 없다', await ev(`!document.querySelector('[data-footprint]')`));

// ── 카드 읽기 실패(시안 B4 · 사용자 승인 2026-10-15) ─────────────────────────────
// 캐시 없는 첫 읽기가 실패하면 그 카드가 빠지지 않고 **같은 크기로** 남아 제목 · 이유 · '다시 시도'(머리 줄의
// 화살표 자리)를 세운다. 셋 다 못 읽으면 '아직 올라오지 않았어요'가 아니라 실패 카드들이다.
// 실패는 게스트 저장 자리를 망가뜨려 만든다(PITFALLS 42-h — 예배 services: 1 · 모임 people: 1).
// **되돌리기**: orderedSlots의 `b.failed ? 'fail'`을 지우면 실패 카드가 빠지고 빈 줄이 선다(아래 넷이 다 깨진다).
{
  const logsBefore = logs.length;
  const pureFail = await ev(`(async () => { const m = await import('/src/views/homeView.jsx');
    return m.orderedSlots({ qt: { has: true }, worship: { failed: true }, tasks: {}, sun: { failed: true } }).map(s => s.key + ':' + s.state).join(','); })()`, true);
  check("못 읽은 갈래는 'none'이 아니라 'fail'로 자리를 지킨다(순수)", pureFail === 'qt:ready,worship:fail,sun:fail', pureFail);
  await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 1, mobile: true });
  await enter({ worship: { services: 1 } });
  const one = await ev(`(() => {
    const cells = [...document.querySelectorAll('.home-cards [data-slot]')];
    const f = document.querySelector('.home-cards [data-slot="worship"][data-state="fail"]');
    const qt = document.querySelector('.home-cards [data-slot="qt"]');
    const btn = f?.querySelector('.home-card-head .load-fail-retry');
    return { order: cells.map(c => c.dataset.slot + ':' + c.dataset.state).join(','),
      title: f?.querySelector('.load-fail-title')?.textContent || '', reason: f?.querySelector('.load-fail-reason')?.textContent || '',
      btn: btn?.textContent || '', btnRight: btn && Math.round(f.getBoundingClientRect().right - btn.getBoundingClientRect().right),
      headH: f ? Math.round(f.querySelector('.home-card-head').getBoundingClientRect().height) : 0,
      h: f ? Math.round(f.getBoundingClientRect().height) : 0, qtH: qt ? Math.round(qt.getBoundingClientRect().height) : 0,
      role: f?.getAttribute('role') };
  })()`);
  check('예배 목록을 못 읽으면 예배 카드가 그 자리에 실패로 남는다 — 제목 · 이유 · 머리 줄 오른쪽 다시 시도',
    one.order.startsWith('qt:ready,worship:fail') && one.title === '예배 소식을 받지 못했어요' && one.reason.length > 0
    && one.btn === '다시 시도' && one.btnRight >= 0 && one.btnRight <= 20 && one.headH === 18 && one.role === 'alert', JSON.stringify(one));
  check('실패 카드는 보통 카드와 같은 높이다(격자가 흔들리지 않는다)', one.h > 0 && Math.abs(one.h - one.qtH) <= 1, `${one.h} / ${one.qtH}`);
  // 다시 시도 — 저장 자리를 되살리고 누르면 그 갈래만 다시 읽어 카드가 선다
  await ev(`localStorage.setItem('church_worship_v1', JSON.stringify(${JSON.stringify(WORSHIP)}))`);
  await ev(`document.querySelector('[data-slot="worship"] .load-fail-retry')?.click()`);
  let back = null;
  for (let i = 0; i < 30; i++) { back = await ev(`document.querySelector('.home-cards [data-slot="worship"]')?.dataset.state || ''`); if (back === 'ready') break; await sleep(150); }
  check('다시 시도를 누르면 예배 카드가 다시 선다', back === 'ready' && await text('.home-worship-title') === '흔들리지 않는 기쁨', String(back));
  // 받을 수 있는 것이 다 실패 — 거짓 '아직 올라오지 않았어요' 대신 실패 카드들
  await enter({ app: APP_NO_TASKS, qt: null, entries: null, worship: { services: 1 }, groups: { people: 1, groups: 1, group_members: 1 } });
  const all = await ev(`({ empty: !!document.querySelector('.home-empty'),
    fails: [...document.querySelectorAll('.home-cards [data-state="fail"]')].map(c => c.dataset.slot + ':' + c.querySelector('.load-fail-title').textContent) })`);
  check("못 읽은 것만 남으면 '아직 올라오지 않았어요'가 서지 않고 실패 카드가 선다",
    !all.empty && all.fails.join('|') === 'worship:예배 소식을 받지 못했어요|sun:내 나무 소식을 받지 못했어요', JSON.stringify(all));
  // 일부러 낸 실패의 콘솔 줄은 이 검사의 몫이다
  const mine = logs.splice(logsBefore).filter(l => !/\[home\] (예배 목록|내 순)을 받지 못했어요/.test(l));
  logs.push(...mine);
}

await send('Emulation.clearDeviceMetricsOverride');
check('콘솔 오류 0', logs.length === 0, logs.slice(0, 3).join(' / '));

console.log(results.join('\n'));
console.log(logs.length ? '\n콘솔 오류:\n' + logs.slice(0, 6).join('\n') : '\n콘솔 오류 없음');
ws.close(); chrome.kill(); process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
