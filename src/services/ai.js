import { supabase } from './supabaseClient.js';
import { store } from '../store/workspaceStore.js';
import { extractMentions, MENTION_TAIL, localDate } from '../utils.js';
import { rosterIndex, mentionedMembers, personLine, taskScope } from './aiPeople.js';
import { fetchRoster } from './worship.js';
import { dateLabel, subtaskLabel, commentTimeline, plainDashes, isSummaryShape } from './aiText.js';
import { wikiContextFor, heldWikiStamp } from './wikiContext.js';

// ============================================================================
// 6-2. AI Service Layer — /api/ai 서버 프록시 경유 (API 키는 서버에만)
// ----------------------------------------------------------------------------
// **배경 지식의 원본은 `docs/AI.md`다.** 사람·예배 순서·지출 절차가 바뀌면 그 문서와
// 이 파일을 같이 고친다. 여기 있는 상수는 그 문서를 프롬프트 모양으로 옮긴 것이다.
// ============================================================================

// 사람의 팀과 역할은 **DB에서 온다**(profiles.team_id · profile_teams · role_note, 0030).
// 여기에 이름을 적지 않는 이유가 둘이다 —
//   · 표시명으로 매달면 개명할 때 끊긴다(지금 '말감이'는 임재훈으로 바뀔 수 있다),
//   · 이 레포는 공개라서 id로 매달면 교인 uuid가 공개 레포에 남는다.
// 그래서 여기에는 **규칙과 팀 소관만** 둔다.
const ORG_CONTEXT = [
  '[우리 청년부]',
  '- 청년부는 약 55명이다. **워크스페이스 가입자가 청년부 전부가 아니다** — 여기 없는 사람이 더 많다.',
  '- 팀은 일곱이다: 교역자 · 임원진 · 찬양팀 · 워십팀 · 웰컴팀 · 미디어팀 · 엔지니어팀.',
  '  · 찬양팀 — 싱어와 연주(일렉·베이스 등). 콘티와 송폼을 만들고 리허설을 한다.',
  '  · 워십팀 — 앞에서 안무를 하는 팀이다. **찬양팀과 다른 팀이다.** 아직 지원자가 없어 거의 TF로 운영 중이다.',
  '  · 엔지니어팀 — 예배용 PPT를 만들고 조명·사운드를 맡는다. 카운트다운 영상을 트는 것도 이 팀이다.',
  '  · 미디어팀 — 카운트다운 영상과 포스터류를 만든다. 광고 이미지는 만들지 않는다.',
  '  · 웰컴팀 — 명단 정리 · 안내 동선 · 물품 준비 · 당일 접수와 안내.',
  '  · 임원진·교역자 — 기획과 예산 승인, 팀·나무 배분, 진행 점검.',
  // 사용자 결정 2026-09-25 — 두 자리를 섞어 불렀다(A/B에서 예배팀장을 '찬양팀장님'으로)
  '- **예배팀장은 찬양팀장과 다른 자리다.** 예배팀장은 찬양팀·엔지니어팀·워십팀에 걸친 예배 전체를 챙기고, 찬양팀장은 찬양팀을 이끈다.',
  '- 2027년부터 순은 **나무**, 순장은 **숲지기**, 리더순장은 **숲장**, 순원은 **나무**, 순모임은 **나무모임**이라고 부른다. 2026년까지의 기록에 적힌 옛 말은 고치지 마라.',
  '- **나무(옛 순)와 조는 다르다.** 나무는 1년을 가져가는 단위이고 숲지기가 이끈다. 조는 수련회 때만 짜는 단위다(예: 민준조·서진조). 둘을 섞어 쓰지 마라.',
  '- 더다붓 — 작년 "다붓"에서 왔다. "다붓하다"는 매우 가깝게 붙어 있다는 뜻이고, 더다붓은 "더 다붓해지자"는 뜻이다. The다붓으로도 쓴다.',
  // 직함 고르기는 **모델에게 맡기지 않는다**(2026-09-25) — "맥락에 맞는 쪽을 골라라"만 두었을 때
  // 순 일이 아닌데 순장님, 예배팀장을 찬양팀장님으로 불렀다. aiPeople.pickTitle이 골라 "부를 때"에 적는다.
  // 예시 이름은 지은 이름이다(실명을 쓰면 모델이 다른 카드에 그 사람을 끌어온다).
  '호칭 규칙:',
  '- "[이 업무에 관련된 사람]" 목록의 **"부를 때" 글자를 그대로** 써라(예: 한가람 총무님). 직함이 여럿인 사람은 이 업무에 맞는 직함을 이미 골라 두었다 — "순"·"맡은 일" 칸을 보고 직함을 바꾸지 마라.',
  '- 직함 뒤에는 언제나 "님"을 붙인다(총무님 · 부장님 · 전도사님). 교역자를 "교역자님"이라고 부르지 마라 — 목록에 적힌 직함으로 부른다.',
  '- "부를 때"가 "OOO 청년"인 사람은 그대로 "OOO 청년"이다. 직함을 지어 붙이지 마라.',
  '- 이름 옆 "(명단 이름 …)"은 같은 사람의 본명이다. 원문이 그 본명이나 이름 두 글자(예: 한가람 → 가람)로 적었어도 같은 사람으로 보고 "부를 때" 글자로 불러라.',
  '- **그 목록에 없는 이름은 직함을 지어내지 마라.** 기본은 "OOO 청년"이고, 소속 팀을 알 수 있으면 "웰컴팀 OOO 청년"처럼 팀을 앞에 붙여라.',
].join('\n');

// 교회 일정의 리듬. 이게 없으면 AI는 마감일을 그냥 숫자로 본다 — 마감이 일요일이면
// 그건 대개 "예배 당일"이라는 뜻인데 그걸 모르고 "주말까지 여유가 있다"고 말한다.
// 시간은 **대략**이다. 딱딱 지켜지는 것이 아니라 흐름과 구조로만 쓴다(사용자 확인).
const CHURCH_CALENDAR_CONTEXT = [
  '[교회 일정의 기본 리듬]',
  '주일 4부 젊은이 예배 — 13:30 시작 · 3층 본당(은혜샘채플). 청년들은 "3층 본당"으로 부른다.',
  '  11:30~12:30  임원진(리더) 모임 — 광고에서 나눌 내용과 지난주 피드백을 정한다',
  '  13:00~13:20  찬양팀 리허설 (같은 시간에 엔지니어팀이 예배용 PPT·조명·사운드를 점검한다)',
  '  13:20~13:25  예배 담당자들이 기도로 예배를 준비한다',
  '  13:25~13:30  카운트다운 영상 5분 (미디어팀이 만들고 엔지니어팀이 튼다)',
  '  13:30~14:00  찬양     14:00~14:30  설교',
  '  14:30~14:40  적용 찬양 및 봉헌',
  '  14:40~14:50  축복     14:50~15:00  광고',
  '  예배 후 순모임 ~16:30',
  '달마다 달라지는 것:',
  '  · 둘째 주는 성찬 예배다 — 설교 뒤에 성찬(14:30~14:40) → 봉헌 → 축복 → 광고로 흐른다.',
  '    이 주는 순모임을 16:00까지 하고, 그 뒤 월례회를 한다(리더·순장·팀장·교역자·임원진 대상).',
  '  · 마지막 주에는 Q예배(Question 예배)가 있다 — 담당 교역자가 한 달간의 예배를 정리해 준다.',
  '    대신 특별한 2부 순서가 들어갈 때도 있어 고정은 아니다.',
  '주중:',
  '  · 금요 열정 예배 — 금요일 20:00~22:00',
  '  · 찬양팀 연습 — 토요일 13:00~15:00. **보통 토요일에는 이것만 있다.**',
  '    아주 큰 행사가 있을 때에만 그 전날에 준비가 몰린다.',
  '주일 예배를 향한 준비 마감:',
  '  · 찬양 콘티는 그 전주 목요일에 나온다.',
  '  · 그 콘티의 송폼은 전주 금요일까지 나온다.',
  '절기·큰 행사: 설·추석 / 부활절(3~4월) / 여름 수련회(7~8월) / 추수감사절(11월) /',
  '  성탄절(12월) / 송구영신 예배(12월 31일).',
  '달력 관련 규칙:',
  '- 날짜에는 요일이 괄호로 붙어 있다. 정기 예배와 겹치면 "주일 4부 젊은이 예배", "금요 열정 예배"로 불러라.',
  '- 마감이 주일이고 그 업무가 예배에 쓰이는 것이면, 준비는 그 전날까지라는 것을 전제해라.',
  '- **위 목록에 없는 절기나 행사를 지어내지 마라.** 시간은 대략이니 분 단위로 따지지 마라.',
].join('\n');

// 돈이 도는 절차는 **여기에 적지 않는다.** 회계 담당자가 워크스페이스 안에
// ['회계 인수인계' 프로젝트 / '메뉴얼' 업무]로 정리해 두었고 그쪽이 정본이다
// (사용자 결정 2026-08-28 — "굳이 프롬프트로 안 심고"). 프롬프트에 베껴 두면
// 절차가 바뀔 때마다 두 군데가 어긋난다. 실제로 한 번 어긋났다 — 결재를 "두 분"으로
// 적어 두었는데 메뉴얼에는 결재란이 다섯 칸(작성자·회장·부장·지도교역자·교육위원회)이었다.
const BUDGET_CONTEXT = [
  '[돈이 걸린 업무]',
  '- 예산 신청 · 영수증 처리 · 가결산/결산 보고 · 수련회 정산 · 이월 절차는',
  "  워크스페이스의 '회계 인수인계' 프로젝트 안 '메뉴얼' 업무에 정리되어 있다. **그 업무가 정본이다.**",
  '- 결재 순서·제출 기한·환입 기준 같은 것을 **지어내지 마라.** 모르면 그 업무를 확인하라고 안내해라.',
  '- 예산·영수증·정산이 걸린 업무의 "챙길 것"이나 "다음 단계"를 쓸 때는',
  "  \"'회계 인수인계'의 '메뉴얼' 업무에 정리된 절차대로\"처럼 그 자리를 짚어 주면 된다.",
].join('\n');

// 사역 업무의 일반적인 진행 순서. "다음 단계"가 지금 업무를 되풀이하지 않고
// 실제로 이어질 일을 짚게 하는 데 쓴다(예: 콘티 확정 → 송폼·악보 제작 → 연습 → 리허설).
const FLOW_CONTEXT = [
  '[사역별 일반 진행 순서]',
  '- 찬양·워십: 곡 선정 → 콘티 확정 → 송폼 제작 → 파트별 연습 → 전체 연습 → 사운드 체크·리허설 → 본 예배/집회',
  '- 미디어: 컨셉 논의 → 디자인 시안 → 시안 확정 → 제작/인쇄 → 업로드',
  '- 엔지니어: 장비 점검 → PPT 제작 → 세팅 → 사운드/조명 체크 → 리허설 → 당일 운영',
  '- 웰컴: 참가 명단 정리 → 안내 동선 → 물품 준비 → 당일 접수/안내',
  '- 임원진·교역자: 리더 모임 → 기획/예산 승인 → 각 팀/순 배분 → 진행 점검 → 마무리 보고',
].join('\n');

// 문구 톤 — HANDOFF §8이 사람에게 요구하는 것을 AI에게도 그대로 요구한다.
// 요약은 카드에 고정돼 워크스페이스에 남는 글이라, 사람이 쓴 문구와 같은 규칙을 받아야 한다.
// 예전에는 대시 금지 한 줄만 있었다.
const TONE_RULES = [
  '문구 톤(반드시 지켜라):',
  '- 담백하게, 상태를 그대로 말해라. 번역투를 쓰지 마라.',
  '- **누가 누구와 견주는 표현을 절대 쓰지 마라.** "내 것에는 없다"는 곧 "남의 것에는 있다"로 읽힌다.',
  '  이 화면은 같이 사역하는 사람들이 본다.',
  '- 판정하는 말(부하, 과부하, 병목, 지지부진, 뒤처짐)을 쓰지 마라.',
  '- "없어요"로 끝나는 짧은 부정 표현을 피해라(예: "마감 없음" 대신 "마감 미정").',
  '- 문장 안에서 엠 대시(—)나 엔 대시(–)는 절대 쓰지 마라. 필요하면 일반 하이픈(-)을 써라.',
  '- "핵심"이라는 단어는 절대 쓰지 마라.',
].join('\n');

// 대시 표기 규칙 — 엠/엔 대시는 쓰지 않는다(사용자 요청). TONE_RULES에도 들어 있지만,
// 다듬기처럼 톤 전체를 싣지 않는 자리에서도 이 줄만은 붙는다.
export const DASH_RULE = '- 문장 안에서 엠 대시(—)나 엔 대시(–)는 절대 쓰지 마라. 필요하면 일반 하이픈(-)을 써라.';

// ── 날짜 ────────────────────────────────────────────────────────────────────
// 날짜에 요일을 붙인다 — AI가 ISO 문자열만 보고 요일을 맞히지 못한다. 주일이면 둘째 주 성찬 예배·마지막 주
// Q예배를, 마감이 주일이면 '준비는 N일(토)까지'를 코드가 셈해 붙인다(aiText.dateLabel — 모델이 몇째 주인지 셈하다 틀린다).
const withDow = (iso) => dateLabel(iso);
const withDue = (iso) => dateLabel(iso, { due: true });
const DAY_MS = 86400000;
const daysBetween = (fromIso, toIso) =>
  Math.round((new Date(`${toIso}T00:00:00`) - new Date(`${fromIso}T00:00:00`)) / DAY_MS);
// "마감까지 3일 남음" / "마감이 2일 지남" / "마감 당일" — 오늘을 줘야 AI가 급한지 안다.
function duePhrase(dueIso, todayIso) {
  if (!dueIso) return '마감 미정';
  const gap = daysBetween(todayIso, dueIso);
  if (Number.isNaN(gap)) return '';
  if (gap === 0) return '마감 당일';
  return gap > 0 ? `마감까지 ${gap}일 남음` : `마감이 ${-gap}일 지남`;
}

// ── 한 줄 표기 ──────────────────────────────────────────────────────────────
// 상시(0075 · 순번표·양식처럼 마감 없이 계속 쓰는 업무)는 '일정 없음'·'마감 미정'으로 싣지 않는다 —
// 그렇게 실으면 모델이 "마감을 정하라"고 챙길 것에 넣는다.
const fmtTask = (t) => [
  t.title,
  t.status,
  t.teams?.length ? t.teams.join('·') : '팀 미지정',
  t.assignees?.length ? t.assignees.join(', ') : '담당자 미지정',
  [t.startDate && withDow(t.startDate), t.dueDate && withDue(t.dueDate)].filter(Boolean).join('~') || (t.status === '상시' ? '마감 없이 계속' : '일정 없음'),
].join(' | ');

const NEARBY_LIMIT = 12;        // 같은 프로젝트
const OTHER_ACTIVE_LIMIT = 8;   // 다른 프로젝트에서 지금 돌아가는 일
const ARCHIVE_LIMIT = 6;        // 같은 팀이 예전에 끝낸 일
const EXCERPT_FILES = 3;        // 발췌를 실을 첨부 개수
const EXCERPT_TOTAL = 3000;     // 발췌 합계 글자 상한

// ── 명단 한 벌(순·연도 직분·명단 이름) ─────────────────────────────────────
// 스토어의 members에는 role_note·팀만 있다. 순 자리(TT순 순장)·연도 직분·표시명↔명단 이름
// (꽃님/강꽃님)은 명단 쪽이라 **처음 AI를 부를 때 한 번 읽고 10분 쥐고 있는다**
// (worship.fetchRoster — 주보 상세가 쓰는 그 한 벌 · 왕복 둘). 그 뒤 요약·다듬기는 네트워크 0이다.
// 못 읽으면(3초 · 권한 · 게스트) 멈추지 않고 가입자 정보만으로 부른다 — 순 칸은 팀의
// 순장·순원에서, 이름 찾기는 표시명에서 온다. worship.js는 정적으로 부른다 — 이미 메인 번들에 있어
// 동적 import는 칸을 못 나누고 빌드 경고만 남긴다. 노드 검사(tests/aictx)는 그 import 줄을 가짜로 바꾼다.
const ROSTER_TTL_MS = 10 * 60 * 1000;
const ROSTER_WAIT_MS = 3000;
let rosterMemo = null;                        // { at, value }
// 검사·A/B 도구가 명단을 직접 쥐여 주는 손잡이이기도 하다
export const setAiRoster = (value, at = Date.now()) => { rosterMemo = value ? { at, value } : null; };
const heldRoster = () => rosterMemo?.value || null;
async function loadAiRoster(now = Date.now()) {
  if (!supabase) return heldRoster();
  if (rosterMemo && now - rosterMemo.at < ROSTER_TTL_MS) return rosterMemo.value;
  let timer;
  try {
    const year = Number(localDate(new Date(now)).slice(0, 4));
    const value = await Promise.race([
      fetchRoster(year),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('명단 조회 시간 초과')), ROSTER_WAIT_MS); }),
    ]);
    setAiRoster(value, now);
  } catch (e) {
    console.warn('[ai] 명단을 받지 못해 가입자 정보만으로 부른다:', e?.message || e);
  } finally {
    clearTimeout(timer);
  }
  return heldRoster();
}

// 이 업무에 **실제로 등장하는 사람만** 고른다. 조직표 전체를 매번 싣지 않는다
// (사용자 결정 — 가입자가 14명에서 140명이 돼도 프롬프트가 커지지 않는다).
// 등장의 정의: 담당자 · 선행/후행 업무의 담당자 · 본문과 댓글에서 @로 불린 사람 ·
// **글에 이름으로 나온 가입자**(2026-09-25 · 결정 13 — '### 이름 두 글자'·'OO순'·명단 이름처럼 @ 없이 적힌 사람.
// 찾는 규칙은 aiPeople.mentionedMembers). `text`를 주면(다듬기의 초안) 그 글에서 찾고,
// 안 주면 제목·본문에서 찾는다. 가입자만 싣는다 — 명단에만 있는 사람은 부를 멘션이 없다.
// 한 줄 모양·직함 고르기는 aiPeople.personLine·pickTitle이다(결정 1·3·9).
export function peopleContext(task, related, { withMention = false, text = null } = {}) {
  const members = store.getState().members || [];
  if (!members.length) return '';            // 게스트 모드에는 사람 목록이 없다
  const index = rosterIndex(heldRoster(), members);
  const names = new Set();
  const add = (arr) => (arr || []).forEach(n => n && names.add(n));
  add(task.assignees);
  (related || []).forEach(t => add(t.assignees));
  const said = [task.content || '', text || '', ...(task.comments || []).map(c => c?.text || '')].join('\n');
  extractMentions(said).forEach(n => names.add(n));
  const body = text ?? `${task.title || ''}\n${task.content || ''}`;
  mentionedMembers(body, members, index).forEach(n => names.add(n));
  const picked = members.filter(m => names.has(m.name));
  if (!picked.length) return '';
  const scope = taskScope(task, body);
  return [
    '[이 업무에 관련된 사람]',
    ...picked.map(m => personLine(m, { info: index.get(m.name), scope, withMention })),
  ].join('\n');
}

// AI가 쓴 멘션을 검사한다. 멘션은 표시명 **정확 일치**로만 사람을 찾으므로
// (cloudSync.resolveMentionRecipients), 표시명이 아닌 이름에 @를 붙이면 그 멘션은
// 아무에게도 안 가고 본문에 죽은 채로 남는다. 안 맞는 것은 @를 떼어 평범한 이름으로
// 되돌린다 — 개명 직후처럼 표시명과 실제 이름이 어긋나는 때에 걸린다.
export function sanitizeMentions(text, knownNames) {
  const known = new Set(knownNames || (store.getState().members || []).map(m => m.name));
  return String(text || '').replace(/@([^\s@]+)/g, (whole, token) => {
    const tail = (token.match(MENTION_TAIL) || [''])[0];
    const name = tail ? token.slice(0, token.length - tail.length) : token;
    return known.has(name) ? whole : `${name}${tail}`;
  });
}

// AI가 쓴 `[[업무:제목]]` 표시를 **앱 안에서 열리는 링크**로 바꾼다.
// 모델에게 uuid를 쓰게 하면 지어내서 죽은 링크가 된다 — 그래서 표시만 쓰게 하고
// 여기서 **제목 정확 일치**로 id를 찾는다(멘션이 표시명 정확 일치로만 사람을 찾는
// sanitizeMentions·resolveMentionRecipients와 같은 철학이다). 못 찾으면 표시를 벗겨
// 그냥 글자로 둔다 — 본문에 `[[…]]`가 남으면 그것이 곧 죽은 표시다.
//
// 주소를 **절대 주소**로 만드는 이유: 저장 형식의 링크 문법(markdown.js MD_LINK_RE)이
// `http(s)`로 시작하는 주소만 받는다. `/?p=…`로 적으면 링크가 아니라 글자 그대로 남는다.
// 같은 origin이면 RichText가 `_blank`를 떼고 앱 안에서 그 업무 창을 연다(App이 연다).
//
// **`업무:` 접두는 있어도 없어도 받는다.** 프롬프트는 `[[업무:제목]]`으로 쓰라고 하지만
// 실제 Gemini가 `[[5차 피드백 개선]]`처럼 접두를 빼고 썼고, 접두 필수 정규식은 그걸
// 통째로 무시해서 **본문에 `[[…]]`가 생짜로 남았다**(사용자 지적 2026-08-30 — 라이브).
// `[[…]]`는 우리 표시 문법이라 본문에 정당하게 나올 일이 없으니 전부 소비한다 —
// 제목이 맞으면 링크, 아니면 괄호를 벗겨 글자로. 어느 쪽이든 `[[`는 안 남는다.
const TASK_MARK_RE = /\[\[\s*(?:업무\s*:\s*)?([^\]\n]+?)\s*\]\]/g;
const appOrigin = () => (typeof window !== 'undefined' && window.location?.origin) || '';

// **파일 이름은 링크로 만들지 않는다**(2026-08-30 · 라이브에서 다듬기가
// `2026 하계 수련회-3.xlsx`라는 대목에 업무 링크를 걸었다). 첨부 이름은 프롬프트에
// 그대로 실리므로 모델이 그걸 "다른 업무"로 착각해 표시를 감쌀 수 있고, 마침 그
// 이름과 똑같은 제목의 업무가 있으면 엉뚱한 곳으로 가는 링크가 된다. 이 워크스페이스에서
// 파일명이 제목인 업무는 링크로 열어 볼 값이 없다 — 프롬프트에서 한 겹(표시를 붙이지
// 말라), 여기서 한 겹 막는다.
const FILE_TITLE_RE = /\.[a-z0-9]{2,5}$/i;

// 딥링크 주소 — App.jsx가 읽는 `?p=<projectId>&t=<taskId>` 그대로다
function taskDeepLink(task, origin = appOrigin()) {
  if (!task?.id || !task?.projectId) return '';
  return `${origin}/?p=${encodeURIComponent(task.projectId)}&t=${encodeURIComponent(task.id)}`;
}

export function resolveTaskLinks(text, task = null, { origin = appOrigin() } = {}) {
  const s = store.getState();
  const byId = s.tasks?.byId || {};
  const all = (s.tasks?.allIds || Object.keys(byId)).map(id => byId[id]).filter(Boolean);
  // 같은 프로젝트를 먼저 본다 — 제목이 같은 업무가 둘이면 지금 보고 있는 쪽이 맞다
  const pool = task?.projectId
    ? [...all.filter(t => t.projectId === task.projectId), ...all.filter(t => t.projectId !== task.projectId)]
    : all;
  return String(text || '').replace(TASK_MARK_RE, (whole, rawTitle) => {
    const title = rawTitle.trim();
    // 자기 자신을 가리키는 링크는 뜻이 없다(이미 그 업무를 보고 있다) → 글자로 둔다.
    // 제목에 대괄호가 있으면 `[제목](주소)` 문법을 만들 수 없다 → 그것도 글자로.
    if (/[[\]]/.test(title)) return title;
    // 파일 확장자로 끝나면 제목이 맞더라도 글자로 둔다(위 FILE_TITLE_RE 주석)
    if (FILE_TITLE_RE.test(title)) return title;
    const found = pool.find(t => String(t.title || '').trim() === title);
    if (!found || found.id === task?.id) return title;
    const href = taskDeepLink(found, origin);
    return /^https?:\/\//.test(href) ? `[${title}](${href})` : title;
  });
}

export function buildTaskContext(task, now = new Date()) {
  // 로컬 기준 YYYY-MM-DD(utils.localDate). toISOString()은 UTC라 한국 시간 오전 9시 이전에 어제가 된다.
  const today = localDate(now);
  const s = store.getState();
  const project = s.projects.byId[task.projectId];
  const byId = s.tasks.byId;
  const all = (s.tasks.allIds || []).map(id => byId[id]).filter(Boolean);
  const siblings = all.filter(t => t.projectId === task.projectId && t.id !== task.id);
  // 같은 팀을 공유하는 업무가 조율 상대일 확률이 높다 → 그걸 먼저, 나머지는 일정 순
  const myTeams = new Set(task.teams || []);
  const sharesTeam = (t) => (t.teams || []).some(x => myTeams.has(x));
  const shared = siblings.filter(sharesTeam);
  const rest = siblings.filter(t => !shared.includes(t));
  const byDate = (a, b) => String(a.dueDate || a.startDate || '9999').localeCompare(String(b.dueDate || b.startDate || '9999'));
  const picked = [...shared.sort(byDate), ...rest.sort(byDate)].slice(0, NEARBY_LIMIT);

  // 선후관계(§4.9)가 날짜 추측보다 정확한 "다음 단계"다 —
  //  · 선행: 이 업무가 기다리는 업무(끝나야 시작할 수 있다)
  //  · 후행: 이 업무를 기다리는 업무(이 업무가 끝나면 저기로 넘어간다)
  const depTasks = (task.dependsOn || []).map(id => byId[id]).filter(Boolean);
  const blockedBy = siblings.filter(t => (t.dependsOn || []).includes(task.id));
  // 후행이 없을 때만 날짜로 짐작한다(예전 방식) — 연결이 있으면 그쪽이 답이다
  const after = !blockedBy.length && task.dueDate
    ? picked.filter(t => String(t.dueDate || t.startDate || '') > task.dueDate).map(t => t.title)
    : [];

  // 다른 프로젝트 — 재료는 listAllCards가 이미 스토어에 다 올려 두었다(네트워크 0).
  //  ⓐ 지금 돌아가는 일: 다른 프로젝트의 미완료 업무. 팀이 겹치는 것을 앞에 둔다.
  //  ⓑ 아카이브: 같은 팀이 **예전에 끝낸** 업무. "작년엔 이 시점에 뭘 했나"가 여기서 온다.
  // 누가 보나가 좁혀진 프로젝트(리더만 · 고른 사람만 — visibility.isRestricted와 같은 값)는 다른 프로젝트 재료에서 뺀다 — 마스터가 고정한
  //  요약은 그 업무를 보는 모두에게 보이는데, 그 안에 좁힌 프로젝트의 업무 제목·담당자가 섞여 들어갔다(감사 2026-10-23)
  const others = all.filter(t => t.projectId !== task.projectId && !['leaders', 'custom'].includes(s.projects.byId[t.projectId]?.visibility));
  const projName = (t) => s.projects.byId[t.projectId]?.title || s.projects.byId[t.projectId]?.name || '다른 프로젝트';
  //  **팀이 겹치는 것만** 싣는다 — 예전에는 겹치는 것이 모자라면 남의 팀 일로 여덟 칸을 채웠고, 모델이 그걸
  //  이 업무의 다음 단계로 끌어왔다. 겹치는 것이 없으면 도막 자체가 없다.
  const otherActive = others.filter(t => t.status !== '완료' && sharesTeam(t)).sort(byDate).slice(0, OTHER_ACTIVE_LIMIT);
  const archive = others
    .filter(t => t.status === '완료' && sharesTeam(t))
    .sort((a, b) => String(b.dueDate || b.startDate || '').localeCompare(String(a.dueDate || a.startDate || '')))
    .slice(0, ARCHIVE_LIMIT);

  // 첨부는 이름과 발췌 — "포스터_시안2.png"가 있으면 시안 단계라는 뜻이고,
  // 문서라면 안에 든 글이 더 정확하다(files.text_excerpt, 0030). 백필한 사진에는 Gemini
  // 캡션([사진] 접두)이 있다 · 새로 올리는 사진에는 캡션이 생기지 않는다
  // (scripts/backfill_attachments.mjs).
  // 클라우드에서 목록을 아직 안 받았으면 개수(fileCount)라도 준다.
  const atts = (task.attachments || []).map(a => (typeof a === 'string' ? { name: a } : a)).filter(a => a?.name);
  const fileLine = atts.length
    ? `- 첨부 파일 ${atts.length}개: ${atts.slice(0, 10).map(a => a.name).join(', ')}${atts.length > 10 ? ' 외' : ''}`
    : (task.fileCount ? `- 첨부 파일 ${task.fileCount}개(이름 미확인)` : '');
  // 첨부 행은 DB 모양 그대로 스토어에 들어간다(snake_case) — 화면·미리보기가 그렇게 읽는다
  // **문서 발췌를 먼저, 사진 캡션은 뒤에** 싣는다. 올린 차례대로 앞 3개를 고르면 사진이 많은
  // 업무에서 캡션이 결산·기획 문서의 글을 밀어냈다(라이브: 캡션 236건 · 문서 20건 · 2026-09-24).
  // 같은 갈래 안에서는 원래 차례 그대로다(sort는 안정적이다). 상한(3개·3000자)은 그대로.
  const isCaption = (a) => String(a.text_excerpt).startsWith('[사진]');
  let budget = EXCERPT_TOTAL;
  const excerpts = atts
    .filter(a => a.text_excerpt)
    .sort((a, b) => Number(isCaption(a)) - Number(isCaption(b)))
    .slice(0, EXCERPT_FILES)
    .map(a => {
      if (budget <= 0) return '';
      const body = String(a.text_excerpt).slice(0, budget);
      budget -= body.length;
      return `  · ${a.name}: ${body}`;
    })
    .filter(Boolean);

  // 하위 업무 — 끝난 것과 남은 것을 갈라서 준다. 남은 것만 주면 AI가 이미 끝낸 일을
  // 다시 "챙길 것"으로 올린다(사용자 요청 2026-08-28).
  const subs = task.subtasks || [];
  // 하위 업무 항목의 키는 **title**이다({ id, title, done } — SubtaskList가 만드는 모양
  // 그대로 cards.subtasks jsonb에 들어간다). 여기가 .text로 읽는 바람에 클라우드
  // 카드에서는 남은 것도 끝낸 것도 **항상 빈 목록**이 되어, 4/5 카드의 프롬프트에
  // "남은 하위 업무: 없음(전부 완료)"가 실렸다 — 모델이 아니라 이 한 글자가
  // "모두 완료했어요" 요약의 진짜 원인이었다(사용자가 세 번 재현해 준 그 증상).
  // 검사 픽스처도 text로 만들어서 못 잡았다 — 픽스처는 실제 모양을 베껴야 한다.
  // 청년별 담당 업무에서 내린 하위 업무는 담당(assignee)·기한(due)도 들고 있다(modals.jsx ActionItems) — 같이 싣는다.
  const subDone = subs.filter(x => x.done && x.title).map(subtaskLabel);
  const subLeft = subs.filter(x => !x.done && x.title).map(subtaskLabel);
  // 남은 것을 **먼저, 제 줄로** 준다. 한 줄에 '끝낸 것 · 남은 것'으로 붙였더니
  // 라이브에서 모델이 둘을 섞어 이미 끝낸 항목을 "마무리해야 해요"로 올렸다
  // (사용자 신고 2026-08-29 — 4/5 완료 카드에서 완료된 연결 지도·파일 이관을 챙기라고 함).
  // 남은 하위 업무가 **없을 때도** 챙길 것의 재료를 가리킨다(2026-09-25 · 결정 11). 예전에는
  // '없음(전부 완료)'이라고만 적거나(다 끝났을 때) 아무 줄도 없어서(안 나눴을 때), 모델이
  // "현재 남은 하위 업무는 없어요"를 챙길 것 자리에 그대로 썼다 — §8이 가장 싫어하는 모양이다.
  const subLine = subs.length
    ? [`- 하위 업무 ${subDone.length}/${subs.length} 완료`,
       subLeft.length
         ? `- 남은 하위 업무(챙길 것은 이것뿐이다): ${subLeft.slice(0, 8).join(', ')}`
         : '- 하위 업무는 모두 끝났다(챙길 것은 상세 내용·댓글에서 아직 안 끝난 일이나 마무리로 확인할 것을 골라라)',
       subDone.length ? `- 이미 끝낸 하위 업무(끝났다 — 챙기라고 말하지 마라): ${subDone.slice(0, 8).join(', ')}` : '']
        .filter(Boolean).join('\n')
    : '- 하위 업무는 아직 나누지 않았다(챙길 것은 상세 내용·댓글에서 아직 안 된 일을 골라라)';

  // 프로젝트 진척 — 제목만 주면 이 업무가 프로젝트의 어디쯤인지 AI가 모른다
  const inProject = siblings.length + 1;
  const doneInProject = siblings.filter(t => t.status === '완료').length + (task.status === '완료' ? 1 : 0);
  const projLine = project
    ? `- 소속 프로젝트: ${project.title || project.name} (업무 ${doneInProject}/${inProject} 완료)`
    : '';

  return [
    `[오늘] ${withDow(today)}`,
    '',
    '[지금 이 업무의 주변 상황]',
    projLine,
    `- 이 업무: ${fmtTask(task)} | ${task.status === '상시' ? '상시 업무라 마감이 없다' : duePhrase(task.dueDate, today)}`,
    subLine,
    fileLine,
    excerpts.length ? ['- 첨부 파일 안의 글(앞부분만):', ...excerpts].join('\n') : '',
    depTasks.length ? `- 이 업무의 선행 업무(먼저 끝나야 함): ${depTasks.map(t => `${t.title}(${t.status})`).join(', ')}` : '',
    blockedBy.length ? `- 이 업무를 기다리는 후행 업무: ${blockedBy.map(t => `${t.title}(${t.teams?.join('·') || '팀 미지정'} · ${t.assignees?.join(', ') || '담당자 미지정'})`).join(', ')}` : '',
    '- 같은 프로젝트의 다른 업무 (제목 | 상태 | 담당 팀 | 담당자 | 일정):',
    picked.length ? picked.map(t => `  · ${fmtTask(t)}${(t.dependsOn || []).includes(task.id) ? ' | ★이 업무를 기다림' : ''}`).join('\n') : '  · (없음)',
    after.length ? `- 이 업무 마감 이후에 놓인 업무: ${after.join(', ')}` : '',
    otherActive.length
      ? ['', '[다른 프로젝트에서 지금 돌아가는 일]', ...otherActive.map(t => `  · ${projName(t)} / ${fmtTask(t)}`)].join('\n')
      : '',
    archive.length
      ? ['', '[같은 팀이 예전에 끝낸 업무 — 그때 어떻게 했는지 참고하라]',
         ...archive.map(t => `  · ${projName(t)} / ${fmtTask(t)}`)].join('\n')
      : '',
  ].filter(Boolean).join('\n');
}

// 호출이 안 된 경우 화면에 그대로 보여주는 안내 문구. 상수로 둔 이유는 요약 캐시가
// "이건 모델 답이 아니다"를 알아야 하기 때문이다 — 안내 문구를 캐시에 넣으면
// 로그인한 뒤에도 계속 "로그인 후 사용할 수 있어요"가 나온다.
const MSG = {
  needLogin: 'AI 기능은 로그인 후 사용할 수 있어요.',
  needDeploy: 'AI 기능은 배포된 앱에서만 쓸 수 있어요.',
  needKey: 'AI 기능이 아직 준비되지 않았어요. 관리자에게 알려주세요.',
  failed: 'AI 답을 받지 못했어요. 잠시 후 다시 시도해주세요.',
  offline: 'AI에 묻지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.',
};
const FALLBACKS = new Set(Object.values(MSG));
// **답이 영영 안 올 수 있다 — 끊는 자리를 우리가 정한다.** 브라우저 기본 타임아웃은
// 수 분이라 그동안 부르는 화면이 스켈레톤에 굳어 있었다(본문 검색의 'AI가 찾은 구절'
// 도막이 실제로 그랬다). 실패한 것과 기다리는 것이 화면에서 구분되지 않는 상태다.
// 상한을 넘기면 **다른 실패와 같은 안내 문구**를 돌려준다 — 쓰는 사람에게 초 단위는
// 아무 소용이 없고 무엇이 막혔는지만 알면 된다(§8). 사유는 콘솔에만 남긴다.
// 25초로 잡은 이유: 배 여는 프롬프트(본문 전문이 실리는 순모임 가이드)가 실측 10초대다.
const CALL_TIMEOUT_MS = 25000;
// **부르는 쪽이 반드시 이걸로 걸러야 한다.** 안내 문구도 truthy한 문자열이라, 그냥
// 받아서 본문에 넣으면 쓰던 글이 "AI 기능은 로그인 후…" 한 줄로 갈아치워진다.
// 다듬기에서 실제로 그랬다(2026-08-28에 고쳤다).
export const isFallbackText = (text) => FALLBACKS.has(text);

// AI를 물어볼 수 있는 자리인가(= 로그인이 가능한 빌드인가). 게스트 모드에는
// supabase 클라이언트 자체가 없어 callGemini가 곧바로 안내 문구를 돌려준다 —
// **묻기 전에** 이걸로 갈라야 화면에 기다리는 자리(스켈레톤)가 한 번도 안 뜬다
// (본문 검색의 'AI가 찾은 구절' 칸이 그렇다 · components/wordBible.jsx).
export const aiEnabled = () => !!supabase;

// 요약 캐시 — 같은 카드를 다시 열거나 요약을 두 번 누르면 그대로 돌려준다.
// 예전에는 사람 열 명이 같은 카드를 열면 열 번 과금됐다. 키에 updatedAt을 넣어서
// 카드가 바뀌면 자동으로 무효가 된다.
// ponytail: 탭을 닫으면 사라지는 메모리 캐시다. 사람들 사이에 공유하려면 카드에
// 저장해야 하고, 그건 '이 요약 고정' 버튼이 하는 일이다(저장은 옵트인).
const summaryCache = new Map();
// 키에 하위 업무 체크 상태도 넣는다 — updatedAt은 서버 왕복이 돌아와야 바뀌어서,
// 체크하고 곧바로 다시 요약을 누르면 체크 전 요약이 캐시에서 나왔다. 요약이
// 끝낸 것/남은 것을 갈라 말하는 이상 체크 하나가 답을 바꾼다(사용자 강조 2026-08-29).
const subsFingerprint = (task) => (task.subtasks || []).map(x => (x.done ? '1' : '0')).join('');
// 댓글 수·마지막 댓글 id도 넣는다 — 댓글은 카드의 updatedAt을 바꾸지 않아서 새 댓글이 달려도 옛 요약이 나왔다.
// 오늘 날짜도 넣는다 — 요약이 '마감까지 N일'을 말하므로 날이 바뀌면 답이 바뀐다.
const commentsFingerprint = (task) => { const c = task.comments || []; return `${c.length}:${c[c.length - 1]?.id || ''}`; };
// 위키의 마지막 고친 때도 넣는다(17차) — 마스터가 위키를 고치면 같은 카드라도 요약이 새 맥락으로 다시 나온다.
const summaryKey = (task, now = new Date()) =>
  `${task.id || 'new'}:${task.updatedAt || ''}:${subsFingerprint(task)}:${commentsFingerprint(task)}:${localDate(now)}:${heldWikiStamp()}`;

// 위키에서 맥락을 고를 물음(services/wikiContext.js) — 업무 제목 · 본문 앞(다듬기면 초안) · 팀 · 프로젝트 이름.
// 그 업무의 팀 소개 줄을 맨 앞에 두고, 그 업무 자신의 위키 블록(c:<id>)은 되먹이지 않는다.
function taskWiki(task, text = null) {
  const project = task ? store.getState().projects?.byId?.[task.projectId] : null;
  const query = [task?.title, String(text ?? task?.content ?? '').slice(0, 600), (task?.teams || []).join(' '), project?.title].filter(Boolean).join(' ');
  return wikiContextFor(query, { teams: task?.teams || [], exclude: task?.id ? [`c:${task.id}`] : [] });
}

export const AiService = {
  callGemini: async (prompt, systemInstruction = "") => {
    // 게스트 모드(수파베이스 미설정) → 로그인 안내
    if (!supabase) return MSG.needLogin;
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) return MSG.needLogin;

    // 상한은 몸통을 읽는 것까지 덮는다 — 헤더만 오고 본문이 안 오는 갈래도 있다
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt, systemInstruction }),
        signal: ctl.signal,
      });
      // 로컬 vite dev에는 서버 함수가 없어 404 → 안내
      if (response.status === 404) return MSG.needDeploy;
      if (response.status === 501) return MSG.needKey;
      if (!response.ok) {
        console.error("AI 프록시 오류:", response.status, await response.text().catch(() => ''));
        return MSG.failed;
      }
      const result = await response.json();
      return result.text || "";
    } catch (error) {
      // **시간 초과를 '배포 환경이 아니다'로 적으면 화면이 거짓말한다** — 배포에서
      // 느렸을 뿐인데 "로컬은 vercel dev가 필요해요"가 뜬다. 갈래를 나눈다.
      if (error?.name === 'AbortError') {
        console.warn(`AI 응답이 ${CALL_TIMEOUT_MS}ms 안에 오지 않아 끊었습니다.`);
        return MSG.failed;
      }
      // 배포에서도 네트워크가 끊기면 여기로 온다 — '배포 환경이 아니다'가 아니라 연결 문제로 말한다
      console.error("AI 요청 실패:", error);
      return MSG.offline;
    } finally {
      clearTimeout(timer);
    }
  },
  // 캐시를 비우는 손잡이 — 카드를 저장한 뒤처럼 강제로 다시 만들어야 할 때
  clearSummaryCache: () => summaryCache.clear(),

  // now는 검사가 날짜를 바꿔 보려는 손잡이다(화면은 넘기지 않는다)
  summarizeTask: async (task, { now = new Date() } = {}) => {
    const cached = summaryCache.get(summaryKey(task, now));
    if (cached) return cached;
    // 명단과 위키는 10분에 한 번만 읽는다(ROSTER_TTL_MS · wikiContext) — 캐시에 걸리면 여기까지 오지 않는다. 위키는 1.5초에 끊는다.
    const [, wikiCtx] = await Promise.all([loadAiRoster(), taskWiki(task)]);
    const commentsText = commentTimeline(task.comments);
    const meta = [
      task.assignees?.length ? `담당자: ${task.assignees.join(', ')}` : '',
      task.dueDate ? `마감일: ${task.dueDate}` : '',
    ].filter(Boolean).join(' · ');
    // 부를 사람 = 선행 업무 담당 + **후행 업무 담당**(buildTaskContext의 blockedBy와 같은 셈 — 다음 단계가 그 사람을 부른다)
    //  + 하위 업무 담당(하위 업무 줄에 '담당 OOO'가 실린다)
    const st = store.getState();
    const allTasks = (st.tasks.allIds || []).map(id => st.tasks.byId[id]).filter(Boolean);
    const related = [
      ...(task.dependsOn || []).map(id => st.tasks.byId[id]).filter(Boolean),
      ...allTasks.filter(t => t.projectId === task.projectId && t.id !== task.id && (t.dependsOn || []).includes(task.id)),
      { assignees: (task.subtasks || []).flatMap(x => String(x?.assignee || '').split(',').map(n => n.trim()).filter(Boolean)) },
    ];
    const prompt = [
      `업무 제목: ${task.title}`,
      `상세 내용: ${task.content || '(없음)'}`,
      meta && `[정보] ${meta}`,
      `\n[댓글 타임라인]\n${commentsText || '(댓글 없음)'}`,
      '',
      buildTaskContext(task, now),
      '',
      // 위키 맥락(마스터가 확인한 글 · services/wikiContext.js) — 못 읽었거나 고를 줄이 없으면 이 도막이 없고 상수만으로 돈다
      wikiCtx,
      peopleContext(task, related),
      '\n위 업무를 아래 형식에 맞춰 요약해줘.',
    ].filter(Boolean).join('\n');
    const sysPrompt = [
      '너는 더다붓(교회 청년부) 워크스페이스의 요약 도우미야. 팀원들이 읽자마자 바로 움직일 수 있게 요약해.',
      '',
      '출력 형식(정확히 이 3줄, 다른 말 붙이지 마):',
      '1. **현황** - 한 문장',
      '2. **챙길 것** - 한 문장',
      '3. **다음 단계** - 한 문장',
      '',
      '규칙:',
      '- 라벨과 문장 사이는 일반 하이픈 하나("- ")로만 구분해라.',
      '- 각 줄은 딱 한 문장, 존댓말 간결체(~해요/~예요체).',
      '- 예배·전도·수련회·양육 같은 사역 맥락과 용어를 자연스럽게 살려라.',
      '- 내용이 빈약하면 지어내지 말고 있는 것만 담백하게 적어라.',
      '- "챙길 것"에는 **"남은 하위 업무" 줄이 있으면 그 줄에 적힌 것만** 써라. "이미 끝낸 하위 업무" 줄의 항목을 챙기라거나 마무리하라고 쓰면 그 요약은 틀린 것이다.',
      '  남은 하위 업무가 없으면(안 나눴거나 다 끝났으면) **상세 내용과 댓글에서 아직 안 끝난 일**을 골라 써라.',
      '  본문에도 남은 일이 보이지 않으면 마무리로 확인할 것(공유 · 정리 · 인수인계)을 써라.',
      '  **하위 업무가 없다고만 적고 끝내지 마라.** 챙길 것 줄은 언제나 할 일 하나를 말한다.',
      '  첨부 파일 이름이나 그 안의 글이 단계를 알려주면(예: 시안, 견적서, 최종본) 그 단계에 맞게 말해라.',
      '- 사람을 부를 때 @를 붙이지 마라. 요약에서는 이름과 직함으로만 부른다.',
      '',
      TONE_RULES,
      '',
      '"다음 단계" 규칙 (가장 중요):',
      '- 이 업무가 끝난 뒤 이어질 행동을 써라. 이 업무를 마감일까지 끝내라는 말은 절대 쓰지 마라',
      '  (예: 콘티 확정 업무에서 "마감일까지 콘티를 확정해 주세요"는 틀린 답이다).',
      '- 1순위: "이 업무를 기다리는 후행 업무"가 있으면 그 업무를 지목하고, 그 담당 팀·담당자를 함께 불러라',
      '  (선후관계는 팀원이 직접 연결한 것이라 날짜 추측보다 정확하다).',
      '- 2순위: 후행 연결이 없으면 "이 업무 마감 이후에 놓인 업무"를 지목하고, 그 담당 팀·담당자를 함께 불러라.',
      '- 3순위: 이어질 업무가 목록에 없으면 사역별 진행 순서에서 바로 다음 단계 하나만 제안해라',
      '  (예: 콘티 확정 → 악보·송폼 제작이나 파트별 연습 일정 잡기).',
      '- 담당 팀이 둘 이상이면 팀 사이에 무엇을 넘겨주고 받아야 하는지 한 마디로 적어라',
      '  (예: 찬양팀이 확정한 콘티를 엔지니어팀에 넘겨 사운드 세팅을 준비해요).',
      '- 이 업무가 이미 완료 상태면 다음 단계는 후속 업무나 인수인계로 써라.',
      '- "같은 팀이 예전에 끝낸 업무"가 주어지면 그때의 순서를 참고해라. 다만 그 업무를 지금 할 일처럼 쓰지는 마라.',
      '',
      FLOW_CONTEXT,
      '',
      CHURCH_CALENDAR_CONTEXT,
      '',
      BUDGET_CONTEXT,
      '',
      ORG_CONTEXT,
    ].join('\n');
    const raw = await AiService.callGemini(prompt, sysPrompt);
    if (FALLBACKS.has(raw)) return raw;
    const text = plainDashes(raw);
    // 안내 문구는 캐시에 넣지 않는다 — 로그인하거나 배포된 뒤에도 계속 그 문구가 나온다.
    // 3줄 모양이 아닌 답도 넣지 않는다 — 보여는 주되, 다시 누르면 새로 묻는다.
    // 열쇠는 위키를 읽은 **뒤에** 다시 셈한다(처음 부를 때는 쥔 위키가 없어 고친 때가 비어 있었다)
    if (text && isSummaryShape(text)) summaryCache.set(summaryKey(task, now), text);
    return text;
  },
  // task를 넘기면 주변 상황(같은 프로젝트 업무·팀·담당자)을 배경 지식으로 함께 준다.
  // 내용을 늘리라는 뜻이 아니라, 사람·팀 이름을 맞게 부르고 엉뚱한 다음 단계를 만들지 않게 하려는 것.
  polishText: async (text, task = null) => {
    const [, wikiCtx] = await Promise.all([task ? loadAiRoster() : null, taskWiki(task, text)]);
    const prompt = [
      '아래는 팀원이 카드에 쓴 초안이야. 더다붓 카드 본문 형식으로 다듬어줘. 내용·의도·수량·링크·메모는 하나도 빼지 마.',
      '',
      '---예시 1 (대충 쓴 짧은 메모)---',
      'before:',
      '수련회 조편성 아직 안됨 인원 42명 리더 5명 방배정도 해야하고 버스는 25인승 2대 예약함 김집사님한테 견적 받기',
      'after:',
      '### 수련회 준비 현황',
      '- 참가 인원 **42명**, 리더 **5명**',
      '- 버스: 25인승 **2대** 예약 완료',
      '',
      '### 남은 일',
      '- ==조 편성== (아직 정하지 못했어요)',
      '- 방 배정',
      '- 김집사님께 견적 받기',
      '',
      // 링크 이름은 **원문의 낱말**(간식·포장지)과 주소의 쇼핑몰뿐이다 — 예전 예시는 '초코파이 대용량'처럼 원문에 없는
      // 상품명을 지어 붙였고, 그 예시가 "지어내지 마라"보다 세게 먹는다(예시는 베껴진다 · docs/AI.md §1).
      '---예시 2 (쇼핑 링크 나열)---',
      'before:',
      '간식 이거 https://smartstore.naver.com/main/products/1234567?query=abc 20봉지 그리고 포장지 https://www.coupang.com/vp/products/999?itemId=88 이건 50장',
      'after:',
      '### 간식',
      '- [간식_네이버](https://smartstore.naver.com/main/products/1234567?query=abc) **20봉지**',
      '',
      '### 포장지',
      '- [포장지_쿠팡](https://www.coupang.com/vp/products/999?itemId=88) **50장**',
      '',
      // **예시의 사람은 지은 이름이다**(2026-09-25). 실명을 쓰면 모델이 그 사람을 다른 카드에
      // 끌어와 불렀고(A/B), 공개 레포에 교인 이름·직함 짝이 남는다. 지은 이름은 명단에 없는 것으로 골랐다.
      // 예시 3도 사람 목록을 보여 준다 — 원문의 이름 두 글자('가람')를 목록의 사람('한가람 총무님')으로 잇는 것이
      // 이 예시가 가르치는 것이다.
      '---예시 3 (회의록 · 피드백 및 강평회)---',
      '이 예시에서 "[이 업무에 관련된 사람]"은 이렇게 주어졌다고 하자:',
      '  윤도하 | 팀: 임원진·찬양팀 | 부를 때: 윤도하 리더순장님 | 멘션은 @윤도하',
      '  오지안 | 팀: 임원진·찬양팀 | 부를 때: 오지안 예배팀장님 | 멘션은 @오지안',
      '  한가람 | 팀: 찬양팀·임원진 | 부를 때: 한가람 총무님 | 멘션은 @한가람',
      '  서다온 | 팀: 임원진·웰컴팀 | 부를 때: 서다온 리더팀장님 | 멘션은 @서다온',
      'before:',
      '8/24 강평회 함 참석 도하 지안 가람 다온 카운트다운 늦게 시작한거 지적나옴 다음주부터 25분에 딱 틀기로 함 송폼 오타 있었대서 가람이가 다시 보기로 조명 어두웠다는 얘기 있었는데 결론 못냄 다음 강평회때 다시',
      'after:',
      '### 8월 24일 피드백 및 강평회',
      '- 참석: 윤도하 리더순장님, 오지안 예배팀장님, 한가람 총무님, 서다온 리더팀장님',
      '',
      '### 정한 것',
      '- 카운트다운 영상을 ==13시 25분에 정확히 시작==하기로 했어요 (다음 주부터)',
      '- 송폼 오타는 @한가람 님이 다시 확인하기로 했어요',
      '',
      '### 아직 정하지 못한 것',
      '- 조명이 어두웠다는 의견이 있었고, ==다음 강평회에서 다시 다루기로== 했어요',
      '',
      '### 청년별 담당 업무',
      // 기한이 원문에 없으면 날짜를 붙이지 않는다 — 예전 예시는 '8월 31일까지'를 지어 붙였다
      '- @한가람 · 송폼 오타 다시 확인',
      // 카운트다운을 트는 것은 엔지니어팀이다(ORG_CONTEXT) — 목록에 그 팀 사람이 없으면 팀 이름으로
      '- @엔지니어팀 · 다음 주부터 카운트다운 영상을 13시 25분에 정확히 틀기',
      '---예시 끝---',
      '',
      // **이 예시가 규칙보다 강하게 먹는다**(2026-09-22). 앞의 예시 하나만 있을 때는
      // 할 일이 여럿이어도 한 줄만 뽑아 왔다. 여기서 세 가지를 한꺼번에 보여 준다:
      //   ① 팀별로 흩어진 할 일을 하나도 빠뜨리지 않는 것,
      //   ② **관련된 사람 목록의 소속을 보고 팀 업무를 사람에게 내리는 것**(여럿이면 한 줄에 여럿) —
      //      단 **원문에 나온 사람에게만**(멘션은 알림이다). 예전 before에는 이름이 하나도 없는데 after가 셋을
      //      멘션해서 "원문에 나오지 않은 사람은 멘션하지 마라"를 예시가 스스로 어겼다 → before에 참석자를 적었다.
      //   ③ 그 목록에 그 팀 사람이 없으면 팀 이름으로 두는 것.
      // **기한은 원문이 걸어 둔 줄에만**(2026-09-25). 예전 예시는 줄마다 '9월 26일까지'를 붙여서,
      // 모델이 기한이 없는 카드에도 그 날짜를 그대로 베껴 왔다(A/B polish-2 — 원문에 26일이 없다).
      // 그래서 예시의 달을 지금과 먼 4월로 옮기고, 기한이 없는 줄은 날짜 없이 둔다.
      // 기한이 아닌 날짜(연습 날짜)도 예시에 두지 않는다 — 다음 A/B에서 예시의 '4월 25일 연습'이
      // 기한 없는 수련회 피드백 카드에 '10월 25일까지'로 옮겨 왔다. 예시의 날짜는 '17일까지' 하나다.
      '---예시 4 (할 일이 여러 팀에 흩어져 있을 때 · 사람 목록을 보고 내린다)---',
      '이 예시에서 "[이 업무에 관련된 사람]"은 이렇게 주어졌다고 하자(이 예시의 오늘은 4월 13일이다):',
      '  한가람 | 팀: 찬양팀·임원진 | 부를 때: 한가람 총무님 | 멘션은 @한가람',
      '  서다온 | 팀: 웰컴팀·미디어팀 | 부를 때: 서다온 리더팀장님 | 멘션은 @서다온',
      '  최서율 | 팀: 찬양팀 | 부를 때: 최서율 청년 | 멘션은 @최서율',
      'before:',
      '참석 가람 서율 다온 4월 찬양예배 주제 전도에서 예배자로 바꿈 예배시간 15시30분에서 15시로 당김 각 팀장님들 17일까지 댓글로 진행상황 공유 찬양팀 콘티 이번주내 확정 웰컴팀은 오픈퀘스천 질문 컨펌하고 조편성 방법 정하기 미디어팀 예배전영상 제작현황이랑 업로드 마감일 엔지니어팀 송출계획 역할분담 ppt 완료일정 전날 연습가능한지 확인필요',
      'after:',
      '### 4월 찬양 예배 준비',
      '- 참석: 한가람 총무님, 최서율 청년, 서다온 리더팀장님',
      '',
      '### 정한 것',
      '- 4월 주제를 전도에서 ==예배자==로 바꿔요',
      '- 예배 시작을 **15시 30분**에서 **15시**로 당겨요',
      '',
      '### 아직 정하지 못한 것',
      '- ==예배 전날 연습이 가능한지== 팀원·팀장 일정을 확인해야 해요',
      '',
      '### 청년별 담당 업무',
      // 찬양팀이 원문(참석)에도 목록에도 둘(한가람·최서율) → 한 줄에 여럿. 기한은 원문의 '이번 주 안' 그대로
      '- @한가람 @최서율 · 4월 콘티 확정(이번 주 안)',
      // 웰컴팀·미디어팀은 서다온 하나씩 → 각각 그 사람에게. '각 팀장님들 17일까지'는 진행 상황 공유에 걸린 기한이다
      '- @서다온 · Open Question 질문 컨펌하고 조편성 방법 정하기 · 4월 17일까지',
      '- @서다온 · 예배 전 영상 제작 현황 공유하고 업로드 마감일 정하기 · 4월 17일까지',
      // 엔지니어팀은 목록에 아무도 없다 → 팀 이름으로
      '- @엔지니어팀 · 영상 송출 계획과 역할 분담 정하고 PPT 완료 일정 잡기 · 4월 17일까지',
      // 누구 몫인지 글에도 없고 팀도 안 갈린다 → 이름 없이 할 일만. 기한도 적힌 것이 없다
      '- 예배 전날 연습이 가능한지 팀원과 팀장 일정 확인',
      '---예시 끝---',
      '',
      task ? '\n' + buildTaskContext(task) : '',
      '',
      wikiCtx,
      // 다듬기에 싣는 사람 = 담당자 · @로 불린 사람 · **이 초안에 이름으로 나온 가입자**(결정 13)
      task ? peopleContext(task, [], { withMention: true, text }) : '',
      '',
      '이제 아래 초안을 다듬어줘:',
      '',
      text,
    ].filter(Boolean).join('\n');
    const sysPrompt = [
      '너는 더다붓(교회 청년부) 워크스페이스의 카드 정리 도우미야.',
      '청년부 팀원이 아무렇게나 쓴 초안(짧은 메모, 대충 나열, 구어체, 회의록, 어딘가에서 복붙한 긴 텍스트 등)을 더다붓 카드 본문 형식으로 잘 구조화하는 게 목적이야.',
      '',
      '반드시 지켜:',
      '- 원문의 내용·의도·수량·가격·메모·고민 포인트·링크는 절대 삭제하지 마라. 다듬는 거지 요약이 아니다.',
      '- 우리 마크다운 서브셋만 써라: #~#### 제목, - 불릿, 1. 번호, **굵게**, ==형광펜==, [이름](URL) 링크. 표와 코드블록은 쓰지 마라.',
      '- 긴 쇼핑/상품 URL은 반드시 `[상품명_쇼핑몰](원본URL)` 한 줄 링크로 축약해라. 쿼리스트링까지 원본 URL 그대로 링크 안에 넣어라.',
      '  상품명은 원문에 적힌 말로만 적어라(원문이 "간식"이라고만 했으면 "간식"). 쇼핑몰은 주소에서 읽는다. 없는 상품명을 지어내지 마라.',
      '- 성격이 다른 묶음(예: 포장지/간식/안내문/남은 일)은 ### 제목으로 섹션을 나눠라.',
      '- 톤은 청년부 팀원에게 말하듯 간결하고 친근하게. 과한 격식은 빼라.',
      '- 이모지는 원문에 있던 것만 유지하고 새로 넣지 마라.',
      '- 원문이 이미 깔끔하면 억지로 뜯어고치지 말고 형식만 살짝 정돈해라.',
      '',
      '강조는 두 가지를 갈라 써라:',
      '- **굵게**는 숫자다 — 수량·가격·인원·날짜.',
      '- ==형광펜==은 판단이다 — 정해진 것, 아직 막혀 있는 것.',
      '- **형광펜은 한 문서에 두세 곳까지.** 온 데 칠하면 강조가 아니라 배경이 된다.',
      '',
      '회의록(강평회·리더 모임·기획 회의)이면 이 구조로 정리해라:',
      '- 언제 · 누가 모였는지',
      '- "정한 것"',
      '- "아직 정하지 못한 것"',
      '',
      // ── 청년별 담당 업무 도막 (2026-09-22 그릴링으로 정한 규칙) ──────────────
      // **회의록 블록 밖으로 꺼냈다.** 전에는 "회의록이면 이 구조로" 안에 있어서,
      // 기획안·아이디어 목록에서는 도막이 아예 안 만들어지거나 한 줄만 나왔다.
      '[청년별 담당 업무] — **이 도막은 회의록만의 것이 아니다.**',
      '- 글 안에 **누군가 움직여야 끝나는 것**이 하나라도 있으면 맨 아래에 이 도막을 만들어라.',
      '  하나도 없으면 도막 자체를 만들지 마라(빈 도막을 남기지 마라).',
      '- 도막 제목은 **정확히 `### 청년별 담당 업무`**다. 다른 말로 바꾸지 마라.',
      '- 줄 모양은 **`- @누구 · 할 일 · N월 N일까지`**다. 화면이 이 줄을 읽어 세운다 — 흐트러지면 못 읽는다.',
      '',
      '무엇을 세우나:',
      '- 회의록의 "남은 일"·"~해주세요"·"확인 요망"·"컨펌"은 물론이고,',
      '  **기획안의 항목 목록**(주요 개선 항목·주차별 흐름·예배 구성 등)도 누군가 손대야 하는 것이면 세워라.',
      '- **이미 끝난 사실과 정해진 결정은 세우지 마라** — "주제를 예배자로 바꿈"은 결정이지 할 일이 아니다.',
      '- 원문 곳곳에 흩어져 있어도 끌어모아라. 한 사람이 여러 개면 여러 줄로 적어라.',
      '- **여기서 요약하지 마라.** 위 도막들과 달리 이 도막은 빠짐없는 목록이어야 한다.',
      '- 할 일은 그 줄만 보고도 무엇을 하는지 알 수 있게 적어라.',
      '  (나쁨: "확인", "피드백", "세부 내용 수립" / 좋음: "Open Question 질문 컨펌하고 조편성 방법 정하기")',
      '',
      '누구에게 붙이나 — **"[이 업무에 관련된 사람]" 목록을 보고 정해라**(그 목록에 소속이 적혀 있다):',
      '- 원문이 사람을 짚었으면 그 사람(`@한가람`).',
      '- 팀만 짚었으면, 또는 일의 성격으로 팀이 분명하면, **그 목록에서 원문에 나온 그 팀 사람을 찾아 붙여라.**',
      '  · 그 팀 사람이 여럿이면 **한 줄에 여럿** 적어라: `- @한가람 @서다온 · 조편성 방법 정하기`',
      '  · 원문에 나온 그 팀 사람이 하나도 없으면 **팀 이름으로** 적어라: `- @엔지니어팀 · PPT 완료 일정 잡기`',
      '  · **목록에 없는 사람 이름을 지어내지 마라.**',
      '- 일의 성격으로 팀을 고르는 기준: 콘티·송폼·찬양 곡은 찬양팀 / 영상·포스터는 미디어팀 /',
      '  예배용 PPT·조명·사운드·송출은 엔지니어팀 / 조편성·안내·물품·새가족·Open Question은 웰컴팀 /',
      '  예산·전체 일정·팀 배분은 임원진.',
      '- 그래도 모르겠으면 이름을 빼고 할 일만 적어라.',
      '',
      '기한:',
      '- **원문에 적힌 기한만 붙여라.** 원문에 날짜가 하나도 없으면 이 도막의 어느 줄에도 날짜를 붙이지 마라 — 지어내지 마라.',
      '- 다만 "각 팀장님들은 N일까지"처럼 **여럿에 걸리는 기한**이 적혀 있으면 그 기한이 걸린 줄에만 나눠 붙여라. 다른 할 일로 번지게 하지 마라.',
      '- 달이 빠진 날짜("N일까지")는 오늘 기준으로 가장 가까운 앞날로 읽어라.',
      '- **예시에 나온 날짜를 옮겨 적지 마라.** 예시의 날짜는 예시 안에서만 뜻이 있다.',
      '',
      '우리가 쓰는 말로 바꿔라(다른 말로 바꾸지 마라):',
      '- 예배당·본당 → 3층 본당    미팅·회의 → 리더 모임(임원진 모임일 때)',
      '- 주일예배·4부 → 주일 4부 젊은이 예배    금요예배 → 금요 열정 예배',
      '- 셀·소그룹 → 나무    조는 수련회 때만 쓰는 말이다',
      '- 곡 순서 → 콘티    악보 양식 → 송폼',
      '',
      '멘션:',
      '- 사람이 원문에 등장하면 "[이 업무에 관련된 사람]"에 적힌 **멘션 표기 그대로** @를 붙여 불러라.',
      '  표기가 이름과 다를 수 있다(예: 명단 이름이 한가람이어도 표시명이 가람이면 @가람). 적힌 대로 써라.',
      '- **원문에 나오지 않은 사람은 멘션하지 마라.** 멘션은 그 사람에게 알림을 보낸다.',
      '- 목록에 없는 사람에게는 @를 붙이지 마라. 그냥 이름으로 써라.',
      '',
      '관련 업무 표시:',
      '- 원문이 주변 상황에 적힌 **다른 업무**를 가리키면 그 대목을 `[[업무:제목]]`으로 감싸라',
      '  (예: 콘티는 [[업무:찬양 콘티 결정]]에서 정했어요).',
      '- 제목은 주변 상황 목록에 적힌 **그대로** 한 글자도 바꾸지 말고 옮겨 적어라.',
      '  목록에 없는 업무를 지어내서 표시하지 마라. 표시가 목록의 제목과 다르면 그냥 글자로 남는다.',
      '- **지금 다듬고 있는 이 업무 자신은 표시하지 마라.**',
      '- **첨부 파일 이름에는 표시를 붙이지 마라.** 파일은 업무가 아니다',
      '  (예: `2026 하계 수련회-3.xlsx`, `결산안.pdf`는 그냥 글자로 둬라).',
      '- 원문에 이미 그 업무 이야기가 나올 때만 붙여라. 없던 업무를 새로 소개하려고 붙이지 마라.',
      '- 주소나 id를 직접 쓰지 마라. 표시만 쓰면 우리가 링크로 바꾼다.',
      '- 표시에 굵게(**)나 형광펜(==)을 겹쳐 쓰지 마라.',
      '',
      DASH_RULE,
      '- "핵심"이라는 단어는 절대 쓰지 마라.',
      '',
      '주변 상황(같은 프로젝트의 다른 업무·담당 팀·담당자)이 함께 주어지면:',
      '- 원문에 등장하는 사람·팀을 그 정보에 맞게 정확히 불러라.',
      '- 원문이 "남은 일"을 적고 있으면, 다른 팀에 넘겨야 하는 것과 받아야 하는 것을 원문 범위 안에서 분명히 적어라.',
      '- 주변 상황에서 알게 된 사실을 새 항목으로 추가하지는 마라. 다듬기지 작성이 아니다.',
      '',
      FLOW_CONTEXT,
      '',
      CHURCH_CALENDAR_CONTEXT,
      '',
      BUDGET_CONTEXT,
      '',
      ORG_CONTEXT,
    ].join('\n');
    const out = await AiService.callGemini(prompt, sysPrompt);
    // 안내 문구는 그대로 돌려준다 — 부르는 쪽이 isFallbackText로 걸러 본문을 지킨다.
    // 죽은 멘션을 되돌리고, `[[업무:제목]]` 표시를 링크로 바꾼 뒤에 본문으로 나간다.
    return isFallbackText(out) ? out : resolveTaskLinks(sanitizeMentions(plainDashes(out)), task);
  }
};
