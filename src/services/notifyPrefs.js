// ============================================================================
// 알림 종류별 설정 — 갈래 넷과 그 안의 항목(v5 2묶음 · 사용자 승인 시안 mock/b3 · 0113 · 순수 모듈 · import 0)
// ----------------------------------------------------------------------------
// 알림 kind(services/notifyText.js)를 사람이 고르는 갈래로 묶는다. 화면(알림 종 안 '알림 설정')과
// 걸러 보이기(filterNotifs)와 **api/push.js의 푸시 거르기(notifAllowed)**가 이 표 한 벌을 본다. 노드 검사(tests/logcheck-live · push)가 그대로 들인다.
//   · 끈 것은 문자열 배열 하나(`off`) — 갈래를 끄면 'task', 항목만 끄면 'task.mention'.
//     갈래가 꺼지면 그 안의 항목은 값과 상관없이 꺼진다(항목 값은 남겨 둔다 — 갈래를 다시 켜면 예전 고른 대로).
//   · 표에 없는 kind(관리자 메뉴의 '해결' 알림 feedback_fixed 등)는 언제나 보인다 — 끌 수 있는 것만 표에 둔다(사용자 결정 2026-10-18).
//   · lock_reset(비밀번호 재설정 요청 · 마스터만 받는다)은 업무 갈래에 들되 항목 칩은 없다(갈래로만 끈다).
// 끈 목록은 profiles.notif_off(0113 · services/notifOff.js)이고 서버가 둘로 거른다 — notifications BEFORE INSERT 트리거(DB의
// notif_slot()이 **이 표의 SQL 사본**이다 · tests/logcheck-sec가 두 표를 견준다)와 api/push.js loadTargets. 표를 고치면 0113 뒤에
// notif_slot을 다시 쓰는 마이그레이션을 같이 낸다(안 그러면 화면에서는 꺼졌는데 행·푸시가 그대로 간다).
// ============================================================================

export const NOTIF_GROUPS = [
  { key: 'task', label: '업무', items: [
    { key: 'comment', label: '댓글', kinds: ['reply', 'reaction', 'assignee_comment'] },
    { key: 'mention', label: '멘션', kinds: ['mention'] },
    { key: 'assign', label: '담당자', kinds: ['assign'] },
    { key: 'due', label: '마감 임박', kinds: ['due_soon'] },
  ], kinds: ['lock_reset'] },
  { key: 'worship', label: '예배', items: [
    { key: 'today', label: '오늘 예배', kinds: ['worship_today'] },
    { key: 'published', label: '주보 발행', kinds: ['service_published'] },
    { key: 'note', label: '노트 공유', kinds: ['note_shared'] },
  ] },
  { key: 'group', label: '모임', items: [
    { key: 'apply', label: '소모임 신청', kinds: ['club_apply'] },
    { key: 'accepted', label: '소모임 수락', kinds: ['club_accepted'] },
    { key: 'new', label: '새로운 모임', kinds: ['meeting_new'] },
    { key: 'tomorrow', label: '내일 모임', kinds: ['meeting_tomorrow'] },
    { key: 'guide', label: '나무모임 가이드 고정', kinds: ['guide_pinned'] },
    // 새가족(0121) — 받는 사람(새가족 탭을 보는 웰컴팀·리더진·교역자·마스터)에게만 칩이 선다(only · visibleGroups)
    { key: 'welcome', label: '새가족', kinds: ['welcome_new'], only: 'welcome' },
  ] },
  // 가입은 항목이 하나라 칩을 두지 않는다(요청 받기 · 승인됨 둘 다 이 갈래)
  { key: 'join', label: '가입', items: [], kinds: ['approval', 'approved'] },
];

// kind → { group, item } · 표에 없으면 null
const SLOT = new Map();
for (const g of NOTIF_GROUPS) {
  for (const k of g.kinds || []) SLOT.set(k, { group: g.key, item: null });
  for (const it of g.items) for (const k of it.kinds) SLOT.set(k, { group: g.key, item: it.key });
}
export const notifSlot = (kind) => SLOT.get(kind) || null;

export function notifAllowed(kind, off = []) {
  const s = notifSlot(kind);
  if (!s) return true;
  if (off.includes(s.group)) return false;
  return !(s.item && off.includes(`${s.group}.${s.item}`));
}

// 알림 설정 화면에 세울 표 — only가 붙은 항목은 그 자격이 있는 사람에게만(can = { welcome: true|false }).
// 자격을 아직 모르면(undefined) 세우지 않는다(닫힌 쪽 — 받지 않는 알림 칩이 잠깐 비치지 않게).
export const visibleGroups = (can = {}) => NOTIF_GROUPS.map(g => ({ ...g, items: g.items.filter(it => !it.only || can[it.only] === true) }));

export const filterNotifs = (list, off = []) => (off.length ? list.filter(n => notifAllowed(n.kind, off)) : list);

// 켜고 끄기 — key는 'task' 또는 'task.mention'. 새 배열을 돌려준다.
export const flipOff = (off = [], key) => (off.includes(key) ? off.filter(k => k !== key) : [...off, key]);
