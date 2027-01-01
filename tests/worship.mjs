// 예배 줄기 — 주보 목록·상세(말씀/담당자/찬양/광고) · 작성·발행 · 출석 체크 · 내 예배 노트
//
// 게스트 모드에는 클라우드가 없어서 화면이 비어 있는 것이 정상이다. 그래서 예배 서비스
// 계층(services/worship.js)이 게스트에서 보는 자리(localStorage 'church_worship_v1')에
// 가짜 주보·명단을 심고, 화면을 실제로 눌러 본다. 자격(회장·순장·일반)은 시드의 me가
// 말한다 — 클라우드에서는 RLS가 같은 경계를 긋는다(0035·0036).
//
// **시드 날짜는 오늘 기준 상대값이다.** 출석 진입이 '예배 날짜가 지난 뒤'로 잠겼기
// 때문에(사용자 결정 2026-09-01), 달을 못 박으면 검사를 도는 시기에 따라 답이 달라진다.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSplit } from './_load.mjs';
const URL_BASE = process.argv[2] || 'http://localhost:4174';
const CHROME = (process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const PORT = 9573;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prof = mkdtempSync(join(tmpdir(), 'cwor-'));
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
const byText = (t) => `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(t)})`;
const check = (n, p, d = '') => results.push(`${p ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`);
// 화면이 그려질 때까지 기다린다. 고정 sleep만으로는 흔들린다 — 개발 서버가 처음
// 변환하는 청크(마크다운 편집기는 tiptap을 통째로 물고 온다)는 첫 진입에서 몇 초가
// 걸리고, 그동안 `querySelector(...).click()`은 null·undefined에 걸려 스위트가 통째로
// 죽는다(검사 하나가 FAIL 나는 것과 달리 결과가 아예 안 나온다).
const waitFor = async (expr, to = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < to) { if (await ev(expr)) return true; await sleep(120); }
  return false;
};
const HAS_CARD = `!!document.querySelector('.worship-card')`;
const HAS_DETAIL = `!!document.querySelector('.worship-detail .worship-tabpanel')`;
const HAS_EDIT = `!!${byText('수정')}`;
const HAS_ATT = `!!document.querySelector('.worship-att-open')`;

// 출석 메모 한 벌의 상태 — 읽기/편집 어느 모드인지, 도구 줄에 무엇이 어떤 순서로
// 서는지, 그리고 **실제로 주보 행에 남았는지**까지 한 번에 본다.
// `right`는 취소가 그 줄의 오른쪽 끝에 붙어 있는지다(§8 · 0이면 딱 붙어 있다).
const NOTE_STATE = `(() => ({
  read: !!document.querySelector('.att-note-read'),
  readText: document.querySelector('.att-note-read')?.textContent.trim() || '',
  box: !!document.querySelector('.att-note-box'),
  saveOff: document.querySelector('.att-note-save')?.disabled ?? null,
  cancel: !!document.querySelector('.att-note-cancel'),
  order: [...document.querySelectorAll('.att-note-tools button')].map(b => b.textContent.trim()),
  right: (() => {
    const c = document.querySelector('.att-note-cancel'); const t = document.querySelector('.att-note-tools');
    return c && t ? Math.round(t.getBoundingClientRect().right - c.getBoundingClientRect().right) : null;
  })(),
  state: document.querySelector('.worship-attendance .worship-save-state')?.textContent.trim() || '',
  stored: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1').attendance_note,
}))()`;

// ── 가짜 주보·명단 ──────────────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');
const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const PAST1 = shift(-3);      // 지난 주일 — 출석을 만질 수 있는 주보
const PAST2 = shift(-10);
const SOON = shift(4);        // 아직 오지 않은 예배 — 발행해도 출석은 안 열린다
// 순 편성은 그 예배 날짜의 연도 것을 쓴다(worship.serviceYear) — s1 기준으로 맞춘다
const Y = Number(PAST1.slice(0, 4));

const seed = {
  people: [
    { id: 'p1', name: '김윤주', profile_id: 'u1' },
    { id: 'p2', name: '천진영', profile_id: null },
    { id: 'p3', name: '김승찬', profile_id: null },
    { id: 'p4', name: '배현민', profile_id: null },
    // 확인 전(0128) — 스티커로 스스로 등록된 사람. **순에 넣지 않는다**(스스로 등록한 사람은 순이 없어 '순 미지정'에 선다)
    { id: 'p5', name: '임재훈', profile_id: null, pending_via: 'tag' },
    { id: 'p6', name: '노준석', profile_id: 'u2' },
    { id: 'p7', name: '조해리', profile_id: null },
    // 호칭 세 갈래를 화면에서 다 볼 수 있게 심는다(사용자 결정 2026-09-06):
    // 교역자(is_pastor) '전도사님' · 그 해 부장(people_roles) '부장님' · 나머지 '청년'.
    { id: 'p8', name: '양민혁', profile_id: null, is_pastor: true },
  ],
  // 부장은 명단 속성이 아니라 **그 해 직분 줄**이다(0043) — worship.fetchRoster가 읽는다
  people_roles: [{ person_id: 'p7', year: Y, role: 'director' }],
  groups: [
    { id: 'g1', type: 'sun', name: '꼬순', year: Y, leader_person_id: 'p1' },
    { id: 'g2', type: 'sun', name: 'TT순', year: Y, leader_person_id: 'p6' },
  ],
  group_members: [
    { group_id: 'g1', person_id: 'p2' }, { group_id: 'g1', person_id: 'p3' },
    { group_id: 'g2', person_id: 'p4' },
  ],
  services: [
    { id: 's1', kind: 'sunday', service_date: PAST1, status: 'published',
      title: '흔들리지 않는 기쁨', passage_ref: '이사야 32:9-20', preacher: '임성빈 전도사님',
      roles: [{ role: '대표기도', personId: 'p1', name: '김윤주' },
        { role: '말씀', personId: 'p8', name: '양민혁' },
        { role: '헌금봉헌', personId: null, name: '한상록 강사님' }],
      songs: [{ title: '주 은혜임을', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { title: '나의 반석이신 하나님' }],
      praise_leader: '조해리', praise_playlist_url: 'https://www.youtube.com/playlist?list=PLl2Yb-KJTF0Zq',
      notices: [{ title: '겨울 수련회 신청', body: '1월 20일까지 순장에게 신청해주세요' }],
      attendance_note: '' },
    { id: 's2', kind: '금요 열정 예배', service_date: PAST2, status: 'published',
      title: '깨어 기도하라', passage_ref: '주보 특별 순서', preacher: '양민혁 회장',
      roles: [], songs: [], notices: [] },
    { id: 's3', kind: 'sunday', service_date: SOON, status: 'draft',
      title: '', passage_ref: '', preacher: '', roles: [], songs: [], notices: [] },
  ],
  attendance: [{ service_id: 's1', person_id: 'p2' }],
  service_notes: [],
  // 주보에 붙는 파일(0047) — files 표를 업무 첨부와 같이 쓴다. 게스트에는 드라이브가 없어
  // 행만 남고 바이트는 메모리에 있다(services/worship.js의 guestBytes).
  // **f1에는 일부러 kind가 없다** — 0054 이전에 심긴 행(옛 주보·게스트 시드)이 그 모양이고,
  // 화면이 그것을 송폼으로 읽어야 한다. f2는 큐시트 갈래라 말씀 탭에만 선다.
  files: [
    { id: 'f1', service_id: 's1', name: '2026-09-06 송폼.pdf', size_bytes: 1048576, mime_type: 'application/pdf', source: 'local' },
    { id: 'f2', service_id: 's1', kind: 'cuesheet', name: '9월 6일 큐시트.pdf', size_bytes: 524288, mime_type: 'application/pdf', source: 'local' },
  ],
};

const plant = (me) => `(() => {
  const s = ${JSON.stringify(JSON.stringify(seed))};
  const g = JSON.parse(s);
  ${me ? `g.me = ${JSON.stringify(me)};` : ''}
  localStorage.setItem('church_worship_v1', JSON.stringify(g));
  localStorage.setItem('theme', 'light');
})()`;

// 데스크톱 상단 '예배'로 들어간다(회차 3 IA 재편 전의 임시 진입로 — docs/V2.md §3)
const GO = `(() => {
  const b = [...document.querySelectorAll('button')].filter(x => x.textContent.trim() === '예배')[0];
  if (!b) return false; b.click(); return true;
})()`;
// React가 듣는 것은 네이티브 setter가 아니라 input 이벤트다 — 값과 이벤트를 같이 준다
const typeIn = (sel, v, tag = 'HTMLInputElement') => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  Object.getOwnPropertyDescriptor(${tag}.prototype, 'value').set.call(el, ${JSON.stringify(v)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
})()`;
// 본문 선택 — 책은 자동완성 입력칸, 장·절은 숫자 그리드 팝오버(둘 다 우리 부품이다)
const typeBook = (v) => typeIn('.worship-book input', v);
const firstBook = `document.querySelector('.worship-book-list button')`;
const openNum = (label) => `document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`;
const pickNum = (n) => `[...document.querySelectorAll('.worship-num-pop button')]
  .find(b => b.textContent.trim() === ${JSON.stringify(String(n))}).click()`;
// 팝오버 바깥을 눌러서 닫는다(바깥 판정에 body 포털로 나간 팝오버 자신도 들어 있다)
const clickAway = `document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`;
// 토큰 색을 실제로 그려 보고 견준다 — 테마가 바뀌어도 이 비교는 그대로 선다
const tokenColor = (name) => `(() => {
  const el = document.createElement('span');
  el.style.background = 'var(${name})';
  document.body.appendChild(el);
  const c = getComputedStyle(el).backgroundColor;
  el.remove();
  return c;
})()`;

// 빈 상태 — 마크(SVG 선 그리기)와 함께 남는 공간의 세로·가로 가운데인지 잰다.
// 내용(마크 + 글자)을 감싼 상자의 가운데와 빈 상태 칸의 가운데가 같아야 한다.
// 캐릭터 컷을 잠깐 얹었다가 걷어냈다(사용자 결정 2026-09-03 — 홈 말고는 캐릭터 없음).
//
// 그리고 **그 칸이 남는 공간을 실제로 차지하는지**도 같이 잰다(fill = 화면 감싸개의
// 끝과 스크롤 박스 바닥 사이). 46vh 고정값이던 때는 칸 안에서는 가운데였지만 칸이
// 화면보다 작아서 **아래로 250~270px이 통째로 비었다**(사용자 지적 2026-09-02).
// 칸 자신의 아래를 재면 안 된다 — 상세 화면은 그 아래에 노트가 오므로 늘 0이 나온다.
const EMPTY = `(() => {
  const box = document.querySelector('.worship-empty');
  if (!box) return null;
  const b = box.getBoundingClientRect();
  const main = document.querySelector('main');
  const kids = [...box.children].map(k => k.getBoundingClientRect());
  const top = Math.min(...kids.map(k => k.top)), bottom = Math.max(...kids.map(k => k.bottom));
  const left = Math.min(...kids.map(k => k.left)), right = Math.max(...kids.map(k => k.right));
  return {
    mark: !!box.querySelector('svg'),
    marks: box.querySelectorAll('svg').length,
    chars: box.querySelectorAll('img[src*="/chars/"]').length,
    h: Math.round(b.height), vh: innerHeight,
    dy: Math.round((top + bottom) / 2 - (b.top + b.bottom) / 2),
    dx: Math.round((left + right) / 2 - (b.left + b.right) / 2),
    fill: Math.round(main.getBoundingClientRect().bottom - parseFloat(getComputedStyle(main).paddingBottom)
      - box.closest('.worship-list, .worship-detail').getBoundingClientRect().bottom),
    scroll: main.scrollHeight - main.clientHeight,
    // 문구 한 줄 — 편집할 수 있는 사람에게는 그 아래 '수정'이 붙는다(시안 E9 · edit)
    text: (box.querySelector('p') || box).innerText.trim(),
    edit: box.querySelector('.worship-empty-edit')?.textContent.trim() || '',
  };
})()`;
// 상세 화면의 빈 탭은 아래에 '내 예배 노트'(서식 바 + 편집기)가 실제로 자리를 차지한다.
// **문턱을 0.35에서 0.2로 낮췄다**(2026-09-08) — 노트가 빈 칸이 아니라 템플릿(도막
// 셋 · services/noteTemplate.js)으로 시작하면서 그 칸이 길어졌고,
// 1440x900에서 갓 만든 주보는 둘이 함께 이상적인 높이를 가질 수 없다. 빈 자리는
// 여전히 마크와 함께 상자 한가운데에 서고 바닥값(FILL_MIN 200px)은 지킨다.
const centered = (e) => !!e && e.mark === true && e.h >= e.vh * 0.2 && Math.abs(e.dy) <= 2 && Math.abs(e.dx) <= 2;
// 남는 공간을 차지했나 — 화면이 스크롤 박스 바닥까지 닿고(빈 자리가 아래에 남지 않고),
// 그렇다고 넘쳐서 스크롤이 생기지도 않아야 한다(감싸개의 pb까지 세야 딱 맞는다).
// **바닥값에 닿았을 때는 예외다**(2026-09-08) — 남는 자리가 FILL_MIN(200px)보다 작으면
// 빈 상태를 더 찌그러뜨리지 않고 그만큼 스크롤이 생기는 것이 설계다(worshipDetail의
// FILL_MIN 주석). 그때도 **아래로 빈 자리가 남는 것**은 여전히 실패다.
const fills = (e) => {
  if (!e) return false;
  if (e.h <= 201) return e.fill <= 0;
  return e.fill >= 0 && e.fill <= 4 && e.scroll <= 0;
};

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_BASE });
await wait('Page.loadEventFired');
await ev(plant(null));
await send('Page.navigate', { url: URL_BASE });
await wait('Page.loadEventFired');
await sleep(1500);

// ── 0) 순수 로직 — 화면 없이도 맞아야 하는 것들 ─────────────────────────────
const pure = await ev(`(async () => {
  const m = await import('/src/services/worship.js');
  const perms = (o) => { const p = m.worshipPerms(o); return [p.canEdit, p.canCheckAll, p.canCheck]; };
  // 큐시트 사본을 고칠 수 있는 사람 — 주보를 쓰는 자격보다 좁다(교역자·마스터만)
  const cue = (o) => m.worshipPerms(o).canEditCue;
  // 출석은 이제 **날짜가 아니라 시각**으로 열린다(그날 13:30 KST · ATTEND_OPEN_HM)
  const att = (status, date, now = '2026-09-01 14:00:00') => m.attendanceOpen({ status, service_date: date }, now);
  return {
    sunOnSat: m.nextSundayDate(new Date(2026, 8, 5)),     // 토 → 다음날
    sunOnSun: m.nextSundayDate(new Date(2026, 8, 6)),     // 주일 당일은 그날
    date: m.formatServiceDate('2026-09-06'),
    dateOtherYear: m.formatServiceDate('2025-12-25'),
    label: [m.kindLabel('sunday'), m.kindLabel('금요 열정 예배')],
    // 주보 PDF 파일 이름(사용자 결정 2026-09-11) — 카카오톡 목록에서 이름만 보고
    // 어느 예배의 주보인지 알아야 한다
    pdfName: m.servicePaperName({ service_date: '2026-09-06', kind: 'sunday' }),
    pdfNameOther: m.servicePaperName({ service_date: '2026-09-04', kind: '금요 열정 예배' }),
    // 종류 이름은 만든 사람이 적은 글이라 파일 이름에 못 쓰는 글자가 섞일 수 있다
    pdfNameDirty: m.servicePaperName({ service_date: '2026-09-06', kind: '주일/4부: "젊은이"' }),
    pdfNameNoDate: m.servicePaperName({ kind: 'sunday' }),
    plain: perms({}),
    cueMaster: cue({ isMaster: true }),
    cuePastor: cue({ myPerson: { is_pastor: true } }),
    cueAdmin: cue({ isAdmin: true }),
    cuePresident: cue({ myRoles: ['president'] }),
    cueMedia: cue({ myPerson: { teams: ['미디어팀'] } }),
    cuePlain: cue({}),
    president: perms({ myRoles: ['president'] }),
    // 조준환 한 사람(0083 · 사용자 결정 2026-09-27) — 찬양팀·팀장이라는 규칙이 아니다
    junhwan: perms({ myPerson: { id: 'd2a6ea3d-aa9a-41ce-a6e8-7c43728402b0', teams: ['찬양팀', '순원'] }, myRoles: ['lead_team'] }),
    praiseLead: perms({ myPerson: { id: 'x', teams: ['찬양팀'] }, myRoles: ['lead_team'] }),
    pastor: perms({ myPerson: { is_pastor: true } }),
    treasurer: perms({ myRoles: ['treasurer'] }),
    master: perms({ isMaster: true }),
    admin: perms({ isAdmin: true }),
    media: perms({ myPerson: { teams: ['미디어팀'] } }),
    otherTeam: perms({ myPerson: { teams: ['찬양팀'] } }),
    sunjang: perms({ ledGroupIds: ['g1'] }),
    leadSunjang: perms({ myRoles: ['lead_sunjang'] }),
    attPast: att('published', '2026-08-30'),
    attToday: att('published', '2026-09-01'),
    attBefore: att('published', '2026-09-01', '2026-09-01 09:00:00'),   // 예배 전(13:30 전)
    attSharp: att('published', '2026-09-01', '2026-09-01 13:30:00'),    // 정각이면 열린다
    attFuture: att('published', '2026-09-06'),
    attDraft: att('draft', '2026-08-30'),
    openHm: m.ATTEND_OPEN_HM,
    // 화면 진입은 '발행되었는가'까지만 본다 — 예배 전에도 명단을 미리 훑는다
    visPub: m.attendanceVisible({ status: 'published', service_date: '2026-09-06' }),
    visDraft: m.attendanceVisible({ status: 'draft', service_date: '2026-08-30' }),
    playlistUrl: m.youtubePlaylistUrl('PLl2Yb-KJTF0Zq'),
    kstShape: /^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(m.kstNow()),
    toggleMine: m.canToggleGroup({ canCheckAll: false, ledGroupIds: ['g1'] }, 'g1'),
    toggleOther: m.canToggleGroup({ canCheckAll: false, ledGroupIds: ['g1'] }, 'g2'),
    toggleUnassigned: m.canToggleGroup({ canCheckAll: false, ledGroupIds: ['g1'] }, null),
    // 순장(한결)은 가나다순으로는 맨 뒤인데도 맨 앞이어야 하고, 나머지는 준 순서가
    // 아니라 가나다순이어야 한다. '순 미지정'도 같다.
    // 유튜브 주소에서 재생목록·영상 id 뽑기. **호스트가 유튜브가 아니면 null**이라야
    // 한다 — 이 값이 그대로 서버 함수로 가기 때문에 여기가 열린 프록시를 막는 문이다.
    listWatch: m.youtubeListId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLl2Yb-KJTF0ZqPJnQ8bT9'),
    listPlain: m.youtubeListId('https://www.youtube.com/playlist?list=PLl2Yb-KJTF0ZqPJnQ8bT9'),
    listShort: m.youtubeListId('https://youtu.be/dQw4w9WgXcQ?list=PLl2Yb-KJTF0ZqPJnQ8bT9'),
    listNoScheme: m.youtubeListId('www.youtube.com/playlist?list=PLl2Yb-KJTF0ZqPJnQ8bT9'),
    listBadHost: m.youtubeListId('https://evil.example.com/playlist?list=PLl2Yb-KJTF0ZqPJnQ8bT9'),
    listNone: m.youtubeListId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    listJunk: [m.youtubeListId(''), m.youtubeListId('그냥 글자'), m.youtubeListId('https://www.youtube.com/playlist?list=short')],
    vidWatch: m.youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij'),
    vidShort: m.youtubeVideoId('https://youtu.be/dQw4w9WgXcQ'),
    vidShorts: m.youtubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    vidBadHost: m.youtubeVideoId('https://vimeo.com/watch?v=dQw4w9WgXcQ'),
    vidBadId: m.youtubeVideoId('https://www.youtube.com/watch?v=short'),
    watchUrl: m.youtubeWatchUrl('dQw4w9WgXcQ'),
    // 찬양팀 이름은 고정값이라 DB가 아니라 코드 상수다(0044 · 사용자 결정 2026-09-05)
    praiseTeam: m.PRAISE_TEAM,
    // 가져온 곡 붙이기 — 같은 영상은 한 번만(두 번 가져와도 겹치지 않아야 한다)
    merged: m.mergeSongs(
      [{ title: '주 은혜임을', link: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' }, { title: '손으로 적은 곡' }],
      [{ title: '이미 있는 곡', link: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
        { title: '새 곡', link: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' },
        { title: '같은 새 곡', link: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' }],
    ).map(s => s.title),
    buckets: m.groupRoster({
      people: [{ id: 'a', name: '한결' }, { id: 'b', name: '나리' }, { id: 'c', name: '가온' },
        { id: 'd', name: '정후' }, { id: 'e', name: '다솔' }],
      groups: [{ id: 'g1', name: '꼬순', leader_person_id: 'a' }],
      members: [{ group_id: 'g1', person_id: 'b' }, { group_id: 'g1', person_id: 'c' }],
    }).map(g => [g.name, g.people.map(p => p.name).join(',')]),
    // 교역자·부장 묶음(2026-09-07). 부장은 **그 해 직분 줄**이고 교역자는 명단 속성이다.
    // 순에 편성된 부장(다솔)은 순에도 그대로 서고, 어느 순에도 없는 두 사람은
    // '순 미지정'이 아니라 자기 묶음에 선다.
    headed: m.groupRoster({
      people: [{ id: 'a', name: '한결' }, { id: 'b', name: '나리' },
        { id: 'p', name: '임성빈', is_pastor: true },
        { id: 'd', name: '신효진' }, { id: 'e', name: '다솔' }, { id: 'f', name: '정후' }, { id: 'h', name: '하람' }],
      groups: [{ id: 'g1', name: '꼬순', leader_person_id: 'a' }],
      members: [{ group_id: 'g1', person_id: 'b' }, { group_id: 'g1', person_id: 'e' }],
      roles: [{ person_id: 'd', role: 'director' }, { person_id: 'e', role: 'director' }, { person_id: 'f', role: 'vision_maker' }],
    }).map(g => [g.id === null ? 'null' : g.id, g.name, g.people.map(p => p.name).join(',')]),
    // 그 묶음들은 **전체 자격자만** 만진다 — 순장에게는 자기 순뿐이다
    toggleHead: [m.canToggleGroup({ canCheckAll: false, ledGroupIds: ['pastor', 'director'] }, 'pastor'),
      m.canToggleGroup({ canCheckAll: false, ledGroupIds: ['pastor'] }, 'director'),
      m.canToggleGroup({ canCheckAll: true }, 'pastor')],
  };
})()`, true);
check('다가오는 주일 — 토요일이면 다음 날', pure.sunOnSat === '2026-09-06', pure.sunOnSat);
check('다가오는 주일 — 주일 당일은 그날', pure.sunOnSun === '2026-09-06', pure.sunOnSun);
// 연도는 **늘 두 자리로** 붙는다(사용자 결정 2026-09-03 — 지난 예배를 훑을 때 어느
// 해인지가 카드마다 달라 헷갈렸다)
check('날짜 표기 — 두 자리 연도 + 요일', pure.date === '26년 9월 6일 (일)', pure.date);
check('지난 해 예배도 같은 모양', pure.dateOtherYear === '25년 12월 25일 (목)', pure.dateOtherYear);
check('종류 이름 — sunday는 주일 4부 젊은이 예배, 나머지는 적은 그대로',
  pure.label[0] === '주일 4부 젊은이 예배' && pure.label[1] === '금요 열정 예배', JSON.stringify(pure.label));
// 주보 PDF 파일 이름(사용자 결정 2026-09-11 — 예전에는 `주보 2026. 09. 06`이라 카카오톡
// 목록에서 **어느 예배의 주보인지** 알 수 없었다). 날짜가 앞이라 이름만으로 차례가 서고,
// 점 사이에 공백이 없다. 노트·가이드 파일 이름은 그대로다.
// **되돌리기**: worshipDetail의 fileName을 `주보 ${date}`로 되돌리면 아래 마지막 줄이 깨진다.
check('주보 PDF 이름 — 날짜 + 예배 종류 + _주보',
  pure.pdfName === '2026.09.06 주일 4부 젊은이 예배_주보'
  && pure.pdfNameOther === '2026.09.04 금요 열정 예배_주보',
  JSON.stringify([pure.pdfName, pure.pdfNameOther]));
check('파일 이름에 못 쓰는 글자는 걷는다',
  pure.pdfNameDirty === '2026.09.06 주일4부 젊은이_주보'
  && pure.pdfNameNoDate === '주일 4부 젊은이 예배_주보',
  JSON.stringify([pure.pdfNameDirty, pure.pdfNameNoDate]));
// 화면이 실제로 그 이름을 쓰는지(순수 함수만 맞아도 배선이 빠지면 옛 이름 그대로다).
// 노트 이름은 **그대로 둔다** — 거기에는 예배 종류가 붙을 자리가 아니다.
{
  // 주보 종이는 worshipDetail, 노트는 worshipNote(19차에 갈랐다) — 두 파일을 같이 본다
  const wdSrc = ['worshipDetail.jsx', 'worshipNote.jsx']
    .map(f => readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8')).join('\n');
  check('주보 PDF가 그 이름을 쓴다(노트 이름은 그대로)',
    wdSrc.includes('fileName: servicePaperName(service),')
    && wdSrc.includes('fileName: `예배 노트 ${paperDate(serviceDate)}`.trim(),')
    && !wdSrc.includes('fileName: `주보 '),
    wdSrc.split('\n').filter(l => l.includes('fileName:')).join(' / '));
}
check('일반 멤버는 작성도 출석도 못 한다', JSON.stringify(pure.plain) === '[false,false,false]', JSON.stringify(pure.plain));
// **큐시트 사본은 교역자·마스터만 고친다**(사용자 결정 2026-09-09 — "큐시트는 교역자와
// 마스터만 수정 가능하게"). 주보를 쓰는 자격(canEdit)보다 좁다: 관리자·회장·미디어팀은
// 주보를 쓰지만 큐시트 원고를 고치지는 않는다. 실제 경계는 드라이브의 편집자 둘이다
// (Apps Script v10 CUE_EDITORS) — 이 깃발은 헛걸음을 줄이는 자리다.
check('큐시트 편집은 교역자·마스터만(관리자·회장·미디어팀도 아니다)',
  pure.cueMaster === true && pure.cuePastor === true
  && pure.cueAdmin === false && pure.cuePresident === false
  && pure.cueMedia === false && pure.cuePlain === false,
  JSON.stringify([pure.cueMaster, pure.cuePastor, pure.cueAdmin, pure.cuePresident, pure.cueMedia, pure.cuePlain]));
// **2026-09-05 규칙**: 주보 = 관리자·교역자·회장·미디어팀 / 전체 출석 = 관리자·교역자·리더순장.
// 회장은 주보를 쓰지만 남의 순 출석까지 만지지는 않는다(자기 순 순장이면 그 순만).
check('조준환은 주보 작성 · 같은 찬양팀장이라도 다른 사람은 아니다',
  JSON.stringify(pure.junhwan) === '[true,false,false]' && JSON.stringify(pure.praiseLead) === '[false,false,false]', JSON.stringify([pure.junhwan, pure.praiseLead]));
check('회장은 주보 작성 · 전체 출석은 아니다', JSON.stringify(pure.president) === '[true,false,false]', JSON.stringify(pure.president));
// 0042에서 빠졌던 교역자가 **주보로 돌아왔다**(사용자 결정 2026-09-05)
check('교역자는 주보도 쓰고 전체 출석도 한다',
  JSON.stringify(pure.pastor) === '[true,true,true]', JSON.stringify(pure.pastor));
check('미디어팀은 주보를 쓴다(명단 teams 갈래)',
  pure.media[0] === true && pure.otherTeam[0] === false,
  JSON.stringify([pure.media, pure.otherTeam]));
check('관리자는 주보 작성 + 전체 출석', JSON.stringify(pure.admin) === '[true,true,true]', JSON.stringify(pure.admin));
// 0043이 임원을 다섯으로 갈랐고, 2026-09-05에 **전체 출석이 리더순장 하나로 좁혀졌다**
// (예전에는 '그 해 직분 줄이 있으면 누구나'라 총무·부장·리더팀장까지 전원을 만졌다).
check('총무 같은 다른 직분은 주보도 전체 출석도 아니다', JSON.stringify(pure.treasurer) === '[false,false,false]', JSON.stringify(pure.treasurer));
check('리더순장만 전체 출석(주보 작성은 아니다)', JSON.stringify(pure.leadSunjang) === '[false,true,true]', JSON.stringify(pure.leadSunjang));
check('마스터는 주보 작성 + 전체 출석', JSON.stringify(pure.master) === '[true,true,true]', JSON.stringify(pure.master));
check('순장은 출석만, 그것도 전체는 아니다', JSON.stringify(pure.sunjang) === '[false,false,true]', JSON.stringify(pure.sunjang));
check('순장은 자기 순만 만진다', pure.toggleMine === true && pure.toggleOther === false, `${pure.toggleMine}/${pure.toggleOther}`);
check("'순 미지정'은 전체 자격자만 만진다", pure.toggleUnassigned === false);
check('순장은 편성 명단에 없어도 자기 순에 선다', pure.buckets[0][1].startsWith('한결'), JSON.stringify(pure.buckets));
check('순 안 순서는 순장 먼저, 나머지는 가나다순', pure.buckets[0][1] === '한결,가온,나리', JSON.stringify(pure.buckets));
check("어느 순에도 없는 사람은 '순 미지정'으로, 거기도 가나다순",
  JSON.stringify(pure.buckets[1]) === '["나무 미지정","다솔,정후"]', JSON.stringify(pure.buckets));
// 신효진 부장·임성빈 교역자가 '순 미지정'에 들어가 있던 자리다(사용자 지적 2026-09-07).
// **되돌리기**: groupRoster에서 heads를 앞에 붙이지 않거나 headed를 빼면 이 셋이 깨진다.
// 비전 메이커는 부장님 묶음에 부장 다음으로(사용자 결정 2026-10-19) — 되돌리기: vmIds 갈래를 지우면 정후가 '순 미지정'으로 간다.
check('전도사님 · 부장님·비전 메이커 묶음이 순 묶음 위에 선다',
  JSON.stringify(pure.headed.slice(0, 2)) === '[["pastor","전도사님","임성빈"],["director","부장님 · 비전 메이커","다솔,신효진,정후"]]',
  JSON.stringify(pure.headed));
check('순에 편성된 부장은 그 순에도 그대로 선다',
  JSON.stringify(pure.headed[2]) === '["g1","꼬순","한결,나리,다솔"]', JSON.stringify(pure.headed));
check("교역자·부장·비전 메이커는 '순 미지정'에서 빠진다(거기 남는 것은 하람뿐)",
  JSON.stringify(pure.headed[3]) === '["null","나무 미지정","하람"]' && pure.headed.length === 4,
  JSON.stringify(pure.headed));
check('전도사님·부장님 묶음은 전체 자격자만 만진다',
  JSON.stringify(pure.toggleHead) === '[false,false,true]', JSON.stringify(pure.toggleHead));
check('출석은 발행된 뒤 · 예배가 시작한(그날 13:30 KST) 뒤에만 연다',
  pure.attPast === true && pure.attToday === true && pure.attFuture === false && pure.attDraft === false,
  `과거${pure.attPast}/오늘${pure.attToday}/미래${pure.attFuture}/작성중${pure.attDraft}`);
check('같은 날이라도 13:30 전에는 안 열리고, 정각이면 열린다',
  pure.attBefore === false && pure.attSharp === true && pure.openHm === '13:30',
  `${pure.attBefore}/${pure.attSharp}/${pure.openHm}`);
// 진입과 체크는 다른 문이다 — 예배 전에도 화면은 들어가서 명단을 미리 본다
check('출석 화면 진입은 발행 여부만 본다(예배 전이어도 들어간다)',
  pure.visPub === true && pure.visDraft === false, `${pure.visPub}/${pure.visDraft}`);
check('재생목록 주소는 playlist?list= 한 모양으로 저장된다',
  pure.playlistUrl === 'https://www.youtube.com/playlist?list=PLl2Yb-KJTF0Zq', pure.playlistUrl);
check('지금 시각은 한국 시간으로 잰다(날짜+시각 한 글자열)', pure.kstShape === true);
// 찬양팀은 하나뿐이라 주보마다 적을 값이 아니다 — 바뀌는 것은 인도자뿐이다
check("찬양팀 이름은 서비스 계층의 고정 상수 'Re:born 워십'", pure.praiseTeam === 'Re:born 워십', String(pure.praiseTeam));
check('유튜브 재생목록 id — watch·playlist·youtu.be·스킴 없는 주소에서 다 뽑는다',
  pure.listWatch === 'PLl2Yb-KJTF0ZqPJnQ8bT9' && pure.listPlain === 'PLl2Yb-KJTF0ZqPJnQ8bT9'
  && pure.listShort === 'PLl2Yb-KJTF0ZqPJnQ8bT9' && pure.listNoScheme === 'PLl2Yb-KJTF0ZqPJnQ8bT9',
  JSON.stringify([pure.listWatch, pure.listPlain, pure.listShort, pure.listNoScheme]));
check('유튜브가 아닌 주소·재생목록 없는 주소·엉뚱한 글자는 null',
  pure.listBadHost === null && pure.listNone === null && pure.listJunk.every(v => v === null),
  JSON.stringify([pure.listBadHost, pure.listNone, pure.listJunk]));
check('유튜브 영상 id — watch·youtu.be·shorts에서 뽑고 남의 호스트·엉뚱한 id는 null',
  pure.vidWatch === 'dQw4w9WgXcQ' && pure.vidShort === 'dQw4w9WgXcQ' && pure.vidShorts === 'dQw4w9WgXcQ'
  && pure.vidBadHost === null && pure.vidBadId === null,
  JSON.stringify([pure.vidWatch, pure.vidShort, pure.vidShorts, pure.vidBadHost, pure.vidBadId]));
check('영상 주소는 watch?v= 모양으로 저장된다', pure.watchUrl === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', pure.watchUrl);
check('가져온 곡은 뒤에 붙고 같은 영상은 한 번만 들어간다',
  JSON.stringify(pure.merged) === '["주 은혜임을","손으로 적은 곡","새 곡"]', JSON.stringify(pure.merged));

// ── 0-b) 유튜브 제목 다듬기 (2026-09-08) ────────────────────────────────────
// "유튜브 링크로 가져오면 제목 부분이 가끔 볼드 처리되는 경우가 있다"(사용자 보고).
// 우리 화면은 제목을 <input>과 평범한 <span>에만 넣으므로 마크다운 굵게가 될 길이 없다 —
// **글자 자체가 다른 글자**다(유니코드 수학 알파벳 · 전각). CSS로는 못 되돌리고, 받는
// 자리에서 NFKC로 접는 수밖에 없다(services/titleText.js).
// **되돌리기**: titleText.js에서 `.normalize('NFKC')`를 빼면 아래 두 줄이 바로 깨진다.
const titles = await ev(`(async () => {
  const m = await import('/src/services/titleText.js');
  const bold = '\\u{1D5EA}\\u{1D5FC}\\u{1D5FF}\\u{1D600}\\u{1D5F5}\\u{1D5F6}\\u{1D5FD} \\u{1D7ED}';  // 수학 볼드 Worship 1
  const wide = '\\uFF37\\uFF4F\\uFF52\\uFF53\\uFF48\\uFF49\\uFF50';                                   // 전각 Worship
  return {
    boldRaw: bold, bold: m.cleanTitle(bold),
    wide: m.cleanTitle(wide),
    korean: m.cleanTitle('주 은혜임을'),
    zero: m.cleanTitle('주\\u200B은혜\\uFEFF임을\\uFE0F'),
    spaces: m.cleanTitle('  주  은혜임을\\n(Live) '),
    junk: [m.cleanTitle(null), m.cleanTitle(undefined), m.cleanTitle('')],
  };
})()`, true);
check('굵어 보이는 수학 알파벳 제목이 평범한 글자로 내려온다',
  titles.bold === 'Worship 1' && titles.boldRaw !== 'Worship 1', `${titles.boldRaw} → ${titles.bold}`);
check('전각 글자도 같이 접힌다', titles.wide === 'Worship', titles.wide);
check('한글 제목은 그대로 둔다', titles.korean === '주 은혜임을', titles.korean);
check('눈에 안 보이는 글자(폭 없는 공백·변이 선택자)는 턴다', titles.zero === '주은혜임을', titles.zero);
check('줄바꿈·연달은 공백은 한 칸으로 접고 앞뒤를 턴다', titles.spaces === '주 은혜임을 (Live)', JSON.stringify(titles.spaces));
check('빈 값도 빈 글자다(undefined가 글자로 새지 않는다)',
  JSON.stringify(titles.junk) === '["","",""]', JSON.stringify(titles.junk));

// 함수가 맞아도 부르지 않으면 그대로다 — 두 자리 모두 소스로 못 박는다.
// **앱에서도 한 번 더 접는 이유**: 배포된 서버가 앱보다 낡을 수 있어서, 정규화가 서버에만
// 있으면 옛 서버가 도는 동안 굵은 제목이 그대로 들어온다.
const ytSrc = readFileSync(new URL('../api/yt.js', import.meta.url), 'utf8');
check("서버(api/yt.js)가 titleText의 cleanTitle을 들여다 쓴다",
  /import \{ cleanTitle \} from '\.\.\/src\/services\/titleText\.js';/.test(ytSrc),
  ytSrc.split('\n').find(l => l.includes('titleText')) || 'import 없음');
check('서버는 RSS 길과 Data API 길 둘 다에서 제목을 다듬는다',
  /cleanTitle\(decode\(title\)\)/.test(ytSrc) && /const title = cleanTitle\(sn\.title\)/.test(ytSrc)
  && /cleanTitle\(JSON\.parse\(text\)\.title\)/.test(ytSrc),
  JSON.stringify([/cleanTitle\(decode\(title\)\)/.test(ytSrc), /const title = cleanTitle\(sn\.title\)/.test(ytSrc),
    /cleanTitle\(JSON\.parse\(text\)\.title\)/.test(ytSrc)]));
const wSrc = readSplit('src/services/worship.js');
check('앱도 받은 제목을 다시 다듬는다(옛 서버가 도는 동안의 안전망)',
  /cleanTitle\(v\.title\)/.test(wSrc) && /return cleanTitle\(title\);/.test(wSrc),
  JSON.stringify([/cleanTitle\(v\.title\)/.test(wSrc), /return cleanTitle\(title\);/.test(wSrc)]));

// 화면에 뜰 날짜 글자는 서비스가 만든 것과 견준다(시드가 상대 날짜라서)
const DL = await ev(`(async () => {
  const m = await import('/src/services/worship.js');
  return { p1: m.formatServiceDate(${JSON.stringify(PAST1)}), p2: m.formatServiceDate(${JSON.stringify(PAST2)}) };
})()`, true);

// ── 1) 목록 ─────────────────────────────────────────────────────────────────
check('데스크톱 상단에 예배 진입로가 있다', (await ev(GO)) === true);
await waitFor(HAS_CARD); await sleep(400);
const list = await ev(`(() => {
  const root = document.querySelector('.worship-list');
  return {
    open: !!root,
    width: root ? Math.round(root.getBoundingClientRect().width) : 0,
    parent: root ? Math.round(root.parentElement.getBoundingClientRect().width) : 0,
    chips: [...document.querySelectorAll('.worship-kind-chip')].map(c => c.textContent.trim()),
    cards: [...document.querySelectorAll('.worship-card')].map(c => c.innerText.replace(/\\n+/g, ' | ')),
    drafts: document.querySelector('.worship-drafts-open')?.textContent.trim() || null,
    newBtn: !!document.querySelector('.worship-new-open'),
    draftBadges: document.querySelectorAll('.worship-card .worship-draft-badge').length,
  };
})()`);
check('예배 화면이 열린다', list.open === true);
check('레이아웃은 대시보드와 같은 폭을 쓴다(가운데 좁은 기둥이 아니다)',
  list.width >= list.parent - 1 && list.width > 900, `${list.width}px / 부모 ${list.parent}px`);
check('종류 칩 세 개', JSON.stringify(list.chips) === '["전체","주일예배","그 밖의 예배"]', JSON.stringify(list.chips));
check('목록은 발행본만, 최신순', list.cards.length === 2 && (list.cards[0] || '').includes(DL.p1), JSON.stringify(list.cards));
const card0 = list.cards[0] || '';
check('카드에 종류·날짜·설교 제목·본문·설교자',
  card0.includes('주일 4부 젊은이 예배') && card0.includes('흔들리지 않는 기쁨')
  && card0.includes('이사야 32:9-20') && card0.includes('임성빈 전도사님'), card0);
check('발행본에는 작성 중 배지가 없다', list.draftBadges === 0, String(list.draftBadges));

// 카드는 **두 줄**이다(사용자 지적 2026-09-03 — 줄바꿈이 많아 무엇을 봐야 할지 모른다).
// 첫 줄은 설교 제목, 둘째 줄은 날짜·종류·본문·설교자를 가운뎃점으로 이은 한 줄이다.
const shape = await ev(`(() => {
  const cards = [...document.querySelectorAll('.worship-card')];
  const c = cards[0];
  const title = c.querySelector('.worship-card-title');
  const meta = c.querySelector('.worship-card-meta');
  const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
  return {
    blocks: c.children.length,
    title: title.textContent.trim(),
    meta: meta.textContent.trim(),
    titleLines: lines(title), metaLines: lines(meta),
    sameRow: Math.abs(title.getBoundingClientRect().top - meta.getBoundingClientRect().top) > 4,
    heights: cards.map(x => Math.round(x.getBoundingClientRect().height)),
    fontSize: parseFloat(getComputedStyle(title).fontSize),
  };
})()`);
check('카드는 제목 한 줄 + 메타 한 줄이다',
  shape.blocks === 2 && shape.titleLines === 1 && shape.metaLines === 1 && shape.sameRow === true,
  JSON.stringify(shape));
check('메타 한 줄에 날짜 · 종류 · 본문 · 설교자가 가운뎃점으로 이어진다',
  shape.meta === `${DL.p1} · 주일 4부 젊은이 예배 · 본문 이사야 32:9-20 · 임성빈 전도사님`, shape.meta);
check('제목이 초점이다(15px 이상 · 굵게)', shape.fontSize >= 15, String(shape.fontSize));
check('카드 높이가 줄마다 같다', new Set(shape.heights).size === 1, JSON.stringify(shape.heights));

// 메타는 **어느 폭에서도 한 줄이고 글자가 잘리지 않는다**(사용자 지적 2026-09-05:
// 520px 카드에서 '임성빈 전도사님'만 다음 줄로 내려갔다 · 재강조 "가독성이 중요해서
// 줄바꿈 안 되게끔"). 규칙은 접는 것도 자르는 것도 아니라 **덜 중요한 도막을 빼는
// 것**이다 — 남는 순서는 날짜·본문 > 설교자 > 종류이고, 자리는 카드 폭이 정한다
// (컨테이너 쿼리 · index.css의 .worship-card-meta).
//
// 재는 폭에 1536이 있는 이유: 카드는 1·2·3열로 서고 **열이 늘어나는 자리에서 카드가
// 좁아진다.** 화면 폭만 훑으면 그 구간을 지나친다.
const META_AT = `(() => {
  const cards = [...document.querySelectorAll('.worship-card')];
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    rows: cards.map(c => {
      const m = c.querySelector('.worship-card-meta');
      const cs = getComputedStyle(m);
      return {
        w: Math.round(m.getBoundingClientRect().width),
        lines: Math.round(m.getBoundingClientRect().height / parseFloat(cs.lineHeight)),
        clip: m.scrollWidth - m.clientWidth,
        shown: m.innerText.replace(/\s+/g, ' ').trim(),
      };
    }),
  };
})()`;
const metaAt = {};
for (const w of [375, 768, 1024, 1440, 1536]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
  await sleep(450);
  metaAt[w] = await ev(META_AT);
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(450);
const metaBad = Object.entries(metaAt).filter(([, v]) => !v || !v.rows.length || v.overflow > 0
  || v.rows.some(r => r.lines !== 1 || r.clip > 0));
check('카드 메타는 375~1536 어디서도 한 줄이고 글자가 잘리지 않는다',
  metaBad.length === 0, JSON.stringify(metaBad.length ? metaBad : metaAt));
const metaDates = [DL.p1, DL.p2];
check('어느 폭에서도 날짜와 본문은 남는다',
  Object.values(metaAt).every(v => v.rows.every((r, i) => r.shown.startsWith(metaDates[i]) && r.shown.includes('본문 '))),
  JSON.stringify(Object.entries(metaAt).map(([w, v]) => [w, v.rows.map(r => r.shown)])));
// 규칙(도막 빼기)을 다 걸어도 **남는 도막이 칸보다 긴 값**이 올 수 있다(아주 긴 책
// 이름을 두 군데 적은 구절 같은 것). 그때도 줄은 늘지 않고 말줄임으로 끝난다 —
// 사용자 요구는 "절대 두 줄로 꺾이지 않는 것"이다(2026-09-05). 주보를 하나 더 심으면
// 목록 개수를 세는 다른 검사가 흔들리므로, 그 자리 글자만 잠깐 길게 바꿔 재고 되돌린다.
const longMeta = await ev(`(() => {
  const m = document.querySelector('.worship-card-meta');
  const ref = m.querySelector('.worship-meta-ref');
  if (!ref) return null;
  const keep = ref.textContent;
  ref.textContent = '본문 데살로니가전서 5:12-28 · 데살로니가후서 3:1-18 · 요한계시록 22:1-21 · 사도행전 27:13-44 · 역대하 34:1-33';
  const cs = getComputedStyle(m);
  const r = {
    lines: Math.round(m.getBoundingClientRect().height / parseFloat(cs.lineHeight)),
    clip: m.scrollWidth - m.clientWidth,
  };
  ref.textContent = keep;
  return r;
})()`);
check('규칙을 다 걸어도 남는 긴 값은 말줄임으로 끝난다(두 줄이 되지 않는다)',
  !!longMeta && longMeta.lines === 1 && longMeta.clip > 0, JSON.stringify(longMeta));
check('좁아지면 종류 → 설교자 순으로 빠진다',
  metaAt[375].rows[0].shown === `${DL.p1} · 본문 이사야 32:9-20`
  && metaAt[1024].rows[0].shown === `${DL.p1} · 본문 이사야 32:9-20 · 임성빈 전도사님`
  && metaAt[1440].rows[0].shown === `${DL.p1} · 주일 4부 젊은이 예배 · 본문 이사야 32:9-20 · 임성빈 전도사님`,
  JSON.stringify([metaAt[375].rows[0].shown, metaAt[1024].rows[0].shown, metaAt[1440].rows[0].shown]));
check('편집 자격자에게 새 주보 · 작성 중 줄', list.newBtn === true && list.drafts === '작성 중인 주보 1건', `${list.newBtn}/${list.drafts}`);

await ev(`[...document.querySelectorAll('.worship-kind-chip')].find(c => c.textContent.trim() === '그 밖의 예배').click()`);
await sleep(300);
const other = await ev(`[...document.querySelectorAll('.worship-card')].map(c => [
  c.querySelector('.worship-card-title').textContent.trim(),
  c.querySelector('.worship-card-meta').textContent.trim()])`);
check('종류 칩으로 거른다',
  other.length === 1 && other[0][0] === '깨어 기도하라' && other[0][1].includes('금요 열정 예배'),
  JSON.stringify(other));
await ev(`[...document.querySelectorAll('.worship-kind-chip')].find(c => c.textContent.trim() === '전체').click()`);
await sleep(250);

await ev(`document.querySelector('.worship-drafts-open').click()`);
await sleep(350);
const draftList = await ev(`(() => ({
  cards: [...document.querySelectorAll('.worship-card')].map(c => c.innerText.replace(/\\n+/g, ' | ')),
  badges: document.querySelectorAll('.worship-card .worship-draft-badge').length,
}))()`);
check('작성 중 줄로 임시저장 목록에 들어간다', draftList.cards.length === 1 && draftList.badges === 1, JSON.stringify(draftList));

// 빈 목록 — 작성 중 + '그 밖의 예배'는 한 건도 없다(작성 중인 것은 주일예배뿐)
await ev(`[...document.querySelectorAll('.worship-kind-chip')].find(c => c.textContent.trim() === '그 밖의 예배').click()`);
await sleep(400);
const emptyList = await ev(EMPTY);
check('빈 목록은 마크와 함께 남는 공간의 가운데에 선다', centered(emptyList), JSON.stringify(emptyList));
check('빈 목록 칸이 남는 공간을 그대로 차지한다(아래가 통째로 비지 않는다)',
  fills(emptyList), JSON.stringify(emptyList));
check("빈 목록 문구는 지금 보고 있는 줄을 따른다", emptyList?.text === '작성 중인 주보가 아직 없어요', JSON.stringify(emptyList?.text));
await ev(`[...document.querySelectorAll('.worship-kind-chip')].find(c => c.textContent.trim() === '전체').click()`);
await sleep(300);

// 작성 중인 주보에는 출석 진입이 없다 — 발행 전이기 때문(자격과는 별개)
await ev(`document.querySelector('.worship-card').click()`); await sleep(1000);
const draftDetail = await ev(`(() => ({
  att: !!document.querySelector('.worship-att-open'),
  toolbar: [...document.querySelectorAll('.worship-detail > div:first-child button')].map(b => b.textContent.trim()),
}))()`);
check('작성 중인 주보에는 출석 진입이 없다(발행 전)', draftDetail.att === false, JSON.stringify(draftDetail));
check('상시 도구 줄 — 확정 왼쪽 / 나가기 오른쪽',
  JSON.stringify(draftDetail.toolbar) === '["발행하기","목록으로"]', JSON.stringify(draftDetail.toolbar));
// 수정은 **머리줄 오른쪽의 채운 버튼**이다(사용자 지적 2026-09-03: 눈에 안 띈다)
const editBtn = await ev(`(() => {
  const b = document.querySelector('.worship-edit-open');
  if (!b) return null;
  const head = document.querySelector('.worship-detail header');
  const cs = getComputedStyle(b);
  return {
    inHead: !!head && head.contains(b),
    // 머리줄이 카드가 된 뒤로는 콘텐츠 상자 오른쪽이 기준이다(안쪽 여백만큼 들어와 선다)
    right: Math.round(head.getBoundingClientRect().right - (parseFloat(getComputedStyle(head).paddingRight) || 0) - b.getBoundingClientRect().right),
    text: b.textContent.trim(),
    accent: cs.backgroundColor === ${tokenColor('--app-accent')},
    icon: !!b.querySelector('svg'),
  };
})()`);
check('수정은 머리줄 오른쪽에서 accent 채운 버튼이다',
  !!editBtn && editBtn.inHead === true && editBtn.right <= 1 && editBtn.text === '수정'
  && editBtn.accent === true && editBtn.icon === true, JSON.stringify(editBtn));

// 빈 탭 — 갓 만든 주보는 네 탭이 전부 비어 있다. 전부 같은 빈 상태 한 벌을 쓴다.
const emptyWord = await ev(EMPTY);
check('빈 말씀 탭도 마크와 함께 가운데', centered(emptyWord) && emptyWord.text === '설교 제목과 본문 구절을 아직 적지 않았어요',
  JSON.stringify(emptyWord));
check('마크는 새로 그리지 않고 기존 SVG 선 그리기 한 장이다',
  emptyWord?.marks === 1 && (await ev(`document.querySelectorAll('.worship-empty svg path.dc-draw').length`)) === 3,
  JSON.stringify(emptyWord?.marks));
const emptyTabs = [];
for (const t of ['담당자', '찬양', '광고']) {
  await ev(`[...document.querySelectorAll('.worship-tab')].find(x => x.textContent.trim() === ${JSON.stringify(t)}).click()`);
  await sleep(300);
  emptyTabs.push(await ev(EMPTY));
}
check('담당자·찬양·광고 빈 탭도 같은 자리·같은 마크',
  emptyTabs.every(centered) && emptyTabs.map(e => e.text).join('|') === '담당자를 아직 정하지 않았어요|찬양을 아직 정하지 않았어요|광고를 아직 적지 않았어요',
  JSON.stringify(emptyTabs.map(e => [e && e.text, e && e.dy, e && e.dx])));
check('빈 탭 칸도 탭 줄 아래 남는 공간을 그대로 차지한다',
  emptyTabs.every(fills), JSON.stringify(emptyTabs.map(e => [e && e.fill, e && e.scroll])));
check("편집할 수 있으면 빈 탭 넷 모두 문구 아래 작은 '수정'이 선다(시안 E9)",
  [emptyWord, ...emptyTabs].every(e => e && e.edit === '수정'), JSON.stringify([emptyWord, ...emptyTabs].map(e => e && e.edit)));
// 곡도 인도자도 없으면 팀 줄조차 서지 않는다 — 팀 이름만 남겨 두면 '찬양을 정해 뒀다'로 읽힌다
await ev(`[...document.querySelectorAll('.worship-tab')].find(x => x.textContent.trim() === '찬양').click()`);
await sleep(300);
check('아무것도 정하지 않은 찬양 탭에는 팀 줄이 서지 않는다',
  (await ev(`!document.querySelector('.worship-praise-head')`)) === true);
// 목록으로 돌아오면 목록은 다시 발행본만 보여 준다(ServiceList가 새로 선다)
await ev(`${byText('목록으로')}.click()`); await sleep(700);

// ── 2) 상세 — 발행본은 '주보' 탭(종이)부터, 그 뒤 네 탭 ──────────────────────
await ev(`document.querySelector('.worship-card').click()`);
await sleep(1400);
const tabClick = (n) => ev(`[...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === ${JSON.stringify(n)}).click()`);

// 발행된 주보는 **종이부터** 보인다(사용자 요청 2026-09-09 — "발행이 완료되면 예배
// 페이지에서 보일 때는 주보 템플릿에 맞춰서 깔끔하게"). 종이는 두 쪽이고
// **1쪽 말씀 · 2쪽 찬양·광고**다 — 본문을 전부 적기 때문에 1쪽이 본문 길이만큼
// 길어지는데, 찬양·광고가 2쪽에서 새로 시작하므로 밀리지 않는다.
await sleep(900);   // 본문(개역한글)이 붙기를 기다린다 — PDF 버튼은 그때까지 잠긴다
const paper = await ev(`(() => {
  const one = document.querySelector('.paper-service-1');
  const two = document.querySelector('.paper-service-2');
  const txt = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : '');
  const pdf = document.querySelector('.worship-paper-pdf');
  return {
    one: !!one, two: !!two,
    mast: [...document.querySelectorAll('.paper-service-1 .paper-mast-date, .paper-service-1 .paper-mast-kind')]
      .map(x => x.textContent.trim()),
    verses: document.querySelectorAll('.paper-service-1 .paper-verse').length,
    p1: txt(one), p2: txt(two),
    labels: [...document.querySelectorAll('.paper-service-2 .paper-row-label')].map(x => x.textContent.trim()),
    pdf: !!pdf, pdfOff: pdf ? pdf.disabled : null,
    // 종이에는 캐릭터를 얹지 않는다 — 설교 본문이 실리는 공식 문서다
    cut: document.querySelectorAll('.paper-service .paper-cut').length,
  };
})()`);
check('발행본은 종이 두 쪽으로 열린다(1쪽 말씀 · 2쪽 찬양·광고)',
  paper.one === true && paper.two === true, JSON.stringify({ one: paper.one, two: paper.two }));
check('종이 머리 띠에 날짜와 예배 이름이 선다',
  JSON.stringify(paper.mast) === JSON.stringify([PAST1.replace(/-/g, '. '), '주일 4부 젊은이 예배']),
  JSON.stringify(paper.mast));
// **본문을 전부 적는다**(사용자 결정 2026-09-09 — "모든 본문 말씀이 다 적혀야 하고,
// 말씀 요약은 안 해줘도 돼"). 요약 줄을 붙이면 이 단정이 깨진다.
check('1쪽에 제목·구절·설교자와 본문 전문이 실린다',
  paper.verses === 12 && paper.p1.includes('흔들리지 않는 기쁨')
  && paper.p1.includes('이사야 32:9-20') && paper.p1.includes('임성빈 전도사님'),
  `${paper.verses}절 / ${paper.p1.slice(0, 60)}`);
check('종이에 말씀 요약 줄은 없다', !paper.p1.includes('요약'), paper.p1.slice(0, 120));
// 2쪽 — '예배 인도'가 아니라 **찬양 인도**다(사용자 지적 2026-09-09)
check('2쪽은 찬양 · 섬기는 이들 · 광고 셋이고 찬양 인도로 적는다',
  JSON.stringify(paper.labels) === JSON.stringify(['찬양', '섬기는 이들', '광고'])
  && paper.p2.includes('찬양 인도') && paper.p2.includes('조해리') && paper.p2.includes('주 은혜임을')
  && paper.p2.includes('겨울 수련회'), JSON.stringify({ labels: paper.labels, p2: paper.p2.slice(0, 120) }));
check('주보 종이에는 캐릭터 컷을 얹지 않는다', paper.cut === 0, String(paper.cut));
check('본문이 도착한 뒤에 PDF 버튼이 열린다', paper.pdf === true && paper.pdfOff === false,
  JSON.stringify({ pdf: paper.pdf, off: paper.pdfOff }));

// ── 종이 굽기가 3~5배 빨라진 자리 (2026-09-10 · §6-32-r·32-s) ────────────────
// html2canvas는 굽기 전에 **문서 전체를 iframe에 복제**하고 그 복제본의 모든 요소에서
// 계산된 스타일을 읽는다 — 비용이 DOM 개수라 **배율을 낮춰도 거의 줄지 않았다**.
// 굽는 가지만 남기니 종이 1쪽이 2412ms → 905ms였다(헤드리스 크롬 CPU 4배 스로틀 실측).
// **`document.head`는 남겨야 한다** — 빼면 `<style>`·`<link>`가 사라져 맨 HTML 모양으로
// 구워진다(실제로 겪었다).
// **되돌리기**: `ignoreElements`를 빼면 첫 줄, `document.head.contains(el)`를 빼면 둘째
// 줄, 쪽마다 굽던 옛 길로 되돌리면 셋째 줄이 깨진다.
const siSrc = readFileSync(new URL('../src/services/shareImage.js', import.meta.url), 'utf8');
check('nodeToCanvas가 굽는 가지만 남긴다(ignoreElements — 조상과 자손)',
  siSrc.includes('ignoreElements:') && siSrc.includes('el.contains(node)') && siSrc.includes('node.contains(el)'),
  siSrc.split('\n').find(l => l.includes('ignoreElements')) || 'ignoreElements 없음');
check('그 판정식이 document.head는 남긴다(빼면 스타일이 통째로 사라진다)',
  siSrc.includes('document.head.contains(el)'),
  siSrc.split('\n').find(l => l.includes('pruneTo =')) || 'pruneTo 없음');
check('두 쪽은 공통 조상을 한 번 굽고 잘라 담는다',
  siSrc.includes('function commonAncestor') && siSrc.includes('bakeAndSlice')
  && siSrc.includes('nodeToCanvas(root, null, { pages: nodes.length })')
  && siSrc.includes('drawImage'),
  JSON.stringify([siSrc.includes('function commonAncestor'), siSrc.includes('bakeAndSlice'),
    siSrc.includes('nodeToCanvas(root, null, { pages: nodes.length })')]));

// 누르는 순간 굽기가 진행 중이면 **그 약속을 이어받는다.** 예전에는 `share()`가
// `blobRef`만 보고 비어 있으면 처음부터 다시 구워서 체감이 두 배였다.
// **되돌리기**: share() 안에 `blob = await bake()`를 되살리면 아래 두 줄이 깨진다.
const shSrc = readFileSync(new URL('../src/hooks/useSheetShare.jsx', import.meta.url), 'utf8');
const shareBody = shSrc.slice(shSrc.indexOf('const share = useCallback'), shSrc.indexOf('const close = useCallback'));
// **주석 줄은 걷는다** — 그 안에 "이 자리에 `bake()`를 새로 부르지 마라"가 적혀 있어서
// 걷지 않으면 아래 단정이 자기 경고문에 걸린다(§6-34-e와 같은 함정).
const shareCode = shareBody.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
check('share()가 진행 중인 굽기를 기다린다(다시 굽지 않는다)',
  shareCode.includes('await ensure()'), shareCode.split('\n').find(l => l.includes('ensure(')) || 'ensure 없음');
check('share() 안에는 새로 굽는 줄이 없다',
  !shareCode.includes('bake('), shareCode.split('\n').find(l => l.includes('bake(')) || '없음');
check('구운 Blob은 모듈 레벨에 상한을 두고 남는다(열쇠는 kind·파일이름·key)',
  shSrc.includes('const BAKED = new Map();') && shSrc.includes('BAKED_MAX')
  && shSrc.includes('`${kind}|${fileName}|${key}`'),
  JSON.stringify([shSrc.includes('const BAKED = new Map();'), shSrc.includes('BAKED_MAX'),
    shSrc.includes('`${kind}|${fileName}|${key}`')]));

// 소스 단정만으로는 **잘라 담는 좌표**가 맞는지 알 수 없으니 실제로 굽혀 본다.
// **되돌리기**: `bakeAndSlice`가 빈 배열을 돌려주게 하면 nodesToPdf가 '빈 종이'로 던진다.
const pdfBake = await ev(`(async () => {
  const m = await import('/src/services/shareImage.js');
  const one = document.querySelector('.paper-service-1');
  const two = document.querySelector('.paper-service-2');
  if (!one || !two) return { err: '종이가 없다' };
  try {
    const blob = await m.nodesToPdf([one, two], '#ffffff');
    const raw = await blob.text();
    return { size: blob.size, type: blob.type, head: raw.slice(0, 5),
      pages: (raw.match(/\\/MediaBox/g) || []).length };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`, true);
check('두 쪽을 한 번에 구워 PDF 한 파일이 나온다(%PDF · 쪽 둘)',
  pdfBake.head === '%PDF-' && pdfBake.size > 0 && pdfBake.pages === 2, JSON.stringify(pdfBake));

// ── 구운 종이가 화면과 같은가 (2026-09-11 · §6-32-t) ────────────────────────
// html2canvas는 화면을 베끼지 않고 **다시 그린다** — 문서를 복제해 계산된 스타일을 읽고
// 글자·줄·flex 정렬을 자기 방식으로 다시 계산한다. 그래서 구운 종이가 화면과 달랐다
// (마스트 기준선이 아래로 밀리고 줄 간격이 벌어졌다 — 사용자 신고 "라인 간격이 살짝
// 다르다"). 이제 1차는 `modern-screenshot`(SVG foreignObject — 브라우저가 그 DOM을
// 그대로 그린다)이고 html2canvas는 **빈 그림·예외에서만** 쓰는 대비용 갈래다.
// **되돌리기**: nodeToCanvas의 foreignObject 갈래를 지우면(늘 html2canvas) 소스 단정
// 셋과 아래 '화면과 같다' 검사가 함께 깨진다 — 늘 html2canvas로 떨어뜨려 실제로 재 보니
// 라벨 글자가 화면보다 **12화소**(1080폭 · 6.2 CSS px) 아래에서 시작했다.
{
  const body = siSrc.slice(siSrc.indexOf('async function nodeToCanvas'), siSrc.indexOf('export async function nodeToPng'));
  // 주석 줄은 걷는다 — 그 안에 html2canvas 이야기가 적혀 있어서 순서 단정이 자기
  // 설명문에 걸린다(§6-34-e와 같은 함정).
  const code = body.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  const iMs = code.indexOf('modernScreenshot()');
  const iH2c = code.indexOf('html2canvas()');
  check('nodeToCanvas가 modern-screenshot(foreignObject)으로 먼저 굽는다',
    iMs > 0 && iH2c > iMs && code.includes('backgroundColor: background'),
    JSON.stringify({ ms: iMs, h2c: iH2c }));
  check('빈 그림이거나 예외면 html2canvas 갈래로 떨어진다',
    code.includes('!isBlankCanvas(canvas)') && /\}\s*catch\s*\(e\)/.test(code)
    && code.includes('ignoreElements: pruneTo(node)'),
    JSON.stringify([code.includes('!isBlankCanvas(canvas)'), /\}\s*catch\s*\(e\)/.test(code),
      code.includes('ignoreElements: pruneTo(node)')]));
  const pre = siSrc.slice(siSrc.indexOf('export function preloadExport'), siSrc.indexOf('async function modernScreenshot'));
  check('preloadExport가 modern-screenshot 청크도 미리 받는다(html2canvas보다 먼저)',
    pre.indexOf(`import('modern-screenshot')`) > 0
    && pre.indexOf(`import('html2canvas')`) > pre.indexOf(`import('modern-screenshot')`),
    JSON.stringify({ ms: pre.indexOf(`import('modern-screenshot')`), h2c: pre.indexOf(`import('html2canvas')`) }));
}

// 빈 그림 판정은 순수 함수라 캔버스 둘로 못 박는다 — 바탕만 깐 것은 '빈 것',
// 인디고 띠가 한 줄이라도 있으면 '빈 것이 아님'. 종이에는 언제나 띠나 글자가 있다.
const blankJudge = await ev(`(async () => {
  const m = await import('/src/services/shareImage.js');
  const mk = (fill) => { const c = document.createElement('canvas'); c.width = 200; c.height = 300;
    if (fill) { const x = c.getContext('2d'); x.fillStyle = fill; x.fillRect(0, 0, 200, 300); } return c; };
  const inked = mk('#fffdfc');
  { const x = inked.getContext('2d'); x.fillStyle = '#213183'; x.fillRect(0, 0, 200, 40); }
  return { clear: m.isBlankCanvas(mk(null)), flat: m.isBlankCanvas(mk('#fffdfc')),
    inked: m.isBlankCanvas(inked), zero: m.isBlankCanvas({ width: 0, height: 0 }) };
})()`, true);
check('isBlankCanvas — 투명·한 색은 빈 것, 띠가 있으면 빈 것이 아니다',
  blankJudge.clear === true && blankJudge.flat === true && blankJudge.inked === false
  && blankJudge.zero === true, JSON.stringify(blankJudge));

// 여기가 이 회차의 본 검사다 — **구운 그림을 실제 화면 스크린샷과 견준다.**
// 종이 2쪽의 첫 라벨('찬양') 글자가 시작하는 y(그 라벨의 x 구간에서 위에서부터 처음
// 바탕색이 아닌 행)를 두 그림에서 재서 같은 자리인지 본다.
await ev(`window.__inkY = (canvas, x0, y0, w, h) => {
  const d = canvas.getContext('2d').getImageData(Math.round(x0), Math.round(y0), Math.round(w), Math.round(h)).data;
  const W = Math.round(w);
  for (let y = 0; y < Math.round(h); y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      // 종이 바탕은 #fffdfc, 라벨 글자는 #a39f98 — 어느 채널이든 24 넘게 벌어지면 글자다
      if (Math.abs(d[p] - 255) > 24 || Math.abs(d[p + 1] - 253) > 24 || Math.abs(d[p + 2] - 252) > 24) return y;
    }
  }
  return -1;
}`);
// **종이를 화면 안으로 들여놓고 찍는다.** 앱은 창이 아니라 `main`을 스크롤하므로
// 문서 높이가 곧 화면 높이다 — 종이가 화면 밖에 있으면 `captureScreenshot`의 clip이
// 찍힌 면 밖으로 나가 흰 판이 온다(처음에 그렇게 헛돌았다).
await ev(`document.querySelector('.paper-service-2')?.scrollIntoView({ block: 'center' })`);
await sleep(400);
const geom = await ev(`(() => {
  const node = document.querySelector('.paper-service-2');
  const label = node && node.querySelector('.paper-row-label');
  if (!label) return { err: '라벨이 없다' };
  const nr = node.getBoundingClientRect(), lr = label.getBoundingClientRect();
  return { w: node.offsetWidth, h: node.offsetHeight, text: label.textContent.trim(),
    lx: lr.left - nr.left, ly: lr.top - nr.top, lw: lr.width, lh: lr.height,
    px: nr.left + window.scrollX, py: nr.top + window.scrollY };
})()`);
// 굽는 배율은 shareImage가 정하는 그 식이다(EXPORT_W와 화소 상한 중 작은 쪽).
const SCALE = Math.max(1, Math.min(1080 / geom.w, Math.sqrt(4_000_000 / (geom.w * geom.h))));
// 같은 자리·같은 배율로 **화면을 그대로 찍는다** — 이것이 정답지다.
const shot = await send('Page.captureScreenshot', {
  format: 'png',
  clip: { x: geom.px, y: geom.py, width: geom.w, height: geom.h, scale: SCALE },
});
const fidel = await ev(`(async () => {
  const m = await import('/src/services/shareImage.js');
  const node = document.querySelector('.paper-service-2');
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const toCanvas = (img) => { const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0); return c; };
  try {
    const blob = await m.nodeToPng(node, '#fffdfc');
    const url = URL.createObjectURL(blob);
    const baked = toCanvas(await load(url));
    URL.revokeObjectURL(url);
    const real = toCanvas(await load('data:image/png;base64,' + ${JSON.stringify(shot.data)}));
    const g = ${JSON.stringify(geom)};
    // 실제로 걸린 배율은 결과에서 되읽는다(bakeAndSlice가 쓰는 그 식) — 화면 스크린샷도
    // 자기 폭으로 되읽어, 두 그림의 배율이 1화소 달라도 CSS px에서 견줄 수 있다.
    const sB = baked.width / g.w, sR = real.width / g.w;
    const win = (s) => [g.lx * s, g.ly * s, g.lw * s, (g.lh + 4) * s];
    const yB = m.isBlankCanvas(baked) ? -1 : window.__inkY(baked, ...win(sB));
    const yR = window.__inkY(real, ...win(sR));
    return { bw: baked.width, bh: baked.height, rw: real.width, rh: real.height,
      sB: Math.round(sB * 1000) / 1000, sR: Math.round(sR * 1000) / 1000,
      yB, yR, size: blob.size, py: Math.round(g.py), ly: Math.round(g.ly),
      // 어긋남을 CSS px로도 남긴다(두 그림의 배율이 1화소 달라도 견줄 수 있게)
      gap: yB < 0 || yR < 0 ? null : Math.round((yB / sB - yR / sR) * 100) / 100 };
  } catch (e) { return { err: String((e && e.message) || e) }; }
})()`, true);
check('구운 종이가 화면 스크린샷과 같은 자리에 글자를 놓는다(찬양 라벨 ±3px)',
  !fidel.err && fidel.yB >= 0 && fidel.yR >= 0 && Math.abs(fidel.yB - fidel.yR) <= 3,
  JSON.stringify(fidel));
check('구운 그림은 배율도 화면과 같다(canvas.width / offsetWidth로 되읽는 값)',
  !fidel.err && Math.abs(fidel.sB - SCALE) <= 0.01,
  JSON.stringify({ sB: fidel.sB, scale: Math.round(SCALE * 1000) / 1000 }));

// 나머지 넷은 그대로다 — 곡 제목의 유튜브 링크·재생목록과 본문 → 성경 읽기 잇기가
// 종이에는 없어서, 탭을 걷으면 그 기능이 사라진다(§8 '기능을 숨기지 않습니다')
await tabClick('말씀'); await sleep(900);
const detail = await ev(`(() => {
  const head = document.querySelector('.worship-detail header');
  const att = document.querySelector('.worship-att-open');
  const headRight = head ? head.getBoundingClientRect().right - (parseFloat(getComputedStyle(head).paddingRight) || 0) : 0;
  return {
    open: !!document.querySelector('.worship-detail'),
    tabs: [...document.querySelectorAll('.worship-tab')].map(t => t.textContent.trim()),
    panel: document.querySelector('.worship-tabpanel')?.innerText || '',
    verses: document.querySelectorAll('.worship-verse').length,
    att: !!att,
    attInHead: !!(att && head && head.contains(att)),
    // 머리줄이 상자(카드)가 된 뒤로 오른쪽 끝은 **콘텐츠 상자**다 — 안쪽 여백만큼
    // 안으로 들어와 서는 것이 맞다(2026-09-07)
    attRight: att ? Math.round(headRight - att.getBoundingClientRect().right) : -1,
    editRight: (() => {
      const e = document.querySelector('.worship-edit-open');
      return e && head ? Math.round(headRight - e.getBoundingClientRect().right) : -1;
    })(),
    bodyWidth: Math.round(document.querySelector('.worship-passage')?.getBoundingClientRect().width || 0),
    panelWidth: Math.round(document.querySelector('.worship-tabpanel')?.getBoundingClientRect().width || 0),
    bodyCols: (() => {
      const c = document.querySelector('.worship-passage-cols');
      return c ? Number(getComputedStyle(c).columnCount) || 1 : 0;
    })(),
    verseWidth: Math.round(document.querySelector('.worship-verse')?.getBoundingClientRect().width || 0),
    note: !!document.querySelector('.worship-note'),
  };
})()`);
check('발행본 탭은 주보 + 네 개',
  JSON.stringify(detail.tabs) === '["주보","말씀","담당자","찬양","광고"]', JSON.stringify(detail.tabs));
check('말씀 탭에 제목·구절·설교자',
  detail.panel.includes('흔들리지 않는 기쁨') && detail.panel.includes('이사야 32:9-20') && detail.panel.includes('임성빈 전도사님'),
  detail.panel.slice(0, 80));
check('구절만 정하면 본문이 펼쳐진다(개역한글)', detail.verses === 12, `${detail.verses}절`);
// 본문 상자는 **트랙을 다 쓴다**(§6-9-k — max-w는 그리드 트랙 안에 빈 띠를 만든다).
// 42rem 상한이 있던 때는 1440에서 672px에 멈춰 오른쪽 726px이 통째로 비었다
// (사용자 요청 2026-09-06 "말씀 나오는 부분도 반응형 잘 적용되게"). 대신 넓어지면
// **두 단으로 흐르게** 해서 한 줄이 1400px을 가로지르지 않게 한다.
check('본문 상자가 탭 판 폭을 다 쓴다(1440)',
  Math.abs(detail.bodyWidth - detail.panelWidth) <= 1 && detail.bodyWidth > 1000,
  `본문 ${detail.bodyWidth}px / 판 ${detail.panelWidth}px`);
check('넓은 화면에서는 두 단으로 나뉘고 한 단은 읽는 폭을 지킨다',
  detail.bodyCols === 2 && detail.verseWidth > 300 && detail.verseWidth <= 720,
  `${detail.bodyCols}단 / 한 단 ${detail.verseWidth}px`);
// 출석 체크와 수정이 머리줄 오른쪽에 나란히 선다 — 맨 오른쪽은 **수정**이다
// (사용자 지적 2026-09-03: 수정이 눈에 안 띈다 → 채운 버튼으로 머리줄로 올렸다)
check('출석 체크와 수정이 머리줄 오른쪽에 나란히 선다',
  detail.att === true && detail.attInHead === true && detail.editRight <= 1
  && detail.attRight > detail.editRight && detail.attRight <= 110,
  `att ${detail.attRight}px / edit ${detail.editRight}px`);
check('내 예배 노트', detail.note === true);

await tabClick('담당자'); await sleep(300);
const roles = await ev(`[...document.querySelectorAll('.worship-role-row')].map(x => x.innerText.replace(/\\n+/g, ' | '))`);
check('담당자에 이름이 뜬다(명단 연결 · 자유 이름 둘 다)',
  roles.length === 3 && roles[0].includes('김윤주') && roles[0].includes('대표기도') && roles[2].includes('한상록 강사님'),
  JSON.stringify(roles));
// **이름 뒤에 호칭이 붙는다**(사용자 결정 2026-09-06 · services/people.js honorific):
// 교역자 '전도사님' · 그 해 부장 '부장님' · 나머지 명단 사람 '청년'.
// 명단에 없는 객원(한상록 강사님)은 아는 것이 없으니 **적은 글자 그대로** 둔다.
check('담당자 이름 뒤에 호칭이 붙는다(청년 · 전도사님 · 객원은 그대로)',
  roles[0].includes('김윤주 청년') && roles[1].includes('양민혁 전도사님')
  && roles[2].includes('한상록 강사님') && !roles[2].includes('청년'),
  JSON.stringify(roles));

await tabClick('찬양'); await sleep(300);
const songs = await ev(`(() => ({
  text: document.querySelector('.worship-tabpanel').innerText.replace(/\\n+/g, ' | '),
  blank: [...document.querySelectorAll('.worship-tabpanel a')].map(a => a.target),
}))()`);
check('찬양 목록 · 링크는 새 탭', songs.text.includes('주 은혜임을') && songs.text.includes('나의 반석이신 하나님')
  && songs.blank.length === 2 && songs.blank.every(t => t === '_blank'), JSON.stringify(songs));
// 링크가 있으면 **제목 자체가 링크**다(예전에는 오른쪽 끝의 '듣기'가 따로 있었다)
const songLink = await ev(`(() => {
  const a = document.querySelector('.worship-song-link');
  if (!a) return null;
  return { text: a.textContent.trim(), accent: getComputedStyle(a).color === ${tokenColor('--app-accent-text')},
    icons: a.querySelectorAll('svg').length, plain: [...document.querySelectorAll('.worship-song-view')]
      .filter(li => !li.querySelector('a')).map(li => li.textContent.trim().replace(/^\\d+/, '')) };
})()`);
check('링크가 있는 찬양은 제목이 링크색으로 서고 아이콘이 붙는다',
  !!songLink && songLink.text.includes('주 은혜임을') && songLink.accent === true && songLink.icons === 1,
  JSON.stringify(songLink));
check('링크가 없는 찬양은 그냥 글자다',
  !!songLink && songLink.plain.length === 1 && songLink.plain[0] === '나의 반석이신 하나님', JSON.stringify(songLink && songLink.plain));

// 찬양 머리 한 줄 — **팀 이름은 고정, 인도자는 주보마다**(0044 · 사용자 결정 2026-09-05).
// 곡 목록 **앞**에 서야 한다(누가 인도하는지를 먼저 읽는다).
const praiseView = await ev(`(() => {
  const head = document.querySelector('.worship-praise-head');
  const first = document.querySelector('.worship-song-view');
  if (!head) return null;
  return {
    team: head.querySelector('.worship-praise-team')?.textContent.trim() || '',
    leader: head.querySelector('.worship-praise-leader')?.textContent.trim() || '',
    beforeList: !!first && head.getBoundingClientRect().bottom <= first.getBoundingClientRect().top,
    // 한 줄인가 — 팀 이름과 인도자가 같은 줄에 선다(윗변이 같다)
    sameLine: (() => {
      const tops = [...head.children].map(k => Math.round(k.getBoundingClientRect().top));
      return tops.length >= 2 && tops.every(t => Math.abs(t - tops[0]) <= 4);
    })(),
    links: head.querySelectorAll('a').length,
    playlist: (() => {
      const a = head.querySelector('.worship-praise-playlist');
      return a ? [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('target')] : null;
    })(),
  };
})()`);
check('발행본 찬양 탭에 팀 이름과 인도자가 곡 목록 앞 한 줄로 선다',
  !!praiseView && praiseView.team === 'Re:born 워십' && praiseView.leader === '· 찬양 인도 조해리 부장님'
  && praiseView.beforeList === true && praiseView.links === 1,
  JSON.stringify(praiseView));
// 인도자도 담당자와 같은 호칭 규칙이다 — 조해리는 올해 부장(people_roles)이라 '부장님'
check('찬양 인도자 이름에도 호칭이 붙는다', praiseView.leader === '· 찬양 인도 조해리 부장님', praiseView.leader);
// 곡을 가져온 재생목록은 주보에 남아, 보기에서 **한 번에 틀 수 있다**(0046)
check('재생목록을 가져왔으면 그 줄에서 재생목록을 통째로 연다',
  JSON.stringify(praiseView.playlist) === JSON.stringify(['재생목록 열기', 'https://www.youtube.com/playlist?list=PLl2Yb-KJTF0Zq', '_blank']),
  JSON.stringify(praiseView.playlist));

// 송폼 — 주보에 붙은 파일(0047). **보기 화면에는 줄만 선다**: 올리기 버튼도 삭제도
// 수정 화면 것이다(담당자·찬양·광고와 같은 문법). 파일 줄 모양은 업무 첨부와 한 벌이다.
const formView = await ev(`(() => {
  const sec = document.querySelector('.worship-songforms');
  if (!sec) return null;
  const row = sec.querySelector('.worship-songform-row');
  const lastSong = [...document.querySelectorAll('.worship-song-view')].pop();
  return {
    label: sec.innerText.split('\\n')[0].trim(),
    add: !!sec.querySelector('.worship-songform-add'),
    rows: sec.querySelectorAll('.worship-songform-row').length,
    name: row?.querySelector('.worship-songform-name')?.textContent.trim() || '',
    meta: row?.querySelector('.worship-songform-meta')?.textContent.trim() || '',
    open: !!row?.querySelector('.worship-songform-open'),
    del: !!row?.querySelector('button[aria-label$="삭제"]'),
    afterSongs: !!lastSong && sec.getBoundingClientRect().top >= lastSong.getBoundingClientRect().bottom - 1,
  };
})()`);
check('발행본 찬양 탭 아래에 송폼 줄이 선다(이름 · 크기 · 미리보기)',
  !!formView && formView.label === '송폼' && formView.rows === 1
  && formView.name === '2026-09-06 송폼.pdf' && formView.meta === '1.0 MB'
  && formView.open === true && formView.afterSongs === true, JSON.stringify(formView));
check('보기 화면의 송폼에는 올리기·삭제가 없다',
  formView.add === false && formView.del === false, JSON.stringify(formView));
// **갈래로 갈린다**(0054) — 같은 주보에 붙은 큐시트 파일은 찬양 탭에 안 섞이고,
// kind가 없는 옛 행(f1)은 송폼으로 읽힌다.
// **되돌리기**: worshipDetail의 filesOfKind(files, SONGFORM)를 files로 되돌리면 두 줄이 선다.
check('송폼 줄에 큐시트 파일이 섞이지 않는다(kind로 갈린다)',
  formView.rows === 1 && formView.name === '2026-09-06 송폼.pdf'
  && (await ev(`!document.querySelector('.worship-songforms .worship-cue-file-row')`)) === true,
  JSON.stringify(formView));

await tabClick('광고'); await sleep(300);
const notices = await ev(`document.querySelector('.worship-tabpanel').innerText.replace(/\\n+/g, ' | ')`);
check('광고는 순번 목록', notices.includes('1') && notices.includes('겨울 수련회 신청') && notices.includes('1월 20일까지'), notices);
// 광고 한 건은 **카드 한 장**이다 — 제목이 굵고, 본문은 두 줄에서 접힌다(넘칠 때만
// 펼치기가 붙는다 · 사용자 지적 2026-09-03)
const noticeCard = await ev(`(() => {
  const card = document.querySelector('.worship-notice-card');
  if (!card) return null;
  const title = card.querySelector('.worship-notice-title');
  const body = card.querySelector('.worship-notice-body');
  return {
    boxed: getComputedStyle(card).borderTopWidth !== '0px',
    bold: Number(getComputedStyle(title).fontWeight) >= 700,
    clamp: getComputedStyle(body).webkitLineClamp || getComputedStyle(body).getPropertyValue('-webkit-line-clamp'),
    more: !!card.querySelector('.worship-notice-more'),
    body: body.textContent.trim(),
  };
})()`);
check('광고는 카드 한 장 · 제목이 굵다',
  !!noticeCard && noticeCard.boxed === true && noticeCard.bold === true, JSON.stringify(noticeCard));
check('짧은 광고에는 펼치기가 붙지 않는다(누를 것이 없는 버튼을 두지 않는다)',
  !!noticeCard && noticeCard.more === false && noticeCard.clamp === '2', JSON.stringify(noticeCard));

// 못 읽는 구절은 손대지 않고 글자 그대로 둔다
await ev(`${byText('목록으로')}.click()`); await sleep(700);
await ev(`[...document.querySelectorAll('.worship-card')][1].click()`); await sleep(1200);
const raw = await ev(`(() => ({ text: document.querySelector('.worship-tabpanel').innerText, verses: document.querySelectorAll('.worship-verse').length }))()`);
check('못 읽는 구절은 적은 글자 그대로', raw.text.includes('주보 특별 순서') && raw.verses === 0, JSON.stringify(raw));
await ev(`${byText('목록으로')}.click()`); await sleep(700);

// ── 3) 출석 체크 ────────────────────────────────────────────────────────────
await ev(`document.querySelector('.worship-card').click()`); await sleep(1200);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(700);
const att = await ev(`(() => ({
  open: !!document.querySelector('.worship-attendance'),
  total: document.querySelector('.att-total')?.innerText.replace(/\\s+/g, ' ') || '',
  groups: [...document.querySelectorAll('.att-group-head')].map(h => h.innerText.replace(/\\s+/g, ' ')),
  chips: document.querySelectorAll('.att-chip').length,
  on: [...document.querySelectorAll('.att-chip')].filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.textContent.trim()),
  order: [...document.querySelectorAll('.worship-attendance section')]
    .filter(s => s.querySelector('.att-group-head'))
    .map(s => [...s.querySelectorAll('.att-chip')].map(c => c.textContent.trim())),
}))()`);
check('출석 화면이 열린다', att.open === true);
check('상단 집계 전체 n/m', att.total === '전체 1/8', att.total);
// 전도사님(임성빈 자리의 양민혁)·부장님(그 해 director 조해리)이 **맨 위 두 묶음**이고,
// 그 둘이 빠지면서 '순 미지정'은 빌 사람이 없어 아예 그려지지 않는다(2026-09-07).
check('전도사님·부장님 묶음이 순 묶음 위에 선다',
  att.groups.length === 5 && att.groups[0].includes('전도사님 0/1') && att.groups[1].includes('부장님 0/1')
  && att.groups[2].includes('꼬순 1/3') && att.groups[3].includes('TT순 0/2')
  // 스티커로 스스로 등록한 '확인 전' 사람은 순이 없다 — 순 안이 아니라 맨 아래 '순 미지정'에 선다(사용자 지적 2026-11-28)
  && att.groups[4].includes('나무 미지정 0/1'), JSON.stringify(att.groups));
check('이미 체크된 사람이 켜져 있다', JSON.stringify(att.on) === '["천진영"]', JSON.stringify(att.on));
// 순장(김윤주·노준석)이 맨 앞, 나머지는 가나다순 — 시드가 준 순서와 다르다
// (꼬순은 천진영·김승찬 순으로 심었다)
check('순 안 사람 칩은 순장 먼저 · 나머지는 가나다순',
  JSON.stringify(att.order) === JSON.stringify([['양민혁'], ['조해리'], ['김윤주', '김승찬', '천진영'], ['노준석', '배현민'], ['임재훈확인 전']]),
  JSON.stringify(att.order));

// 확인 전 사람(임재훈) — 순장이 칩만 보고 새로 온 사람인 것을 안다
const pendChip = await ev(`(() => {
  const c = [...document.querySelectorAll('.att-chip')].find(x => x.textContent.includes('임재훈'));
  const plain = [...document.querySelectorAll('.att-chip')].find(x => x.textContent.trim() === '노준석');
  return { text: c?.textContent.trim(), dashed: getComputedStyle(c).borderStyle, plainDashed: getComputedStyle(plain).borderStyle };
})()`);
check('확인 전 사람 칩에 확인 전이 붙는다', pendChip.text === '임재훈확인 전', JSON.stringify(pendChip));
check('확인 전은 점선 테두리 · 보통 사람은 실선', pendChip.dashed === 'dashed' && pendChip.plainDashed === 'solid', JSON.stringify(pendChip));

const sunHead = `[...document.querySelectorAll('.att-group-head')].find(h => h.innerText.includes('꼬순'))`;
await ev(`${sunHead}?.click()`); await sleep(300);
const folded = await ev(`(() => ({ chips: document.querySelectorAll('.att-chip').length, open: ${sunHead}?.getAttribute('aria-expanded') }))()`);
await ev(`${sunHead}?.click()`); await sleep(300);
const unfolded = await ev(`document.querySelectorAll('.att-chip').length`);
check('순별로 접힌다', folded.chips === att.chips - 3 && folded.open === 'false', JSON.stringify(folded));
check('다시 펼쳐진다', unfolded === att.chips, `${unfolded}/${att.chips}`);

await ev(`[...document.querySelectorAll('.att-chip')].find(c => c.textContent.trim() === '김윤주').click()`);
await sleep(500);
const toggled = await ev(`(() => ({
  pressed: [...document.querySelectorAll('.att-chip')].find(c => c.textContent.trim() === '김윤주').getAttribute('aria-pressed'),
  total: document.querySelector('.att-total').innerText.replace(/\\s+/g, ' '),
  head: ${sunHead}?.innerText.replace(/\\s+/g, ' '),
  stored: JSON.parse(localStorage.getItem('church_worship_v1')).attendance.length,
}))()`);
check('사람 칩을 누르면 출석이 켜진다', toggled.pressed === 'true' && toggled.stored === 2, JSON.stringify(toggled));
check('집계가 같이 오른다(전체 · 순별)', toggled.total === '전체 2/8' && String(toggled.head).includes('꼬순 2/3'), JSON.stringify(toggled));

await ev(`[...document.querySelectorAll('.att-chip')].find(c => c.textContent.trim() === '김윤주').click()`);
await sleep(500);
const off = await ev(`(() => ({ total: document.querySelector('.att-total').innerText.replace(/\\s+/g, ' '), stored: JSON.parse(localStorage.getItem('church_worship_v1')).attendance.length }))()`);
check('다시 누르면 출석이 취소된다', off.total === '전체 1/8' && off.stored === 1, JSON.stringify(off));

// 미등록 출석자는 **명단에 올리지 않는다**(0053 · 사용자 결정 2026-09-07). 손님 표에만
// 이름이 남고 사람 칩이 되지 않으며, 분모(전체 n/m)는 그대로다.
// **되돌리기**: worship.addGuest가 people에 넣게 하면 people 9명이 되어 이 검사가 깨진다.
await ev(`document.querySelector('.att-add-open').click()`); await sleep(300);
await ev(typeIn('input[aria-label="미등록 출석자 이름"]', '한새싹'));
await sleep(200);
await ev(`${byText('추가')}.click()`); await sleep(700);
const added = await ev(`(() => {
  const g = JSON.parse(localStorage.getItem('church_worship_v1'));
  return {
    total: document.querySelector('.att-total').innerText.replace(/\\s+/g, ' '),
    guests: [...document.querySelectorAll('.att-guest')].map(c => c.textContent.trim()),
    people: g.people.length,
    rows: (g.attendance_guests || []).map(x => [x.service_id, x.name]),
    attendance: (g.attendance || []).length,
    chip: [...document.querySelectorAll('.att-chip')].some(c => c.textContent.trim() === '한새싹'),
    field: document.querySelector('input[aria-label="미등록 출석자 이름"]')?.value,
  };
})()`);
check('미등록 출석자는 그 예배의 손님으로만 남는다(명단에 올리지 않는다)',
  added.people === 8 && JSON.stringify(added.rows) === JSON.stringify([['s1', '한새싹']])
  && added.attendance === 1 && added.chip === false, JSON.stringify(added));
check('손님 칩이 서고 상단에 손님 수가 붙는다',
  JSON.stringify(added.guests) === '["한새싹"]' && added.total === '전체 1/8 · 손님 1', JSON.stringify(added));
check('잇달아 적을 수 있게 칸만 비운다', added.field === '', JSON.stringify(added.field));

// 지우기는 확인 팝오버 없이 바로다(알림 지우기와 같은 판단 · §8)
await ev(`document.querySelector('.att-guest-del')?.click()`); await sleep(700);
const gone = await ev(`(() => ({
  guests: document.querySelectorAll('.att-guest').length,
  rows: (JSON.parse(localStorage.getItem('church_worship_v1')).attendance_guests || []).length,
  total: document.querySelector('.att-total').innerText.replace(/\\s+/g, ' '),
}))()`);
check('손님은 ×로 바로 지워진다', gone.guests === 0 && gone.rows === 0 && gone.total === '전체 1/8', JSON.stringify(gone));

// 출석 메모 — **노트처럼 저장하고 수정한다**(사용자 요청 2026-09-08: "출석 메모도 노트처럼
// 저장하고 수정할 수 있는 구조로. 지금은 저장이 된다 해도 저장의 기능을 제대로 하고 있는지를
// 모르겠음"). 예전에는 디바운스 자동 저장이라 편집기 한 칸만 서 있었고, 저장 표시는 잠깐
// 켜졌다 사라져서 화면에 '저장된 상태'라는 것이 남지 않았다.
// **되돌리기**: worshipAttendance에 디바운스 자동 저장을 되살리면 '저장' 버튼이 없어 깨진다.
const noteEmpty = await ev(NOTE_STATE);
check('메모가 없으면 편집기가 바로 열린다(빈 읽기 상자를 세우지 않는다)',
  noteEmpty.box === true && noteEmpty.read === false && noteEmpty.cancel === false, JSON.stringify(noteEmpty));
check('바뀐 것이 없으면 저장이 잠겨 있다', noteEmpty.saveOff === true, String(noteEmpty.saveOff));
await ev(typeIn('.att-note-box', '오늘은 새신자가 한 명 왔어요', 'HTMLTextAreaElement'));
await sleep(400);
const noteTyped = await ev(NOTE_STATE);
check('적으면 저장이 열리고, 누르기 전에는 나가지 않는다',
  noteTyped.saveOff === false && noteTyped.stored === '', JSON.stringify(noteTyped));
await ev(`document.querySelector('.att-note-save').click()`); await sleep(900);
const noteSaved = await ev(NOTE_STATE);
check('저장을 눌러야 그 주보에 남는다', noteSaved.stored === '오늘은 새신자가 한 명 왔어요', String(noteSaved.stored));
check('저장하면 읽기 모드로 서고 도구 줄은 수정 하나다',
  noteSaved.read === true && noteSaved.readText === '오늘은 새신자가 한 명 왔어요'
  && JSON.stringify(noteSaved.order) === '["수정"]', JSON.stringify(noteSaved));
check('출석 메모도 같은 저장 라벨을 쓴다', noteSaved.state === '저장되었어요', noteSaved.state);

await ev(`document.querySelector('.att-note-edit').click()`); await sleep(350);
const noteEditing = await ev(NOTE_STATE);
check('수정을 누르면 편집기가 열리고 저장은 다시 잠긴다(아직 고친 것이 없다)',
  noteEditing.box === true && noteEditing.read === false && noteEditing.saveOff === true
  && JSON.stringify(noteEditing.order) === '["저장","취소"]', JSON.stringify(noteEditing));
check('취소는 그 줄의 오른쪽 끝이다(§8 확정 왼쪽 / 나가기 오른쪽)', noteEditing.right === 0, String(noteEditing.right));
await ev(typeIn('.att-note-box', '고쳐 적은 메모', 'HTMLTextAreaElement')); await sleep(350);
await ev(`document.querySelector('.att-note-cancel').click()`); await sleep(500);
const noteCancelled = await ev(NOTE_STATE);
check('취소하면 저장된 글로 돌아간다',
  noteCancelled.read === true && noteCancelled.readText === '오늘은 새신자가 한 명 왔어요'
  && noteCancelled.stored === '오늘은 새신자가 한 명 왔어요', JSON.stringify(noteCancelled));

// **비운 메모도 사람이 뜻한 저장이다** — 잘못 적은 줄을 지우는 길이 있어야 한다.
// 그래서 잠그는 조건은 '바뀐 것이 없을 때'뿐이고 '빈 글일 때'가 아니다(내 예배 노트와 다른 점).
await ev(`document.querySelector('.att-note-edit').click()`); await sleep(350);
await ev(typeIn('.att-note-box', '', 'HTMLTextAreaElement')); await sleep(350);
const noteEmptying = await ev(NOTE_STATE);
check('메모를 비워도 저장을 누를 수 있다', noteEmptying.saveOff === false, String(noteEmptying.saveOff));
await ev(`document.querySelector('.att-note-save').click()`); await sleep(900);
const noteCleared = await ev(NOTE_STATE);
check('비운 메모가 저장되면 읽기 상자 대신 편집기가 선다',
  noteCleared.stored === '' && noteCleared.read === false && noteCleared.box === true, JSON.stringify(noteCleared));

// ── 4) 내 예배 노트 ─────────────────────────────────────────────────────────
// **말씀의 내 묵상과 같은 구조**다(사용자 결정 2026-09-03): 편집기 아래
// `[저장] … [나만 보기 | 나무에 공유하기]`. 글은 저장 버튼으로만 나가고(빈 노트는 저장할
// 것이 없어 잠긴다), 공유는 **저장된 노트의 상태만** 그 자리에서 바꾼다.
await ev(`${byText('주보로')}.click()`); await sleep(1200);
await waitFor(`!!document.querySelector('.worship-note .tiptap')`);
const noteIdle = await ev(`(() => ({
  save: document.querySelector('.worship-note-save').disabled,
  share: [...document.querySelectorAll('.worship-note button[aria-pressed]')].every(b => b.disabled),
  labels: [...document.querySelectorAll('.worship-note button[aria-pressed]')].map(b => b.textContent.trim()),
}))()`);
check('빈 노트에서는 저장할 것이 없다(버튼 잠김)', noteIdle.save === true, String(noteIdle.save));
check('저장한 노트가 없으면 공유 세그먼트도 잠긴다', noteIdle.share === true, String(noteIdle.share));
// 세그먼트는 **고를 것의 이름**을 그대로 둔다 — 바뀐 결과를 말하는 것은 옆의 초록
// 칩이다('나만 볼게요' / '우리 나무에 공유할게요' · 사용자 정정 2026-09-03)
check("공유 세그먼트 라벨은 '나만 보기 | 나무에 공유하기'",
  JSON.stringify(noteIdle.labels) === '["나만 보기","나무에 공유하기"]', JSON.stringify(noteIdle.labels));


// 노트 칸은 **업무 본문과 같은 편집기**다 — 맨 textarea가 아니라 서식 바가 붙은
// 마크다운 편집기이고, 저장되는 값은 그대로 마크다운 문자열이다.
const noteEditor = await ev(`(() => {
  const titles = [...document.querySelectorAll('.worship-note button[data-tip]')].map(b => b.dataset.tip);
  return {
    tiptap: !!document.querySelector('.worship-note .tiptap'),
    textarea: !!document.querySelector('.worship-note textarea'),
    bar: titles.filter(t => ['굵게', '형광펜', '불릿 목록', '체크리스트'].includes(t)).length,
    heads: titles.filter(t => t.indexOf('제목 ') === 0),
    lists: ['불릿 목록', '번호 목록', '체크리스트'].filter(t => titles.includes(t)),
    rule: titles.includes('구분선'),
    link: titles.some(t => t.indexOf('링크') >= 0),
  };
})()`);
check('내 예배 노트가 업무 본문과 같은 마크다운 편집기다',
  noteEditor.tiptap === true && noteEditor.textarea === false, JSON.stringify(noteEditor));
check('노트에도 서식 바가 같이 온다(굵게·형광펜·목록·체크리스트)', noteEditor.bar === 4, String(noteEditor.bar));
// **제목·구분선·링크는 없다** — 제목은 2026-09-10, 구분선·링크는 2026-09-11의 사용자
// 결정이다("불렛과 번호, 체크박스는 남겨두고 구분선이랑 링크 서식은 제거"). 도막 제목이
// 고정이라 제목을 만들 일이 없고(단계를 바꾸면 그 도막이 종이에서 라벨로 안 올라가는
// 것처럼 보인다), 종이에는 선을 긋지 않고 링크도 쓰지 않는다.
// **되돌리기**: `tools="note"`를 떼면 그 셋이 다시 나타나 아래 두 줄 중 첫 줄이 깨진다.
check('노트 서식 바에 제목·구분선·링크가 없다',
  noteEditor.heads.length === 0 && noteEditor.rule === false && noteEditor.link === false,
  JSON.stringify(noteEditor));
check('노트 서식 바에 목록 셋(불릿·번호·체크)은 남는다',
  noteEditor.lists.length === 3, JSON.stringify(noteEditor.lists));

// ── 편집도 종이 안에서 한다 (사용자 요청 2026-09-10) ────────────────────────
// 예전에는 서식 바 아래 흰 상자에 제목이 큰 여백으로 벌어진 문서 편집기였고, 저장하면
// 갑자기 다른 물건(종이)이 됐다. 지금은 편집 화면이 **읽기 종이와 같은 부품**으로 선다:
// 인디고 띠(날짜·'예배 노트') → 설교 제목·구절 → 도막마다 왼쪽 라벨 · 오른쪽 쓰는 칸.
// **되돌리기**: MyNote의 `frame`을 떼면 띠·제목·구절이 사라져 아래 넷이 깨진다.
const notePaper = await ev(`(() => {
  const box = document.querySelector('.worship-note-editor');
  const sheet = box && box.querySelector('.paper-sheet');
  const mast = sheet && sheet.querySelector('.paper-mast');
  const tip = box && box.querySelector('.tiptap');
  const cs = tip ? getComputedStyle(tip) : null;
  const h = tip && tip.querySelector('h3');
  const next = h && h.nextElementSibling;
  const a = h && h.getBoundingClientRect(), b = next && next.getBoundingClientRect();
  return {
    kind: mast ? mast.querySelector('.paper-mast-kind').textContent.trim() : '',
    date: mast ? mast.querySelector('.paper-mast-date').textContent.trim() : '',
    title: sheet ? (sheet.querySelector('.paper-ref-title') || {}).textContent : null,
    ref: sheet ? (sheet.querySelector('.paper-ref') || {}).textContent : null,
    cut: !!(sheet && sheet.querySelector('.paper-cut')),
    tail: !!(sheet && sheet.querySelector('.paper-tail')),
    inside: !!(sheet && tip && sheet.contains(tip)),
    bg: sheet ? getComputedStyle(sheet).backgroundColor : '',
    grid: cs ? cs.display : '', cols: cs ? cs.gridTemplateColumns : '',
    heads: tip ? [...tip.querySelectorAll('h3')].map(x => x.textContent.trim()) : [],
    dTop: (a && b) ? Math.round(b.top - a.top) : null,
    rightOf: (a && b) ? Math.round(b.left - a.right) : null,
    labelW: a ? Math.round(a.width) : null,
  };
})()`);
check('편집 화면도 종이다(띠·컷·밑단이 읽기와 같은 부품)',
  notePaper.kind === '예배 노트' && notePaper.cut === true && notePaper.tail === true
  && notePaper.inside === true, JSON.stringify(notePaper));
check('편집 화면 머리에 그 주보의 설교 제목과 구절이 선다',
  (notePaper.title || '') === '흔들리지 않는 기쁨' && (notePaper.ref || '') === '이사야 32:9-20',
  JSON.stringify([notePaper.title, notePaper.ref]));
check('마스트에 종이 서식의 날짜가 선다', /^\d{4}\. \d{2}\. \d{2}$/.test(notePaper.date), notePaper.date);
// 종이는 언제나 밝다(§6-32-i) — 편집 화면도 그렇다
check('종이는 편집 중에도 밝다(다크를 따라가지 않는다)',
  notePaper.bg === 'rgb(255, 253, 252)', notePaper.bg);
// 도막 이름·순서(사용자 결정 2026-09-12 — '본문'을 뺐다. 바로 위에서 본 것처럼 구절은
// 종이 머리에 이미 서 있어서 도막으로 한 번 더 둘 자리가 아니다)
check('예배 노트는 세 도막으로 시작한다(구절은 머리에만)',
  notePaper.heads.join('|') === '말씀 요약|나의 결단|기도', JSON.stringify(notePaper.heads));
// 격자 자동 배치가 h3(1열)과 그 다음 블록(2열)을 같은 행에 앉힌다(index.css `.note-paper`)
// **되돌리기**: `display: grid`를 지우면 라벨이 위로 올라가 이 줄이 깨진다.
check('1440: 라벨과 그 도막 첫 줄이 같은 행이고 라벨 칸은 58px이다',
  notePaper.grid === 'grid' && /^58px /.test(notePaper.cols)
  && Math.abs(notePaper.dTop) <= 2 && notePaper.rightOf >= 0 && notePaper.labelW === 58,
  JSON.stringify(notePaper));

// **빈 자리를 눌러도 글이 써진다** — 글자가 있는 자리를 정확히 눌러야 커서가 잡히면
// 아래 여백을 누른 사람은 아무 일도 안 일어난 것으로 안다(§6 · MarkdownEditor의 focusEnd)
await ev(`(() => {
  // 클릭 대상은 .tiptap을 감싼 상자다(그 상자에 onMouseDown이 걸려 있다) — 바깥
  // 감싸개에 보내면 이벤트가 안쪽으로 내려가지 않는다(버블은 바깥으로만 흐른다)
  const box = document.querySelector('.worship-note-editor .tiptap').parentElement;
  const r = box.getBoundingClientRect();
  box.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true,
    clientX: r.right - 12, clientY: r.bottom - 6 }));
})()`);
await sleep(300);
check('편집기 빈 자리를 눌러도 커서가 잡힌다',
  (await ev(`!!document.activeElement && !!document.activeElement.closest('.worship-note .tiptap')`)) === true);

await ev(`document.querySelector('.worship-note .tiptap').focus()`);
await send('Input.insertText', { text: '기쁨은 상황이 아니라 붙드시는 손에서 온다' });
await sleep(500);
const beforeSave = await ev(`(() => ({
  rows: JSON.parse(localStorage.getItem('church_worship_v1')).service_notes.length,
  can: !document.querySelector('.worship-note-save').disabled,
  share: [...document.querySelectorAll('.worship-note button[aria-pressed]')].every(b => b.disabled),
}))()`);
check('글을 쓰면 저장 버튼이 열린다(아직 저장은 안 됐다)',
  beforeSave.rows === 0 && beforeSave.can === true, JSON.stringify(beforeSave));
check('저장 전에는 공유가 잠겨 있다(공유할 것이 아직 없다)', beforeSave.share === true, String(beforeSave.share));

await ev(`document.querySelector('.worship-note-save').click()`); await sleep(900);
const noteRow = await ev(`(() => {
  const rows = JSON.parse(localStorage.getItem('church_worship_v1')).service_notes;
  return { n: rows.length, body: rows[0]?.body || '', shared: rows[0]?.shared_to_sun,
    read: !!document.querySelector('.worship-note-read'),
    readText: document.querySelector('.worship-note-read')?.innerText.trim() || '',
    editor: !!document.querySelector('.worship-note .tiptap'),
    editBtn: document.querySelector('.worship-note-edit')?.textContent.trim() || '',
    saveBtn: !!document.querySelector('.worship-note-save'),
    share: [...document.querySelectorAll('.worship-note button[aria-pressed]')].every(b => b.disabled),
    state: document.querySelector('.worship-note .worship-save-state')?.textContent.trim() || '' };
})()`);
check('내 예배 노트가 예배당 한 건으로 저장된다', noteRow.n === 1 && noteRow.body.includes('기쁨은'), JSON.stringify(noteRow));
check("노트는 발행이 없으니 '임시'가 붙지 않는다", noteRow.state === '저장되었어요', noteRow.state);
// **저장하면 읽기 모드로 돌아간다**(2026-09-07 · QT 묵상과 같은 패턴). 예전에는 편집기가
// 계속 열려 있어서 "쓴 것인지 고치는 중인지"가 화면에 없었다.
// **되돌리기**: MyNote의 editing 상태를 없애면(늘 편집기) 아래 셋이 깨진다.
check('저장하면 읽기 모드로 돌아간다(편집기 대신 본문)',
  noteRow.read === true && noteRow.editor === false && noteRow.saveBtn === false, JSON.stringify(noteRow));
check('읽기 모드에는 저장한 글이 그대로 보인다', noteRow.readText.includes('기쁨은'), noteRow.readText);
check("고치려면 '수정'을 누른다", noteRow.editBtn === '수정', noteRow.editBtn);
check('저장하고 나면 공유 세그먼트가 열린다', noteRow.share === false, String(noteRow.share));
check('저장만으로는 공유되지 않는다(기본은 나만 보기)', noteRow.shared !== true, String(noteRow.shared));

// 수정 → 취소는 **고치던 글을 버리고** 읽기 모드로 돌아간다(§8: 확정 왼쪽 / 나가기 오른쪽)
await ev(`document.querySelector('.worship-note-edit')?.click()`); await sleep(700);
await waitFor(`!!document.querySelector('.worship-note .tiptap')`);
const editing = await ev(`(() => {
  const tools = [...document.querySelector('.worship-note-tools').querySelectorAll('button')]
    .map(b => b.textContent.trim()).filter(t => ['저장', '취소', '수정'].includes(t));
  return { editor: !!document.querySelector('.worship-note .tiptap'), read: !!document.querySelector('.worship-note-read'), tools };
})()`);
check("'수정'을 누르면 편집기가 열린다", editing.editor === true && editing.read === false, JSON.stringify(editing));
check('편집 중 도구 줄은 저장 왼쪽 · 취소 오른쪽',
  JSON.stringify(editing.tools) === '["저장","취소"]', JSON.stringify(editing.tools));
await ev(`document.querySelector('.worship-note .tiptap')?.focus()`);
await send('Input.insertText', { text: '버릴 글' });
await sleep(400);
await ev(`document.querySelector('.worship-note-cancel')?.click()`); await sleep(500);
const canceled = await ev(`(() => ({
  read: !!document.querySelector('.worship-note-read'),
  text: document.querySelector('.worship-note-read')?.innerText.trim() || '',
  body: JSON.parse(localStorage.getItem('church_worship_v1')).service_notes[0]?.body || '',
}))()`);
check('취소하면 고치던 글을 버리고 읽기 모드로 돌아간다',
  canceled.read === true && !canceled.text.includes('버릴 글') && !canceled.body.includes('버릴 글'),
  JSON.stringify(canceled));

// 공유는 **그 자리에서** 저장된다(묵상과 같다) — 글은 건드리지 않는다
await ev(`document.querySelectorAll('.worship-note button[aria-pressed]')[1].click()`);   // 공유 쪽(라벨과 무관하게 자리로)
await sleep(900);
const shareRow = await ev(`(() => {
  const rows = JSON.parse(localStorage.getItem('church_worship_v1')).service_notes;
  return { shared: rows[0]?.shared_to_sun, body: rows[0]?.body || '',
    chip: document.querySelector('.worship-note [data-share-chip]')?.textContent.trim() || '',
    pressed: [...document.querySelectorAll('.worship-note button[aria-pressed]')]
      .map(b => b.getAttribute('aria-pressed')) };
})()`);
check("'나무에 공유하기'를 누르면 그 자리에서 저장된다",
  shareRow.shared === true && shareRow.body.includes('기쁨은'), JSON.stringify(shareRow));
check('공유 칩이 확정형으로 말한다', shareRow.chip === '우리 나무에 공유할게요', shareRow.chip);
check('고른 쪽이 눌린 상태로 남는다', JSON.stringify(shareRow.pressed) === '["false","true"]', JSON.stringify(shareRow.pressed));
const shareLabels = await ev(`[...document.querySelectorAll('.worship-note button[aria-pressed]')]
  .map(b => b.textContent.trim())`);
check('세그먼트 라벨은 고른 뒤에도 그대로다(바뀌는 것은 칩이다)',
  JSON.stringify(shareLabels) === '["나만 보기","나무에 공유하기"]', JSON.stringify(shareLabels));

// 되돌리면 칩도 되돌아 말한다 — 글은 그대로 남는다(services의 setNoteShared)
await ev(`document.querySelectorAll('.worship-note button[aria-pressed]')[0].click()`);   // 나만 보기 쪽
await sleep(900);
const backRow = await ev(`(() => {
  const rows = JSON.parse(localStorage.getItem('church_worship_v1')).service_notes;
  return { shared: rows[0]?.shared_to_sun, body: rows[0]?.body || '',
    chip: document.querySelector('.worship-note [data-share-chip]')?.textContent.trim() || '' };
})()`);
check("'나만 보기'로 되돌리면 칩이 '나만 볼게요'다",
  backRow.shared === false && backRow.chip === '나만 볼게요' && backRow.body.includes('기쁨은'),
  JSON.stringify(backRow));

// **공유·저장은 화면이 먼저다**(UX 감사 2026-10-27 · PITFALLS 70-d) — 서버를 기다리는 동안에도 세그먼트가 바뀌고 저장은 곧바로 읽기 종이다.
// 실패하면 공유는 저장된 값으로, 저장은 쓰던 글 그대로 편집기로 돌아가고 실패 토스트가 뜬다.
// 게스트는 실패가 없어 `window.__devFail.note`(worshipView devNoteGate · 개발 빌드만)가 쓰기를 붙들었다가 실패시킨다.
// 되돌리기 검사: MyNote setShare의 `setOptShared(v)`를 빼면 ①이, save의 `setOptBody(kept)`와 `setEditing(false)`를 await 뒤로 옮기면 ②가 깨진다.
{
  const pressedNow = () => ev(`[...document.querySelectorAll('.worship-note button[aria-pressed]')].map(b => b.getAttribute('aria-pressed'))`);
  const toasts = () => ev(`[...document.querySelectorAll('[data-toast]')].map(t => t.innerText).join(' / ')`);
  const logsBefore = logs.length;
  await ev(`window.__devFail = { note: new Promise(r => { window.__noteGate = r; }) }`);
  await ev(`document.querySelectorAll('.worship-note button[aria-pressed]')[1].click()`); await sleep(150);
  const sh1 = await pressedNow();
  await ev(`window.__noteGate(false)`); await sleep(500);
  const sh2 = { pressed: await pressedNow(), toast: await toasts(),
    stored: JSON.parse(await ev(`localStorage.getItem('church_worship_v1')`)).service_notes[0]?.shared_to_sun };
  check('① 순에 공유는 누르는 순간 바뀐다(서버를 기다리지 않는다)', JSON.stringify(sh1) === '["false","true"]', JSON.stringify(sh1));
  check('① 공유가 실패하면 저장된 값(나만 보기)으로 돌아가고 실패 토스트', JSON.stringify(sh2.pressed) === '["true","false"]'
    && /노트를 나무에 공유하지 못했어요/.test(sh2.toast) && sh2.stored === false, JSON.stringify(sh2));
  // ② 저장
  await ev(`document.querySelector('.worship-note-edit')?.click()`); await sleep(700);
  await waitFor(`!!document.querySelector('.worship-note .tiptap')`);
  await sleep(300);
  await ev(`(() => { const t = document.querySelector('.worship-note .tiptap'); if (!t) return;
    const p = [...t.children].find(el => el.tagName === 'P');
    t.focus(); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); })()`);
  await sleep(150);
  await send('Input.insertText', { text: ' 실패할 저장' });
  await sleep(300);
  await ev(`window.__devFail = { note: new Promise(r => { window.__noteGate = r; }) }`);
  await ev(`document.querySelector('.worship-note-save').click()`); await sleep(150);
  const sv1 = await ev(`({ read: !!document.querySelector('.worship-note-read'), text: document.querySelector('.worship-note-read')?.innerText || '',
    editor: !!document.querySelector('.worship-note .tiptap') })`);
  await ev(`window.__noteGate(false)`); await sleep(700);
  await waitFor(`!!document.querySelector('.worship-note .tiptap')`);
  const sv2 = await ev(`({ editor: !!document.querySelector('.worship-note .tiptap'), text: document.querySelector('.worship-note .tiptap')?.innerText || '',
    stored: (JSON.parse(localStorage.getItem('church_worship_v1')).service_notes[0]?.body || '').includes('실패할 저장') })`);
  sv2.toast = await toasts();
  check('② 저장은 누르는 순간 읽기 종이로 넘어간다(쓴 글이 종이에 선다)', sv1.read && !sv1.editor && sv1.text.includes('실패할 저장'), JSON.stringify(sv1));
  check('② 저장이 실패하면 쓰던 글 그대로 편집기로 돌아가고 실패 토스트', sv2.editor && sv2.text.includes('실패할 저장') && !sv2.stored
    && /예배 노트를 저장하지 못했어요/.test(sv2.toast), JSON.stringify(sv2));
  await ev(`window.__devFail = {}`);
  await ev(`document.querySelector('.worship-note-cancel')?.click()`); await sleep(500);
  // 일부러 낸 실패의 콘솔 줄은 이 검사의 몫이다 — 아래 '콘솔 오류 0'에서 뺀다
  const mine = logs.splice(logsBefore).filter(l => !/\[worship\] 예배 노트 (공유 변경|저장) 실패: Error: dev: note/.test(l));
  logs.push(...mine);
}

// **고치는 중에 공유를 바꿔도 쓰던 글이 그대로다**(2026-09-25 감사 S1·S2). 예전에는 공유가
// 돌려준 note가 MyNote의 효과를 다시 돌려 편집기 글을 저장본으로 되돌리고 편집을 닫았다.
// 되돌리기 검사: MyNote 효과의 `synced.current.key === draftKey` 갈래를 빼면 깨진다.
await ev(`document.querySelector('.worship-note-edit')?.click()`); await sleep(700);
await waitFor(`!!document.querySelector('.worship-note .tiptap')`);
await sleep(300);
// 커서는 **도막 제목이 아니라 문단**에 둔다 — 그냥 focus()하면 첫 제목(잠김)에 앉아 글이 안 들어간다
await ev(`(() => { const t = document.querySelector('.worship-note .tiptap'); if (!t) return;
  const p = [...t.children].find(el => el.tagName === 'P');
  t.focus(); const r = document.createRange(); r.selectNodeContents(p); r.collapse(true);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); })()`);
await sleep(150);
await send('Input.insertText', { text: '공유 중 고친 글' });
await sleep(300);
await ev(`document.querySelectorAll('.worship-note button[aria-pressed]')[1]?.click()`);
await sleep(900);
const shareWhileEdit = await ev(`(() => {
  const rows = JSON.parse(localStorage.getItem('church_worship_v1')).service_notes;
  return { editor: !!document.querySelector('.worship-note .tiptap'),
    text: document.querySelector('.worship-note .tiptap')?.innerText || '',
    shared: rows[0]?.shared_to_sun, storedHasEdit: (rows[0]?.body || '').includes('공유 중 고친 글') };
})()`);
check('고치는 중에 공유를 바꿔도 편집이 닫히지 않고 쓰던 글이 남는다',
  shareWhileEdit.editor === true && shareWhileEdit.text.includes('공유 중 고친 글') && shareWhileEdit.shared === true
  && shareWhileEdit.storedHasEdit === false, JSON.stringify(shareWhileEdit));
// **쓰고 곧바로 나가도 초안이 남는다**(감사 5) — 초안은 1.2초 뒤에 쓰이는데, 그 안에 목록으로
// 나가면 타이머만 치워지고 마지막 글이 사라졌다. 떠날 때 그 자리에서 남긴다.
// 되돌리기 검사: hooks/useNoteDraft.js의 `[key]` 정리 효과(pending을 쓰는 것)를 빼면 깨진다(19차에 MyNote에서 훅으로 옮겼다).
await ev(`(() => { const t = document.querySelector('.worship-note .tiptap'); if (!t) return;
  const p = [...t.children].find(el => el.tagName === 'P' && el.textContent.includes('공유 중 고친 글')) || [...t.children].find(el => el.tagName === 'P');
  t.focus(); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); })()`);
await sleep(150);
await send('Input.insertText', { text: ' 막 친 글' });
await sleep(150);
await ev(`${byText('목록으로')}.click()`); await sleep(700);
await ev(`document.querySelector('.worship-card').click()`); await sleep(1200);
await waitFor(`!!document.querySelector('.worship-note')`);
await sleep(400);
const draftBack = await ev(`(() => ({
  state: document.querySelector('.worship-note .worship-save-state')?.textContent.trim() || '',
  text: document.querySelector('.worship-note .tiptap')?.innerText || '',
}))()`);
check('노트를 쓰고 곧바로 나갔다 돌아와도 막 친 글이 남아 있다',
  draftBack.state === '작성 중인 노트' && draftBack.text.includes('막 친 글'), JSON.stringify(draftBack));
// 뒤 검사들이 보던 모양으로 — 초안을 버리고 공유를 되돌린다
await ev(`document.querySelector('.worship-note-cancel')?.click()`); await sleep(500);
await ev(`document.querySelectorAll('.worship-note button[aria-pressed]')[0]?.click()`); await sleep(900);

// 서비스 계약 — setNoteShared(serviceId, shared)는 **글을 건드리지 않고** 공유만 바꾸고,
// 노트가 없으면 아무것도 만들지 않는다(모임 화면이 같은 함수를 쓴다)
const contract = await ev(`(async () => {
  const m = await import('/src/services/worship.js');
  const back = await m.setNoteShared('s1', true);
  const rows = JSON.parse(localStorage.getItem('church_worship_v1')).service_notes;
  const none = await m.setNoteShared('s2', true);
  return { back, stored: rows.find(r => r.service_id === 's1'), none,
    thumb: m.youtubeThumb('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    thumbBad: m.youtubeThumb('https://vimeo.com/watch?v=dQw4w9WgXcQ') };
})()`, true);
check('setNoteShared는 공유만 바꾸고 글은 그대로 둔다',
  contract.back?.shared_to_sun === true && contract.back?.body.includes('기쁨은')
  && contract.stored?.shared_to_sun === true, JSON.stringify(contract.back));
check('노트가 없는 주보에는 아무것도 만들지 않는다(null)', contract.none === null, JSON.stringify(contract.none));
check('썸네일 주소는 키 없이 만들어진다',
  contract.thumb === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg' && contract.thumbBad === null,
  JSON.stringify([contract.thumb, contract.thumbBad]));

// ── 5) 만들기 → 바로 수정 화면 ──────────────────────────────────────────────
await ev(`${byText('목록으로')}.click()`); await sleep(700);
await ev(`document.querySelector('.worship-new-open').click()`); await sleep(120);
// '뚝 하고 나온다'는 지적(2026-09-03) — 생성기는 §4.2의 등장 토큰을 탄다
const newAnim = await ev(`(() => {
  const el = document.querySelector('.worship-new');
  const cs = getComputedStyle(el);
  return { name: cs.animationName, dur: cs.animationDuration, props: cs.animationTimingFunction };
})()`);
check('새 주보 생성기는 등장 애니메이션을 탄다(뚝 나오지 않는다)',
  newAnim.name !== 'none' && newAnim.name !== '' && parseFloat(newAnim.dur) > 0, JSON.stringify(newAnim));
await sleep(300);
const expectLabel = await ev(`(async () => {
  const m = await import('/src/services/worship.js');
  const v = m.nextSundayDate();
  const [y, mo, d] = v.split('-').map(Number);
  const wd = new Date(y, mo - 1, d).toLocaleDateString('ko-KR', { weekday: 'short' });
  return y + '. ' + mo + '. ' + d + '. (' + wd + ')';
})()`, true);
// 생성기는 **짜임이 있는 카드**다(사용자 지적 2026-09-08 · 375px 스크린샷 "뒤죽박죽으로
// 읽힌다"). 종류는 팝오버 한 칸이 아니라 말씀·성경 리더와 같은 **세그먼트**이고, 칸마다
// 이름표가 앉는다(종류 / 이름 / 날짜 — 사용법 안내가 아니라 칸 이름이다 · §8).
// **되돌리기**: 세그먼트를 팝오버로 되돌리면 `.worship-kind-opt`가 없어 아래가 통째로 깨진다.
const form = await ev(`(() => {
  const box = document.querySelector('.worship-new');
  const ctl = [box.querySelector('.worship-kind-seg'), box.querySelector('.worship-new-date button'),
    box.querySelector('.worship-new-make'), box.querySelector('.worship-new-cancel')];
  const opts = [...box.querySelectorAll('.worship-kind-opt')];
  const bottom = (e) => Math.round(e.getBoundingClientRect().bottom);
  return {
    dateBtn: document.querySelector('.worship-new-date button')?.textContent.trim() || '',
    nativeDate: !!box.querySelector('input[type="date"]'),
    kinds: opts.map(o => o.textContent.trim()),
    // 글자가 상자 밖으로 넘치면(잘리면) scrollWidth가 clientWidth보다 크다
    clipped: opts.filter(o => o.scrollWidth - o.clientWidth > 1).map(o => o.textContent.trim()),
    picked: opts.filter(o => o.getAttribute('aria-pressed') === 'true').map(o => o.dataset.kind),
    labels: [...box.querySelectorAll('.labeled-field > span:first-child')].map(s => s.textContent.trim()),
    nameBox: !!box.querySelector('input[aria-label="예배 이름"]'),
    canMake: !box.querySelector('.worship-new-make').disabled,
    // 한 줄인지는 **컨트롤의 아랫변**으로 본다 — 이름표가 위에 붙는 칸과 안 붙는 버튼이
    // 섞여 있어서 윗변은 원래 다르다(items-end로 아래를 맞춘다)
    rows: new Set(ctl.map(bottom)).size,
    order: ctl.map(e => Math.round(e.getBoundingClientRect().left)),
    cancelGap: Math.round(box.getBoundingClientRect().right
      - box.querySelector('.worship-new-cancel').getBoundingClientRect().right),
    h: Math.round(box.getBoundingClientRect().height),
  };
})()`);
check('날짜는 업무의 날짜 픽커로 고른다(브라우저 기본 date 칸이 아니다)',
  form.nativeDate === false && form.dateBtn === expectLabel, `${form.dateBtn} / ${expectLabel}`);
check('종류는 세그먼트 두 칸이고 라벨이 온전히 보인다(잘리지 않는다)',
  JSON.stringify(form.kinds) === '["주일예배","다른 예배"]' && form.clipped.length === 0,
  `${JSON.stringify(form.kinds)} / 잘림 ${JSON.stringify(form.clipped)}`);
check('주일예배가 기본 — 이름 칸은 다른 예배를 고를 때만 나온다',
  JSON.stringify(form.picked) === '["sunday"]' && form.nameBox === false,
  `${JSON.stringify(form.picked)} / 이름칸 ${form.nameBox}`);
check('칸마다 이름표가 앉는다', JSON.stringify(form.labels) === '["종류","날짜"]', JSON.stringify(form.labels));
check('데스크톱에서는 종류·날짜·만들기·취소가 한 줄이다',
  form.rows === 1 && form.h <= 100, `${form.rows}줄 / ${form.h}px`);
// 상시 도구 줄은 확정 왼쪽 / 나가기 오른쪽(§8) — 만들기가 날짜 바로 옆, 취소는 카드 오른쪽 끝
check('만들기는 날짜 옆이고 취소는 카드 오른쪽 끝이다',
  form.order[1] < form.order[2] && form.order[2] < form.order[3] && form.cancelGap <= 16,
  `${JSON.stringify(form.order)} / 오른쪽 여백 ${form.cancelGap}px`);
check('기본값이 채워져 있어 한 번 눌러 만들 수 있다', form.canMake === true, String(form.canMake));

// 달력에서 다음 달 15일로 옮긴다 — 픽커가 실제로 값을 바꾸는지 보고,
// 뒤의 '발행해도 날짜 전이면 출석이 안 열린다'를 검사할 미래 날짜를 만든다
await ev(`document.querySelector('.worship-new-date button').click()`); await sleep(300);
// **달력은 body로 포털된다**(2026-09-22 · 좁은 화면에서 화면 밖으로 나가던 것을 고치며).
// 트리거(.worship-new-date) 안이 아니라 문서에서 `[data-datepicker]`로 찾는다.
const cal = await ev(`(() => ({ days: document.querySelectorAll('[data-datepicker] .grid-cols-7 button').length }))()`);
check('날짜 픽커가 달력을 편다', cal.days > 28, `${cal.days}칸`);
// 패널이 **카드 밑으로 깔리지 않아야** 한다 — 카드마다 등장 애니메이션(transform)으로
// 쌓임 문맥이 생겨서 절대 위치 패널이 그 아래로 들어갔다(사용자 스크린샷 2026-09-03).
// 패널 rect 안의 점에서 실제로 무엇이 잡히는지를 본다.
const zOrder = await ev(`(() => {
  const panel = document.querySelector('[data-datepicker]');
  if (!panel) return null;
  const r = panel.getBoundingClientRect();
  // 패널과 **겹치는** 카드를 찾아 그 겹친 영역의 가운데를 찍는다 — 패널 아래쪽 빈
  // 자리를 찍으면 z-순서와 무관하게 늘 패널이 잡혀서 검사가 아무것도 못 본다
  const card = [...document.querySelectorAll('.worship-card')].find(c => {
    const b = c.getBoundingClientRect();
    return r.bottom > b.top && r.top < b.bottom && r.right > b.left && r.left < b.right;
  });
  if (!card) return { overlapsCard: false };
  const b = card.getBoundingClientRect();
  const x = Math.round((Math.max(r.left, b.left) + Math.min(r.right, b.right)) / 2);
  const y = Math.round((Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2);
  const el = document.elementFromPoint(x, y);
  return { overlapsCard: true, inPanel: !!el && panel.contains(el),
    onCard: !!el && !!el.closest('.worship-card'), at: [x, y] };
})()`);
check('날짜 픽커 패널이 주보 카드 위로 뜬다',
  !!zOrder && zOrder.overlapsCard === true && zOrder.inPanel === true && zOrder.onCard === false,
  JSON.stringify(zOrder));
await ev(`document.querySelectorAll('[data-datepicker] > div:first-child button')[1].click()`); await sleep(250);
await ev(`[...document.querySelectorAll('[data-datepicker] .grid-cols-7 button')].find(b => b.textContent.trim() === '15').click()`);
await sleep(300);
const afterPick = await ev(`document.querySelector('.worship-new-date button').textContent.trim()`);
check('달력에서 고른 날짜가 그대로 들어간다', /\. 15\. \(/.test(afterPick), afterPick);

// 이벤트성 예배 — 세그먼트의 '다른 예배'를 고를 때만 이름 칸이 나온다
await ev(`[...document.querySelectorAll('.worship-kind-opt')].find(b => b.dataset.kind === 'other').click()`);
await sleep(350);
const otherPick = await ev(`(() => {
  const box = document.querySelector('.worship-new');
  const name = box.querySelector('input[aria-label="예배 이름"]');
  return {
    box: !!name,
    focused: document.activeElement === name,
    blocked: box.querySelector('.worship-new-make').disabled,
    picked: [...box.querySelectorAll('.worship-kind-opt')]
      .filter(o => o.getAttribute('aria-pressed') === 'true').map(o => o.dataset.kind),
    labels: [...box.querySelectorAll('.labeled-field > span:first-child')].map(s => s.textContent.trim()),
    rows: new Set([box.querySelector('.worship-kind-seg'), name, box.querySelector('.worship-new-date button'),
      box.querySelector('.worship-new-make'), box.querySelector('.worship-new-cancel')]
      .map(e => Math.round(e.getBoundingClientRect().bottom))).size,
  };
})()`);
check('다른 예배를 고르면 이름 칸이 나오고, 이름을 적기 전에는 만들 수 없다',
  otherPick.box === true && otherPick.blocked === true && JSON.stringify(otherPick.picked) === '["other"]',
  JSON.stringify(otherPick));
check('이름 칸이 나오면 커서가 그리로 간다', otherPick.focused === true, String(otherPick.focused));
check('이름 칸에도 이름표가 앉고 데스크톱에서는 여전히 한 줄이다',
  JSON.stringify(otherPick.labels) === '["종류","이름","날짜"]' && otherPick.rows === 1,
  `${JSON.stringify(otherPick.labels)} / ${otherPick.rows}줄`);
await ev(typeIn('input[aria-label="예배 이름"]', '성탄절 예배'));
await sleep(200);
await ev(`${byText('만들기')}.click()`); await sleep(1300);
const made = await ev(`(() => ({
  detail: !!document.querySelector('.worship-detail'),
  badge: !!document.querySelector('.worship-draft-badge'),
  toolbar: [...document.querySelectorAll('.worship-detail > div:first-child button')].map(b => b.textContent.trim()),
  titleBox: !!document.querySelector('input[aria-label="설교 제목"]'),
  kind: JSON.parse(localStorage.getItem('church_worship_v1')).services.filter(s => s.kind === '성탄절 예배').length,
  future: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배')?.service_date
    > new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }),
}))()`);
check('이벤트성 예배는 종류 이름을 자유로 적는다', made.kind === 1, String(made.kind));
check('고른 날짜(다음 달 15일)로 만들어진다', made.future === true, String(made.future));
check('만들면 목록이 아니라 그 주보의 수정 화면으로 바로 간다',
  made.detail === true && made.badge === true && made.titleBox === true, JSON.stringify(made));
// 편집 확정(저장·삭제)은 **머리줄 오른쪽**으로 갔고, 도구 줄에는 나가기만 남는다
// (모바일은 화면 아래 고정 줄 · 사용자 결정 2026-09-03)
check("편집 중 도구 줄에는 나가기만 남는다(자동 저장이라 '취소'가 없다)",
  JSON.stringify(made.toolbar) === '["목록으로"]', JSON.stringify(made.toolbar));
const editBar = await ev(`(() => {
  const head = document.querySelector('.worship-detail header');
  const save = document.querySelector('.worship-save');
  const chip = document.querySelector('.worship-detail header .worship-save-state');
  const del = [...document.querySelectorAll('.worship-detail header button')].find(b => b.textContent.trim() === '삭제');
  const bar = document.querySelector('.worship-edit-bar');
  return {
    saveInHead: !!save && !!head && head.contains(save),
    chipInHead: !!chip, delInHead: !!del,
    order: [...document.querySelectorAll('.worship-detail header button')].map(b => b.textContent.trim()),
    barHidden: !!bar && getComputedStyle(bar).display === 'none',
    barFixed: !!bar && getComputedStyle(bar).position === 'fixed',
    chips: document.querySelectorAll('.worship-detail .worship-save-state').length,
  };
})()`);
check('편집 중 저장·삭제·저장 상태 칩이 머리줄 오른쪽에 선다',
  editBar.saveInHead === true && editBar.chipInHead === true && editBar.delInHead === true
  && JSON.stringify(editBar.order) === '["저장","삭제"]', JSON.stringify(editBar));
check('데스크톱에서는 아래 고정 줄이 뜨지 않는다(모바일 것이다)',
  editBar.barHidden === true && editBar.barFixed === true && editBar.chips === 1, JSON.stringify(editBar));

// 삭제 확인은 두 줄이다 — 무엇이 사라지는지 먼저 말하고 신중하라고 덧붙인다
// (사용자 결정 2026-09-03)
await ev(`${byText('삭제')}.click()`); await sleep(400);
const askService = await ev(`document.body.innerText`);
check('주보 삭제 확인은 두 줄로 묻는다',
  askService.includes('이 주보를 삭제할까요?') && askService.includes('모든 내용이 같이 사라지니 신중하게 선택해주세요'),
  askService.includes('이 주보를 삭제할까요?') ? '두 번째 줄 없음' : '첫 줄 없음');
// M26 꾹 눌러 확정(사용자 결정 2026-10-28 · PITFALLS 79-b) — 확정 버튼은 누르고 있는 동안 막대가 차고, 일찍 떼면
// 아무 일도 없이 막대가 돌아간다. 끝까지 누르면 지워지므로(뒤 검사가 이 주보를 쓴다) 반쯤에서 뗀다.
// 막대는 브라우저 애니메이션(WAAPI)이다 — rAF로 칠하면 화면이 바쁠 때 끊겼다(사용자 지적 2026-10-28).
// **되돌리기**: worshipDetail의 `hold`를 빼면 글이 '삭제'라서, HoldButton의 stop을 비우면 떼도 차 있어서, rAF 칠하기로 돌리면 waapi 0이라 깨진다.
{
  const hb = await ev(`(() => { const b = document.querySelector('[data-hold-confirm]'); if (!b) return null;
    const r = b.getBoundingClientRect(); return { label: b.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  let mid = null, after = null;
  if (hb) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hb.x, y: hb.y, button: 'left', clickCount: 1 });
    await sleep(600);
    mid = await ev(`(() => { const f = document.querySelector('[data-hold-confirm] > span'); return { a: new DOMMatrix(getComputedStyle(f).transform).a, waapi: f.getAnimations().length }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hb.x, y: hb.y, button: 'left', clickCount: 1 });
    await sleep(500);
    after = await ev(`(() => { const f = document.querySelector('[data-hold-confirm] > span');
      return { fill: f ? new DOMMatrix(getComputedStyle(f).transform).a : null, ask: document.body.innerText.includes('이 주보를 삭제할까요?') }; })()`);
  }
  check('M26: 주보 삭제 확정은 꾹 눌러야 한다 — 누르는 동안 차고, 일찍 떼면 그대로 돌아간다',
    hb?.label === '꾹 눌러 삭제' && mid?.a > 0.25 && mid?.a < 0.9 && mid?.waapi === 1 && after?.fill === 0 && after?.ask === true,
    JSON.stringify({ hb, mid, after }));
}
await ev(`(() => {
  const b = [...document.body.querySelectorAll('button')].filter(x => x.textContent.trim() === '취소');
  b[b.length - 1].click();
})()`);
await sleep(300);

// ── 6) 말씀 — 구절은 범위로 고르고, 저장은 저절로 ──────────────────────────
await ev(typeIn('input[aria-label="설교 제목"]', '다시 세우시는 손'));
await sleep(1700);
const autoSaved = await ev(`(() => {
  const el = document.querySelector('.worship-save-state');
  return {
    title: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').title,
    state: el?.textContent.trim() || '',
    bg: el ? getComputedStyle(el).backgroundColor : '',
    green: ${tokenColor('--app-tag-green')},
  };
})()`);
check('편집 중에는 누르지 않아도 저장된다', autoSaved.title === '다시 세우시는 손', String(autoSaved.title));
check("저장 상태가 머리 쪽에 보인다 — 발행 전이면 '임시 저장되었어요'",
  autoSaved.state === '임시 저장되었어요', autoSaved.state);
check('저장 라벨은 연한 초록 칩이다', autoSaved.bg === autoSaved.green, `${autoSaved.bg} / ${autoSaved.green}`);

// 본문 선택은 전부 우리 부품이다 — 네이티브 select도, 글자로 적는 칸도 없다
check('본문 선택에 네이티브 select가 없다',
  (await ev(`!document.querySelector('input[aria-label="본문 구절"]')
    && document.querySelectorAll('.worship-passage-pick select').length === 0
    && !!document.querySelector('input[aria-label="본문 선택"]')`)) === true);

// 칸 이름이 붙어 있다 — 자리 글만 있으면 '흔들리지 않는 기쁨'이 무엇의 예시인지
// 알 수 없었다(사용자 지적 2026-09-02)
const fields = await ev(`(() => {
  const box = document.querySelector('.worship-word-edit');
  return {
    labels: [...box.querySelectorAll('.worship-field-label')].map(l => l.textContent.trim()),
    // 데스크톱은 두 칸 grid, 모바일은 한 칸(세로 스택)
    cols: getComputedStyle(box).gridTemplateColumns.split(' ').length,
  };
})()`);
// 큐시트 세 칸이 말씀 탭 마지막 줄로 들어왔다(0053 · 2026-09-07)
check('말씀 편집 칸에 이름이 붙는다 — 설교 제목 · 설교자 · 본문 구절 · 큐시트',
  JSON.stringify(fields.labels) === '["설교 제목","설교자","본문 구절","큐시트 링크","큐시트 제목"]',
  JSON.stringify(fields.labels));
check('데스크톱에서는 두 칸 grid로 선다', fields.cols === 2, `${fields.cols}칸`);

// 책 칸의 화살표는 눌리는 버튼이다 — 장·절 화살표는 눌리는데 이것만 장식이었다
// (사용자 지적 2026-09-02 "화살표가 동작하지 않는다"). el.click()으로는 재현되지
// 않는다 — onMouseDown으로 듣기 때문에 실제 마우스처럼 mousedown을 보낸다(§6-0).
await ev(`(() => {
  const a = document.querySelector('.worship-book-arrow');
  const r = a.getBoundingClientRect();
  for (const t of ['mousedown', 'mouseup', 'click']) a.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: r.x + 4, clientY: r.y + 4 }));
})()`);
await sleep(400);
const arrowOpen = await ev(`document.querySelectorAll('.worship-book-list button').length`);
check('책 칸의 화살표를 누르면 책 목록이 열린다', arrowOpen > 0, `${arrowOpen}권`);
await ev(clickAway); await sleep(250);

// 약칭으로도 걸린다 — '엡'은 에베소서의 약칭이고 이름에는 그 글자가 없다
await ev(typeBook('엡')); await sleep(400);
const abbrHit = await ev(`(() => ({
  n: document.querySelectorAll('.worship-book-list button').length,
  first: ${firstBook}?.textContent.trim() || '',
}))()`);
check('책 이름을 치면 자동완성이 뜨고 약칭도 걸린다',
  abbrHit.n === 1 && abbrHit.first === '에베소서', JSON.stringify(abbrHit));

await ev(typeBook('이사야')); await sleep(400);
await ev(`${firstBook}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await sleep(900);
await ev(openNum('시작 장')); await sleep(300);
await ev(pickNum(32)); await sleep(500);
await ev(openNum('시작 절')); await sleep(300);
await ev(pickNum(9)); await sleep(400);
await ev(openNum('끝 절')); await sleep(300);
await ev(pickNum(20)); await sleep(1700);
const picked = await ev(`(() => ({
  ref: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').passage_ref,
  verses: document.querySelectorAll('.worship-verse').length,
  labels: [...document.querySelectorAll('.worship-num')].map(b => b.textContent.trim()),
}))()`);
check('고른 범위가 지금까지와 같은 구절 문자열로 저장된다', picked.ref === '이사야 32:9-20', String(picked.ref));
check('편집 중에도 고른 범위의 본문이 아래에 펼쳐진다', picked.verses === 12, `${picked.verses}절`);
check('고른 장·절이 칸에 그대로 선다',
  JSON.stringify(picked.labels) === '["32장","9절","32장","20절"]', JSON.stringify(picked.labels));

// 칸이 열 폭을 남기지 않는다 — 예전에는 폭 고정 칸들이 왼쪽 1/3에만 몰려 있었다
// (오른쪽에 남는 것은 '까지' 글자만큼이다)
const spread = await ev(`(() => {
  const box = document.querySelector('.worship-passage-pick');
  const b = box.getBoundingClientRect();
  const kids = [...box.children].map(k => k.getBoundingClientRect());
  return { w: Math.round(b.width), n: document.querySelectorAll('.worship-num').length, kids: kids.length,
    left: Math.round(Math.min(...kids.map(k => k.left)) - b.left),
    right: Math.round(b.right - Math.max(...kids.map(k => k.right))),
    rows: new Set(kids.map(k => Math.round(k.top))).size };
})()`);
check('본문 선택 칸이 열 폭을 채운다(데스크톱 한 줄 · 오른쪽에 빈 자리가 남지 않는다)',
  spread.n === 4 && spread.kids === 3 && spread.rows === 1 && spread.left <= 2 && spread.right <= 2,
  JSON.stringify(spread));

// 장·절 팝오버는 body 포털이라 어디에 있든 잘리지 않는다(§6-1)
await ev(openNum('끝 장')); await sleep(350);
await waitFor(`!!document.querySelector('.worship-num-pop')`, 4000);
const pop = await ev(`(() => {
  const p = document.querySelector('.worship-num-pop');
  if (!p) return { inBody: false, first: '', fits: false };
  const r = p.getBoundingClientRect();
  return {
    inBody: p.parentElement === document.body,
    first: p.querySelector('button').textContent.trim(),
    fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
  };
})()`);
check('끝은 시작보다 앞설 수 없다', pop.first === '32', `끝 장 첫 항목 ${pop.first}`);
check('장·절 팝오버는 body 포털이고 화면 안에 들어온다',
  pop.inBody === true && pop.fits === true, JSON.stringify(pop));
await ev(clickAway); await sleep(300);

// 처음 열 때 자리가 튀지 않는다 — 자리는 두 번 잡힌다(누를 때 추정 높이 · 그려진 뒤
// 실제 높이). 화면을 낮춰 그 둘이 갈리는 자리를 만들고, 열자마자 rAF 프레임마다 top을
// 본다. **보이는 프레임의 top은 전부 같아야** 한다(추정 자리가 한 프레임도 그려지면 안 된다).
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 420, deviceScaleFactor: 1, mobile: false });
await sleep(700);
const jump = await ev(`(async () => {
  window.scrollTo(0, 0);
  const btn = document.querySelector('button[aria-label="끝 절"]');
  const anchor = btn.getBoundingClientRect();
  btn.click();
  const frames = [];
  for (let i = 0; i < 8; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const p = document.querySelector('.worship-num-pop');
    if (!p) { frames.push(null); continue; }
    const cs = getComputedStyle(p);
    frames.push({ top: cs.top, vis: cs.visibility, h: p.offsetHeight });
  }
  const shown = frames.filter(f => f && f.vis !== 'hidden');
  return { tops: [...new Set(shown.map(f => f.top))], shown: shown.length,
    h: frames[frames.length - 1]?.h, gap: Math.round(innerHeight - anchor.bottom), est: 210 };
})()`, true);
check('피커는 처음 열릴 때도 제자리에서 나타난다(위에서 떨어지지 않는다)',
  jump.tops.length === 1 && jump.shown >= 5, JSON.stringify(jump));
check('추정 높이와 실제 높이가 실제로 갈리는 자리에서 쟀다',
  jump.h < 210 && jump.gap < 210 + 8, JSON.stringify(jump));
await ev(clickAway); await sleep(250);
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(500);

await ev(typeIn('input[aria-label="설교자"]', '임성빈 전도사님')); await sleep(300);
const holders = await ev(`(() => ({
  preacher: document.querySelector('input[aria-label="설교자"]').placeholder,
  ok: !!document.querySelector('input[aria-label="설교 제목"]'),
}))()`);
check('설교자 자리 글은 임성빈 전도사님', holders.preacher.includes('임성빈 전도사님'), holders.preacher);

// ── 7) 담당자 — 이름 칸 하나로 명단 고르기와 자유 이름 ──────────────────────
await tabClick('담당자'); await sleep(250);
check("'명단에서 고르기' 별도 칸이 없다",
  (await ev(`!document.querySelector('select[aria-label="명단에서 고르기"]')`)) === true);

await ev(`${byText('담당자 추가')}.click()`); await sleep(300);
await ev(typeIn('input[aria-label="역할"]', '광고'));
await ev(typeIn('input[aria-label="이름"]', '조해'));
await sleep(400);
const sugg = await ev(`(() => ({
  n: document.querySelectorAll('.worship-person-list button').length,
  first: document.querySelector('.worship-person-list button')?.innerText.trim() || '',
  avatar: !!document.querySelector('.worship-person-list button span'),
}))()`);
check('이름을 치면 명단 자동완성이 뜬다(사진 원 + 이름)',
  sugg.n === 1 && sugg.first.includes('조해리') && sugg.avatar === true, JSON.stringify(sugg));
await ev(`document.querySelector('.worship-person-list button').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await sleep(1700);
const rolePicked = await ev(`JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').roles`);
check('목록에서 고르면 명단 사람이 연결된다',
  rolePicked.length === 1 && rolePicked[0].personId === 'p7' && rolePicked[0].name === '조해리' && rolePicked[0].role === '광고',
  JSON.stringify(rolePicked));

await ev(`${byText('담당자 추가')}.click()`); await sleep(300);
await ev(`(() => {
  const rows = document.querySelectorAll('.worship-role-edit');
  const last = rows[rows.length - 1];
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  set(last.querySelector('input[aria-label="역할"]'), '특송');
  set(last.querySelector('input[aria-label="이름"]'), '한상록 강사님');
})()`);
await sleep(1700);
const freeName = await ev(`JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').roles`);
check('명단에 없는 이름은 글자 그대로 남는다',
  freeName.length === 2 && freeName[1].name === '한상록 강사님' && !freeName[1].personId, JSON.stringify(freeName));

// 방향키·Enter로도 고른다
await ev(`${byText('담당자 추가')}.click()`); await sleep(300);
await ev(`(() => {
  const rows = document.querySelectorAll('.worship-role-edit');
  const el = rows[rows.length - 1].querySelector('input[aria-label="이름"]');
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '김승');
  el.dispatchEvent(new Event('input', { bubbles: true }));
})()`);
await sleep(400);
await ev(`(() => {
  const rows = document.querySelectorAll('.worship-role-edit');
  const el = rows[rows.length - 1].querySelector('input[aria-label="이름"]');
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
})()`);
await sleep(1700);
const byKey = await ev(`JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').roles`);
check('방향키·Enter로도 고를 수 있다',
  byKey.length === 3 && byKey[2].personId === 'p3' && byKey[2].name === '김승찬', JSON.stringify(byKey.slice(2)));

// 줄 목록 한 벌(worshipEdit useRowList · 19차) — 줄을 옮기면 저장된 순서가 바뀌고 **입력칸이 그 줄을 따라간다**
// (열쇠가 자리 번호가 아니라 줄이다 — 자리 번호면 쓰던 칸의 커서·조합이 옆 줄로 넘어간다).
// **되돌리기**: useRowList의 move를 `onChange(rows)`로 바꾸면 순서가, keys를 자리 번호로 바꾸면 따라가기가 깨진다.
await ev(`(() => {
  const row = document.querySelectorAll('.worship-role-edit')[0];
  row.querySelector('input[aria-label="역할"]').dataset.mark = 'first';
  row.querySelector('button[aria-label="담당자 아래로"]').click();
})()`);
await sleep(1700);
const movedRow = await ev(`(() => ({
  order: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').roles.map(r => r.role),
  at: [...document.querySelectorAll('.worship-role-edit')].findIndex(r => r.querySelector('input[aria-label="역할"]').dataset.mark === 'first'),
}))()`);
check('담당자 줄을 아래로 옮기면 저장 순서가 바뀌고 그 줄의 입력칸이 따라간다(useRowList)',
  JSON.stringify(movedRow.order) === JSON.stringify(['특송', '광고', '']) && movedRow.at === 1, JSON.stringify(movedRow));
// 뒤 검사들이 보던 순서로 되돌린다
await ev(`document.querySelectorAll('.worship-role-edit')[1].querySelector('button[aria-label="담당자 위로"]').click()`);
await sleep(1700);

// 삭제 확인은 **무엇을 지우는지**를 말한다 — '이 담당자 줄을'이 아니라 '이 담당자를'
// (사용자 결정 2026-09-03). 조사는 이름에 맞춘다(담당자를 · 찬양을 · 광고를).
await ev(`document.querySelector('button[aria-label="담당자 삭제"]').click()`); await sleep(400);
const askRole = await ev(`document.body.innerText.includes('이 담당자를 삭제할까요?')`);
check("담당자 삭제 확인은 '이 담당자를 삭제할까요?'", askRole === true, String(askRole));
await ev(`(() => {
  const b = [...document.body.querySelectorAll('button')].filter(x => x.textContent.trim() === '취소');
  b[b.length - 1].click();
})()`);
await sleep(300);

// ── 7-b) 찬양 — 유튜브 재생목록에서 가져오기 ────────────────────────────────
// 게스트·로컬 vite에는 /api/yt가 없다. 그때 화면이 하는 일은 **토스트 한 줄**이고
// 콘솔에 오류를 남기지 않는다(고장이 아니라 환경이다 — worship.js의 quiet).
await tabClick('찬양'); await sleep(300);
const songImport = await ev(`(() => ({
  box: !!document.querySelector('input[aria-label="유튜브 재생목록 주소"]'),
  btn: document.querySelector('.worship-song-pull')?.textContent.trim() || '',
  blocked: document.querySelector('.worship-song-pull')?.disabled,
}))()`);
check('찬양 편집에 유튜브 재생목록 가져오기 칸이 있다(빈 칸이면 눌리지 않는다)',
  songImport.box === true && songImport.btn.includes('유튜브 재생목록에서 가져오기') && songImport.blocked === true,
  JSON.stringify(songImport));

await ev(typeIn('input[aria-label="유튜브 재생목록 주소"]', 'https://vimeo.com/playlist?list=PLnotyoutube1234'));
await sleep(250);
await ev(`document.querySelector('.worship-song-pull').click()`); await sleep(600);
const badUrl = await ev(`document.querySelector('[role="status"]')?.innerText.trim() || ''`);
// 실패 문구는 **무엇을 못 했는지 + 왜**가 같이 있어야 한다(사용자 지시 2026-09-03)
check('유튜브가 아닌 주소를 붙이면 무엇을 못 했는지와 이유를 같이 말한다',
  badUrl.includes('재생목록을 가져오지 못했어요') && badUrl.includes('유튜브 재생목록 링크가 아니에요'), badUrl);

await ev(typeIn('input[aria-label="유튜브 재생목록 주소"]', 'https://www.youtube.com/playlist?list=PLl2Yb-KJTF0Zq'));
await sleep(250);
await ev(`document.querySelector('.worship-song-pull').click()`); await sleep(900);
const noApi = await ev(`(() => ({
  toast: document.querySelector('[role="status"]')?.innerText.trim() || '',
  songs: (JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').songs || []).length,
}))()`);
check('가져올 수 없는 환경이면 그 이유를 말한다(게스트 모드)',
  noApi.toast.includes('재생목록을 가져오지 못했어요') && noApi.toast.includes('게스트 모드')
  && noApi.songs === 0, JSON.stringify(noApi));

// 받침이 있는 이름에는 '을'이 붙는다(errorText의 objectParticle 한 벌을 쓴다)
await ev(`${byText('찬양 추가')}.click()`); await sleep(350);

// ★ 가져오는 중 뼈대 줄 = 실제 찬양 줄 높이(19차 2026-10-07 · 사용자 허락) — 한 줄짜리 뼈대(51px)였을 때 폰에서는
// 실제 줄이 두 줄(제목 / 링크 · 약 94px)이라 곡이 들어오는 순간 목록이 줄마다 43px씩 뛰었다.
// 게스트의 가져오기는 곧바로 실패해서 뼈대가 한 순간만 선다 — 누르기 전에 MutationObserver를 심어 꽂히는 그 순간 잰다.
// **되돌리기**: worshipEdit SongsEdit의 뼈대 줄을 `[번호][썸네일][h-30 막대]` 한 줄로 되돌리면 375에서 깨진다.
const songBones = [];
for (const w of [375, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 });
  await sleep(400);
  songBones.push([w, await ev(`(async () => {
    const real = document.querySelector('.worship-song-row')?.getBoundingClientRect().height ?? null;
    let bone = null;
    const ob = new MutationObserver(() => {
      const li = document.querySelector('.worship-song-loading li');
      if (li && bone === null) bone = li.getBoundingClientRect().height;
    });
    ob.observe(document.body, { childList: true, subtree: true });
    document.querySelector('.worship-song-pull').click();
    await new Promise(r => setTimeout(r, 400));
    ob.disconnect();
    return { real, bone };
  })()`, true)]);
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(300);
check('★ 찬양 가져오는 중 뼈대 줄이 실제 찬양 줄과 같은 높이다(375 두 줄 · 1440 한 줄 · ±2px)',
  songBones.every(([, v]) => v.real !== null && v.bone !== null && Math.abs(v.real - v.bone) <= 2) && songBones[0][1].real > 80,
  JSON.stringify(songBones));

await ev(`document.querySelector('button[aria-label="찬양 삭제"]').click()`); await sleep(400);
const askSong = await ev(`document.body.innerText.includes('이 찬양을 삭제할까요?')`);
check("확인 문구의 조사는 이름에 맞춘다 — '이 찬양을 삭제할까요?'", askSong === true, String(askSong));
await ev(`(() => {
  const b = [...document.body.querySelectorAll('button')].filter(x => x.textContent.trim() === '삭제');
  b[b.length - 1].click();
})()`);
await sleep(700);
check('확인을 누르면 그 줄이 지워진다',
  (await ev(`document.querySelectorAll('.worship-song-row').length`)) === 0);

// ── 7-c) 찬양 — 고정 팀명 + 인도자 (0044 · 사용자 결정 2026-09-05) ──────────
// 팀 이름은 못 고치는 글자(상수)이고, 주보마다 바뀌는 것은 인도자 하나다.
// 인도자 칸은 **담당자 줄과 같은 부품**이라 명단 자동완성이 그대로 붙는다.
const praiseEdit = await ev(`(() => {
  const box = document.querySelector('.worship-praise-edit');
  if (!box) return null;
  return {
    team: box.querySelector('.worship-praise-team')?.textContent.trim() || '',
    teamEditable: !!box.querySelector('.worship-praise-team input, .worship-praise-team textarea'),
    label: box.innerText,
    field: !!box.querySelector('input[aria-label="이름"]'),
    aboveImport: (() => {
      const imp = document.querySelector('.worship-song-import');
      return !!imp && box.getBoundingClientRect().bottom <= imp.getBoundingClientRect().top;
    })(),
  };
})()`);
check('찬양 편집 머리에 고정 팀명과 인도자 칸이 있다(팀 이름은 고칠 수 없다)',
  !!praiseEdit && praiseEdit.team === 'Re:born 워십' && praiseEdit.teamEditable === false
  && praiseEdit.label.includes('인도자') && praiseEdit.field === true && praiseEdit.aboveImport === true,
  JSON.stringify(praiseEdit));

await ev(typeIn('.worship-praise-edit input[aria-label="이름"]', '김승'));
await sleep(400);
// 목록은 body 포털이다(PersonNameInput · HANDOFF §8) — 인도자 칸 안이 아니라 **문서에서** 찾되,
// 인도자 칸의 왼쪽 끝에 붙어 선 판을 고른다(다른 칸의 목록이 열려 있어도 헷갈리지 않게).
const PRAISE_LIST = `(() => { const f = document.querySelector('.worship-praise-edit .worship-person');
  if (!f) return null; const x = f.getBoundingClientRect().left;
  return [...document.querySelectorAll('.worship-person-list')].find(l => Math.abs(l.getBoundingClientRect().left - x) < 2) || null; })()`;
const praiseSugg = await ev(`(() => { const l = ${PRAISE_LIST}; return {
  n: l ? l.querySelectorAll('button').length : 0,
  first: l?.querySelector('button')?.innerText.trim() || '',
  portal: !!l && l.parentElement === document.body,
}; })()`);
check('인도자 칸도 담당자와 같은 명단 자동완성을 쓴다',
  praiseSugg.n === 1 && praiseSugg.first.includes('김승찬') && praiseSugg.portal === true, JSON.stringify(praiseSugg));
await ev(`${PRAISE_LIST}?.querySelector('button')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await sleep(1700);
const praiseSaved = await ev(`(() => {
  const row = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배');
  return { leader: row.praise_leader, songs: (row.songs || []).length,
    avatar: !!document.querySelector('.worship-praise-edit .worship-person span[class*="w-5"]') };
})()`);
// 저장되는 것은 **이름 글자**다(0044는 text 칸) — 담당자처럼 personId를 따로 두지 않는다
check('인도자를 고르면 그 이름이 주보에 저절로 저장된다',
  praiseSaved.leader === '김승찬' && praiseSaved.songs === 0, JSON.stringify(praiseSaved));

// ── 7-d) 송폼 — 주보에 붙는 파일 (0047 · 0047) ──────────
// 저장 자리(files.service_id)와 드라이브 길은 업무 첨부와 한 벌이다 — 그쪽은
// tests/drivesync.mjs가 소스로 본다. 여기서 보는 것은 **화면**이다: 수정 화면에
// 올리기 버튼이 서고, 고른 파일이 바로 줄로 들어오고, 지울 때 제 이름을 부른다.
const formEdit = await ev(`(() => {
  const sec = document.querySelector('.worship-songforms');
  if (!sec) return null;
  return {
    text: sec.innerText.replace(/\\s+/g, ' ').trim(),
    add: sec.querySelector('.worship-songform-add')?.textContent.trim() || '',
    input: !!sec.querySelector('input[type=file]'),
    rows: sec.querySelectorAll('.worship-songform-row').length,
    belowSongs: (() => {
      const add = document.querySelector('.worship-add-card');   // '찬양 추가' 점선 카드
      return !!add && sec.getBoundingClientRect().top >= add.getBoundingClientRect().bottom - 1;
    })(),
  };
})()`);
check('수정 화면 찬양 탭 아래에 송폼 올리기 버튼이 선다',
  !!formEdit && formEdit.add === '파일 올리기' && formEdit.input === true
  && formEdit.rows === 0 && formEdit.belowSongs === true, JSON.stringify(formEdit));
// 붙은 파일이 없어도 **안내 줄을 두지 않는다**(§8) — 라벨과 버튼이 전부다
check('붙은 파일이 없어도 사용법 안내 줄이 붙지 않는다',
  formEdit.text === '송폼 파일 올리기', JSON.stringify(formEdit.text));

// 파일을 고른다. 게스트에는 드라이브가 없어 행만 localStorage에 남는다.
await ev(`(() => {
  const el = document.querySelector('.worship-songforms input[type=file]');
  const dt = new DataTransfer();
  dt.items.add(new File(['%PDF-1.4 song form'], '성탄절 송폼.pdf', { type: 'application/pdf' }));
  el.files = dt.files;
  el.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
await sleep(900);
const formAdded = await ev(`(() => {
  const rows = [...document.querySelectorAll('.worship-songform-row')];
  const g = JSON.parse(localStorage.getItem('church_worship_v1'));
  const svc = g.services.find(s => s.kind === '성탄절 예배');
  return {
    rows: rows.length,
    name: rows[0]?.querySelector('.worship-songform-name')?.textContent.trim() || '',
    del: !!rows[0]?.querySelector('button[aria-label$="삭제"]'),
    stored: (g.files || []).filter(f => f.service_id === svc.id).map(f => f.name),
    // 업무 축(card_id)으로 새지 않는다 — files 한 표를 둘이 나눠 쓴다(0047 배타 CHECK)
    cardAxis: (g.files || []).some(f => f.card_id),
  };
})()`);
check('고른 파일이 바로 줄로 들어오고 주보 축(service_id)으로 저장된다',
  formAdded.rows === 1 && formAdded.name === '성탄절 송폼.pdf'
  && JSON.stringify(formAdded.stored) === '["성탄절 송폼.pdf"]' && formAdded.cardAxis === false,
  JSON.stringify(formAdded));
check('수정 화면에서는 그 줄에 삭제가 붙는다', formAdded.del === true, JSON.stringify(formAdded));

// 삭제 확인 문구 — 담당자·찬양·광고와 같은 톤이다('이 OO을(를) 삭제할까요?')
await ev(`document.querySelector('.worship-songform-row button[aria-label$="삭제"]').click()`);
await sleep(400);
const askForm = await ev(`document.body.innerText.includes('이 송폼을 삭제할까요?')`);
check("확인 문구는 '이 송폼을 삭제할까요?'", askForm === true, String(askForm));
// 확인창은 body 포털이라(§6-1) 문구를 짚어 그 안의 '삭제'를 누른다
await ev(`(() => {
  const p = [...document.querySelectorAll('p')].find(x => x.textContent.trim() === '이 송폼을 삭제할까요?');
  [...p.parentElement.querySelectorAll('button')].pop().click();
})()`);
await sleep(700);
const formGone = await ev(`(() => {
  const g = JSON.parse(localStorage.getItem('church_worship_v1'));
  const svc = g.services.find(s => s.kind === '성탄절 예배');
  return { rows: document.querySelectorAll('.worship-songform-row').length,
    stored: (g.files || []).filter(f => f.service_id === svc.id).length };
})()`);
check('지우면 화면에서도 저장 자리에서도 사라진다',
  formGone.rows === 0 && formGone.stored === 0, JSON.stringify(formGone));

// ── 7-e) 큐시트 파일 — 링크 옆에 파일도 (0054 · 사용자 요구 2026-09-08) ────
// 큐시트는 이제 **링크로도 파일로도** 붙는다. 저장 자리는 송폼과 같은 files 표이고
// 갈래만 `kind='cuesheet'`다(0054) — 업로드 길은 그대로 하나다(§6-29-u).
// 여기서 보는 것은 화면이다: 수정 화면 말씀 탭에 고르기 버튼이 서고, 고른 파일이
// 큐시트 갈래로 담기고, 좁은 화면에서 링크 두 칸과 파일 줄이 어긋나지 않는지.
await tabClick('말씀'); await sleep(400);
const cueEdit = await ev(`(() => {
  const box = document.querySelector('.worship-cue-edit');
  if (!box) return null;
  const sec = box.querySelector('.worship-cue-files');
  return {
    label: box.querySelector('.worship-cue-label')?.textContent.trim() || '',
    add: sec?.querySelector('.worship-cue-file-add')?.textContent.trim() || '',
    accept: sec?.querySelector('input[type=file]')?.getAttribute('accept') || '',
    rows: box.querySelectorAll('.worship-cue-file-row').length,
    // 링크 두 칸 **아래**에 파일 줄이 선다
    below: (() => {
      const last = [...box.querySelectorAll('.worship-cue-fields > .worship-field')].pop();
      return !!sec && !!last && sec.getBoundingClientRect().top >= last.getBoundingClientRect().bottom - 1;
    })(),
    // 라벨과 버튼 말고는 아무 줄도 없다(§8 안내 줄 금지)
    text: sec ? sec.innerText.replace(/\\s+/g, ' ').trim() : '',
  };
})()`);
check('수정 화면 말씀 탭에 큐시트 파일 고르기 버튼이 선다',
  !!cueEdit && cueEdit.label === '큐시트' && cueEdit.add === '파일 올리기'
  && cueEdit.rows === 0 && cueEdit.below === true, JSON.stringify(cueEdit));
check('큐시트 파일 칸은 PDF·사진뿐 아니라 문서도 받는다',
  cueEdit.accept.includes('.pdf') && cueEdit.accept.includes('image/*')
  && cueEdit.accept.includes('.docx') && cueEdit.accept.includes('.pptx'), cueEdit.accept);
check('붙은 큐시트 파일이 없어도 사용법 안내 줄이 붙지 않는다',
  cueEdit.text === '파일 파일 올리기', JSON.stringify(cueEdit.text));

// 고른다 — 게스트에는 드라이브가 없어 행만 localStorage에 남는다.
// **되돌리기**: uploadServiceFile에 kind를 안 실으면 이 파일이 송폼으로 저장되어 아래가 깨진다.
await ev(`(() => {
  const el = document.querySelector('.worship-cue-files input[type=file]');
  const dt = new DataTransfer();
  dt.items.add(new File(['%PDF-1.4 cue sheet'], '성탄절 큐시트.pdf', { type: 'application/pdf' }));
  el.files = dt.files;
  el.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
await sleep(900);
const cueAdded = await ev(`(() => {
  const g = JSON.parse(localStorage.getItem('church_worship_v1'));
  const svc = g.services.find(s => s.kind === '성탄절 예배');
  const mine = (g.files || []).filter(f => f.service_id === svc.id);
  return {
    rows: document.querySelectorAll('.worship-cue-file-row').length,
    name: document.querySelector('.worship-cue-file-name')?.textContent.trim() || '',
    del: !!document.querySelector('.worship-cue-file-row button[aria-label$="삭제"]'),
    stored: mine.map(f => [f.name, f.kind || null]),
    // 찬양 탭의 송폼 줄에는 안 선다 — 갈래가 갈랐다
    songforms: (() => { const sec = document.querySelector('.worship-songforms'); return sec ? sec.querySelectorAll('.worship-songform-row').length : -1; })(),
  };
})()`);
check('고른 큐시트 파일이 files 행에 service_id + kind:cuesheet로 담긴다',
  cueAdded.rows === 1 && cueAdded.name === '성탄절 큐시트.pdf'
  && JSON.stringify(cueAdded.stored) === '[["성탄절 큐시트.pdf","cuesheet"]]'
  && cueAdded.del === true, JSON.stringify(cueAdded));

// 375·414·768·1440 — 링크 두 칸은 **같은 폭**이고, 좁으면 한 열로 쌓이고 파일 줄이 그 아래다.
// 고아 줄도 없다(§6-9-z). **되돌리기**: '큐시트 링크' Field에 wide를 되돌리면 1440에서 두 칸 폭이 갈린다.
const CUE_FIT = `(() => {
  const box = document.querySelector('.worship-cue-edit');
  const grid = box && box.querySelector('.worship-cue-fields');
  if (!grid) return null;
  const fields = [...grid.querySelectorAll(':scope > .worship-field')];
  const head = box.querySelector('.worship-cue-files > div');
  const lines = new Map();
  for (const k of (head ? head.children : [])) {
    const r = k.getBoundingClientRect();
    if (r.width <= 0) continue;
    const key = Math.round((r.top + r.bottom) / 16);
    lines.set(key, (lines.get(key) || 0) + 1);
  }
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cols: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
    widths: fields.map(f => Math.round(f.getBoundingClientRect().width)),
    // 칸 안의 input이 제 열 폭을 꽉 채우는가
    gaps: fields.map(f => Math.round(f.getBoundingClientRect().width - f.querySelector('input').getBoundingClientRect().width)),
    rows: new Set(fields.map(f => Math.round(f.getBoundingClientRect().top))).size,
    headLines: [...lines.values()],
  };
})()`;
const cueFit = [];
for (const width of [375, 414, 768, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(420);
  cueFit.push([width, await ev(CUE_FIT)]);
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(420);
const cueFitBad = cueFit.filter(([w, r]) => !r
  || r.overflow > 0                                        // 가로로 넘치지 않는다
  || r.gaps.some(g => g > 1)                               // 칸이 열 폭을 다 쓴다
  || Math.abs(r.widths[0] - r.widths[1]) > 1               // 링크·제목이 같은 폭이다
  || r.cols !== (w < 640 ? 1 : 2)                          // 좁으면 한 열, 넓으면 두 열
  || r.rows !== (w < 640 ? 2 : 1)
  || r.headLines.some(n => n < 2));                        // 파일 줄 머리에 고아가 없다
check('큐시트 링크·제목 칸이 375·414·768·1440에서 열 폭을 꽉 채우고 고아 줄이 없다',
  cueFitBad.length === 0, JSON.stringify(cueFitBad.length ? cueFitBad : cueFit));

// 광고 자리 글
await tabClick('광고'); await sleep(250);
await ev(`${byText('광고 추가')}.click()`); await sleep(300);
const noticeHolders = await ev(`(() => ({
  title: document.querySelector('input[aria-label="광고 제목"]').placeholder,
  body: document.querySelector('textarea[aria-label="광고 내용"]').placeholder,
}))()`);
check('광고 자리 글은 겨울 수련회 · 1월 20일',
  noticeHolders.title.includes('겨울 수련회 신청') && noticeHolders.body.includes('1월 20일까지 숲지기에게 신청해주세요'),
  JSON.stringify(noticeHolders));

// ── 8) 저장 · 발행 ──────────────────────────────────────────────────────────
await ev(`${byText('저장')}.click()`); await sleep(1000);
const saved = await ev(`(() => {
  const row = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배');
  return { title: row.title, ref: row.passage_ref,
    editBtn: !!document.querySelector('.worship-edit-open'),
    toolbar: [...document.querySelectorAll('.worship-detail > div:first-child button')].map(b => b.textContent.trim()),
    shown: [...document.querySelectorAll('.worship-role-row')].map(x => x.innerText.replace(/\\n+/g, ' | ')) };
})()`);
check('저장하면 보기 모드로 돌아간다',
  JSON.stringify(saved.toolbar) === '["발행하기","목록으로"]' && saved.title === '다시 세우시는 손'
  && saved.editBtn === true, JSON.stringify([saved.toolbar, saved.editBtn]));

// 저장하고 보기로 돌아오면 큐시트 카드에 방금 붙인 파일이 서고 **고르기 버튼은 없다**
// (담당자·찬양·광고와 같은 문법 — 붙이고 지우는 것은 수정 화면 것이다).
await tabClick('말씀'); await sleep(400);
const cueViewNew = await ev(`(() => {
  const box = document.querySelector('.worship-cue');
  return {
    card: !!box,
    add: !!document.querySelector('.worship-cue-file-add'),
    rows: box ? box.querySelectorAll('.worship-cue-file-row').length : -1,
    name: box?.querySelector('.worship-cue-file-name')?.textContent.trim() || '',
    del: !!box?.querySelector('.worship-cue-file-row button[aria-label$="삭제"]'),
    // 링크는 안 붙였으니 링크 줄은 없다 — 파일만으로도 카드가 선다
    link: !!box?.querySelector('.worship-cue-row'),
  };
})()`);
check('보기 화면 큐시트에는 파일 줄만 서고 올리기·삭제가 없다',
  cueViewNew.card === true && cueViewNew.add === false && cueViewNew.rows === 1
  && cueViewNew.name === '성탄절 큐시트.pdf' && cueViewNew.del === false
  && cueViewNew.link === false, JSON.stringify(cueViewNew));

await tabClick('담당자'); await sleep(300);
const shownRoles = await ev(`[...document.querySelectorAll('.worship-role-row')].map(x => x.innerText.replace(/\\n+/g, ' | '))`);
check('저장한 담당자가 그대로 보인다',
  shownRoles.length === 3 && shownRoles[0].includes('조해리') && shownRoles[1].includes('한상록 강사님'), JSON.stringify(shownRoles));

// 곡이 하나도 없어도 인도자를 정했으면 팀 줄은 선다(빈 상태는 그 아래 그대로)
await tabClick('찬양'); await sleep(350);
const praiseOnly = await ev(`(() => {
  const head = document.querySelector('.worship-praise-head');
  const empty = document.querySelector('.worship-empty');
  return {
    team: head?.querySelector('.worship-praise-team')?.textContent.trim() || null,
    leader: head?.querySelector('.worship-praise-leader')?.textContent.trim() || null,
    empty: empty ? (empty.querySelector('p') || empty).innerText.trim() : null,
    order: !!head && !!empty && head.getBoundingClientRect().bottom <= empty.getBoundingClientRect().top,
  };
})()`);
check('곡이 없어도 인도자를 정했으면 팀 줄이 서고 빈 상태는 그 아래 그대로',
  praiseOnly.team === 'Re:born 워십' && praiseOnly.leader === '· 찬양 인도 김승찬 청년'
  && praiseOnly.empty === '찬양을 아직 정하지 않았어요' && praiseOnly.order === true,
  JSON.stringify(praiseOnly));

await ev(`${byText('발행하기')}.click()`); await sleep(400);
await ev(`(() => {
  const btns = [...document.body.querySelectorAll('button')].filter(b => b.textContent.trim() === '발행하기');
  btns[btns.length - 1].click();
})()`);
await sleep(900);
const published = await ev(`(() => ({
  badge: !!document.querySelector('.worship-draft-badge'),
  toolbar: [...document.querySelectorAll('.worship-detail > div:first-child button')].map(b => b.textContent.trim()),
  att: !!document.querySelector('.worship-att-open'),
  status: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.kind === '성탄절 예배').status,
}))()`);
check('발행하면 작성 중 배지가 사라지고 전체 공개가 된다',
  published.status === 'published' && published.badge === false && !published.toolbar.includes('발행하기'), JSON.stringify(published));
// 2026-09-05 전에는 예배 전이면 진입 자체가 없었다. 지금은 **들어가서 명단을 미리 보되
// 체크가 잠긴다**(그날 13:30 KST부터 열린다).
check('발행하면 예배 전이라도 출석 화면에 들어갈 수 있다', published.att === true, JSON.stringify(published));

await ev(`document.querySelector('.worship-att-open').click()`); await sleep(800);
const notYet = await ev(`(() => ({
  open: !!document.querySelector('.worship-attendance'),
  badge: document.querySelector('.att-not-yet')?.textContent.trim() || '',
  chips: document.querySelectorAll('.att-chip').length,
  locked: [...document.querySelectorAll('.att-chip')].every(c => c.disabled),
  addLocked: document.querySelector('.att-add-open')?.disabled,
}))()`);
check('예배 전에는 명단은 보이되 체크가 잠기고 그 이유를 말한다',
  notYet.open === true && notYet.chips > 0 && notYet.locked === true
  && notYet.badge === '아직 예배 전이에요' && notYet.addLocked === true, JSON.stringify(notYet));
await ev(`${byText('주보로')}.click()`); await sleep(700);
await waitFor(HAS_DETAIL); await waitFor(HAS_EDIT);

// 발행된 주보를 고칠 때는 저장이 곧 공개본에 반영된다 — 거기에 '임시'라고 쓰면 거짓말이다
await ev(`${byText('수정')}.click()`); await sleep(500);
await tabClick('말씀'); await sleep(300);
// 글자가 실제로 달라져야 React가 onChange를 흘린다(같은 값이면 아무 일도 안 일어난다)
await ev(typeIn('input[aria-label="설교 제목"]', '다시 세우시는 손을 붙들고')); await sleep(1700);
const pubSave = await ev(`(() => {
  const el = document.querySelector('.worship-save-state');
  return { state: el?.textContent.trim() || '', bg: el ? getComputedStyle(el).backgroundColor : '',
    green: ${tokenColor('--app-tag-green')} };
})()`);
check("발행본을 고칠 때는 '임시'가 빠진다", pubSave.state === '저장되었어요', pubSave.state);
check('발행본 저장 라벨도 같은 초록 칩', pubSave.bg === pubSave.green, `${pubSave.bg} / ${pubSave.green}`);
await ev(`${byText('저장')}.click()`); await sleep(800);

// ── 9) 자격 없는 사람 · 순장 ────────────────────────────────────────────────
await ev(plant({ canEdit: false, canCheckAll: false, ledGroupIds: [], canCheck: false }));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await sleep(1200);
const plain = await ev(`(() => ({
  cards: document.querySelectorAll('.worship-card').length,
  newBtn: !!document.querySelector('.worship-new-open'),
  drafts: !!document.querySelector('.worship-drafts-open'),
}))()`);
check('자격이 없으면 새 주보·작성 중 줄이 없다', plain.newBtn === false && plain.drafts === false, JSON.stringify(plain));
await ev(`document.querySelector('.worship-card').click()`); await sleep(1200);
const plainDetail = await ev(`(() => ({
  att: !!document.querySelector('.worship-att-open'),
  toolbar: [...document.querySelectorAll('.worship-detail > div:first-child button')].map(b => b.textContent.trim()),
  note: !!document.querySelector('.worship-note'),
}))()`);
check('자격이 없으면 출석 체크 진입 버튼 자체가 없다', plainDetail.att === false, JSON.stringify(plainDetail));
check('자격이 없어도 발행된 주보와 내 노트는 본다',
  JSON.stringify(plainDetail.toolbar) === '["목록으로"]' && plainDetail.note === true, JSON.stringify(plainDetail));

// 송폼도 같다 — 발행본에 붙은 파일은 읽고 열 수 있고, 붙이거나 지울 수는 없다.
// 화면이 감추는 것이고 경계는 RLS다(0047의 files_insert·files_delete가 can_edit_service).
await ev(`[...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === '찬양').click()`);
await sleep(350);
const plainForm = await ev(`(() => {
  const sec = document.querySelector('.worship-songforms');
  if (!sec) return null;
  return { rows: sec.querySelectorAll('.worship-songform-row').length,
    open: !!sec.querySelector('.worship-songform-open'),
    add: !!sec.querySelector('.worship-songform-add'),
    input: !!sec.querySelector('input[type=file]'),
    del: !!sec.querySelector('button[aria-label$="삭제"]') };
})()`);
check('자격이 없으면 송폼은 읽고 열기만 — 올리기 칸도 삭제도 없다',
  !!plainForm && plainForm.rows === 1 && plainForm.open === true
  && plainForm.add === false && plainForm.input === false && plainForm.del === false,
  JSON.stringify(plainForm));

await ev(plant({ canEdit: false, canCheckAll: false, ledGroupIds: ['g1'], canCheck: true }));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await sleep(1200);
await ev(`document.querySelector('.worship-card').click()`); await sleep(1200);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(700);
const sunjang = await ev(`(() => {
  const secs = [...document.querySelectorAll('.worship-attendance section')].filter(s => s.querySelector('.att-group-head'));
  return secs.map(s => [s.querySelector('.att-group-head').innerText.replace(/\\s+/g, ' ').replace(/ \\d+\\/\\d+$/, ''),
    [...s.querySelectorAll('.att-chip')].every(c => !c.disabled)]);
})()`);
// 전도사님·부장님 묶음도 남의 순과 같다 — 순장은 자기 순 청년만 만진다(0053)
check('순장은 자기 순만 누를 수 있고 나머지는 보이되 비활성',
  JSON.stringify(sunjang) === '[["전도사님",false],["부장님",false],["꼬순",true],["TT순",false],["나무 미지정",false]]', JSON.stringify(sunjang));

// **순장도 출석 메모를 남긴다**(사용자 결정 2026-09-06: "출석 메모는 주보를 편집하는
// 건 아니라고 생각해서"). 잠깐 주보 편집 자격자에게만 세웠던 칸이다 — 저장 자리가 주보
// 행이라(services.attendance_note → saveService → can_edit_service) 순장이 쓰면 한 글자도
// 안 남았기 때문이다. 지금은 **그 한 칸만 쓰는 rpc**로 간다(0052 set_attendance_note)라
// 화면 게이트도 출석 자격(canCheck)과 같다.
const sunjangNote = await ev(`(() => ({
  box: !!document.querySelector('.att-note-box'),
  head: document.body.innerText.includes('출석 메모'),
}))()`);
check('순장도 출석 메모 칸이 선다', sunjangNote.box === true && sunjangNote.head === true,
  JSON.stringify(sunjangNote));
// 칸만 서고 저장이 안 되면 예전과 같은 상태다 — 실제로 주보 행에 남는지까지 본다
await ev(typeIn('.att-note-box', '순장이 남긴 메모', 'HTMLTextAreaElement'));
await sleep(400);
await ev(`document.querySelector('.att-note-save').click()`); await sleep(900);
const sunjangSaved = await ev(NOTE_STATE);
check('순장이 쓴 메모가 그 주보에 저장되고 읽기 모드로 선다',
  sunjangSaved.stored === '순장이 남긴 메모' && sunjangSaved.state === '저장되었어요'
  && sunjangSaved.read === true, JSON.stringify(sunjangSaved));

// **순장이 올린 사람도 명단·순 편성을 건드리지 않는다**(0053 · 사용자 결정 2026-09-07).
// 예전에는 people에 행을 만들고 순장이면 자기 순(group_members)에까지 넣었다(0050) —
// 출석을 부르다 잘못 적은 이름이 그대로 청년 명단에 남았고 지우는 길이 화면에 없었다.
// **되돌리기**: worshipView의 addGuest를 addRosterPerson+addToSun 길로 되돌리면 깨진다.
await ev(`document.querySelector('.att-add-open').click()`); await sleep(300);
await ev(typeIn('input[aria-label="미등록 출석자 이름"]', '한새싹'));
await sleep(200);
await ev(`${byText('추가')}.click()`); await sleep(900);
const sunAdd = await ev(`(() => {
  const g = JSON.parse(localStorage.getItem('church_worship_v1'));
  const secs = [...document.querySelectorAll('.worship-attendance section')].filter(s => s.querySelector('.att-group-head'));
  const sun = secs.find(s => s.querySelector('.att-group-head').innerText.includes('꼬순'));
  return {
    people: g.people.length,
    members: (g.group_members || []).length,
    rows: (g.attendance_guests || []).map(x => x.name),
    guests: [...document.querySelectorAll('.att-guest')].map(c => c.textContent.trim()),
    canDelete: [...document.querySelectorAll('.att-guest-del')].every(b => !b.disabled),
    head: sun?.querySelector('.att-group-head')?.innerText.replace(/\\s+/g, ' ') || '',
  };
})()`);
check('순장이 올려도 명단·순 편성은 그대로다',
  sunAdd.people === 8 && sunAdd.members === 3 && sunAdd.head.includes('꼬순 1/3'), JSON.stringify(sunAdd));
check('그 예배의 손님으로만 서고 순장도 지울 수 있다',
  JSON.stringify(sunAdd.rows) === '["한새싹"]' && JSON.stringify(sunAdd.guests) === '["한새싹"]'
  && sunAdd.canDelete === true, JSON.stringify(sunAdd));

// ── 10) 다크 모드 훑기 ──────────────────────────────────────────────────────
// 글자가 배경에 묻히지 않는지, 테마를 안 따라가는 팔레트를 쓰지 않는지만 본다
// (자세한 것은 tests/themefit.mjs 소관 — 여기는 예배 화면만).
const PROBE = `(() => {
  const parse = (c) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(c || '');
    if (!m) return null;
    const [r, g, b, a] = m[1].split(',').map(v => parseFloat(v));
    return { r, g, b, a: a === undefined ? 1 : a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1]; return (hi + 0.05) / (lo + 0.05); };
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return c;
      n = n.parentElement;
    }
    return parse(getComputedStyle(document.documentElement).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  };
  const BANNED = {
    'rgb(239, 68, 68)': 'red-500', 'rgb(220, 38, 38)': 'red-600',
    'rgb(34, 197, 94)': 'green-500', 'rgb(22, 163, 74)': 'green-600',
    'rgb(59, 130, 246)': 'blue-500', 'rgb(37, 99, 235)': 'blue-600',
    'rgb(234, 179, 8)': 'yellow-500', 'rgb(249, 115, 22)': 'orange-500',
  };
  const low = [], banned = [];
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.15) continue;
    for (const [prop, key] of [[cs.color, 'color'], [cs.backgroundColor, 'bg'], [cs.borderTopColor, 'border']]) {
      const hit = BANNED[prop];
      if (hit && !(key === 'border' && cs.borderTopWidth === '0px')) banned.push(hit + '/' + key);
    }
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const fg = parse(cs.color);
    if (!fg || fg.a < 0.4) continue;
    const cr = ratio(fg, bgOf(el));
    if (cr < 2.0) low.push((el.textContent || '').trim().slice(0, 20) + ' ' + Math.round(cr * 100) / 100);
  }
  return { low: low.slice(0, 5), lowCount: low.length, banned: banned.slice(0, 5), bannedCount: banned.length,
    x: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
})()`;

await ev(plant(null));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
await ev(`document.documentElement.setAttribute('data-theme', 'dark')`);
await sleep(1400);
await ev(GO); await waitFor(HAS_CARD); await sleep(400);
const darkList = await ev(PROBE);
check('다크 — 목록에서 글자가 배경에 묻히지 않는다', darkList.lowCount === 0, JSON.stringify(darkList.low));
check('다크 — 목록이 테마를 안 따르는 팔레트를 쓰지 않는다', darkList.bannedCount === 0, JSON.stringify(darkList.banned));
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL); await sleep(500);
const darkDetail = await ev(PROBE);
check('다크 — 주보 본문이 읽힌다', darkDetail.lowCount === 0, JSON.stringify(darkDetail.low));
check('다크 — 가로로 넘치지 않는다', darkDetail.x === 0, `${darkDetail.x}px`);
await waitFor(HAS_EDIT);
await ev(`${byText('수정')}.click()`); await sleep(1200);
const darkEdit = await ev(PROBE);
check('다크 — 편집 화면(본문 선택 · 담당자 칸)도 읽힌다',
  darkEdit.lowCount === 0 && darkEdit.bannedCount === 0, JSON.stringify([darkEdit.low, darkEdit.banned]));

// 네이티브 select를 걷어낸 이유가 이것이다 — 팝오버는 테마를 따라간다
await ev(openNum('시작 장')); await sleep(400);
await waitFor(`!!document.querySelector('.worship-num-pop')`, 4000);
const darkPop = await ev(`(() => {
  const p = document.querySelector('.worship-num-pop');
  if (!p) return { bg: 'none', surface: 'x' };
  return { bg: getComputedStyle(p).backgroundColor, surface: ${tokenColor('--app-surface')} };
})()`);
check('다크 — 장·절 팝오버도 앱 표면색을 따른다', darkPop.bg === darkPop.surface, JSON.stringify(darkPop));
await ev(clickAway); await sleep(250);

await ev(`${byText('저장')}.click()`); await sleep(900);
await ev(`document.documentElement.setAttribute('data-theme', 'light')`); await sleep(300);

// ── 11) 모바일 375px ────────────────────────────────────────────────────────
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(800);
// 발행본은 주보 탭(종이)부터 열리므로 본문(PassageBody)을 보려면 말씀 탭이다
await tabClick('말씀'); await sleep(800);
const mobDetail = await ev(`(() => ({
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  att: !!document.querySelector('.worship-att-open'),
  verses: document.querySelectorAll('.worship-verse').length,
}))()`);
check('모바일 375px — 주보 상세가 가로로 넘치지 않는다', mobDetail.overflow <= 0, `넘침 ${mobDetail.overflow}px`);
check('모바일에서도 머리줄 출석 체크와 본문이 그대로 선다',
  mobDetail.att === true && mobDetail.verses === 12, JSON.stringify(mobDetail));
// 말씀 탭 본문은 성경 탭의 '가 가 가'(기기에 남는 word_bible_font)를 따른다(2026-10-15) — 가운데가 예전 고정 14px.
// 종이(주보 탭)는 따르지 않는다. **되돌리기**: worshipPassage의 BODY_FONT를 빼고 14px로 박으면 첫 단정이 깨진다.
{
  const sizes = {};
  for (const step of ['2', '0', null]) {
    await ev(step == null ? `localStorage.removeItem('word_bible_font')` : `localStorage.setItem('word_bible_font', '${step}')`);
    await tabClick('주보'); await sleep(400); await tabClick('말씀'); await sleep(600);
    sizes[step ?? 'none'] = await ev(`(() => { const v = document.querySelector('.worship-verse'); return v ? getComputedStyle(v).fontSize : ''; })()`);
  }
  check('말씀 탭 본문이 성경 글자 크기를 따른다(크게 16 · 작게 12.5 · 기본 14)',
    sizes['2'] === '16px' && sizes['0'] === '12.5px' && sizes.none === '14px', JSON.stringify(sizes));
}

// 노트 도구 줄 — 375에서 공유 토글만 다음 줄 **오른쪽 끝**에 혼자 서서 저장 버튼과
// 어긋나던 자리다(사용자 지적 2026-09-07). 지금은 의도된 두 줄이고, 둘째 줄의 토글이
// **왼쪽부터 폭을 채운다**. 640 위에서는 한 줄이다.
// **되돌리기**: NOTE_TOOLS를 `flex flex-wrap` + 토글 `shrink-0`으로 되돌리면 깨진다.
const TOOLS_AT = `(() => {
  const row = document.querySelector('.worship-note-tools');
  const t = row && row.querySelector('.share-toggle');
  const first = row && row.querySelector('button');
  if (!row || !t || !first) return null;
  const r = row.getBoundingClientRect(), tr = t.getBoundingClientRect(), fr = first.getBoundingClientRect();
  return {
    sameRow: Math.round(tr.top) < Math.round(fr.bottom) - 2,
    leftGap: Math.round(tr.left - r.left),
    rightGap: Math.round(r.right - tr.right),
  };
})()`;
const toolsMob = await ev(TOOLS_AT);
check('375 — 공유 토글은 둘째 줄에서 왼쪽부터 오른쪽 끝까지 채운다',
  !!toolsMob && toolsMob.sameRow === false && Math.abs(toolsMob.leftGap) <= 1 && Math.abs(toolsMob.rightGap) <= 1,
  JSON.stringify(toolsMob));
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 780, deviceScaleFactor: 1, mobile: false });
await sleep(500);
const toolsWide = await ev(TOOLS_AT);
check('1024 — 저장·칩·토글이 한 줄이고 토글이 오른쪽 끝에 선다',
  !!toolsWide && toolsWide.sameRow === true && Math.abs(toolsWide.rightGap) <= 1 && toolsWide.leftGap > 100,
  JSON.stringify(toolsWide));
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(500);

// 송폼 줄도 375에서 한 열로 서고 넘치지 않는다 — 파일 이름이 길어도 줄 안에서
// 접힌다(min-w-0 + break-words). 이름이 잘려 나가면 어느 파일인지 알 수 없다.
await tabClick('찬양'); await sleep(400);
const mobForm = await ev(`(() => {
  const sec = document.querySelector('.worship-songforms');
  const row = sec?.querySelector('.worship-songform-row');
  if (!row) return null;
  const r = row.getBoundingClientRect();
  const name = row.querySelector('.worship-songform-name');
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    right: Math.round(r.right), vw: innerWidth,
    // 이름·크기가 아이콘 오른쪽에 한 덩이로 쌓인다(줄 자체는 한 줄이다)
    nameFits: name.scrollWidth <= name.clientWidth + 1,
    open: !!row.querySelector('.worship-songform-open'),
  };
})()`);
check('모바일 375px — 송폼 줄이 가로로 넘치지 않고 이름이 잘리지 않는다',
  !!mobForm && mobForm.overflow <= 0 && mobForm.right <= mobForm.vw
  && mobForm.nameFits === true && mobForm.open === true, JSON.stringify(mobForm));
await tabClick('말씀'); await sleep(300);

await ev(`${byText('수정')}.click()`); await sleep(900);
const mobEdit = await ev(`(() => {
  const pick = document.querySelector('.worship-passage-pick');
  const kids = [...pick.children].map(k => k.getBoundingClientRect());
  const box = pick.getBoundingClientRect();
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    selects: document.querySelectorAll('.worship-passage-pick select').length,
    nums: document.querySelectorAll('.worship-num').length,
    book: !!document.querySelector('input[aria-label="본문 선택"]'),
    rows: new Set(kids.map(k => Math.round(k.top))).size,
    narrowest: Math.round(Math.min(...kids.map(k => k.width))), w: Math.round(box.width),
    cols: getComputedStyle(document.querySelector('.worship-word-edit')).gridTemplateColumns.split(' ').length,
  };
})()`);
check('모바일 375px — 본문 선택이 가로로 넘치지 않는다',
  mobEdit.overflow <= 0 && mobEdit.selects === 0 && mobEdit.nums === 4 && mobEdit.book === true,
  JSON.stringify(mobEdit));
check('모바일 375px — 말씀 칸은 한 칸으로 쌓이고 본문 선택도 줄마다 폭을 다 쓴다',
  mobEdit.cols === 1 && mobEdit.rows === 3 && mobEdit.narrowest >= mobEdit.w - 1,
  JSON.stringify(mobEdit));

// 좁은 화면에서도 팝오버가 잘리지 않아야 한다 — 이게 body 포털을 쓰는 이유다
await ev(openNum('끝 절')); await sleep(400);
await waitFor(`!!document.querySelector('.worship-num-pop')`, 4000);
const mobPop = await ev(`(() => {
  const p = document.querySelector('.worship-num-pop');
  if (!p) return null;
  const r = p.getBoundingClientRect();
  return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
    bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight };
})()`);
check('모바일 375px — 장·절 팝오버가 화면 밖으로 잘리지 않는다',
  !!mobPop && mobPop.left >= 0 && mobPop.right <= mobPop.vw && mobPop.top >= 0 && mobPop.bottom <= mobPop.vh,
  JSON.stringify(mobPop));
await ev(clickAway); await sleep(250);
await ev(`${byText('목록으로')}.click()`); await sleep(800);
const mobList = await ev(`(() => ({
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  cards: document.querySelectorAll('.worship-card').length,
}))()`);
check('모바일 375px — 목록도 한 줄로 선다', mobList.overflow <= 0 && mobList.cards === 2, JSON.stringify(mobList));
// 목록 → 상세 → 목록에서 목록 자리를 지킨다 · 상세는 맨 위에서 연다(2026-10-15 · hooks/useScrollMemory · 56-h).
// 목록이 짧아 화면을 낮춰 스크롤이 생기게 한다. **되돌리기**: worshipView의 useScrollMemory 줄을 빼면 깨진다.
{
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 420, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  const listTop = await ev(`(() => { const m = document.querySelector('main'); m.scrollTop = m.scrollHeight; return m.scrollTop; })()`);
  await sleep(300);
  await ev(`document.querySelectorAll('.worship-card')[1]?.click()`); await sleep(900);
  const inDetail = await ev(`document.querySelector('main').scrollTop`);
  await ev(`(() => { const m = document.querySelector('main'); m.scrollTop = 200; })()`); await sleep(200);
  await ev(`${byText('목록으로')}.click()`); await sleep(800);
  const back = await ev(`document.querySelector('main').scrollTop`);
  check('주보 목록 → 상세는 맨 위에서 · 돌아오면 목록 자리 그대로',
    listTop > 40 && inDetail === 0 && Math.abs(back - listTop) <= 2, JSON.stringify({ listTop, inDetail, back }));
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
}

// 새 주보 생성기 — 375px에서는 종류가 한 줄을 통째로 쓰고(잘리지 않게), 이름이 그 아래,
// 날짜와 두 버튼이 **같은 줄**에 선다. 버튼만 따로 한 줄에 남으면 안 된다(사용자 지적
// 2026-09-08: 예전 한 줄 생성기는 375에서 종류가 잘리고 나머지가 흩어져 보였다).
await ev(`document.querySelector('.worship-new-open').click()`); await sleep(500);
const mobProbe = `(() => {
  const box = document.querySelector('.worship-new');
  const opts = [...box.querySelectorAll('.worship-kind-opt')];
  const name = box.querySelector('input[aria-label="예배 이름"]');
  const date = box.querySelector('.worship-new-date button');
  const make = box.querySelector('.worship-new-make');
  const cancel = box.querySelector('.worship-new-cancel');
  const bottom = (e) => Math.round(e.getBoundingClientRect().bottom);
  return {
    kinds: opts.map(o => o.textContent.trim()),
    clipped: opts.filter(o => o.scrollWidth - o.clientWidth > 1).map(o => o.textContent.trim()),
    // 종류 세그먼트는 카드 폭을 다 쓴다(한 칸에 몰아 두면 글자가 잘린다)
    segFull: Math.round(box.querySelector('.worship-kind-seg').getBoundingClientRect().width)
      >= Math.round(box.getBoundingClientRect().width) - 32,
    lastRow: [date, make, cancel].map(bottom),
    nameRow: name ? bottom(name) : null,
    cancelRight: Math.round(box.getBoundingClientRect().right - cancel.getBoundingClientRect().right),
    rows: new Set([...opts.map(bottom), ...(name ? [bottom(name)] : []), bottom(date), bottom(make), bottom(cancel)]).size,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`;
const mobNew = await ev(mobProbe);
check('모바일 375px — 종류 세그먼트가 한 줄을 다 쓰고 라벨이 잘리지 않는다',
  JSON.stringify(mobNew.kinds) === '["주일예배","다른 예배"]' && mobNew.clipped.length === 0
  && mobNew.segFull === true, JSON.stringify(mobNew));
check('모바일 375px — 날짜와 두 버튼이 같은 줄에 선다(버튼만 남는 줄이 없다)',
  new Set(mobNew.lastRow).size === 1 && mobNew.rows === 2 && mobNew.overflow <= 0, JSON.stringify(mobNew));
check('모바일에서도 취소는 그 줄의 오른쪽 끝이다', mobNew.cancelRight <= 16, `${mobNew.cancelRight}px`);
// 이름 칸이 붙으면 한 줄만 늘어난다(종류 / 이름 / 날짜·버튼)
await ev(`[...document.querySelectorAll('.worship-kind-opt')].find(b => b.dataset.kind === 'other').click()`);
await sleep(350);
const mobOther = await ev(mobProbe);
check('모바일 375px — 이름 칸이 붙어도 세 줄이고 가로로 넘치지 않는다',
  mobOther.rows === 3 && new Set(mobOther.lastRow).size === 1 && mobOther.overflow <= 0, JSON.stringify(mobOther));
await ev(`document.querySelector('.worship-new-cancel').click()`); await sleep(300);

await ev(`document.querySelector('.worship-card').click()`); await sleep(1200);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(800);
const mob = await ev(`(() => ({
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  chips: document.querySelectorAll('.att-chip').length,
}))()`);
check('모바일 375px에서 출석 화면이 가로로 넘치지 않는다', mob.overflow <= 0, `넘침 ${mob.overflow}px`);
check('모바일에서도 사람 칩이 그대로 선다', mob.chips === 8, String(mob.chips));
await send('Emulation.clearDeviceMetricsOverride');

// ── 주보의 본문 구절 → 성경 읽기 (App.jsx openBible → WordView initialRef) ───────
await ev(`${byText('주보로')}.click()`); await sleep(700);
await tabClick('말씀'); await sleep(600);
const bibleLink = await ev(`document.querySelector('.worship-open-bible')?.textContent || ''`);
await ev(`document.querySelector('.worship-open-bible')?.click()`); await sleep(1500);
const biblePlace = await ev(`(document.querySelector('.bible-place')?.textContent || '').replace(/\\s+/g, ' ').trim()`);
check('주보의 본문 구절을 누르면 성경 읽기의 그 장이 열린다', bibleLink === '이사야 32:9-20' && biblePlace === '이사야 32장', `${bibleLink} → ${biblePlace}`);


// ── 12) 발행본이 하나도 없는 목록 · 캐릭터는 어디에도 없다 ─────────────────
// 캐릭터 컷을 잠깐 얹었다가 전부 걷어냈다(사용자 결정 2026-09-03: "홈 제외하고는
// 캐릭터 넣지 말라"). 그래서 이 화면 어디에도 /chars/ 그림이 없어야 한다.
const rePlant = (o) => `(() => {
  const g = JSON.parse(localStorage.getItem('church_worship_v1')) || {};
  Object.assign(g, ${JSON.stringify(o)});
  localStorage.setItem('church_worship_v1', JSON.stringify(g));
})()`;
// 다시 들어오는 길은 **업무 대시보드**를 거친다 — 홈은 지금 다른 회차에서 고치는
// 중이고, 그 화면이 콘솔에 오류를 내면 우리 '콘솔 오류 0'이 같이 무너진다.
const reopen = async () => { await ev(`${byText('업무 대시보드')}.click()`); await sleep(700); await ev(GO); await sleep(900); };
// **종이 위의 컷은 세지 않는다.** 노트 종이에는 캐릭터 한 컷이 얹힌다(사용자 결정
// 2026-09-09 · paper.jsx NOTE_CUT) — 그것은 앱 화면이 아니라 바깥으로 나가는 인쇄물이다.
// 2026-09-10에 **편집 화면도 그 종이**가 되면서 노트가 없는 주보에서도 그 컷이 서게 됐다
// (그전에는 편집 상자여서 이 그물에 안 걸렸다). 걸러 내는 자리는 `.paper-sheet` 안이다.
const CHARS = `[...document.querySelectorAll('main img[src*="/chars/"]')]
  .filter(i => !i.closest('.paper-sheet')).length`;

await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(400);
await ev(rePlant({ services: [{ id: 'd1', kind: 'sunday', service_date: SOON, status: 'draft',
  title: '', passage_ref: '', preacher: '', roles: [], songs: [], notices: [] }] }));
await reopen();
const noneYet = await ev(EMPTY);
check('발행된 주보가 하나도 없으면 마크와 함께 그렇게 말한다',
  noneYet?.text === '발행된 주보가 아직 없어요' && centered(noneYet) && fills(noneYet),
  JSON.stringify(noneYet));
check('목록에 캐릭터 그림이 없다', (await ev(CHARS)) === 0 && noneYet?.chars === 0, String(noneYet?.chars));

// 상세·출석까지 훑어도 캐릭터는 없다(출석 화면에 잠깐 얹었던 두 컷도 걷어냈다)
await ev(rePlant({
  services: [{ id: 'c1', kind: 'sunday', service_date: PAST1, status: 'published', title: '함께 드리는 예배',
    passage_ref: '', preacher: '', roles: [], songs: [], notices: [], attendance_note: '' }],
  people: [{ id: 'q1', name: '김윤주', profile_id: null }, { id: 'q2', name: '천진영', profile_id: null }],
  groups: [{ id: 'gq', type: 'sun', name: '꼬순', year: Y, leader_person_id: 'q1' }],
  group_members: [{ group_id: 'gq', person_id: 'q2' }],
  attendance: [{ service_id: 'c1', person_id: 'q1' }, { service_id: 'c1', person_id: 'q2' }],
}));
await reopen();
await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL); await sleep(400);
const detailChars = await ev(CHARS);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(800);
const attChars = await ev(`(() => ({ chars: ${CHARS}, cut: document.querySelectorAll('.att-cut').length,
  total: document.querySelector('.att-total')?.innerText.replace(/\\s+/g, ' ') || '' }))()`);
check('주보 상세·출석 화면에도 캐릭터 그림이 없다',
  detailChars === 0 && attChars.chars === 0 && attChars.cut === 0, JSON.stringify([detailChars, attChars]));
check('다 불러도(전체 2/2) 그림 하나 늘지 않는다', attChars.total === '전체 2/2', attChars.total);

// ── 13) 두 번째 진입은 캐시부터 그린다 ─────────────────────────────────────
// "매번 스켈레톤이 아니라 캐시된 값이 먼저 보이게"(사용자 요청 2026-09-03).
// 게스트에서는 캐시가 메모리에만 있으므로(services/cache.js) 새로고침 없이 화면을
// 오갈 때 그 효과가 보인다 — 첫 진입에서 캐시를 채우고, 홈으로 나갔다 다시 들어온다.
await ev(plant(null));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(800);
await ev(`${byText('주보로')}.click()`); await sleep(500);
await ev(`${byText('목록으로')}.click()`); await sleep(500);
await ev(`${byText('업무 대시보드')}.click()`); await sleep(900);

const frames = await ev(`(async () => {
  ${byText('예배')}.click();
  const out = [];
  for (let i = 0; i < 10; i++) {
    await new Promise(r => requestAnimationFrame(r));
    out.push([document.querySelectorAll('.worship-loading').length, document.querySelectorAll('.worship-card').length]);
  }
  return out;
})()`, true);
check('두 번째 진입은 스켈레톤 없이 캐시된 목록을 바로 그린다',
  frames.every(f => f[0] === 0) && frames.slice(0, 3).some(f => f[1] === 2),
  JSON.stringify(frames.slice(0, 4)));

// 지난번에 열어 본 주보는 명단·출석도 캐시에서 먼저 온다(빈 목록이 한 번 스치지 않게)
const attFrames = await ev(`(async () => {
  document.querySelector('.worship-card').click();
  let btn = null;
  for (let i = 0; i < 60 && !btn; i++) { await new Promise(r => requestAnimationFrame(r)); btn = document.querySelector('.worship-att-open'); }
  if (!btn) return null;
  btn.click();
  const out = [];
  for (let i = 0; i < 6; i++) {
    await new Promise(r => requestAnimationFrame(r));
    out.push([document.querySelectorAll('.att-chip').length,
      (document.querySelector('.att-total')?.innerText || '').replace(/\s+/g, ' ')]);
  }
  return out;
})()`, true);
check('지난번에 열어 본 주보는 명단·출석을 캐시에서 먼저 그린다',
  Array.isArray(attFrames) && attFrames.every(f => f[0] === 8) && attFrames[0][1] === '전체 1/8',
  JSON.stringify(attFrames && attFrames.slice(0, 3)));

// ── 14) 편집 탭 반응형 · 썸네일 · 모바일 고정 도구 줄 ──────────────────────
// 편집 화면을 다섯 폭에서 훑는다(사용자 요청 2026-09-03). 재는 것은 세 가지다:
// 가로 넘침 0 · 칸이 화면 밖으로 나가지 않음 · 칸이 짜부라지지 않음(60px 미만 금지).
await ev(plant(null));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
await waitFor(HAS_EDIT);
await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(900);

const RESP = `(() => {
  const panel = document.querySelector('.worship-tabpanel');
  if (!panel) return null;
  const els = [...panel.querySelectorAll('input, textarea, button.worship-num, .worship-song-linkbox')]
    .filter(e => e.getBoundingClientRect().width > 0);
  const w = (e) => Math.round(e.getBoundingClientRect().width);
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    n: els.length,
    narrow: els.length ? Math.min(...els.map(w)) : 0,
    outside: els.filter(e => e.getBoundingClientRect().right > innerWidth - 2).length,
  };
})()`;

// 편집 폼이 **폭을 채우는지**도 같은 자리에서 잰다. 46rem 상한이 있던 때는 1440px에서
// 폼이 736px에서 멈춰 오른쪽 672px이 통째로 비었다(사용자 결정 2026-09-05: "다 반응형으로
// 메워야 한다"). 두 가지를 본다:
//   · panelGap — 폼 컨테이너가 탭 판 폭을 다 쓰는가
//   · rowGap — **첫 입력 줄**의 오른쪽 끝이 그 컨테이너 오른쪽에서 24px 이내인가
// 줄 상자(li·grid 칸)는 내용과 상관없이 늘어나므로 **줄 안의 컨트롤**로 잰다 — 그래야
// '상자만 넓고 칸은 왼쪽에 몰린' 상태가 조용히 통과하지 않는다.
const FILLS = `(() => {
  const panel = document.querySelector('.worship-tabpanel');
  const box = panel && panel.firstElementChild;
  if (!box) return null;
  const ctl = [...box.querySelectorAll('input, textarea, button, .worship-song-linkbox')]
    .filter(e => e.getBoundingClientRect().width > 0);
  if (!ctl.length) return null;
  const top = Math.min(...ctl.map(e => Math.round(e.getBoundingClientRect().top)));
  const first = ctl.filter(e => Math.round(e.getBoundingClientRect().top) - top < 10);
  const b = box.getBoundingClientRect();
  return {
    panelGap: Math.round(panel.getBoundingClientRect().right - b.right),
    rowGap: Math.round(b.right - Math.max(...first.map(e => e.getBoundingClientRect().right))),
    n: first.length,
  };
})()`;

const respRows = [];
const fillRows = [];
for (const width of [375, 414, 768, 1024, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(450);
  for (const tab of ['말씀', '담당자', '찬양', '광고']) {
    await tabClick(tab); await sleep(320);
    const r = await ev(RESP);
    respRows.push([width, tab, r && r.overflow, r && r.narrow, r && r.outside, r && r.n]);
    const f = await ev(FILLS);
    fillRows.push([width, tab, f && f.panelGap, f && f.rowGap, f && f.n]);
  }
}
const respBad = respRows.filter(r => !(r[2] <= 0 && r[3] >= 60 && r[4] === 0 && r[5] > 0));
check('편집 탭 네 개가 375·414·768·1024·1440에서 넘치지 않고 칸이 짜부라지지 않는다',
  respBad.length === 0, JSON.stringify(respBad.length ? respBad : respRows.filter(r => r[0] === 375)));
const fillBad = fillRows.filter(r => !(r[2] !== null && r[2] <= 1 && r[3] <= 24 && r[4] > 0));
check('편집 폼이 탭 판 폭을 다 쓰고 첫 입력 줄이 오른쪽 끝에 닿는다(빈 곳 없음)',
  fillBad.length === 0, JSON.stringify(fillBad.length ? fillBad : fillRows.filter(r => r[0] === 1440)));

// 모바일에서는 저장·삭제가 **화면 아래 고정 줄**에 있고 하단 탭바 위에 앉는다
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(600);
const mobBar = await ev(`(() => {
  const bar = document.querySelector('.worship-edit-bar');
  if (!bar) return null;
  const cs = getComputedStyle(bar);
  const r = bar.getBoundingClientRect();
  return {
    shown: cs.display !== 'none', fixed: cs.position === 'fixed',
    buttons: [...bar.querySelectorAll('button')].map(b => b.textContent.trim()),
    bottomGap: Math.round(innerHeight - r.bottom),
    full: Math.round(r.width) === innerWidth,
    headSave: !!document.querySelector('.worship-save') && getComputedStyle(document.querySelector('.worship-save')).display === 'none',
    // 탭바 **위에 딱 붙는다**. 상수(4.5rem)로 앉히면 탭바의 실제 높이(안 내용으로 정해진다)와
    // 몇 px 어긋나 그 사이에 얇은 띠가 보인다(사용자 지적 2026-09-08).
    tabBarGap: (() => {
      const nav = document.querySelector('nav[data-tab-bar]');
      return nav ? Math.round(nav.getBoundingClientRect().top - r.bottom) : null;
    })(),
  };
})()`);
check('모바일에서는 저장·삭제가 화면 아래 고정 줄에 있다',
  !!mobBar && mobBar.shown === true && mobBar.fixed === true && mobBar.full === true
  && JSON.stringify(mobBar.buttons) === '["저장","삭제"]', JSON.stringify(mobBar));
check('고정 줄은 하단 탭바 위에 앉고, 머리줄 버튼은 모바일에서 숨는다',
  !!mobBar && mobBar.bottomGap >= 60 && mobBar.headSave === true, JSON.stringify(mobBar));
// **틈 0px** — 탭바가 잰 제 높이(`--mobile-tab-bar-h`)로 앉기 때문이다.
// **되돌리기**: bottom을 `calc(4.5rem + env(safe-area-inset-bottom))`로 되돌리면 4px쯤 벌어진다.
check('375 — 편집 줄이 하단 탭바와 틈 없이 맞닿는다',
  !!mobBar && mobBar.tabBarGap === 0, JSON.stringify(mobBar));

// 송폼은 찬양 탭의 **맨 아래**에 있다 — 끝까지 내렸을 때 그 구역이 고정 도구 줄에
// 가리면 '파일 올리기'를 누를 수 없다(화면 아래 pb-24가 그 자리를 비워 둔다).
await tabClick('찬양'); await sleep(450);
const mobFormBar = await ev(`(() => {
  const sec = document.querySelector('.worship-songforms');
  const bar = document.querySelector('.worship-edit-bar');
  if (!sec || !bar) return null;
  let sc = sec.parentElement;
  while (sc && sc !== document.body && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
  const box = (sc && sc !== document.body) ? sc : document.scrollingElement;
  box.scrollTop = box.scrollHeight;
  const add = sec.querySelector('.worship-songform-add');
  return {
    gap: Math.round(bar.getBoundingClientRect().top - sec.getBoundingClientRect().bottom),
    addGap: add ? Math.round(bar.getBoundingClientRect().top - add.getBoundingClientRect().bottom) : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check('모바일 편집 — 송폼 구역이 하단 저장 줄에 가리지 않는다',
  !!mobFormBar && mobFormBar.gap >= 0 && mobFormBar.addGap >= 0 && mobFormBar.overflow <= 0,
  JSON.stringify(mobFormBar));

// ── 찬양 썸네일 — 키 없이 뜨는 공개 주소(i.ytimg.com) ─────────────────────
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(500);
await tabClick('찬양'); await sleep(400);
const editThumb = await ev(`(() => {
  const rows = [...document.querySelectorAll('.worship-song-row')];
  return rows.map(r => {
    const img = r.querySelector('img.worship-song-thumb');
    return img ? [img.getAttribute('src'), img.getAttribute('loading'), Math.round(img.getBoundingClientRect().width)]
      : [!!r.querySelector('.worship-song-thumb-fallback') ? 'fallback' : null];
  });
})()`);
check('편집 줄에도 작은 썸네일이 붙고, 링크가 없으면 음표로 떨어진다',
  editThumb.length === 2 && editThumb[0][0] === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg'
  && editThumb[0][1] === 'lazy' && editThumb[1][0] === 'fallback', JSON.stringify(editThumb));

await ev(`${byText('저장')}.click()`); await sleep(1000);
await tabClick('찬양'); await sleep(400);
const viewThumb = await ev(`(() => {
  const rows = [...document.querySelectorAll('.worship-song-view')];
  const img = rows[0]?.querySelector('img.worship-song-thumb');
  const a = rows[0]?.querySelector('a.worship-song-link');
  return {
    src: img?.getAttribute('src') || null, lazy: img?.getAttribute('loading') || null,
    size: img ? [Math.round(img.getBoundingClientRect().width), Math.round(img.getBoundingClientRect().height)] : null,
    href: a?.getAttribute('href') || null, target: a?.getAttribute('target') || null,
    fallback: !!rows[1]?.querySelector('.worship-song-thumb-fallback'),
  };
})()`);
check('보기 목록의 곡 줄에 64x36 썸네일이 붙는다',
  viewThumb.src === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg' && viewThumb.lazy === 'lazy'
  && JSON.stringify(viewThumb.size) === '[64,36]', JSON.stringify(viewThumb));
check('제목을 누르면 그 유튜브 영상이 새 탭으로 열린다',
  viewThumb.href === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' && viewThumb.target === '_blank',
  JSON.stringify([viewThumb.href, viewThumb.target]));
check('링크 없는 곡은 썸네일 자리에 음표가 앉는다', viewThumb.fallback === true, String(viewThumb.fallback));
await send('Emulation.clearDeviceMetricsOverride');

// ── 15) 발행본 보기 — 말씀이 어느 폭에서도 넘치지 않고 판 폭을 쓴다 ────────
// 사용자 요청 2026-09-06: "말씀 나오는 부분도 반응형 잘 적용되게". 편집 폼은 회차 9-a에서
// 폭을 채웠는데 **보기 화면의 본문**은 42rem에 묶여 있어 1440에서 오른쪽 726px이 비었다
// (§6-9-k). 지금은 상자가 판 폭을 다 쓰고 넓어지면 두 단으로 흐른다.
const WORD_AT = `(() => {
  const panel = document.querySelector('.worship-tabpanel');
  const body = document.querySelector('.worship-passage');
  const cols = document.querySelector('.worship-passage-cols');
  const verse = document.querySelector('.worship-verse');
  if (!panel || !body || !verse) return null;
  const w = (e) => Math.round(e.getBoundingClientRect().width);
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    outside: [...panel.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length,
    panel: w(panel), body: w(body), verse: w(verse),
    cols: cols ? Number(getComputedStyle(cols).columnCount) || 1 : 0,
  };
})()`;
const wordAt = {};
for (const width of [375, 768, 1024, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(450);
  await tabClick('말씀'); await sleep(420);
  wordAt[width] = await ev(WORD_AT);
}
await send('Emulation.clearDeviceMetricsOverride');
await sleep(400);
const wordBad = Object.entries(wordAt).filter(([, v]) => !v || v.overflow > 0 || v.outside > 0
  || Math.abs(v.panel - v.body) > 1);
check('발행본 말씀은 375~1440에서 넘치지 않고 본문이 판 폭을 그대로 쓴다',
  wordBad.length === 0, JSON.stringify(wordBad.length ? wordBad : wordAt));
// 폭을 다 쓰되 **읽는 폭**은 지킨다 — 좁으면 한 단, 넓으면 두 단이고 한 단은 720px 이하다
// 한 단의 상한은 **실측에서 온다**: 768에서 한 단이 726px(≈52자)이고, 1024부터 두 단이
// 되어 471·684px이다. 그보다 넓은 한 줄은 눈이 다음 줄 머리를 잃는다.
const measureBad = Object.entries(wordAt).filter(([w, v]) => !v || v.verse > 730 || v.verse < 300
  || v.cols !== (Number(w) >= 1024 ? 2 : 1));
check('좁으면 한 단 · 1024부터 두 단, 한 단은 읽는 폭 안에 머문다',
  measureBad.length === 0,
  JSON.stringify(Object.entries(wordAt).map(([w, v]) => [w, v && v.cols, v && v.verse])));

// 예배 노트와 말씀 묵상은 **같은 부품**을 쓴다(사용자 재강조 2026-09-03).
// 지역 사본을 다시 만들면 두 화면이 조용히 갈라지므로 소스로 못 박는다.
const sameParts = await ev(`(async () => {
  const one = async (u) => (await fetch(u)).text();
  const [wor, word] = await Promise.all([one('/src/components/worshipNote.jsx'), one('/src/views/wordView.jsx')]);
  const has = (t) => t.includes('/src/components/ShareToggle.jsx');
  const local = (t) => /function ShareToggle\\s*\\(/.test(t);
  return { worImports: has(wor), wordImports: has(word), worLocal: local(wor), wordLocal: local(word) };
})()`, true);
check('예배 노트와 말씀 묵상이 같은 공유 부품을 import한다',
  sameParts.worImports === true && sameParts.wordImports === true, JSON.stringify(sameParts));
check('어느 화면에도 지역 사본이 남아 있지 않다',
  sameParts.worLocal === false && sameParts.wordLocal === false, JSON.stringify(sameParts));

// ── 16) 줄바꿈 고아 · 큐시트 · 목록 출석 수 (2026-09-07) ────────────────────
// **한 줄에 하나만 서 있는 줄이 고아다.** 유튜브 가져오기 버튼이 좁은 화면에서 둘째 줄
// 오른쪽에 혼자 섰고(사용자 지적), 담당자·찬양 줄의 순서 도구도 같은 모양이었다.
// 재는 것은 '줄마다 몇 개가 서 있나'다 — `items-center`라 가운데선으로 줄을 가른다.
// **되돌리기**: worship-song-import를 `flex-wrap` + `basis-full`로 되돌리면 375에서 [1,1]이 나온다.
const ORPHAN = (sel) => `(() => {
  const rows = [...document.querySelectorAll(${JSON.stringify(sel)})].slice(0, 2);
  return rows.map(row => {
    const lines = new Map();
    for (const k of row.children) {
      const r = k.getBoundingClientRect();
      if (r.width <= 0) continue;
      const key = Math.round((r.top + r.bottom) / 16);
      lines.set(key, (lines.get(key) || 0) + 1);
    }
    return [...lines.values()];
  });
})()`;

await ev(plant(null));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
await waitFor(HAS_EDIT);
await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(900);

const orphanRows = [];
for (const width of [375, 414, 768, 1440]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
  await sleep(420);
  await tabClick('찬양'); await sleep(380);
  orphanRows.push([width, '가져오기', await ev(ORPHAN('.worship-song-import'))]);
  orphanRows.push([width, '찬양 줄', await ev(ORPHAN('.worship-song-row'))]);
  await tabClick('담당자'); await sleep(380);
  orphanRows.push([width, '담당자 줄', await ev(ORPHAN('.worship-role-edit'))]);
}
const orphanBad = orphanRows.filter(([, , rows]) => !rows.length || rows.some(lines => lines.some(n => n < 2)));
check('편집 줄에 혼자 서는 도막이 없다(가져오기 버튼·순서 도구)',
  orphanBad.length === 0, JSON.stringify(orphanBad.length ? orphanBad : orphanRows.filter(r => r[0] === 375)));
// 좁은 화면에서는 라벨이 '가져오기'로 줄고 전체 문구는 title에 남는다(기능을 숨기지 않는다 · §8)
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(400); await tabClick('찬양'); await sleep(380);
const pullNarrow = await ev(`(() => {
  const b = document.querySelector('.worship-song-pull');
  return { label: b.innerText.replace(/\\s+/g, ' ').trim(), title: b.title };
})()`);
check('좁은 화면의 가져오기 버튼은 라벨만 줄고 전체 문구는 title에 남는다',
  pullNarrow.label === '가져오기' && pullNarrow.title === '유튜브 재생목록에서 가져오기', JSON.stringify(pullNarrow));

// 찬양 줄이 두 줄로 접힐 때(640 미만) **둘째 줄은 번호 칸 밑에서 시작하지 않는다** —
// 링크 칸이 x=12에서 시작해 제목 칸(x=38)과 왼쪽이 어긋났다(실측 2026-09-08).
// **되돌리기**: worship-song-linkbox의 `ml-[1.625rem] sm:ml-0`을 빼면 26px 어긋난다.
const songIndent = await ev(`(() => {
  const row = document.querySelector('.worship-song-row');
  if (!row) return null;
  const t = row.querySelector('input[aria-label="찬양 제목"]');
  const b = row.querySelector('.worship-song-linkbox');
  if (!t || !b) return null;
  const tr = t.getBoundingClientRect(), br = b.getBoundingClientRect();
  return { titleLeft: Math.round(tr.left), boxLeft: Math.round(br.left), wrapped: Math.round(br.top - tr.top) > 8 };
})()`);
check('좁은 화면에서 접힌 찬양 줄의 링크 칸이 제목 칸과 왼쪽을 맞춘다',
  !!songIndent && songIndent.wrapped === true && songIndent.titleLeft === songIndent.boxLeft,
  JSON.stringify(songIndent));

// ── '1주 전에 했던 곡' 표는 **제목 칸 안에 뜬다** (사용자 지적 2026-09-22) ──────
// 처음에는 줄에 끼워 넣었더니 표가 선 줄만 앞뒤 칸이 표 너비만큼 밀려 층이 졌다.
// 지금은 제목 칸 위에 얹히고 글자는 padding으로 물러난다 — **링크 칸은 안 움직인다.**
// 되돌리기: worship-song-ago의 `absolute`를 빼면(줄의 형제로 돌리면) 둘째가 깨진다.
// s1의 첫 곡('주 은혜임을')과 같은 곡을 지난주 발행본에 심어 표를 띄운다.
{
  const prev = new Date(Date.parse(`${PAST1}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  await ev(rePlant({ services: [...seed.services, {
    id: 's-prev', kind: 'sunday', service_date: prev, status: 'published',
    title: '지난 주', passage_ref: '', preacher: '', roles: [], notices: [],
    songs: [{ title: '주 은혜임을', link: 'https://youtu.be/PREVLINK' }],
  }] }));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
  await ev(GO); await waitFor(HAS_CARD);
  await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
  await waitFor(HAS_EDIT);
  await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(900);
  await tabClick('찬양'); await sleep(420);
  const ago = await ev(`(() => {
    const rows = [...document.querySelectorAll('.worship-song-row')];
    const at = (r) => {
      const t = r.querySelector('input[aria-label="찬양 제목"]');
      const b = r.querySelector('.worship-song-linkbox');
      const g = r.querySelector('.worship-song-ago');
      return {
        badge: !!g,
        inTitleBox: !!(g && g.closest('.worship-song-titlebox')),
        inside: !!(g && t && Math.round(g.getBoundingClientRect().right) <= Math.round(t.getBoundingClientRect().right) + 1),
        padRight: t ? Math.round(parseFloat(getComputedStyle(t).paddingRight)) : -1,
        boxLeft: b ? Math.round(b.getBoundingClientRect().left) : -1,
      };
    };
    return { n: rows.length, rows: rows.map(at) };
  })()`);
  const withBadge = (ago.rows || []).filter(r => r.badge);
  const without = (ago.rows || []).filter(r => !r.badge);
  check('최근에 부른 곡 표가 뜬다(지난주에 부른 곡 한 줄)',
    ago.n >= 2 && withBadge.length === 1 && without.length >= 1, JSON.stringify(ago));
  check('그 표는 제목 칸 안에 얹히고 링크 칸을 밀지 않는다',
    withBadge.length === 1 && withBadge[0].inTitleBox && withBadge[0].inside
    && without.length >= 1 && withBadge[0].boxLeft === without[0].boxLeft,
    JSON.stringify(ago));
  check('표가 뜬 칸은 글자가 그만큼 물러난다(겹치지 않는다)',
    withBadge.length === 1 && withBadge[0].padRight > 60
    && without.length >= 1 && without[0].padRight < 20,
    JSON.stringify(ago.rows));
  // 칩을 누르면 **링크까지** 들어온다(사용자 요청 2026-09-22)
  const chip = await ev(`(() => {
    const b = document.querySelector('.worship-song-chip');
    if (!b) return null;
    b.click();
    return true;
  })()`);
  await sleep(1500);
  const added = await ev(`(() => {
    const rows = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1').songs || [];
    return rows[rows.length - 1] || null;
  })()`);
  check('최근 곡 칩을 누르면 제목과 유튜브 링크가 같이 들어온다',
    chip === true && added && added.title === '주 은혜임을' && added.link === 'https://youtu.be/PREVLINK',
    JSON.stringify(added));
  // 심은 것을 도로 걷는다 — 뒤 검사들이 원래 시드를 본다
  await ev(rePlant({ services: seed.services }));
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
  await ev(GO); await waitFor(HAS_CARD);
  await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
  await waitFor(HAS_EDIT);
  await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(900);
}

// 큐시트 — 링크 한 칸(0053)과 파일(0054)을 **한 카드**에 세운다.
// **되돌리기**: CueSheetEdit의 docEmbedKind 게이트를 빼면 아무 주소나 담겨 첫 검사가 깨진다.
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(400); await tabClick('말씀'); await sleep(420);
await ev(typeIn('input[aria-label="큐시트 링크"]', 'https://example.com/cue'));
await sleep(1500);
const cueBad = await ev(`(() => ({
  msg: document.querySelector('.worship-cue-bad')?.textContent.trim() || '',
  stored: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1').cue_sheet || null,
}))()`);
check('구글 문서·시트 링크가 아니면 그 자리에서 말하고 담지 않는다',
  cueBad.msg === '구글 문서·시트 링크만 붙일 수 있어요' && !cueBad.stored, JSON.stringify(cueBad));

await ev(typeIn('input[aria-label="큐시트 링크"]', 'https://docs.google.com/document/d/abc123/edit'));
await sleep(250);
await ev(typeIn('input[aria-label="큐시트 제목"]', '9월 6일 큐시트'));
await sleep(1600);
const cueOk = await ev(`(() => ({
  msg: !!document.querySelector('.worship-cue-bad'),
  stored: JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1').cue_sheet || null,
}))()`);
check('구글 문서 링크와 제목이 주보 행의 한 칸에 담긴다',
  cueOk.msg === false && String(cueOk.stored?.url).includes('docs.google.com')
  && cueOk.stored?.title === '9월 6일 큐시트', JSON.stringify(cueOk));

// 큐시트에는 비밀번호가 없다(사용자 결정 2026-09-08) — 편집 칸도 잠금 표시도 없어야 한다
check('큐시트에는 비밀번호 칸이 없다', await ev(`!document.querySelector('input[aria-label="큐시트 비밀번호"]') && !document.querySelector('.worship-cue-lock')`));

await ev(`${byText('저장')}.click()`); await sleep(1000);
await tabClick('말씀'); await sleep(420);
const cueView = await ev(`(() => {
  const box = document.querySelector('.worship-cue');
  if (!box) return null;
  const fileRow = box.querySelector('.worship-cue-file-row');
  return { label: box.querySelector('.worship-cue-label')?.textContent.trim() || '',
    title: box.querySelector('.worship-cue-title')?.textContent.trim() || '',
    open: box.querySelector('.worship-cue-open')?.textContent.trim() || '',
    files: box.querySelectorAll('.worship-cue-file-row').length,
    fileName: fileRow?.querySelector('.worship-cue-file-name')?.textContent.trim() || '',
    fileMeta: fileRow?.querySelector('.worship-cue-file-meta')?.textContent.trim() || '',
    fileOpen: fileRow?.querySelector('.worship-cue-file-open')?.textContent.trim() || '',
    // 링크 줄과 파일 줄은 **한 카드 안에 세로로** 선다(카드를 갈라 두지 않는다)
    stacked: (() => {
      const link = box.querySelector('.worship-cue-row');
      return !!link && !!fileRow
        && fileRow.getBoundingClientRect().top >= link.getBoundingClientRect().bottom - 1;
    })(),
    overflow: Math.round(box.getBoundingClientRect().right - document.querySelector('.worship-tabpanel').getBoundingClientRect().right) };
})()`);
check('보기 모드에서는 제목과 열기가 한 줄로 선다',
  !!cueView && cueView.label === '큐시트' && cueView.title === '9월 6일 큐시트'
  && cueView.open === '열기' && cueView.overflow <= 0, JSON.stringify(cueView));
// 링크와 파일이 **한 카드**에 같이 선다(사용자 요구 2026-09-08 "링크로도 걸 수 있게
// 해주고, 파일 업로드로도 첨부할 수 있게도"). 파일 줄의 크기 표기는 송폼·업무 첨부와
// 한 벌이다(components/fileRow.jsx).
// **되돌리기**: CueSheetView에 files를 안 넘기면 파일 줄이 사라져 이 검사가 깨진다.
check('큐시트 카드에 링크 줄과 파일 줄이 같이 선다',
  !!cueView && cueView.files === 1 && cueView.fileName === '9월 6일 큐시트.pdf'
  && cueView.fileMeta === '512 KB' && cueView.fileOpen === '보기' && cueView.stacked === true,
  JSON.stringify(cueView));
// 파일 줄은 송폼과 **같은 창**으로 열린다(FilePreviewModal · 첨부와 한 벌)
await ev(`document.querySelector('.worship-cue-file-open').click()`); await sleep(800);
const cuePrev = await ev(`(() => {
  // 미리보기 창은 첨부와 같은 부품이라(FilePreviewModal) 전용 클래스가 없다 —
  // 화면을 덮는 상자 중 그 파일 이름을 머리에 단 것을 찾는다.
  const m = [...document.querySelectorAll('div.fixed.inset-0')]
    .find(d => d.innerText.includes('9월 6일 큐시트.pdf'));
  return { open: !!m, close: !!m && !!m.querySelector('button[title="닫기"]') };
})()`);
check('큐시트 파일 줄을 누르면 송폼과 같은 미리보기 창이 열린다',
  cuePrev.open === true && cuePrev.close === true, JSON.stringify(cuePrev));
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(500);

// 목록 카드의 출석 수 — **지난 발행본에만** 붙는다(오늘·앞으로 올 예배의 '0명'은 뜻이 없다).
// 카드마다 세지 않고 표를 한 번씩 읽어 센다(worship.fetchAttendanceCounts).
await ev(`${byText('목록으로')}.click()`); await sleep(1000);
const listAtt = await ev(`(() => [...document.querySelectorAll('.worship-card')].map(c => [
  c.querySelector('.worship-card-title')?.textContent.trim(),
  c.querySelector('.worship-card-att')?.textContent.trim() || null,
]))()`);
check('지난 발행본 카드에 출석 수가 붙는다',
  JSON.stringify(listAtt) === JSON.stringify([['흔들리지 않는 기쁨', '출석 1명'], ['깨어 기도하라', null]]),
  JSON.stringify(listAtt));

// ── 16-b) 큐시트를 **구글 문서에서 편집** (2026-09-10) ─────────────────────
// 사용자 신고: "Apps Script로 편집 권한을 줬는데 주보에서 수정이 안 된다."
// 앱 안 창은 iframe이고 그 안의 구글은 **브라우저의 구글 로그인 상태(서드파티 쿠키)** 를
// 쓴다 — 아이폰 사파리·카카오 인앱·시크릿은 그것을 막아 읽기 화면이 뜨고, 앱 안에서는
// 구조적으로 못 고친다. 그래서 자격자에게는 **새 탭**으로 여는 버튼을 언제나 둔다(§8).
// 자격이 없는 사람에게는 그 버튼이 없다.
//
// 시드의 f2는 PDF라 구글 사본이 없다(위 검사들이 그 모양에 매여 있다) — 이 갈래는
// `preview_file_id`가 있는 **문서** 큐시트여야 서므로 파일 줄만 갈아 심는다.
// 게스트 자격은 `me`가 말한다(worship.fetchWorshipPerms) — canEditCue는 기본값에 없다.
const plantCueDoc = (canEditCue) => `(() => {
  const g = JSON.parse(${JSON.stringify(JSON.stringify(seed))});
  g.files = [g.files[0], { id: 'f9', service_id: 's1', kind: 'cuesheet', name: '큐시트 원고.docx',
    size_bytes: 65536, source: 'local', preview_file_id: 'COPY9' }];
  g.me = { canEdit: true, canCheckAll: true, ledGroupIds: [], canCheck: true, canEditCue: ${canEditCue} };
  localStorage.setItem('church_worship_v1', JSON.stringify(g));
  localStorage.setItem('theme', 'light');
})()`;
const cueEditBtn = `(() => {
  const m = [...document.querySelectorAll('div.fixed.inset-0')].find(d => d.innerText.includes('큐시트 원고.docx'));
  const a = m && [...m.querySelectorAll('a')].find(x => x.textContent.trim() === '구글 문서에서 편집');
  return { open: !!m, btn: !!a, href: a?.getAttribute('href') || '',
    blank: a?.getAttribute('target') || '', rel: a?.getAttribute('rel') || '' };
})()`;
const openCueDoc = async (canEditCue) => {
  await ev(plantCueDoc(canEditCue));
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=s1` });
  await wait('Page.loadEventFired'); await sleep(1500);
  await waitFor(HAS_DETAIL, 8000);
  await tabClick('말씀'); await sleep(400);
  await waitFor(`!!document.querySelector('.worship-cue-file-open')`, 6000);
  await ev(`document.querySelector('.worship-cue-file-open').click()`); await sleep(900);
  return ev(cueEditBtn);
};
const cueDocPastor = await openCueDoc(true);
// **되돌리기**: FilePreviewModal의 editHref를 지우거나 canEditCopy를 빼면 이 검사가 깨진다.
check("교역자·마스터에게는 '구글 문서에서 편집'이 새 탭으로 뜬다",
  cueDocPastor.open === true && cueDocPastor.btn === true
  && cueDocPastor.href === 'https://docs.google.com/document/d/COPY9/edit'
  && cueDocPastor.blank === '_blank' && cueDocPastor.rel === 'noreferrer',
  JSON.stringify(cueDocPastor));
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(400);
const cueDocPlain = await openCueDoc(false);
check('자격이 없으면 그 버튼이 없다(보기만)',
  cueDocPlain.open === true && cueDocPlain.btn === false, JSON.stringify(cueDocPlain));
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(400);

// ── 17) 딥링크 · 썸네일 자리 (2026-09-07) ──────────────────────────────────
// 알림에서 온 `/?p=worship&s=<주보 id>`는 목록이 아니라 **그 주보 상세**를 연다(0053의
// notifications.link). 주소의 나머지 값은 App이 주소를 정리하면서 사라지므로,
// entryQuery가 모듈 로드 때 붙잡아 두고 화면이 마운트되며 가져간다.
// **되돌리기**: worshipView의 takeEntryParam('s') 이펙트를 지우면 목록에서 멈춘다.
await ev(plant(null));
await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=s2` });
await wait('Page.loadEventFired'); await sleep(1800);
await waitFor(HAS_DETAIL, 8000);
const deep = await ev(`(() => ({
  detail: !!document.querySelector('.worship-detail'),
  // 발행본은 종이부터 열린다 — 제목은 종이의 것이다(옛 말씀 탭 h3도 같이 받는다)
  title: document.querySelector('.worship-tabpanel .paper-wt, .worship-tabpanel h3')?.textContent.trim() || '',
  search: window.location.search,
}))()`);
check('알림 딥링크(?p=worship&s=…)가 그 주보 상세를 연다',
  deep.detail === true && deep.title === '깨어 기도하라', JSON.stringify(deep));
// 같은 주소로 두 번 열리지 않는다 — takeEntryParam이 한 번 읽고 지운다
await ev(`${byText('목록으로')}?.click()`); await sleep(900);
const deepAgain = await ev(`!!document.querySelector('.worship-detail')`);
check('한 번 읽은 딥링크는 목록으로 나온 뒤 다시 열리지 않는다', deepAgain === false, String(deepAgain));

// 썸네일 자리 — 그림이 도착하기 전에도 같은 크기의 상자가 자리를 지키고, 도착하면
// 짧게 밝아진다(뿅 뜨지 않게). **되돌리기**: img를 감싸개 없이 그대로 두면 상자가 없다.
await ev(`document.querySelector('.worship-card')?.click()`); await waitFor(HAS_DETAIL);
await tabClick('찬양'); await sleep(500);
const thumb = await ev(`(() => {
  const box = document.querySelector('.worship-song-thumbbox');
  const img = box && box.querySelector('.worship-song-thumb');
  if (!img) return null;
  const b = box.getBoundingClientRect(), cs = getComputedStyle(img);
  return { w: Math.round(b.width), h: Math.round(b.height),
    fades: cs.transitionProperty.includes('opacity') && parseFloat(cs.transitionDuration) > 0,
    opacity: Number(cs.opacity) };
})()`);
check('썸네일은 같은 크기 상자 안에서 짧게 밝아진다(자리를 먼저 잡는다)',
  !!thumb && thumb.w === 64 && thumb.h === 36 && thumb.fades === true, JSON.stringify(thumb));

// ── 18) 스켈레톤은 목록이 설 자리를 그대로 잡는다 (2026-09-08) ──────────────
// 첫 진입 스켈레톤에 거르기 칩 줄이 없어서, 목록이 도착하는 순간 카드가 통째로 42px쯤
// 아래로 뛰었다. 스켈레톤은 '기다리는 그림'이 아니라 **자리를 지키는 그림**이다
// (홈 카드가 자리마다 따로 서는 것과 같은 판단).
// **읽기만 하는 사람으로 잰다** — '작성 중인 주보 N건' 줄은 자격과 초안 수가 정하는
// 값이라 스켈레톤이 미리 알 수 없다(비워 두면 초안이 없는 사람에게 빈 띠가 남는다).
// **되돌리기**: worshipView의 LOADING에서 `.worship-loading-chips` 줄을 빼면 40px 넘게 어긋난다.
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await ev(plant({ canEdit: false, canCheckAll: false, ledGroupIds: [], canCheck: false }));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
// **재는 것은 카드가 아니라 카드 격자다** — `.worship-card`는 `.dc-card` 등장 연출로
// 5px 내려온 채 그려지는 프레임이 있어서(§4.2) 그 값으로 견주면 늘 5px 어긋난다.
// 스켈레톤은 게스트에서 **한 프레임**만 서 있다(localStorage는 곧바로 답한다) — rAF로 훑으면
// 그 사이에 목록이 끼어들어 못 보는 판이 있다(기계가 느릴 때 실제로 null이 나왔다). 그래서
// 누르기 **전에** MutationObserver를 심어 스켈레톤이 문서에 꽂히는 그 순간 자리를 적는다(tests/home.mjs와 같은 방식).
const skelFit = await ev(`(async () => {
  let skel = null, chips = null, card = null;
  const ob = new MutationObserver(() => {
    if (skel !== null) return;
    const g = document.querySelector('.worship-loading-cards');
    if (g) { skel = Math.round(g.getBoundingClientRect().top); chips = !!document.querySelector('.worship-loading-chips'); }
  });
  ob.observe(document.body, { childList: true, subtree: true });
  ${byText('예배')}.click();
  for (let i = 0; i < 120 && card === null; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const g2 = document.querySelector('.worship-list .grid');
    if (g2 && document.querySelector('.worship-card')) card = Math.round(g2.getBoundingClientRect().top);
  }
  ob.disconnect();
  return { skel, chips, card };
})()`, true);
check('첫 진입 스켈레톤이 목록 카드가 설 자리를 그대로 잡는다(칩 줄 포함)',
  skelFit.chips === true && skelFit.skel !== null && skelFit.card !== null
  && Math.abs(skelFit.skel - skelFit.card) <= 4, JSON.stringify(skelFit));

// ★ 카드 뼈대 높이 = 실제 카드 높이(19차 2026-10-07 · 사용자 허락) — 뼈대 86px · 실제 76.8px이던 때 폰 한 열에서
// 카드가 도착하는 순간 카드마다 9px씩 위로 당겨졌다(셋이면 마지막 카드 위가 28px). 위 검사는 격자의 **위**만 본다.
// **되돌리기**: worshipView LOADING의 h-[76.8px]을 h-[86px]로 되돌리면 깨진다.
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
const cardBone = await ev(`(async () => {
  let bone = null, card = null;
  const ob = new MutationObserver(() => {
    const b = document.querySelector('.worship-loading-cards > *');
    if (b && bone === null) bone = b.getBoundingClientRect().height;
  });
  ob.observe(document.body, { childList: true, subtree: true });
  ${GO};
  for (let i = 0; i < 120 && card === null; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const c = document.querySelector('.worship-card');
    if (c) card = c.getBoundingClientRect().height;
  }
  ob.disconnect();
  return { bone, card };
})()`, true);
check('★ 첫 진입 카드 뼈대가 실제 카드와 같은 높이다(375 한 열 · ±2px)',
  cardBone.bone !== null && cardBone.card !== null && Math.abs(cardBone.bone - cardBone.card) <= 2, JSON.stringify(cardBone));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ── 19) 출석 메모도 트랙을 다 쓴다 (§6-9-k) ────────────────────────────────
// `max-w-[42rem]`이던 때는 1440에서 이 구역만 672px에서 멈춰 오른쪽 726px이 비었다 —
// 같은 화면의 순 묶음·손님 줄은 이미 폭을 다 쓰고 있었다(주보 편집 폼 46rem · 본문
// 42rem에 이어 세 번째다). **되돌리기**: att-note에 max-w를 다시 붙이면 깨진다.
await ev(plant(null));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
await waitFor(HAS_ATT); await ev(`document.querySelector('.worship-att-open').click()`); await sleep(800);
const attFill = await ev(`(() => {
  const s = document.querySelector('.att-note'), g = document.querySelector('.att-guests');
  if (!s || !g) return null;
  return { note: Math.round(s.getBoundingClientRect().width), guests: Math.round(g.getBoundingClientRect().width) };
})()`);
check('출석 메모 구역이 출석 화면의 폭을 다 쓴다',
  !!attFill && attFill.note === attFill.guests && attFill.note > 1000, JSON.stringify(attFill));

// ── 20) 본문이 오기 전 자리도 글 덩이 모양이다 (2026-09-08) ────────────────
// 글자 한 줄('본문을 받는 중')로 두면 본문이 도착할 때 아래 것들이 통째로 밀린다 —
// 말씀 화면이 2026-09-01에 같은 지적('출렁임')을 받고 PassageSkeleton으로 고친 자리인데
// 주보 쪽만 옛 모양으로 남아 있었다. **되돌리기**: PassageBody의 대기 갈래를 <p> 한 줄로
// 돌리면 `.worship-passage-wait`이 사라져 이 줄이 깨진다.
await ev(plant(null));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
const waitBox = await ev(`(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms));
  document.querySelector('.worship-card').click();
  // 발행본은 주보 탭부터라 PassageBody의 대기 자리를 보려면 말씀 탭으로 옮긴다
  for (let i = 0; i < 60 && !document.querySelector('.worship-tab'); i++) await w(30);
  [...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === '말씀')?.click();
  let seen = null;
  for (let i = 0; i < 90; i++) {
    await new Promise(r => requestAnimationFrame(r));
    const el = document.querySelector('.worship-passage-wait');
    if (el && seen === null) seen = { h: Math.round(el.getBoundingClientRect().height), bones: el.querySelectorAll('.dc-skeleton').length };
    if (document.querySelector('.worship-verse')) break;
  }
  return seen;
})()`, true);
check('본문이 오기 전에는 글 덩이 모양 뼈대가 그 자리를 지킨다',
  !!waitBox && waitBox.bones >= 4 && waitBox.h > 100, JSON.stringify(waitBox));

// ── 21) 찬양 — 재생목록 줄 정렬 · 재생목록 지우기 (사용자 지적 2026-09-09) ──
// 둘 다 s1(발행본 — 재생목록 하나와 곡 둘이 심겨 있다)에서 본다. 앞 절들이 s1의 찬양을
// 건드리지 않고, 여기서 다시 심으므로 시드 그대로다.
await ev(plant(null));
await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1400);
await ev(GO); await waitFor(HAS_CARD);
await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
await tabClick('찬양'); await sleep(400);

// '재생목록 열기'는 인도자 글자와 **같은 높이에** 선다. 예전에는 줄이 items-baseline이라
// inline-flex인 링크의 기준선이 **아이콘 밑동**이 되어 아이콘과 글자가 통째로 몇 px 위로
// 떠올랐다(사용자 지적 — "'재생목록 열기' 버튼이 옆의 인도자랑 정렬이 안 맞는데").
// **되돌리기**: PraiseHead의 items-center를 items-baseline으로 되돌리면 여기서 잡힌다.
const PRAISE_MID = `(() => {
  const head = document.querySelector('.worship-praise-head');
  const lead = head && head.querySelector('.worship-praise-leader');
  const link = head && head.querySelector('.worship-praise-playlist');
  const icon = link && link.querySelector('svg');
  if (!lead || !link || !icon) return null;
  const mid = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
  const r10 = (v) => Math.round(v * 10) / 10;
  return {
    link: r10(Math.abs(mid(lead) - mid(link))),
    icon: r10(Math.abs(mid(lead) - mid(icon))),
    sameRow: Math.abs(mid(lead) - mid(link)) < 12,
  };
})()`;
const praiseMidWide = await ev(PRAISE_MID);
check('1440 — 재생목록 링크와 아이콘이 인도자 글자와 세로 가운데가 같다',
  !!praiseMidWide && praiseMidWide.link <= 1 && praiseMidWide.icon <= 1, JSON.stringify(praiseMidWide));
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
await sleep(700);
const praiseMidMob = await ev(PRAISE_MID);
check('375 — 재생목록 링크가 인도자와 같은 줄에 서고 가운데도 같다',
  !!praiseMidMob && praiseMidMob.sameRow === true
  && praiseMidMob.link <= 1 && praiseMidMob.icon <= 1, JSON.stringify(praiseMidMob));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(600);

// 재생목록이 잘못 들어왔으면 **그 주소만** 뗀다(사용자 지시 — "재생목록으로 가져오긴
// 했는데 재생목록이 잘못 되었으면 이를 삭제도 할 수 있는 구조로"). 가져온 곡은 그대로다 —
// 곡은 줄마다 지우는 길이 이미 있다.
// **되돌리기**: SongsEdit의 url 초깃값을 ''로 되돌리면 칸이 비어 × 가 서지 않는다.
await ev(`${byText('수정')}.click()`); await sleep(900);
await tabClick('찬양'); await sleep(400);
const listBefore = await ev(`(() => {
  const box = document.querySelector('.worship-song-urlbox');
  const input = document.querySelector('input[aria-label="유튜브 재생목록 주소"]');
  const row = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1');
  if (!box || !input) return { err: 'no-box' };
  const b = box.getBoundingClientRect();
  const c = document.querySelector('button[aria-label="재생목록 지우기"]');
  return {
    value: input.value,
    clear: !!c,
    // × 는 칸 안 오른쪽 끝이다(칸 밖으로 나가면 도구 줄이 두 덩이로 읽힌다)
    inside: !!c && c.getBoundingClientRect().right <= b.right + 1,
    songs: (row.songs || []).length,
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check('편집 칸에 주보의 재생목록 주소가 그대로 서고 × 가 칸 안에 붙는다',
  !listBefore.err && listBefore.value === 'https://www.youtube.com/playlist?list=PLl2Yb-KJTF0Zq'
  && listBefore.clear === true && listBefore.inside === true && listBefore.songs === 2,
  JSON.stringify(listBefore));
await ev(`document.querySelector('button[aria-label="재생목록 지우기"]').click()`); await sleep(1800);
const listAfter = await ev(`(() => {
  const row = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(s => s.id === 's1');
  return {
    value: document.querySelector('input[aria-label="유튜브 재생목록 주소"]').value,
    clear: !!document.querySelector('button[aria-label="재생목록 지우기"]'),
    saved: row.praise_playlist_url || '',
    songs: (row.songs || []).map(x => x.title),
    pull: document.querySelector('.worship-song-pull').disabled,
  };
})()`);
check('× 를 누르면 재생목록만 지워지고 곡은 그대로 남는다',
  listAfter.value === '' && listAfter.saved === '' && listAfter.clear === false
  && JSON.stringify(listAfter.songs) === JSON.stringify(['주 은혜임을', '나의 반석이신 하나님'])
  && listAfter.pull === true, JSON.stringify(listAfter));
await ev(`${byText('저장')}.click()`); await sleep(1000);
await tabClick('찬양'); await sleep(400);
const listView = await ev(`(() => ({
  playlist: !!document.querySelector('.worship-praise-playlist'),
  songs: document.querySelectorAll('.worship-song-view').length,
  leader: (document.querySelector('.worship-praise-leader') || {}).textContent?.trim() || '',
}))()`);
check('지운 뒤 보기 화면에는 재생목록 줄이 없고 곡과 인도자는 그대로다',
  listView.playlist === false && listView.songs === 2
  && listView.leader === '· 찬양 인도 조해리 부장님', JSON.stringify(listView));

// ── 22) 딥링크로 들어오면 목록이 스치지 않는다 (사용자 지적 2026-09-19) ─────
// "주보 상세로 갈 때 … 바로 넘어가니 자연스럽지 않게 넘어가는 느낌이 살짝 든다."
// §17이 '상세가 열린다'까지 보는 검사라면, 여기는 **그 앞에 무엇이 스쳤는가**를 본다:
// 예전에는 목록(또는 목록 스켈레톤)을 한 번 그린 뒤 상세로 갈아 끼웠다.
//
// 게스트는 localStorage가 곧바로 답해서 그 사이가 한두 프레임이다 — rAF로 훑으면 놓치는
// 판이 있어서(§18의 같은 함정), **문서가 생기기 전에** MutationObserver를 심어 무엇이
// 먼저 꽂혔는지 순서를 적는다(Page.addScriptToEvaluateOnNewDocument).
const watcher = await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__seen = { skel: false, list: false, loading: false, detail: false, order: [] };
  const mark = () => {
    const hit = (sel, k) => { if (!window.__seen[k] && document.querySelector(sel)) { window.__seen[k] = true; window.__seen.order.push(k); } };
    hit('.worship-detail-loading', 'skel');   // 상세 모양 스켈레톤
    hit('.worship-list', 'list');             // 목록
    hit('.worship-loading', 'loading');       // 목록 스켈레톤
    hit('.worship-detail', 'detail');
  };
  // **document를 본다** — 이 스크립트가 도는 때는 <html>조차 아직 없어서
  // document.documentElement가 null이다(관찰 대상이 Node가 아니라고 던진다).
  new MutationObserver(mark).observe(document, { childList: true, subtree: true });
` });
await ev(plant(null));
await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=s1` });
await wait('Page.loadEventFired');
await waitFor(HAS_DETAIL, 8000);
const noFlash = await ev(`(() => ({ ...window.__seen,
  nowDetail: !!document.querySelector('.worship-detail'),
  nowSkel: !!document.querySelector('.worship-detail-loading'),
  nowList: !!document.querySelector('.worship-list') }))()`);
// **되돌리기**(§3-5): worshipView의 `if (wantId) return detailLoading(…);`(또는 그 위
// `wantId ? detailLoading(…) : LOADING`)를 지우면 목록이 먼저 꽂혀 order가 list/loading으로 시작한다.
check('딥링크로 들어오면 목록이 스치지 않고 상세 스켈레톤이 먼저 선다',
  noFlash.skel === true && noFlash.list === false && noFlash.loading === false
  && noFlash.order[0] === 'skel' && noFlash.detail === true
  && noFlash.nowDetail === true && noFlash.nowSkel === false && noFlash.nowList === false,
  JSON.stringify(noFlash));

// 스켈레톤이 **영영 남는 길**이 있으면 안 된다 — 지워졌거나 아직 발행 안 됐거나 주소가
// 틀린 주보는 목록에 끝내 안 나타난다. 새로 읽은 목록에도 없으면 목록으로 떨어진다.
// **되돌리기**: 진입 이펙트 ② 갈래의 `setWantId(null)`을 지우면 스켈레톤이 남아 깨진다.
await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=nope` });
await wait('Page.loadEventFired'); await sleep(2000);
const fellBack = await ev(`(() => ({ list: !!document.querySelector('.worship-list'),
  skel: !!document.querySelector('.worship-detail-loading'),
  detail: !!document.querySelector('.worship-detail'),
  cards: document.querySelectorAll('.worship-card').length }))()`);
check('딥링크의 주보가 목록에 없으면 스켈레톤이 남지 않고 목록으로 떨어진다',
  fellBack.list === true && fellBack.skel === false && fellBack.detail === false && fellBack.cards > 0,
  JSON.stringify(fellBack));
await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: watcher.identifier });

// ── 읽기 실패 자리(D2 · 사용자 결정 2026-09-25) ────────────────────────────
// 캐시 없는 첫 읽기가 실패하면 '발행된 주보가 아직 없어요'가 아니라 같은 그림 + 토스트 첫 줄 +
// errorReason + '다시 시도'가 빈 자리에 서고, 토스트는 띄우지 않는다. 게스트 캐시는 메모리뿐이라
// 새로 연 페이지는 캐시가 없다. 실패는 게스트 저장 자리를 망가뜨려 만든다(services: 1 → 펼치기에서 던진다).
// **되돌리기**: worshipView의 `if (listFailed) { return <ServiceList … failed … /> }`를 지우면
// 스켈레톤이 남고, 에러 이펙트의 `if (cached.data)`를 지우면 토스트가 같이 뜬다.
{
  const logsBefore = logs.length;
  await ev(`localStorage.setItem('church_worship_v1', JSON.stringify({ services: 1 }))`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship` });
  await wait('Page.loadEventFired');
  await waitFor(`!!document.querySelector('.worship-load-failed')`, 8000);
  const failed = await ev(`(() => {
    const box = document.querySelector('.worship-load-failed');
    const btn = box?.querySelector('.load-fail-retry');
    const cs = btn && getComputedStyle(btn);
    return { box: !!box, text: box?.innerText || '', mark: !!box?.querySelector('svg'),
      emptyText: [...document.querySelectorAll('.worship-empty')].some(e => e.innerText.includes('아직 없어요')),
      toast: [...document.querySelectorAll('[data-toast]')].map(t => t.innerText),
      btnFont: cs?.fontSize, btnH: btn ? btn.offsetHeight : 0,
      reasonColor: box && getComputedStyle(box.querySelector('.load-fail-reason')).color,
      muted: getComputedStyle(document.documentElement).getPropertyValue('--app-ink-muted').trim() };
  })()`);
  check('주보 목록 첫 읽기가 실패하면 빈 자리에 실패 두 줄과 다시 시도가 선다(D2)',
    failed.box && failed.mark && failed.text.startsWith('주보 목록을 받지 못했어요')
    && failed.text.includes('다시 시도') && !failed.emptyText && failed.btnFont === '11.5px' && failed.btnH === 29,
    JSON.stringify(failed));
  await sleep(500);
  const toastNow = await ev(`[...document.querySelectorAll('[data-toast]')].map(t => t.innerText)`);
  check('그 실패는 토스트로 한 번 더 말하지 않는다(D2)', failed.toast.length === 0 && toastNow.length === 0, JSON.stringify(toastNow));
  // 다시 시도 — 저장 자리를 되살리고 누르면 그 화면의 읽기만 다시 돈다(페이지를 다시 열지 않는다)
  await ev(`localStorage.setItem('church_worship_v1', JSON.stringify({ services: [] }))`);
  await ev(`document.querySelector('.worship-load-failed .load-fail-retry')?.click()`);
  await waitFor(`!document.querySelector('.worship-load-failed') && !!document.querySelector('.worship-empty')`, 6000);
  const retried = await ev(`(() => ({ failed: !!document.querySelector('.worship-load-failed'),
    empty: document.querySelector('.worship-empty')?.innerText || '' }))()`);
  check('다시 시도를 누르면 목록을 다시 읽고, 비어 있으면 그제야 빈 문구가 선다(D2)',
    !retried.failed && retried.empty.includes('발행된 주보가 아직 없어요'), JSON.stringify(retried));
  // 딥링크로 들어왔는데 목록을 못 읽었다 — 상세 스켈레톤이 영영 남지 않고 실패 자리가 선다
  await ev(`localStorage.setItem('church_worship_v1', JSON.stringify({ services: 1 }))`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=s1` });
  await wait('Page.loadEventFired');
  await waitFor(`!!document.querySelector('.worship-load-failed')`, 8000);
  const deep = await ev(`(() => ({ failed: !!document.querySelector('.worship-load-failed'),
    skel: !!document.querySelector('.worship-detail-loading') }))()`);
  check('딥링크 진입에서 목록을 못 읽어도 상세 스켈레톤이 남지 않고 실패 자리가 선다(D2)',
    deep.failed && !deep.skel, JSON.stringify(deep));
  // 일부러 낸 실패의 콘솔 줄은 이 검사의 몫이다 — 아래 '콘솔 오류 0'에서 뺀다
  const mine = logs.splice(logsBefore).filter(l => !l.includes('[worship] 주보 목록 실패'));
  logs.push(...mine);
  await ev(`localStorage.removeItem('church_worship_v1')`);
}

// ── 쓰기 실패 한 벌(worshipView attempt · 19차 2026-10-07) ─────────────────────
// 핸들러 열일곱이 같은 꼴(콘솔 원문 + 토스트 '무엇을 못 했는지 + 왜' + 실패 값)이라 한 벌로 모았다.
// 저절로 저장되는 주보 수정에서 저장 자리를 망가뜨려 실패를 낸다(services: 1 → 펼치기에서 던진다):
// 콘솔에 `[worship] 주보 저장 실패:` 그대로 · 토스트 첫 줄 · 실패 값(false)이라 저장 칩이 '저장되었어요'로 서지 않는다.
// **되돌리기**: attempt의 console.error 줄을 지우면 깨진다(`return orElse;`를 `return true;`로 바꾸면 칩이 '저장되었어요'로
// 서지만, 그 판에서는 재생목록 가져오기가 true를 곡 목록으로 받아 앞 절에서 스위트가 먼저 멈춘다).
{
  const logsBefore = logs.length;
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(plant(null));
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired'); await sleep(1200);
  await ev(GO); await waitFor(HAS_CARD);
  await ev(`document.querySelector('.worship-card').click()`); await waitFor(HAS_DETAIL);
  await waitFor(`!!document.querySelector('.worship-edit-open')`);
  await ev(`document.querySelector('.worship-edit-open').click()`);
  await waitFor(`!!document.querySelector('input[aria-label="설교 제목"]')`);
  await ev(`localStorage.setItem('church_worship_v1', JSON.stringify({ services: 1 }))`);
  await ev(typeIn('input[aria-label="설교 제목"]', '저장이 안 되는 제목'));
  await sleep(1800);
  const failSave = await ev(`(() => ({
    toast: [...document.querySelectorAll('[data-toast]')].map(t => t.innerText).join(' / '),
    chip: document.querySelector('.worship-head .worship-save-state')?.textContent.trim() ?? null,
  }))()`);
  const mineLogs = logs.slice(logsBefore);
  check('쓰기 실패는 콘솔 원문(같은 글자) · 토스트(무엇을 못 했는지) · 실패 값(저장 칩이 서지 않는다) 한 벌이다(attempt)',
    failSave.toast.includes('주보를 저장하지 못했어요') && failSave.chip === ''
    && mineLogs.some(l => l.startsWith('[worship] 주보 저장 실패:')), JSON.stringify({ ...failSave, logs: mineLogs.map(l => l.slice(0, 60)) }));
  // 일부러 낸 실패의 콘솔 줄은 이 검사의 몫이다 — 아래 '콘솔 오류 0'에서 뺀다
  const rest = logs.splice(logsBefore).filter(l => !l.includes('[worship] 주보 저장 실패'));
  logs.push(...rest);
  await ev(`localStorage.removeItem('church_worship_v1')`);
}

// ── 명단이 오기 전 — 출석 체크는 스켈레톤 · 종이는 이름 자리만 비운다 (2026-10-14 반응형 점검 · PITFALLS 48-a) ──
// 클라우드에서 첫 진입(캐시 없음)에 출석 체크를 열면 `전체 0/0`·순 묶음 없음·빈 메모가 1초 남짓 섰다가 `29/55`로
// 뛰었고, 주보 종이의 섬기는 이들·찬양 인도는 호칭 없이 섰다가 몇 초 뒤 바뀌었다. 게스트는 조회가 마이크로태스크
// 안에 끝나 그 틈이 없다 — 그래서 페이지의 `Promise.all`을 늦춰(worshipView open이 다섯 조회를 그것으로 묶는다)
// 클라우드의 왕복을 흉내 낸다. 새로 연 페이지라 상세 캐시(메모리)가 없다.
// **되돌리기**: worshipView의 `loading={readyId !== service.id}`를 지우면 기다리는 동안 `.att-total`(0/0)이 서서
// 첫 검사가, paper.jsx의 `style={held}`를 지우면 둘째 검사가 깨진다.
{
  const logsBefore = logs.length;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(plant(null));
  // 찬양 첫 곡은 폰에서 두 줄로 접히는 긴 제목으로(아래 아이콘 자리 검사)
  await ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1'));
    g.services.find(s => s.id === 's1').songs[0].title = '아이자야씩스티원 - 나의 만족과 유익을 위해 늘 함께하시는 주님을 찬양합니다';
    localStorage.setItem('church_worship_v1', JSON.stringify(g)); })()`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship` }); await wait('Page.loadEventFired');
  await waitFor(HAS_CARD);
  await ev(`(() => { const all = Promise.all.bind(Promise); window.__holdMs = 2500;
    Promise.all = (xs) => { const p = all(xs); return window.__holdMs ? p.then(v => new Promise(r => setTimeout(() => r(v), window.__holdMs))) : p; }; })()`);
  await ev(`document.querySelector('.worship-card').click()`);
  await waitFor(`!!document.querySelector('.worship-detail .paper-service-2')`, 4000);
  const NAMES = `[...document.querySelectorAll('.paper-service-2 .paper-name')].map(n => [n.textContent, getComputedStyle(n).visibility])`;
  const heldNames = await ev(NAMES);
  const heldPdf = await ev(`document.querySelector('.worship-paper-pdf')?.disabled ?? null`);
  await waitFor(HAS_ATT, 4000); await ev(`document.querySelector('.worship-att-open').click()`);
  await waitFor(`!!document.querySelector('.worship-attendance')`, 3000);
  await sleep(450);   // 등장 연출(.dc-screen — 몇 px 내려와 선다)이 끝난 뒤에 잰다
  const GEO = `(() => { const top = (el) => el ? Math.round(el.getBoundingClientRect().top * 10) / 10 : null;
    const tot = document.querySelector('.att-total, .att-total-wait');
    return { skel: !!document.querySelector('.worship-attendance .att-loading'), total: document.querySelector('.att-total')?.innerText.replace(/\\s+/g, ' ') || '',
      groups: document.querySelectorAll('.att-group-head').length, guests: !!document.querySelector('.att-guests'), note: !!document.querySelector('.att-note'),
      h2: top(document.querySelector('.worship-attendance h2')), tot: top(tot), totH: tot ? Math.round(tot.getBoundingClientRect().height * 10) / 10 : null,
      head: top(document.querySelector('.att-loading > div > div, .att-group-head')) }; })()`;
  const during = await ev(GEO);
  await waitFor(`!!document.querySelector('.att-total')`, 6000);
  const after = await ev(GEO);
  check('명단이 오기 전 출석 체크는 스켈레톤이다 — 0/0·순 묶음·손님·메모가 서지 않는다',
    during.skel && during.total === '' && during.groups === 0 && !during.guests && !during.note, JSON.stringify(during));
  check('명단이 오면 스켈레톤이 걷히고, 머리·집계 줄·첫 순 머리가 그 자리 그대로다',
    !after.skel && after.total === '전체 1/8' && after.groups > 0 && after.h2 === during.h2 && after.tot === during.tot
    && after.totH === during.totH && after.head === during.head, JSON.stringify({ during, after }));
  await ev(`${byText('주보로')}.click()`);
  await waitFor(`!!document.querySelector('.worship-detail .paper-service-2')`, 4000);
  const readyNames = await ev(NAMES);
  await waitFor(`document.querySelector('.worship-paper-pdf')?.disabled === false`, 5000);
  const readyPdf = await ev(`document.querySelector('.worship-paper-pdf')?.disabled ?? null`);
  check('명단이 오기 전 주보 종이의 이름은 자리만 남고(호칭 없는 이름이 보이지 않는다) PDF는 잠긴다',
    heldNames.length === 4 && heldNames.every(([, v]) => v === 'hidden') && heldPdf === true, JSON.stringify({ heldNames, heldPdf }));
  check('명단이 오면 이름이 호칭과 함께 선다',
    readyNames.length === 4 && readyNames.every(([, v]) => v === 'visible')
    && readyNames.some(([t]) => t === '양민혁 전도사님') && readyNames.some(([t]) => t === '조해리 부장님') && readyPdf === false,
    JSON.stringify({ readyNames, readyPdf }));
  await ev(`window.__holdMs = 0`);
  // 찬양 줄의 바깥 링크 아이콘은 **글의 마지막 글자 바로 뒤**다 — 한 줄 제목이든 접힌 제목이든(2026-10-14 반응형 점검).
  // 되돌리기: worship-song-link를 inline-flex 두 칸(글 span + 아이콘)으로 되돌리면 접힌 제목의 아이콘이 줄 오른쪽 끝으로 가 깨진다.
  await ev(`[...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === '찬양').click()`);
  await waitFor(`!!document.querySelector('.worship-song-link .worship-song-ext')`, 3000);
  const ext = await ev(`[...document.querySelectorAll('.worship-song-link')].map(a => {
    const r = document.createRange(); r.selectNodeContents(a.firstChild); const rs = [...r.getClientRects()]; const last = rs[rs.length - 1];
    const i = a.querySelector('.worship-song-ext').getBoundingClientRect();
    return { lines: new Set(rs.map(x => Math.round(x.top))).size, gap: Math.round(i.left - last.right),
      same: Math.abs((i.top + i.bottom) / 2 - (last.top + last.bottom) / 2) <= last.height / 2 }; })`);
  check('찬양 링크 아이콘은 접힌 제목에서도 마지막 글자 바로 뒤다(줄 끝으로 떨어지지 않는다)',
    ext.length >= 1 && ext.some(e => e.lines >= 2) && ext.every(e => e.same && e.gap >= 0 && e.gap <= 10), JSON.stringify(ext));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  logs.push(...logs.splice(logsBefore));
  await ev(`localStorage.removeItem('church_worship_v1')`);
}

// ── 명단이 오기 전 — 담당자 탭·찬양 인도·광고(다음 주 예배 위원)·넘기면서 보기도 이름 자리만 비운다 (2026-10-14 반응형 점검 C3 · PITFALLS 52-c) ──
// 위 블록(48-a)은 종이만 막았다 — 같은 상세의 담당자 탭은 '양민혁'(글자 원)으로 섰다가 '양민혁 전도사님'(사진)으로, 찬양 탭의 '찬양 인도 조해리'는
// '조해리 부장님'으로, 넘기면서 보기의 찬양 인도·섬기는 이들도 그렇게 바뀌었다. 같은 방법(Promise.all을 늦춤)으로 기다리는 동안을 만든다.
// 넘기면서 보기는 모든 장이 DOM에 있고 안 보이는 장은 invisible이라 계산값으로는 못 가른다 — 인라인 visibility를 본다.
// **되돌리기**: worshipDetail RolesTab의 `style={held}`(이름 칸)를 지우면 첫 검사가, PraiseHead의 이름 칸 style을 지우면 둘째가,
// worshipStory의 `story-leader` style을 지우면 넷째가 깨진다.
{
  const logsBefore = logs.length;
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(plant(null));
  await ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1'));
    g.services.find(s => s.id === 's1').notices.push({ title: '다음 주 예배 위원', body: '대표기도: 양민혁' });
    localStorage.setItem('church_worship_v1', JSON.stringify(g)); })()`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship` }); await wait('Page.loadEventFired');
  await waitFor(HAS_CARD);
  await ev(`(() => { const all = Promise.all.bind(Promise); window.__holdMs = 5000;
    Promise.all = (xs) => { const p = all(xs); return window.__holdMs ? p.then(v => new Promise(r => setTimeout(() => r(v), window.__holdMs))) : p; }; })()`);
  await ev(`document.querySelector('.worship-card').click()`);
  await waitFor(`!!document.querySelector('.worship-detail .worship-tab')`, 4000);
  const tabTo = (t) => ev(`[...document.querySelectorAll('.worship-tab')].find(x => x.textContent.trim() === ${JSON.stringify(t)})?.click()`);
  const READ = `({
    roles: [...document.querySelectorAll('.worship-role-row')].map(r => [r.querySelector('.worship-role-name')?.textContent || '', getComputedStyle(r.querySelector('.worship-role-name')).visibility, getComputedStyle(r.querySelector('.worship-role-face')).visibility, getComputedStyle(r.querySelector('span')).visibility]),
    leader: (() => { const n = document.querySelector('.worship-praise-leader-name'); return n ? [n.textContent, getComputedStyle(n).visibility, getComputedStyle(document.querySelector('.worship-praise-leader')).visibility] : null; })(),
    notices: [...document.querySelectorAll('.worship-notice-card')].map(c => [c.querySelector('.worship-notice-title')?.textContent || '', getComputedStyle(c.querySelector('.worship-notice-body')).visibility]),
  })`;
  await tabTo('담당자'); await sleep(150);
  const r1 = await ev(READ);
  await tabTo('찬양'); await sleep(150);
  const r2 = await ev(READ);
  await tabTo('광고'); await sleep(150);
  const r3 = await ev(READ);
  await tabTo('주보'); await waitFor(`document.querySelector('.worship-story-open')?.disabled === false`, 4000);
  await ev(`document.querySelector('.worship-story-open').click()`);
  await waitFor(`!!document.querySelector('.worship-story .story-leader')`, 3000);
  const STORY = `({ leader: document.querySelector('.worship-story .story-leader')?.style.visibility || '',
    names: [...document.querySelectorAll('.worship-story .story-name')].map(n => n.style.visibility || '') })`;
  const s1 = await ev(STORY);
  const stillHeld = await ev(`!!document.querySelector('.worship-detail .paper-service-2 .paper-name') && getComputedStyle(document.querySelector('.paper-service-2 .paper-name')).visibility === 'hidden'`);
  check('명단이 오기 전 담당자 탭은 번호·역할만 서고 얼굴·이름 자리는 비어 있다(호칭 없는 이름이 서지 않는다)',
    stillHeld && r1.roles.length === 3 && r1.roles.every(([, n, f, num]) => n === 'hidden' && f === 'hidden' && num === 'visible'), JSON.stringify(r1.roles));
  check("명단이 오기 전 찬양 탭의 '찬양 인도' 이름 자리도 비어 있다(줄은 선다)",
    !!r2.leader && r2.leader[1] === 'hidden' && r2.leader[2] === 'visible', JSON.stringify(r2.leader));
  check("명단이 오기 전 '다음 주 예배 위원' 광고 글만 비고 다른 광고는 그대로다",
    r3.notices.length === 2 && r3.notices.some(([t, v]) => t === '다음 주 예배 위원' && v === 'hidden')
    && r3.notices.some(([t, v]) => t !== '다음 주 예배 위원' && v === 'visible'), JSON.stringify(r3.notices));
  check('명단이 오기 전 넘기면서 보기의 찬양 인도·섬기는 이들·다음 주 예배 위원 이름 자리도 비어 있다',
    s1.leader === 'hidden' && s1.names.length >= 3 && s1.names.every(v => v === 'hidden'), JSON.stringify(s1));
  await waitFor(`document.querySelector('.worship-story .story-leader')?.style.visibility === ''`, 8000);
  const s2 = await ev(STORY);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(300);
  await tabTo('담당자'); await sleep(150);
  const a1 = await ev(READ);
  await tabTo('찬양'); await sleep(150);
  const a2 = await ev(READ);
  check('명단이 오면 담당자·찬양 인도·넘기면서 보기의 이름이 호칭과 함께 그 자리에 선다',
    s2.leader === '' && s2.names.every(v => v === '')
    && a1.roles.every(([, n, f]) => n === 'visible' && f === 'visible') && a1.roles.some(([t]) => t === '양민혁 전도사님')
    && !!a2.leader && a2.leader[0] === '조해리 부장님' && a2.leader[1] === 'visible', JSON.stringify({ s2, roles: a1.roles, leader: a2.leader }));
  await ev(`window.__holdMs = 0`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  logs.push(...logs.splice(logsBefore));
  await ev(`localStorage.removeItem('church_worship_v1')`);
}


// ── 12) 교회력 · 넘기면서 보기 · 본명 · 내 예배 노트 · 광고 → 달력 (사용자 결정 2026-09-25) ─────
// 저장 자리를 새로 심는다: 지난해 성탄절 주보(흰/금 — 늘 과거라 검사 시기와 무관) + 명단의 본명이
// 계정 표시 이름과 다른 사람(p9 · '하랑Alex' → '이하랑'). 게스트의 명단 행은 그대로 오므로
// roster_name을 직접 싣는다(클라우드는 people.js withDisplayName이 채운다).
// 되돌려서 깨뜨린 것(§3-5): ServicePaper의 story 버튼에서 `md:hidden`을 빼면 '데스크톱에 버튼 없음'이,
// ServiceDetail nameOf의 real(...)을 걷으면 '본명' 줄이, 스토리 onPointerDown의 가장자리 확인을 지우면
// '가장자리 밀기' 줄이 깨진다.
{
  const logsBefore = logs.length;
  const XMAS = `${Y - 1}-12-25`;
  const WDN = ['일', '월', '화', '수', '목', '금', '토'];
  const eveWd = WDN[new Date(Date.UTC(Y - 1, 11, 31)).getUTCDay()];
  const seed2 = JSON.parse(JSON.stringify(seed));
  seed2.people.push({ id: 'p9', name: '하랑Alex', roster_name: '이하랑', profile_id: 'u9', gender: 'm' });
  seed2.services.push({ id: 's9', kind: 'sunday', service_date: XMAS, status: 'published',
    title: '성탄의 기쁨', passage_ref: '누가복음 2:1-14', preacher: '임성빈 전도사님',
    roles: [{ role: '대표기도', personId: 'p9', name: '하랑Alex' }],
    songs: [{ title: '마커스워십 - 오 베들레헴', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, { title: '기쁘다 구주 오셨네 | 찬송가' }],
    praise_leader: '하랑Alex', praise_playlist_url: '',
    notices: [{ title: '다음 주 예배 위원', body: '대표기도: 하랑Alex 형제' },
      { title: '송구영신 예배', body: `12월 31일(${eveWd}) 오후 10시 본당` }, { title: '제목만 광고', body: '' }, { title: '', body: '' }],
    attendance_note: '' });
  seed2.service_notes = [];
  const plant2 = (s) => `(() => { localStorage.setItem('church_worship_v1', ${JSON.stringify(JSON.stringify(s))}); localStorage.setItem('theme', 'light'); })()`;
  const reload = async (w, h) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
    await sleep(600); await ev(GO); await waitFor(HAS_CARD);
  };
  const cardOf = (t) => `[...document.querySelectorAll('.worship-card')].find(c => c.innerText.includes(${JSON.stringify(t)}))`;
  await ev(plant2(seed2));
  await reload(1440, 900);

  // 교회력 — 카드
  const cards = await ev(`(() => { const x = ${cardOf('성탄의 기쁨')}, p = ${cardOf('흔들리지 않는 기쁨')};
    return { x: x?.dataset.season, xDot: !!x?.querySelector('.worship-season-dot'), xImg: x && getComputedStyle(x).backgroundImage.includes('gradient'),
      p: p?.dataset.season, pDot: !!p?.querySelector('.worship-season-dot'), pImg: p && getComputedStyle(p).backgroundImage.includes('gradient') }; })()`);
  check('주보 카드 — 특별 절기는 그 색 물과 6px 점, 연중은 기본 톤 물만(점 없음)',
    cards.x === 'gold' && cards.xDot && cards.xImg && cards.p === 'plain' && !cards.pDot && cards.pImg, JSON.stringify(cards));

  // 연중 주보(s1)의 종이 — 이름 줄은 서고 띠는 인디고 그대로
  await ev(`${cardOf('흔들리지 않는 기쁨')}.click()`); await waitFor(HAS_DETAIL); await sleep(900);
  const plainMast = await ev(`(async () => {
    const m = await import('/src/services/churchYear.js');
    const mast = document.querySelector('.paper-service-1 .paper-mast');
    return { want: m.churchSeason(${JSON.stringify(PAST1)}).name, got: mast?.querySelector('.paper-mast-season')?.textContent.trim(),
      bg: mast && getComputedStyle(mast).backgroundColor, two: document.querySelectorAll('.paper-service-2 .paper-mast-season').length,
      head: document.querySelector('.worship-head')?.dataset.season }; })()`, true);
  check('연중 주보 종이 — 머리 띠에 절기 이름 줄(두 쪽) · 띠는 인디고 · 상세 머리는 기본 톤',
    plainMast.got === plainMast.want && plainMast.bg === 'rgb(33, 49, 131)' && plainMast.two === 1 && plainMast.head === 'plain', JSON.stringify(plainMast));
  const storyBtnDesk = await ev(`(() => { const b = document.querySelector('.worship-story-open'); return b ? getComputedStyle(b).display : 'none-el'; })()`);
  check("'넘기면서 보기'는 데스크톱에 서지 않는다", storyBtnDesk === 'none', storyBtnDesk);
  await ev(`${byText('목록으로')}.click()`); await waitFor(HAS_CARD);

  // 성탄 주보 — 띠 색 · 본명 · 광고 칩
  await ev(`${cardOf('성탄의 기쁨')}.click()`); await waitFor(HAS_DETAIL); await sleep(1000);
  const xmas = await ev(`(() => { const mast = document.querySelector('.paper-service-1 .paper-mast');
    return { name: mast?.querySelector('.paper-mast-season')?.textContent.trim(), bg: mast && getComputedStyle(mast).backgroundColor,
      head: document.querySelector('.worship-head')?.dataset.season,
      p2: document.querySelector('.paper-service-2')?.innerText.replace(/\\s+/g, ' ') || '' }; })()`);
  check('성탄 주보 — 종이 띠가 흰/금이고 이름 줄은 성탄절 · 상세 머리 물도 금',
    xmas.name === '성탄절' && xmas.bg === 'rgb(241, 231, 207)' && xmas.head === 'gold', JSON.stringify({ ...xmas, p2: undefined }));
  check('주보 종이의 이름은 명단 본명 + 호칭(섬기는 이들 · 찬양 인도 · 다음 주 위원)',
    (xmas.p2.match(/이하랑 형제/g) || []).length >= 3 && !xmas.p2.includes('하랑Alex'), xmas.p2.slice(0, 200));
  await tabClick('담당자'); await sleep(300);
  const roleName = await ev(`document.querySelector('.worship-role-row')?.innerText.replace(/\\s+/g, ' ')`);
  check('담당자 탭도 본명 + 호칭', /이하랑 형제/.test(roleName || '') && !/하랑Alex/.test(roleName || ''), roleName);
  await tabClick('광고'); await sleep(300);
  const chips = await ev(`[...document.querySelectorAll('.worship-notice-cal')].map(b => b.innerText.trim())`);
  check('광고 — 날짜가 읽힌 광고에만 달력 칩(읽은 날짜·시각)', JSON.stringify(chips) === JSON.stringify([`12월 31일 (${eveWd}) 오후 10:00`]), JSON.stringify(chips));
  // 게스트는 서버가 없다 — 같은 글자로 만든 .ics가 blob으로 내려간다
  await ev(`(() => { window.__ics = null; const o = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then(t => { window.__ics = t; }); return o.call(URL, b); }; })()`);
  await ev(`document.querySelector('.worship-notice-cal').click()`);
  await waitFor(`!!window.__ics`, 4000);
  const ics = await ev(`window.__ics || ''`);
  check('게스트에서 칩을 누르면 .ics(blob) — 오후 10시 KST = 13:00Z · 제목은 광고 제목',
    ics.includes('SUMMARY:송구영신 예배') && ics.includes(`DTSTART:${Y - 1}1231T130000Z`) && ics.includes('BEGIN:VEVENT'), ics.slice(0, 160));

  // 넘기면서 보기 — 폰
  await reload(390, 844);
  await ev(`${cardOf('성탄의 기쁨')}.click()`); await waitFor(HAS_DETAIL); await sleep(1100);
  await waitFor(`document.querySelector('.worship-story-open') && !document.querySelector('.worship-story-open').disabled`, 5000);
  await ev(`document.querySelector('.worship-story-open').click()`);
  await waitFor(`!!document.querySelector('.story-root')`, 3000); await sleep(400);
  const S = `(() => { const r = document.querySelector('.story-root'); if (!r) return null;
    const on = r.querySelector('.story-card[aria-hidden="false"]');
    return { page: r.dataset.page, i: +r.dataset.index, n: r.querySelectorAll('.story-segs i').length, text: on ? on.innerText.replace(/\\s+/g, ' ') : '' }; })()`;
  const s0 = await ev(S);
  check('넘기면서 보기 — 표지에 절기 줄 · 예배 · 날짜 · 설교 제목 · 설교자',
    s0?.page === 'cover' && ['성탄절', '주일 4부 젊은이 예배', XMAS.replace(/-/g, '. '), '성탄의 기쁨', '임성빈 전도사님'].every(t => s0.text.includes(t)), JSON.stringify(s0));
  const tap = async (fx) => {
    const x = Math.round(390 * fx), y = 500;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(250);
  };
  const swipe = (x0, x1) => ev(`(() => { const r = document.querySelector('.story-root');
    r.dispatchEvent(new PointerEvent('pointerdown', { clientX: ${x0}, clientY: 500, bubbles: true }));
    r.dispatchEvent(new PointerEvent('pointerup', { clientX: ${x1}, clientY: 505, bubbles: true })); })()`);
  await tap(0.8); const s1 = await ev(S);
  await tap(0.15); const s2 = await ev(S);
  check('오른쪽 2/3 누름 = 다음(말씀) · 왼쪽 1/3 = 이전', s1.i === 1 && s1.page === 'word' && s2.i === 0, JSON.stringify([s1.page, s1.i, s2.i]));
  await tap(0.8);                                   // 말씀 첫 장(1)에서 민다
  await swipe(384, 200); await sleep(200); const s3 = await ev(S);   // 오른쪽 가장자리에서 왼쪽으로 = 받지 않는다
  await swipe(300, 120); await sleep(200); const s4 = await ev(S);   // 안쪽에서 왼쪽으로 = 다음
  await swipe(100, 300); await sleep(200); const s5 = await ev(S);   // 안쪽에서 오른쪽으로 = 이전
  check('가장자리 20px에서 시작한 밀기는 받지 않고, 안쪽에서 밀면 넘어간다', s3.i === 1 && s4.i === 2 && s5.i === 1, JSON.stringify([s3.i, s4.i, s5.i]));
  // 찬양 장까지
  for (let k = 0; k < 8; k++) { const s = await ev(S); if (s.page === 'songs') break; await tap(0.8); }
  const songs = await ev(`(() => { const on = document.querySelector('.story-card[aria-hidden="false"]');
    return { teams: [...on.querySelectorAll('.story-song-team')].map(x => x.textContent.trim()),
      titles: [...on.querySelectorAll('.story-song-title')].map(x => x.textContent.trim()),
      leader: on.querySelector('.story-leader')?.textContent.trim() }; })()`);
  check("찬양 장 — '팀 - 제목'만 나누고 나머지는 한 줄 그대로 · 인도자는 본명",
    JSON.stringify(songs.teams) === JSON.stringify(['마커스워십']) && JSON.stringify(songs.titles) === JSON.stringify(['오 베들레헴', '기쁘다 구주 오셨네 | 찬송가'])
    && songs.leader === '이하랑 형제', JSON.stringify(songs));
  await tap(0.8); const sn = await ev(S);
  const snItems = await ev(`document.querySelectorAll('.story-card[aria-hidden="false"] .story-notice').length`);
  check('광고 장 — 제목만 있는 광고까지 전부 · 빈 줄은 빠진다 · 다음 주 위원은 마지막 장으로', sn.page === 'notices' && sn.text.includes('송구영신 예배') && sn.text.includes('제목만 광고') && snItems === 2 && !sn.text.includes('다음 주 예배 위원'), JSON.stringify({ ...sn, snItems }));
  await tap(0.8); const se = await ev(S);
  check("마지막 장 — '오늘 섬겨준 이들' · '다음 주 예배 위원'(본명) · 두 버튼 · 진행 막대 칸 = 장 수",
    se.page === 'end' && se.text.includes('오늘 섬겨준 이들') && se.text.includes('다음 주 예배 위원') && (se.text.match(/이하랑 형제/g) || []).length === 2
    && se.text.includes('주보 전체 보기') && se.text.includes('처음부터') && se.n === se.i + 1, JSON.stringify(se));
  await ev(`document.querySelector('.story-card[aria-hidden="false"] .story-restart').click()`); await sleep(200);
  const sr = await ev(S);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(250);
  const closed = await ev(`!document.querySelector('.story-root') && !!document.querySelector('.paper-service-1')`);
  check("'처음부터'는 표지로 · Esc는 닫고 종이로 돌아온다", sr.i === 0 && closed, JSON.stringify({ i: sr.i, closed }));
  await ev(`document.querySelector('.worship-story-open').click()`); await sleep(60);
  const dim = await ev(`(() => { const d = document.querySelector('.worship-story');
    const cs = d && getComputedStyle(d); return cs ? { bg: cs.backgroundColor, dur: cs.animationDuration } : null; })()`);
  check('뒤판은 전면 미리보기 값(검정 80% · .dc-scrim 260ms)', dim && /^(rgba\(0, 0, 0, 0\.8\)|oklab\(0 0 0 \/ 0\.8\))$/.test(dim.bg) && dim.dur === '0.26s', JSON.stringify(dim));
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(200);

  // 내 예배 노트 — 0건이면 노트 그림 + 문구 + '{M월 D일} 예배 노트 쓰기'
  await reload(1440, 900);
  await ev(`document.querySelector('.worship-mynotes-open').click()`);
  await waitFor(`!!document.querySelector('.worship-mynotes-empty, .worship-mynote-card')`, 5000);
  const [, pm, pd] = /^\d{4}-(\d{2})-(\d{2})$/.exec(PAST1);
  const empty = await ev(`(() => { const e = document.querySelector('.worship-mynotes-empty');
    return e ? { text: e.innerText.replace(/\\s+/g, ' '), mark: !!e.querySelector('svg'), btn: e.querySelector('.worship-mynotes-write')?.textContent.trim() } : null; })()`);
  check("내 예배 노트 0건 — 노트 그림 · '예배 노트가 아직 없어요' · 가장 최근 드린 주보의 '예배 노트 쓰기'",
    empty && empty.mark && empty.text.startsWith('예배 노트가 아직 없어요') && empty.btn === `${+pm}월 ${+pd}일 예배 노트 쓰기`, JSON.stringify(empty));
  await ev(`document.querySelector('.worship-mynotes-write').click()`);
  await waitFor(`!!document.querySelector('.worship-detail .worship-note-editor')`, 6000); await sleep(1400);
  const wrote = await ev(`(() => { const n = document.querySelector('.worship-note'); const r = n?.getBoundingClientRect();
    return { head: document.querySelector('.worship-head-date')?.textContent.trim(), editor: !!document.querySelector('.worship-note-editor'),
      inView: !!r && r.top < innerHeight && r.bottom > 0 }; })()`);
  check('그 버튼은 그 주보 상세의 내 예배 노트 칸을 편집 상태로 열고 그 자리까지 내려간다', wrote.editor && wrote.inView, JSON.stringify(wrote));

  // 노트가 있으면 — 쓴 것만 최근순 · 순에 공유 칩 · 데스크톱 두 칸 · 주보에서 열기
  seed2.service_notes = [
    { service_id: 's9', body: '### 말씀 요약\n성탄의 말씀\n\n### 나의 결단\n\n### 기도\n', shared_to_sun: false },
    { service_id: 's1', body: '### 말씀 요약\n흔들리지 않는 기쁨을 붙든다\n\n### 나의 결단\n\n### 기도\n', shared_to_sun: true },
    { service_id: 's2', body: '### 말씀 요약\n\n### 나의 결단\n\n### 기도\n', shared_to_sun: false },
  ];
  await ev(plant2(seed2));
  await reload(1440, 900);
  await ev(`document.querySelector('.worship-mynotes-open').click()`);
  await waitFor(`!!document.querySelector('.worship-mynote-card')`, 5000); await sleep(300);
  const nl = await ev(`(() => ({ cards: [...document.querySelectorAll('.worship-mynote-card')].map(c => c.querySelector('.worship-mynote-title').textContent.trim() + (c.querySelector('.worship-mynote-shared') ? '|공유' : '')),
    paper: document.querySelector('.worship-mynote-paper .paper-ref-title')?.textContent.trim(),
    paperShown: (() => { const p = document.querySelector('.worship-mynote-paper'); return !!p && getComputedStyle(p).display !== 'none'; })(),
    write: !!document.querySelector('.worship-mynotes-write') }))()`);
  check("노트 목록 — 쓴 것만 최근 예배 앞 · 공유한 노트에 '순에 공유' · 데스크톱은 맨 위 노트 종이가 옆에 · 쓰기 버튼 없음",
    JSON.stringify(nl.cards) === JSON.stringify(['흔들리지 않는 기쁨|공유', '성탄의 기쁨']) && nl.paperShown && nl.paper === '흔들리지 않는 기쁨' && !nl.write, JSON.stringify(nl));
  await ev(`document.querySelectorAll('.worship-mynote-card')[1].click()`); await sleep(250);
  const nl2 = await ev(`document.querySelector('.worship-mynote-paper .paper-ref-title')?.textContent.trim()`);
  await ev(`[...document.querySelectorAll('.worship-mynote-open')].find(b => b.offsetParent).click()`);
  await waitFor(HAS_DETAIL, 5000); await sleep(400);
  const back = await ev(`document.querySelector('.paper-service-1 .paper-wt')?.textContent.trim()`);
  check("다른 노트를 누르면 그 종이 · '주보에서 열기'는 그 주보 상세로", nl2 === '성탄의 기쁨' && back === '성탄의 기쁨', JSON.stringify({ nl2, back }));
  // 폰 — 목록 → 종이(돌아가기 '내 예배 노트')
  await reload(390, 844);
  await ev(`document.querySelector('.worship-mynotes-open').click()`);
  await waitFor(`!!document.querySelector('.worship-mynote-card')`, 5000); await sleep(300);
  const ph0 = await ev(`(() => { const p = document.querySelector('.worship-mynote-paper'); return !p || getComputedStyle(p).display === 'none'; })()`);
  await ev(`document.querySelector('.worship-mynote-card').click()`); await sleep(300);
  const ph1 = await ev(`(() => ({ list: getComputedStyle(document.querySelector('.worship-mynotes-listbox')).display,
    paper: getComputedStyle(document.querySelector('.worship-mynote-paper')).display,
    back: [...document.querySelectorAll('.worship-mynotes-list')].some(b => b.offsetParent && b.textContent.includes('내 예배 노트')) }))()`);
  check('폰은 목록 → 종이(목록은 숨고 돌아가기가 선다)', ph0 && ph1.list === 'none' && ph1.paper !== 'none' && ph1.back, JSON.stringify({ ph0, ph1 }));

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.removeItem('church_worship_v1')`);
  void logsBefore;
}

// ── 13) 표지 사진 (0081 · 사용자 결정 2026-09-26 · 목업 mockup-followup 2 · mockup-grace 2) ─────────────
// 게스트에는 드라이브가 없어 바이트가 메모리(blob 주소)에 있다 — **새로고침하지 않고** 화면 안에서만 이어 간다.
// 사진은 캔버스로 그린 400×600 세로 사진(위·아래 두 색)이다.
// 되돌려서 깨뜨린 것(§3-5): CoverTools의 onPick에서 setCoverDlg를 지우면 '올리자마자 표지 위치 창'이,
// worshipView uploadCover의 removeServiceFile(old)를 지우면 '주보당 한 장'이, ServicePaper가 cover를
// ServiceStory에 넘기지 않으면 '스토리 표지' 줄이 깨진다. 창이 안 뜨면 그 줄을 FAIL로 남기고 이 묶음을 건너뛴다.
cover: {
  const cardOf = (t) => `[...document.querySelectorAll('.worship-card')].find(c => c.innerText.includes(${JSON.stringify(t)}))`;
  const seed3 = JSON.parse(JSON.stringify(seed));
  await ev(`(() => { localStorage.setItem('church_worship_v1', ${JSON.stringify(JSON.stringify(seed3))}); localStorage.setItem('theme', 'light'); })()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
  await sleep(600); await ev(GO); await waitFor(HAS_CARD);
  await ev(`${cardOf('흔들리지 않는 기쁨')}.click()`); await waitFor(HAS_DETAIL); await sleep(700);
  const noToolsView = await ev(`!document.querySelector('.worship-cover-tools')`);
  await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(500);
  const tools0 = await ev(`[...document.querySelectorAll('.worship-cover-tools button')].map(b => b.textContent.trim())`);
  check("표지 도구는 수정 중에만 · 사진이 없으면 '표지 사진' 하나", noToolsView && JSON.stringify(tools0) === JSON.stringify(['표지 사진']), JSON.stringify({ noToolsView, tools0 }));

  const pick = (top, bottom) => ev(`(async () => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 600;
    const x = c.getContext('2d'); x.fillStyle = '${top}'; x.fillRect(0, 0, 400, 300); x.fillStyle = '${bottom}'; x.fillRect(0, 300, 400, 300);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const f = new File([blob], 'cover.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const input = document.querySelector('.worship-cover-tools input[type=file]');
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, true);
  await pick('#c0392b', '#2c5aa0');
  const opened = await waitFor(`!!document.querySelector('.worship-cover-dialog .worship-cover-frame')`, 5000); await sleep(400);
  if (!opened) { check('올리자마자 표지 위치 창이 뜬다', false, '창 없음'); await ev(`localStorage.removeItem('church_worship_v1')`); break cover; }
  const dlg = await ev(`(() => { const d = document.querySelector('.worship-cover-dialog'), st = document.querySelector('.worship-cover-stage');
    const fr = document.querySelector('.worship-cover-frame'); const r = d.getBoundingClientRect(), s = st.getBoundingClientRect(), f = fr.getBoundingClientRect();
    return { now: st.getAttribute('aria-valuenow'), role: st.getAttribute('role'), bottom: Math.round(innerHeight - r.bottom), full: Math.round(r.width) === innerWidth,
      ratio: +(f.height / f.width).toFixed(3), frameW: Math.round(f.width - s.width), sw: Math.round(s.width), sh: Math.round(s.height),
      card: !!d.querySelector('.worship-cover-preview-card .cover-img'),
      back: getComputedStyle(document.querySelector('.worship-cover-back')).backgroundColor }; })()`);
  check('올리자마자 표지 위치 창 — 폰은 아래에서 올라오는 창 · slider 50 · 카드 비율(343:76) 틀이 사진 폭을 다 쓴다 · 카드 미리보기 · 뒤판 50%',
    dlg.now === '50' && dlg.role === 'slider' && dlg.bottom === 0 && dlg.full && Math.abs(dlg.ratio - 76 / 343) < 0.01 && Math.abs(dlg.frameW) <= 1 && dlg.card
    && /^(rgba\(0, 0, 0, 0\.5\)|oklab\(0 0 0 \/ 0\.5\))$/.test(dlg.back), JSON.stringify(dlg));
  // ↑↓ 키 5%씩 · 위아래로 끌기
  await ev(`(() => { const st = document.querySelector('.worship-cover-stage'); st.focus();
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) st.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); })()`);
  await sleep(150);
  const afterKeys = await ev(`document.querySelector('.worship-cover-stage').getAttribute('aria-valuenow')`);
  const dragRes = await ev(`(async () => { const st = document.querySelector('.worship-cover-stage'), fr = document.querySelector('.worship-cover-frame');
    const s = st.getBoundingClientRect(), top0 = fr.getBoundingClientRect().top; const cx = s.left + s.width / 2, cy = s.top + s.height / 2;
    st.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx, clientY: cy, pointerId: 7, bubbles: true }));
    st.dispatchEvent(new PointerEvent('pointermove', { clientX: cx + 80, clientY: cy + 2000, pointerId: 7, bubbles: true }));
    st.dispatchEvent(new PointerEvent('pointerup', { clientX: cx + 80, clientY: cy + 2000, pointerId: 7, bubbles: true }));
    await new Promise(r => setTimeout(r, 120));
    const f = fr.getBoundingClientRect(); return { now: st.getAttribute('aria-valuenow'), bottomGap: Math.round(s.bottom - f.bottom), left: Math.round(f.left - s.left), moved: Math.round(f.top - top0) }; })()`, true);
  check('↑↓ 키는 5%씩 · 끌면 위아래로만(옆으로 끌어도 가로는 그대로) · 끝에서 멈춘다',
    afterKeys === '60' && dragRes.now === '100' && Math.abs(dragRes.bottomGap) <= 1 && dragRes.left === 0 && dragRes.moved > 0, JSON.stringify({ afterKeys, dragRes }));
  // 70%로 맞추고 저장
  await ev(`(() => { const st = document.querySelector('.worship-cover-stage');
    for (let i = 0; i < 6; i += 1) st.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); })()`);
  await sleep(100);
  await ev(`document.querySelector('.worship-cover-save').click()`);
  await waitFor(`!document.querySelector('.worship-cover-dialog')`, 4000); await sleep(400);
  const saved = await ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1'));
    const covers = (g.files || []).filter(f => f.kind === 'cover'); const s = g.services.find(x => x.id === 's1');
    const head = document.querySelector('.worship-head'), img = head?.querySelector('.cover-img');
    return { y: s.cover_focus_y, covers: covers.length, sid: covers[0]?.service_id, has: head?.classList.contains('has-cover'), h: Math.round(head.getBoundingClientRect().height),
      pos: img && getComputedStyle(img).objectPosition, date: getComputedStyle(head.querySelector('.worship-head-date')).color,
      tools: [...document.querySelectorAll('.worship-cover-tools button')].map(b => b.textContent.trim()) }; })()`);
  check("저장하면 cover_focus_y 하나(0.7) · 표지 files 한 행(kind 'cover') · 상세 머리에 사진(폰 76~92px · object-position 50% 70% · 흰 글자) · 도구 셋",
    saved.y === 0.7 && saved.covers === 1 && saved.sid === 's1' && saved.has && saved.h >= 76 && saved.h <= 92 && saved.pos === '50% 70%'
    && saved.date === 'rgb(255, 255, 255)' && JSON.stringify(saved.tools) === JSON.stringify(['표지 사진', '표지 위치', '표지 사진 제거']), JSON.stringify(saved));

  // 종이에는 없음 · 스토리 표지 · 목록 카드
  await ev(`document.querySelector('.worship-save-mobile').click()`); await sleep(600);
  const paperNo = await ev(`!document.querySelector('.worship-paper .cover-img') && !!document.querySelector('.paper-service-1')`);
  await waitFor(`document.querySelector('.worship-story-open') && !document.querySelector('.worship-story-open').disabled`, 5000);
  await ev(`document.querySelector('.worship-story-open').click()`); await waitFor(`!!document.querySelector('.story-root')`, 3000); await sleep(300);
  const storyCov = await ev(`(() => { const c = document.querySelector('.story-card[data-page="cover"]'); const img = c?.querySelector('.cover-img');
    return { has: c?.classList.contains('has-cover'), pos: img && getComputedStyle(img).objectPosition, ink: c && getComputedStyle(c).color }; })()`);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(250);
  check('주보 종이에는 사진이 없고 · 넘기면서 보기 표지는 사진 위 흰 글자(같은 위치)',
    paperNo && storyCov.has && storyCov.pos === '50% 70%' && storyCov.ink === 'rgb(255, 255, 255)', JSON.stringify({ paperNo, storyCov }));
  await ev(`${byText('목록으로')}.click()`); await waitFor(HAS_CARD); await sleep(300);
  const card = await ev(`(() => { const c = ${cardOf('흔들리지 않는 기쁨')}, o = ${cardOf('깨어 기도하라')};
    return { has: c.classList.contains('has-cover'), img: c.querySelector('.cover-img')?.getAttribute('src')?.slice(0, 5), pos: c.querySelector('.cover-img') && getComputedStyle(c.querySelector('.cover-img')).objectPosition,
      title: getComputedStyle(c.querySelector('.worship-card-title')).color, other: o.classList.contains('has-cover') }; })()`);
  check('예배 목록 카드 — 그 주보만 사진 위 흰 글자(같은 위치) · 다른 카드는 그대로',
    card.has && card.img === 'blob:' && card.pos === '50% 70%' && card.title === 'rgb(255, 255, 255)' && !card.other, JSON.stringify(card));

  // ★ 표지가 있는 주보로 딥링크해 들어오면 상세 뼈대의 머리도 사진 머리 높이다(폰 76 · 넓은 폭 92 · 19차 2026-10-07 · 사용자 허락).
  // 46으로 잡아 두면 상세가 서는 순간 탭 줄이 30~46px 아래로 뛰었다. 표지가 있는지는 목록 캐시가 안다.
  // 앱이 떠 있는 채 알림을 누른 길(setEntryQuery)로 들어간다 — 뼈대는 한 순간만 서므로 꽂히는 그 순간 잰다.
  // **되돌리기**: worshipView의 `detailLoading(wantCover)`를 `detailLoading()`으로 되돌리면 깨진다.
  const headBones = [];
  for (const w of [390, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: w < 768 ? 844 : 900, deviceScaleFactor: 1, mobile: w < 768 });
    await sleep(400);
    headBones.push([w, await ev(`(async () => {
      let bone = null;
      const ob = new MutationObserver(() => {
        const h = document.querySelector('.worship-detail-loading-head');
        if (h && bone === null) bone = h.getBoundingClientRect().height;
      });
      ob.observe(document.body, { childList: true, subtree: true });
      (await import('/src/services/entryQuery.js')).setEntryQuery('?p=worship&s=s1');
      for (let i = 0; i < 120 && !document.querySelector('.worship-head'); i++) await new Promise(r => requestAnimationFrame(r));
      ob.disconnect();
      await new Promise(r => setTimeout(r, 300));
      const head = document.querySelector('.worship-head');
      return { bone, head: head ? head.getBoundingClientRect().height : null, cover: !!head?.classList.contains('has-cover') };
    })()`, true)]);
    await ev(`${byText('목록으로')}.click()`); await waitFor(HAS_CARD); await sleep(300);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  check('★ 표지가 있는 주보의 상세 뼈대 머리가 실제 사진 머리와 같은 높이다(390 · 1440 · ±2px)',
    headBones.every(([, v]) => v.cover && v.bone !== null && v.head !== null && Math.abs(v.bone - v.head) <= 2), JSON.stringify(headBones));

  // 새 사진 — 옛 표지는 지워지고(주보당 한 장) 위치는 .5로 돌아가며 창이 다시 뜬다
  await ev(`${cardOf('흔들리지 않는 기쁨')}.click()`); await waitFor(HAS_DETAIL); await sleep(500);
  await ev(`document.querySelector('.worship-edit-open').click()`); await sleep(400);
  const firstId = await ev(`JSON.parse(localStorage.getItem('church_worship_v1')).files.find(f => f.kind === 'cover').id`);
  await pick('#27ae60', '#f1c40f');
  await waitFor(`!!document.querySelector('.worship-cover-dialog .worship-cover-frame')`, 5000); await sleep(700);
  const again = await ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1')); const cs = g.files.filter(f => f.kind === 'cover');
    return { now: document.querySelector('.worship-cover-stage').getAttribute('aria-valuenow'), n: cs.length, same: cs[0]?.id === ${JSON.stringify(firstId)},
      y: g.services.find(x => x.id === 's1').cover_focus_y }; })()`);
  check('새 사진을 올리면 창이 50에서 다시 뜨고 · 옛 표지는 지워져 한 장만 남고 · 저장 값도 .5로',
    again.now === '50' && again.n === 1 && !again.same && again.y === 0.5, JSON.stringify(again));
  await ev(`document.querySelector('.worship-cover-cancel').click()`); await sleep(300);
  // 데스크톱 — 가운데 창 + 상세 머리 미리보기
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(500);
  await ev(`document.querySelector('.worship-cover-move').click()`);
  await waitFor(`!!document.querySelector('.worship-cover-dialog .worship-cover-frame')`, 4000); await sleep(400);
  const desk = await ev(`(() => { const r = document.querySelector('.worship-cover-dialog').getBoundingClientRect();
    const h = document.querySelector('.worship-cover-preview-head'); return { cy: Math.round((r.top + r.bottom) / 2 - innerHeight / 2), cx: Math.round((r.left + r.right) / 2 - innerWidth / 2),
      w: Math.round(r.width), head: !!h && getComputedStyle(h).display !== 'none' && !!h.querySelector('.cover-img'),
      head92: Math.round(document.querySelector('.worship-head').getBoundingClientRect().height) }; })()`);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(250);
  const deskClosed = await ev(`!document.querySelector('.worship-cover-dialog')`);
  check('데스크톱은 가운데 창(560px 이하) · 카드와 상세 머리 미리보기 둘 · 머리 92px · Esc로 닫힌다',
    Math.abs(desk.cy) <= 2 && Math.abs(desk.cx) <= 2 && desk.w <= 560 && desk.head && desk.head92 >= 92 && deskClosed, JSON.stringify({ desk, deskClosed }));
  // 제거
  await ev(`document.querySelector('.worship-cover-remove').click()`); await sleep(250);
  await ev(`[...document.querySelectorAll('button')].filter(b => b.textContent.trim() === '제거').pop().click()`); await sleep(500);
  const gone = await ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1'));
    return { rows: g.files.filter(f => f.kind === 'cover').length, has: document.querySelector('.worship-head').classList.contains('has-cover'),
      season: document.querySelector('.worship-head').dataset.season }; })()`);
  check("'표지 사진 제거' — 행이 지워지고 머리는 절기 색으로 돌아온다", gone.rows === 0 && !gone.has && !!gone.season, JSON.stringify(gone));
  await ev(`localStorage.removeItem('church_worship_v1')`);
}

// ── 14) 주보 공개 보기 (사용자 결정 2026-09-26 · api/service-view.js · src/serviceViewMain.jsx) ──────────
// 게스트 서버에는 /api가 없다 — 이 검사 프로세스가 **진짜 서버 함수**(servePublic)를 가짜 조회로 불러 HTML을 만들고,
// 크롬이 `/w/<id>/<sig>`를 요청하면 CDP Fetch로 그 HTML을 돌려준다. 껍데기는 게스트 서버의 service-view.html,
// 스크립트(src/serviceViewMain.jsx)는 게스트 서버가 그대로 변환해 준다 — 배포와 같은 길이다.
// 되돌려서 깨뜨린 것(§3-5): ServiceStory의 closable 확인을 지우면 'X 없음'이, serviceViewMain의 onAll을 빼면
// '주보 전체 보기 → 종이'가, rootClassName을 빼면 '데스크톱 가운데 판'이 깨진다.
publicView: {
  const logsBefore = logs.length;
  process.env.SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || 'worship-suite-secret';
  const SVW = await import(new URL('../api/service-view.js', import.meta.url).href);
  const ID = '11111111-2222-4333-8444-555555555555', DRAFT = '11111111-2222-4333-8444-555555555556';
  const sig = SVW.viewSig(ID);
  const fakeDb = (tables) => ({ from(t) {
    let rows = [...(tables[t] || [])];
    const q = { select: () => q, eq: (k, v) => { rows = rows.filter(r => r[k] === v); return q; }, in: (k, vs) => { rows = rows.filter(r => vs.includes(r[k])); return q; },
      order: () => q, limit: (n) => { rows = rows.slice(0, n); return q; },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }), then: (res, rej) => Promise.resolve({ data: rows, error: null }).then(res, rej) };
    return q; } });
  const svc = { id: ID, kind: 'sunday', service_date: PAST1, status: 'published', title: '흔들리지 않는 기쁨', passage_ref: '이사야 32:9-10', preacher: '임성빈 전도사님',
    roles: [{ role: '대표기도', personId: 'p9', name: '하랑Alex' }], songs: [{ title: '마커스워십 - 오 베들레헴' }], praise_leader: '하랑Alex',
    notices: [{ title: '겨울 수련회 신청', body: '1월 20일까지' }, { title: '제목만 광고', body: '' }, { title: '다음 주 예배 위원', body: '대표기도: 하랑Alex 형제' }],
    attendance_note: '출석 메모 비밀', cover_focus_y: 0.5 };
  const db = fakeDb({ services: [svc, { ...svc, id: DRAFT, status: 'draft' }], files: [],
    people: [{ id: 'p9', name: '이하랑', profile_id: 'u9', gender: 'm' }], people_roles: [], profiles: [{ id: 'u9', display_name: '하랑Alex' }] });
  const shellText = await (await fetch(`${URL_BASE}/service-view.html`)).text();
  const answer = async (url) => {
    const m = /\/w\/([^/]+)\/([^/?#]+)/.exec(url);
    return SVW.servePublic({ supabase: db, id: m?.[1], sig: m?.[2], origin: URL_BASE, shell: shellText });
  };
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/w/*', requestStage: 'Request' }] });
  const openPublic = async (path, w, h) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
    const nav = send('Page.navigate', { url: `${URL_BASE}${path}` });
    const paused = await wait('Fetch.requestPaused');
    const out = await answer(paused.params.request.url);
    await send('Fetch.fulfillRequest', { requestId: paused.params.requestId, responseCode: out.status,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from(out.html, 'utf8').toString('base64') });
    await nav; await wait('Page.loadEventFired'); await sleep(500);
    return out;
  };
  const out = await openPublic(`/w/${ID}/${sig}`, 390, 844);
  const opened = await waitFor(`!!document.querySelector('.story-root')`, 8000);
  if (!opened) { check('공개 보기 — 넘기면서 보기가 선다', false, await ev(`document.body.innerText.slice(0, 120)`)); await send('Fetch.disable'); break publicView; }
  const cover = await ev(`(() => { const r = document.querySelector('.story-root'); const on = r.querySelector('.story-card[aria-hidden="false"]');
    return { page: r.dataset.page, n: r.querySelectorAll('.story-segs i').length, x: !!document.querySelector('.story-x'), text: on.innerText.replace(/\\s+/g, ' '),
      title: document.title, og: document.querySelector('meta[property="og:title"]')?.content, data: document.getElementById('service-data')?.textContent || '' }; })()`);
  check('공개 보기 — 로그인 없이 넘기면서 보기 표지(설교 제목) · 닫기 없음 · 제목·OG는 설교 제목 · 속 칸 없음',
    out.status === 200 && cover.page === 'cover' && cover.text.includes('흔들리지 않는 기쁨') && !cover.x && cover.title === '흔들리지 않는 기쁨'
    && cover.og === '흔들리지 않는 기쁨' && !cover.data.includes('출석 메모') && !/"status"/.test(cover.data), JSON.stringify({ ...cover, data: cover.data.length }));
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(200);
  const stay = await ev(`!!document.querySelector('.story-root')`);
  const T = `(() => { const r = document.querySelector('.story-root'); const on = r.querySelector('.story-card[aria-hidden="false"]'); return { page: r.dataset.page, text: on.innerText.replace(/\\s+/g, ' ') }; })()`;
  const seen = {};
  for (let k = 0; k < 10; k += 1) {
    const s = await ev(T); seen[s.page] = (seen[s.page] ? seen[s.page] + ' | ' : '') + s.text;
    if (s.page === 'end') break;
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`); await sleep(200);
  }
  check('공개 보기 — Esc로 닫히지 않고 · 여섯 장(말씀·찬양·광고 전부·마지막 장) · 이름은 명단 본명 + 호칭',
    stay && (seen.word || '').includes('9') && (seen.songs || '').includes('오 베들레헴') && (seen.songs || '').includes('이하랑 형제')
    && (seen.notices || '').includes('제목만 광고') && (seen.notices || '').includes('겨울 수련회 신청') && !(seen.notices || '').includes('다음 주 예배 위원')
    && (seen.end || '').includes('다음 주 예배 위원') && ((seen.end || '').match(/이하랑 형제/g) || []).length === 2 && !(seen.end || '').includes('하랑Alex'), JSON.stringify(seen).slice(0, 400));
  await ev(`document.querySelector('.story-card[aria-hidden="false"] .story-close-all').click()`); await sleep(500);
  const paper = await ev(`(() => ({ story: !!document.querySelector('.story-root'), one: !!document.querySelector('.paper-service-1'), two: document.querySelector('.paper-service-2')?.innerText.replace(/\\s+/g, ' ') || '',
    back: !!document.querySelector('.service-view-story'), links: [...document.querySelectorAll('a')].map(a => a.getAttribute('href')) }))()`);
  check("마지막 장 '주보 전체 보기' → 종이 두 쪽(이름은 본명) · 앱으로 가는 링크 없음",
    !paper.story && paper.one && paper.two.includes('이하랑 형제') && paper.back && paper.links.every(h => /^https:\/\/(www\.)?youtu/.test(h || '')), JSON.stringify({ ...paper, two: paper.two.slice(0, 80) }));
  await ev(`document.querySelector('.service-view-story').click()`); await sleep(400);
  const backStory = await ev(`document.querySelector('.story-root')?.dataset.page`);
  check("종이의 '넘기면서 보기'는 스토리로 돌아온다", backStory === 'cover', String(backStory));
  // 데스크톱 — 가운데 세로 판
  await openPublic(`/w/${ID}/${sig}`, 1440, 900);
  await waitFor(`!!document.querySelector('.story-root')`, 8000); await sleep(300);
  const desk = await ev(`(() => { const r = document.querySelector('.story-root').getBoundingClientRect(); return { w: Math.round(r.width), cx: Math.round((r.left + r.right) / 2 - innerWidth / 2), h: Math.round(r.height) }; })()`);
  check('데스크톱은 가운데 세로 판(30rem · 화면 높이)', desk.w === 480 && Math.abs(desk.cx) <= 1 && desk.h === 900, JSON.stringify(desk));
  // 서명이 틀리거나 발행 전이면 404 모양의 짧은 페이지
  const bad = await openPublic(`/w/${ID}/${'A'.repeat(22)}`, 390, 844);
  const badText = await ev(`document.body.innerText.trim()`);
  const draft = await openPublic(`/w/${DRAFT}/${SVW.viewSig(DRAFT)}`, 390, 844);
  const draftText = await ev(`document.body.innerText.trim()`);
  check('서명이 틀리거나 발행 전이면 404 짧은 페이지(주보 없음)', bad.status === 404 && draft.status === 404
    && badText === '잘못된 주소이거나 발행 전인 주보예요' && draftText === badText && !bad.html.includes('service-data'), JSON.stringify({ badText, draftText }));
  await send('Fetch.disable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // 가로챈 페이지에서는 dev 서버의 HMR 소켓이 붙지 않아 vite 클라이언트가 콘솔에 남긴다 — 배포에는 없는 dev 소음이다
  const mine = logs.splice(logsBefore).filter(l => !/\[vite\]|Vite server/.test(l));
  logs.push(...mine);
}

// ── 빈 탭의 '수정' · 탭 판 갈림(시안 E9 · 사용자 승인 2026-10-15) ───────────────────────────
// 편집할 수 있는 사람에게만 빈 탭 문구 아래 작은 '수정'(BTN_SOFT)이 서고, 누르면 **그 탭을 연 채** 수정으로 들어간다.
// 탭을 바꾸면 판이 새로 들어오며 .dc-fade(.2s)로 갈린다 — 움직임 줄이기면 없다.
// **되돌리기**: WorshipEmpty의 onEdit 버튼을 지우면 아래 '선다'·'그 탭을 연 채'가(위 '빈 탭 넷 모두'도),
// 탭 판의 key·dc-fade를 지우면 '갈린다'가 깨진다.
{
  const plantEmpty = (canEdit) => `(() => { const g = JSON.parse(${JSON.stringify(JSON.stringify(seed))});
    g.services.find(x => x.id === 's1').notices = [];
    g.me = { canEdit: ${canEdit}, canCheckAll: false, ledGroupIds: [], canCheck: false };
    localStorage.setItem('church_worship_v1', JSON.stringify(g)); localStorage.setItem('theme', 'light'); })()`;
  const PANEL = `(() => { const box = document.querySelector('.worship-tabpanel .worship-empty'); const b = box?.querySelector('.worship-empty-edit');
    const p = document.querySelector('.worship-tabpanel');
    return { text: box?.querySelector('p')?.textContent.trim() || '', edit: b?.textContent.trim() || '',
      soft: b ? getComputedStyle(b).backgroundColor === ${tokenColor('--app-accent-weak')} && getComputedStyle(b).fontSize === '11.5px' : false,
      anim: p ? getComputedStyle(p).animationName : '' }; })()`;
  for (const canEdit of [false, true]) {
    await ev(plantEmpty(canEdit));
    await send('Page.navigate', { url: `${URL_BASE}/?p=worship&s=s1` }); await wait('Page.loadEventFired');
    await waitFor(HAS_DETAIL);
    await sleep(600);
    await ev(`document.querySelector('.worship-tabpanel').__mark = 1; true`);
    await ev(`[...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === '광고').click()`);
    await sleep(350);
    const v = await ev(PANEL);
    const fresh = await ev(`document.querySelector('.worship-tabpanel').__mark !== 1`);
    if (!canEdit) {
      check("편집할 수 없으면 빈 탭에 '수정'이 없다", v.text === '광고를 아직 적지 않았어요' && v.edit === '', JSON.stringify(v));
      check('탭을 바꾸면 판이 새로 들어오며 .dc-fade로 갈린다', fresh && v.anim === 'dc-fade-in', JSON.stringify({ fresh, anim: v.anim }));
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await ev(`[...document.querySelectorAll('.worship-tab')].find(t => t.textContent.trim() === '말씀').click()`);
      await sleep(200);
      const still = await ev(`getComputedStyle(document.querySelector('.worship-tabpanel')).animationName`);
      check('움직임 줄이기면 탭 판이 갈리는 모션이 없다', still === 'none', still);
      await send('Emulation.setEmulatedMedia', { features: [] });
      continue;
    }
    check("편집할 수 있으면 빈 광고 탭 문구 아래 작은 '수정'(연한 accent · 11.5px)", v.text === '광고를 아직 적지 않았어요' && v.edit === '수정' && v.soft, JSON.stringify(v));
    await ev(`document.querySelector('.worship-empty-edit')?.click(); true`);
    await sleep(500);
    const e = await ev(`({ editing: !!document.querySelector('.worship-save'),
      tab: document.querySelector('.worship-tab[aria-selected="true"]')?.textContent.trim() || '' })`);
    check("빈 탭의 '수정'은 그 탭을 연 채 수정으로 들어간다", e.editing && e.tab === '광고', JSON.stringify(e));
    await ev(`${byText('목록으로')}.click()`); await sleep(600);
  }
}

// M18(UI 다듬기 2차 · PITFALLS 76-b): 받은 사진은 위에서 아래로 드러나고(clip-path .55s) 캐시에서 바로 그려진 사진은 드러냄 없이 선다.
// 주보 표지(CoverImg)와 업무 첨부 썸네일(SmartImage reveal)을 앱과 같은 react로 직접 그려 프레임마다 clip-path를 적는다.
// 썸네일은 loading="lazy"다 — 받기 전에 clip-path로 다 잘라 두면 브라우저가 영영 받지 않는다(그때는 '받은 사진' 단정의 끝이 inset(0)이 안 된다).
// **되돌리기**: index.css의 `.dc-reveal-in` 애니메이션을 지우면 '드러나는 도중' 단정이, CoverImg·SmartImage의 캐시 판정(ref의 complete)을 지우면 '캐시' 단정이 깨진다.
{
  const rv = await ev(`(async () => {
    const main = await (await fetch('/src/main.jsx')).text();
    const reactUrl = main.match(/"(\\/node_modules\\/\\.vite\\/deps\\/react\\.js\\?v=[^"]+)"/)?.[1];
    const clientUrl = main.match(/"(\\/node_modules\\/\\.vite\\/deps\\/react-dom_client\\.js\\?v=[^"]+)"/)?.[1];
    if (!reactUrl || !clientUrl) return null;
    const R = await import(reactUrl), C = await import(clientUrl);
    const React = R.default ?? R, createRoot = (C.default ?? C).createRoot;
    const { SmartImage } = await import('/src/components/media.jsx');
    const { CoverImg } = await import('/src/components/worshipCover.jsx');
    const fresh = async (color) => { const cv = document.createElement('canvas'); cv.width = 96; cv.height = 64; const g = cv.getContext('2d');
      g.fillStyle = color; g.fillRect(0, 0, 96, 64); return URL.createObjectURL(await new Promise(r => cv.toBlob(r))); };
    const run = async (make) => {
      const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:90px;z-index:300';
      document.body.appendChild(host);
      const root = createRoot(host), frames = [];
      let on = true;
      const tick = () => { const img = host.querySelector('img'); if (img) frames.push({ cls: img.className, clip: getComputedStyle(img).clipPath, ok: img.complete });
        if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      root.render(make(React));
      await new Promise(r => setTimeout(r, 1100)); on = false;
      const im = host.querySelector('img'), done = im ? { ok: im.complete, nw: im.naturalWidth } : null;
      const skel = host.querySelectorAll('.dc-skeleton').length;
      root.unmount(); host.remove();
      const partial = frames.some(f => /inset\\(0px 0px ([1-9][0-9]?(\\.[0-9]+)?)%\\)/.test(f.clip));
      return { n: frames.length, first: frames[0]?.clip, last: frames.at(-1)?.clip, partial,
        anyReveal: frames.some(f => /dc-reveal/.test(f.cls)), skel, done };
    };
    const u1 = await fresh('#4a7'), u2 = await fresh('#a47');
    const thumb = (src) => (React) => React.createElement(SmartImage, { src, reveal: true, wrapperClassName: 'h-20 w-20 inline-block', className: 'h-20 w-20 object-cover' });
    const cover = (src) => (React) => React.createElement('div', { className: 'has-cover', style: { position: 'relative', height: 80 } },
      React.createElement(CoverImg, { cover: { _src: src } }));
    return { thumbNew: await run(thumb(u1)), thumbCached: await run(thumb(u1)), coverNew: await run(cover(u2)), coverCached: await run(cover(u2)) };
  })()`, true);
  const grew = (r) => !!r && r.anyReveal && r.partial && /^inset\(0px( 0px)*( 0%)?\)$/.test(r.last);
  const plain = (r) => !!r && !r.anyReveal && r.last === 'none';
  check('M18 첨부 썸네일: 받은 사진은 위에서 아래로 드러난다(도중 프레임이 있다) · 끝은 inset(0)', grew(rv?.thumbNew), JSON.stringify(rv?.thumbNew));
  check('M18 첨부 썸네일: 캐시에서 바로 그려진 사진은 드러냄 없이 · 뼈대 없이', plain(rv?.thumbCached) && rv.thumbCached.skel === 0, JSON.stringify(rv?.thumbCached));
  check('M18 주보 표지: 받은 사진은 위에서 아래로 드러나고 끝나면 뼈대를 걷는다', grew(rv?.coverNew) && rv.coverNew.skel === 0, JSON.stringify(rv?.coverNew));
  check('M18 주보 표지: 캐시에서 바로 그려진 사진은 드러냄 없이', plain(rv?.coverCached) && rv.coverCached.skel === 0, JSON.stringify(rv?.coverCached));
}

// ── 예배 순서표(구글 시트 · 2027-01-01) — 주보를 만들면 대표기도·본문이 들어가고, 봉헌자는 시트에 적힌 뒤 수정할 때 빈 칸에 들어간다 ──
// 되돌리기: worshipView create의 seed를 빼면 첫 단정이, worshipDetail draftOf의 blanks를 빼면 둘째가 깨진다.
{
  await ev(plant(null));
  const dt = new Date(Date.now() + 9 * 3600e3); dt.setUTCDate(dt.getUTCDate() + 21 + (7 - dt.getUTCDay()) % 7);
  const day = dt.toISOString().slice(0, 10);
  const csv = (giver) => `,날짜,요일,예배 구분,말씀본문,기도순서,봉헌자\n,${day},일,주일예배,요한복음3:16-21,김윤주,${giver}`;
  const store = (patch) => ev(`(() => { const g = JSON.parse(localStorage.getItem('church_worship_v1')); Object.assign(g, ${JSON.stringify(patch)}); localStorage.setItem('church_worship_v1', JSON.stringify(g)); })()`);
  await store({ planCsv: csv('') });
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship` }); await wait('Page.loadEventFired');
  await waitFor(`!!document.querySelector('.worship-new-open')`);
  await ev(`document.querySelector('.worship-new-open').click()`); await sleep(300);
  // 날짜 칸은 달력이라 React 값으로 바로 고른다(달력 자체는 위 5)가 본다)
  await ev(`(() => { let f = Object.entries(document.querySelector('.worship-new-date button')).find(([k]) => k.startsWith('__reactFiber'))[1];
    while (f && !(f.memoizedProps?.onChange && 'value' in f.memoizedProps)) f = f.return; f.memoizedProps.onChange(${JSON.stringify(day)}); })()`);
  await sleep(200);
  await ev(`document.querySelector('.worship-new-make').click()`); await sleep(1500);
  const saved = () => ev(`(() => { const s = JSON.parse(localStorage.getItem('church_worship_v1')).services.find(x => x.service_date === ${JSON.stringify(day)}); return s && { ref: s.passage_ref, roles: s.roles.map(r => [r.role, r.name]) }; })()`);
  const m1 = await saved();
  check('순서표가 있는 주일의 주보를 만들면 대표기도·본문이 채워진다(봉헌자 칸은 빈 채로)',
    JSON.stringify(m1) === '{"ref":"요한복음 3:16-21","roles":[["대표기도","김윤주"],["헌금봉헌",""]]}', JSON.stringify(m1));
  await store({ planCsv: csv('조해리') });
  await send('Page.navigate', { url: `${URL_BASE}/?p=worship` }); await wait('Page.loadEventFired');
  await waitFor(`!!document.querySelector('.worship-drafts-open')`); await ev(`document.querySelector('.worship-drafts-open').click()`); await sleep(400);
  await ev(`(() => { const d = ${JSON.stringify(`${+day.slice(5, 7)}월 ${+day.slice(8)}일`)}; ([...document.querySelectorAll('.worship-card')].find(x => x.textContent.includes(d)) || {}).click?.(); })()`);
  await waitFor(`!!document.querySelector('.worship-detail')`); await sleep(1200);
  await ev(`${byText('수정')}?.click()`); await sleep(2500);
  const m2 = await saved();
  check('봉헌자가 나중에 적히면 수정할 때 빈 칸에 들어가고 저장된다', JSON.stringify(m2?.roles) === '[["대표기도","김윤주"],["헌금봉헌","조해리"]]', JSON.stringify(m2));
  await ev(`localStorage.removeItem('church_worship_v1')`);
}

check('콘솔 오류 0', logs.length === 0, logs.slice(0, 3).join(' / '));

console.log(results.join('\n'));
console.log(logs.length ? '\n콘솔 오류:\n' + logs.slice(0, 6).join('\n') : '\n콘솔 오류 없음');
ws.close(); chrome.kill(); process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
