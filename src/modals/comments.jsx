import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Trash2, Heart, ThumbsUp, Check, Pin, PinOff, CircleCheck, CircleDashed, Ellipsis, ChevronDown } from 'lucide-react';
import { formatDate, isMobileViewport, imeComposing, coarsePointer } from '../utils.js';
import { prefersReducedMotion } from '../hooks/useReducedMotion.js';
import { Avatar } from '../components/Avatar.jsx';
import { RichText } from '../components/RichText.jsx';
import { ConfirmPopover } from '../components/ConfirmPopover.jsx';
import { MentionInput } from '../components/MentionInput.jsx';
import { useAuth } from '../services/auth.jsx';
import { myUidSync } from '../services/supabaseClient.js';
import { store } from '../store/workspaceStore.js';
import { showToast } from '../components/Toast.jsx';
import { reactionSummary, toggleReaction, commentReactionCloud, notifyReaction } from '../services/cloudSync.js';
import { BTN } from '../components/buttons.js';
import { failedComments } from '../services/optimistic.js';
import { usePopover } from '../hooks/usePopover.js';
import { useIsMobile } from '../hooks/useIsMobile.js';
import { splitPinned, markComment, canPin } from '../services/commentMarks.js';
import { Fold } from '../components/Fold.jsx';

// ============================================================================
// 업무 창의 댓글 · 활동 기록 패널
// ----------------------------------------------------------------------------
// 둘 다 목록 화면에는 나오지 않는다 — 창을 열 때 그 카드 것만 읽어 온다
// (cloudSync.loadCardDetail). 그래서 여기 오는 comments/logs는 이미 채워진 배열이다.
// 댓글 반응(0032)도 같은 길로 실려 온다(comment.reactions).
// 고정·해결(0114 · v5 2묶음 · 사용자 승인 시안 mock/b3): 최상위 댓글에만 — 고정한 것은 맨 위 '고정한 댓글' 묶음, 해결한 것은
// 한 줄로 접힌다(누르면 펼친다 · components/Fold). 값·권한·저장은 services/commentMarks.js(고정은 쓴 사람·담당자·마스터·관리자 ·
// 해결은 댓글을 쓸 수 있는 사람 — DB 함수가 같은 판정을 본다).
// 조작: 데스크톱은 수정·삭제 옆 아이콘(같은 hover 규칙 · 터치 기기는 늘 보인다) · 폰은 '⋯' 한 자리에 고정·해결·수정·삭제.
// 접고 펴기·자리 옮김은 뚝 바뀌지 않게(사용자 지적 2026-10-18) — 해결한 댓글은 Fold, 고정 묶음에 새로 든 줄은 .dc-move-in.
// ============================================================================

// ── 댓글 반응 (0032) ────────────────────────────────────────────────────────
// 다섯 종류뿐이고(화나요 0130 · 슬퍼요 0131 · 사용자 요청 2027-01-02) **이모지가 아니라 lucide 아이콘**이다(§4.2 — 이모지 아이콘 금지).
// 색은 토큰만 쓴다(Tailwind 기본 팔레트는 다크 모드에서 그대로 튄다 — §8).
// 문구는 담백하게: 화면에 '따봉' 같은 말을 쓰지 않는다.
// 라벨(2026-08-30 사용자 지적): 하트는 **'좋아요'** 다 — 모달 머리줄이 "하트 1명"으로
// 떴는데 "좋아요 1명"을 기대했다. 그래서 thumbsup은 겹치지 않게 **'최고'** 로 옮겼다.
// fill: 눌렀을 때 속을 채우는 아이콘. **체크는 채우지 않는다** — 선으로만 그린 모양이라
// 채우면 갈고리가 뭉개져 딴 도형처럼 보인다(실제로 그렇게 보였다).
// 얼굴 둘은 직접 그린다 — lucide Angry는 이 크기에서 눈썹이 안 보여 시무룩한 얼굴로 읽혔다(사용자 지적 2027-01-02).
// 누르면(fill) 얼굴이 채워지고 눈·입은 칩 바탕색(bg)으로 남는다. 선 굵기는 다른 아이콘과 같다(index.css svg.lucide).
const face = (bg, lines) => ({ size, fill, className = '', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest} className={`lucide ${className}`}>
    <circle cx="12" cy="12" r="10" fill={fill || 'none'} />
    <path d={lines} {...(fill ? { stroke: bg, strokeWidth: 2 } : {})} />
  </svg>
);
const SadFace = face('var(--app-tag-purple)', 'M6.5 10.5 10 9M17.5 10.5 14 9M10 17.3c.6-1.1 1.5-1.6 2.7-1.6s2.1.5 2.7 1.6M7.2 14v2');
const AngryFace = face('var(--app-tag-orange)', 'M6.5 8l4 3M17.5 8l-4 3M8.5 17c.9-1.5 2-2.2 3.5-2.2s2.6.7 3.5 2.2');
const REACTIONS = [
  { kind: 'heart', Icon: Heart, label: '좋아요', fill: true, on: 'bg-tag-red text-tag-red-fg border-tag-red' },
  { kind: 'thumbsup', Icon: ThumbsUp, label: '최고', fill: true, on: 'bg-tag-blue text-tag-blue-fg border-tag-blue' },
  { kind: 'check', Icon: Check, label: '확인', fill: false, on: 'bg-tag-green text-tag-green-fg border-tag-green' },
  { kind: 'sad', Icon: SadFace, size: 14, label: '슬퍼요', fill: true, on: 'bg-tag-purple text-tag-purple-fg border-tag-purple' },
  { kind: 'angry', Icon: AngryFace, size: 14, label: '화나요', fill: true, on: 'bg-tag-orange text-tag-orange-fg border-tag-orange' },
];
const reactionMeta = (kind) => REACTIONS.find(r => r.kind === kind) || REACTIONS[0];

// 칩에 얼굴을 몇 개까지 세울지. 넘치면 +N이고 **그때만** 전체 목록 모달이 열린다 —
// 세 명 이하는 얼굴이 곧 목록이라 창을 하나 더 띄울 이유가 없다.
const FACES_MAX = 3;

// 게스트 모드의 저장 자리. 게스트 댓글은 스토어(→ localStorage)에 남으므로 반응도
// 같은 방식으로 브라우저에만 둔다. 클라우드에서는 이 표를 쓰지 않는다.
const GUEST_KEY = 'guest_comment_reactions';
const readGuestReactions = () => {
  try { return JSON.parse(localStorage.getItem(GUEST_KEY) || '{}') || {}; } catch { return {}; }
};
const writeGuestReactions = (map) => {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(map)); } catch { /* 프라이빗 모드 */ }
};

// 이 댓글이 실린 카드. 알림에 붙일 cardId·projectId를 찾는 자리다 —
// 댓글은 창을 열 때 **그 카드 것만** 스토어에 채워지므로(§6-20) 후보가 하나뿐이다.
const cardOfComment = (commentId) => {
  const st = store.getState();
  for (const id of st.tasks.allIds) {
    const t = st.tasks.byId[id];
    if ((t?.comments || []).some(c => c.id === commentId)) return t;
  }
  return null;
};

// 반응 줄. **hover로만 나타나게 두지 않는다**(§8 — 터치 기기에는 hover가 없어서
// 기능이 아예 없는 것처럼 보인다. 수정·삭제에서 실제로 그랬다).
//
// 2026-08-30 재설계(사용자 피드백):
// ① 아이콘 버튼은 **정사각(w-6 h-6) + justify-center**다. 예전에는 `pl-2 pr-1.5`로
//    좌우가 어긋나서, 아무도 안 누른 원형 칩에서 아이콘이 왼쪽으로 치우쳐 보였다.
//    이제 어느 상태(0명/N명 · 내가 누름/안 누름)에서도 아이콘이 자기 칸의 한가운데다.
// ② **숫자 대신 누른 사람 얼굴**을 아이콘 바로 옆에 겹쳐 세운다("좋아요 N명"을 눌러
//    창을 여는 흐름이 번거롭다는 지적). 대시보드 PeopleStrip · 프로젝트 탭의
//    ViewerFaces와 같은 결이다 — 작은 원 겹치기 + ring-surface.
//    셋을 넘으면 +N이고 그 버튼만 전체 목록을 연다. 셋 이하는 얼굴의 title이 이름이다.
// ③ 얼굴이 붙고 떨어져도 **줄 높이가 안 변한다** — 칩 높이는 아이콘 버튼(24px)이
//    정하고 얼굴은 15px + 링이라 그 안에 들어간다. 가로만 늘어난다.
// 아무도 누르지 않은 반응은 테두리 없이 흐린 아이콘만(UI 다듬기 2026-10-26) — 댓글마다 원 셋이 서 있어
// 댓글 네 개면 원이 열둘이라 글보다 버튼이 먼저 보였다. 버튼은 그 자리에 그대로 있다(숨기지 않는다 · §8).
// 누가 누르면 테두리·얼굴이 붙어 그 칩만 선다.
// 켠 순간만 아이콘이 눌렸다 튄다(.dc-react-pop · UI 다듬기 2차 M4) — 끌 때·남이 누를 때는 가만히.
const ReactionRow = ({ reactions, myKey, onToggle, onOpen }) => {
  const [popKind, setPopKind] = useState(null);
  return (
  // 줄바꿈하지 않는다 — 좁은 사이드바에서 확인 칩만 둘째 줄로 떨어져 어색했다
  // (사용자 지적 2026-08-30). 같은 종류가 이어지는 줄이라 가로 스크롤이 §8에
  // 걸리지 않는다(프로젝트 탭·상태 칩과 같은 결). 스크롤바는 숨긴다.
  <div className="flex items-center gap-1.5 mt-1.5 flex-nowrap max-w-full overflow-x-auto scrollbar-hide x-scroll-lock">
    {reactionSummary(reactions, myKey).map(({ kind, count, mine, people }) => {
      const { Icon, size = 12, label, on, fill } = reactionMeta(kind);
      const shown = people.slice(0, FACES_MAX);
      const extra = count - shown.length;
      return (
        <span key={kind}
          className={`inline-flex items-center shrink-0 rounded-full border transition-colors ${mine ? on : count > 0 ? 'border-line text-fg-faint' : 'border-transparent text-fg-faint'}`}>
          <button
            type="button" onClick={() => { if (!mine) setPopKind(kind); onToggle(kind); }} aria-pressed={mine}
            title={mine ? `${label} 취소` : label} aria-label={mine ? `${label} 취소` : label}
            className="flex items-center justify-center w-6 h-6 rounded-full transition active:scale-95 hover:bg-surface-hover"
          >
            <Icon size={size} {...(mine && fill ? { fill: 'currentColor' } : {})}
              className={popKind === kind ? 'dc-react-pop' : undefined}
              onAnimationEnd={() => setPopKind(null)} />
          </button>
          {count > 0 && (
            <span className={`flex items-center pl-0.5 ${extra > 0 ? 'pr-1' : 'pr-2'}`}>
              {shown.map((p) => (
                <Avatar key={p.userId} name={p.name || '이름 미상'}
                  className="flex w-[15px] h-[15px] text-[8.5px] leading-none -ml-[5px] first:ml-0 ring-[1.5px] ring-surface animate-in fade-in zoom-in-75 duration-200" />
              ))}
              {/* 넘치는 사람만 +N으로 접는다. aria에 조사를 붙이면 '확인를'이 되므로
                  라벨과 숫자를 가운뎃점으로 잇는다. 10px 글자라 칩의 faint를 물려받지 않고 muted(D9) —
                  내가 누른 칩이면 칩의 색을 그대로 쓴다 */}
              {extra > 0 && (
                <button
                  type="button" onClick={() => onOpen(kind)}
                  title="누른 사람 보기" aria-label={`${label} ${count}명 · 누른 사람 보기`}
                  className={`ml-1 px-1 py-1 text-[10px] font-semibold leading-none tabular-nums rounded-full transition active:scale-95 hover:bg-surface-hover${mine ? '' : ' text-fg-muted'}`}
                >+{extra}</button>
              )}
            </span>
          )}
        </span>
      );
    })}
  </div>
  );
};

// 누가 눌렀는지 — 대시보드의 '가입한 사람'(MembersModal)과 같은 결이다.
// **+N을 눌렀을 때만 연다.** 세 명 이하는 칩에 얼굴이 다 서 있어서 창을 띄울 이유가 없다.
// **body 포털이 기본**(§6-1): 업무 창은 transform 애니메이션이 걸린 조상이라
// 그냥 fixed로 두면 뷰포트가 아니라 그 안쪽을 기준으로 박힌다.
function ReactionPeopleModal({ kind, people, onClose }) {
  const { Icon, size = 12, label, on, fill } = reactionMeta(kind);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    // 업무 창이 z-50이라 그 위로 올린다
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4 dc-scrim"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-surface rounded-lg shadow-elevated border border-line w-full max-w-xs max-h-[80dvh] flex flex-col dc-dialog">
        <div className="px-5 pt-5 pb-3 shrink-0 flex items-center gap-2">
          <span className={`inline-flex w-6 h-6 rounded-full border items-center justify-center shrink-0 ${on}`}>
            <Icon size={size} {...(fill ? { fill: 'currentColor' } : {})} />
          </span>
          <h3 className="font-bold text-fg tracking-[-0.25px]">{label} {people.length}명</h3>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 divide-y divide-line/60">
          {people.map((p, i) => (
            <div key={`${p.userId}-${i}`} className="flex items-center gap-2.5 py-2.5">
              <Avatar name={p.name || ''} className="flex w-7 h-7 text-xs" />
              <span className="text-[13px] font-semibold text-fg truncate">{p.name || '이름 미상'}</span>
            </div>
          ))}
        </div>
        <div className="px-5 py-4 shrink-0">
          <button onClick={onClose}
            className="w-full bg-surface-hover hover:bg-line text-fg-muted py-2.5 rounded-md text-sm font-medium transition active:scale-95">닫기</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── 쓰던 댓글·답글 (UX 다듬기 α · 2026-10-15 · PITFALLS 54-c) ─────────────────────────────
// 댓글 입력 칸은 댓글 탭에만 서서 탭을 옮기면 내려가고(폰 · 데스크톱 사이드바 탭), 답글 초안은 목록(CommentPanel)의
// state였다 — 탭을 옮기거나 창을 닫았다 열면 쓰던 글이 말없이 사라졌다. 초안을 **모듈의 표**(업무 id 열쇠 · 이 탭의 수명)에
// 둔다. 등록하면 지운다. 브라우저 저장소에는 두지 않는다(창을 닫고 며칠 뒤에 열린 글이 남아 있으면 그게 더 놀랍다).
const drafts = new Map();   // 업무 id → { comment: '…', replies: { [원 댓글 id]: '…' } }
const draftOf = (cardId) => drafts.get(cardId) || { comment: '', replies: {} };
const keepDraft = (cardId, patch) => {
  if (!cardId) return;
  const next = { ...draftOf(cardId), ...patch };
  const replies = Object.fromEntries(Object.entries(next.replies || {}).filter(([, v]) => v));
  if (!next.comment && !Object.keys(replies).length) drafts.delete(cardId);
  else drafts.set(cardId, { comment: next.comment || '', replies });
};

// ── 글에 맞춰 자라는 칸 (UX 다듬기 α · 2026-10-15) ─────────────────────────────
// 댓글·답글·댓글 수정 칸이 늘 h-14(세 줄 남짓)라 긴 글은 칸 안에서 굴려 가며 써야 했다. 글줄을 따라 자라고
// 여섯 줄을 넘으면 그때부터 칸 안에서 구른다. 최소 높이는 예전 그대로(min-h-14). 높이를 다시 잴 때 칸을 잠깐 'auto'로
// 줄이는데, 그 순간 든 통(댓글 목록)이 짧아져 바닥에서 읽던 자리가 끌려 올라가지 않게 통의 scrollTop을 지켜 둔다.
// 폰 키보드 위 커서 따라가기(App.jsx · selectionchange)는 칸이 자라도 그대로 돈다(PITFALLS 47-a).
export const GROW_LINES = 6;
export function useAutoGrow(value) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const px = (v) => parseFloat(v) || 0;
    const line = px(cs.lineHeight) || px(cs.fontSize) * 1.4 || 16;
    const border = px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const max = Math.round(line * GROW_LINES + px(cs.paddingTop) + px(cs.paddingBottom) + border);
    const box = el.closest('.overflow-y-auto');
    const keep = box ? box.scrollTop : 0;
    el.style.height = 'auto';
    const want = el.scrollHeight + border;
    el.style.height = `${Math.min(want, max)}px`;
    el.style.overflowY = want > max ? 'auto' : 'hidden';
    if (box) box.scrollTop = keep;
  }, [value]);
  return ref;
}

// 알림·검색으로 연 댓글을 잠깐 밝힌다(modals.jsx가 flash로 고른다). 자리는 그대로 — 배경과 같은 색 그림자로 둘레를 넓혀
// 줄 간격을 건드리지 않는다. 걷힐 때는 앱 곡선으로 천천히, 움직임 줄이기면 바로.
const FLASH_ON = { backgroundColor: 'var(--color-accent-weak)', boxShadow: '0 0 0 6px var(--color-accent-weak)', borderRadius: '6px' };
const flashStyle = (on) => (on ? FLASH_ON : prefersReducedMotion() ? null
  : { transition: 'background-color .9s var(--ease-out-quint), box-shadow .9s var(--ease-out-quint)', borderRadius: '6px' });

// 폰의 '⋯' — 고정·해결·수정·삭제를 한 자리에(멤버 관리 줄의 '⋯'와 같은 판 · usePopover). 삭제는 같은 ConfirmPopover를 '⋯'에 붙여 연다.
// 고정은 canPinIt(쓴 사람·담당자·마스터·관리자)일 때만, 해결은 canMark(최상위 댓글)면 누구나.
function CommentMore({ c, isOwner, canMark, canPinIt, onMark, onEdit, onDelete, hasReplies }) {
  const pop = usePopover(176, 200, { gap: 6, measure: true });
  const [confirm, setConfirm] = useState(false);
  const choose = (fn) => () => { pop.close(); fn(); };
  const item = 'w-full h-10 flex items-center gap-[9px] px-2.5 rounded-[7px] text-[13.5px] text-left outline-none transition-colors hover:bg-surface-hover';
  return (
    <span ref={pop.rootRef} className="ml-auto self-center inline-flex -my-1.5">
      <ConfirmPopover open={confirm} onOpenChange={setConfirm} onConfirm={onDelete}
        message={hasReplies ? '댓글을 삭제할까요? 답글도 함께 삭제돼요.' : '댓글을 삭제할까요?'}>
        <span ref={pop.btnRef} className="inline-flex">
          <button type="button" aria-label="댓글 더 보기" aria-haspopup="menu" aria-expanded={pop.open} data-comment-more=""
            onClick={() => { setConfirm(false); pop.toggle(); }}
            className={`w-7 h-7 inline-flex items-center justify-center rounded-full transition active:scale-95 ${pop.open || confirm ? 'bg-surface-hover text-fg' : 'text-fg-muted'}`}>
            <Ellipsis size={15} />
          </button>
        </span>
      </ConfirmPopover>
      {pop.panel('z-[90] bg-surface border border-line rounded-lg shadow-elevated p-1', (
        <div role="menu" aria-label="댓글 더 보기">
          {canMark && canPinIt && (
            <button type="button" role="menuitem" onClick={choose(() => onMark(c.id, { pinned: !c.pinnedAt }))} className={`${item} text-fg-secondary`}>
              {c.pinnedAt ? <PinOff size={16} className="shrink-0 text-fg-muted" /> : <Pin size={16} className="shrink-0 text-fg-muted" />}
              {c.pinnedAt ? '고정 해제' : '고정'}
            </button>
          )}
          {canMark && (
            <button type="button" role="menuitem" onClick={choose(() => onMark(c.id, { resolved: !c.resolvedAt }))} className={`${item} text-fg-secondary`}>
              {c.resolvedAt ? <CircleDashed size={16} className="shrink-0 text-fg-muted" /> : <CircleCheck size={16} className="shrink-0 text-tag-green-fg" />}
              {c.resolvedAt ? '미해결' : '해결'}
            </button>
          )}
          {isOwner && (
            <>
              <button type="button" role="menuitem" onClick={choose(onEdit)} className={`${item} text-fg-secondary`}>
                <Pencil size={16} className="shrink-0 text-fg-muted" /> 수정
              </button>
              <button type="button" role="menuitem" onClick={choose(() => setConfirm(true))} className={`${item} text-tag-red-fg`}>
                <Trash2 size={16} className="shrink-0" /> 삭제
              </button>
            </>
          )}
        </div>
      ))}
    </span>
  );
}

// 해결한 댓글 — 한 줄로 접힌 머리(누르면 펼친다 · 펼친 동안은 같은 줄이 접기 손잡이다).
// 초록 체크 · 쓴 사람 · 첫 줄 · 답글 수. 해결한 사람과 때는 title로.
function ResolvedLine({ c, replies, open, onToggle }) {
  const first = String(c.text || '').split('\n').find(l => l.trim()) || '';
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} data-comment-resolved={c.id}
      title={c.resolvedBy ? `${c.resolvedBy}님이 해결로 변경 · ${formatDate(c.resolvedAt)}` : undefined}
      className="w-full flex items-center gap-2 py-1 text-left rounded-md hover:bg-surface-hover transition-colors">
      <CircleCheck size={14} className="shrink-0 text-tag-green-fg" />
      <span className="shrink-0 text-[10.5px] font-bold text-tag-green-fg">해결됨</span>
      <span className="shrink-0 text-[11px] font-semibold text-fg">{c.author}</span>
      <span className="flex-1 min-w-0 truncate text-[11px] text-fg-muted">{first}</span>
      {replies > 0 && <span className="shrink-0 text-[10px] text-fg-muted tabular-nums">답글 {replies}</span>}
      {/* 펴고 접을 때 화살표는 바꿔 끼우지 않고 돈다(움직임 줄이기면 바로) */}
      <ChevronDown size={13} className={`shrink-0 text-fg-muted transition-transform duration-300 ease-[var(--ease-out-quint)] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
    </button>
  );
}

// 노션 스타일 플랫 댓글: 아바타 + 이름·시간 + 본문, 카드 대신 헤어라인 구분
// 작성자 본인일 때만 수정(인라인 textarea)·삭제(인라인 확인) 노출
// failed — 서버에 못 간 댓글(아래 '못 보낸 댓글'): 얼굴·이름 줄·본문이 흐리고, 본문 아래에 실패 한 줄 + '다시 보내기'. 서버에 없는 글이라
// 수정·삭제·반응을 걷는다(시안 A1). sending이면 '다시 보내기'를 잠깐 막는다.
const CommentBody = ({ c, currentUser, onUpdate, onDelete, hasReplies, reactions, myKey, onToggleReaction, onOpenReaction, flash = false, failed = null, onResend, onMark = null, canPinIt = false }) => {
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(c.text);
  const editRef = useAutoGrow(editing ? editText : null);
  const isOwner = c.author === currentUser?.name && !failed;
  const isMobile = useIsMobile();
  // 고정·해결은 최상위 댓글에만(onMark가 온다) · 못 보낸 댓글에는 없다(서버에 없는 글이다) · 고정은 canPinIt일 때만(commentMarks.canPin)
  const canMark = !!onMark && !failed;
  const startEdit = () => { setEditText(c.text); setEditing(true); };

  const saveEdit = () => {
    if (!editText.trim()) return;
    onUpdate(c.id, editText.trim());
    setEditing(false);
  };

  return (
    <div data-comment-id={c.id} data-flash={flash ? '' : undefined} data-comment-failed={failed ? '' : undefined} style={flashStyle(flash) || undefined} className="flex items-start gap-2.5 group/comment">
      <Avatar name={c.author || ''} className={`flex w-6 h-6 text-[10px] mt-0.5${failed ? ' opacity-50' : ''}`} />
      <div className="flex-1 min-w-0">
        {/* 시각과 '수정됨'은 **꺾이지 않는 한 덩어리**다(2026-09-28 사용자 지적 — 좁은 칸에서 '9월 25일 오후 / 07:39'로
            꺾였다). 칸이 모자라면 덩어리째 다음 줄로 내려간다(flex-wrap) — 시각 가운데가 갈라지지 않는다. */}
        <div className={`flex flex-wrap items-baseline gap-x-2 mb-0.5${failed ? ' opacity-50' : ''}`}>
          <span className="font-semibold text-[11px] text-fg">{c.author}</span>
          <span className="comment-stamp text-[10px] text-fg-muted whitespace-nowrap">
            {formatDate(c.timestamp)}{c.edited && ' · 수정됨'}
          </span>
          {!editing && isMobile && (isOwner || canMark) && (
            <CommentMore c={c} isOwner={isOwner} canMark={canMark} canPinIt={canPinIt} onMark={onMark} onEdit={startEdit}
              onDelete={() => onDelete(c.id)} hasReplies={hasReplies} />
          )}
          {!editing && !isMobile && (isOwner || canMark) && (
            <span className="ml-auto self-center flex items-center gap-1.5 opacity-100 pointer-fine:md:opacity-0 md:group-hover/comment:opacity-100 transition-opacity">
              {canMark && canPinIt && (
                <button type="button" onClick={() => onMark(c.id, { pinned: !c.pinnedAt })} data-comment-pin=""
                  className={`relative before:absolute before:-inset-[3px] transition-colors ${c.pinnedAt ? 'text-accent-text' : 'text-fg-faint hover:text-fg-muted'}`}
                  title={c.pinnedAt ? '고정 해제' : '고정'}>{c.pinnedAt ? <PinOff size={11} /> : <Pin size={11} />}</button>
              )}
              {canMark && (
                <button type="button" onClick={() => onMark(c.id, { resolved: !c.resolvedAt })} data-comment-resolve=""
                  className={`relative before:absolute before:-inset-[3px] transition-colors ${c.resolvedAt ? 'text-tag-green-fg' : 'text-fg-faint hover:text-tag-green-fg'}`}
                  title={c.resolvedAt ? '미해결' : '해결'}>{c.resolvedAt ? <CircleDashed size={11} /> : <CircleCheck size={11} />}</button>
              )}
              {isOwner && (
                <>
                  <button onClick={startEdit} className="relative before:absolute before:-inset-[3px] text-fg-faint hover:text-fg-muted transition-colors" title="수정"><Pencil size={11} /></button>
                  <ConfirmPopover message={hasReplies ? '댓글을 삭제할까요? 답글도 함께 삭제돼요.' : '댓글을 삭제할까요?'} onConfirm={() => onDelete(c.id)}>
                    <button type="button" className="relative before:absolute before:-inset-[3px] text-fg-faint hover:text-tag-red-fg transition-colors" title="삭제"><Trash2 size={11} /></button>
                  </ConfirmPopover>
                </>
              )}
            </span>
          )}
        </div>
        {editing ? (
          /* 답글 입력과 **같은 규칙**이다(아래 MentionInput 자리의 ③) — 버튼이 없으면
             모바일에는 'Enter로 저장·Esc로 취소'가 아예 없는 조작이라, 자기 댓글의
             연필을 누른 사람이 나올 길 없이 갇혔다. 취소가 왼쪽·저장이 오른쪽(§8). */
          <>
            <textarea
              ref={editRef}
              autoFocus value={editText} onChange={e => setEditText(e.target.value)} aria-label="댓글 수정"
              onKeyDown={e => { if (imeComposing(e)) return; if (e.key === 'Enter' && !e.shiftKey && !coarsePointer()) { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') setEditing(false); }}
              className="w-full text-xs border border-line rounded-xs px-2 py-1.5 bg-surface text-fg resize-none min-h-14 focus:border-accent focus:shadow-soft outline-none transition-[border-color,box-shadow]"
            />
            <div className="flex justify-end items-center gap-1.5 mt-1.5">
              <button type="button" onClick={() => setEditing(false)}
                className="px-2.5 py-1.5 rounded-md text-[10px] font-semibold text-fg-muted hover:bg-surface-hover transition active:scale-95">취소</button>
              <button type="button" onClick={saveEdit} disabled={!editText.trim()}
                className={BTN}>저장</button>
            </div>
          </>
        ) : (
          <div className={`text-xs text-fg-secondary leading-relaxed${failed ? ' opacity-50' : ''}`}><RichText content={c.text} ytCards /></div>
        )}
        {failed && (
          <p className="mt-1 flex items-center gap-2 text-[10px]">
            <span className="text-tag-red-fg font-medium">댓글 달기에 실패했어요</span>
            <button type="button" onClick={onResend} disabled={failed.sending}
              className="text-[10px] font-semibold text-accent-text hover:underline disabled:opacity-40">다시 보내기</button>
          </p>
        )}
        {!editing && !failed && (
          <ReactionRow
            reactions={reactions} myKey={myKey}
            onToggle={(kind) => onToggleReaction(c, kind)}
            onOpen={(kind) => onOpenReaction(c, kind)}
          />
        )}
      </div>
    </div>
  );
};

// 상세(댓글·활동)를 읽어 오는 동안의 자리 — 아무것도 안 그리면 "첫 댓글을 남겨보세요!"
// 같은 빈 상태가 먼저 번쩍였다가 내용이 나타난다. 빈 상태는 "정말 없다"를 뜻해야 한다.
// kind — 댓글('comment')·활동('activity')은 **실제 줄과 같은 짜임·같은 높이**로 선다(2026-10-07 · 뼈대 한 줄이 28px라 실제 댓글 줄 ·
// 활동 줄로 바뀌며 첫 그림이 튀었다). 막대는 실제 글줄 안의 inline-block이라 줄 높이를 글줄이 정한다. 없으면 예전 뼈대(버전 기록).
const SkelBar = ({ w, h = 'h-2.5 rounded' }) => <span className={`inline-block align-middle ${h} dc-skeleton`} style={{ width: w }} />;
export const ListSkeleton = ({ rows = 3, kind }) => {
  if (kind === 'comment') return (
    <div className="divide-y divide-line/60" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} data-skel-row="" className="py-3 first:pt-0">
          {/* CommentBody와 같은 짜임 — 얼굴 · 이름 줄(11px) · 본문 줄(text-xs leading-relaxed) · 반응 줄(칩 26px) */}
          <div className="flex items-start gap-2.5">
            <div className="w-6 h-6 rounded-full dc-skeleton shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] mb-0.5"><SkelBar w={96} /></div>
              <div className="text-xs leading-relaxed"><SkelBar w={`${Math.max(40, 86 - i * 18)}%`} /></div>
              <div className="flex items-center mt-1.5 h-[26px]"><SkelBar w={64} h="h-[26px] rounded-full" /></div>
            </div>
          </div>
          {/* 답글 줄 — 글자 크기를 주지 않는다(실제 줄도 바깥 줄 높이 24px로 선다) */}
          <div className="pl-8 mt-1"><SkelBar w={28} h="h-2 rounded" /></div>
        </div>
      ))}
    </div>
  );
  if (kind === 'activity') return (
    <div className="space-y-4" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} data-skel-row="" className="flex items-start gap-3">
          <div className="mt-1 w-[7px] h-[7px] rounded-full dc-skeleton shrink-0" />
          {/* ActivityPanel과 같은 두 줄 — 11px leading-snug · 10px mt-0.5 */}
          <div className="flex-1 min-w-0">
            <p className="text-[11px] leading-snug"><SkelBar w={`${Math.max(40, 80 - i * 15)}%`} h="h-2 rounded" /></p>
            <p className="text-[10px] mt-0.5"><SkelBar w={72} h="h-2 rounded" /></p>
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <div className="space-y-4 py-1" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-start gap-2.5">
          <div className="w-6 h-6 rounded-full dc-skeleton shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5 pt-0.5">
            <div className="h-2.5 w-24 rounded dc-skeleton" />
            <div className="h-2.5 max-w-[210px] rounded dc-skeleton" style={{ width: `${86 - i * 18}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
};

// 처음에는 최근 댓글만 그린다 — 60개짜리 업무를 열 때 모달 첫 페인트가
// 1초 넘게 밀리던 원인(댓글 1건당 RichText 파싱 + 노드 수십 개)을 잘라낸다.
const INITIAL_COMMENTS = 10;

// 답글 칸이 열릴 때 통째로(버튼까지) 보이게 — ref 콜백이라 열릴 때 한 번 돈다. 툭 옮기지 않고 부드럽게(움직임 줄이기면 바로).
// 키보드가 이미 떠 있으면 App.jsx의 커서 따라가기가 맡는다(data-kb-keep) — 둘이 같이 굴리면 서로 민다.
const revealReply = (el) => {
  if (!el || document.documentElement.hasAttribute('data-kb')) return;
  el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
};

// cardId — 초안 표의 열쇠(위 '쓰던 댓글·답글'). focusId·flashId — 알림·검색으로 연 댓글(modals.jsx): focusId가 접힌
// '이전 댓글' 안이면 펴서 그리고, flashId인 댓글을 잠깐 밝힌다. assignees — 그 업무의 담당자(고정할 수 있는 사람 · commentMarks.canPin).
export const CommentPanel = React.memo(({ cardId, comments, onReply, currentUser, onUpdate, onDelete, loading = false, members = [], focusId = null, flashId = null, assignees = [] }) => {
  const [replyingTo, setReplyingTo] = useState(null);
  // 초안은 **원 댓글별로** 들고 있는다. 하나의 replyText 하나였을 때는 답글을 쓰다가
  // 다른 댓글의 '답글'을 누르면 쓰던 글이 말없이 사라졌다(§8 — 사람이 쓴 것을
  // 잃게 하지 않는다). 탭을 옮기거나 창을 닫았다 열어도 남게 모듈 표(drafts)에도 적는다.
  const [replyDrafts, setReplyDrafts] = useState(() => draftOf(cardId).replies);   // { [parentId]: '작성 중인 글' }
  const [showAll, setShowAll] = useState(false);
  // 못 보낸 댓글(UX 다듬기 2차 A1 · services/optimistic.failedComments) — 목록에 없으면(실시간 재조회가 서버 것으로 갈아 끼웠다) 끝에 다시 세운다
  const failVer = useSyncExternalStore(failedComments.subscribe, failedComments.version);
  const failed = useMemo(() => new Map(failedComments.list(cardId).map(f => [f.comment.id, f])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardId, failVer]);
  const all = useMemo(() => {
    const base = comments || [];
    if (!failed.size) return base;
    const have = new Set(base.map(c => c.id));
    const extra = [...failed.values()].map(f => f.comment).filter(c => !have.has(c.id));
    return extra.length ? [...base, ...extra] : base;
  }, [comments, failed]);
  const resend = (id) => { failedComments.resend(cardId, id); };
  // '이전 댓글 더 보기'는 위에 끼워 넣는다 — 바닥에서의 거리를 지켜 보던 댓글이 그 자리에 남게 한다
  // (칸은 바닥에서 열린다 · modals.jsx cmtPin).
  const rootRef = useRef(null);
  const fromBottom = useRef(null);
  const showOlder = () => {
    const box = rootRef.current?.closest('.overflow-y-auto');
    fromBottom.current = box ? box.scrollHeight - box.scrollTop : null;
    setShowAll(true);
  };
  useLayoutEffect(() => {
    const box = rootRef.current?.closest('.overflow-y-auto');
    if (showAll && box && fromBottom.current != null) box.scrollTop = box.scrollHeight - fromBottom.current;
    fromBottom.current = null;
  }, [showAll]);

  // ── 반응 (0032) ──────────────────────────────────────────────────────────
  // 클라우드: 서버가 원본이고 댓글에 실려 온다(loadCardDetail). intent는 **내가 방금 누른 것만**
  //   ({ 댓글 id: { kind: 켬/끔 } }) 서버 값 위에 얹는 덮개다 — 서버가 그 값을 따라잡고 쓰기가 다
  //   끝났을 때만 걷는다. 예전에는 댓글 배열이 무슨 이유로든 바뀌면(남의 반응·고정·재조회) 덮개를
  //   통째로 버려서, 저장 전이면 좋아요가 꺼졌다 켜지며 튀었다(2026-10-27 사용자 지적 · PITFALLS 19-b).
  //   같은 반응의 쓰기는 차례대로 보낸다 — 켰다 끄기를 빨리 누르면 끄기가 먼저 도착해 서버에 켜진 채 남았다.
  // 게스트: local이 곧 원본이고 localStorage에 남는다(댓글과 같은 방식).
  const { enabled, session, isAdmin, isMaster } = useAuth();
  const cloudMode = enabled && !!session;
  // 열쇠는 auth user id다 — 이름으로 판정하면 동명이인이 서로의 반응을 자기 것으로 본다.
  // **합친 계정이면 남긴 계정의 id**(0063) — DB가 그 값으로 주인을 적고(comment_reactions
  // 의 컬럼 기본값) 0059가 옛 반응도 그리로 옮겼다. 세션 uid로 보면 자기가 누른 반응이
  // '내 것'으로 안 잡혀서 한 번 더 눌러야 꺼졌다. uid가 늦게 채워져도 다시 계산되게 값을 deps에 둔다.
  const myUid = cloudMode ? (myUidSync() || session?.user?.id || '') : 'guest';
  const me = useMemo(() => ({ userId: myUid, name: currentUser?.name || '' }), [myUid, currentUser?.name]);
  const [local, setLocal] = useState(() => (cloudMode ? {} : readGuestReactions()));
  const [intent, setIntent] = useState({});
  const pending = useRef({});     // 'id:kind' → 아직 안 끝난 쓰기 수
  const chain = useRef({});       // 'id:kind' → 마지막 쓰기(차례 지키기)
  const commentsRef = useRef(comments);
  commentsRef.current = comments;
  const [peekAt, setPeekAt] = useState(null);   // { commentId, kind }

  const mineOn = (list, kind) => (list || []).some(r => r && r.kind === kind && r.userId === me.userId);
  // 서버가 따라잡았고 쓰기가 다 끝난 것만 걷는다
  const settleIntent = () => setIntent(prev => {
    let changed = false; const next = {};
    for (const c of commentsRef.current || []) {
      const want = prev[c.id];
      if (!want) continue;
      const keep = {};
      for (const [kind, on] of Object.entries(want)) {
        if (pending.current[`${c.id}:${kind}`] || mineOn(c.reactions, kind) !== on) keep[kind] = on; else changed = true;
      }
      if (Object.keys(keep).length) next[c.id] = keep;
    }
    if (Object.keys(next).length !== Object.keys(prev).length) changed = true;
    return changed ? next : prev;
  });
  useEffect(() => { if (cloudMode) settleIntent(); }, [comments, cloudMode]);   // eslint-disable-line react-hooks/exhaustive-deps

  const reactionsOf = (c) => {
    if (!cloudMode) return local[c.id] || [];
    let list = c.reactions || [];
    for (const [kind, on] of Object.entries(intent[c.id] || {})) {
      if (mineOn(list, kind) !== on) list = toggleReaction(list, kind, me);
    }
    return list;
  };

  const toggleFor = (c, kind) => {
    const before = reactionsOf(c);
    const next = toggleReaction(before, kind, me);
    if (next === before) return;
    const turnedOn = next.length > before.length;
    if (!cloudMode) {
      setLocal(prev => ({ ...prev, [c.id]: next }));
      writeGuestReactions({ ...readGuestReactions(), [c.id]: next });
      return;
    }
    const key = `${c.id}:${kind}`;
    setIntent(prev => ({ ...prev, [c.id]: { ...prev[c.id], [kind]: turnedOn } }));
    pending.current[key] = (pending.current[key] || 0) + 1;
    const card = cardOfComment(c.id);
    chain.current[key] = (chain.current[key] || Promise.resolve()).then(() => commentReactionCloud(c.id, kind, turnedOn)
      // 취소는 아무에게도 알리지 않는다. 본인 제외는 notifyReaction이 auth user id로
      // 최종 차단한다 — 이름으로 미리 거르지 않는 이유는 판정이 두 곳으로 갈라지면
      // 한쪽이 조용히 어긋나기 때문이다(§6-29).
      // **알림은 그 댓글의 첫 반응 한 번만**(사용자 피드백 2026-08-30 — "너무 쌓일
      // 것 같다"). 반응이 이미 있던 댓글(before가 비어 있지 않음)에는 보내지 않는다 —
      // 몇 명이 눌렀는지는 댓글을 열면 얼굴로 보인다. before는 이미 화면이 들고 있는
      // 배열이라 왕복이 늘지 않는다.
      .then(() => turnedOn && before.length === 0 && notifyReaction(c.author, {
        actorName: currentUser?.name, cardId: card?.id, projectId: card?.projectId,
        preview: String(c.text || '').slice(0, 80),
      }))
      .catch(e => {
        console.error('[cloud] 반응을 저장하지 못했습니다:', e);
        // 화면이 거짓말하지 않게 되돌린다 — 덮개를 걷으면 서버 값이 보인다
        setIntent(prev => { const { [kind]: _drop, ...rest } = prev[c.id] || {}; return { ...prev, [c.id]: rest }; });
        showToast('반응을 남기지 못했어요\n잠시 후 다시 시도해주세요');
      })
      .finally(() => { pending.current[key] -= 1; settleIntent(); }));
  };

  const peekPeople = useMemo(() => {
    if (!peekAt) return [];
    const c = all.find(x => x.id === peekAt.commentId);
    if (!c) return [];
    return reactionSummary(reactionsOf(c), me.userId).find(s => s.kind === peekAt.kind)?.people || [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peekAt, all, local, intent, cloudMode, me.userId]);
  // 고정한 댓글은 맨 위 묶음으로 빠지고(고정한 차례), 나머지만 시간 순 목록·'이전 댓글'에 든다(services/commentMarks.js)
  const { pinned, rest: allTopLevel } = useMemo(() => splitPinned(all), [all]);
  // 해결한 댓글 중 펼쳐 둔 것 — 창을 다시 열면 다시 접힌다
  const [openResolved, setOpenResolved] = useState(() => new Set());
  const toggleResolved = (id) => setOpenResolved(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const mark = (id, what) => markComment(cardId, id, what, currentUser?.name || '', { cloud: cloudMode });
  const pinOk = (c) => canPin({ comment: c, assignees, me: currentUser?.name || '', isMaster, isAdmin });
  const repliesByParent = useMemo(() => {
    const m = new Map();
    for (const c of all) if (c.parentId) { if (!m.has(c.parentId)) m.set(c.parentId, []); m.get(c.parentId).push(c); }
    return m;
  }, [all]);
  const getReplies = (id) => repliesByParent.get(id) || [];

  // 최신 댓글이 아래쪽이므로 뒤에서 N개만 노출 — 보여 줄 댓글(focusId)이 접힌 쪽에 있으면 다 편다
  const focusTop = focusId ? (all.find(c => c.id === focusId)?.parentId || focusId) : null;
  const focusFolded = !!focusTop && !pinned.some(c => c.id === focusTop) && !allTopLevel.slice(-INITIAL_COMMENTS).some(c => c.id === focusTop);
  const hiddenCount = showAll || focusFolded ? 0 : Math.max(0, allTopLevel.length - INITIAL_COMMENTS);
  const topLevel = hiddenCount > 0 ? allTopLevel.slice(-INITIAL_COMMENTS) : allTopLevel;

  const setDraft = (parentId, text) => setReplyDrafts(prev => {
    const next = { ...prev, [parentId]: text };
    keepDraft(cardId, { replies: next });
    return next;
  });
  // 열린 답글 칸 하나가 글을 따라 자란다(답글 칸은 한 번에 하나만 열린다)
  const replyGrowRef = useAutoGrow(replyingTo ? `${replyingTo}\n${replyDrafts[replyingTo] || ''}` : null);
  const submitReply = (parentId) => {
    const text = (replyDrafts[parentId] || '').trim();
    if (!text) return;
    onReply(text, parentId);
    setDraft(parentId, '');
    setReplyingTo(null);
  };
  // 닫기는 초안을 지우지 않는다 — 실수로 접었을 때 다시 열면 쓰던 글이 그대로 있다.
  // 비어 있을 때만 아예 지워서 '작성 중' 표시가 남지 않게 한다.
  const closeReply = (parentId) => {
    setReplyingTo(null);
    if (!(replyDrafts[parentId] || '').trim()) setDraft(parentId, '');
  };

  // 읽는 중 + 아직 아무것도 없을 때만 스켈레톤 — 이미 담아둔 댓글이 있으면(재열람)
  // 그대로 보여주고 조용히 갱신한다
  if (all.length === 0) {
    if (loading) return <ListSkeleton kind="comment" />;
    return <p className="text-center mt-8 text-xs text-fg-faint">첫 댓글을 남겨보세요!</p>;
  }

  // 최상위 댓글 한 줄(답글·답글 칸까지) — 고정 묶음과 시간 순 목록이 같이 쓴다
  // 해결로 바꾸면 본문이 그 자리에서 접히고 한 줄 머리가 펴진다(둘 다 Fold — 뚝 바뀌지 않게) · 고정 묶음의 줄은 옮겨 설 때 .dc-move-in
  const thread = (c, moved = false) => {
    const resolvedOpen = !c.resolvedAt || openResolved.has(c.id) || focusTop === c.id;
    return (
        <div key={c.id} data-thread={c.id} className={`py-3 first:pt-0 ${moved ? 'dc-move-in' : 'animate-in fade-in duration-200'}`}>
          <Fold open={!!c.resolvedAt}>
            <ResolvedLine c={c} replies={getReplies(c.id).length} open={resolvedOpen} onToggle={() => toggleResolved(c.id)} />
          </Fold>
          <Fold open={resolvedOpen}><div className={c.resolvedAt ? 'pt-2' : undefined}>
          <CommentBody c={c} currentUser={currentUser} onUpdate={onUpdate} onDelete={onDelete} hasReplies={getReplies(c.id).length > 0}
            reactions={reactionsOf(c)} myKey={me.userId} onToggleReaction={toggleFor} flash={flashId === c.id}
            onOpenReaction={(cc, kind) => setPeekAt({ commentId: cc.id, kind })}
            failed={failed.get(c.id) || null} onResend={() => resend(c.id)} onMark={mark} canPinIt={pinOk(c)} />
          {/* 답글 버튼은 **언제나 보인다.** 예전에는 데스크톱에서 hover해야 나타났는데,
              그러면 답글이라는 기능 자체가 마우스를 올려 본 사람에게만 있다(§8).
              답글이 있으면 개수를 같이 적는다 — 아래 접힌 줄이 몇 개인지 눌러 보지
              않고도 안다. 접었는데 쓰던 글이 남아 있으면 그것도 말해 준다. */}
          {/* 못 보낸 댓글에는 답글을 달 수 없다(서버에 없는 글이다 · 시안 A1) */}
          {!failed.has(c.id) && <div className="pl-8 mt-1">
            <button
              onClick={() => (replyingTo === c.id ? closeReply(c.id) : setReplyingTo(c.id))}
              aria-expanded={replyingTo === c.id}
              className={`text-[10px] transition-colors ${replyingTo === c.id ? 'text-accent-text font-semibold' : 'text-fg-muted hover:text-accent-text'}`}
            >
              답글{getReplies(c.id).length > 0 ? ` ${getReplies(c.id).length}` : ''}
              {replyingTo !== c.id && (replyDrafts[c.id] || '').trim() ? ' · 작성 중' : ''}
            </button>
          </div>}
          {(getReplies(c.id).length > 0 || replyingTo === c.id) && (
            <div className="ml-8 mt-2 border-l border-line pl-3 space-y-3">
              {getReplies(c.id).map(r => (
                <div key={r.id} className="animate-in fade-in duration-200">
                  <CommentBody c={r} currentUser={currentUser} onUpdate={onUpdate} onDelete={onDelete}
                    reactions={reactionsOf(r)} myKey={me.userId} onToggleReaction={toggleFor} flash={flashId === r.id}
                    onOpenReaction={(cc, kind) => setPeekAt({ commentId: cc.id, kind })}
                    failed={failed.get(r.id) || null} onResend={() => resend(r.id)} />
                </div>
              ))}
              {replyingTo === c.id && (
                // 답글 입력도 댓글 입력과 **같은 부품·같은 규칙**이다(사용자 요청
                // 2026-08-31 — "답글 UX도 챙겨야 한다"). 예전에는 맨 <input> 한 줄이라
                // ① @멘션 자동완성이 없었다. 이름을 손으로 쳐야 했고 표시명이 조금만
                //    어긋나면(`@해리`) 알림이 **조용히** 안 갔다(notifyComment는 표시명
                //    정확 일치로 사람을 찾는다). 이게 겉모양이 아니라 기능 문제였다.
                // ② 줄바꿈이 안 됐다(Enter가 곧 등록).
                // ③ 버튼이 없어서 모바일에는 'Enter로 등록·Esc로 취소'가 아예 없는
                //    조작이었다(자동 초점도 모바일에서는 끄는 자리다).
                // ④ 누구에게 다는 답글인지 화면에 없었다.
                // 열릴 때 답글 칸 전체(버튼까지)를 부드럽게 끌어온다(revealReply). 키보드가 올라올 때·치는 동안은
                // `data-kb-keep`이 App.jsx의 커서 따라가기에 '이 묶음까지 같이 보이게'라고 알린다 — 그 셈은 댓글 목록 통의
                // 바닥(아래 댓글 입력 칸)까지 안다(2026-10-14 점검 · PITFALLS 47-a). 키보드가 떠 있는 동안 목록 안에서
                // 글을 쓰면 아래 댓글 입력 칸은 비켜 준다(index.css `.cmt-input` — 작은 폰에서는 답글 칸이 들어갈 자리가 없었다).
                <div ref={revealReply} data-kb-keep className="animate-in fade-in duration-200">
                  <p className="text-[10px] text-fg-muted mb-1">
                    <span className="font-semibold text-fg-muted">{c.author}</span>님에게 답글
                  </p>
                  <MentionInput
                    as="textarea" value={replyDrafts[c.id] || ''} onChange={(v) => setDraft(c.id, v)}
                    members={members} autoFocus={!isMobileViewport()} elementRef={replyGrowRef}
                    placeholder="@이름 으로 멘션..."
                    className="w-full text-xs border border-line rounded-xs px-2 py-1.5 bg-surface text-fg placeholder:text-fg-faint resize-none min-h-14 focus:border-accent focus:shadow-soft outline-none transition-[border-color,box-shadow]"
                    onKeyDown={e => {
                      if (imeComposing(e)) return;
                      // 댓글 입력과 같다 — Enter는 등록, Shift+Enter는 줄바꿈(손가락 기기는 Enter가 줄바꿈 · 아래 CommentInput)
                      if (e.key === 'Enter' && !e.shiftKey && !coarsePointer()) { e.preventDefault(); submitReply(c.id); }
                      if (e.key === 'Escape') closeReply(c.id);
                    }}
                  />
                  <div className="flex justify-end items-center gap-1.5 mt-1.5">
                    <button type="button" onClick={() => closeReply(c.id)}
                      className="px-2.5 py-1.5 rounded-md text-[10px] font-semibold text-fg-muted hover:bg-surface-hover transition active:scale-95">취소</button>
                    <button type="button" onClick={() => submitReply(c.id)} disabled={!(replyDrafts[c.id] || '').trim()}
                      className={BTN}>답글</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div></Fold>
        </div>
    );
  };

  return (
    <div ref={rootRef}>
      {hiddenCount > 0 && (
        <button
          type="button" onClick={showOlder}
          className="w-full text-[11px] text-accent-text hover:bg-surface-hover rounded-md py-2 mb-1 transition active:scale-95"
        >이전 댓글 {hiddenCount}개 더 보기</button>
      )}
      {pinned.length > 0 && (
        <div data-pinned-comments="" className="dc-move-in mb-3 rounded-lg border border-line bg-surface px-3 pt-2.5">
          <p className="flex items-center gap-1.5 pb-2 text-[10.5px] font-bold text-fg-muted">
            <Pin size={11} className="text-accent-text" />고정한 댓글<span className="tabular-nums font-semibold">{pinned.length}</span>
          </p>
          <div className="divide-y divide-line/60">{pinned.map(c => thread(c, true))}</div>
        </div>
      )}
      <div className="divide-y divide-line/60">{topLevel.map(c => thread(c))}</div>
      {peekAt && peekPeople.length > 0 && (
        <ReactionPeopleModal kind={peekAt.kind} people={peekPeople} onClose={() => setPeekAt(null)} />
      )}
    </div>
  );
});

// 활동 action 문자열 키워드 → 타임라인 dot 색상 매핑
// 순서 주의: '상태를 …로 변경'처럼 여러 키워드를 동시에 가진 문장이 있어
// 더 구체적인 것부터 검사한다.
const activityDotColor = (action = '') => {
  if (action.includes('생성')) return 'bg-tag-green-fg';
  if (action.includes('상태')) {
    if (action.includes('완료')) return 'bg-tag-green-fg';
    if (action.includes('보류')) return 'bg-status-hold';
    return 'bg-accent';
  }
  if (action.includes('댓글') || action.includes('답글')) return 'bg-tag-purple-fg';
  if (action.includes('파일')) return 'bg-tag-blue-fg';
  // 제목·상세 내용·일정·담당자·담당 팀 변경
  if (action.includes('변경') || action.includes('수정') || action.includes('비웠') || action.includes('지웠')) return 'bg-tag-yellow-fg';
  return 'bg-fg-faint';
};

const INITIAL_LOGS = 20;

export const ActivityPanel = React.memo(({ logs, loading = false }) => {
  const [showAll, setShowAll] = useState(false);
  const all = logs || [];
  // 최신순 + 처음에는 상위 N개만
  const ordered = useMemo(() => all.slice().reverse(), [all]);
  const hiddenCount = showAll ? 0 : Math.max(0, ordered.length - INITIAL_LOGS);
  const shown = hiddenCount > 0 ? ordered.slice(0, INITIAL_LOGS) : ordered;

  if (all.length === 0 && loading) return <ListSkeleton kind="activity" />;
  if (all.length === 0) return (
    <div className="text-center mt-6">
      <span className="inline-flex w-8 h-8 rounded-full bg-tag-purple text-tag-purple-fg items-center justify-center mb-2"><span className="w-1.5 h-1.5 rounded-full bg-current" /></span>
      <p className="text-xs text-fg-faint">아직 활동 기록이 없어요</p>
    </div>
  );

  return (
    <div className="space-y-4 relative before:absolute before:inset-y-1 before:left-[3px] before:w-px before:bg-line">
      {shown.map(l => (
        <div key={l.id} className="relative flex items-start gap-3">
          <div className={`mt-1 w-[7px] h-[7px] rounded-full ring-4 ring-surface-2 z-10 shrink-0 ${activityDotColor(l.action)}`}></div>
          <div className="min-w-0">
            <p className="text-[11px] text-fg-secondary leading-snug"><span className="font-semibold text-fg">{l.author}</span>님이 {l.action}</p>
            <p className="text-[10px] text-fg-muted mt-0.5">{formatDate(l.timestamp)}</p>
          </div>
        </div>
      ))}
      {hiddenCount > 0 && (
        <button
          type="button" onClick={() => setShowAll(true)}
          className="relative w-full text-[11px] text-accent-text hover:bg-surface-hover rounded-md py-2 transition active:scale-95"
        >이전 기록 {hiddenCount}개 더 보기</button>
      )}
    </div>
  );
});

// cardId — 쓰던 글을 업무마다 남긴다(위 '쓰던 댓글·답글'). 부르는 쪽이 업무마다 key를 준다.
export const CommentInput = ({ cardId, onAdd, members = [] }) => {
  const [val, setVal] = useState(() => draftOf(cardId).comment);
  const growRef = useAutoGrow(val);
  const change = (v) => { setVal(v); keepDraft(cardId, { comment: v }); };
  const submit = () => { if (val.trim()) { onAdd(val); change(''); } };

  return (
    <div className="cmt-input p-3 bg-surface border-t border-line shrink-0 relative">
      <MentionInput
        as="textarea" value={val} onChange={change} members={members} dropUp elementRef={growRef}
        placeholder="@이름 으로 멘션..."
        className="w-full text-xs border border-line rounded-xs p-2 focus:ring-2 focus:ring-accent outline-none resize-none min-h-14 bg-surface text-fg placeholder:text-fg-faint"
        // **손가락 기기에서는 Enter가 줄바꿈이다**(2026-09-25 감사 9) — 폰 키보드에는 Shift+Enter가
        // 없어서 Enter가 곧 등록이면 댓글·답글·댓글 수정에서 줄을 바꿀 길이 없었다. 등록은
        // 옆의 버튼이 한다(세 칸 모두 버튼이 있다). 마우스·트랙패드 기기는 예전 그대로다.
        onKeyDown={e => { if (imeComposing(e)) return; if (e.key === 'Enter' && !e.shiftKey && !coarsePointer()) { e.preventDefault(); submit(); } }}
      />
      <div className="flex justify-end mt-2 items-center">
        <button onClick={submit} disabled={!val.trim()} className={BTN}>등록</button>
      </div>
    </div>
  );
};
