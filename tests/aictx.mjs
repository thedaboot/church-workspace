// AI 프롬프트에 주변 상황이 실제로 실리는지 (네트워크 없이 buildTaskContext만 검사)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
// 이 파일이 있는 레포를 본다 — 절대 경로로 박아 두면 worktree에서 돌려도 본 레포의 ai.js를 읽었다(2026-09-24)
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '');
const SRC = `${ROOT}/src/services/ai.js`;
const src = readFileSync(SRC, 'utf8');
// store import만 우리 가짜로 바꿔치기 (supabaseClient도 안 타게)
// utils.js는 순수 모듈이라 그대로 쓴다 — 다만 임시 폴더에서 도니 절대 경로로 바꾼다
const patched = src
  .replace(/import \{ supabase \} from '\.\/supabaseClient\.js';/, 'export const supabase = null;')
  .replace(/from '\.\.\/utils\.js';/, `from '${pathToFileURL(`${ROOT}/src/utils.js`).href}';`)
  // aiPeople.js는 순수 모듈이라 그대로 쓴다(2026-09-25) — 임시 폴더에서 도니 절대 경로로
  .replace(/from '\.\/aiPeople\.js';/, `from '${pathToFileURL(`${ROOT}/src/services/aiPeople.js`).href}';`)
  // aiText.js도 순수 모듈이다(날짜 주석 · 댓글 · 대시 · 요약 모양)
  .replace(/from '\.\/aiText\.js';/, `from '${pathToFileURL(`${ROOT}/src/services/aiText.js`).href}';`)
  // 명단 한 벌은 supabase 쪽이라 가짜로 — 검사는 setAiRoster로 직접 쥐여 준다(supabase가 null이면 부르지도 않는다)
  .replace(/import \{ fetchRoster \} from '\.\/worship\.js';/, 'const fetchRoster = async () => null;')
  // 위키 맥락(17차) — wikiContext.js는 wiki.js(supabase)를 부르므로 그 한 줄만 가짜로 바꾼 사본을 쓴다.
  // 가짜 loadWiki는 globalThis.__WIKI(함수면 불러서 · 던지면 실패)를 돌려준다.
  .replace(/from '\.\/wikiContext\.js';/, "from './wikiContext.mjs';")
  .replace(/import \{ store \} from '\.\.\/store\/workspaceStore\.js';/, `
const STATE = globalThis.__STATE;
export const store = { getState: () => STATE };`);
const dir = mkdtempSync(join(tmpdir(), 'aictx-'));
const file = join(dir, 'ai.mjs');
writeFileSync(file, patched);
const wsrc = readFileSync(`${ROOT}/src/services/wikiContext.js`, 'utf8');
const wpatched = wsrc
  .replace(/import \{ loadWiki \} from '\.\/wiki\.js';/, "const loadWiki = async () => (typeof globalThis.__WIKI === 'function' ? globalThis.__WIKI() : globalThis.__WIKI);")
  .replace(/from '\.\/wikiCore\.js';/, `from '${pathToFileURL(`${ROOT}/src/services/wikiCore.js`).href}';`)
  // 보이는 업무는 스토어에서(20차 ⑦) — ai.js와 같은 가짜 스토어(__STATE)
  .replace(/import \{ store \} from '\.\.\/store\/workspaceStore\.js';/, 'const store = { getState: () => globalThis.__STATE };');
if (wpatched.includes("'./wiki.js'") || wpatched.includes("'./wikiCore.js'") || wpatched.includes('workspaceStore') || !patched.includes("'./wikiContext.mjs'")) { console.log('FAIL  wikiContext import 줄을 못 바꿨어요'); process.exit(1); }
writeFileSync(join(dir, 'wikiContext.mjs'), wpatched);

const mk = (id, title, teams, status, sd, dd, assignees, projectId = 'p1') => ({ id, projectId, title, teams, status,
  startDate:sd, dueDate:dd, assignees, content:'', comments:[], activityLog:[], attachments:[] });
globalThis.__STATE = {
  projects:{ byId:{
    p1:{ id:'p1', title:'2026 하계 수련회' },
    p2:{ id:'p2', title:'2026 가을 체육대회' },
    p3:{ id:'p3', title:'2025 하계 수련회' },
  }, allIds:['p1','p2','p3'] },
  // 사람의 팀·역할은 DB에서 온다(profiles.team_id · role_note, 0030)
  members:[
    { id:'u1', name:'노준석', team:'찬양팀', teams:['찬양팀'], role:'순장 · 찬양팀장' },
    { id:'u2', name:'조준환', team:'임원진', teams:['임원진','찬양팀'], role:'예배팀장 · 찬양팀 남자 싱어' },
    { id:'u3', name:'문진혁', team:'엔지니어팀', teams:['엔지니어팀'], role:'엔지니어팀장' },
    { id:'u4', name:'시온', team:'미디어팀', teams:['미디어팀'], role:'미디어팀장 · 찬양팀 베이스' },
    { id:'u5', name:'박지호', team:'임원진', teams:['임원진'], role:'리더팀장 · 웰컴팀장' },
  ],
  tasks:{ byId:{
    t0: mk('t0','찬양 콘티 결정',['워십팀','찬양팀'],'완료','2026-07-12','2026-07-26',['노준석','조준환']),
    t1: mk('t1','악보·송폼 제작',['찬양팀'],'시작 전','2026-07-27','2026-08-02',['노준석']),
    t2: mk('t2','사운드 체크·리허설',['엔지니어팀','찬양팀'],'시작 전','2026-08-03','2026-08-08',['문진혁']),
    t3: mk('t3','간식·음료 구매',['웰컴팀'],'시작 전','','2026-07-30',['박지호']),
    // 다른 프로젝트 — 지금 돌아가는 것 하나, 예전에 끝난 것 하나
    t4: mk('t4','체육대회 물품 준비',['웰컴팀'],'진행 중','2026-09-01','2026-09-20',['박지호'],'p2'),
    t5: mk('t5','작년 콘티 확정',['찬양팀'],'완료','2025-07-10','2025-07-24',['노준석'],'p3'),
    t6: mk('t6','작년 포스터 제작',['미디어팀'],'완료','2025-06-01','2025-06-20',['시온'],'p3'),
    // 다른 프로젝트에서 지금 돌아가는 일 중 찬양팀 것 — t4(웰컴팀)는 콘티 업무와 팀이 안 겹친다
    t7: mk('t7','체육대회 응원가 연습',['찬양팀'],'진행 중','2026-09-01','2026-09-19',['노준석'],'p2'),
  }, allIds:['t0','t1','t2','t3','t4','t5','t6','t7'] },
};
if (!patched.includes('/src/services/aiPeople.js') || !patched.includes('/src/services/aiText.js') || /from '\.\/worship\.js'/.test(patched)) { console.log('FAIL  aiPeople import 줄을 못 바꿨어요 (ai.js의 import가 바뀌었나요)'); process.exit(1); }
const { buildTaskContext, peopleContext, sanitizeMentions, resolveTaskLinks, AiService, setAiRoster } = await import(pathToFileURL(file).href);
const results=[]; const check=(n,p,d='')=>results.push(`${p?'PASS':'FAIL'}  ${n}${d?' — '+d:''}`);

const NOW = new Date('2026-07-24T10:00:00');   // 콘티 마감(7/26) 이틀 전
const ctx = buildTaskContext(globalThis.__STATE.tasks.byId.t0, NOW);
check('프로젝트 이름이 실린다', ctx.includes('2026 하계 수련회'), '');
check('이 업무의 팀·담당자·일정이 실린다',
  ctx.includes('워십팀·찬양팀') && ctx.includes('노준석, 조준환')
  && /2026-07-12\([일월화수목금토][^~]*\)~2026-07-26\([일월화수목금토]/.test(ctx));
// 요일이 없으면 AI가 ISO 문자열만 보고 주일·수요 예배를 알아낼 수 없다
check('날짜에 요일이 붙는다', /2026-08-02\(일[ )]/.test(ctx), (ctx.split('\n').find(l=>l.includes('2026-08-02')) || '(없음)'));
check('같은 팀을 공유하는 업무가 먼저 온다',
  ctx.indexOf('악보·송폼 제작') < ctx.indexOf('간식·음료 구매'),
  `악보 ${ctx.indexOf('악보·송폼 제작')} / 간식 ${ctx.indexOf('간식·음료 구매')}`);
check('마감 이후에 놓인 업무를 따로 뽑아준다',
  /이 업무 마감 이후에 놓인 업무: .*악보·송폼 제작/.test(ctx),
  (ctx.split('\n').find(l=>l.includes('마감 이후')) || '(없음)'));

// ── 오늘 (2026-08-28에 넣었다) ──────────────────────────────────────────────
// 오늘이 없으면 AI는 마감이 지났는지 코앞인지를 모른다 — 요일까지 붙여 주면서
// 정작 기준점을 안 줬다.
check('오늘 날짜가 실린다', ctx.includes('[오늘] 2026-07-24(금)'),
  (ctx.split('\n')[0] || '(없음)'));
check('마감까지 남은 날을 알려준다', ctx.includes('마감까지 2일 남음'),
  (ctx.split('\n').find(l=>l.startsWith('- 이 업무:')) || '(없음)'));
{
  const late = buildTaskContext({ ...globalThis.__STATE.tasks.byId.t0, dueDate:'2026-07-20' }, NOW);
  check('마감이 지났으면 지났다고 말한다', late.includes('마감이 4일 지남'),
    (late.split('\n').find(l=>l.startsWith('- 이 업무:')) || '(없음)'));
  const none = buildTaskContext({ ...globalThis.__STATE.tasks.byId.t0, dueDate:'' }, NOW);
  check('마감이 없으면 "마감 미정"이다(§8 — "없어요"로 끝내지 않는다)', none.includes('마감 미정'));
}

// ── 다른 프로젝트 (2026-08-28) ─────────────────────────────────────────────
// 재료는 listAllCards가 이미 스토어에 다 올려 두었다. 프로젝트 경계만 풀면 된다.
check('다른 프로젝트에서 지금 돌아가는 일이 실린다',
  ctx.includes('[다른 프로젝트에서 지금 돌아가는 일]') && ctx.includes('2026 가을 체육대회 / 체육대회 응원가 연습'));
// 팀이 겹치는 것만 싣는다(2026-09-30) — 예전에는 겹치는 것이 모자라면 남의 팀 일로 여덟 칸을 채웠다.
// 되돌리기: otherActive에 !sharesTeam 갈래를 되살리면 깨진다.
check('팀이 안 겹치는 다른 프로젝트 일은 안 실린다', !ctx.includes('체육대회 물품 준비'));
// 좁힌 프로젝트(리더만 · 고른 사람만)의 업무는 다른 프로젝트 재료에 안 실린다(감사 2026-10-23 — 고정 요약이 모두에게 보인다)
// 되돌리기: ai.js others의 visibility 거르기를 빼면 깨진다.
for (const vis of ['leaders', 'custom']) {
  const p2 = globalThis.__STATE.projects.byId.p2;
  p2.visibility = vis;
  const hid = buildTaskContext(globalThis.__STATE.tasks.byId.t0, NOW);
  delete p2.visibility;
  check(`보는 사람이 좁혀진(${vis}) 다른 프로젝트 업무는 안 실린다`, !hid.includes('체육대회 응원가 연습') && ctx.includes('체육대회 응원가 연습'));
}
{
  const lone = buildTaskContext({ ...globalThis.__STATE.tasks.byId.t0, id:'lone', teams:['엔지니어팀'] }, NOW);
  check('팀이 겹치는 다른 프로젝트 일이 없으면 그 도막이 없다', !lone.includes('[다른 프로젝트에서 지금 돌아가는 일]'));
}
// 날짜 주석(2026-09-30 · aiText.dateLabel) — 2026-07-26은 7월 마지막 주일, 8월 2일은 첫 주일이자 악보 업무의 마감
check('마지막 주일에 Q예배가, 주일 마감에 전날 준비가 붙는다',
  ctx.includes('2026-07-26(일 · 마지막 주 Q예배 · 준비는 25일(토)까지)') && ctx.includes('2026-08-02(일 · 준비는 1일(토)까지)'),
  (ctx.split('\n').find(l => l.startsWith('- 이 업무:')) || '(없음)'));
check('시작일에는 준비 줄이 안 붙는다', !/2026-07-12\([^)]*준비/.test(ctx));
check('같은 팀이 예전에 끝낸 업무가 아카이브로 실린다',
  ctx.includes('[같은 팀이 예전에 끝낸 업무') && ctx.includes('2025 하계 수련회 / 작년 콘티 확정'));
// 팀이 안 겹치는 예전 업무까지 부르면 프롬프트가 남의 일로 채워진다
check('팀이 안 겹치는 예전 업무는 아카이브에 안 들어간다', !ctx.includes('작년 포스터 제작'));
check('완료된 업무는 "지금 돌아가는 일"에 안 들어간다',
  !ctx.split('[같은 팀이 예전에')[0].includes('작년 콘티 확정'));

// ── 등장 인물만 (2026-08-28) ───────────────────────────────────────────────
// 조직표를 통째로 싣지 않는다 — 가입자가 늘어도 프롬프트가 커지면 안 된다(사용자 결정).
{
  const t0 = globalThis.__STATE.tasks.byId.t0;
  const people = peopleContext(t0, []);
  check('담당자의 팀과 부를 말이 실린다',
    people.includes('노준석 | 팀: 찬양팀 | 부를 때: 노준석 찬양팀장님')
    && people.includes('조준환 | 팀: 임원진·찬양팀 | 부를 때: 조준환 예배팀장님 | 맡은 일: 찬양팀 남자 싱어'),
    people.replace(/\n/g, ' / '));
  check('이 업무에 없는 사람은 안 실린다', !people.includes('문진혁') && !people.includes('박지호'), people.replace(/\n/g,' / '));
  const withMention = peopleContext({ ...t0, assignees:['시온'] }, [], { withMention: true });
  check('다듬기용으로 부르면 멘션 표기가 붙는다', withMention.includes('멘션은 @시온'));
  check('요약용으로 부르면 멘션 표기가 없다', !people.includes('멘션은 @'));
  const mentioned = peopleContext({ ...t0, assignees:[], content:'이건 @문진혁 님이 봐주세요' }, []);
  check('본문에서 @로 불린 사람도 실린다', mentioned.includes('문진혁'));
  const fromComment = peopleContext({ ...t0, assignees:[], comments:[{ author:'x', text:'@박지호 확인 부탁' }] }, []);
  check('댓글에서 @로 불린 사람도 실린다', fromComment.includes('박지호'));
}

// ── 직함 고르기 · 순 자리 · 글에 나온 사람 (2026-09-25 · AI 감사 결정 1·3·6·7·9·13) ──────────
// 명단 한 벌(worship.fetchRoster 모양)은 setAiRoster로 쥐여 준다 — 실제 앱은 처음 AI를 부를 때
// 한 번 읽는다(ai.js loadAiRoster). 명단 쪽 이름 '강꽃님'·'배현민'은 표시명과 다른 짝이다.
{
  const st = globalThis.__STATE;
  const extra = [
    { id:'u6', name:'임성빈', team:'교역자', teams:['교역자'], role:'전도사 · 담당 교역자' },
    { id:'u7', name:'신효진', team:'임원진', teams:['임원진'], role:'부장' },
    { id:'u8', name:'김윤주', team:'엔지니어팀', teams:['엔지니어팀','순장'], role:'순장' },
    { id:'u9', name:'꽃님', team:'웰컴팀', teams:['웰컴팀','순원'], role:'' },
    { id:'u10', name:'현민스', team:'순장', teams:['순장'], role:'순장' },
    { id:'u11', name:'김승찬', team:'찬양팀', teams:['찬양팀','순장'], role:'순장 · 찬양팀 일렉(팀에서 유일)' },
    // 지은 이름 — role_note에 직함이 없고 연도 직분만 있는 사람(결정 1의 채우는 쪽)
    { id:'u12', name:'한가람', team:'임원진', teams:['임원진'], role:'' },
  ];
  st.members.push(...extra);
  st.members.find(m => m.name === '노준석').teams = ['찬양팀', '순장'];
  const person = (id, name, profile_id, extraCols = {}) => ({ id, name, roster_name: name, profile_id, is_pastor: false, ...extraCols });
  setAiRoster({
    people: [
      person('p1', '노준석', 'u1'), person('p2', '조준환', 'u2'), person('p6', '임성빈', 'u6', { is_pastor: true }),
      person('p7', '신효진', 'u7'), person('p9', '꽃님', 'u9', { roster_name: '강꽃님' }),
      person('p10', '현민스', 'u10', { roster_name: '배현민' }), person('p11', '김승찬', 'u11'),
      person('p12', '한가람', 'u12'), person('p13', '천미가입', null),
    ],
    groups: [{ id:'g1', type:'sun', name:'TT순', leader_person_id:'p1' }, { id:'g2', type:'sun', name:'오순도순', leader_person_id:'p10' }],
    members: [{ group_id:'g1', person_id:'p9' }, { group_id:'g1', person_id:'p2' }],
    roles: [{ person_id:'p2', role:'lead_team' }, { person_id:'p7', role:'director' }, { person_id:'p12', role:'treasurer' }],
  });
  const lineOf = (ctx, name) => (ctx.split('\n').find(l => l.startsWith(`${name} `) || l.startsWith(`${name}(`)) || '(없음)');
  const t0 = st.tasks.byId.t0;                                   // 찬양 콘티 결정 · 워십팀·찬양팀
  const praise = peopleContext(t0, []);
  check('찬양팀 업무에서 노준석은 찬양팀장님(결정 3)', lineOf(praise, '노준석').includes('부를 때: 노준석 찬양팀장님'), lineOf(praise, '노준석'));
  const sunTask = { ...t0, id:'s1', title:'순모임 나눔 정리', teams:['순장'], content:'', assignees:['노준석'] };
  check('순 업무에서 노준석은 순장님(결정 3)', lineOf(peopleContext(sunTask, []), '노준석').includes('부를 때: 노준석 순장님'),
    lineOf(peopleContext(sunTask, []), '노준석'));
  const sunByText = { ...t0, id:'s2', title:'9월 셋째 주 나눔', teams:['임원진'], content:'각 순 순원 출석 확인 · 순모임 장소 정하기', assignees:['노준석'] };
  check('글이 순을 말해도 순장님(담당 팀이 순이 아니어도)', lineOf(peopleContext(sunByText, []), '노준석').includes('노준석 순장님'));
  // 본문에 순이 한두 번 곁가지로 나오면(수련회 피드백의 '## 순장 피드백' 한 도막) 순 일이 아니다 — 업무 팀 직함이 이긴다
  const aside = { ...t0, id:'s2b', title:'피드백 및 강평회', teams:['찬양팀','임원진'], content:'## 순장 피드백\n- 좋았다', assignees:['노준석'] };
  check('본문에 순이 곁가지로 나오면 업무 팀의 직함(찬양팀장님)', lineOf(peopleContext(aside, []), '노준석').includes('노준석 찬양팀장님'), lineOf(peopleContext(aside, []), '노준석'));
  const other = { ...t0, id:'s3', title:'대림절 TF', teams:['임원진'], content:'', assignees:['노준석'] };
  check('순도 팀도 안 맞으면 순 아닌 첫 직함(찬양팀장님)', lineOf(peopleContext(other, []), '노준석').includes('노준석 찬양팀장님'));
  check('조준환은 연도 직분이 리더팀장이어도 예배팀장님(결정 1 — role_note가 이긴다)',
    lineOf(praise, '조준환').includes('부를 때: 조준환 예배팀장님') && !lineOf(praise, '조준환').includes('리더팀장'), lineOf(praise, '조준환'));
  const staff = peopleContext({ ...other, assignees:['임성빈', '신효진', '한가람', '김윤주'] }, []);
  check('임성빈은 전도사님 · 교역자님이 아니다(결정 6)',
    lineOf(staff, '임성빈').includes('부를 때: 임성빈 전도사님') && !staff.includes('교역자님'), lineOf(staff, '임성빈'));
  check('신효진은 부장님(결정 7)', lineOf(staff, '신효진').includes('부를 때: 신효진 부장님'), lineOf(staff, '신효진'));
  check('role_note에 직함이 없으면 연도 직분이 채운다(결정 1)', lineOf(staff, '한가람').includes('부를 때: 한가람 총무님'), lineOf(staff, '한가람'));
  check('직함이 하나뿐이면 어느 업무에서나 그 직함(김윤주 순장님)', lineOf(staff, '김윤주').includes('김윤주 순장님'), lineOf(staff, '김윤주'));
  check('순 자리는 팀과 따로 적는다(결정 9 · 명단이 있으면 순 이름까지)',
    lineOf(praise, '노준석').includes('| 팀: 찬양팀 | 순: TT순 순장 |') && lineOf(praise, '조준환').includes('| 순: TT순 순원 |'),
    `${lineOf(praise, '노준석')} / ${lineOf(praise, '조준환')}`);
  check('명단이 없으면 팀의 순장·순원에서 순 칸을 채운다', lineOf(staff, '김윤주').includes('| 팀: 엔지니어팀 | 순: 순장 |'), lineOf(staff, '김윤주'));
  check('팀 칸에 순장·순원이 섞이지 않는다', !/팀: [^|]*순[장원]/.test(praise + staff), (praise + staff).replace(/\n/g, ' / '));

  // 글에 이름으로 나온 가입자(결정 13) — 표시명 · 명단 이름 · 이름 두 글자 · 'OO순'
  const said = { ...other, id:'s4', assignees:[], content:'### 승찬\n- 좋았다\n강꽃님 자매가 도와줌\n현민순(오순도순) 모임\n운전자(준석)가 고생' };
  const found = peopleContext(said, []);
  check('이름 두 글자로 적힌 가입자가 실린다(### 승찬 · (준석))', found.includes('김승찬 |') && found.includes('노준석 |'), found.replace(/\n/g, ' / '));
  check('명단 이름으로 적힌 가입자가 표시명으로 실린다(강꽃님 → 꽃님)', lineOf(found, '꽃님').startsWith('꽃님(명단 이름 강꽃님)'), lineOf(found, '꽃님'));
  check('OO순으로 적힌 순장이 실린다(현민순 → 현민스)', found.includes('현민스(명단 이름 배현민)'), found.replace(/\n/g, ' / '));
  const noise = peopleContext({ ...other, id:'s5', assignees:[], content:'시온의 영광이 비치는 아침 · 선착순 20명 · 오순도순 모여 · 교역자 회의' }, []);
  check('흔한 낱말·붙여 쓴 말은 사람으로 안 잡는다(시온의 영광 · 선착순 · 오순도순)', noise === '', noise.replace(/\n/g, ' / '));
  check('미가입 명단 사람은 싣지 않는다(가입자만)', !found.includes('천미가입'));
  st.members.splice(st.members.length - extra.length, extra.length);
  st.members.find(m => m.name === '노준석').teams = ['찬양팀'];
  setAiRoster(null);
}

// ── AI가 쓴 멘션 검사 (2026-08-28) ─────────────────────────────────────────
// 멘션은 표시명 정확 일치로만 사람을 찾는다. 표시명이 아닌 이름에 @를 붙이면
// 아무에게도 안 가고 본문에 죽은 채로 남는다.
{
  const names = ['노준석','시온'];
  check('있는 표시명은 멘션을 남긴다', sanitizeMentions('@노준석 님 확인 부탁해요', names) === '@노준석 님 확인 부탁해요');
  check('없는 이름은 @를 뗀다', sanitizeMentions('@이시온 님 확인 부탁해요', names) === '이시온 님 확인 부탁해요',
    sanitizeMentions('@이시온 님 확인 부탁해요', names));
  check('문장부호가 붙어도 이름만 보고 판단한다',
    sanitizeMentions('@노준석, @임재훈.', names) === '@노준석, 임재훈.',
    sanitizeMentions('@노준석, @임재훈.', names));
  // 굵게·형광펜 안의 멘션도 살아남는다(2026-09-25 · 라이브 카드 3장에서 `@`가 떼어졌다).
  // 되돌리기 검사: utils.MENTION_TAIL에서 `*=`를 빼면 깨진다.
  const fmt = '**@노준석** 확인 · 담당(@시온)** · ==@노준석==';
  check('서식 안의 멘션은 @를 떼지 않는다(서식 기호는 이름이 아니다)',
    sanitizeMentions(fmt, names) === fmt, sanitizeMentions(fmt, names));
}

// 실제로 프롬프트에 붙는지 — callGemini를 가로채 프롬프트를 들여다본다
let captured = null;
AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
await AiService.summarizeTask(globalThis.__STATE.tasks.byId.t0);
check('요약 프롬프트에 주변 상황이 들어간다', captured.prompt.includes('[지금 이 업무의 주변 상황]'));
check('요약 프롬프트에 관련된 사람이 들어간다', captured.prompt.includes('[이 업무에 관련된 사람]'));
check('챙길 것은 남은 하위 업무만 - 끝낸 것을 챙기라 하면 틀린 요약이다',
  captured.sys.includes('"남은 하위 업무" 줄이 있으면 그 줄에 적힌 것만') && captured.sys.includes('그 요약은 틀린 것이다'));
// 결정 11(2026-09-25) — 하위 업무가 없으면 본문에서 할 일을 고른다. "남은 하위 업무가 없어요"를 썼다(A/B title-2)
check('챙길 것: 남은 하위 업무가 없으면 본문에서 고르고, 없다고만 쓰지 말라고 한다',
  captured.sys.includes('**상세 내용과 댓글에서 아직 안 끝난 일**을 골라 써라')
  && captured.sys.includes('하위 업무가 없다고만 적고 끝내지 마라'));
check('챙길 것 규칙이 "없어요" 문장을 예로 들지 않는다(모델이 예문을 베낀다)',
  !/남은 하위 업무가? 없어요/.test(captured.sys) && !captured.prompt.includes('없음(전부 완료)'));
check('요약 규칙에 "마감일까지 끝내라는 말 금지"가 있다',
  captured.sys.includes('마감일까지 끝내라는 말은 절대 쓰지 마라'));
check('요약 규칙에 사역 진행 순서가 있다',
  captured.sys.includes('콘티 확정 → 송폼 제작'));
check('요약 규칙에 팀 간 인수인계 지시가 있다',
  captured.sys.includes('넘겨주고 받아야'));
check('요약 규칙에 교회 달력이 있다',
  captured.sys.includes('[교회 일정의 기본 리듬]')
  && captured.sys.includes('주일 4부 젊은이 예배') && captured.sys.includes('금요 열정 예배'));
// 우리 교회에 없는 일정은 넣지 않는다 (수요 예배는 안 한다)
check('수요 예배는 달력에 없다', !captured.sys.includes('수요 예배'));
check('없는 절기를 지어내지 말라는 규칙이 있다', captured.sys.includes('지어내지 마라'));
// 2026-08-28에 넣은 배경들
check('예배 순서와 성찬 예배가 달력에 있다',
  captured.sys.includes('13:30~14:00  찬양') && captured.sys.includes('둘째 주는 성찬 예배'));
check('토요일에 준비가 몰린다는 틀린 문장이 없다', !captured.sys.includes('토요일은 주일 준비가 몰리는 날'),
  '2026-08-28 사용자 정정 — 토요일은 보통 찬양팀 연습만 있다');
// 회계 절차는 프롬프트에 베끼지 않는다 — 워크스페이스의 '메뉴얼' 업무가 정본이다
check('회계는 절차를 심지 않고 메뉴얼 업무를 가리킨다',
  captured.sys.includes('[돈이 걸린 업무]') && captured.sys.includes("'메뉴얼' 업무에 정리되어 있다")
  && !captured.sys.includes('두 분의 결재'));
check('순과 조를 구분하라는 규칙이 있다', captured.sys.includes('나무(옛 순)와 조는 다르다'));
check('워십팀이 찬양팀과 다르다는 것을 알려준다', captured.sys.includes('찬양팀과 다른 팀이다'));
check('청년부 규모를 알려준다(약 55명 · 2026-09-25)', captured.sys.includes('약 55명') && !captured.sys.includes('약 40명'));
check('예배팀장과 찬양팀장이 다른 자리라고 알려준다(결정 2)',
  captured.sys.includes('예배팀장은 찬양팀장과 다른 자리다') && captured.sys.includes('찬양팀·엔지니어팀·워십팀에 걸친 예배 전체'));
check('호칭 규칙: 부를 때 글자 그대로 · 교역자님 금지',
  captured.sys.includes('"부를 때" 글자를 그대로') && captured.sys.includes('"교역자님"이라고 부르지 마라'));
// §8의 문구 톤을 AI도 받아야 한다 — 요약은 카드에 고정돼 남는 글이다
check('견주는 표현 금지가 규칙에 있다', captured.sys.includes('누가 누구와 견주는 표현을 절대 쓰지 마라'));
check('판정어 금지가 규칙에 있다', captured.sys.includes('부하, 과부하, 병목'));
check('요약에서는 @를 쓰지 말라고 한다', captured.sys.includes('사람을 부를 때 @를 붙이지 마라'));

// 같은 카드를 두 번 요약하면 두 번 과금됐다 — 캐시가 두 번째 호출을 막는지
{
  const t = { ...globalThis.__STATE.tasks.byId.t1, id: 'cache-1', updatedAt: '2026-07-20T00:00:00Z' };
  let calls = 0;
  const OK3 = '1. **현황** - 그대로예요.\n2. **챙길 것** - 곡 목록을 봐요.\n3. **다음 단계** - 연습을 잡아요.';
  AiService.callGemini = async () => { calls++; return OK3; };
  const first = await AiService.summarizeTask(t);
  const second = await AiService.summarizeTask(t);
  check('같은 카드를 두 번 요약해도 호출은 한 번', calls === 1, `${calls}회`);
  check('캐시가 같은 내용을 돌려준다', first === second && first.includes('현황'));
  // 카드가 바뀌면(updatedAt 변경) 다시 만든다
  await AiService.summarizeTask({ ...t, updatedAt: '2026-07-21T00:00:00Z' });
  check('카드가 바뀌면 캐시가 무효가 된다', calls === 2, `${calls}회`);
  // 하위 업무를 체크하면 updatedAt이 아직 그대로여도(서버 왕복 전) 다시 만든다 —
  // 요약이 끝낸 것/남은 것을 갈라 말하므로 체크 하나가 답을 바꾼다
  const subs = [{ id: 's1', title: '곡 목록', done: false }];
  await AiService.summarizeTask({ ...t, updatedAt: '2026-07-21T00:00:00Z', subtasks: subs });
  await AiService.summarizeTask({ ...t, updatedAt: '2026-07-21T00:00:00Z', subtasks: [{ id: 's1', title: '곡 목록', done: true }] });
  check('하위 업무 체크가 캐시를 무효로 만든다(서버 왕복 전에도)', calls === 4, `${calls}회`);
  // 댓글은 updatedAt을 바꾸지 않는다 — 댓글 수·마지막 댓글 id가 열쇠에 있어야 새 댓글 뒤에 다시 만든다(2026-09-30).
  // 되돌리기: summaryKey에서 commentsFingerprint를 빼면 깨진다.
  const t2 = { ...t, updatedAt: '2026-07-22T00:00:00Z' };
  calls = 0;
  await AiService.summarizeTask(t2);
  await AiService.summarizeTask({ ...t2, comments: [{ id: 'c1', author: '노준석', text: '곡 바꿨어요' }] });
  await AiService.summarizeTask({ ...t2, comments: [{ id: 'c1', author: '노준석', text: '곡 바꿨어요' }] });
  check('새 댓글이 캐시를 무효로 만든다', calls === 2, `${calls}회`);
  // 날이 바뀌면 '마감까지 N일'이 바뀐다 — 오늘 날짜가 열쇠에 있다. 되돌리기: summaryKey에서 localDate(now)를 빼면 깨진다.
  await AiService.summarizeTask(t2, { now: new Date('2026-07-23T10:00:00') });
  await AiService.summarizeTask(t2, { now: new Date('2026-07-23T22:00:00') });
  check('날이 바뀌면 다시 만들고, 같은 날에는 캐시', calls === 3, `${calls}회`);
  // 3줄 모양이 아닌 답은 보여 주되 캐시하지 않는다. 되돌리기: isSummaryShape 조건을 빼면 깨진다.
  AiService.clearSummaryCache();
  calls = 0;
  AiService.callGemini = async () => { calls++; return '요약입니다. 콘티가 나왔어요.'; };
  const bad = await AiService.summarizeTask(t);
  await AiService.summarizeTask(t);
  check('3줄 모양이 아닌 답은 보여 주되 캐시하지 않는다', calls === 2 && bad === '요약입니다. 콘티가 나왔어요.', `${calls}회 / ${bad}`);
  // 엠/엔 대시는 코드가 하이픈으로 — 되돌리기: summarizeTask의 plainDashes를 빼면 깨진다
  AiService.callGemini = async () => OK3.replace('그대로예요.', '콘티 — 확정 – 대기예요.');
  const dashed = await AiService.summarizeTask({ ...t, id: 'dash-1' });
  check('요약의 엠/엔 대시는 하이픈으로 바뀐다', dashed.includes('콘티 - 확정 - 대기예요.') && !/[—–]/.test(dashed), dashed.replace(/\n/g, ' / '));
  // 안내 문구는 캐시에 남지 않는다 — 로그인한 뒤에도 계속 그 문구가 나오면 안 된다
  AiService.clearSummaryCache();
  calls = 0;
  AiService.callGemini = async () => { calls++; return 'AI 기능은 로그인 후 사용할 수 있어요.'; };
  await AiService.summarizeTask(t);
  await AiService.summarizeTask(t);
  check('안내 문구는 캐시하지 않는다', calls === 2, `${calls}회`);
  // 아래 다듬기 검사가 쓰는 프롬프트 가로채기를 되돌려 놓는다
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
}

captured = null;
await AiService.polishText('콘티 확정했고 송폼 아직', globalThis.__STATE.tasks.byId.t0);
check('다듬기 프롬프트에도 주변 상황이 들어간다', captured.prompt.includes('[지금 이 업무의 주변 상황]'));
check('다듬기는 새 항목 추가 금지 규칙이 있다', captured.sys.includes('새 항목으로 추가하지는 마라'));
check('다듬기에 회의록 구조 지시가 있다',
  captured.sys.includes('회의록') && captured.sys.includes('아직 정하지 못한 것'));
check('다듬기에 회의록 예시가 있다', captured.prompt.includes('피드백 및 강평회'));
check('굵게와 형광펜의 역할이 갈려 있다',
  captured.sys.includes('**굵게**는 숫자다') && captured.sys.includes('==형광펜==은 판단이다')
  && captured.sys.includes('두세 곳까지'));
check('우리 표현으로 바꾸라는 표가 있다',
  captured.sys.includes('3층 본당') && captured.sys.includes('셀·소그룹 → 나무'));
check('원문에 없는 사람을 멘션하지 말라는 규칙이 있다', captured.sys.includes('원문에 나오지 않은 사람은 멘션하지 마라'));
check('다듬기 프롬프트에 멘션 표기가 실린다', captured.prompt.includes('멘션은 @노준석'));
// 예시 3·4의 사람은 지은 이름이다(2026-09-25) — 실명을 쓰면 모델이 그 사람을 다른 카드로 끌어왔고
// 공개 레포에 교인 이름·직함 짝이 남는다. 예시 4가 줄마다 '9월 26일까지'를 붙여 모델이 그 날짜를 베꼈다.
{
  const examples = captured.prompt.split('[오늘]')[0];
  const real = ['조해리', '박지호', '김승찬', '정민경', '조준환', '민경', '준환', '해리', '지호', '이시온'];
  check('다듬기 예시에 실제 교인 이름이 없다', !real.some(n => examples.includes(n) || captured.sys.includes(n)),
    real.filter(n => examples.includes(n) || captured.sys.includes(n)).join(','));
  check('다듬기 예시·규칙에 9월 26일이 없다(베껴 쓰던 기한)', !/9월 26일|26일까지/.test(examples + captured.sys));
  check('예시 4는 기한이 적힌 줄에만 날짜를 붙인다',
    examples.includes('- @한가람 @최서율 · 4월 콘티 확정(이번 주 안)\n') || examples.includes('- @한가람 @최서율 · 4월 콘티 확정(이번 주 안)\r\n'));
  check('예시의 사람 목록이 실제 한 줄 모양(부를 때)과 같다', examples.includes('  한가람 | 팀: 찬양팀·임원진 | 부를 때: 한가람 총무님 | 멘션은 @한가람'));
  check('예시 날짜를 옮겨 적지 말라고 한다', captured.sys.includes('예시에 나온 날짜를 옮겨 적지 마라')
    && captured.sys.includes('원문에 날짜가 하나도 없으면 이 도막의 어느 줄에도 날짜를 붙이지 마라'));
  // 예시 4의 날짜는 원문의 공동 기한('17일까지') 하나다 — 연습 날짜(4월 25일)를 두었더니 25일이 베껴졌다
  const ex4 = examples.slice(examples.indexOf('---예시 4')).replace('이 예시의 오늘은 4월 13일이다', '');
  check('예시 4에는 공동 기한 말고 날짜가 없다',
    [...ex4.matchAll(/(\d{1,2})월\s?(\d{1,2})일/g)].every(m => m[0].replace(/\s/g, '') === '4월17일')
    && [...ex4.matchAll(/(\d{1,2})월(\d{1,2})일/g)].length === 0 && !/\d+일까지/.test(ex4.replace(/17일까지/g, '')),
    [...ex4.matchAll(/\d{1,2}월\s?\d{1,2}일/g)].map(m => m[0]).join(','));
}
// 다듬기에 싣는 사람 = 담당자 · @ · **초안에 이름으로 나온 가입자**만(결정 13)
{
  const t3 = globalThis.__STATE.tasks.byId.t3;                   // 간식·음료 구매 · 담당 박지호
  captured = null;
  await AiService.polishText('간식 목록 정리 준석 형제가 영수증 모아줌 시온의 영광 틀기', t3);
  // 예시 3·4도 '[이 업무에 관련된 사람]'이라는 글자를 쓴다 — 실제 목록은 마지막 것이다
  const at = captured.prompt.lastIndexOf('\n[이 업무에 관련된 사람]');
  const ppl = at < 0 ? '' : captured.prompt.slice(at).split('이제 아래 초안')[0];
  check('다듬기: 초안에 이름 두 글자로 나온 가입자가 실린다(준석 형제 → 노준석)', ppl.includes('노준석 |'), ppl.trim().replace(/\n/g, ' / '));
  check('다듬기: 담당자는 그대로 실린다', ppl.includes('박지호 |'));
  check('다듬기: 초안에 없는 가입자는 안 실린다(시온의 영광은 사람이 아니다)',
    !ppl.includes('시온 |') && !ppl.includes('조준환') && !ppl.includes('문진혁'), ppl.trim().replace(/\n/g, ' / '));
}

// ── 관련 업무 링크 (2026-08-30) ────────────────────────────────────────────
// 모델에게 uuid를 쓰게 하면 지어내서 죽은 링크가 된다. 표시만 쓰게 하고 제목 정확
// 일치로 우리가 id를 찾는다 — 멘션이 표시명 정확 일치로 사람을 찾는 것과 같은 방식.
check('다듬기에 관련 업무를 [[업무:제목]]로 쓰라는 지시가 있다',
  captured.sys.includes('[[업무:제목]]') && captured.sys.includes('한 글자도 바꾸지 말고'));
check('업무 표시에 주소·id를 직접 쓰지 말라고 한다',
  captured.sys.includes('주소나 id를 직접 쓰지 마라'));
check('지금 다듬는 업무 자신은 표시하지 말라고 한다',
  captured.sys.includes('지금 다듬고 있는 이 업무 자신은 표시하지 마라'));
// 라이브에서 다듬기가 첨부 파일 이름(`2026 하계 수련회-3.xlsx`)에 업무 링크를 걸었다.
// 첨부 이름은 프롬프트에 그대로 실리므로 모델이 그걸 "다른 업무"로 착각한다 → 프롬프트로
// 한 겹, resolveTaskLinks의 확장자 가드로 한 겹 막는다(2026-08-30).
check('첨부 파일 이름에는 표시를 붙이지 말라고 한다',
  captured.sys.includes('첨부 파일 이름에는 표시를 붙이지 마라'));
{
  const ORG = 'https://x.app';
  const t0 = globalThis.__STATE.tasks.byId.t0;      // '찬양 콘티 결정' (p1)
  const link = (s) => resolveTaskLinks(s, t0, { origin: ORG });
  check('제목이 정확히 맞으면 링크가 된다',
    link('송폼은 [[업무:악보·송폼 제작]]에서 이어가요')
      === `송폼은 [악보·송폼 제작](${ORG}/?p=p1&t=t1)에서 이어가요`,
    link('송폼은 [[업무:악보·송폼 제작]]에서 이어가요'));
  check('다른 프로젝트의 업무도 링크가 된다',
    link('[[업무:체육대회 물품 준비]]') === `[체육대회 물품 준비](${ORG}/?p=p2&t=t4)`,
    link('[[업무:체육대회 물품 준비]]'));
  // 못 찾으면 표시만 벗기고 글자로 둔다 — 본문에 [[…]]가 남으면 그게 죽은 표시다
  check('없는 업무는 표시를 벗겨 글자로 둔다',
    link('[[업무:있지도 않은 업무]] 확인') === '있지도 않은 업무 확인',
    link('[[업무:있지도 않은 업무]] 확인'));
  check('제목이 한 글자라도 다르면 링크가 아니다',
    link('[[업무:악보 송폼 제작]]') === '악보 송폼 제작', link('[[업무:악보 송폼 제작]]'));
  // 자기 자신을 가리키는 링크는 뜻이 없다(이미 그 업무를 보고 있다)
  check('자기 자신은 링크로 만들지 않는다',
    link('이 업무는 [[업무:찬양 콘티 결정]]이에요') === '이 업무는 찬양 콘티 결정이에요',
    link('이 업무는 [[업무:찬양 콘티 결정]]이에요'));
  check('표시가 없는 글은 그대로 둔다', link('그냥 문장이에요') === '그냥 문장이에요');
  // **`업무:` 접두 없이 쓴 표시도 받는다** — 실제 Gemini가 `[[5차 피드백 개선]]`처럼
  // 접두를 빼고 써서, 접두 필수 정규식이 통째로 무시하고 본문에 [[…]]가 생짜로 남았다
  // (사용자 지적 2026-08-30 · 라이브). 되돌리기 검사: TASK_MARK_RE의 (?:업무\s*:\s*)?를
  // 필수로 되돌리면 아래 둘이 깨진다.
  check('업무: 접두 없이도 제목이 맞으면 링크가 된다',
    link('[[악보·송폼 제작]]에서 이어가요') === `[악보·송폼 제작](${ORG}/?p=p1&t=t1)에서 이어가요`,
    link('[[악보·송폼 제작]]에서 이어가요'));
  check('업무: 접두 없이 못 찾은 표시도 괄호를 벗겨 글자로 둔다 — [[가 본문에 안 남는다',
    link('[[있지도 않은 업무]] 확인') === '있지도 않은 업무 확인',
    link('[[있지도 않은 업무]] 확인'));
  // 파일 이름은 제목이 실제로 맞아도 링크로 만들지 않는다 — 라이브에서 다듬기가
  // `2026 하계 수련회-3.xlsx`(첨부 이름)에 업무 링크를 걸었다(2026-08-30).
  // 되돌리기 검사: ai.js의 FILE_TITLE_RE 가드를 빼면 이 단정이 깨진다.
  {
    const st = globalThis.__STATE;
    st.tasks.byId.t9 = mk('t9', '2026 하계 수련회-3.xlsx', ['임원진'], '시작 전', '', '', []);
    st.tasks.allIds.push('t9');
    check('제목이 파일 이름이면 링크로 만들지 않는다',
      link('[[업무:2026 하계 수련회-3.xlsx]] 확인') === '2026 하계 수련회-3.xlsx 확인',
      link('[[업무:2026 하계 수련회-3.xlsx]] 확인'));
    // 확장자처럼 보이는 꼬리가 없으면 그대로 링크가 된다(가드가 너무 넓지 않은지)
    st.tasks.byId.t9.title = '결산안 v1.2 정리';
    check('점이 있어도 확장자가 아니면 링크가 된다',
      link('[[업무:결산안 v1.2 정리]]') === `[결산안 v1.2 정리](${ORG}/?p=p1&t=t9)`,
      link('[[업무:결산안 v1.2 정리]]'));
    st.tasks.allIds.pop();
    delete st.tasks.byId.t9;
  }
  // 다듬기 결과가 실제로 이 변환을 거쳐 나오는지 (본문에 [[…]]가 남으면 안 된다).
  // 주소는 절대 주소여야 한다 — 저장 형식의 링크 문법이 http(s)만 받는다(markdown.js).
  // 그래서 브라우저처럼 origin이 있는 상태를 만들어 준다.
  globalThis.window = { location: { origin: ORG } };
  AiService.callGemini = async () => '- [[업무:악보·송폼 제작]]로 넘겨요\n- [[업무:없는 것]]은 그대로';
  const polished = await AiService.polishText('초안', t0);
  check('다듬기 결과가 링크로 바뀌어 나온다',
    polished.includes(`[악보·송폼 제작](${ORG}/?p=p1&t=t1)`) && !polished.includes('[[업무:'),
    polished.replace(/\n/g, ' / '));
  delete globalThis.window;
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
}
// 안내 문구는 그대로 돌려줘야 부르는 쪽이 걸러낼 수 있다(본문을 덮어쓰던 버그)
{
  AiService.callGemini = async () => 'AI 기능은 로그인 후 사용할 수 있어요.';
  const out = await AiService.polishText('초안');
  check('다듬기가 안내 문구를 그대로 돌려준다', out === 'AI 기능은 로그인 후 사용할 수 있어요.', out);
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
}
captured = null;
await AiService.polishText('그냥 초안');
check('task 없이 부르면 주변 상황 없이도 동작', captured && !captured.prompt.includes('[지금 이 업무의 주변 상황]'));

// ── 선후관계·첨부·하위 업무가 실리는지 (2026-08-26에 넓힌 컨텍스트) ──
// 후행 연결이 있으면 날짜 짐작("마감 이후에 놓인 업무")은 접어야 한다 —
// 연결은 팀원이 직접 그은 것이라 그쪽이 정답이다.
{
  const st = globalThis.__STATE;
  st.tasks.byId.t1.dependsOn = ['t0'];                     // 악보 제작은 콘티 확정을 기다린다
  st.tasks.byId.t0.attachments = [{ name: '콘티_시안2.pdf' }, '지난주_콘티.xlsx'];
  st.tasks.byId.t0.subtasks = [{ id: 's1', title: '곡 목록 확정', done: true }, { id: 's2', title: '키 확인', done: false }];
  const ctx2 = buildTaskContext(st.tasks.byId.t0, NOW);
  check('후행 업무(이 업무를 기다리는)가 실린다', ctx2.includes('이 업무를 기다리는 후행 업무: 악보·송폼 제작'), '');
  check('후행 연결이 있으면 날짜 짐작은 접는다', !ctx2.includes('마감 이후에 놓인 업무'));
  check('목록 줄에도 기다림 표가 붙는다', ctx2.includes('★이 업무를 기다림'));
  check('선행 업무가 실린다(악보 쪽에서 보면)', buildTaskContext(st.tasks.byId.t1, NOW).includes('선행 업무(먼저 끝나야 함): 찬양 콘티 결정(완료)'));
  check('첨부 이름이 실린다(행 객체·문자열 모두)', ctx2.includes('첨부 파일 2개: 콘티_시안2.pdf, 지난주_콘티.xlsx'));
  // 끝난 것과 남은 것을 **제 줄로 갈라** 준다 — 한 줄에 붙였더니 모델이 둘을 섞어
  // 이미 끝낸 항목을 "마무리해야 해요"로 올렸다(라이브 재현 후 A/B 6회 전부로 확인).
  check('하위 업무를 남은 것 먼저, 제 줄로 가른다',
    ctx2.includes('하위 업무 1/2 완료')
    && ctx2.includes('- 남은 하위 업무(챙길 것은 이것뿐이다): 키 확인')
    && ctx2.includes('- 이미 끝낸 하위 업무(끝났다 — 챙기라고 말하지 마라): 곡 목록 확정')
    && ctx2.indexOf('남은 하위 업무') < ctx2.indexOf('이미 끝낸 하위 업무'),
    (ctx2.split('\n').filter(l=>l.includes('하위 업무')).join(' / ') || '(없음)'));
  // 결정 11 — 다 끝났거나 안 나눴을 때도 챙길 것의 재료(본문)를 가리킨다. '없음(전부 완료)'만 적으면
  // 모델이 "남은 하위 업무는 없어요"를 챙길 것에 그대로 썼다(A/B title-2 · 3회 중 2회).
  const allDone = buildTaskContext({ ...st.tasks.byId.t0, subtasks: [{ id:'s1', title:'곡 목록 확정', done:true }] }, NOW);
  const noSubs = buildTaskContext({ ...st.tasks.byId.t0, subtasks: [] }, NOW);
  check('하위 업무가 다 끝나면 본문에서 챙길 것을 고르라고 한다',
    allDone.includes('하위 업무는 모두 끝났다(챙길 것은 상세 내용·댓글에서') && !allDone.includes('없음'),
    (allDone.split('\n').filter(l=>l.includes('하위 업무')).join(' / ') || '(없음)'));
  check('하위 업무가 없으면 본문에서 챙길 것을 고르라고 한다', noSubs.includes('하위 업무는 아직 나누지 않았다(챙길 것은 상세 내용·댓글에서'));

  // 첨부 발췌(0030) — 파일 3개·합계 3000자 상한에서 잘리는지
  const long = 'ㄱ'.repeat(2000);
  st.tasks.byId.t0.attachments = [
    { name:'결산.xlsx', text_excerpt: long },
    { name:'예산.xlsx', text_excerpt: long },
    { name:'기획.docx', text_excerpt: long },
    { name:'네번째.pdf', text_excerpt: '이건 안 실려야 한다' },
    { name:'사진.jpg' },
  ];
  const ctx3 = buildTaskContext(st.tasks.byId.t0, NOW);
  const body = ctx3.split('[첨부')[0];
  check('첨부 발췌가 프롬프트에 실린다', ctx3.includes('- 첨부 파일 안의 글(앞부분만):') && ctx3.includes('결산.xlsx: ㄱ'));
  check('발췌는 파일 3개까지만', !ctx3.includes('네번째.pdf: '), '4번째 파일의 발췌는 빠져야 한다');
  check('발췌 합계가 3000자에서 잘린다', (ctx3.match(/ㄱ/g) || []).length === 3000,
    `${(ctx3.match(/ㄱ/g) || []).length}자`);
  check('발췌가 없는 첨부는 이름만 나온다', ctx3.includes('사진.jpg') && !ctx3.includes('사진.jpg: '));
  // 문서 발췌가 사진 캡션보다 먼저다(2026-09-24) — 백필한 사진 캡션([사진] 접두)이 올린 차례대로
  // 앞 3칸을 차지해 문서의 글을 밀어냈다. 되돌리기: ai.js의 isCaption 정렬을 빼면 깨진다.
  st.tasks.byId.t0.attachments = [
    { name:'행사1.jpg', text_excerpt: '[사진] 무대 위 찬양팀 다섯 명' },
    { name:'행사2.jpg', text_excerpt: '[사진] 현수막에 여름 수련회' },
    { name:'행사3.jpg', text_excerpt: '[사진] 식당 테이블' },
    { name:'결산.xlsx', text_excerpt: '야식 찬조 30,000원' },
  ];
  const ctx4 = buildTaskContext(st.tasks.byId.t0, NOW);
  check('문서 발췌가 사진 캡션보다 먼저 실린다',
    ctx4.includes('결산.xlsx: 야식 찬조') && ctx4.includes('행사1.jpg: [사진]')
    && ctx4.indexOf('결산.xlsx: ') < ctx4.indexOf('행사1.jpg: ') && !ctx4.includes('행사3.jpg: '),
    (ctx4.split('\n').filter(l => /^\s+· /.test(l)).join(' / ') || '(없음)'));
  // 되돌려 놓는다 — 위쪽 검사들이 이 상태를 전제하지 않게
  delete st.tasks.byId.t1.dependsOn; st.tasks.byId.t0.attachments = []; delete st.tasks.byId.t0.subtasks;
}

// ── 요약 프롬프트: 후행 담당 · 하위 업무 담당·기한 · 댓글 타임라인 (2026-09-30) ─────────
{
  const st = globalThis.__STATE;
  st.tasks.byId.t2.dependsOn = ['t0'];                     // 사운드 체크(문진혁)는 콘티 확정을 기다린다
  const t0 = { ...st.tasks.byId.t0, id: 't0', subtasks: [
    { id: 's1', title: '송폼 제작', done: false, assignee: '시온', due: '2026-10-03' },
    { id: 's2', title: '곡 목록 확정', done: true },
  ], comments: [
    { id: 'c1', author: '노준석', text: '콘티 초안 올렸어요', timestamp: '2026-07-20T03:00:00Z', parentId: null },
    { id: 'c2', author: '조준환', text: '확인했어요', timestamp: '2026-07-21T03:00:00Z', parentId: 'c1' },
  ] };
  AiService.clearSummaryCache();
  captured = null;
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
  await AiService.summarizeTask(t0, { now: NOW });
  const at = captured.prompt.lastIndexOf('[이 업무에 관련된 사람]');
  const ppl = at < 0 ? '' : captured.prompt.slice(at);
  // 되돌리기: summarizeTask의 related에서 후행 갈래를 빼면 깨진다
  check('요약: 후행 업무 담당자의 부를 때 줄이 실린다', ppl.includes('문진혁 |'), ppl.replace(/\n/g, ' / '));
  check('요약: 하위 업무 담당자도 사람 목록에 실린다', ppl.includes('시온 |'), ppl.replace(/\n/g, ' / '));
  check('요약: 하위 업무에 담당·기한이 붙는다', captured.prompt.includes('송폼 제작(담당 시온 · 10월 3일(토))'),
    (captured.prompt.split('\n').find(l => l.includes('남은 하위 업무')) || '(없음)'));
  check('요약: 댓글에 날짜가 붙고 답글은 들여 쓴다',
    captured.prompt.includes('[7/20(월)] 노준석: 콘티 초안 올렸어요\n  ↳ [7/21(화)] 조준환: 확인했어요'),
    (captured.prompt.split('[댓글 타임라인]')[1] || '').slice(0, 120).replace(/\n/g, ' / '));
  const many = Array.from({ length: 23 }, (_, i) => ({ id: `m${i}`, author: '노준석', text: `댓글 ${i}`, timestamp: `2026-07-${String(i + 1).padStart(2, '0')}T03:00:00Z` }));
  await AiService.summarizeTask({ ...t0, comments: many }, { now: NOW });
  check('요약: 댓글은 최근 20개만, 그 앞은 개수만', captured.prompt.includes('(그 앞 댓글 3개 생략)')
    && !captured.prompt.includes(': 댓글 2\n') && captured.prompt.includes(': 댓글 22'));
  delete st.tasks.byId.t2.dependsOn;
}

// ── 다듬기 예시가 스스로 규칙을 어기지 않는다 (사용자 결정 2026-09-30) ─────────────
// 예시는 규칙보다 세게 먹는다(docs/AI.md §1 — 예시의 날짜가 베껴졌다). 그래서 예시의 after가
//  ① before에 없는 사람을 멘션하면("원문에 나오지 않은 사람은 멘션하지 마라" 위반 · 멘션은 알림이다),
//  ② before에 없는 상품명을 링크 이름으로 지어내면 그대로 베껴진다.
// 되돌리기: 예시 4 before의 '참석 가람 서율 다온'을 지우거나 예시 2에 '초코파이 대용량'을 되살리면 깨진다.
{
  captured = null;
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
  await AiService.polishText('초안', globalThis.__STATE.tasks.byId.t0);
  const examples = captured.prompt.split('[오늘]')[0];
  const blocks = examples.split(/---예시 \d/).slice(1).map(b => {
    const before = (b.split('before:')[1] || '').split('after:')[0];
    const after = (b.split('after:')[1] || '').split('---예시 끝---')[0];
    return { before, after };
  });
  check('다듬기 예시 넷이 before/after로 읽힌다', blocks.length === 4 && blocks.every(x => x.before.trim() && x.after.trim()));
  const badMentions = blocks.flatMap((x, i) => [...x.after.matchAll(/@([가-힣A-Za-z]+)/g)].map(m => m[1])
    .filter(n => !n.endsWith('팀') && !x.before.includes(n) && !x.before.includes(n.slice(1)))
    .map(n => `예시${i + 1}:@${n}`));
  check('다듬기 예시: after의 멘션은 before에 나온 사람뿐', !badMentions.length, badMentions.join(', '));
  const badLinks = blocks.flatMap((x, i) => [...x.after.matchAll(/\[([^\]_]+)_[^\]]+\]\(/g)].map(m => m[1])
    .filter(name => !x.before.includes(name.trim())).map(n => `예시${i + 1}:${n}`));
  check('다듬기 예시: 링크의 상품명은 before의 낱말뿐', !badLinks.length, badLinks.join(', '));
  check('다듬기 규칙: 팀 업무는 원문에 나온 그 팀 사람에게', captured.sys.includes('그 목록에서 원문에 나온 그 팀 사람을 찾아 붙여라'));
  // 다듬기 결과의 엠/엔 대시도 하이픈으로 — 주소 안은 그대로. 되돌리기: polishText의 plainDashes를 빼면 깨진다
  AiService.callGemini = async () => '- 준비 — 확인 [간식_네이버](https://x.com/a–b)';
  const out = await AiService.polishText('초안');
  check('다듬기의 엠/엔 대시는 하이픈으로(주소 안은 그대로)', out === '- 준비 - 확인 [간식_네이버](https://x.com/a–b)', out);
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
}

// ── 위키에서 고른 맥락 (17차 · 사용자 결정 2026-10-04) ───────────────────────────
// 위키는 마스터만 고치는 교회 맥락의 정본이다. 요약·다듬기·순모임 가이드가 **위키 전체에서 그 업무에 맞는 줄만** 받는다
// (services/wikiContext.js). 장 묶음은 지은 것이다(실데이터 덤프는 레포에 넣지 않는다).
{
  const W = await import(pathToFileURL(join(dir, 'wikiContext.mjs')).href);
  const { SEED_PAGES } = await import(pathToFileURL(`${ROOT}/src/services/wikiCore.js`).href);
  const t0 = globalThis.__STATE.tasks.byId.t0;
  const PAGES = [
    ...SEED_PAGES.map(p => ({ ...p, updated_at: '2026-10-01T00:00:00Z' })),
    { id: 'team:찬양팀', grp: '팀', title: '찬양팀', kind: 'auto', position: 2, updated_at: '2026-10-02T00:00:00Z', blocks: [
      // 팀 장의 소개 줄은 함께 쓰는 글 초안을 베낀 것 — 마스터가 초안을 고치면 이 옛 글은 안 실린다
      { key: 'about', type: 'plain', items: [{ key: 'about1', by: 'code', text: '싱어와 연주자가 함께해요. 콘티와 송폼을 만들고 리허설을 해요.' }] },
      { key: 'c:t0', type: 'section', title: '찬양 콘티 결정', meta: { cardId: 't0' }, items: [{ key: 'c:t0:a', by: 'model', text: '콘티 결정 업무 자체를 줄인 문장이에요.' }] },
      // 블록이 가리키는 업무는 스토어(__STATE)에 있는 것 — 없는 업무의 블록은 wikiContextFor가 뺀다(20차 ⑦ · 아래 블록)
      { key: 'c:t1', type: 'section', title: '송폼 공유', meta: { cardId: 't1', date: '2026-09-25' }, items: [{ key: 'c:t1:a', by: 'human', text: '송폼은 인도자가 **목요일 저녁**에 단톡방에 올려요.' }, { key: 'c:t1:b', by: 'model', text: '송폼 목요일 콘티 크론요약줄이에요.' }] },
      { key: 'together', type: 'chips', items: [{ key: 't:x', by: 'code', text: '칩으로만 선 콘티 업무 제목' }] },
      { key: 'gap', type: 'gap', items: [{ key: 'g:x', by: 'code', text: '기록 전인 콘티 업무 제목' }] },
    ] },
    // 자주 묻는 질문 장은 어떤 블록 모양이어도 싣지 않는다(마스터만 보는 장 · 0090)
    { id: 'faq', grp: '함께 쓰는 글', title: '자주 묻는 질문', position: 9, updated_at: '2026-10-02T00:00:00Z', blocks: [
      { key: 'known', type: 'list', items: [{ key: 'f1', by: 'human', text: '콘티 송폼 찬양팀 FAQ에만있는줄이에요.' }] },
    ] },
    // 다붓이가 배운 것 장(20차 ⑧ · 마스터만 · 알려 준 사람과 확인을 기다리는 말)도 싣지 않는다 — 사람이 쓴 줄이어도
    { id: 'learned', grp: '함께 쓰는 글', title: '다붓이가 배운 것', position: 3, updated_at: '2026-10-02T00:00:00Z', blocks: [
      { key: 'learned', type: 'facts', title: '다붓이가 배운 것', items: [{ key: 'f:1', by: 'human', text: '콘티 송폼 찬양팀 배운것에만있는줄이에요.', meta: { who: '노준석' } }] },
    ] },
    // 워크스페이스 사용법 장은 앱 쓰는 법이라 업무 AI 맥락에 싣지 않는다(다붓이만 읽는다)
    { id: 'guide', grp: '함께 쓰는 글', title: '워크스페이스 사용법', position: 2, updated_at: '2026-10-02T00:00:00Z', blocks: [
      { key: 'bulletin', type: 'list', title: '주보 보기', items: [{ key: 'b1', by: 'seed', text: '예배 탭에서 콘티 송폼 사용법줄을 골라요.' }] },
    ] },
  ];
  const EDITS = [
    { page_id: 'intro', item_key: 'team1', block_key: 'teams', text: '싱어와 연주자, 인도자가 함께해요. 인도자는 주마다 돌아가며 맡아요.', before: '싱어와 연주자가 함께해요. 콘티와 송폼을 만들고 리허설을 해요.', edited_at: '2026-10-03T00:00:00Z' },
    { page_id: 'intro', item_key: 'h:lead', block_key: 'us', text: '리더팀장은 순장들을 챙기고 리더순장은 순장 모임을 이끌어요.', edited_at: '2026-10-03T01:00:00Z' },
    { page_id: 'terms', item_key: 'w5', block_key: 'words', text: '', edited_at: '2026-10-03T02:00:00Z' },
  ];
  const q0 = '찬양 콘티 결정 송폼 목요일 워십팀 찬양팀 2026 하계 수련회';
  const pick = (q, o = {}) => W.pickWikiContext(q, { pages: PAGES, edits: EDITS, ...o });
  const out = pick(q0, { teams: ['워십팀', '찬양팀'], exclude: ['c:t0'] });
  // 되돌리기: wikiRows에서 overlayEdits를 빼면(원본 블록 그대로) 깨진다
  check('위키 맥락: 업무 팀 소개 줄이 맨 앞에, 사람이 고친 글로', out.split('\n')[0] === '[워십팀] 예배 때 앞에서 안무를 해요. 찬양팀과는 다른 팀이에요.'
    && out.split('\n')[1] === '[찬양팀] 싱어와 연주자, 인도자가 함께해요. 인도자는 주마다 돌아가며 맡아요.' && !out.includes('싱어와 연주자가 함께해요'), out.split('\n').slice(0, 2).join(' / '));
  // 되돌리기: pickWikiContext의 ① 팀 소개 줄 고정을 빼면 깨진다(물음에 낱말이 없으면 아무 줄도 안 선다)
  check('위키 맥락: 물음 낱말이 없어도 업무 팀 소개 줄은 선다', pick('', { teams: ['찬양팀'] }) === '[찬양팀] 싱어와 연주자, 인도자가 함께해요. 인도자는 주마다 돌아가며 맡아요.', pick('', { teams: ['찬양팀'] }));
  // 되돌리기: flat에서 stripBold를 빼면 깨진다
  check('위키 맥락: 드문 낱말이 맞는 줄이 서고 굵게 별표는 걷힌다', out.includes('[찬양팀 · 송폼 공유 · 9월 25일] 송폼은 인도자가 목요일 저녁에 단톡방에 올려요.') && !out.includes('**'), out.replace(/\n/g, ' / '));
  check('위키 맥락: 그 업무 자신의 장 블록 · 칩 · 기록 전 칸은 안 실린다', !out.includes('콘티 결정 업무 자체') && !out.includes('칩으로만') && !out.includes('기록 전인'));
  // 되돌리기: SKIP_PAGES에서 FAQ_ID를 빼면 깨진다
  check('위키 맥락: 자주 묻는 질문 장은 안 실린다', !out.includes('FAQ에만') && !pick('FAQ에만있는줄이에요').includes('FAQ에만'));
  // 되돌리기: SKIP_PAGES에서 LEARNED_ID를 빼면 깨진다(블록 type이 facts라 줄이 안 서므로 type도 list로 본다)
  const learnedAsList = PAGES.map(p => (p.id === 'learned' ? { ...p, blocks: p.blocks.map(b => ({ ...b, type: 'list' })) } : p));
  check('위키 맥락: 다붓이가 배운 것 장은 안 실린다', !out.includes('배운것에만') && !W.pickWikiContext('배운것에만있는줄이에요 콘티 송폼', { pages: learnedAsList, edits: EDITS }).includes('배운것에만'));
  // 되돌리기: SKIP_PAGES에서 'guide'를 빼면 깨진다
  check('위키 맥락: 워크스페이스 사용법 장은 안 실린다', !out.includes('사용법줄') && !pick('사용법줄을 콘티 송폼').includes('사용법줄'));
  // 되돌리기: wikiRows의 사람이 쓴 장·마스터 줄 거르기를 빼면 깨진다(크론 요약은 하루 늦을 수 있고 업무 글을 이미 받는다 · 2026-10-05)
  check('위키 맥락: 크론이 만든 장의 모델 문장은 안 실린다(마스터가 고치거나 더한 줄만)', !out.includes('크론요약줄') && !pick('크론요약줄이에요 송폼 콘티').includes('크론요약줄'));
  check('위키 맥락: 사람이 지운 줄(빈 글)은 안 실린다', !pick('월례회 순모임 리더').includes('월례회 · 둘째 주 순모임 뒤에'));
  check('위키 맥락: 사람이 더한 줄도 고른다', pick('리더팀장 순장 모임').includes('리더팀장은 순장들을 챙기고'), pick('리더팀장 순장 모임').replace(/\n/g, ' / '));
  // 되돌리기: take의 글자 수 문턱을 빼면 깨진다
  const short = pick(q0, { teams: ['찬양팀'], limit: 150 });
  check('위키 맥락: 글자 수 상한을 지킨다', short.length > 0 && short.length <= 150, `${short.length}자`);
  check('위키 맥락: 장 차례가 달라도 같은 줄(결정적)', W.pickWikiContext(q0, { pages: [...PAGES].reverse(), edits: [...EDITS].reverse(), teams: ['워십팀', '찬양팀'], exclude: ['c:t0'] }) === out);
  check('위키 맥락: 위키가 비면 빈 글', pick('', { pages: [] }) === '' && W.wikiBlock('') === '');

  // 20차 ⑦ — 안 보이는 업무(리더 프로젝트 · 스토어에 없다)를 가리키는 블록은 마스터가 고친 줄째 안 실린다.
  // 같은 장의 보이는 업무 블록은 그대로. 되돌리기: wikiRows의 hideUnseenBlocks를 빼면 '거른다'가,
  // 겹치기 전에 거르면(고친 줄이 보이는 블록 끝으로 옮겨 붙는다) '고친 줄째'가, wikiContextFor의 스토어 cards를 빼면 '스토어 기준'이 깨진다.
  const LPAGES = [...PAGES, { id: 'p:mt', grp: '행사', title: '리더 가을 MT', kind: 'auto', position: 0, updated_at: '2026-10-02T00:00:00Z', blocks: [
    { key: 'c:tL', type: 'section', title: '숙소 계약', meta: { cardId: 'tL' }, items: [{ key: 'c:tL:a', by: 'human', text: '숙소는 가평 풀빌라로 마스터가 적었어요.' }] },
    { key: 'c:t2', type: 'section', title: '사운드 체크', meta: { cardId: 't2' }, items: [{ key: 'c:t2:a', by: 'human', text: '풀빌라 사운드 체크는 공개된 줄이에요.' }] },
  ] }];
  const LEDITS = [...EDITS, { page_id: 'p:mt', item_key: 'c:tL:gone', block_key: 'c:tL', text: '풀빌라 리더가고친줄이에요.', before: '옛 글', edited_at: '2026-10-03T03:00:00Z' }];
  const seen = new Set(globalThis.__STATE.tasks.allIds);
  const lq = '풀빌라 숙소 사운드';
  const open = W.pickWikiContext(lq, { pages: LPAGES, edits: LEDITS });
  check('위키 맥락 ⑦: 거르지 않으면(cards 없음) 그 줄이 실린다', open.includes('가평 풀빌라') && open.includes('리더가고친줄'), open.replace(/\n/g, ' / '));
  const shut = W.pickWikiContext(lq, { pages: LPAGES, edits: LEDITS, cards: seen });
  check('위키 맥락 ⑦: 안 보이는 업무 블록은 고친 줄째 안 실린다 · 보이는 블록은 그대로', !shut.includes('가평 풀빌라') && !shut.includes('리더가고친줄') && shut.includes('공개된 줄'), shut.replace(/\n/g, ' / '));
  W.setWikiMemo({ pages: LPAGES, edits: LEDITS });
  const viaStore = await W.wikiContextFor(lq);
  check('위키 맥락 ⑦: wikiContextFor는 스토어의 업무 기준', viaStore.includes('공개된 줄') && !viaStore.includes('가평 풀빌라') && !viaStore.includes('리더가고친줄'), viaStore.replace(/\n/g, ' / '));
  globalThis.__STATE.tasks.allIds.push('tL');
  const asLeader = await W.wikiContextFor(lq);
  globalThis.__STATE.tasks.allIds.pop();
  check('위키 맥락 ⑦: 그 업무가 스토어에 있으면(리더) 실린다', asLeader.includes('가평 풀빌라') && asLeader.includes('리더가고친줄'), asLeader.replace(/\n/g, ' / '));
  W.setWikiMemo(null);

  // 읽기 — 실패와 늦음은 빈 글이다(상수만으로 돈다). 되돌리기: startLoad의 catch와 wikiContextFor의 try를 같이 빼면 깨진다
  W.setWikiMemo(null);
  globalThis.__WIKI = () => { throw new Error('권한 없음'); };
  check('위키 맥락: 못 읽으면 빈 글', await W.wikiContextFor(q0, { teams: ['찬양팀'] }) === '');
  W.setWikiMemo(null);
  globalThis.__WIKI = () => new Promise(() => {});
  const t1 = Date.now();
  // 검사 쪽에도 1초 상한 — 끊는 갈래가 없으면 영영 안 돌아와 스위트가 말없이 끝났다(되돌려 보다 겪음)
  const slow = await Promise.race([W.wikiContextFor(q0, { teams: ['찬양팀'], wait: 50 }), new Promise(r => setTimeout(() => r('(안 돌아옴)'), 1000))]);
  check('위키 맥락: 늦으면 끊고 빈 글', slow === '' && Date.now() - t1 < 1000, `${Date.now() - t1}ms`);

  // 요약·다듬기 프롬프트에 실린다 / 못 읽으면 도막이 없다
  W.setWikiMemo({ pages: PAGES, edits: EDITS });
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
  await AiService.summarizeTask(t0, { now: NOW });   // id t0 — 장의 c:t0 블록이 그 업무 자신이다
  // 되돌리기: summarizeTask 프롬프트에서 wikiCtx를 빼면 깨진다
  check('요약 프롬프트에 위키 맥락 도막이 실린다', captured.prompt.includes(W.WIKI_CONTEXT_TITLE) && captured.prompt.includes('[찬양팀] 싱어와 연주자, 인도자가')
    && captured.prompt.includes(W.WIKI_NOTE_OVER_CONSTANTS), (captured.prompt.split(W.WIKI_CONTEXT_TITLE)[1] || '(없음)').slice(0, 120).replace(/\n/g, ' / '));
  check('요약: 위키 맥락은 그 업무 자신의 위키 블록을 되먹이지 않는다', !captured.prompt.includes('콘티 결정 업무 자체'));
  await AiService.polishText('콘티 확정했고 송폼은 목요일', t0);
  check('다듬기 프롬프트에도 위키 맥락 도막이 실린다', captured.prompt.includes(W.WIKI_CONTEXT_TITLE) && captured.prompt.includes('송폼은 인도자가 목요일 저녁에'));
  W.setWikiMemo(null);
  globalThis.__WIKI = () => { throw new Error('권한 없음'); };
  await AiService.summarizeTask({ ...t0, id: 'wiki-2' }, { now: NOW });
  check('위키를 못 읽으면 요약 프롬프트에 그 도막이 없다(상수만)', !captured.prompt.includes(W.WIKI_CONTEXT_TITLE) && captured.sys.includes('[우리 청년부]'));

  // 캐시 열쇠 — 마스터가 위키를 고치면 같은 카드도 새로 묻는다. 되돌리기: summaryKey에서 heldWikiStamp를 빼면 깨진다
  const OK = '1. **현황** - 그대로예요.\n2. **챙길 것** - 곡 목록을 봐요.\n3. **다음 단계** - 연습을 잡아요.';
  let calls = 0;
  AiService.callGemini = async () => { calls++; return OK; };
  W.setWikiMemo({ pages: PAGES, edits: EDITS });
  await AiService.summarizeTask({ ...t0, id: 'wiki-3' }, { now: NOW });
  await AiService.summarizeTask({ ...t0, id: 'wiki-3' }, { now: NOW });
  W.setWikiMemo({ pages: PAGES, edits: [...EDITS, { page_id: 'intro', item_key: 'h:new', block_key: 'us', text: '새로 적은 줄이에요.', edited_at: '2026-10-04T00:00:00Z' }] });
  await AiService.summarizeTask({ ...t0, id: 'wiki-3' }, { now: NOW });
  check('위키가 바뀌면 같은 카드도 요약을 새로 묻는다(바뀌기 전에는 캐시)', calls === 2, `${calls}번`);
  W.setWikiMemo(null);
  delete globalThis.__WIKI;
  AiService.callGemini = async (prompt, sys) => { captured = { prompt, sys }; return ''; };
}

// ── 답이 안 오면 우리가 끊는다 (2026-09-09 · 소스 단정) ─────────────────────
// 상한이 없으면 브라우저 기본 타임아웃(수 분)까지 부르는 화면이 스켈레톤에 굳는다 —
// 본문 검색의 'AI가 찾은 구절' 도막이 실제로 그랬다. 끊은 뒤에는 **다른 실패와 같은
// 안내 문구**를 돌려줘야 부르는 쪽의 isFallbackText가 걸러낸다(안 그러면 그 글이
// 본문·요약에 그대로 들어간다 — 2026-08-28에 겪은 그 함정).
// 되돌리기 검사: signal이나 CALL_TIMEOUT_MS를 지우면 아래 단정이 깨진다.
{
  // 정규식으로 블록을 잡지 않는다 — `${CALL_TIMEOUT_MS}`의 닫는 중괄호가 먼저 걸린다
  const abortAt = src.indexOf("error?.name === 'AbortError'");
  const abortBranch = abortAt < 0 ? '' : src.slice(abortAt, abortAt + 260);
  check('AI 호출에 시간 상한이 있다',
    /const CALL_TIMEOUT_MS = \d+;/.test(src) && /new AbortController\(\)/.test(src)
    && /signal: ctl\.signal/.test(src) && /clearTimeout\(timer\)/.test(src));
  check('시간 초과는 안내 문구로 돌아온다(폴백)', /return MSG\.failed;/.test(abortBranch), abortBranch.trim().slice(0, 80));
  // 화면에 나가는 문구에는 숫자를 쓰지 않는다(§8 — "드라이브가 50초 안에…"를 고친 그 규칙).
  // 초 수는 콘솔에만 남는다.
  const msgBlock = /const MSG = \{([\s\S]*?)\n\};/.exec(src)?.[1] || '';
  check('사유는 콘솔에만 남고 안내 문구에는 숫자가 없다',
    /console\.warn\(/.test(abortBranch) && !/\d/.test(msgBlock), msgBlock.trim().slice(0, 60));
}

console.log(results.join('\n'));
console.log('\n--- 실제로 만들어진 주변 상황 블록 ---\n' + ctx);
process.exit(results.some(r=>r.startsWith('FAIL'))?1:0);
