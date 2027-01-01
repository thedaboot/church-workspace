import * as cloud from './cloud.js';
import { statusToDb, statusFromDb } from './cloud.js';
import { setWriteObserver, supabase } from './supabaseClient.js';
import { primeTabOrder } from './tabOrder.js';
import { primeNotifOff } from './notifOff.js';
import { withTeamLead } from './aiPeople.js';
import { CONFIG } from '../config.js';
import { reconnectWatcher } from './realtimeStatus.js';
import { createFailBackoff } from './backoff.js';
import { LEADERS, CUSTOM, isLeaderOnly, isCustomOnly, visibilityOf, visibleRecipients, leaderAudience } from './visibility.js';
import { withSecret } from './cardLock.js';
import { itemsFromRows } from './trashItems.js';
import {
  normalize, httpsImage, extractMentions, isoTime, seenOnlyChange, personalOnlyChange,
  dueForHeartbeat, HEARTBEAT_MS, LEAVE_STAMP_MS, WRITE_STAMP_MS, subtasksForDb, mergeSubtasks,
} from '../utils.js';

// ============================================================================
// 7. Cloud Sync Adapter — 클라우드(DB) ↔ 앱 스토어 모양 변환 + 쓰기 오케스트레이션
// ----------------------------------------------------------------------------
// UI 컴포넌트는 기존 앱 데이터 모양을 그대로 쓰고, 여기서만 DB 컬럼과 매핑한다.
//   task.teams(팀명 배열) ↔ card_teams(team_id)
//   task.status('시작 전'…) ↔ cards.status('todo'…)  (statusToDb/FromDb)
//   comment.author(표시명) ↔ comments.author_id       (profiles 맵)
// ============================================================================

// 모듈 캐시: 로드 시 프라이밍되어 쓰기 매핑에 재사용
let teamIdToName = new Map();
let teamNameToId = new Map();
let profileIdToName = new Map();
let nameToAvatar = new Map();
let memberNames = [];
// 마지막으로 읽은 profiles 행 그대로(컬럼째로). 실시간으로 온 UPDATE가 '다녀간 시각만
// 바뀐 것(심장박동)'인지 가리는 데만 쓴다 — 그 판정에는 **직전 행**이 필요하고,
// payload.old에는 id밖에 없다(replica identity가 PK뿐 · §6-21). 화면은 이 표를 안 본다.
let profileRows = new Map();
// 내 행 id(로그인한 행 · 합쳤으면 남긴 행) — 남의 행만 personalOnlyChange로 거른다(subscribeWorkspace)
let myRowIds = new Set();
const sameSeen = (a, b) => isoTime(a?.last_seen_at) === isoTime(b?.last_seen_at);
// 리더만 보는 프로젝트(0092 · services/visibility.js). 알림 받는 사람·멘션 후보를 거르는 데 쓴다 —
// 화면에서 프로젝트를 감추는 일은 DB(RLS)가 한다(리더가 아니면 그 행이 아예 안 온다).
//   leaderIds      리더 계정 id(남긴 계정) — 못 읽으면 빈 Set이고, 그러면 리더 프로젝트 알림은 **아무에게도** 안 간다
//   leaderProjects 'leaders'인 프로젝트 id — 로드마다 다시 만들고, 내가 바꾸면 그 자리에서 고친다
let leaderIds = new Set();
let leaderProjects = new Set();
let leaderNames = [];
// 보는 사람 직접 선택(0105) — 알림 받는 사람·멘션 후보를 그 프로젝트를 볼 수 있는 사람(고른 사람 ∪ 마스터 · project_audiences)으로.
//   customAud    'custom'인 프로젝트 id → 볼 수 있는 계정 id Set. 목록에 없으면(못 읽었다) **아무에게도** 안 간다(닫힌 쪽)
//   viewerIdsOf  'custom'인 프로젝트 id → 고른 사람 id 배열(project_viewers · 화면의 체크 · 팀 칩과 같이 앱 프로젝트에 이름으로 싣는다)
let customAud = new Map();
// 리더만 프로젝트의 몫(project_audiences · 0110부터 그해 리더 — 지난해 리더 프로젝트의 지난해 리더). 올해 리더(leaderIds)에 더한다
// (visibility.leaderAudience). 못 읽었으면 빈 Map — 올해 리더만(0110 전과 같다).
let leaderAud = new Map();
let customProjects = new Set();   // 'custom'인 프로젝트 id — customAud를 못 읽었어도 이 목록으로 닫는다
let viewerIdsOf = new Map();
const audienceNames = (ids) => [...new Set([...ids].map(id => profileRows.get(id)).filter(p => p && !p.removed_at && !p.merged_into)
  .map(p => p.display_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
// 로드마다 다시 만든다(직접 선택 · 0105). viewers = [project_viewers 행, project_audiences 행] | null(못 읽었다 — 그러면 custom
// 프로젝트는 customProjects에만 들어 알림이 아무에게도 안 간다). project_audiences의 리더 프로젝트 줄은 leaderAud로 — 올해 리더(leaderIds)에
// 더해 그해 리더(0110 지난해 리더)까지 받는 사람·멘션 후보가 된다.
function primeViewers(projects, viewers) {
  customProjects = new Set((projects || []).filter(isCustomOnly).map(p => p.id));
  const [rows, auds] = viewers || [[], []];
  viewerIdsOf = new Map();
  for (const r of rows || []) {
    const list = viewerIdsOf.get(r.project_id);
    if (list) list.push(r.profile_id); else viewerIdsOf.set(r.project_id, [r.profile_id]);
  }
  customAud = new Map((auds || []).filter(r => customProjects.has(r.project_id)).map(r => [r.project_id, new Set(r.profile_ids || [])]));
  const leaderIdsOfRows = new Set((projects || []).filter(isLeaderOnly).map(p => p.id));
  leaderAud = new Map((auds || []).filter(r => leaderIdsOfRows.has(r.project_id)).map(r => [r.project_id, new Set(r.profile_ids || [])]));
}
// 고른 사람 이름 → 계정 id(합친 계정은 남긴 계정으로 · 동명이인은 둘 다 — 멘션 받는 사람과 같은 규칙)
const viewerIdsOfNames = (names) => {
  const map = nameToIdsMap();
  return [...new Set((names || []).flatMap(n => map.get(n) || []))];
};
// 잠긴 업무(0099 · services/cardLock.js) id — 알림 미리보기에 본문·댓글 글을 싣지 않으려고 든다(받는 사람이 못 여는 글일 수 있다).
// 로드마다 다시 만들고 카드 1건을 다시 읽을 때 고친다. 화면에서 본문을 가리는 일은 DB가 한다(card_secrets).
let lockedCards = new Set();
const previewOf = (cardId, text) => (cardId && lockedCards.has(cardId) ? '' : String(text || '').slice(0, 80));

const primeMaps = (teams, profiles) => {
  teamIdToName = new Map(teams.map(t => [t.id, t.name]));
  teamNameToId = new Map(teams.map(t => [t.name, t.id]));
  // **합친 계정은 남긴 계정의 이름으로 풀린다**(0060 merged_into · 사용자 요구 2026-09-10
  // "그 계정으로 해도 합쳐진 계정으로 남을 수 있게끔"). 댓글·담당자·활동 기록은 누른
  // 계정의 id로 남지만(그건 "누가 눌렀나"의 기록이다) **화면에 보이는 사람은 한 명**이다.
  // 남긴 계정을 못 찾으면(목록에 없으면) 자기 이름으로 떨어진다.
  const nameOfId = new Map(profiles.map(p => [p.id, p.display_name || '']));
  profileIdToName = new Map(profiles.map(p => [
    p.id,
    (p.merged_into && nameOfId.get(p.merged_into)) || p.display_name || '',
  ]));
  // 앱 안에서 사람은 표시명으로 다닌다(담당자·댓글 작성자·활동 기록 전부 이름) —
  // 사진도 같은 열쇠로 찾게 둔다.
  //
  // **합쳐지지 않은 행이 이긴다**(사용자 결정 2026-09-10 · §6-34-f). 예전에는
  // `new Map(profiles.map(…))` 한 줄이었는데, 같은 이름이면 **뒤에 온 행이 앞을 덮는다** —
  // 합쳐진 계정(merged_into)이 뒤에 오면 담당자·멘션·댓글·활동에 옛 사진이 나왔다
  // (사용자 신고 — 문진혁·임재훈). 바로 위 profileIdToName은 이미 남긴 계정으로 풀고
  // 있었는데 이 표만 안 그랬다. 그래서 두 바퀴로 넣는다: 먼저 안 합쳐진 행,
  // 그 다음 합쳐진 행(그 이름에 사진이 아직 없을 때만 — 사진이 그쪽에만 있는 경우다).
  // 환송한 사람(removed_at)은 그대로 남긴다 — 지난 댓글·활동의 사진이다(위 주석).
  const withAvatar = profiles.filter(p => p.display_name && p.avatar_url);
  nameToAvatar = new Map();
  for (const p of withAvatar) {
    if (p.merged_into || nameToAvatar.has(p.display_name)) continue;
    nameToAvatar.set(p.display_name, httpsImage(p.avatar_url));
  }
  for (const p of withAvatar) {
    if (nameToAvatar.has(p.display_name)) continue;
    nameToAvatar.set(p.display_name, httpsImage(p.avatar_url));
  }
  // 담당자·멘션 자동완성은 가나다순으로 보여준다(호출부 전체가 이 순서를 물려받음).
  // **환송한 사람(0027)은 후보에서 뺀다**(사용자 지적 2026-08-30 — 스토어의 members는
  // 걸렀는데 이 모듈 캐시는 안 걸러서, 멘션·담당자 목록에만 환송한 사람이 남아 있었다).
  // 위의 profileIdToName·nameToAvatar는 **일부러 안 거른다** — 환송한 사람이 남긴
  // 지난 댓글·활동의 이름과 사진은 그대로 보여야 한다(내용은 남는다는 규칙).
  // 합친 계정은 후보에서도 빠진다(환송과 같은 취급 — 그 이름으로 부를 사람이 없다)
  memberNames = [...new Set(profiles.filter(p => !p.removed_at && !p.merged_into).map(p => p.display_name).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  profileRows = new Map(profiles.map(p => [p.id, p]));
};

// 멘션·담당자 자동완성용 멤버 표시명 목록(클라우드 로드 후 프라이밍됨)
// projectId가 리더만 보는 프로젝트면 리더 이름만(0092) · 직접 선택이면 볼 수 있는 사람(고른 사람 ∪ 마스터 · 0105) 이름만 —
// 볼 수 없는 사람을 부르거나 맡기지 않는다.
export function getMemberNames(projectId) {
  if (isCustomProject(projectId)) return audienceNames(customAud.get(projectId) || []);
  if (projectId && leaderProjects.has(projectId)) {
    const extra = leaderAud.get(projectId);
    return extra?.size ? audienceNames(leaderAudience(leaderIds, extra)) : leaderNames.slice();
  }
  return memberNames.slice();
}
export const isLeaderProject = (projectId) => !!projectId && leaderProjects.has(projectId);
const isCustomProject = (projectId) => !!projectId && (customAud.has(projectId) || customProjects.has(projectId));
// 알림 받는 사람 — 리더 프로젝트의 업무면 리더만 · 직접 선택이면 볼 수 있는 사람만(멘션·배정·답글·반응·담당 업무 댓글이 이 한 줄을 지난다)
const seeing = (ids, projectId) => (isCustomProject(projectId)
  ? visibleRecipients(ids, { leaderOnly: true, leaderIds: customAud.get(projectId) || new Set() })
  : visibleRecipients(ids, { leaderOnly: isLeaderProject(projectId), leaderIds: leaderAudience(leaderIds, leaderAud.get(projectId)) }));

// 표시명 → 프로필 사진 주소. 없으면 빈 문자열 → 화면은 이름 첫 글자 원으로 떨어진다.
// 게스트 모드에서는 표가 비어 있어 언제나 글자 원이다.
// 이 표는 loadCloudState에서만 다시 만들어진다 — profiles를 실시간 구독하는 이유(§6-21-a).
export function getAvatar(name) { return nameToAvatar.get(name) || ''; }
// 프로필 id → 사진 주소 — 명단(people.profile_id)처럼 이름이 아니라 계정으로 잇는 자리(인수인계 탭)용.
// 합친 계정은 남긴 계정의 사진, 거기 없으면 자기 사진. 없으면 빈 문자열(글자 원).
export function profileAvatar(id) {
  const p = id && profileRows.get(id);
  if (!p) return '';
  const kept = p.merged_into && profileRows.get(p.merged_into);
  return httpsImage(kept?.avatar_url || p.avatar_url || '') || '';
}
// 프로필 id → 표시명(합친 계정은 남긴 계정 이름) — 업무 창 '버전 기록'의 누가(card_doc_versions.by)
export function profileName(id) { return (id && profileIdToName.get(id)) || ''; }

// ── @멘션 추출 · 수신자 매핑 ────────────────────────────────────────────────
// 뽑는 규칙은 utils.js가 원본이다 — AI가 쓴 멘션을 검사하는 쪽(services/ai.js)도
// 같은 규칙을 써야 하는데, ai.js는 노드에서 검사할 수 있어야 해서 이 파일(supabase를
// 물고 있다)을 물면 안 된다. 여기서는 그대로 다시 내보내 부르는 쪽을 안 건드린다.

// 표시명 → 프로필 id들 (정확 일치). 동명 프로필이 여럿이면 전원 매핑.
// 본인 제외는 이름이 아니라 auth user id 기준으로 notifyMentions에서 최종 수행한다
// (표시 이름은 로그인 직후 구글 이름 ↔ 프로필 이름 사이에서 흔들릴 수 있어 신뢰 불가).
// **합친 계정은 남긴 계정으로 접는다**(0063). profileIdToName은 합친 계정의 행도
// 남긴 계정의 이름으로 풀어 주므로(위 primeMaps), 접지 않으면 한 이름에 남긴 id와
// 합친 id가 **둘 다** 잡혔다 — 멘션·답글·반응 알림이 한 사람에게 두세 벌 가고,
// assigneeIdsOf가 첫 id를 고를 때 합친(죽은) 계정이 담당자로 박힐 수 있었다.
// 동명이인은 그대로 여럿이다(그건 진짜로 다른 사람이다).
function nameToIdsMap() {
  const nameToIds = new Map();
  for (const [id, name] of profileIdToName.entries()) {
    if (!name) continue;
    const keep = profileRows.get(id)?.merged_into || id;
    if (!nameToIds.has(name)) nameToIds.set(name, []);
    const ids = nameToIds.get(name);
    if (!ids.includes(keep)) ids.push(keep);
  }
  return nameToIds;
}

export function resolveMentionRecipients(text, excludeName) {
  const nameToIds = nameToIdsMap();
  const ids = [];
  for (const name of extractMentions(text)) {
    if (excludeName && name === excludeName) continue;
    ids.push(...(nameToIds.get(name) || []));
  }
  return [...new Set(ids)];
}

// 표시명 하나 → 프로필 id들 (동명이면 전원). 답글 알림 대상 찾기용.
function resolveNameRecipients(name) {
  if (!name) return [];
  return [...new Set(nameToIdsMap().get(name) || [])];
}

// 현재 로그인 사용자 id (실패 시 null — 알림 생성을 막지는 않는다)
//
// 여기는 한동안 `const { data } = await cloud.getSession()`으로 한 겹을 더 벗기고
// 있었다. cloud.getSession()은 supabase의 { data } 를 이미 벗겨서 { session, user }를
// 돌려주므로 data가 언제나 undefined였고, **본인 제외가 한 번도 걸리지 않았다.**
// 멘션은 이름으로도 한 번 걸러서(resolveMentionRecipients) 증상이 가려졌지만,
// 내 댓글에 내가 답글을 달면 나에게 알림이 왔다. 담당자 알림을 붙이면서 드러났다.
async function myUserId() {
  try {
    const { user } = await cloud.getSession();
    return user?.id || null;
  } catch {
    return null;
  }
}

// 업무 상세 내용 저장 시: 이전 본문에 없던 새 멘션만 알림 대상
export function newMentionsOnly(nextText, prevText, excludeName) {
  const before = new Set(extractMentions(prevText));
  const added = extractMentions(nextText).filter(n => !before.has(n));
  if (!added.length) return [];
  return resolveMentionRecipients(added.map(n => `@${n}`).join(' '), excludeName);
}

// 멘션 알림 생성 (실패는 조용히 삼킨다 — 본 저장 흐름을 막지 않는다)
// 본인 제외는 여기서 auth user id로 최종 차단한다 — 자기 자신에게는 절대 알림이 가지 않는다.
export async function notifyMentions(text, { actorName, cardId, projectId, recipientIds }) {
  let ids = seeing(recipientIds ?? resolveMentionRecipients(text, actorName), projectId);
  const myId = await myUserId();
  if (myId) ids = ids.filter(id => id !== myId);
  if (!ids.length) return;
  try {
    await cloud.insertNotifications(ids, { kind: 'mention', actorName, cardId, projectId, preview: previewOf(cardId, text) });
  } catch (e) {
    console.error('[cloud] 멘션 알림 생성 실패:', e);
  }
}

// 업무 저장 시: 이전에 없던 담당자만 알림 대상. 하위 업무 체크처럼 저장이 자주
// 불리는 경로가 있어서, 담당자 목록 전체로 알리면 같은 사람에게 매번 다시 간다
// (새 멘션만 고르는 newMentionsOnly와 같은 이유).
export function newAssigneesOnly(nextNames, prevNames, excludeName) {
  const before = new Set(prevNames || []);
  const added = (nextNames || []).filter(n => n && !before.has(n));
  if (!added.length) return [];
  const nameToIds = nameToIdsMap();
  const ids = [];
  for (const name of added) {
    if (excludeName && name === excludeName) continue;
    ids.push(...(nameToIds.get(name) || []));
  }
  return [...new Set(ids)];
}

// 담당자 지정 알림 (실패는 조용히 삼킨다 — 본 저장 흐름을 막지 않는다)
// 본인 제외는 여기서 auth user id로 최종 차단한다 — 내가 나를 담당자로 넣어도 알림 없음.
export async function notifyAssignees(recipientIds, { actorName, cardId, projectId, preview }) {
  let ids = seeing(recipientIds, projectId);
  const myId = await myUserId();
  if (myId) ids = ids.filter(id => id !== myId);
  if (!ids.length) return;
  try {
    await cloud.insertNotifications(ids, { kind: 'assign', actorName, cardId, projectId, preview });
  } catch (e) {
    console.error('[cloud] 담당자 알림 생성 실패:', e);
  }
}

// 댓글/답글 1건에 대한 알림 — 멘션 알림 + (답글이면) 원 댓글 작성자 알림 + 그 업무의 담당자 알림(0103 `assignee_comment`).
// 한 사람에게는 한 통만 — 멘션 > 답글 > 담당자 순으로 앞에 걸린 쪽만 보낸다(중복 알림 방지).
// 본인 제외는 auth user id 기준 — 자기 댓글에 자기가 답글 달면 알림 없음. 담당자는 이름으로도 한 번 더 뺀다(합친 계정이면
// 세션 id와 이름이 가리키는 남긴 계정 id가 달라서 · 멘션의 excludeName과 같은 까닭).
// assignees — 업무의 담당자 이름 배열(task.assignees). 담당자가 아닌 사람이 단 댓글도, 담당자끼리 단 댓글도 같다.
export async function notifyComment(text, { actorName, cardId, projectId, replyToName, assignees = [] }) {
  const myId = await myUserId();
  const notMe = (id) => id !== myId;
  const mentionIds = seeing(resolveMentionRecipients(text, actorName), projectId).filter(notMe);
  const mentioned = new Set(mentionIds);
  const replyIds = replyToName
    ? seeing(resolveNameRecipients(replyToName), projectId).filter(id => notMe(id) && !mentioned.has(id))
    : [];
  const replied = new Set(replyIds);
  const nameToIds = nameToIdsMap();
  const assigneeIds = seeing([...new Set((assignees || []).filter(n => n && n !== actorName).flatMap(n => nameToIds.get(n) || []))], projectId)
    .filter(id => notMe(id) && !mentioned.has(id) && !replied.has(id));
  const preview = previewOf(cardId, text);
  const meta = { actorName, cardId, projectId, preview };
  try {
    if (mentionIds.length) await cloud.insertNotifications(mentionIds, { ...meta, kind: 'mention' });
    if (replyIds.length) await cloud.insertNotifications(replyIds, { ...meta, kind: 'reply' });
    if (assigneeIds.length) await cloud.insertNotifications(assigneeIds, { ...meta, kind: 'assignee_comment' });
  } catch (e) {
    console.error('[cloud] 댓글 알림 생성 실패:', e);
  }
}

// 댓글 반응 알림 (0032). 받는 사람은 그 **댓글을 쓴 사람 한 명**이고, 답글 알림이
// replyToName으로 사람을 찾는 것과 같은 길이다(표시명 정확 일치 → 프로필 id).
// 본인 제외는 여기서 auth user id로 최종 차단한다 — 내 댓글에 내가 눌러도 알림 없음.
// 취소(다시 누르기)는 아무에게도 알리지 않는다: 부르는 쪽이 켤 때만 부른다.
export async function notifyReaction(authorName, { actorName, cardId, projectId, preview }) {
  const myId = await myUserId();
  let ids = seeing(resolveNameRecipients(authorName), projectId);
  if (myId) ids = ids.filter(id => id !== myId);
  if (!ids.length) return;
  try {
    await cloud.insertNotifications(ids, { kind: 'reaction', actorName, cardId, projectId, preview: previewOf(cardId, preview) });
  } catch (e) {
    console.error('[cloud] 반응 알림 생성 실패:', e);
  }
}

// ── 다녀간 시각을 찍는 유일한 자리 ──────────────────────────────────────────
// 부르는 데가 넷이다: 앱을 열 때(App.initialLoad · 간격 0 = 무조건) · 보이는 동안
// 5분마다(App의 심장박동) · 떠날 때(markSeenLeaving) · **쓰기가 성공할 때마다**
// (아래 setWriteObserver · 1분에 한 번). 마지막으로 찍은 시각을 **여기 한 곳**에서
// 들고 있어야 넷이 서로를 밀어준다 — 방금 저장한 사람에게 5분 박동이 또 쓰지 않는다.
//
// **쓰기는 곧 '지금'이다**(2026-09-06 · 사용자 지적 2026-09-05): 5분 박동은
// *아무것도 안 하는 사람*의 상한이라, 그 사이에 업무를 고친 사람이 남들 화면에서는
// "1분 전 수정 · 4분 전 다녀감"이라는 모순으로 보였다(라이브에서 225초 어긋나 있었다).
// 쓰기 한 번에 UPDATE 한 칸을 얹는 값은 거의 없다(PITFALLS §4.8 — 실측 활동량으로 하루 11건쯤).
let lastSeenStampAt = 0;
export function markSeen(everyMs = HEARTBEAT_MS, now = Date.now()) {
  if (!dueForHeartbeat(lastSeenStampAt, now, everyMs)) return false;
  lastSeenStampAt = now;
  cloud.touchLastSeen();
  return true;
}
// 떠나는 순간의 한 번만 다른 길로 나간다 — 평범한 fetch는 탭이 닫히며 취소된다(cloud).
export function markSeenLeaving(now = Date.now()) {
  if (!dueForHeartbeat(lastSeenStampAt, now, LEAVE_STAMP_MS)) return false;
  lastSeenStampAt = now;
  cloud.stampLeaveBeacon();
  return true;
}
setWriteObserver(() => markSeen(WRITE_STAMP_MS));

export const touchLastSeen = cloud.touchLastSeen;
export const listMyNotifications = cloud.listMyNotifications;
export const markNotificationRead = cloud.markNotificationRead;
export const deleteNotification = cloud.deleteNotification;
export const markAllNotificationsRead = cloud.markAllNotificationsRead;
export const subscribeMyNotifications = cloud.subscribeMyNotifications;

// ── DB → 앱 매핑 ─────────────────────────────────────────────────────────────
// 담당자: card_assignees(profile_id)가 원본이고 표시명은 여기서 파생한다 —
// 그래서 프로필 이름을 바꾸면 담당자 이름이 따라온다(예전에는 cards.assignees에
// 박힌 옛 이름이 그대로 남아 그 사람의 '내 업무'에서 카드가 사라졌다).
// 조인 행이 없으면 cards.assignees 컬럼으로 폴백한다 — 0013 적용 전 코드로 만든
// 카드, 그리고 프로필과 이름이 안 맞아 백필되지 않은 담당자(오타·미가입자)를
// 화면에서 지우지 않기 위해서다.
const assigneeNames = (card) => {
  const joined = (card.card_assignees || []).map(ca => profileIdToName.get(ca.profile_id)).filter(Boolean);
  return joined.length ? joined : (card.assignees || []);
};

const cardToTask = (card) => ({
  id: card.id,
  projectId: card.project_id,
  title: card.title,
  content: card.description || '',
  status: statusFromDb(card.status),
  assignees: assigneeNames(card),
  teams: (card.card_teams || []).map(ct => teamIdToName.get(ct.team_id)).filter(Boolean),
  startDate: card.start_date || '',
  dueDate: card.due_date || '',
  position: card.position ?? 0,
  driveFolderId: card.drive_folder_id || null,   // 드라이브의 이 업무 폴더(0026)
  // 하위 업무는 컬럼(jsonb) 하나다 — 카드와 언제나 같이 읽고 쓴다. 배열이 아닌 값은
  // DB 제약이 막지만, 예전 카드에는 컬럼이 없을 수 있으므로 여기서도 배열로 못 박는다.
  subtasks: Array.isArray(card.subtasks) ? card.subtasks : [],
  // 선행 업무 id들(0020). 지워진 카드를 가리키는 id가 남아 있어도 여기서 거르지 않는다 —
  // 화면(depLayers)이 무시하고, 저장할 때 그대로 두면 나중에 그 카드가 복구돼도 이어진다.
  dependsOn: Array.isArray(card.depends_on) ? card.depends_on : [],
  // 댓글·첨부 개수 — 0016 트리거가 DB에서 유지한다. 목록에서 카드를 열지 않고도
  // 대화·파일이 있는지 보여주려고 둔 것이고, 개수를 세려고 댓글을 다시 읽지 않는다.
  commentCount: card.comment_count ?? 0,
  fileCount: card.file_count ?? (card.files?.length ?? 0),
  // 고정한 AI 요약 (관리자가 '이 요약 고정'을 누른 것)
  aiSummary: card.ai_summary || '',
  aiSummaryAt: card.ai_summary_at || '',
  aiSummaryBy: card.ai_summary_by ? (profileIdToName.get(card.ai_summary_by) || '') : '',
  author: profileIdToName.get(card.created_by) || '',
  created_by: card.created_by || null,
  createdAt: card.created_at,
  updatedAt: card.updated_at,
  // 끝낸 시각(0033). **트리거가 유일한 주인**이다 — cardPatch가 이 칸을 보내지
  // 않으므로 앱이 실수로 덮을 자리가 없다. 마감 목록의 '끝낸 업무' 구간이
  // 이 값으로 정렬하고 이 값을 날짜 칸에 보여준다(§4.12).
  completedAt: card.completed_at || '',
  // 마지막으로 고친 사람 (0010 트리거가 채운다). 한 번도 수정되지 않았으면 빈 값
  updatedBy: card.updated_by ? (profileIdToName.get(card.updated_by) || '') : '',
  // 업무 잠금(0099). 잠겼으면 description·ai_summary가 비어 온다 — 여는 사람이면 card_secrets 행을 얹는다(withSecret)
  locked: !!card.locked,
  lockedOpen: false,
  comments: [],
  activityLog: [],
  attachments: [],
});

const commentToApp = (c, reactionsBy) => ({
  id: c.id,
  author: profileIdToName.get(c.author_id) || '이름 미상',
  text: c.body,
  timestamp: c.created_at,
  parentId: c.parent_id || null,
  edited: !!c.edited,
  // 고정 · 해결(0114) — 칸이 없는 DB(0114 전)면 undefined → 표시 없음. 사람은 표시명으로(반응·담당자와 같은 판단 · §6-26)
  pinnedAt: c.pinned_at || null,
  pinnedBy: c.pinned_by ? (profileIdToName.get(c.pinned_by) || '이름 미상') : null,
  resolvedAt: c.resolved_at || null,
  resolvedBy: c.resolved_by ? (profileIdToName.get(c.resolved_by) || '이름 미상') : null,
  // 반응(0032). 담당자와 같은 판단이다 — DB는 id로 가리키고 **표시명은 읽을 때
  // profiles에서 파생한다**(§6-26). 개수 컬럼을 두지 않으므로 화면이 이 배열을 센다.
  reactions: (reactionsBy?.get(c.id) || []).map(r => ({
    kind: r.kind,
    userId: r.user_id,
    name: profileIdToName.get(r.user_id) || '이름 미상',
  })),
});

// ── 댓글 반응 (0032) ────────────────────────────────────────────────────────
// 다섯 종류뿐이고(DB 제약은 0131) 순서도 화면 순서다. 여기가 원본이라 화면·검사가 같은 목록을 본다.
export const REACTION_KINDS = ['heart', 'thumbsup', 'check', 'sad', 'angry'];

// 반응 배열 → 종류별 요약. myKey는 클라우드면 auth user id, 게스트면 'guest'다.
// **이름으로 판정하지 않는다** — 표시명은 로그인 직후 흔들릴 수 있고, 동명이인이면
// 남이 누른 것을 내가 누른 것으로 읽는다(§6-26과 같은 이유).
export function reactionSummary(reactions = [], myKey = '') {
  return REACTION_KINDS.map(kind => {
    const people = reactions.filter(r => r && r.kind === kind);
    return {
      kind,
      count: people.length,
      mine: !!myKey && people.some(r => r.userId === myKey),
      people,
    };
  });
}

// 다시 누르면 취소, 다른 종류는 각각 따로 쌓인다(한 사람이 다섯 다 누를 수 있다).
// 낙관적 반영과 서버 쓰기가 같은 판정을 보게 순수 함수 하나로 둔다.
export function toggleReaction(reactions = [], kind, me) {
  if (!me?.userId || !REACTION_KINDS.includes(kind)) return reactions;
  const mine = (r) => r && r.kind === kind && r.userId === me.userId;
  return reactions.some(mine)
    ? reactions.filter(r => !mine(r))
    : [...reactions, { kind, userId: me.userId, name: me.name || '' }];
}

const activityToApp = (a) => ({
  id: a.id,
  action: a.action,
  author: profileIdToName.get(a.actor_id) || '이름 미상',
  timestamp: a.created_at,
});

// 참고 링크 한 줄의 앱 모양 — **프로젝트와 카드가 같은 모양이다**(0058). 갈라 두면
// 화면 부품(PinnedLinkChip)이 두 모양을 알아야 한다.
const linkRows = (rows) => (rows || []).map(l => ({
  id: l.id, title: l.title, url: l.url,
  view_pw: l.view_pw ?? null, view_pw_salt: l.view_pw_salt ?? null, created_by: l.created_by ?? null,
}));

const projectToApp = (p, linksByProject) => ({
  id: p.id,
  title: p.name,
  // 보관된 프로젝트는 탭·대시보드에서 빠지지만 지워진 것은 아니다(보관함에서 본다).
  // createdAt은 보관함·더보기의 연도 묶음에 쓴다 — 연도 컬럼을 따로 두지 않는 이유다.
  archived: !!p.archived,
  createdAt: p.created_at,
  // 탭 순서(0021, 드래그로 정한 전원 공유 순서). 마이그레이션 전 행은 0 → 만든 순.
  position: p.position ?? 0,
  // 연도는 사람이 정한다(0025). 값이 없는 옛 행은 만든 해로 떨어진다.
  driveFolderId: p.drive_folder_id || null,
  year: p.year ?? (p.created_at ? Number(String(p.created_at).slice(0, 4)) : new Date().getFullYear()),
  // 화면 가림용 비밀번호(0053)와 만든 사람까지 실어 온다.
  // · view_pw / view_pw_salt — 잠긴 링크는 앱 안에서 열기 전에 먼저 묻는다(services/viewPw.js).
  //   해시라서 화면에 나가도 원문이 나오지 않는다(첨부 목록이 files 행을 그대로 들고 있는 것과 같다).
  // · created_by — '비밀번호를 걸 수 있는 사람'을 가르는 칸이다(첨부의 uploaded_by와 같은 자리).
  //   이 값이 없으면 관리자만 걸 수 있게 되어, 자기가 만든 링크에 자기가 못 건다.
  pinnedLinks: linkRows(linksByProject.get(p.id)),
  // 보는 사람(0092 · 0105) — 'leaders'면 리더만 · 'custom'이면 고른 사람만. 칸이 없으면(마이그레이션 전) 공개다
  visibility: visibilityOf(p),
  // 직접 선택(0105) — 고른 사람(이름 · project_viewers를 계정 이름으로 풀었다)과 펼친 팀 칩. 공개·리더만이어도 남은 값은 싣는다
  // (다시 직접 선택으로 돌리면 그 목록이 다시 선다 — DB도 행을 지우지 않는다)
  viewers: (viewerIdsOf.get(p.id) || []).map(id => profileIdToName.get(id)).filter(Boolean),
  viewerTeams: Array.isArray(p.viewer_teams) ? p.viewer_teams : [],
  // 누가 언제 바꿨나(0099 트리거가 적는다) — 화면 문구 없음
  visibilityBy: p.visibility_by || null,
  visibilityAt: p.visibility_at || null,
});

// ── 초기 로드: 전체를 병렬 조회 → 앱 스토어 모양으로 정규화 ──────────────────
// 댓글·활동은 여기서 읽지 않는다 — 업무 창 안에서만 보이는 데이터라, 창을 열 때
// 그 카드 것만 읽는다(loadCardDetail). 워크스페이스 전체를 읽으면 업무 100건
// 기준으로도 댓글 수백 행·활동 수천 행이 되고, 그걸 실시간 변경마다 모든 접속자가
// 다시 읽고 있었다.
export async function loadCloudState() {
  // 리더 판정(0092)은 **없어도 되는 값**이라 따로 받고 실패를 여기서 삼킨다 — 함수가 아직 없거나(마이그레이션 전)
  // 조회가 실패해도 아래 Promise.all이 깨지면 모두에게 오류 화면이 뜬다(HANDOFF §3-4). 그때는 '리더 아님 · 목록 없음'.
  const leaderInfo = Promise.resolve().then(() => cloud.getLeaderInfo())
    .catch((e) => { console.warn('[cloud] 리더 판정을 못 읽었어요:', e?.message || e); return null; });
  // 보는 사람 직접 선택(0105)도 **없어도 되는 값**이다 — 표·함수가 없으면(마이그레이션 전) null이고, 그러면 화면은 예전
  // '리더만 보기' 토글을 세운다(viewersReady false · leaderOnly.jsx). 알림 받는 사람은 project_audiences가 정한다.
  const viewerInfo = Promise.resolve().then(() => Promise.all([cloud.listProjectViewers(), cloud.projectAudiences()]))
    .catch((e) => { console.warn('[cloud] 보는 사람 목록을 못 읽었어요:', e?.message || e); return null; });
  // 올해 팀장 줄(0107 · 팀장의 원본) — **없어도 되는 값**. 칸이 없거나(마이그레이션 전) 못 읽으면 role_note 그대로(aiPeople.withTeamLead)
  const teamLeads = loadTeamLeads()
    .catch((e) => { console.warn('[cloud] 팀장 줄을 못 읽었어요:', e?.message || e); return null; });
  const [teams, profiles, projects, cards, links, files, initialProfile, sessionRes, profileTeams, activityRows] = await cloud.withClockSkewRetry(() => Promise.all([
    cloud.listTeams(), cloud.listProfiles(), cloud.listProjects(), cloud.listAllCards(),
    cloud.listAllLinks(), cloud.listAllFiles(), cloud.getMyProfile(),
    cloud.getSession(), cloud.listProfileTeams(), cloud.listRecentActivity(),
  ]));

  // 가입 트리거가 프로필 행을 못 만든 경우 클라이언트가 직접 자기 행을 생성(자가 복구)
  let myProfile = initialProfile;
  // **세션 없이 읽은 결과로 화면을 갈지 않는다**(2026-11-09 장애 보완 · §6-21-c) — 토큰 갱신이 끊기면 같은 순간의 조회는 익명으로 나가
  // RLS가 빈 목록을 준다. 그걸 LOAD_STATE에 넣으면 워크스페이스가 통째로 빈다. 던지면 재조회는 옛 화면을 두고, 첫 로드는 오류 화면(다시 시도)이다.
  if (!sessionRes?.session) throw Object.assign(new Error('세션 없이 읽었다'), { code: 'PGRST301', human: '로그인이 풀렸어요\n새로고침하고 다시 로그인해주세요' });
  const sessionUser = sessionRes?.user;
  if (!myProfile && sessionUser) {
    try {
      myProfile = await cloud.ensureMyProfile(sessionUser);
      if (myProfile && !profiles.some(p => p.id === myProfile.id)) profiles.push(myProfile);
    } catch (e) {
      console.error('[cloud] 프로필 자가 복구 실패:', e);
    }
  }

  primeMaps(teams, profiles);

  // 참고 링크는 **주인이 둘**이다(0058) — 프로젝트 축과 카드 축. 조회는 한 번이고
  // (`listAllLinks`가 전부 읽는다) 여기서 갈래로 나눈다.
  const linksByProject = new Map();
  const linksByCard = new Map();
  links.forEach(l => {
    const [map, key] = l.card_id ? [linksByCard, l.card_id] : [linksByProject, l.project_id];
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(l);
  });

  const filesByCard = new Map();
  files.forEach(f => { if (!f.card_id) return; if (!filesByCard.has(f.card_id)) filesByCard.set(f.card_id, []); filesByCard.get(f.card_id).push(f); });

  // 잠긴 업무의 본문(0099) — 여는 사람에게만 행이 온다. **없어도 되는 값**이라 실패를 삼킨다(마이그레이션 전 · §3-4)
  const secrets = cards.some(c => c.locked)
    ? await cloud.listCardSecrets().catch((e) => { console.warn('[cloud] 잠긴 업무 본문을 못 읽었어요:', e?.message || e); return []; })
    : [];
  const secretOf = new Map((secrets || []).map(r => [r.card_id, r]));
  lockedCards = new Set(cards.filter(c => c.locked).map(c => c.id));
  const tasks = cards.map(card => {
    const t = withSecret(cardToTask(card), secretOf.get(card.id));
    t.attachments = filesByCard.get(card.id) || [];
    t.pinnedLinks = linkRows(linksByCard.get(card.id));
    return t;   // comments·activityLog는 창을 열 때 채운다(loadCardDetail)
  });

  const viewers = await viewerInfo;
  primeViewers(projects, viewers);
  const projectsApp = projects.map(p => projectToApp(p, linksByProject));
  const leaders = await leaderInfo;
  leaderIds = new Set(leaders?.ids || []);
  leaderProjects = new Set(projectsApp.filter(isLeaderOnly).map(p => p.id));
  leaderNames = [...new Set(profiles.filter(p => leaderIds.has(p.id) && !p.removed_at && !p.merged_into)
    .map(p => p.display_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));

  // **합친 계정으로 들어와도 화면에 보이는 것은 남긴 계정이다**(사용자 결정 2026-09-10 ·
  // 0061 effective_uid의 취지 — 화면에 보이는 사람은 한 명). 헤더·'내 정보'·아바타 색이
  // 이 값을 보므로, 여기서 한 번 풀어 두면 그 아래가 전부 남긴 계정으로 따라온다.
  // 팀도 남긴 계정 것이다 — 0059가 profile_teams를 그쪽으로 옮겼으니 자기 id로 찾으면
  // 빈 배열이 나온다. **`profile`(아래 return)은 바꾸지 않는다** — 그건 "내가 누구로
  // 로그인했나"이고 승인 판정·자가 복구가 그것을 본다.
  // 함정: 이 화면으로 '내 정보'를 고치면 글은 **자기(합쳐진) 행**에 써져 안 보인다(§6-34-g).
  const shownProfile = (myProfile?.merged_into && profiles.find(p => p.id === myProfile.merged_into)) || myProfile;
  myRowIds = new Set([myProfile?.id, shownProfile?.id].filter(Boolean));
  // 내 탭 차례(0108 · 남긴 계정 행) — 칸이 없으면 브라우저 값 그대로
  primeTabOrder(shownProfile?.tab_order);
  // 끈 알림(0113 · 남긴 계정 행) — 칸이 없으면 브라우저 값 그대로
  primeNotifOff(shownProfile?.notif_off);
  const leads = await teamLeads;
  // 소속 팀 여럿 (profile_teams). 테이블이 없으면 빈 배열이라 대표 팀만 남는다.
  // team(대표) = 아바타 색·기본 팀 보드, teams(전체) = '내 팀 업무' 집계
  const myTeamNames = (profileTeams || [])
    .filter(r => shownProfile && r.profile_id === shownProfile.id)
    .map(r => teamIdToName.get(r.team_id))
    .filter(Boolean);
  const primaryTeam = shownProfile?.team_id ? (teamIdToName.get(shownProfile.team_id) || '') : '';
  const allTeams = [...new Set([primaryTeam, ...myTeamNames].filter(Boolean))];
  const currentUser = shownProfile
    ? { name: shownProfile.display_name || '', team: primaryTeam || allTeams[0] || '', teams: allTeams,
        avatarUrl: httpsImage(shownProfile.avatar_url || ''),
        // 올해 내가 이끄는 팀(0107) — 설정 소속 칩이 명단과 같은 겹침 막기를 쓴다(handover.blockedSeats)
        ledTeam: leads?.byProfile.get(shownProfile.id) || null,
        leadSun: !!leads?.leadSun.has(shownProfile.id) }
    : { name: '', team: '', teams: [] };

  // 대시보드가 사람을 세우려면 프로필 목록이 화면까지 와야 한다(0019의 생일·다녀간 시각).
  // 모듈 캐시(profileIdToName 같은 것)로 두지 않고 스토어에 담는 이유: 모듈 변수는 반응형이
  // 아니라 값이 바뀌어도 다시 그려지지 않는다 — 그게 §6-21-a의 '알 수 없음'을 만든 구조다.
  // 소속 팀 전체 — 가입한 사람 목록이 대표 팀만 보여주면 겸직(찬양팀+임원진)이 안 보인다
  const teamsByProfile = new Map();
  (profileTeams || []).forEach(r => {
    const name = teamIdToName.get(r.team_id);
    if (!name) return;
    const list = teamsByProfile.get(r.profile_id);
    if (list) list.push(name); else teamsByProfile.set(r.profile_id, [name]);
  });

  const members = profiles
    // 환송한 사람은 워크스페이스의 '사람'이 아니다(0027) — 대시보드 얼굴 줄·생일·
    // '새로 온 사람'·담당자 선택기·멘션 후보에서 모두 빠진다. 환송했는데
    // "OOO님이 함께하게 되었어요"가 그대로 떠 있었다(사용자 지적).
    .filter(p => !p.removed_at)
    .filter(p => p.display_name)
    .map(p => {
      const primary = p.team_id ? (teamIdToName.get(p.team_id) || '') : '';
      return {
        id: p.id,
        name: p.display_name,
        avatarUrl: httpsImage(p.avatar_url || ''),
        birthday: p.birthday || '',            // 'MM-DD' (연도는 저장하지 않는다)
        // 시각은 **한 가지 글자 모양으로** 담는다(utils.isoTime) — 이 두 칸은 실시간
        // payload에서도 들어오는데(SYNC_MEMBER_SEEN) 그쪽 모양이 달라서, 섞이면
        // visitOrder의 문자열 비교가 어긋난다.
        lastSeenAt: isoTime(p.last_seen_at),
        joinedAt: isoTime(p.created_at),
        // 직함·역할(0030). AI가 "OOO 청년" 대신 "조해리 총무님"이라고 부르는 근거다.
        // 화면은 쓰지 않는다 — 사람 목록에 직함을 붙이면 누가 위인지가 먼저 보인다(§8).
        // 팀장은 그해 people_roles가 원본이다(0107) — 팀장 줄이 있는 해면 role_note의 'OO팀장' 낱말 대신 그 줄(aiPeople.withTeamLead)
        role: withTeamLead(p.role_note, { team: leads?.byProfile.get(p.id) || null, yearHasLeads: !!leads?.any, leadTeams: LEAD_TEAM_NAMES }),
        team: primary,
        leadSun: !!leads?.leadSun.has(p.id),
        // 대표 팀이 먼저 오게 — 그래야 목록의 첫 팀이 아바타 색 규칙과 어긋나지 않는다
        teams: [...new Set([primary, ...(teamsByProfile.get(p.id) || [])].filter(Boolean))],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  return {
    state: {
      currentUser, members,
      // 나는 리더인가(0092) — 프로젝트 머리의 자물쇠를 세울지만 가른다. 못 읽었으면 false(자물쇠 없음)
      amLeader: leaders?.amLeader === true,
      // 보는 사람 직접 선택(0105)을 쓸 수 있나 — 표를 못 읽었으면(마이그레이션 전) false라 자물쇠 판은 예전 토글이다
      viewersReady: !!viewers,
      activityFeed: (activityRows || []).map(activityFeedToApp),
      projects: normalize(projectsApp), tasks: normalize(tasks),
    },
    profile: myProfile,
  };
}

// 올해(KST) 팀장 줄 → { any, byProfile: Map(계정 id → 팀) } — 합친 계정은 남긴 계정으로 본다(명단은 남긴 계정에 이어진다)
const LEAD_TEAM_NAMES = Object.keys(CONFIG.TEAMS).filter(t => t.endsWith('팀'));
async function loadTeamLeads() {
  if (!supabase) return null;
  const year = Number(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 4));
  const { data, error } = await supabase.from('people_roles').select('role, team, people!inner(profile_id)')
    .eq('year', year).in('role', ['team_lead', 'lead_sunjang']);
  if (error) throw error;
  const byProfile = new Map();
  for (const r of data || []) if (r.people?.profile_id && r.team) byProfile.set(r.people.profile_id, r.team);
  // leadSun: 올해 숲장의 계정 — 소속 줄이 '숲지기' 대신 '숲장'으로 적는다(config.teamLine)
  const leadSun = new Set((data || []).filter(r => r.role === 'lead_sunjang').map(r => r.people?.profile_id));
  return { any: (data || []).some(r => r.role === 'team_lead'), byProfile, leadSun };
}

// 활동 한 건 → 피드 줄. 카드 제목은 여기서 붙이지 않는다 — 스토어의 tasks가 이미 알고,
// 제목이 바뀌면 피드도 따라와야 하므로 화면에서 찾는 쪽이 맞다.
const activityFeedToApp = (a) => ({
  id: a.id,
  // 이름 말고 **id도** 싣는다 — 화면이 "이 사람이 마지막으로 움직인 시각"을 그 사람의
  // '다녀감'에 겹쳐 쓴다(utils.mergeActivitySeen). 이름으로 짝을 지으면 동명이인에서
  // 어긋나고, 이름이 바뀐 사람은 짝을 잃는다.
  actorId: a.actor_id || null,
  actorName: profileIdToName.get(a.actor_id) || '이름 미상',
  action: a.action,
  cardId: a.card_id || null,
  projectId: a.project_id || null,
  at: a.created_at,
});

// 피드만 다시 읽기 — activity 실시간 이벤트가 이걸 부른다(전체 재조회가 아니다, §6-21)
export async function loadActivityFeed() {
  const rows = await cloud.listRecentActivity();
  return (rows || []).map(activityFeedToApp);
}

// 탭 줄 앞 칸의 재료(services/tabRank.js) — 최근 days일의 프로젝트 활동을 [{ projectId, actor, at }]로.
// **합친 계정은 남긴 계정으로 센다** — 한 사람이 두 계정으로 움직였다고 '두 명'이 되면
// 혼자 쓴 프로젝트가 앞 칸에 오른다(0060 merged_into · 담당자 변환과 같은 규칙).
export async function loadTabActivity(days, now = Date.now()) {
  const since = new Date(now - days * 86400000).toISOString();
  const rows = await cloud.listProjectActivitySince(since);
  return (rows || []).filter(r => r.actor_id).map(r => ({
    projectId: r.project_id,
    actor: profileRows.get(r.actor_id)?.merged_into || r.actor_id,
    at: r.created_at,
  }));
}

// ── 카드 1건 읽기 ────────────────────────────────────────────────────────────
// 업무 창을 열 때의 상세(댓글·활동). 초기 로드에서 빠진 것을 여기서 채운다.
export async function loadCardDetail(cardId) {
  const [comments, activity, reactions] = await cloud.withClockSkewRetry(() => Promise.all([
    cloud.listComments(cardId), cloud.listCardActivity(cardId),
    // 반응은 **없어도 되는 값**이라 실패를 여기서 삼킨다 — 마이그레이션(0032)이
    // 아직 안 나간 환경에서 이 조회가 던지면 Promise.all이 통째로 깨져서
    // 댓글·활동까지 안 보인다(업무 창이 빈 채로 열린다).
    cloud.listCardReactions(cardId).catch(() => []),
  ]));
  const reactionsBy = new Map();
  for (const r of reactions || []) {
    const list = reactionsBy.get(r.comment_id);
    if (list) list.push(r); else reactionsBy.set(r.comment_id, [r]);
  }
  return {
    comments: (comments || []).map(c => commentToApp(c, reactionsBy)),
    activityLog: (activity || []).map(activityToApp),
  };
}

// 실시간으로 카드가 바뀌었을 때 그 한 건만 다시 읽어 덮어쓸 필드.
// 댓글·활동·첨부는 넘기지 않는다 — 스토어에 이미 담아둔 것을 지우지 않기 위해.
// 이미 지워진 카드면 null.
export async function loadCardPatch(cardId) {
  const card = await cloud.withClockSkewRetry(() => cloud.getCard(cardId));
  if (!card) return null;
  if (card.locked) lockedCards.add(cardId); else lockedCards.delete(cardId);
  // 잠긴 업무면 내가 열 수 있는지(card_secrets 행이 오나)까지 — 잠그고 푸는 순간·맞힌 뒤에 이 길로 다시 읽는다(0099)
  const secret = card.locked ? await cloud.getCardSecret(cardId).catch(() => null) : null;
  const { comments, activityLog, attachments, ...patch } = withSecret(cardToTask(card), secret);
  return patch;
}

// ── 앱 → DB 쓰기 (컨트롤러가 로컬 반영 후 호출; id는 로컬 uuid 재사용) ───────
// 앱 칸 → DB 칸. 바뀐 칸만 보낼 때 이 표로 고른다(teams·assignees 조인은 cardUpsertCloud가 따로).
const CARD_COLS = {
  projectId: ['project_id'], title: ['title'], content: ['description'], status: ['status'],
  startDate: ['start_date'], dueDate: ['due_date'], assignees: ['assignees'], position: ['position'],
  subtasks: ['subtasks'], dependsOn: ['depends_on'], teams: [],
};
const pickCols = (patch, keys) => Object.fromEntries(
  keys.flatMap(k => CARD_COLS[k] || []).map(c => [c, patch[c]]));
const cardPatch = (task) => ({
  project_id: task.projectId,
  title: task.title,
  description: task.content || null,
  status: statusToDb(task.status),
  start_date: task.startDate || null,
  due_date: task.dueDate || null,
  assignees: task.assignees || [],
  position: task.position ?? 0,
  // 이름이 빈 줄은 버리고, 맡은 사람·기한은 싣는다(utils.subtasksForDb 머리말)
  subtasks: subtasksForDb(task.subtasks),
  depends_on: Array.isArray(task.dependsOn) ? task.dependsOn : [],
});

// 모든 쓰기 경로도 시계 오차(PGRST303) 재시도로 감싼다
const write = cloud.withClockSkewRetry;

// 표시명 → 프로필 id. 담당자 선택기는 등록된 멤버만 고를 수 있으므로 여기서
// 못 찾는 이름은 프로필이 사라진 경우뿐이고, 그때는 조인 행 없이 cards.assignees
// 컬럼에만 남는다(cardToTask가 폴백으로 읽는다).
// ponytail: 표시명이 같은 사람이 둘이면 첫 번째로 붙는다. 이 앱은 담당자·멘션·
// 아바타가 전부 이름 기준이라 어차피 두 사람을 구분하지 못한다 — 구분이 필요해지면
// 선택기가 id를 다루도록 고쳐야 하고, 그때 여기도 같이 고친다.
const assigneeIdsOf = (names = []) => {
  const nameToIds = nameToIdsMap();
  return [...new Set(names.map(n => nameToIds.get(n)?.[0]).filter(Boolean))];
};

// 카드 쓰기가 끝났는지 기다릴 수 있게 약속을 담아 둔다.
// 컨트롤러는 화면을 먼저 그리려고 이 쓰기를 기다리지 않는데(handleSaveTask),
// 새 업무의 첨부는 files.card_id가 cards를 참조하므로 **카드 행이 먼저 있어야** 한다.
// 기다리지 않고 올리면 외래키 위반으로 첨부가 통째로 실패한다.
const cardWrites = new Map();
// 같은 업무의 쓰기가 연달아 실패하면 다음 쓰기는 물러나며 보낸다(services/backoff.js · 2026-11-09 장애 보완 · §6-21-c)
const cardBackoff = createFailBackoff();
const paced = async (id, run) => {
  const ms = cardBackoff.wait(id);
  if (ms) await cloud.sleep(ms);
  try { const r = await run(); cardBackoff.ok(id); return r; } catch (e) { cardBackoff.fail(id); throw e; }
};
// 성공이면 true, 실패면 false로 끝난다 — 기다리는 쪽이 "카드가 저장되지 않았다"를
// 자기 문구로 말할 수 있어야 한다(예전에는 첨부가 files_card_id_fkey 원문을 그대로 띄웠다).
export function cardWritePromise(id) { return cardWrites.get(id) || Promise.resolve(true); }

// changed: 바뀐 앱 칸 목록(utils.taskChangedKeys) — 없으면(새 업무·옛 호출) 전부 보낸다.
// base: 고치기 전 카드. 하위 업무가 바뀌었으면 **보내기 직전에 서버의 지금 목록을 읽어 줄 단위로
// 합친다**(utils.mergeSubtasks) — 둘이 서로 다른 줄을 체크해도 한쪽이 풀리지 않게.
export async function cardUpsertCloud(task, isNew, { changed = null, base = null } = {}) {
  if (!isNew && changed) {
    if (!changed.length) return null;               // 바뀐 게 없으면 쓰지 않는다
    const before = cardWrites.get(task.id);
    const p = (async () => {
      const patch = pickCols(cardPatch(task), changed);
      // **같은 카드의 쓰기는 한 줄로 선다**(UX 감사 2026-10-27 · PITFALLS 70-a) — 업무 창에서 칸을 빨리 두 번 바꾸면 두 쓰기가 겹쳐
      // 늦게 닿은 앞 쓰기가 서버에 중간 값을 남길 수 있었다. 하위 업무는 여기에 더해 앞 쓰기가 들어간 뒤에 서버 목록을 읽는다 —
      // 안 기다리면 연달아 체크한 두 줄 중 앞 줄을 '내가 안 고친 줄'로 보고 서버의 옛 값(미체크)으로 되돌렸다(감사 2026-10-23)
      await before;
      if (changed.includes('subtasks') && base) {
        let now = await write(() => cloud.getCard(task.id)).catch(() => null);
        // 잠긴 업무(0100)는 하위 업무가 card_secrets에 있다 — cards 쪽 '[]'과 합치면 남의 줄을 지운 것으로 읽힌다
        if (now?.locked) now = await cloud.getCardSecret(task.id).catch(() => null);
        if (now) patch.subtasks = subtasksForDb(mergeSubtasks(base.subtasks, task.subtasks, now.subtasks));
      }
      const teamIds = changed.includes('teams') ? (task.teams || []).map(n => teamNameToId.get(n)).filter(Boolean) : undefined;
      const assigneeIds = changed.includes('assignees') && profileIdToName.size ? assigneeIdsOf(task.assignees) : undefined;
      return paced(task.id, () => write(() => cloud.updateCard(task.id, patch, teamIds, assigneeIds)));
    })();
    cardWrites.set(task.id, p.then(() => true, () => false));
    return p;
  }
  const teamIds = (task.teams || []).map(n => teamNameToId.get(n)).filter(Boolean);
  // 프로필 맵이 비어 있으면(=아직 로드되지 않았다) 이름을 id로 바꿀 수 없다.
  // 그때 빈 배열을 넘기면 updateCard가 담당자 조인 행을 통째로 지운다 → undefined를
  // 넘겨 "건드리지 말라"로 둔다. 지금 흐름에서는 로드 후에만 저장하지만,
  // 조용히 데이터가 지워지는 모양은 남겨두지 않는다.
  const assigneeIds = profileIdToName.size ? assigneeIdsOf(task.assignees) : undefined;
  const p = isNew
    ? write(() => cloud.createCard({ id: task.id, ...cardPatch(task) }, teamIds, assigneeIds))
    : paced(task.id, () => write(() => cloud.updateCard(task.id, cardPatch(task), teamIds, assigneeIds)));
  // 실패도 '끝남'으로 본다 — 기다리는 쪽(첨부 업로드)이 영영 매달리면 안 된다.
  // 카드가 없으면 업로드가 자기 오류로 실패하고 그 문구가 화면에 뜬다.
  cardWrites.set(task.id, p.then(() => true, () => false));
  return p;
}
export async function cardDeleteCloud(id) { return write(() => cloud.deleteCard(id)); }
export async function cardSummaryCloud(id, text) { return write(() => cloud.setCardSummary(id, text)); }

export async function activityAddCloud(entries, projectId, cardId) {
  for (const e of entries) {
    await write(() => cloud.insertActivity({ id: e.id, project_id: projectId, card_id: cardId, action: e.action }));
  }
}

export async function commentAddCloud(comment, cardId) {
  return write(() => cloud.addComment(cardId, comment.text, comment.parentId || null, comment.id));
}
export async function commentUpdateCloud(commentId, text) { return write(() => cloud.updateComment(commentId, text)); }
// 반응 켜기·끄기(0032). 화면은 먼저 그려 두고 이걸 부른다 — 실패하면 부르는 쪽이 되돌린다.
export async function commentReactionCloud(commentId, kind, on) {
  return write(() => (on ? cloud.addCommentReaction(commentId, kind) : cloud.removeCommentReaction(commentId, kind)));
}
export async function commentDeleteCloud(commentId) { return write(() => cloud.deleteComment(commentId)); }
// 고정 · 해결(0114 · services/commentMarks.js가 부른다) — 화면은 먼저 그려 두고, 실패하면 부르는 쪽이 되돌린다.
export async function commentPinCloud(commentId, on) { return write(() => cloud.setCommentPin(commentId, on)); }
export async function commentResolveCloud(commentId, on) { return write(() => cloud.setCommentResolved(commentId, on)); }

// 리더만 보는 원본을 복제하면(controllers.handleDuplicateProject) 처음부터 리더만으로 만든다 — 업무가 들어가기 전에(0092 ·
// 리더가 아니면 DB 트리거가 'all'로 되돌린다). 그 밖의 새 프로젝트는 지금처럼 visibility를 보내지 않는다(DB 기본값 'all').
// 직접 선택(0105) 원본의 복제도 같다(합치기 2026-10-17): 'custom'으로 만들고 업무를 넣기 전에 같은 고른 사람·팀 칩을 싣는다
// (set_project_viewers). 리더가 아니면 트리거가 'all'로 되돌리므로 그 빈 프로젝트를 지우고 실패로 돌려준다(42501) — 고른 사람만
// 보던 업무 본문이 공개 프로젝트로 나가지 않게(닫힌 쪽). 고른 사람을 못 실으면 같은 길로 지운다.
export async function projectCreateCloud(project) {
  const leaders = isLeaderOnly(project);
  const custom = isCustomOnly(project);
  const saved = await write(() => cloud.createProject({
    id: project.id, name: project.title, position: project.position ?? 0,
    year: project.year ?? new Date().getFullYear(),
    ...(leaders ? { visibility: LEADERS } : custom ? { visibility: CUSTOM } : {}),
  }));
  if (leaders && isLeaderOnly(saved)) leaderProjects.add(project.id);
  if (!custom) return saved;
  try {
    if (!isCustomOnly(saved)) throw Object.assign(new Error('직접 선택 프로젝트는 리더만 만든다'), { code: '42501' });
    customProjects.add(project.id);
    await projectVisibilityCloud(project.id, { visibility: CUSTOM, viewers: project.viewers || [], viewerTeams: project.viewerTeams || [] });
  } catch (e) {
    customProjects.delete(project.id);
    await write(() => cloud.deleteProject(project.id)).catch(err => console.warn('[cloud] 복제한 빈 프로젝트 지우기 실패:', err?.message || err));
    throw e;
  }
  return saved;
}
// DB 컬럼명은 name (앱에서는 title로 부른다)
export async function projectRenameCloud(id, title, year) {
  const saved = await write(() => cloud.updateProject(id, { name: title, ...(year ? { year } : {}) }));
  // 드라이브 폴더 이름도 따라간다(CRUD 싱크). 폴더가 아직 없으면 만들지 않는다 —
  // 파일을 한 번도 안 올린 프로젝트에 빈 폴더를 만들 이유가 없다.
  // 실패해도 이름 변경 자체는 성공이다(드라이브 미설정 환경도 있다).
  if (saved?.drive_folder_id) {
    cloud.renameDriveFolder(saved.drive_folder_id, title)
      .catch(e => { if (!e.notConfigured) console.error('[drive] 폴더 이름 변경 실패:', e); });
  }
  return saved;
}

// 업무 폴더 이름을 제목에 맞춘다(0026). 조용히 실패한다 — 이름이 안 맞는 것보다
// 저장이 막히는 쪽이 훨씬 나쁘다.
export function renameCardFolder(folderId, title) {
  cloud.renameDriveFolder(folderId, title)
    .catch(e => { if (!e.notConfigured) console.error('[drive] 업무 폴더 이름 변경 실패:', e); });
}

// 이 프로젝트의 드라이브 폴더를 확보하고 projects.drive_folder_id에 적어 둔다.
// 첫 업로드 때 한 번만 돌면 되고, 그 뒤로는 id로 바로 올린다(이름을 바꿔도 안 갈라진다).
export async function ensureProjectFolder(project) {
  if (project?.driveFolderId) return project.driveFolderId;
  try {
    const { folderId } = await cloud.ensureDriveFolder(project.title, null);
    if (!folderId) return null;
    await write(() => cloud.updateProject(project.id, { drive_folder_id: folderId }));
    // 스토어는 여기서 건드리지 않는다. cloudSync는 `cloud.js`만 가짜로 바꿔치고
    // 노드에서 도는 검사(assignees·push)가 있어서, 스토어를 import하면 그 경로가
    // 통째로 깨진다(실제로 깨져서 이 주석이 생겼다). projects는 실시간 구독이
    // 전체 재조회로 받으므로 값은 곧 스토어에 들어오고, 이번 업로드는 방금 받은
    // folderId를 지역 변수로 그대로 쓴다.
    return folderId;
  } catch (e) {
    if (!e.notConfigured) console.error('[drive] 폴더 확보 실패:', e);
    return null;
  }
}
// 업무 폴더를 **파일 바이트가 오가기 전에** 확보하고 cards.drive_folder_id에 적어 둔다.
//
// 왜 따로 빼나: 예전에는 업로드 한 번이 "업무 폴더 만들기 + 파일 쓰기"를 같이 했다.
// 실측(2026-08-28)으로 폴더 만들기만 3.5초, 3MB 파일 쓰기가 8.5초다 — 둘을 한 호출에
// 묶으면 가장 흔한 경로(새 프로젝트 → 새 업무 → 첫 첨부)가 제일 오래 걸리고, 그때
// 시간 제한에 걸려 "드라이브가 응답하지 않아요"가 떴다(사용자 신고).
// 나눠 두면 무거운 호출이 파일 쓰기 하나만 하고, 폴더 id가 **파일보다 먼저** 저장돼
// 다음 업로드가 같은 이름 폴더를 또 만드는 일도 없어진다.
//
// 실패해도 null을 돌려주고 업로드는 진행한다 — 스크립트가 이름으로 폴더를 찾는
// 폴백이 있어서 파일은 제자리에 간다. 폴더 id를 못 적는 것뿐이다.
export async function ensureCardFolder(project, card) {
  if (card?.driveFolderId) return card.driveFolderId;
  if (!card?.id || !card?.title) return null;
  try {
    // path로 프로젝트/업무 두 겹을 한 번에 만든다(ensureFolder는 folderId를 주면
    // 그 폴더 자체를 돌려주므로, 그 아래 한 겹을 더 파려면 path여야 한다).
    const { folderId } = await cloud.ensureDriveFolder(
      project?.name || project?.title, null,
      [project?.name || project?.title || '기타', card.title],
    );
    if (!folderId) return null;
    await write(() => cloud.setCardFolder(card.id, folderId));
    return folderId;
  } catch (e) {
    if (!e.notConfigured) console.error('[drive] 업무 폴더 확보 실패:', e);
    return null;
  }
}

export async function projectArchiveCloud(id, archived) { return write(() => cloud.updateProject(id, { archived })); }
// 보는 사람 바꾸기(0092 · 0105) → 저장된 값. next: 'all' | 'leaders' | { visibility: 'custom', viewers(이름), viewerTeams }.
// 리더가 아니면 DB 트리거가 옛 값으로 되돌리므로(직접 선택은 함수가 42501) 돌려받은 행이 곧 사실이다.
// 리더가 아닌·고르지 않은 화면은 이 변경을 실시간으로 못 받는다 — 공개 채널에 id만 알린다(notify.js · 받은 쪽이 다시 읽는다).
// 누가·언제(visibility_by·visibility_at)는 DB 트리거가 적는다(0099 — 위조 못 함) · 돌려받은 행 그대로 싣는다.
// 직접 선택은 set_project_viewers 한 번(고른 사람 · 팀 칩 · 나는 늘 남는다) 뒤 고른 사람과 볼 수 있는 사람을 다시 읽는다 —
// DB가 넣은 대로(나 · 환송 빼기) 화면과 알림 받는 사람이 같이 선다.
export async function projectVisibilityCloud(id, next) {
  const want = typeof next === 'string' ? next : next?.visibility;
  const saved = want === CUSTOM
    ? await write(() => cloud.setProjectViewers(id, viewerIdsOfNames(next.viewers), next.viewerTeams || []))
    : await write(() => cloud.updateProject(id, { visibility: want }));
  const v = visibilityOf(saved);
  if (v === LEADERS) leaderProjects.add(id); else { leaderProjects.delete(id); leaderAud.delete(id); }
  if (v === CUSTOM) customProjects.add(id); else { customProjects.delete(id); customAud.delete(id); }
  if (v === CUSTOM) {
    const [rows, auds] = await Promise.all([cloud.listProjectViewers(), cloud.projectAudiences([id])]);
    viewerIdsOf.set(id, (rows || []).filter(r => r.project_id === id).map(r => r.profile_id));
    const aud = (auds || []).find(r => r.project_id === id);
    if (aud) customAud.set(id, new Set(aud.profile_ids || [])); else customAud.delete(id);
  }
  cloud.announceProjectVisibility(id).catch(e => console.warn('[cloud] 보는 사람 바뀜 알리기 실패:', e?.message || e));
  return { visibility: v, visibilityBy: saved?.visibility_by || null, visibilityAt: saved?.visibility_at || null,
    viewers: (viewerIdsOf.get(id) || []).map(pid => profileIdToName.get(pid)).filter(Boolean),
    viewerTeams: Array.isArray(saved?.viewer_teams) ? saved.viewer_teams : [] };
}

// ── 업무 잠금 (0099) ────────────────────────────────────────────────────────
// 판정·비교는 서버(lock_card · unlock_card · unlock_owner). 끝나면 그 카드를 다시 읽어(loadCardPatch — card_secrets까지)
// 돌려준다 — 부르는 쪽이 SYNC_TASK로 얹는다. 남의 화면은 cards UPDATE 실시간으로 같은 길을 탄다(잠그고 풀 때 본문을 옮기며
// 행이 바뀐다 · 맞힌 것은 나에게만이라 실시간이 없다 — 그래서 여기서 다시 읽는다).
// 본문 거울 쓰기는 그대로 cards.description이다 — 잠긴 동안은 DB 트리거(trg_cards_lock_mirror)가 card_secrets로 돌린다.
export async function lockCardCloud(id, pw) {
  await write(() => cloud.lockCard(id, pw));
  lockedCards.add(id);
  return loadCardPatch(id);
}
// 맞으면 다시 읽은 카드 · 틀렸거나 1분 5회를 넘었으면 null
export async function unlockCardCloud(id, pw) {
  if (!(await write(() => cloud.unlockCard(id, pw)))) return null;
  return loadCardPatch(id);
}
export async function unlockOwnerCloud(id) {
  await write(() => cloud.unlockOwner(id));
  return loadCardPatch(id);
}
// ── 비밀번호 재설정 요청 (0106) ────────────────────────────────────────────
// 그 업무의 요청 → { mine: 내가 했나, by: 가장 최근에 요청한 사람 이름(마스터 화면 한 줄), at, count }.
// RLS가 본인 행만(마스터는 전부) 준다. 표가 없으면(0106 전) 던진다 — 업무 창이 삼키고 '비밀번호를 까먹었어요'를 세우지 않는다.
export async function loadLockAsk(cardId) {
  const [rows, uid] = await Promise.all([cloud.listLockRequests(cardId), myUserId()]);
  const keep = profileRows.get(uid)?.merged_into || uid;
  const list = rows || [];
  return { mine: !!uid && list.some(r => r.profile_id === uid || r.profile_id === keep),
    by: list[0] ? (profileIdToName.get(list[0].profile_id) || '') : '', at: list[0]?.at || null, count: list.length };
}
// 못 여는 사람의 요청 — 알림 행은 DB 함수가 마스터에게 넣는다(위조 못 하게 INSERT 정책 밖 · 0106). 첫 요청이면 그 마스터 id가
// 돌아오고, 푸시는 앱 알림과 같은 길(/api/push)로 그 id에만 부탁한다(미리보기 없음 — 잠긴 업무 · 서버도 비운다).
export async function requestLockResetCloud(cardId, { actorName = '', projectId = null } = {}) {
  const ids = await write(() => cloud.requestLockReset(cardId));
  if (ids.length) void cloud.requestPush(ids, { kind: 'lock_reset', actorName, cardId, projectId, preview: '' });
  return ids;
}
// 마스터의 새 비밀번호 설정(0106 reset_card_lock — 해시는 서버 · 요청은 트리거가 걷는다 · 맞혀 둔 계정은 그대로)
export async function resetCardLockCloud(cardId, pw) {
  return write(() => cloud.resetCardLock(cardId, pw));
}
export async function projectDeleteCloud(id) { return write(() => cloud.deleteProject(id)); }

// ── 휴지통(0104) — 지우기는 지운 표시(DB 함수 · 없으면 예전 삭제 — cloud/board.js) ─────────────
// 지운 업무·프로젝트의 UPDATE는 남에게 실시간으로 안 간다(받는 사람의 SELECT 정책이 가린다) — 공개 채널에 id만 알린다(notify.js).
export async function cardTrashCloud(id) {
  const r = await write(() => cloud.trashCard(id));
  cloud.announceTrashed('task', id).catch(e => console.warn('[cloud] 휴지통 알리기 실패:', e?.message || e));
  return r;
}
export async function projectTrashCloud(id) {
  const r = await write(() => cloud.trashProject(id));
  cloud.announceTrashed('project', id).catch(e => console.warn('[cloud] 휴지통 알리기 실패:', e?.message || e));
  return r;
}
// 휴지통 줄 → 화면 줄(지운 사람 이름은 프로필 맵 — 합친 계정은 남긴 이름)
export async function trashListCloud() {
  const rows = await write(() => cloud.listTrash());
  return itemsFromRows(rows, profileName);
}
// → 'ok' | 'no-project'
export async function restoreTrashCloud(kind, id) { return write(() => cloud.restoreTrash(kind, id)); }

// 탭 드래그가 정한 순서 저장 — 바뀐 행만 넘어온다(몇 건 안 된다).
// 컬럼 하나짜리 갱신이라 겹쳐 써도 마지막 것이 남을 뿐 깨지지 않는다(§6-27과 같은 성질).
export async function projectOrderCloud(orders) {
  for (const { id, position } of orders) {
    await write(() => cloud.updateProject(id, { position }));
  }
}

// 보드 컬럼 안 순서(0024). 바뀐 카드만 넘어온다. 차례대로 쓰고 하나가 실패하면 뒤는 보내지 않는다(부르는 쪽이 다 되돌린다).
// 카드마다는 그 카드의 다른 쓰기(cardUpsertCloud — 상태 저장 등) 뒤에 선다 — 빨리 두 번 끌면 앞 순서가 늦게 닿아 뒤 순서를 덮었다(PITFALLS 70-a).
export async function cardOrderCloud(orders) {
  let prev = Promise.resolve();
  const runs = orders.map(({ id, position }) => {
    const before = cardWrites.get(id);
    const p = prev.then(() => before).then(() => write(() => cloud.setCardPosition(id, position)));
    cardWrites.set(id, p.then(() => true, () => false));
    prev = p;
    return p;
  });
  await Promise.all(runs);
}

// 주인은 프로젝트이거나 카드다(0058) — 부르는 쪽이 `{projectId}` 또는 `{cardId}`를 준다.
export async function linkAddCloud(owner, link) { return write(() => cloud.addLink(owner, link.title, link.url, link.id)); }
export async function linkRemoveCloud(id) { return write(() => cloud.removeLink(id)); }
// 참고 링크의 화면 가림용 비밀번호(0053). 빈 값이면 푼다. 고친 행을 그대로 돌려주므로
// 부르는 쪽이 스토어의 그 링크만 갈아 끼운다(실시간 재조회를 기다리면 건 사람 화면이
// 몇 초 동안 안 걸린 것처럼 보인다 — 첨부의 PasswordSetter가 하는 것과 같다).
export async function linkSetPasswordCloud(id, pw) { return write(() => cloud.setLinkPassword(id, pw)); }

// teams(여러 팀)를 주면 profile_teams까지 갱신한다. 대표 팀은 그 중 첫 번째.
// **합친 계정으로 들어와 고치면 자기(합쳐진) 행에 써진다**(§6-34-g). 화면은 남긴 계정을
// 보여주므로(loadCloudState의 shownProfile) 고쳐도 아무 변화가 없다. 남긴 행에 쓰려면
// `profiles_update` 정책이 `auth.uid() = id`라서 DB가 막는다 — 0061은 그 정책을
// 안 건드렸다. 고치지 않고 함정으로 남긴 자리다(사용자 결정 2026-09-10).
export async function profileUpdateCloud({ name, team, teams, avatarUrl }) {
  const list = (teams && teams.length ? teams : [team]).filter(Boolean);
  const patch = { display_name: name };
  // undefined = 사진을 안 건드림. '기본으로'는 빈 문자열을 보내 null로 지운다
  // (그러면 다시 이름 첫 글자 원이 된다).
  if (avatarUrl !== undefined) patch.avatar_url = avatarUrl || null;
  const teamId = list[0] ? teamNameToId.get(list[0]) : null;
  if (teamId) patch.team_id = teamId;
  return write(async () => {
    const saved = await cloud.updateMyProfile(patch);
    // 명단 사람 먼저(0111) — 겹침(23514)이면 여기서 멈춰 계정 쪽 소속도 그대로 둔다
    await cloud.setMyPersonTeams(list);
    await cloud.setMyTeams(list.map(t => teamNameToId.get(t)).filter(Boolean));
    return saved;
  });
}

// ── 실시간 구독 라우팅 ───────────────────────────────────────────────────────
// 예전에는 어떤 변경이든 "워크스페이스 전체 재조회" 하나로 처리했다. 카드 한 장을
// 드래그하면 접속한 모든 사람이 전체를 다시 읽었다(쿼리 11개). 표에 따라 갈라
// 필요한 만큼만 읽는다.
//   cards        → 그 카드 1건만 다시 읽기 (삭제는 바로 제거)
//   comments/files/comment_reactions → 목록 화면에 안 나오는 데이터
//                → 열려 있는 업무 창일 때만 상세 갱신(files의 주보 송폼·모임 보고서는 업무와 상관없어 건너뛴다)
//   activity     → INSERT면 그 한 줄을 피드 앞에 얹기(onActivityFeed(entry)), 그 밖은 피드만 다시 읽기
//   profiles     → 다녀간 시각만 바뀐 UPDATE(심장박동)면 그 사람 한 칸만 스토어에 얹기,
//                  그 밖의 변경(가입·이름·사진·팀·승인)은 전체 재조회
//   그 외(projects·resource_links) → 전체 재조회 (드문 변경) — 보는 사람 알림(broadcast · 0092)도 projects로 온다
//   휴지통 알림(broadcast · 0104 — eventType 'TRASHED')은 업무면 cards 갈래(그 업무 다시 읽기), 프로젝트면 전체 재조회 + onTrash
// comments의 DELETE payload에는 card_id가 없다(replica identity가 PK뿐) → cardId가
// 비면 "지금 열려 있는 카드"로 본다. 호출부가 그렇게 처리한다.
// onReconnect: 채널이 끊겼다가 다시 붙었을 때 한 번(realtimeStatus.reconnectWatcher) — 폰이 잠든 사이의
// 변경은 이벤트로 오지 않으니 부르는 쪽이 따라잡기 읽기를 한다. 처음 붙을 때는 부르지 않는다.
const profileListeners = new Set();
export const onProfilesChanged = (fn) => { profileListeners.add(fn); return () => profileListeners.delete(fn); };

export function subscribeWorkspace({ onCard, onCardDelete, onCardDetail, onActivityFeed, onMemberSeen, onFullReload, onReconnect, onTrash }) {
  return cloud.subscribeAll((payload) => {
    const table = payload?.table;
    const row = payload?.new || {};
    const old = payload?.old || {};
    // 휴지통(0104) — 남이 지웠다는 알림(broadcast · notify.js). 업무는 아래 cards 갈래가 다시 읽어 걷고(RLS가 행을 안 준다),
    // 프로젝트는 아래 전체 재조회로 간다. 내 휴지통 줄은 따로 다시 읽는다.
    if (payload?.eventType === 'TRASHED') onTrash?.();
    if (table === 'cards') {
      if (payload.eventType === 'DELETE') onCardDelete(old.id);
      else onCard(row.id || old.id);
      return;
    }
    // comment_reactions에는 card_id가 아예 없다(INSERT·DELETE 둘 다) — comments의
    // DELETE와 같은 처리로 떨어진다: cardId가 비면 "지금 열려 있는 카드"다.
    if (table === 'comments' || table === 'files' || table === 'comment_reactions') {
      // files에는 주보 송폼도 들어 있다(0047 · service_id). 그건 업무 화면과 아무
      // 상관이 없으므로 여기서 끝낸다 — 안 그러면 송폼 한 장에 접속자 전원이 열어 둔
      // 업무의 상세를 다시 읽는다. (DELETE payload에는 PK뿐이라 못 가리는데, 그때는
      // 지금까지의 '열려 있는 카드 다시 읽기'와 같은 값이라 손해가 없다.)
      // 모임 활동 보고서(0093 · meeting_id · card_id 없음)도 같은 이유로 끝낸다 — 업무 창이 열린 채 보고서를
      // 올리면 열린 업무를 한 번 더 읽었다(20차 ⑥).
      if (row.service_id || row.meeting_id) return;
      onCardDetail(row.card_id || old.card_id || null);
      return;
    }
    // 활동은 대시보드 피드만 다시 읽는다(쿼리 1개). 전체 재조회로 흘리면 저장 한 번에
    // 기록이 여러 건이라 모든 접속자가 그때마다 워크스페이스를 다시 읽게 된다.
    // **INSERT는 읽지도 않는다**(2026-09-24) — payload.new가 곧 피드 한 줄이라(listRecentActivity와
    // 같은 칸) 피드 줄 모양으로 바꿔 넘기고, 부르는 쪽이 앞에 얹는다. 지움·고침은 null(다시 읽기).
    if (table === 'activity') {
      const entry = payload.eventType === 'INSERT' && row.id ? activityFeedToApp(row) : null;
      onActivityFeed?.(entry);
      return;
    }
    // **다녀간 시각만 바뀐 profiles UPDATE는 심장박동이다**(§4.8 · 사람마다 5분에 한 번).
    // 그것까지 전체 재조회로 흘리면 접속자 전원이 5분마다 워크스페이스를 통째로 다시
    // 읽는다(Egress). 그 사람의 그 칸만 스토어에 얹고 끝낸다 — 이름·사진·팀·승인
    // 같은 다른 칸이 같이 바뀌었으면 seenOnlyChange가 false라 아래 전체 재조회로 간다.
    // 직전 행이 필요해서 profileRows(마지막으로 읽은 행)를 같이 본다.
    if (table === 'profiles' && payload.eventType === 'UPDATE' && onMemberSeen) {
      const prev = profileRows.get(row.id);
      if (prev && seenOnlyChange(prev, row)) {
        profileRows.set(row.id, row);
        onMemberSeen({ id: row.id, lastSeenAt: isoTime(row.last_seen_at) });
        return;
      }
      // 남이 자기 탭 차례·끈 알림만 바꿨다(그 사람 화면만 읽는 칸) — 재조회하지 않는다(2026-11-09 장애 보완)
      if (prev && !myRowIds.has(row.id) && personalOnlyChange(prev, row)) {
        profileRows.set(row.id, row);
        if (!sameSeen(prev, row)) onMemberSeen({ id: row.id, lastSeenAt: isoTime(row.last_seen_at) });
        return;
      }
    }
    // 멤버 관리 화면은 자기 목록(승인 대기·환송 포함 — 스토어에는 없다)을 따로 들고 있다 — 가입·수락·
    // 이름·사진이 바뀌면 알려서 새로고침 없이 따라오게 한다(2026-09-30). 박동은 위에서 이미 끝났다.
    if (table === 'profiles') profileListeners.forEach(fn => fn());
    // 나머지(projects · resource_links · profiles)는 전체 재조회.
    // profiles가 여기로 오는 것이 중요하다 — primeMaps가 다시 돌아야 새로 가입한 사람의
    // id→이름이 이 탭에 생긴다(0018). 카드 1건만 다시 읽는 경로로 옮기면 안 된다.
    onFullReload();
  }, reconnectWatcher(onReconnect));
}

// Supabase 에러를 사람이 읽을 한 줄로 (message + code + details)
export function formatCloudError(err) {
  if (!err) return '알 수 없는 오류';
  const parts = [];
  if (err.message) parts.push(err.message);
  if (err.code) parts.push(`code ${err.code}`);
  if (err.details) parts.push(err.details);
  if (err.hint) parts.push(err.hint);
  return parts.length ? parts.join(' · ') : String(err);
}
