import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, CheckSquare, MessageSquare, Paperclip } from 'lucide-react';
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors,
  useDraggable, useDroppable,
} from '@dnd-kit/core';
import { dropCollision } from './dropCollision.js';
import { CONFIG, teamPaint, teamColor } from '../config.js';
import { subtaskProgress, mdDot } from '../utils.js';
import { Avatar } from './Avatar.jsx';
import { ViewerFaces } from './layout.jsx';
import { CardLockMark } from './cardLock.jsx';
import { STATUS_BAR, STATUS_DOT_VAR, byDue } from '../views/dashboardParts.jsx';
import { useStore } from '../store/workspaceStore.js';
import { selectProjectsMap } from '../store/selectors.js';
import { useAnchoredPos, popMotion } from './ConfirmPopover.jsx';
import { useEnterStagger } from '../hooks/useEnterStagger.js';
import { isOverdue, todayIso } from '../services/taskCounts.js';
import { FadeRow } from '../hooks/useEdgeFade.js';
import { teamName } from '../services/sunWords.js';

// ============================================================================
// 칸반 보드 (dnd-kit) — 카드 · 상태 칩 · 컬럼 · 상시 줄
// 캘린더는 같은 자리에 놓이는 다른 보기라 calendar.jsx로 나눠 뒀다.
// **상시(0075)는 칸이 아니다** — 네 칸 위 한 줄(OngoingRow)에 칩으로 선다(사용자가 목업에서 고른 C안 ·
// 2026-09-25). 카드를 그 줄에 놓으면 상시, 줄의 칩을 칸에 놓으면 그 상태다. 0건이면 줄이 없다.
// **네 칸은 폭을 나눠 쓴다**(768px부터 칸 최소 180px · 2026-10-14 시안 'Board') — 그보다 좁으면 가로로 넘기고
// 오른쪽 끝이 옅다(.x-fade-edge · 넘칠 때만 마스크 · PITFALLS 50-d).
// ============================================================================
const ONGOING = CONFIG.STATUS_ONGOING;
const ONGOING_DROP = 'ongoing-row';   // 줄의 드롭 id — 컬럼(상태 이름)·'card:'·'chip:'과 겹치지 않게

// 놓을 곳은 "손가락/커서가 있는 곳" 기준으로 판단한다(dropCollision.js — 소모임·모바일 탭과 한 벌).
// 남은 날 → 라벨. 완료·보류 중은 날짜만(회색), 지난 건은 "N일 지남"으로 눈에 걸리게.
// 보류 중은 멈춘 일이라 지연이 아니다(taskCounts.isOverdue · 2026-09-25 셈 감사) — 예전에는
// 보류 카드의 지난 마감이 빨간 'N일 지남'으로 서서 대시보드 KPI의 지연과 다른 말을 했다.
const ddLabel = (task) => {
  if (!task.dueDate) return '';
  const d = Math.round((new Date(`${task.dueDate}T00:00:00`) - new Date(new Date().toDateString())) / 86400000);
  if (task.status === '완료' || task.status === '보류 중') return mdDot(task.dueDate);
  if (d < 0) return `${-d}일 지남`;
  return d === 0 ? '오늘' : `D-${d}`;
};
const isLate = (task) => isOverdue(task, todayIso());

// 누르는 순간 카드가 들린다(UI 다듬기 2차 M20 · .dc-press-up · PITFALLS 76-d) — 끌기 시작 거리(마우스 6px)·길게 누르기(손가락 200ms)를
// 넘기 전에 '잡혔다'를 먼저 보여 준다. 클래스는 DOM에 바로 붙인다(다시 그리면 보드 카드 서른 장의 memo가 흔들린다 · 9-bm).
// 손가락은 100ms 뒤에 든다 — 보드를 굴리려고 카드에 닿을 때마다 들렸다 떨어지면 깜빡인다(굴리기는 그 안에 pointercancel이 온다).
// 카드 안 버튼(상태 옮기기 등)을 누를 때는 들지 않는다. 끌기가 시작되면 React가 className(opacity-40)을 통째로 다시 써서 저절로 내려온다 —
// 손에 든 것은 DragOverlay가 그린다.
const TOUCH_LIFT_MS = 100;
function pressLift(e) {
  const el = e.currentTarget;
  // 카드 자신도 role="button"이다(dnd-kit attributes) — 카드 안쪽에서 만난 것만 거른다
  const inner = e.target.closest?.('button, a, input, textarea, [role="button"]');
  if (e.button !== 0 || (inner && inner !== el)) return;
  let timer = 0;
  const up = () => { clearTimeout(timer); el.classList.remove('dc-press-up'); off(); };
  const off = () => ['pointerup', 'pointercancel'].forEach(t => window.removeEventListener(t, up, true));
  ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, up, true));
  if (e.pointerType === 'touch') timer = setTimeout(() => el.classList.add('dc-press-up'), TOUCH_LIFT_MS);
  else el.classList.add('dc-press-up');
}

// 카드 내부 프레젠테이션 (실제 카드 + DragOverlay 미리보기 공용)
// 좌측 3px 팀 컬러 레일 → 팀명(10px) → 제목(14px) → 담당자·D-day (핸드오프 규격)
const TaskCardInner = React.memo(({ task, projectsMap, showProjectBadge, action = null }) => {
  const late = isLate(task);
  const rail = teamPaint(task.teams, true);
  const sub = subtaskProgress(task.subtasks || []);
  // 클라우드에서는 트리거가 유지하는 개수 컬럼을, 게스트 모드에서는 실제 배열을 센다
  // (게스트에는 서버가 없어 컬럼이 없다). 창을 연 카드는 배열이 더 최신일 수 있으니
  // 둘 중 큰 값을 쓴다 — 방금 남긴 댓글이 카드에서 0으로 보이면 이상하다.
  const counts = {
    comments: Math.max(task.commentCount ?? 0, (task.comments || []).filter(c => !c.parentId).length),
    files: Math.max(task.fileCount ?? 0, (task.attachments || []).length),
  };
  return (
    <div className="flex gap-2.5">
      <span className="shrink-0 w-[3px] rounded-full my-0.5" style={rail} />
      <span className="flex-1 min-w-0">
        {showProjectBadge && projectsMap[task.projectId] && (
          <span className="block text-[10px] text-fg-muted mb-0.5 truncate">{projectsMap[task.projectId].title}</span>
        )}
        <span className="flex items-center gap-1.5 mb-[3px] min-w-0">
          <span className="flex-1 min-w-0 flex flex-wrap gap-x-1.5">
            {task.teams.map(t => (
              <span key={t} className="text-[10px] font-bold" style={{ letterSpacing: '.02em', color: teamColor(t) }}>{teamName(t)}</span>
            ))}
          </span>
          {/* 지금 이 업무 창을 열어 둔 사람(본인 제외·최대 3명). 팀 이름 칸이 flex-1이라
              얼굴이 붙어도 오른쪽의 상태 옮기기 버튼·마감일 자리는 그대로다.
              **아무 데도 남지 않는다** — 그 사람이 창을 닫으면 같이 사라진다(§7). */}
          {task.id && <ViewerFaces cardId={task.id} className="shrink-0" />}
          {action}
        </span>
        {/* 잠긴 업무(0099)는 제목 앞 자물쇠(시안 ③ · 움직이지 않는다) — 담당자·마감·개수는 그대로 */}
        <span className="block text-sm font-semibold text-fg" style={{ lineHeight: 1.4, letterSpacing: '-0.2px' }}><CardLockMark task={task} />{task.title}</span>
        <span className="flex items-center justify-between gap-2 mt-2">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {task.assignees.length > 0 ? (
              <>
                <Avatar name={task.assignees[0]} className="flex w-[18px] h-[18px] text-[9.5px]" />
                <span className="text-[11px] text-fg-muted truncate">{task.assignees[0]}{task.assignees.length > 1 ? ` +${task.assignees.length - 1}` : ''}</span>
              </>
            ) : <span className="text-[11px] text-fg-muted truncate">담당자 미지정</span>}
          </span>
          <span className="shrink-0 inline-flex items-center gap-2">
            {/* 하위 업무 진척 — 카드를 열지 않아도 몇 단계 남았는지 보인다.
                subtasks는 cards 컬럼이라 목록 로드에 이미 들어와 있다.
                항목이 없으면 아무것도 안 그린다. */}
            {sub.total > 0 && (
              <span className="inline-flex items-center gap-1 text-[10.5px] tabular-nums"
                style={{ color: sub.done === sub.total ? 'var(--app-tag-green-fg)' : 'var(--app-ink-muted)' }}
                title={`하위 업무 ${sub.done}/${sub.total}`}>
                <CheckSquare size={10} strokeWidth={2} />{sub.done}/{sub.total}
              </span>
            )}
            {/* 댓글·첨부는 업무 창을 열어야 보이는 데이터라, 개수만 카드가 들고 있다
                (0016의 comment_count·file_count — 트리거가 DB에서 유지한다).
                0이면 그리지 않는다: 대화가 없다는 것을 굳이 말할 필요가 없다. */}
            {counts.comments > 0 && (
              <span className="inline-flex items-center gap-1 text-[10.5px] tabular-nums text-fg-muted"
                title={`댓글 ${counts.comments}`}>
                <MessageSquare size={10} strokeWidth={2} />{counts.comments}
              </span>
            )}
            {counts.files > 0 && (
              <span className="inline-flex items-center gap-1 text-[10.5px] tabular-nums text-fg-muted"
                title={`첨부 ${counts.files}`}>
                <Paperclip size={10} strokeWidth={2} />{counts.files}
              </span>
            )}
            {task.dueDate && (
              <span className="text-[11px] font-bold tabular-nums px-1.5 py-px rounded-xs"
                style={{ background: late ? 'var(--app-tag-red)' : 'transparent', color: late ? 'var(--app-tag-red-fg)' : 'var(--app-ink-muted)' }}>
                {ddLabel(task)}
              </span>
            )}
          </span>
        </span>
      </span>
    </div>
  );
});

// 상태 고르기 팝오버 — 보드 카드의 상태 옮기기(아래 StatusMoveButton)와 업무 창 보기 화면의 상태 칩(modals.jsx · UX 다듬기 2차 D1)이
// 같이 쓴다. 150px · 다섯 줄(상시는 맨 아래 · config STATUS_PICK) · body 포털 + useAnchoredPos(HANDOFF §8 — 카드에 content-visibility가 걸려
// 있어 카드 안의 position:fixed는 뷰포트가 아니라 카드를 기준으로 잡힌다). 바깥 누름·Esc로 닫는다 — rootRef(트리거 묶음)와 판은 '안'이다.
// align — 'start'면 트리거 왼쪽 끝에 맞춘다(줄 앞쪽에 선 상태 칩 · 기본은 오른쪽 끝 — 카드 우상단 버튼).
export function StatusMenu({ anchorRef, rootRef, open, onClose, current, onPick, align }) {
  const popRef = React.useRef(null);
  const [pos] = useAnchoredPos(anchorRef, open, 150, 192, 8, popRef, align ? { align } : null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      const inside = rootRef?.current?.contains(e.target) || popRef.current?.contains(e.target);
      if (!inside) onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, rootRef]);

  if (!open) return null;
  return createPortal(
        <div
          ref={popRef}
          style={{ position: 'fixed', left: pos.left, top: pos.top, width: 150, ...popMotion(pos) }}
          className="dc-pop transition-none z-[90] bg-surface border border-line rounded-md shadow-soft p-[5px]"
        >
          {/* 상시도 고를 수 있다(맨 아래 · config STATUS_PICK) — 칸이 아니라 보드 위 줄로 간다 */}
          {CONFIG.STATUS_PICK.map(s => (
            <button
              key={s} type="button"
              onClick={(e) => { e.stopPropagation(); onClose(); if (s !== current) onPick(s); }}
              className="w-full flex items-center gap-2 px-2 py-[7px] rounded-sm text-left text-[12.5px] transition-colors hover:bg-surface-hover"
              style={{
                background: s === current ? 'var(--app-surface-hover)' : 'transparent',
                color: s === current ? 'var(--app-ink)' : 'var(--app-ink-muted)',
              }}
            >
              <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: STATUS_DOT_VAR[s] }} />
              <span className="flex-1 truncate">{s}</span>
            </button>
          ))}
        </div>,
        document.body
  );
}

// 모바일에서 끌지 않고 상태를 옮기는 버튼 — 카드마다 하나(모바일 전용).
// 길게 눌러 끌기는 그대로 두고, "탭 → 상태 고르기"라는 확실한 길을 하나 더 준다.
// 팝오버는 위 StatusMenu(포털)다.
function StatusMoveButton({ task, onStatusChange }) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef(null);
  const btnRef = React.useRef(null);
  const close = React.useCallback(() => setOpen(false), []);

  // pointerDown까지 막아야 dnd-kit이 이 버튼을 드래그 시작으로 보지 않는다
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };

  // 카드 우상단 24×24 버튼 → 150px 팝오버 (핸드오프 규격). 데스크톱에도 둔다 —
  // 드래그를 못 하는 상황(터치패드·확대 상태)에서도 상태를 옮길 길이 있어야 한다.
  return (
    <span ref={rootRef} className="inline-flex shrink-0">
      <span ref={btnRef} className="inline-flex">
        <button
          type="button" title="상태 옮기기" aria-label="상태 옮기기"
          onPointerDown={stop} onTouchStart={stop} onMouseDown={stop}
          onClick={(e) => { e.stopPropagation(); setOpen(o => !o); }}
          className="w-6 h-6 -mr-1 -mt-0.5 rounded-md flex items-center justify-center text-fg-faint hover:text-accent-text hover:bg-surface-hover transition-colors"
        >
          <ArrowLeftRight size={13} />
        </button>
      </span>
      <StatusMenu anchorRef={btnRef} rootRef={rootRef} open={open} onClose={close} current={task.status}
        onPick={(s) => onStatusChange(task, s)} />
    </span>
  );
}

// 드래그 가능한 카드 — 클릭(모달)과 드래그는 센서 activationConstraint(distance/delay)로 구분
function DraggableCard({ task, index, projectsMap, showProjectBadge, onTaskClick, onStatusChange }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  // 카드도 드롭 대상이다 — 컬럼만 대상이면 "이 컬럼으로"밖에 말할 수 없어서 같은
  // 상태 안에서는 순서를 바꿀 수가 없다. 'card:' 접두사로 컬럼·상태 칩과 가른다.
  // dnd-kit은 ref를 하나만 받으므로 두 훅의 ref를 손으로 합친다.
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `card:${task.id}` });
  const setRefs = React.useCallback((el) => { setNodeRef(el); setDropRef(el); }, [setNodeRef, setDropRef]);
  // **엘리먼트를 묶어 둔다.** dnd-kit은 끄는 동안 컨텍스트가 바뀔 때마다 모든
  // draggable/droppable을 다시 그리는데, 여기서 `action`을 매번 새로 만들면 그 새 참조
  // 때문에 `TaskCardInner`의 React.memo가 **언제나 빗나가서** 카드 서른 장의 속(얼굴·
  // 하위 업무·댓글 수 …)이 프레임마다 통째로 다시 그려졌다. task와 onStatusChange는
  // 둘 다 안정된 참조다(App의 useCallback · 스토어의 카드 객체).
  const action = React.useMemo(
    () => <StatusMoveButton task={task} onStatusChange={onStatusChange} />,
    [task, onStatusChange]);
  return (
    <div
      ref={setRefs} {...attributes} {...listeners} data-flip={task.id}
      onPointerDown={pressLift}
      onClick={() => onTaskClick(task)}
      // 카드를 흰 상자로 세우지 않고 목록의 한 줄로 둔다 — 얇은 구분선만.
      // 상자 + 그림자 + 라운드를 카드마다 반복하면 화면이 자동 생성된 것처럼 읽힌다.
      style={{ animationDelay: `${Math.min(index ?? 0, 10) * 24}ms`, borderBottom: '1px solid var(--app-line)' }}
      className={`board-card dc-card relative pr-2 pt-[11px] pb-3 cursor-grab active:cursor-grabbing hover:bg-surface-hover transition-colors ${isDragging ? 'opacity-40' : ''} ${isOver && !isDragging ? 'shadow-[inset_0_2px_0_0_var(--app-accent)]' : ''}`}
    >
      <TaskCardInner
        task={task} projectsMap={projectsMap} showProjectBadge={showProjectBadge}
        action={action}
      />
    </div>
  );
}

// 모바일 상태 칩 — 탭하면 그 컬럼으로 이동, 드래그 중에는 드롭 타깃.
// 컬럼과 id가 겹치지 않게 'chip:' 접두사를 쓰고 handleDragEnd에서 벗겨낸다.
function StatusChip({ status, count, current, dragging, isDraggedStatus, onClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: `chip:${status}` });
  const base = 'shrink-0 inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-full border text-[11px] font-semibold transition active:scale-95';
  // 그림자는 두지 않는다 — 칩 줄이 가로 스크롤 통이라 그림자가 통 가장자리에서 잘려 둥근 칩 뒤에 네모난
  // 회색 조각으로 보였다(2026-10-14 점검 · PITFALLS 49-e). 고른 칩은 accent 테두리·surface 바탕으로 이미 갈린다.
  let tone;
  if (dragging) {
    if (isOver) tone = 'bg-accent-weak border-accent text-accent-text scale-105';
    else if (isDraggedStatus) tone = 'bg-surface-2 border-line border-dashed text-fg-muted';
    else tone = 'bg-surface border-accent border-dashed text-fg-muted';
  } else {
    tone = current ? 'bg-surface border-accent text-fg' : 'bg-surface-2 border-line text-fg-muted';
  }
  return (
    <button ref={setNodeRef} type="button" onClick={onClick} className={`${base} ${tone}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${CONFIG.STATUS_DOTS[status] || 'bg-fg-faint'}`} />
      {status}
      <span className="text-fg-muted font-normal">{count}</span>
    </button>
  );
}

// 드롭 대상 컬럼(status) — dnd-kit useDroppable의 isOver로 강조
function ColumnDroppable({ status, count, share, dragging, empty, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      // 모바일: 82vw로 다음 컬럼이 살짝 보이게(더 있다는 신호) + 스냅
      // 768px부터: 네 칸이 폭을 똑같이 나눠 쓰고(flex-1 basis-0) 칸마다 최소 180px(2026-10-14 시안 'Board' —
      // 210이던 때는 아이패드 세로 820에서 '완료' 칸이 잘렸다). 그보다 좁으면 가로로 넘기고 오른쪽 끝이 옅다.
      className={`flex-1 basis-0 min-w-[82vw] md:min-w-[180px] flex flex-col min-h-0 snap-start h-full rounded-sm transition-colors duration-150 ${isOver ? 'bg-accent-weak/70' : ''}`}
    >
      {/* 컬럼 헤더: 상태 점 + 이름 + 건수 + 우측 44×3px 비중 바 */}
      <div className="flex items-center gap-[7px] pb-2 shrink-0" style={{ borderBottom: '1px solid var(--app-line)' }}>
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: STATUS_DOT_VAR[status] }} />
        <h3 className="text-[12.5px] font-bold text-fg">{status}</h3>
        <span className="text-[11.5px] font-semibold text-fg-muted tabular-nums">{count}</span>
        <span className="flex-1" />
        <span className="block w-11 rounded-full overflow-hidden shrink-0" style={{ height: 3, background: 'var(--p-track)' }}>
          <span className="dc-bar-fill block h-full rounded-full"
            style={{ background: STATUS_BAR[status], transform: `scaleX(${(share || 0).toFixed(3)})`, transitionDuration: '.45s' }} />
        </span>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto pt-0.5">
        {children}
        {empty && !dragging && (
          <div className="py-[22px] text-center">
            <EmptyColumnMark />
            <p className="text-[11px] text-fg-muted">아직 업무가 없어요</p>
          </div>
        )}
        {/* 드래그 중일 때만 드롭 존 안내 표시 */}
        <div className={`h-16 border border-dashed rounded-sm flex items-center justify-center text-xs transition-all ${dragging ? (isOver ? 'opacity-100 border-accent text-accent-text' : 'opacity-100 border-line text-fg-faint') : 'opacity-0 border-transparent text-fg-faint'}`}>여기로 놓기</div>
      </div>
    </div>
  );
}

// 빈 칸 표식 — 카드 한 장이 선으로 그려진다(로티 파일 없이 선 애니메이션 하나로).
function EmptyColumnMark() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 mx-auto mb-1.5" aria-hidden="true"
      fill="none" stroke="var(--app-line)" strokeWidth="1.6" strokeLinecap="round">
      <path className="dc-draw" pathLength="1"
        d="M8 9.5h24a2.5 2.5 0 0 1 2.5 2.5v16a2.5 2.5 0 0 1-2.5 2.5H8a2.5 2.5 0 0 1-2.5-2.5V12A2.5 2.5 0 0 1 8 9.5Z" />
      <path className="dc-draw dc-draw-2" pathLength="1" d="M11 17.5h13" />
      <path className="dc-draw dc-draw-3" pathLength="1" d="M11 23.5h8" />
    </svg>
  );
}

// ── 상시 줄 ─────────────────────────────────────────────────────────────────
// 칩 = 제목 + 담당자 얼굴(날짜 없음 — 상시는 마감이 없다). 누르면 업무 창, 끌면 칸으로.
// 카드(.board-card)와 클래스를 가른다 — 검사(drag·dragdesk)가 첫 .board-card를 카드로 집는다.
// 칩도 카드처럼 `card:` 드롭 대상이다(사용자 요청 2026-09-25 — 줄 안 순서를 끌어서 바꾼다).
// 그러면 handleDragEnd ①이 상시 목록(byStatus['상시'])에서 자리를 잡아 position을 다시 매긴다 —
// 칸의 카드를 칩 위에 놓으면 상시가 되면서 그 자리에 들어간다.
function OngoingChip({ task, onTaskClick }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `card:${task.id}` });
  const setRefs = React.useCallback((el) => { setNodeRef(el); setDropRef(el); }, [setNodeRef, setDropRef]);
  return (
    <div
      ref={setRefs} {...attributes} {...listeners}
      onClick={() => onTaskClick(task)} data-ongoing-chip={task.id} title={task.title}
      className={`ongoing-chip inline-flex shrink-0 max-w-[85%] md:shrink md:max-w-full min-w-0 items-center gap-1.5 pl-2.5 py-[3px] rounded-full border border-line bg-surface cursor-grab active:cursor-grabbing hover:bg-surface-hover transition-colors ${task.assignees.length ? 'pr-1' : 'pr-2.5'} ${isDragging ? 'opacity-40' : ''} ${isOver && !isDragging ? 'shadow-[inset_2px_0_0_0_var(--app-accent)]' : ''}`}
    >
      <OngoingChipInner task={task} />
    </div>
  );
}
function OngoingChipInner({ task }) {
  return (
    <>
      <span className="min-w-0 truncate text-[12px] font-semibold text-fg" style={{ letterSpacing: '-0.1px' }}><CardLockMark task={task} size={11} />{task.title}</span>
      {task.assignees.length > 0 && (
        <span className="flex items-center shrink-0">
          {task.assignees.slice(0, 2).map(a => (
            <Avatar key={a} name={a} className="flex w-[18px] h-[18px] text-[9.5px] -ml-[5px] first:ml-0 ring-[1.5px] ring-surface" />
          ))}
          {task.assignees.length > 2 && <span className="ml-1 text-[10.5px] text-fg-muted tabular-nums">+{task.assignees.length - 2}</span>}
        </span>
      )}
    </>
  );
}
// 줄 전체가 드롭 대상이다. 폰은 한 줄 — 머리(`상시 N`)는 제자리에 두고 칩만 옆으로 민다(사용자 요청 2027-01-02 · 셋만 돼도 두 줄이었다).
// md부터는 미는 칸이 사라지고(contents) 예전처럼 줄을 바꾼다.
function OngoingRow({ tasks, dragging, onTaskClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: ONGOING_DROP });
  return (
    <div
      ref={setNodeRef} data-ongoing-row=""
      className={`shrink-0 flex md:flex-wrap items-center gap-1.5 mb-3 p-1 -m-1 rounded-md transition-colors duration-150 ${isOver ? 'bg-accent-weak/70 outline outline-1 outline-dashed outline-accent' : dragging ? 'outline outline-1 outline-dashed outline-line' : ''}`}
    >
      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-[3px] rounded-full text-[11px] font-bold tabular-nums"
        style={{ background: 'var(--app-tag-purple)', color: 'var(--app-tag-purple-fg)' }}>
        {ONGOING} {tasks.length}
      </span>
      <FadeRow className="flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto scrollbar-hide x-scroll-lock md:contents">
        {tasks.map(t => <OngoingChip key={t.id} task={t} onTaskClick={onTaskClick} />)}
      </FadeRow>
    </div>
  );
}

export const Board = React.memo(({ tasks, onStatusChange, onReorder, onTaskClick, showProjectBadge }) => {
  const projectsMap = useStore(selectProjectsMap);
  const [activeId, setActiveId] = React.useState(null);
  const scrollRef = React.useRef(null);
  const [visibleCol, setVisibleCol] = React.useState(0);
  const stagger = useEnterStagger();

  // 상태별 그룹핑을 한 번만 — 컬럼마다 filter를 두 번씩 돌지 않게.
  // 컬럼 안 순서는 **손으로 정한 순서**(cards.position, 0024)가 먼저고, 값이 같으면
  // 예전처럼 마감일 순으로 떨어진다. 0024 백필 전에는 전부 0이라 예전과 똑같이 보인다
  // — 값이 다 같을 때 Postgres가 순서를 보장하지 않는 함정(§6-24)을 2차 키가 막는다.
  // 상시는 m['상시']에 모인다 — 칸은 CONFIG.STATUSES만 돌므로 칸이 생기지 않고, 위 줄이 이 목록을 쓴다.
  const byStatus = React.useMemo(() => {
    const m = {};
    CONFIG.STATUSES.forEach(s => { m[s] = []; });
    m[ONGOING] = [];
    tasks.forEach(t => { (m[t.status] || (m[t.status] = [])).push(t); });
    Object.values(m).forEach(list => list.sort((a, b) => ((a.position ?? 0) - (b.position ?? 0)) || byDue(a, b)));
    return m;
  }, [tasks]);
  const ongoing = byStatus[ONGOING];
  // 칸 머리의 비중 바 분모 — 칸에 서는 업무만(상시를 넣으면 네 바의 합이 1이 안 된다)
  const boardCount = tasks.length - ongoing.length;

  // 모바일은 컬럼이 80vw라 4개를 동시에 못 보여준다 → 상단에 상태 칩으로
  // 4개 상태와 건수를 한눈에 보여주고, 누르면 그 컬럼으로 스크롤한다.
  const goCol = (i) => {
    const el = scrollRef.current;
    const col = el?.children?.[i];
    if (col) el.scrollTo({ left: col.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  };
  // 오른쪽에 더 있나 — 있으면 통의 오른쪽 끝을 옅게(.x-fade-edge · 가로 넘김 단서). 넘길 때와
  // 통 폭이 바뀔 때(회전·창 크기) 다시 본다. 칸 폭은 통 폭만 따르므로 카드가 늘어도 그대로다.
  // 넘칠 수 있을 때만 마스크를 건다(over) — 네 칸이 다 들어오는 폭에는 마스크 층 자체가 없다.
  const [over, setOver] = React.useState(false);
  const [fadeR, setFadeR] = React.useState(false);
  const readFade = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setOver(el.scrollWidth - el.clientWidth > 1);
    setFadeR(el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
  }, []);
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    readFade();
    const ro = new ResizeObserver(readFade);
    ro.observe(el);
    return () => ro.disconnect();
  }, [readFade]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const per = el.scrollWidth / CONFIG.STATUSES.length;
    setVisibleCol(Math.min(CONFIG.STATUSES.length - 1, Math.round(el.scrollLeft / per)));
    readFade();
  };

  // MouseSensor + TouchSensor로 입력 종류를 완전히 분리한다.
  // PointerSensor를 쓰면 터치에서도 pointerdown이 잡혀 6px 이동하는 순간 드래그가
  // 시작되고, 동시에 브라우저는 스크롤을 시작해 pointercancel을 던진다 → 드래그가
  // 매번 취소돼서 모바일에서 카드가 아예 안 옮겨졌다(실측 확인).
  // 터치는 TouchSensor만 담당: 200ms 꾹 누르면 시작하고, 그때부터 dnd-kit이
  // touchmove를 preventDefault해서 스크롤과 싸우지 않는다.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const activeTask = activeId ? tasks.find(t => t.id === activeId) : null;

  const handleDragStart = (e) => setActiveId(e.active.id);
  const handleDragCancel = () => setActiveId(null);
  const handleDragEnd = (e) => {
    const { active, over } = e;
    setActiveId(null);
    if (!over) return;
    const raw = String(over.id);
    const task = tasks.find(t => t.id === active.id);
    if (!task) return;

    // ⓪ 상시 줄의 빈 자리에 놓았다 → 상시로, 줄 맨 끝에. 칩 위에 놓은 것은 ①이 받는다
    //    (칩도 'card:' 대상 — 줄 안 순서 바꾸기).
    if (raw === ONGOING_DROP) {
      if (task.status !== ONGOING) onStatusChange(task, ONGOING, { keepPosition: true });
      const row = (byStatus[ONGOING] || []).filter(t => t.id !== task.id);
      row.push(task);
      onReorder?.(row.map((t, i) => ({ id: t.id, position: i + 1 })));
      return;
    }

    // ① 카드 위에 놓았다 → 그 카드 자리에 끼워 넣는다(같은 상태 안 순서 바꾸기).
    //    다른 컬럼의 카드 위에 놓으면 상태도 같이 바뀌고 그 자리에 들어간다.
    if (raw.startsWith('card:')) {
      const overId = raw.slice(5);
      if (overId === task.id) return;
      const overTask = tasks.find(t => t.id === overId);
      if (!overTask) return;
      const destStatus = overTask.status;
      const orig = byStatus[destStatus] || [];
      const fromIdx = orig.findIndex(t => t.id === task.id);   // 다른 컬럼에서 왔으면 -1
      const overIdx = orig.findIndex(t => t.id === overId);
      const col = orig.filter(t => t.id !== task.id);
      let at = col.findIndex(t => t.id === overId);
      if (at < 0) at = col.length;
      // **아래로 끌었으면 놓은 카드 뒤, 위로 끌었으면 앞.** 언제나 '앞'에 넣으면
      // 아래로 끌 때 나를 뺀 만큼 자리가 당겨져 제자리로 돌아온다(테스트가 잡았다).
      if (fromIdx > -1 && fromIdx < overIdx) at += 1;
      col.splice(at, 0, task);
      if (task.status !== destStatus) onStatusChange(task, destStatus, { keepPosition: true });
      onReorder?.(col.map((t, i) => ({ id: t.id, position: i + 1 })));
      return;
    }

    // ② 컬럼('시작 전') 또는 모바일 상태 칩('chip:시작 전')에 놓았다.
    //    상태 칩은 **상태를 바꾸는 자리**라 같은 상태면 아무 일도 하지 않고, 바꾸면 그 상태 **맨 위**다
    //    (사용자 요청 2026-10-02 — 상태 버튼과 같은 길 · App.handleStatusChange가 position을 정한다).
    //    컬럼 빈 자리는 손으로 놓은 것이라 맨 아래다.
    //    컬럼의 빈 자리(마지막 카드 아래)는 다르다 — 같은 컬럼이어도 맨 밑으로
    //    보내는 뜻이다. 예전에는 여기서 그냥 돌아가서 **맨 밑으로 못 옮겼다**
    //    (사용자 지적).
    const isChip = raw.startsWith('chip:');
    const target = isChip ? raw.slice(5) : raw;
    if (isChip && task.status === target) return;
    if (isChip) { onStatusChange(task, target); return; }
    if (task.status !== target) onStatusChange(task, target, { keepPosition: true });
    const col = (byStatus[target] || []).filter(t => t.id !== task.id);
    col.push(task);
    onReorder?.(col.map((t, i) => ({ id: t.id, position: i + 1 })));
  };

  return (
    <DndContext
      sensors={sensors} collisionDetection={dropCollision}
      // 가로 자동 스크롤만 끈다(threshold.x=0). 켜져 있으면 손가락이 화면 오른쪽
      // 20% 안에 들어간 순간 화면이 옆으로 밀려서, 놓으려던 상태 칩이 손가락 밑에서
      // 빠져나간다(실측: 완료 칩에 놓았는데 진행 중으로 저장됨).
      // 세로(threshold.y)는 그대로 — 카드가 많은 컬럼에서 아래로 끌 때 필요하다.
      autoScroll={{ threshold: { x: 0, y: 0.2 } }}
      onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}
    >
      <div className="h-full flex flex-col min-h-0">
        {ongoing.length > 0 && <OngoingRow tasks={ongoing} dragging={!!activeId} onTaskClick={onTaskClick} />}
        {/* 모바일 전용 상태 칩 — 평소엔 요약·이동, 드래그 중에는 드롭 타깃이 된다.
            (화면에 컬럼 하나만 보이는 모바일에서 옆 컬럼까지 끌고 갈 필요가 없도록) */}
        <FadeRow className="md:hidden flex gap-1.5 mb-2.5 overflow-x-auto scrollbar-hide x-scroll-lock shrink-0">
          {CONFIG.STATUSES.map((status, i) => (
            <StatusChip
              key={status} status={status} count={(byStatus[status] || []).length}
              current={i === visibleCol} dragging={!!activeId}
              isDraggedStatus={activeTask?.status === status}
              onClick={() => goCol(i)}
            />
          ))}
        </FadeRow>
        {activeId && (
          <p className="md:hidden text-center text-[10px] text-fg-muted mb-1.5 -mt-0.5">위 상태 칩에 놓으면 바로 옮겨져요</p>
        )}
        <div
          ref={scrollRef} onScroll={onScroll} data-fade-r={fadeR ? '' : undefined}
          // overscroll-behavior-x만 건다 — touch-action:pan-x를 걸면 컬럼 안 카드 목록의
          // 세로 스크롤까지 막힌다(자손 전체에 적용되므로).
          // contain이 아니라 none: contain은 부모로 스크롤이 넘어가는 것만 막고 자기
          // 고무줄(바운스)은 남겨서, '완료' 오른쪽으로 더 넘어갈 것처럼 밀렸다.
          // overflow-y-hidden: overflow-x만 auto면 규격상 y도 auto가 계산돼 이 요소
          // 자체가 세로로 흔들렸다(x-scroll-lock 주석 참고). 카드 목록의 세로 스크롤은
          // 컬럼 **안**(ColumnDroppable)의 일이라 여기는 hidden이 맞다.
          className={`${over ? 'x-fade-edge ' : ''}flex-1 min-h-0 flex gap-[14px] md:gap-[22px] pb-1.5 overflow-x-auto overflow-y-hidden [overscroll-behavior-x:none] ${activeId ? '' : 'snap-x snap-mandatory md:snap-none'}`}
        >
          {CONFIG.STATUSES.map(status => (
            <ColumnDroppable key={status} status={status} dragging={!!activeId} count={(byStatus[status] || []).length} share={boardCount ? (byStatus[status] || []).length / boardCount : 0} empty={(byStatus[status] || []).length === 0}>
              {(byStatus[status] || []).map((task, i) => (
                /* 순번 지연은 보드를 처음 열 때만 — 컬럼을 옮겨 다시 마운트되는 카드에
                   순번을 주면 드롭 연출이 끝난 뒤에도 최대 240ms 더 사라져 있었다
                   (useEnterStagger 주석) */
                <DraggableCard key={task.id} task={task} index={stagger ? i : 0} projectsMap={projectsMap} showProjectBadge={showProjectBadge} onTaskClick={onTaskClick} onStatusChange={onStatusChange} />
              ))}
            </ColumnDroppable>
          ))}
        </div>
      </div>
      {/* 드래그 중 미리보기(기존 스타일 유지). 원래 카드는 opacity-40.
          body로 포털을 내보내야 한다: DragOverlay는 position:fixed로 카드 좌표에
          맞춰 뜨는데, 조상(.dc-screen/.dc-card)에 transform 애니메이션이 걸려 있으면
          그 조상이 fixed의 기준 박스가 돼서 미리보기가 헤더+여백만큼(약 100px)
          아래로 밀려 떴다. body 밑이면 기준이 항상 뷰포트다. */}
      {createPortal(
        // 놓으면 제자리로 미끄러져 들어간다 — null(즉시 사라짐)은 카드가 순간이동한
        // 것처럼 보였다. 220ms면 끌던 손맛이 남고 다음 조작을 막지도 않는다.
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeTask?.status === ONGOING ? (
            // 상시 칩은 칩 모양 그대로 들린다
            <div className="inline-flex max-w-[260px] items-center gap-1.5 pl-2.5 pr-1 py-[3px] rounded-full border border-line bg-surface shadow-elevated opacity-95 cursor-grabbing">
              <OngoingChipInner task={activeTask} />
            </div>
          ) : activeTask ? (
            // 끌고 있는 동안만 상자로 세운다 — 손에 들린 게 무엇인지 보여야 하니까
            <div className="bg-surface px-3.5 py-3 rounded-sm border border-line shadow-elevated rotate-1 scale-[.98] opacity-95 cursor-grabbing">
              <TaskCardInner task={activeTask} projectsMap={projectsMap} showProjectBadge={showProjectBadge} />
            </div>
          ) : null}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  );
});
