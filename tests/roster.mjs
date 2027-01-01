// 청년 명단 관리 — 멤버 화면의 '청년 명단' 탭 (docs/V2.md 결정 1·13 · 권한 표 = 마스터+관리자)
//   node tests/roster.mjs http://localhost:4598
// 앞부분은 서버가 필요 없는 순수 로직(생일 형식·검색·연결 후보·배지), 뒷부분이 브라우저다.
// 명단의 클라우드 데이터는 게스트에 없다 — services/roster.js가 게스트에서
// localStorage('church_roster_v1')로 떨어지므로 여기서 가짜 명단을 심어 검사한다
// (services/word·worship과 같은 방식 · roster.js 머리말).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const URL_BASE = process.argv[2] || 'http://localhost:4174';
const CHROME = (process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const PORT = 9458;
const ROOT = new URL('..', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
const check = (n, p, d = '') => results.push(`${p ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`);

// ── 1. 순수 로직 (브라우저 없이) ────────────────────────────────────────────
// word.mjs와 같은 방식: supabaseClient·people.js import만 우리 것으로 바꿔치기한다.
const tmp = mkdtempSync(join(tmpdir(), 'roster-'));
writeFileSync(join(tmp, 'people.mjs'), [
  'export const fetchPeople = async () => [];',
  'export const fetchRoles = async () => [];',
  'export const fetchGroups = async () => [];',
  'export const fetchGroupMembers = async () => [];',
  'export const guestStore = () => ({ all: () => ({}), rows: () => [], set: () => {} });',
  // people.js의 것과 **같은 값**이어야 한다(호칭 글자는 그 파일이 정본이다 · 0064).
  // 이 줄이 없어서 roster 스위트가 모듈을 못 읽고 통째로 죽어 있었다(2026-09-22에 발견).
  "export const HONORIFIC = { pastor: '전도사님', deacon: '집사님', director: '부장님', brother: '형제', sister: '자매', youth: '청년' };",
].join('\n'));
const rosterSrc = readFileSync(new URL('src/services/roster.js', ROOT), 'utf8')
  .replace("import { supabase } from './supabaseClient.js';", 'const supabase = null;')
  .replace("from './people.js';", "from './people.mjs';")
  .replace("from '../utils.js';", `from '${new URL('src/utils.js', ROOT).href}';`)
  // 자리 겹침 판정(시안 2026-10-16) — import가 없는 순수 모듈이라 그대로 가리킨다
  .replace("from './handover.js';", `from '${new URL('src/services/handover.js', ROOT).href}';`)
  .replace("from './sunWords.js';", `from '${new URL('src/services/sunWords.js', ROOT).href}';`);
writeFileSync(join(tmp, 'roster.mjs'), rosterSrc);
const R = await import(pathToFileURL(join(tmp, 'roster.mjs')).href);

// 화면이 거르는 식과 DB(0035 people_birthday_mmdd)가 **같아야** 한다 —
// 어긋나면 화면은 받아 놓고 저장만 조용히 막힌다.
const sql = readFileSync(new URL('supabase/migrations/0035_people_and_groups.sql', ROOT), 'utf8');
const dbRe = (/check \(birthday is null or birthday ~ '([^']+)'\)/.exec(sql) || [])[1];
check('생일 형식이 DB 체크와 같은 식', R.MMDD.source === dbRe, `${R.MMDD.source} / ${dbRe}`);

// 직분 값이 DB(0043의 role 체크)와 **같은 집합**이어야 한다 — 화면에만 있는 값은
// 저장이 조용히 막히고, DB에만 있는 값은 배지가 안 붙는다.
// 0094가 비전 메이커(vision_maker)를, 0107이 팀장(team_lead — setTeamLead 길)·예배팀장(worship_lead)을 더했다 — 가장 늦은 CHECK를 본다
const roleSql = readFileSync(new URL('supabase/migrations/0129_coordinator_role.sql', ROOT), 'utf8');
const dbRoles = [...(/add constraint people_roles_role_check\s*\n?\s*check \(role in \(([^)]+)\)\)/.exec(roleSql) || [, ''])[1]
  .matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
check('직분 값이 DB 체크와 같은 집합',
  [...R.YEAR_ROLES, R.TEAM_LEAD].sort().join(',') === [...dbRoles].sort().join(','),
  `${R.YEAR_ROLES.join(',')}+${R.TEAM_LEAD} / ${dbRoles.join(',')}`);
check('직분 라벨 아홉 — 교역자·부장·회장·총무·리더순장·리더팀장·예배팀장·비전 메이커·간사',
  R.PASTOR_LABEL === '교역자'
  && R.YEAR_ROLES.map(r => R.ROLE_LABEL[r]).join('·') === '부장·회장·총무·리더순장·리더팀장·예배팀장·비전 메이커·간사',
  R.YEAR_ROLES.map(r => R.ROLE_LABEL[r]).join('·'));
check("'임원'은 더 이상 없다(0043이 부장·총무·리더팀장으로 갈랐다)",
  !('officer' in R.ROLE_LABEL) && !dbRoles.includes('officer'), JSON.stringify(dbRoles));

const bd = (v) => R.parseBirthday(v);
check('생일 05-26', bd('05-26').ok && bd('05-26').value === '05-26', JSON.stringify(bd('05-26')));
check('생일 5-26 → 05-26', bd('5-26').value === '05-26', JSON.stringify(bd('5-26')));
check('생일 0526 → 05-26', bd('0526').value === '05-26', JSON.stringify(bd('0526')));
check('생일은 비워도 된다', bd('').ok && bd('').value === null, JSON.stringify(bd('')));
check('13월은 받지 않는다', bd('13-01').ok === false);
check('32일은 받지 않는다', bd('05-32').ok === false);
check('세 자리는 받지 않는다(1월 26일인지 5월 26일인지 모른다)', bd('526').ok === false);
check('글자는 받지 않는다', bd('오월').ok === false);

const people = [
  { id: 'p1', name: '김윤주', profile_id: 'u1', is_pastor: false },
  { id: 'p2', name: '박 시현', profile_id: null, is_pastor: false },
  { id: 'p3', name: '임재훈', profile_id: 'u2', is_pastor: true },
];
check('이름 검색은 공백을 지우고 본다',
  R.searchPeople(people, '박시현').length === 1 && R.searchPeople(people, '박시현')[0].id === 'p2');
check('일부만 쳐도 잡힌다', R.searchPeople(people, '윤주').length === 1);
check('빈 검색어는 전부', R.searchPeople(people, '').length === 3);

const profiles = [
  { id: 'u1', display_name: '김윤주', approved: true, removed_at: null },
  { id: 'u2', display_name: '임재훈', approved: true, removed_at: null },
  { id: 'u4', display_name: '조해리', approved: true, removed_at: null },
  { id: 'u5', display_name: '신효진', approved: true, removed_at: '2026-08-01T00:00:00Z' },
  { id: 'u6', display_name: '대기중', approved: false, removed_at: null },
];
const cand = R.unlinkedProfiles(profiles, people).map(p => p.id);
check('연결 후보에서 이미 연결된 계정이 빠진다', !cand.includes('u1') && !cand.includes('u2'), JSON.stringify(cand));
check('환송·승인 대기 계정도 후보가 아니다', !cand.includes('u5') && !cand.includes('u6'), JSON.stringify(cand));
check('남는 후보는 조해리 하나', JSON.stringify(cand) === '["u4"]', JSON.stringify(cand));

// **"후보가 없다"를 "모두 연결됐다"로 읽으면 거짓이 된다**(사용자 지적 2026-09-05).
// 승인 대기·환송한 계정은 후보가 아니면서 명단에 연결되어 있지도 않다 — 라이브에 실제로
// 그런 계정이 있었다. 그리고 계정 목록을 아직 못 받았을 때도 빈 배열이라 같은 문장이 떴다.
const linkState = (opts) => R.accountLinkState(opts);
check('계정 목록을 아직 못 받았으면 후보 없음이 아니라 받는 중이다',
  linkState({ profiles: [], people, ready: false }).status === 'loading',
  linkState({ profiles: [], people, ready: false }).status);
check('후보가 있으면 고르는 자리다',
  linkState({ profiles, people, ready: true }).status === 'pick'
  && linkState({ profiles, people, ready: true }).candidates.length === 1);
check('환송·대기 계정만 남았으면 후보 없음이다(모두 연결됐다는 뜻이 아니다)',
  linkState({ profiles: profiles.filter(pr => pr.id !== 'u4'), people, ready: true }).status === 'none');

const sunMap = R.sunNames(
  [{ id: 'g1', name: 'TT순' }, { id: 'g2', name: '꼬순' }],
  [{ group_id: 'g1', person_id: 'p1' }, { group_id: 'g2', person_id: 'p2' }, { group_id: 'gX', person_id: 'p3' }],
);
check('사람마다 올해 순이 붙는다', sunMap.get('p1')[0] === 'TT순' && sunMap.get('p2')[0] === '꼬순');
// 순 자리는 그 해 편성이 정한다(사용자 2027-01-01) — 되돌리기: sunSeats의 leader 줄을 지우면 깨진다
const seats = (y) => R.sunSeats([{ id: 'g1', name: '수빈나무', leader_person_id: 'p1' }], [{ group_id: 'g1', person_id: 'p1' }, { group_id: 'g1', person_id: 'p2' }], y);
check('이끄는 사람은 2026 순장 · 2027 숲지기, 구성원은 이름만', seats(2026).get('p1') === '수빈나무 순장' && seats(2027).get('p1') === '수빈나무 숲지기' && seats(2026).get('p2') === '수빈나무' && !seats(2027).has('p3'));
check('그 해에 없는 순은 안 붙는다', sunMap.get('p3') === undefined);

const roleMap = R.rolesByPerson([
  { person_id: 'p1', year: 2026, role: 'lead_team' },
  { person_id: 'p3', year: 2026, role: 'president' },
]);
check('리더순장은 2027부터 숲장(그 전 해는 그대로)', R.roleName('lead_sunjang', 2026) === '리더순장' && R.personBadges(people[0], new Set(['lead_sunjang']), { year: 2027 }).join() === '숲장');
check('갈라진 직분도 배지가 된다', R.personBadges(people[0], roleMap.get('p1')).join() === '리더팀장',
  JSON.stringify(R.personBadges(people[0], roleMap.get('p1'))));
check('교역자 배지가 먼저 온다',
  JSON.stringify(R.personBadges(people[2], roleMap.get('p3'))) === '["교역자","회장"]',
  JSON.stringify(R.personBadges(people[2], roleMap.get('p3'))));
check('직분이 없으면 배지도 없다', R.personBadges(people[1], roleMap.get('p2')).length === 0);

// 새신자(newcomer_at · 0119) — 배지는 온 날부터 석 달만이다(사용자 결정 2026-10-21). 값은 지우지 않는다(연말 보고가 센다).
// **되돌리기**: newcomerShown의 `+ NEWCOMER_MONTHS`를 빼면(온 날에 끝) 첫 셋이 깨진다.
check('새신자 배지 — 온 날 · 석 달 안은 붙는다',
  R.newcomerShown('2026-10-19', '2026-10-19') && R.newcomerShown('2026-10-19', '2027-01-18'));
check('새신자 배지 — 석 달이 되는 날부터는 안 붙는다', !R.newcomerShown('2026-10-19', '2027-01-19'));
check('새신자 배지 — 해를 넘는 달도 맞게 센다(11-30 → 2월 끝까지)',
  R.newcomerShown('2026-11-30', '2027-02-28') && !R.newcomerShown('2026-11-30', '2027-03-01'));
check('새신자가 아니면(null) 배지가 없다', !R.newcomerShown(null, '2026-10-21') && !R.newcomerShown('', '2026-10-21'));
check('새신자 배지는 직분 배지 맨 끝에 선다',
  JSON.stringify(R.personBadges(people[2], roleMap.get('p3'), { newcomer: true })) === '["교역자","회장","새신자"]');

// 명단 한 벌은 **캐시를 먼저 그린다**(services/cache.js). 게스트에서는 조회가 즉시
// 끝나 브라우저로는 이 차이를 볼 수 없으므로(스켈레톤이 한 프레임도 안 뜬다) 화면
// 소스로 지킨다: 탭을 누를 때마다 `setBook(null)`로 되돌리면 클라우드에서 매 진입마다
// 스켈레톤이다(사용자 지적 2026-09-05 — "명단이 계속 스켈레톤으로 나온다").
const viewSrc = readFileSync(new URL('src/views/membersView.jsx', ROOT), 'utf8');
// 주석은 걷어낸다 — 이 파일의 주석이 왜 그렇게 하지 않는지를 설명하며 같은 글자를 쓴다
const viewCode = viewSrc.replace(/^\s*\/\/.*$/gm, '');
check('멤버 화면이 명단 캐시를 읽고 쓴다',
  /import \{[^}]*readCache[^}]*writeCache[^}]*\} from '\.\.\/services\/cache\.js'/.test(viewCode));
check('명단을 다시 받을 때 스켈레톤으로 되돌리지 않는다', !/setBook\(null\)/.test(viewCode));

// 줄은 **화면 함수 밖**에서 만든다. 안에서 만들면 렌더마다 새 컴포넌트 타입이 되어
// 리액트가 줄을 통째로 떼었다 다시 붙이고, `.dc-row` 등장 모션(fill-mode both)이 그때마다
// 처음부터 돈다 — 이 화면은 useMinuteTick으로 1분마다 다시 그리므로 목록이 1분마다
// 한 번씩 떠올랐다. 헤드리스로 1분을 기다릴 수 없어 소스로 못 박는다.
// 되돌리기 확인: MemberRow를 MembersView 안으로 되돌리면 이 검사가 깨진다.
check('가입자 줄은 화면 함수 밖에서 만든다(렌더마다 다시 붙으면 등장 모션이 반복된다)',
  /^function MemberRow\(/m.test(viewCode)
  && viewCode.indexOf('function MemberRow(') < viewCode.indexOf('export function MembersView'),
  String(viewCode.indexOf('function MemberRow(')));

// **내 줄에는 환송해주기·계정 합치기가 없다**(사용자 결정 2026-10-14). 게스트에는 로그인이 없어 '내 줄'이
// 없으므로 화면 소스로 지킨다: 함께하는 사람 줄의 action이 isMe로 갈리고, isMe는 앱 다른 자리와 같은
// 규칙(supabaseClient.isMyUid — 세션 uid와 남긴 계정 id 둘 다 · 0063)이다.
// 되돌리기 확인: `action={isMe(row.id) ? null : (`를 `action={(`로 되돌리면 첫 검사가, isMe를 세션 uid
// 비교(`id === sessionUid`)로 바꾸면 둘째 검사가 깨진다.
// (2026-10-14 C3: 그 action이 [640부터 글자 버튼 둘 | 폰 '⋯' 메뉴] 한 벌이 되었다 — 둘 다 같은 isMe 갈래 안이다)
check('가입자 탭의 내 줄에는 환송해주기·계정 합치기가 서지 않는다(글자 버튼도 ⋯ 메뉴도)',
  /action=\{isMe\(row\.id\) \? null : \(<>[\s\S]{0,300}members-actions[\s\S]{0,400}members-merge[\s\S]{0,1600}환송해주기[\s\S]{0,600}<MemberMenu /.test(viewCode));
check("'나'는 세션 uid와 남긴 계정 id 둘 다다(합친 계정 · isMyUid)",
  /const isMe = \(id\) => isMyUid\(id, sessionUid\);/.test(viewCode)
  && /import \{[^}]*isMyUid[^}]*\} from '\.\.\/services\/supabaseClient\.js'/.test(viewCode));

// 이름 찾기 칸은 한 벌이다(NameSearch · 19차 묶음 J) — 명단 탭 머리 · 가입자 잇기 판 · 확인 전 합치기 판(0128)이 같은 칸을 쓴다.
// 되돌리기 확인: 잇기 판의 칸을 손으로 다시 적으면 자리표가 두 번 나와 깨진다.
const rosterUi = readFileSync(new URL('src/components/roster.jsx', ROOT), 'utf8');
check('이름 찾기 칸은 roster.jsx에 한 벌(NameSearch)이고 세 자리가 그것을 쓴다',
  rosterUi.split('placeholder="이름으로 찾기"').length === 2 && (rosterUi.match(/<NameSearch /g) || []).length === 3,
  String(rosterUi.split('placeholder="이름으로 찾기"').length - 1));

// ── 2. 브라우저 ─────────────────────────────────────────────────────────────
const prof = mkdtempSync(join(tmpdir(), 'croster-'));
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

// 글자로 버튼을 찾는다 — 못 찾으면 던지지 말고 false를 돌려준다(§6-40)
const clickText = (label, scope = 'document') => ev(`(() => {
  const root = ${scope}; if (!root) return false;
  const b = [...root.querySelectorAll('button')].find(x => x.textContent.trim() === ${JSON.stringify(label)});
  if (!b) return false; b.click(); return true;
})()`);
const inRow = (pid) => `document.querySelector('[data-person="${pid}"]')`;
// 연도는 세그먼트 컨트롤이다(네이티브 select가 아니다)
const pickYear = (y) => ev(`(() => {
  const b = document.querySelector('[data-year="${y}"]'); if (!b) return false; b.click(); return true;
})()`);
// 생일은 우리 데이트피커로 고른다(글자로 받지 않는다 — 연도 없는 모드).
// 달 머리글이 원하는 달이 될 때까지 ◀를 누르고 날을 누른다.
// **달력은 트리거 안이 아니라 body에 있다**(2026-09-22 · 포털로 옮겼다 — 좁은 화면에서
// 화면 밖으로 나가던 것을 고치면서). 여는 버튼만 scope 안에서 찾고, 열린 달력은
// 문서에서 찾는다(한 번에 하나만 열린다).
const pickBirthday = (month, day, scope = 'document') => ev(`(async () => {
  const root = ${scope}; if (!root) return 'no-scope';
  const trg = root.querySelector('button[aria-label="생일"]');
  if (!trg) return 'no-trigger';
  const cal = () => document.querySelector('[data-datepicker]');
  if (!cal()) trg.click();
  await new Promise(r => setTimeout(r, 150));
  const head = () => (cal()?.querySelector('span.font-semibold') || {}).textContent?.trim();
  for (let i = 0; i < 24 && head() !== '${month}월'; i++) {
    const prev = cal()?.querySelectorAll('button')[0];
    if (!prev) return 'no-prev';
    prev.click();
    await new Promise(r => setTimeout(r, 60));
  }
  if (head() !== '${month}월') return 'month:' + head();
  const cell = [...(cal()?.querySelectorAll('button') || [])]
    .find(b => b.textContent.trim() === '${day}');
  if (!cell) return 'no-day';
  cell.click();
  await new Promise(r => setTimeout(r, 120));
  return 'ok';
})()`, true);
const fill = (sel, value) => ev(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return false;
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement : (el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement);
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(String(value))});
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  return true;
})()`);
const stored = (table) => ev(`(JSON.parse(localStorage.getItem('church_roster_v1') || '{}')['${table}'] || [])`);

const YEAR = new Date().getFullYear();
const TODAY = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
const person = (id, name, extra = {}) => ({
  id, name, birthday: null, teams: [], is_pastor: false, profile_id: null,
  note: null, removed_at: null, created_at: '2026-01-01T00:00:00Z', ...extra,
});
const seed = {
  people: [
    person('p1', '김윤주', { birthday: '02-13', teams: ['엔지니어팀'], profile_id: 'u1' }),
    person('p2', '천진영', { birthday: '03-05' }),
    person('p3', '강예은', { birthday: '10-02', newcomer_at: TODAY }),
    person('p4', '임재훈', { teams: ['찬양팀'], profile_id: 'u2', is_pastor: true }),
    person('p5', '노준석', { birthday: '05-26', teams: ['찬양팀'], profile_id: 'u3' }),
    person('p6', '박 시현', { birthday: '11-06', newcomer_at: '2020-01-05' }),
    person('p7', '남다율', { removed_at: '2026-08-20T00:00:00Z' }),
  ],
  people_roles: [
    { person_id: 'p5', year: YEAR, role: 'president' },
    { person_id: 'p2', year: YEAR, role: 'lead_sunjang' },
    { person_id: 'p1', year: YEAR, role: 'lead_team' },
  ],
  groups: [
    { id: 'g1', type: 'sun', name: 'TT순', year: YEAR, leader_person_id: 'p5', removed_at: null },
    { id: 'g2', type: 'sun', name: '꼬순', year: YEAR, leader_person_id: 'p1', removed_at: null },
  ],
  group_members: [
    { group_id: 'g1', person_id: 'p5' }, { group_id: 'g2', person_id: 'p1' },
  ],
  profiles: [
    { id: 'u1', display_name: '김윤주', email: 'a@x.com', avatar_url: null, approved: true, removed_at: null, created_at: '2026-01-01T00:00:00Z', last_seen_at: null },
    { id: 'u2', display_name: '임재훈', email: 'b@x.com', avatar_url: null, approved: true, removed_at: null, created_at: '2026-01-02T00:00:00Z', last_seen_at: null },
    { id: 'u3', display_name: '노준석', email: 'c@x.com', avatar_url: null, approved: true, removed_at: null, created_at: '2026-01-03T00:00:00Z', last_seen_at: null },
    { id: 'u4', display_name: '조해리', email: 'd@x.com', avatar_url: null, approved: true, removed_at: null, created_at: '2026-01-04T00:00:00Z', last_seen_at: null },
    // 환송한 계정(approved=false + removed_at)과 승인 대기 계정 — 둘 다 연결 후보가 아니다
    { id: 'u5', display_name: '신효진', email: 'e@x.com', avatar_url: null, approved: false, removed_at: '2026-08-01T00:00:00Z', created_at: '2026-01-05T00:00:00Z', last_seen_at: null },
    { id: 'u6', display_name: '대기중', email: 'f@x.com', avatar_url: null, approved: false, removed_at: null, created_at: '2026-01-06T00:00:00Z', last_seen_at: null },
  ],
};

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_BASE });
await wait('Page.loadEventFired');
await ev(`(() => {
  localStorage.setItem('theme', 'light');
  localStorage.setItem('church_roster_v1', ${JSON.stringify(JSON.stringify(seed))});
})()`);
// '멤버' 화면은 전역 메뉴다(App.jsx GLOBAL_MENUS) — 주소로 바로 연다.
// 게스트 모드에서는 프로필 메뉴의 '멤버 관리' 줄이 안 보인다(로그인 세션이 없다).
await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
await wait('Page.loadEventFired');
await sleep(1400);

// 1) 기존 '가입자' 구역이 그대로다 — 명단을 붙이면서 깨뜨리면 안 되는 자리
const account = await ev(`(() => {
  const t = document.body.innerText;
  const btns = [...document.querySelectorAll('button')].map(b => b.textContent.trim());
  return { head: t.includes('멤버 관리'), together: t.includes('함께하는 사람'),
           admins: t.includes('관리자'), waiting: t.includes('승인을 기다리는 사람'),
           farewell: btns.includes('환송해주기'), invite: btns.includes('다시 초대하기'),
           tabs: btns.includes('가입자') && btns.includes('청년 명단') };
})()`);
check('멤버 화면이 열린다', account.head === true);
check("'가입자' 구역이 그대로다(함께하는 사람 · 관리자 · 환송해주기)",
  account.together && account.admins && account.farewell, JSON.stringify(account));
check('승인 대기·환송한 사람 구역도 그대로다', account.waiting && account.invite, JSON.stringify(account));
check('[가입자 | 청년 명단] 탭', account.tabs === true, JSON.stringify(account));

// 줄 등장 모션 — 다른 화면(마감 목록·보드)의 관례대로 `.dc-row`다. 여기만 없어서
// 목록이 통째로 툭 나타났다(사용자 지적 2026-09-07). 순번 지연이 첫 마운트에만
// 걸리는지는 순수 검사가 본다(logcheck '순차 등장 배선').
const motion = await ev(`(() => {
  const sec = [...document.querySelectorAll('section')]
    .find(s => (s.querySelector('h3')?.textContent || '').includes('함께하는 사람'));
  const rows = sec ? [...sec.querySelectorAll('.dc-row')] : [];
  const anim = rows[0] ? getComputedStyle(rows[0]).animationName : '';
  // 탭 내용은 새로 들어온다(.dc-screen) — 가입자 쪽은 감싸개가, 명단 쪽은 RosterPanel 뿌리가 가진다
  const wrap = [...document.querySelectorAll('main .dc-screen')].length;
  return { rows: rows.length, anim, wrap };
})()`);
check('가입자 목록 줄에 등장 모션이 있다(.dc-row)',
  motion.rows > 0 && motion.anim === 'dc-row-in', JSON.stringify(motion));
check('탭 내용이 .dc-screen으로 들어온다', motion.wrap >= 2, JSON.stringify(motion));

// ── '몇 분 전 다녀감'이 대시보드와 같은 값인가 (2026-09-05 사용자 지적) ──────
// 이 화면의 계정 목록은 열 때 한 번 받는 스냅샷이라(cloud.listMembersAdmin) 다녀간
// 시각이 굳는다 — 열어 둔 동안 대시보드와 벌어졌다. 그래서 그 칸만 **대시보드가 보는
// 스토어**에서 겹쳐 쓴다(같은 값·같은 실시간 경로). 게스트에는 클라우드가 없으니
// 스토어를 localStorage로 심어, 그 겹쳐 쓰기가 화면까지 오는지 본다.
// 심는 값은 u1(김윤주)뿐이고 그 사람의 created_at은 가장 **오래된** 값이다 —
// 겹쳐 쓰지 않으면 u1이 목록 맨 아래이므로, 순서만 봐도 어느 값을 쓰는지 갈린다.
const seenIso = new Date(Date.now() - 7 * 60000).toISOString();
await ev(`(() => {
  localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify({
    currentUser: { name: '노준석', team: '찬양팀' },
    members: [{ id: 'u1', name: '김윤주', avatarUrl: '', birthday: '', team: '', teams: [] }],
    activityFeed: [], projects: { byId: {}, allIds: [] }, tasks: { byId: {}, allIds: [] },
  }))});
  const s = JSON.parse(localStorage.getItem('church_app_v4'));
  s.members[0].lastSeenAt = ${JSON.stringify(seenIso)};
  localStorage.setItem('church_app_v4', JSON.stringify(s));
})()`);
await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
await wait('Page.loadEventFired');
await sleep(1400);
const seenRow = await ev(`(() => {
  const sec = [...document.querySelectorAll('section')]
    .find(s => (s.querySelector('h3')?.textContent || '').includes('함께하는 사람'));
  if (!sec) return { ok: false };
  // 이름은 줄의 첫 말줄임 칸이다 — 옆에 '명단 미연결' 칩이 붙을 수 있어 p 전체 글자로 읽지 않는다(2026-09-25)
  const names = [...sec.querySelectorAll('.dc-row')].map(r => r.querySelector('span.truncate')?.textContent.trim());
  const metas = [...sec.querySelectorAll('p.truncate:not(.font-semibold)')].map(p => p.textContent.trim());
  return { ok: true, names, first: names[0], meta: metas[0], body: document.body.innerText.includes('7분 전 다녀감') };
})()`);
check('멤버 화면의 다녀간 시각이 스토어(대시보드와 같은 값)를 따른다',
  seenRow.body === true && /7분 전 다녀감/.test(seenRow.meta || ''), JSON.stringify(seenRow));
check('그 값으로 정렬까지 한다(가입순이면 맨 아래였을 사람이 맨 위)',
  seenRow.first === '김윤주', JSON.stringify(seenRow.names));
// 심은 스토어를 걷어내고 원래 자리로 — 뒤 검사들이 이 페이지에서 이어진다
await ev(`localStorage.removeItem('church_app_v4')`);
await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
await wait('Page.loadEventFired');
await sleep(1400);

// 2) 명단 목록 — 이름 · 생일 · 팀 · 순 · 직분 배지 · 계정 연결
check("'청년 명단' 탭으로 간다", await clickText('청년 명단'));
await sleep(700);

// 도구 줄(찾기 · 연도 · 명단 추가) — **줄을 정해서 그린다.** flex-wrap에 맡겼더니
// 375~430px에서 '명단 추가'만 다음 줄로 떨어져 왼쪽에 혼자 섰다(사용자 지적 2026-09-07).
const toolbar = () => ev(`(() => {
  const input = document.querySelector('input[aria-label="이름으로 찾기"]');
  if (!input) return null;
  const bar = input.closest('div').parentElement;
  const add = [...bar.querySelectorAll('button')].find(b => b.textContent.trim() === '명단 추가');
  const yr = bar.querySelector('[aria-label="연도"]');
  if (!add || !yr) return null;
  const r = (el) => { const b = el.getBoundingClientRect(); return { t: Math.round(b.top), l: Math.round(b.left), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const box = r(bar), find = r(input.closest('div')), a = r(add), y = r(yr);
  // 줄 수는 top을 8px 오차로 묶어 센다 — items-center라 높이가 다른 것끼리 top이 몇 px 어긋난다
  const tops = [find.t, a.t, y.t].sort((m, n) => m - n);
  let lines = 1;
  for (let i = 1; i < tops.length; i++) if (tops[i] - tops[i - 1] > 8) lines++;
  return { box, find, add: a, year: y, lines };
})()`);
const deskBar = await toolbar();
check('1440px에서는 찾기·연도·명단 추가가 한 줄', deskBar && deskBar.lines === 1, JSON.stringify(deskBar));
check('한 줄일 때 차례는 찾기 → 연도 → 명단 추가',
  deskBar && deskBar.find.r <= deskBar.year.l && deskBar.year.r <= deskBar.add.l, JSON.stringify(deskBar));
const read = () => ev(`(() => {
  const rows = [...document.querySelectorAll('[data-person]')].map(r => ({
    id: r.dataset.person,
    text: r.innerText.replace(/\\s+/g, ' ').trim(),
    badges: [...r.querySelectorAll('[data-badge]')].map(b => b.dataset.badge),
    sun: (r.querySelector('[data-sun]') || {}).textContent || '',
    linked: !!r.querySelector('[aria-label="계정 연결됨"]'),
  }));
  const sec = document.querySelector('[data-removed-section]');
  const goneIds = sec ? [...sec.querySelectorAll('[data-person]')].map(r => r.dataset.person) : [];
  return { rows, goneIds };
})()`);
let list = await read();
const rowOf = (l, pid) => l.rows.find(r => r.id === pid) || {};
check('청년 명단이 뜬다(함께하는 6명 · 환송 1명)',
  list.rows.length === 7 && list.goneIds.length === 1 && list.goneIds[0] === 'p7',
  JSON.stringify({ n: list.rows.length, gone: list.goneIds }));
check('이름·생일·팀이 한 줄에',
  rowOf(list, 'p1').text.includes('김윤주') && rowOf(list, 'p1').text.includes('2월 13일')
  && rowOf(list, 'p1').text.includes('엔지니어팀'), rowOf(list, 'p1').text);
check('올해 순이 붙는다', rowOf(list, 'p1').sun.startsWith('꼬순') && rowOf(list, 'p5').sun.startsWith('TT순'),
  JSON.stringify([rowOf(list, 'p1').sun, rowOf(list, 'p5').sun]));
check('직분 배지 — 교역자·회장·리더순장·리더팀장',
  JSON.stringify(rowOf(list, 'p4').badges) === '["교역자"]'
  && JSON.stringify(rowOf(list, 'p5').badges) === '["회장"]'
  && JSON.stringify(rowOf(list, 'p2').badges) === JSON.stringify([R.roleName('lead_sunjang', YEAR)])
  && JSON.stringify(rowOf(list, 'p1').badges) === '["리더팀장"]',
  JSON.stringify(list.rows.map(r => [r.id, r.badges])));
check('새신자 배지 — 석 달 안(강예은)에만 붙고 오래전(박 시현)에는 안 붙는다',
  rowOf(list, 'p3').badges.includes('새신자') && !rowOf(list, 'p6').badges.includes('새신자'),
  JSON.stringify([rowOf(list, 'p3').badges, rowOf(list, 'p6').badges]));
check('계정이 연결된 사람에만 연결 표시',
  rowOf(list, 'p1').linked && rowOf(list, 'p4').linked && !rowOf(list, 'p3').linked,
  JSON.stringify(list.rows.map(r => [r.id, r.linked])));

// 3) 이름 검색 — 공백을 지우고 본다
await fill('input[aria-label="이름으로 찾기"]', '박시현');
await sleep(350);
list = await read();
check('이름으로 찾는다(공백 무시 · 환송한 사람도 같이 걸린다)',
  list.rows.length === 1 && list.rows[0].id === 'p6' && list.goneIds.length === 0,
  JSON.stringify(list.rows.map(r => r.id)));
await fill('input[aria-label="이름으로 찾기"]', '');
await sleep(300);

// 4) 명단 추가 — 이름 필수 · **생일은 데이트피커로 고른다**(글자로 받지 않는다.
//    사용자 지시 2026-09-05 — 틀린 값이 아예 만들어지지 않으니 '예: 05-26' 안내와
//    '생일은 05-26처럼 적어주세요' 오류 줄도 같이 없어졌다).
check("'명단 추가'", await clickText('명단 추가'));
await sleep(300);
const emptyForm = await ev(`(() => ({
  off: [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '추가')?.disabled,
  typed: !!document.querySelector('input[aria-label="생일"]'),
  picker: !!document.querySelector('button[aria-label="생일"]'),
  hint: document.body.innerText.includes('05-26'),
}))()`);
check('이름이 비면 추가할 수 없다', emptyForm.off === true, JSON.stringify(emptyForm));
check('생일은 글자칸이 아니라 데이트피커다',
  emptyForm.typed === false && emptyForm.picker === true && emptyForm.hint === false,
  JSON.stringify(emptyForm));
await fill('input[aria-label="이름"]', '주재영');
await sleep(250);
const picked = await pickBirthday(6, 28);
check('생일을 데이트피커로 고른다(6월 28일)', picked === 'ok', String(picked));
check('고른 생일이 버튼에 그대로 보인다',
  await ev(`(document.querySelector('button[aria-label="생일"]') || {}).innerText?.trim()`) === '6월 28일');
const okForm = await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '추가')?.disabled`);
check('이름을 채우면 추가할 수 있다', okForm === false, String(okForm));
// 새신자 칩 — 켜면 오늘(KST) 날짜가 칩에 붙는다
const ncOn = await ev(`(() => { const b = document.querySelector('[data-newcomer]'); b?.click(); return true; })()`);
await sleep(200);
const ncText = await ev(`document.querySelector('[data-newcomer]')?.textContent.trim()`);
check('새신자 칩을 켜면 오늘 날짜가 붙는다',
  ncOn && ncText === `새신자 · ${+TODAY.slice(5, 7)}월 ${+TODAY.slice(8, 10)}일`, String(ncText));
check('추가', await clickText('추가'));
await sleep(700);
const added = (await stored('people')).find(p => p.name === '주재영');
check('추가한 사람이 청년 명단에 남는다(생일은 MM-DD로 맞춰서)',
  !!added && added.birthday === '06-28', JSON.stringify(added));
check('새신자로 추가하면 newcomer_at이 오늘(KST)이다', added?.newcomer_at === TODAY, JSON.stringify(added));

// 새신자 끄기 — 다른 해 날짜는 연도까지 적고, 끄고 저장하면 null이다(박 시현 · 2020-01-05)
check('박 시현 줄을 편다', await clickText('수정하기', inRow('p6')));
await sleep(350);
const oldNc = await ev(`${inRow('p6')}?.querySelector('[data-newcomer]')?.textContent.trim()`);
check('다른 해 새신자 날짜는 연도까지 적는다', oldNc === '새신자 · 2020년 1월 5일', String(oldNc));
await ev(`${inRow('p6')}?.querySelector('[data-newcomer]')?.click()`);
await sleep(150);
check('저장', await clickText('저장', inRow('p6')));
await sleep(700);
check('새신자를 끄고 저장하면 newcomer_at이 null이다',
  (await stored('people')).find(p => p.id === 'p6')?.newcomer_at === null,
  JSON.stringify((await stored('people')).find(p => p.id === 'p6')));
list = await read();
check('추가한 사람이 목록에 선다',
  list.rows.some(r => r.text.includes('주재영') && r.text.includes('6월 28일')),
  JSON.stringify(list.rows.map(r => r.text).slice(0, 3)));

// 5) 직분 지정 — 연도별(부장·회장·총무·리더순장·리더팀장) + 교역자(연도 무관)
//    패널의 짜임도 같이 본다: 칩 한 줄 · 이름·생일·메모 한 줄 · 환송은 머리줄(맨 아래가 아니다).
check('강예은 줄을 편다', await clickText('수정하기', inRow('p3')));
await sleep(350);
const panel = await ev(`(() => {
  const r = ${inRow('p3')}; if (!r) return null;
  const chips = [...r.querySelectorAll('[aria-pressed]')].map(b => b.textContent.trim());
  const btns = [...r.querySelectorAll('button')].map(b => b.textContent.trim());
  // 생일만 데이트피커(버튼)이고 나머지 둘은 글자칸이다
  const labels = [
    r.querySelector('input[aria-label="이름"]') ? '이름' : null,
    r.querySelector('button[aria-label="생일"]') ? '생일' : null,
    r.querySelector('input[aria-label="메모"]') ? '메모' : null,
  ].filter(Boolean);
  return { chips, labels, farewell: btns.indexOf('환송해주기'), save: btns.indexOf('저장'),
           cancel: btns.indexOf('취소') };
})()`);
// 묶음(교역자 | 부장 | 임원 | 팀장·예배팀장 | 비전 메이커 · services/handover.js · 0107) — 올해(2026)에는 예배팀장 칩이 팀장 뒤에 선다
// 2027부터는 리더팀장·예배팀장이 고르는 줄에 안 선다(handover.LAST_OFFERED_YEAR · 사용자 결정)
const wantChips = ['교역자', '부장', '회장', '총무', YEAR <= 2026 ? '리더순장' : '숲장', '리더팀장', '팀장', '예배팀장', YEAR <= 2026 ? '비전 메이커' : '간사']
  .filter(l => YEAR <= 2026 || !['리더팀장', '예배팀장'].includes(l));
check('직분 칩이 교역자·부장·회장·총무·리더순장·리더팀장·팀장·예배팀장·비전 메이커 한 줄',
  JSON.stringify((panel.chips || []).slice(-wantChips.length))
    === JSON.stringify(wantChips),
  JSON.stringify(panel.chips));
check('이름·생일·메모가 한 줄에 셋', JSON.stringify(panel.labels) === '["이름","생일","메모"]',
  JSON.stringify(panel.labels));
check('환송해주기는 패널 맨 아래가 아니라 머리줄이다(저장보다 먼저 나온다)',
  panel.farewell >= 0 && panel.save >= 0 && panel.farewell < panel.save,
  JSON.stringify({ farewell: panel.farewell, save: panel.save }));
check('도구 줄은 저장 왼쪽 · 취소 오른쪽 끝(§8)',
  panel.save >= 0 && panel.cancel === panel.save + 1,
  JSON.stringify({ save: panel.save, cancel: panel.cancel }));
// 데이트피커를 열면 **그 사람의 생일 달**이 떠야 한다(강예은은 10월 2일).
// 이번 달이 뜨면 그 사람의 생일을 보러 온 사람이 달을 다시 찾아야 한다.
const openedAt = await ev(`(() => {
  const r = ${inRow('p3')}; if (!r) return null;
  r.querySelector('button[aria-label="생일"]')?.click();
  return true;
})()`);
await sleep(400);
const dpick = await ev(`(() => {
  const box = document.querySelector('[data-datepicker]');
  if (!box) return null;
  return { head: box.querySelector('span.font-semibold')?.textContent.trim(),
           weekday: box.innerText.includes('월 화 수'),
           picked: [...box.querySelectorAll('button')].find(b => /bg-accent/.test(b.className))?.textContent.trim() };
})()`);
check('생일 피커는 그 사람의 생일 달로 열린다(연도·요일 줄 없이)',
  !!openedAt && dpick?.head === '10월' && dpick?.picked === '2' && dpick?.weekday === false,
  JSON.stringify(dpick));
await ev(`document.body.click()`);
await sleep(250);
await sleep(350);
check('회장으로 지정', await clickText('회장', inRow('p3')));
await sleep(600);
let roles = await stored('people_roles');
check('연도별 직분이 저장된다',
  roles.some(r => r.person_id === 'p3' && r.year === YEAR && r.role === 'president'), JSON.stringify(roles));
list = await read();
check('배지가 바로 붙는다', rowOf(list, 'p3').badges.includes('회장'), JSON.stringify(rowOf(list, 'p3').badges));
// **직분 줄로 좁혀서 누른다**(2026-09-22). 소속 줄에 '교역자' 칩을 잠깐 넣었을 때 그냥
// 이름으로 찾다가 앞에 있는 소속 칩을 눌러 엉뚱한 칸이 바뀌었다. 칩은 도로 뺐지만
// 좁히는 것은 남긴다 — 글자로 찾는 검사는 같은 이름이 하나뿐이라는 가정에 기댄다.
check('교역자 토글', await clickText('교역자', `${inRow('p3')}.querySelector('[data-roles]')`));
await sleep(600);
check('교역자는 명단 속성이다(is_pastor)',
  (await stored('people')).find(p => p.id === 'p3')?.is_pastor === true);
check('다시 누르면 직분이 풀린다', await clickText('회장', inRow('p3')));
await sleep(600);
roles = await stored('people_roles');
check('직분 지정이 해제된다',
  !roles.some(r => r.person_id === 'p3' && r.role === 'president'), JSON.stringify(roles));
check('펼친 줄을 닫는다', await clickText('닫기', inRow('p3')));
await sleep(300);

// 6) 연도 — 세그먼트 컨트롤이다(값이 셋뿐이라 네이티브 select를 걷어냈다).
//    직분은 그 해의 것만 보인다(교역자는 연도와 무관하다).
const years = await ev(`[...document.querySelectorAll('[data-year]')].map(b => b.dataset.year)`);
// 2026(명단의 첫 해)부터 내년까지 · 적어도 2028까지 — 해가 바뀌어도 지난해 직분을 볼 수 있다
const wantYears = Array.from({ length: Math.max(2028, YEAR + 1) - 2025 }, (_, i) => String(2026 + i));
check('연도는 2026부터 내년까지(지난해가 남는다)',
  JSON.stringify(years) === JSON.stringify(wantYears), JSON.stringify(years));
check('처음 고른 해는 올해', await ev(`document.querySelector('[data-year][aria-pressed="true"]')?.dataset.year`) === String(YEAR));
check(`${YEAR + 1}년으로`, await pickYear(YEAR + 1));
await sleep(800);
list = await read();
check('연도를 바꾸면 그 해 직분만 보인다',
  rowOf(list, 'p5').badges.length === 0 && rowOf(list, 'p1').badges.length === 0,
  JSON.stringify(list.rows.map(r => [r.id, r.badges])));
check('교역자 배지는 연도를 타지 않는다',
  JSON.stringify(rowOf(list, 'p4').badges) === '["교역자"]', JSON.stringify(rowOf(list, 'p4').badges));
check(`${YEAR}년으로 되돌린다`, await pickYear(YEAR));
await sleep(800);
list = await read();
check('연도를 되돌리면 직분이 돌아온다', rowOf(list, 'p5').badges.includes('회장'),
  JSON.stringify(rowOf(list, 'p5').badges));

// 7) 계정 연결 — 연결된 계정은 후보에서 빠진다(이름이 같아도 자동 연결은 없다)
check('강예은 줄을 편다', await clickText('수정하기', inRow('p3')));
await sleep(400);
check("'계정 연결'", await clickText('계정 연결', inRow('p3')));
await sleep(350);
const cands = await ev(`(() => {
  const r = ${inRow('p3')}; if (!r) return null;
  const box = r.querySelector('.overflow-y-auto');
  return box ? [...box.querySelectorAll('button')].map(b => b.textContent.trim()).filter(t => t !== '닫기') : null;
})()`);
check('연결 후보는 아직 연결되지 않은 계정뿐',
  Array.isArray(cands) && cands.length === 1 && cands[0].includes('조해리'), JSON.stringify(cands));
await ev(`(() => { const r=${inRow('p3')}; const box=r.querySelector('.overflow-y-auto');
  box.querySelector('button').click(); })()`);
await sleep(700);
check('고른 계정이 연결된다',
  (await stored('people')).find(p => p.id === 'p3')?.profile_id === 'u4');
list = await read();
check('연결 표시가 바로 붙는다', rowOf(list, 'p3').linked === true);

// 후보가 하나도 없을 때 — **사실만 말한다.** 예전에는 "가입한 계정이 모두 명단에 이어져
// 있어요"였는데, 승인 대기·환송한 계정은 후보가 아니면서 연결되어 있지도 않아 거짓이었다.
check('박 시현 줄을 편다', await clickText('수정하기', inRow('p6')));
await sleep(400);
const noCand = await ev(`(${inRow('p6')} || {}).innerText || ''`);
check('후보가 없으면 "연결할 수 있는 가입자가 없어요"라고만 한다',
  /연결할 수 있는 가입자가 없어요/.test(noCand) && !/모두/.test(noCand),
  noCand.replace(/\s+/g, ' ').slice(0, 140));

check('강예은 줄을 다시 편다', await clickText('수정하기', inRow('p3')));
await sleep(400);
check("'연결 해제'", await clickText('연결 해제', inRow('p3')));
await sleep(700);
check('연결을 해제하면 비워진다',
  (await stored('people')).find(p => p.id === 'p3')?.profile_id === null);

// 8) 환송 · 되돌리기 — 행은 지우지 않는다(출석이 매달려 있다)
check('천진영 줄을 편다', await clickText('수정하기', inRow('p2')));
await sleep(400);
check('환송해주기', await clickText('환송해주기', inRow('p2')));
await sleep(350);
const confirmed = await ev(`(() => {
  const pop = [...document.body.children].find(c => /z-\\[90\\]/.test(c.className || ''));
  if (!pop) return false;
  const ask = pop.innerText.includes('지난 출석 기록은 그대로 남아요');
  const b = [...pop.querySelectorAll('button')].find(x => x.textContent.trim() === '환송');
  if (!b) return false; b.click(); return ask;
})()`);
check('환송은 확인 팝오버를 거친다', confirmed === true);
await sleep(700);
list = await read();
check('환송하면 환송한 사람으로 옮겨간다', list.goneIds.includes('p2'), JSON.stringify(list.goneIds));
check('행은 지우지 않는다(removed_at만 찍는다)',
  !!(await stored('people')).find(p => p.id === 'p2')?.removed_at);
check('되돌리기', await clickText('되돌리기', inRow('p2')));
await sleep(700);
list = await read();
check('되돌리면 청년 명단으로 돌아온다',
  !list.goneIds.includes('p2') && (await stored('people')).find(p => p.id === 'p2').removed_at === null,
  JSON.stringify(list.goneIds));

// 9) 탭을 나갔다 들어와도 스켈레톤으로 되돌아가지 않는다(캐시가 첫 화면이다)
const reentry = await ev(`(async () => {
  const hit = (t) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t);
  const acc = hit('가입자'); if (acc) acc.click();
  await new Promise(r => requestAnimationFrame(r));
  const ros = hit('청년 명단'); if (ros) ros.click();
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => requestAnimationFrame(r));
  return { rows: document.querySelectorAll('[data-person]').length,
           skel: document.querySelectorAll('.dc-skeleton').length };
})()`, true);
check('다시 들어오면 스켈레톤 없이 명단이 바로 선다',
  reentry.rows > 0 && reentry.skel === 0, JSON.stringify(reentry));

// ── 모바일 375px ────────────────────────────────────────────────────────────
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
await wait('Page.loadEventFired');
await sleep(1400);
check('모바일에서도 청년 명단 탭', await clickText('청년 명단'));
await sleep(900);
const mob = await ev(`(() => {
  const d = document.documentElement;
  return { over: d.scrollWidth > d.clientWidth + 1, rows: document.querySelectorAll('[data-person]').length,
           find: !!document.querySelector('input[aria-label="이름으로 찾기"]') };
})()`);
check('모바일 375px에서 가로로 넘치지 않는다', mob.over === false, JSON.stringify(mob));
check('모바일에서도 명단과 검색이 보인다', mob.rows > 0 && mob.find, JSON.stringify(mob));
check('명단 줄에도 등장 모션이 있다(.dc-row)',
  await ev(`[...document.querySelectorAll('[data-person]')].every(r => r.classList.contains('dc-row'))`));

// 좁은 화면의 줄 나눔: 첫 줄 [찾기 + 명단 추가(오른쪽 끝)] · 둘째 줄 [연도(왼쪽)].
// 고아 줄(버튼만 혼자 선 줄)이 없어야 한다.
const mobBar = await toolbar();
check('375px에서는 두 줄로 나뉜다(고아 줄 없음)', mobBar && mobBar.lines === 2, JSON.stringify(mobBar));
check("첫 줄은 찾기 + '명단 추가'이고 버튼이 오른쪽 끝",
  mobBar && Math.abs(mobBar.find.t - mobBar.add.t) <= 8 && mobBar.box.r - mobBar.add.r <= 2,
  JSON.stringify(mobBar));
check('연도는 둘째 줄 왼쪽에서 시작한다',
  mobBar && mobBar.year.t >= mobBar.add.b - 2 && Math.abs(mobBar.year.l - mobBar.box.l) <= 2,
  JSON.stringify(mobBar));

// 640px 아래에서는 **폭이 남아도** 두 줄이다(사용자 결정 — 좁은 화면의 줄을 정해서 그린다).
// 여기서는 셋이 한 줄에 다 들어가므로, 줄을 정해 두지 않으면 한 줄로 붙어 버린다.
await send('Emulation.setDeviceMetricsOverride', { width: 600, height: 812, deviceScaleFactor: 2, mobile: true });
await sleep(400);
const midBar = await toolbar();
check('600px(sm 아래)에서도 연도는 둘째 줄이다', midBar && midBar.lines === 2, JSON.stringify(midBar));
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await sleep(400);

// 칩 줄은 끝까지 밀어도 마지막 칩이 통 끝에 붙지 않는다(사용자 지적 2026-09-07).
// 스크롤 통의 padding-right는 넘쳐 흐른 내용에 안 걸린다 — ::after로 12px을 세운다.
check('모바일에서 줄을 편다', await clickText('수정하기', inRow('p1')));
await sleep(500);
const chipTail = await ev(`(() => {
  const row = ${inRow('p1')}; if (!row) return null;
  const sc = [...row.querySelectorAll('div')]
    .find(d => getComputedStyle(d).overflowX === 'auto' && d.scrollWidth > d.clientWidth + 4);
  if (!sc) return { over: false };
  sc.scrollLeft = sc.scrollWidth;
  const kids = [...sc.children];
  const last = kids[kids.length - 1];
  return { over: true, after: getComputedStyle(sc, '::after').width,
           gap: Math.round(sc.getBoundingClientRect().right - last.getBoundingClientRect().right) };
})()`);
check('칩 줄을 끝까지 밀면 오른쪽에 여백이 남는다',
  chipTail && chipTail.over === true && chipTail.gap >= 10, JSON.stringify(chipTail));
// 도구 줄 [새신자 칩 · · 저장 · 취소] — 375px에서 가장 긴 글자(켬 상태)로도 한 줄 · 겹침 없음 · 높이와 가운데가 같다
await ev(`${inRow('p1')}?.querySelector('[data-newcomer]')?.click()`);
await sleep(200);
const toolRow = await ev(`(() => {
  const row = ${inRow('p1')}; if (!row) return null;
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: b.top, h: Math.round(b.height), c: b.top + b.height / 2 }; };
  const chip = row.querySelector('[data-newcomer]');
  const btns = [...chip.parentElement.querySelectorAll('button')];
  const save = btns.find(b => b.textContent.trim() === '저장'), cancel = btns.find(b => b.textContent.trim() === '취소');
  const box = chip.closest('[data-kb-keep]');
  return { text: chip.textContent.trim(), chip: r(chip), save: r(save), cancel: r(cancel), box: r(box) };
})()`);
check('375px 도구 줄: 새신자 칩 · 저장 · 취소가 겹치지 않고 한 줄 안에 든다',
  toolRow && toolRow.text.startsWith('새신자 · ') && toolRow.chip.r + 6 <= toolRow.save.l && toolRow.save.r <= toolRow.cancel.l
    && toolRow.cancel.r <= toolRow.box.r, JSON.stringify(toolRow));
check('375px 도구 줄: 칩과 두 버튼의 높이·세로 가운데가 같다',
  toolRow && [toolRow.save, toolRow.cancel].every(b => b.h === toolRow.chip.h && Math.abs(b.c - toolRow.chip.c) <= 0.5),
  JSON.stringify(toolRow));
await send('Emulation.clearDeviceMetricsOverride');

// ── 읽기 실패 자리(D2 · 사용자 결정 2026-09-25) ────────────────────────────
// 그 해 명단을 못 받았고 캐시도 없으면 '청년 명단이 아직 비어 있어요'가 아니라 빈 문구 자리에
// 왼쪽 정렬로 토스트 첫 줄 + errorReason + '다시 시도'가 선다(목록이 왼쪽이라). 토스트는 없다.
// **되돌리기**: membersView의 `setBook({ key, data: null, error: e })`를 옛 `data: EMPTY_BOOK`으로
// 돌리면 빈 문구가 서서 첫 검사가 깨진다.
{
  const logsBefore = logs.length;
  const poll = async (expr, to = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < to) { if (await ev(expr)) return true; await sleep(120); } return false; };
  const saved = await ev(`localStorage.getItem('church_roster_v1')`);
  await ev(`localStorage.setItem('church_roster_v1', JSON.stringify({ people: 1 }))`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
  await wait('Page.loadEventFired');
  await poll(`!!${`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '청년 명단')`}`);
  await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '청년 명단').click()`);
  await poll(`!!document.querySelector('.roster-load-failed')`);
  const failed = await ev(`(() => {
    const box = document.querySelector('.roster-load-failed');
    const head = [...document.querySelectorAll('h3')].find(h => h.textContent.trim() === '청년 명단');
    const title = box?.querySelector('.load-fail-title');
    return { box: !!box, text: box?.innerText || '', align: box && getComputedStyle(box).textAlign,
      leftGap: title && head ? Math.round(title.getBoundingClientRect().left - head.getBoundingClientRect().left) : null,
      empty: document.body.innerText.includes('청년 명단이 아직 비어 있어요'),
      toast: [...document.querySelectorAll('[data-toast]')].map(t => t.innerText) };
  })()`);
  check('명단 첫 읽기가 실패하면 빈 문구 자리에 왼쪽 정렬로 실패와 다시 시도가 선다(D2)',
    failed.box && failed.text.startsWith('명단을 받지 못했어요') && failed.text.includes('다시 시도')
    && failed.align === 'left' && failed.leftGap === 0 && !failed.empty && failed.toast.length === 0,
    JSON.stringify(failed));
  await ev(saved === null ? `localStorage.removeItem('church_roster_v1')` : `localStorage.setItem('church_roster_v1', ${JSON.stringify(saved)})`);
  await ev(`document.querySelector('.roster-load-failed .load-fail-retry')?.click()`);
  await poll(`!document.querySelector('.roster-load-failed')`, 6000);
  const retried = await ev(`({ failed: !!document.querySelector('.roster-load-failed'), skel: !!document.querySelector('section.dc-screen .animate-pulse') })`);
  check('다시 시도를 누르면 그 해 명단을 다시 읽는다(D2)', !retried.failed, JSON.stringify(retried));
  const mine = logs.splice(logsBefore).filter(l => !l.includes('[roster] 명단 조회 실패'));
  logs.push(...mine);
}

// ── 수락하며 명단 잇기 (2026-09-25 · 목업 mockup-traces 7 권장안) ─────────────────────
// 수락하면 줄은 자리를 지키고 '수락됨' + 아래로 '청년 명단과 잇기' 판(미연결 N명 · 이름으로 찾기 · 이름순 ·
// 누르면 바로 연결 · 미리 골라 두지 않음). 판을 닫으면 '함께하는 사람'으로 내려가고, 이어지지 않은 사람은
// 이름 옆 '명단 미연결' 칩 — 누르면 같은 판. 게스트에서는 승인 값을 명단 저장 칸(profiles)에 적는다.
// **되돌리기**: membersView의 `if (next && withLink)` 줄을 지우면 첫 검사가, ProfileLinkPanel의
// `!p.profile_id && !p.removed_at`를 지우면 후보 검사가 깨진다.
{
  const poll2 = async (expr, to = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < to) { if (await ev(expr)) return true; await sleep(100); } return false; };
  await ev(`localStorage.setItem('church_roster_v1', ${JSON.stringify(JSON.stringify(seed))})`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
  await wait('Page.loadEventFired');
  await poll2(`[...document.querySelectorAll('h3')].some(h => h.textContent.includes('승인을 기다리는 사람'))`);
  await sleep(400);
  const secRows = (title) => `[...([...document.querySelectorAll('section')].find(s => (s.querySelector('h3')?.textContent || '').includes('${title}'))?.querySelectorAll('.dc-row') || [])]`;
  const rowOf = (title, name) => `${secRows(title)}.find(r => r.querySelector('.truncate')?.textContent.trim() === '${name}')`;
  // 처음부터 이어지지 않은 가입자(조해리)에게는 칩이 있다
  const chip0 = await ev(`(() => ({ hari: !!(${rowOf('함께하는 사람', '조해리')})?.querySelector('[data-unlinked]'),
    yun: !!(${rowOf('함께하는 사람', '김윤주')})?.querySelector('[data-unlinked]') }))()`);
  check("명단에 이어지지 않은 가입자 이름 옆에만 '명단 미연결' 칩", chip0.hari === true && chip0.yun === false, JSON.stringify(chip0));

  await ev(`[...((${rowOf('승인을 기다리는 사람', '대기중')})?.querySelectorAll('button') || [])].find(b => b.textContent.trim() === '수락')?.click()`);
  await poll2(`!!document.querySelector('[data-link-panel="u6"]')`);
  const acc = await ev(`(() => {
    const row = ${rowOf('승인을 기다리는 사람', '대기중')};
    const pan = document.querySelector('[data-link-panel="u6"]');
    return { stays: !!row, badge: row?.querySelector('.members-accepted')?.textContent.trim() || '',
      inRow: !!row?.contains(pan), head: pan?.querySelector('p')?.innerText.replace(/\\s+/g, ' ') || '',
      ph: pan?.querySelector('input')?.getAttribute('placeholder') || '',
      cands: [...(pan?.querySelectorAll('[data-link-person]') || [])].map(b => b.innerText.split('\\n')[0]),
      stored: (JSON.parse(localStorage.getItem('church_roster_v1')).profiles.find(p => p.id === 'u6') || {}).approved };
  })()`);
  check("수락하면 줄은 자리를 지키고 '수락됨' + 줄 아래 '청년 명단과 잇기' 판",
    acc.stays && acc.badge === '수락됨' && acc.inRow && acc.head === '청년 명단과 잇기 미연결 3명' && acc.stored === true, JSON.stringify(acc));
  check("검색칸 자리표 '이름으로 찾기' · 후보는 미연결(환송 제외) 이름순 · 미리 고른 것 없음",
    acc.ph === '이름으로 찾기' && JSON.stringify(acc.cands) === JSON.stringify(['강예은', '박 시현', '천진영']), JSON.stringify(acc.cands));
  // 이름으로 찾기
  await ev(`(() => { const i = document.querySelector('[data-link-panel="u6"] input'); if (!i) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '천');
    i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
  const found = await ev(`[...document.querySelectorAll('[data-link-panel="u6"] [data-link-person]')].map(b => b.innerText.split('\\n')[0])`);
  check('이름으로 찾으면 후보가 준다', JSON.stringify(found) === '["천진영"]', JSON.stringify(found));
  // 찾기 칸은 명단 탭과 같은 한 벌(roster.jsx NameSearch · 19차 묶음 J) — 이 판에서도 지우기(✕)가 서고 누르면 비운다.
  // 되돌리기 검사: NameSearch의 지우기 버튼이 onChange('')를 부르지 않게 하면 이 단정이 깨진다.
  await ev(`document.querySelector('[data-link-panel="u6"] button[aria-label="검색어 지우기"]')?.click()`);
  await sleep(150);
  const cleared = await ev(`(() => { const pan = document.querySelector('[data-link-panel="u6"]');
    return { q: pan?.querySelector('input')?.value ?? null, x: !!pan?.querySelector('button[aria-label="검색어 지우기"]'),
      n: pan?.querySelectorAll('[data-link-person]').length || 0 }; })()`);
  check('잇기 판의 지우기(✕)가 찾기 칸을 비우고 후보를 되돌린다(명단 탭과 같은 찾기 칸)',
    cleared.q === '' && !cleared.x && cleared.n === 3, JSON.stringify(cleared));
  // 누르면 바로 연결 → 판이 닫히고 줄이 '함께하는 사람'으로 내려간다
  await ev(`document.querySelector('[data-link-panel="u6"] [data-link-person="p2"]')?.click()`);
  await poll2(`!document.querySelector('[data-link-panel="u6"]')`);
  await sleep(300);
  const linked = await ev(`(() => ({
    stored: (JSON.parse(localStorage.getItem('church_roster_v1')).people.find(p => p.id === 'p2') || {}).profile_id,
    waiting: !!(${rowOf('승인을 기다리는 사람', '대기중')}), down: !!(${rowOf('함께하는 사람', '대기중')}),
    chip: !!(${rowOf('함께하는 사람', '대기중')})?.querySelector('[data-unlinked]'),
  }))()`);
  check("누르면 바로 연결되고 판이 닫히며 '함께하는 사람'으로 내려간다(칩 없음)",
    linked.stored === 'u6' && !linked.waiting && linked.down && !linked.chip, JSON.stringify(linked));
  // 칩을 누르면 같은 판 — 닫기로 미루면 칩은 남는다
  await ev(`(${rowOf('함께하는 사람', '조해리')})?.querySelector('[data-unlinked]')?.click()`);
  await poll2(`!!document.querySelector('[data-link-panel="u4"]')`);
  const chipPanel = await ev(`(() => { const pan = document.querySelector('[data-link-panel="u4"]');
    return { open: !!pan, inRow: !!(${rowOf('함께하는 사람', '조해리')})?.contains(pan),
      cands: [...(pan?.querySelectorAll('[data-link-person]') || [])].map(b => b.innerText.split('\\n')[0]) }; })()`);
  check("'명단 미연결' 칩을 누르면 그 줄 아래 같은 판(이어진 사람은 후보에서 빠진다)",
    chipPanel.open && chipPanel.inRow && JSON.stringify(chipPanel.cands) === JSON.stringify(['강예은', '박 시현']), JSON.stringify(chipPanel));
  await ev(`[...document.querySelectorAll('[data-link-panel="u4"] button')].find(b => b.textContent.trim() === '닫기')?.click()`);
  await sleep(250);
  check("'닫기'로 미루면 칩이 남는다", (await ev(`!document.querySelector('[data-link-panel]') && !!(${rowOf('함께하는 사람', '조해리')})?.querySelector('[data-unlinked]')`)) === true);
}

// ── 폰(640 미만) 가입자 줄의 '⋯' 메뉴 (시안 Members.dc · 사용자 승인 2026-10-14 · PITFALLS 52-a) ─────────────
// 344px에서 '계정 합치기'·'환송해주기' 글자 버튼 둘이 줄 절반을 먹어 '다녀감'이 잘렸다 → '⋯' 하나 → 메뉴. 사용자가 짚은 두 가지:
// 아이콘(계정 합치기 = SquaresUnite) · 메뉴 인터랙션(다른 메뉴와 같은 등장 모션 · 바깥 누름/Esc로 닫힘 · 화면 끝에서 안 잘림 · 초점).
// 되돌리기: MemberMenu의 '열리면 첫 줄로 초점' effect를 지우면 초점 검사가, onKey의 Escape 갈래(back)를 지우면 'Esc 뒤 ⋯로' 검사가,
// membersView의 `members-actions hidden sm:flex`를 `flex`로 되돌리면 첫 검사가 깨진다.
{
  const poll3 = async (expr, to = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < to) { if (await ev(expr)) return true; await sleep(80); } return false; };
  await ev(`localStorage.setItem('church_roster_v1', ${JSON.stringify(JSON.stringify(seed))})`);
  await send('Emulation.setDeviceMetricsOverride', { width: 344, height: 760, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
  await wait('Page.loadEventFired');
  await poll3(`!!document.querySelector('.members-more')`, 6000);
  await sleep(500);
  const SEC = `[...document.querySelectorAll('section')].find(s => (s.querySelector('h3')?.textContent || '').includes('함께하는 사람'))`;
  const rowsOf = `[...(${SEC})?.querySelectorAll('.dc-row') || []]`;
  const row0 = await ev(`(() => { const rows = ${rowsOf}; return rows.map(r => { const m = r.querySelector('.members-more'); const a = r.querySelector('.members-actions');
    const b = m?.getBoundingClientRect(); return { more: !!m && getComputedStyle(m).display !== 'none' && b.width >= 36 && b.height >= 36,
      label: m?.getAttribute('aria-label') || '', pop: m?.getAttribute('aria-haspopup') || '', actions: a ? getComputedStyle(a).display : 'none',
      name: r.querySelector('.truncate')?.textContent.trim() || '' }; }); })()`);
  check("폰 344 — 함께하는 사람 줄마다 '⋯' 하나(36px 이상 · aria-label '<이름> 더 보기' · 메뉴를 연다), 글자 버튼 둘은 숨는다",
    row0.length >= 4 && row0.every(r => r.more && r.label === `${r.name} 더 보기` && r.pop === 'menu' && r.actions === 'none'), JSON.stringify(row0));
  // 셋째 줄의 ⋯ — 진짜 누름(CDP 마우스)으로 연다
  const at = await ev(`(() => { const m = (${rowsOf})[2]?.querySelector('.members-more'); const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, name: (${rowsOf})[2].querySelector('.truncate').textContent.trim() }; })()`);
  const tapAt = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
  await tapAt(at.x, at.y);
  await poll3(`!!document.querySelector('.members-menu')`);
  await sleep(250);
  const menu = await ev(`(() => { const p = document.querySelector('.members-menu'); const r = p.getBoundingClientRect();
    const m = (${rowsOf})[2].querySelector('.members-more').getBoundingClientRect();
    const red = document.createElement('span'); red.style.color = 'var(--app-tag-red-fg)'; document.body.appendChild(red); const redC = getComputedStyle(red).color; red.remove();
    return { portal: p.parentElement === document.body, cls: p.className, l: r.left, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight, below: r.top >= m.bottom - 1,
      items: [...p.querySelectorAll('[role=menuitem]')].map(b => b.textContent.trim()), role: p.querySelector('[role=menu]') ? 'menu' : '',
      focus: document.activeElement?.textContent.trim() || '', expanded: (${rowsOf})[2].querySelector('.members-more').getAttribute('aria-expanded'),
      red: getComputedStyle(p.querySelector('.members-menu-farewell')).color === redC,
      icon: !!p.querySelector('.members-menu-merge svg.lucide-squares-unite') }; })()`);
  check('⋯를 누르면 메뉴 — 계정 합치기 · 환송해주기(빨간 글씨) · 계정 합치기 아이콘은 SquaresUnite',
    JSON.stringify(menu.items) === JSON.stringify(['계정 합치기', '환송해주기']) && menu.role === 'menu' && menu.red && menu.icon && menu.expanded === 'true', JSON.stringify(menu));
  check('메뉴는 앱의 다른 메뉴와 같은 껍데기 — body 포털 · 등장 모션(.dc-pop · transition-none) · 344에서 화면 안',
    menu.portal && /\bdc-pop\b/.test(menu.cls) && /transition-none/.test(menu.cls)
    && menu.l >= 8 && menu.r <= menu.vw - 8 && menu.b <= menu.vh && menu.below, JSON.stringify(menu));
  check('메뉴가 열리면 첫 줄(계정 합치기)로 초점이 간다', menu.focus === '계정 합치기', menu.focus);
  const keyOn = (k) => ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }))`);
  await keyOn('ArrowDown'); await sleep(60);
  const down = await ev(`document.activeElement?.textContent.trim() || ''`);
  await keyOn('ArrowDown'); await sleep(60);
  const wrap = await ev(`document.activeElement?.textContent.trim() || ''`);
  check('↓로 다음 줄 · 끝에서 처음으로 돈다', down === '환송해주기' && wrap === '계정 합치기', JSON.stringify({ down, wrap }));
  await keyOn('Escape'); await sleep(200);
  const esc = await ev(`({ open: !!document.querySelector('.members-menu'), focus: document.activeElement?.getAttribute('aria-label') || '' })`);
  check("Esc로 닫히고 초점은 그 줄의 '⋯'로 돌아온다", !esc.open && esc.focus === `${at.name} 더 보기`, JSON.stringify(esc));
  // 바깥을 누르면 닫힌다
  await tapAt(at.x, at.y); await poll3(`!!document.querySelector('.members-menu')`);
  await tapAt(20, 120); await sleep(250);
  check('바깥을 누르면 메뉴가 닫힌다', (await ev(`!document.querySelector('.members-menu')`)) === true);
  // 계정 합치기 → 그 줄 아래 고르는 판
  await tapAt(at.x, at.y); await poll3(`!!document.querySelector('.members-menu')`);
  await ev(`document.querySelector('.members-menu-merge').click()`); await sleep(250);
  const merge = await ev(`({ open: !!document.querySelector('.members-menu'), pick: !!(${rowsOf})[2].querySelector('.members-merge-pick') })`);
  check("'계정 합치기'를 고르면 메뉴가 닫히고 그 줄 아래 합칠 계정 고르는 판이 펴진다", !merge.open && merge.pick, JSON.stringify(merge));
  await ev(`[...(${rowsOf})[2].querySelectorAll('.members-merge-pick button')].find(b => b.textContent.trim() === '닫기')?.click()`); await sleep(200);
  // 환송해주기 → 같은 ⋯ 자리에서 확인 판(취소로 초점) → 확정하면 환송
  await tapAt(at.x, at.y); await poll3(`!!document.querySelector('.members-menu')`);
  await ev(`document.querySelector('.members-menu-farewell').click()`);
  await poll3(`[...document.body.children].some(d => (d.innerText || '').includes('환송할까요?'))`);
  await sleep(150);
  const conf = await ev(`(() => { const box = [...document.body.children].find(d => (d.innerText || '').includes('환송할까요?')); const r = box.getBoundingClientRect();
    const m = (${rowsOf})[2].querySelector('.members-more').getBoundingClientRect();
    return { menu: !!document.querySelector('.members-menu:not([aria-hidden="true"])'), text: box.innerText.split('\\n')[0], focus: document.activeElement?.textContent.trim() || '',
      inside: r.left >= 8 && r.right <= innerWidth - 8, anchored: Math.abs(r.right - m.right) <= 1 }; })()`);
  check("'환송해주기'를 고르면 메뉴가 닫히고 같은 '⋯' 자리에서 확인 판이 뜬다(초점은 취소)",
    !conf.menu && conf.text.startsWith(`${at.name}을 환송할까요?`) && conf.focus === '취소' && conf.inside && conf.anchored, JSON.stringify(conf));
  await ev(`[...document.body.children].find(d => (d.innerText || '').includes('환송할까요?'))?.querySelectorAll('button')[1]?.click()`);
  await sleep(500);
  const gone = await ev(`(() => { const names = (${rowsOf}).map(r => r.querySelector('.truncate')?.textContent.trim());
    const rem = [...document.querySelectorAll('section')].find(s => (s.querySelector('h3')?.textContent || '').includes('환송한 사람'));
    return { left: !names.includes(${JSON.stringify(at.name)}), moved: !!rem && rem.innerText.includes(${JSON.stringify(at.name)}) }; })()`);
  check('확정하면 그 사람이 환송한 사람으로 옮겨 간다', gone.left && gone.moved, JSON.stringify(gone));
  // 640부터는 글자 버튼 둘 그대로 · ⋯ 없음
  await send('Emulation.setDeviceMetricsOverride', { width: 690, height: 900, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  const wide = await ev(`(${rowsOf}).map(r => ({ more: getComputedStyle(r.querySelector('.members-more-wrap')).display, act: getComputedStyle(r.querySelector('.members-actions')).display,
    btns: [...r.querySelectorAll('.members-actions button')].map(b => b.textContent.trim()) }))`);
  check("640부터는 지금처럼 '계정 합치기'·'환송해주기' 글자 버튼이 서고 '⋯'는 없다",
    wide.length >= 3 && wide.every(w => w.more === 'none' && w.act === 'flex' && w.btns.join() === '계정 합치기,환송해주기'), JSON.stringify(wide));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
}

// ── 긴 명단은 보일 때 들어온다(UI 다듬기 2차 M16 · 시안 값 · PITFALLS 75-e) ──────────────────────────────
// 첫 화면 안의 줄은 손대지 않고(숨김·움직임 없음) · 화면 밖 줄만 숨겨 두었다가 굴려서 15% 넘게 보이면 10px 아래에서 떠오른다(.4s · .55s quint) ·
// 다 들어온 뒤에는 인라인 흔적이 없다.
// **되돌리기**: hooks/useRevealRows.js의 hide 몸통을 비우면 '화면 밖 줄은 숨어 있다'가 깨진다.
{
  const many = { ...seed, people: Array.from({ length: 30 }, (_, i) => person(`m${i}`, `청년${String(i + 1).padStart(2, '0')}`)) };
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await ev(`localStorage.setItem('church_roster_v1', ${JSON.stringify(JSON.stringify(many))})`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=members` });
  await wait('Page.loadEventFired');
  await sleep(1400);
  await clickText('청년 명단');
  await sleep(1200);
  const look = () => ev(`(() => { const vh = innerHeight; return [...document.querySelectorAll('[data-person]')].map(r => { const b = r.getBoundingClientRect();
    return { top: Math.round(b.top), out: b.top >= vh, vis: b.top >= 0 && b.bottom < vh - 100, wait: r.dataset.reveal === 'wait', op: r.style.opacity, tf: r.style.transform }; }); })()`);
  const r0 = await look();
  const inView = r0.filter(r => !r.out), below = r0.filter(r => r.out);
  check('M16 첫 화면 안의 줄은 그대로(숨김·움직임 없음)', inView.length > 3 && inView.every(r => !r.wait && r.op === '' && r.tf === ''), JSON.stringify(inView.slice(0, 3)));
  check('M16 화면 밖 줄은 숨어서 기다린다(투명 · 10px 아래)', below.length > 5 && below.every(r => r.wait && r.op === '0' && r.tf === 'translate3d(0px, 10px, 0px)'), JSON.stringify(below.slice(0, 2)));
  await ev(`document.querySelector('main').scrollTop = 99999`);
  await sleep(120);
  const mid = await ev(`(() => { const r = [...document.querySelectorAll('[data-person]')].at(-1); return { reveal: r.dataset.reveal, tr: r.style.transition }; })()`);
  await sleep(800);
  const r1 = await look();
  check('M16 굴려서 보이면 떠오른다(opacity .4s ease-out · transform .55s quint)', mid.reveal === 'in' && /opacity 400ms ease-out/.test(mid.tr) && /transform 550ms/.test(mid.tr), JSON.stringify(mid));
  const seen1 = r1.filter(r => r.vis);
  check('M16 들어온 줄에는 흔적이 남지 않는다', seen1.length > 3 && seen1.every(r => !r.wait && r.op === '' && r.tf === ''), JSON.stringify(seen1.filter(r => r.wait || r.op).slice(0, 2)));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
}

// 확인 전(0128 · 스티커·QR 출석으로 스스로 등록) — '확인 전' 칩 · 들어온 길 줄 · 마스터의 [기존 사람과 합치기] [새가족으로 확인].
// 게스트는 마스터 자리다. 되돌리기: badgesOf의 PENDING_LABEL을 빼면 첫 검사가, on.confirm이 pending_via를 안 걷으면 '확인'이,
// MergePicker가 onPick을 안 부르면 '합치기'가 깨진다.
{
  const pseed = { ...seed, people: [...seed.people,
    person('p8', '홍길동', { newcomer_at: '2026-11-29', pending_via: 'tag' }),
    person('p9', '천진연', { newcomer_at: '2026-11-29', pending_via: 'qr' })] };
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
  await ev(`localStorage.setItem('church_roster_v1', ${JSON.stringify(JSON.stringify(pseed))})`);
  await send('Page.navigate', { url: `${URL_BASE}/?p=members` }); await wait('Page.loadEventFired'); await sleep(1400);
  await clickText('청년 명단'); await sleep(900);
  const row = await ev(`(() => { const r = ${inRow('p8')}; if (!r) return null;
    return { chip: !!r.querySelector('[data-badge="확인 전"]'), text: r.innerText, acts: [...r.querySelectorAll('[data-pending-actions] button')].map(b => b.textContent.trim()) }; })()`);
  check("확인 전 줄: 칩 · '11월 29일 NFC 스티커로 출석 · 나무 미정' · 버튼 둘", !!row && row.chip && row.text.includes('11월 29일 NFC 스티커로 출석 · 나무 미정')
    && row.acts.join() === '기존 사람과 합치기,새가족으로 확인', JSON.stringify(row));
  check('QR로 들어온 사람은 QR로 출석', (await ev(`${inRow('p9')}?.innerText || ''`)).includes('11월 29일 QR로 출석 · 나무 미정'));
  check('새가족으로 확인', await clickText('새가족으로 확인', inRow('p8')));
  await sleep(700);
  const p8 = (await stored('people')).find(p => p.id === 'p8');
  check('확인하면 pending_via가 걷히고 칩이 사라진다', p8 && p8.pending_via === null && !(await ev(`!!${inRow('p8')}?.querySelector('[data-badge="확인 전"]')`)), JSON.stringify(p8));
  // 천진연(오타) → 천진영에게 합치기
  check('기존 사람과 합치기 열기', await clickText('기존 사람과 합치기', inRow('p9')));
  await sleep(300);
  check('합칠 사람 고르기(천진영)', await ev(`(() => { const b = [...document.querySelectorAll('[data-merge-picker] button')].find(x => x.textContent.trim() === '천진영'); if (!b) return false; b.click(); return true; })()`));
  await sleep(150);
  check('합치기 누름', await clickText('합치기', `document.querySelector('[data-merge-picker]')`));
  await sleep(300);
  check('확인 팝오버의 합치기', await ev(`(() => { const b = [...document.querySelectorAll('.dc-pop button')].find(x => x.textContent.trim() === '합치기'); if (!b) return false; b.click(); return true; })()`));
  await sleep(800);
  check('합치면 확인 전 사람이 명단에서 빠진다', !(await stored('people')).some(p => p.id === 'p9') && !(await ev(`!!${inRow('p9')}`)));
}

check('콘솔 오류 0', logs.length === 0, logs.slice(0, 2).join(' | '));
console.log(results.join('\n'));
console.log(logs.length ? '\n콘솔 오류:\n' + logs.slice(0, 6).join('\n') : '\n콘솔 오류 없음');
ws.close(); chrome.kill();
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
