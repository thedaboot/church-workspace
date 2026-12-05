import { useState, useCallback, useEffect, useLayoutEffect, useRef, lazy, Suspense } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { store, useCanUndo, useCanRedo } from './store/workspaceStore.js';
import { useWorkspaceController } from './hooks/controllers.js';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { TopNav, CHURCH_MENUS } from './components/layout.jsx';
import { MobileTopBar, MobileTabBar } from './components/mobileNav.jsx';
import { useIsMobile } from './hooks/useIsMobile.js';
import { DashboardView, ProjectView, MyTasksView, TeamView, ScheduleView, DASH_FILTERS, DASH_FILTER_DEFAULT } from './views/views.jsx';
import { TaskModalShell } from './modals/modals.jsx';
import { ProfileModal, ProjectModal } from './modals/settings.jsx';
import { AuthProvider, useAuth } from './services/auth.jsx';
import { LoginScreen } from './components/LoginScreen.jsx';
import { keepShift, topPosition } from './utils.js';
import { prefersReducedMotion } from './hooks/useReducedMotion.js';
import { EXIT_MS } from './hooks/useExit.js';

// ── 키보드가 올라와도 커서가 보이게 (2026-09-22 신고) ───────────────────────
// 폰에서 업무 상세를 고칠 때, 커서가 있는 줄이 **저장·취소 바 뒤로** 들어가 손으로
// 다시 내려야 했다. 브라우저의 기본 셈은 그 바를 모른다 — 창 안에 떠 있는 우리 줄이라
// 뷰포트 밖이 아니기 때문이다. 그래서 여기서 직접 잰다.
//
// `scrollIntoView({block:'center'})`로는 안 된다: 그건 **칸 전체**를 가운데로 보내는데,
// 본문 편집기는 화면보다 길어서 커서가 어디에 있든 엉뚱한 데가 보인다.

// 커서가 있는 자리. contenteditable은 Selection에서 재고(빈 줄이면 rect가 0이라 그
// 줄의 요소로 떨어진다), 보통 칸은 칸 자체를 쓴다.
function caretBox(el) {
  if (!el.isContentEditable) return el.getBoundingClientRect();
  const sel = window.getSelection?.();
  if (!sel || !sel.rangeCount) return el.getBoundingClientRect();
  const r = sel.getRangeAt(0).getBoundingClientRect();
  if (r && (r.width || r.height)) return r;
  const n = sel.anchorNode;
  const box = n && (n.nodeType === 1 ? n : n.parentElement);
  return box ? box.getBoundingClientRect() : el.getBoundingClientRect();
}

// 굴릴 수 있는 상자를 **바깥으로 올라가며 차례로** 민다. 하나로는 모자랄 수 있다 —
// 업무 창은 창 전체가 한 번, 그 안의 상세 칸이 또 한 번 구르는 겹 구조다(실기기에서
// 첫 상자만 밀었더니 제목 줄까지만 올라오고 커서 줄은 도구 바 뒤에 남았다 · 2026-09-22).
function shiftBy(el, dy) {
  let left = dy;
  for (let n = el.parentElement; n && n !== document.body && Math.abs(left) > 1; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if (!(oy === 'auto' || oy === 'scroll') || n.scrollHeight <= n.clientHeight + 1) continue;
    const was = n.scrollTop;
    n.scrollTop = was + left;            // **부드럽게가 아니라 바로** — 아래 여러 번 부른다
    left -= (n.scrollTop - was);
  }
  if (Math.abs(left) > 1) window.scrollBy(0, left);
}

// 지금 커서가 보이는 띠에서 얼마나 벗어나 있나. 0이면 그대로 두면 된다.
function caretGap() {
  const vv = window.visualViewport;
  const el = document.activeElement;
  if (!vv || !el) return { el: null, dy: 0 };
  if (!(el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return { el: null, dy: 0 };
  // 쓸 수 있는 띠 = 보이는 창에서 아래 도구 줄(data-kb-bar)을 뺀 구간
  let bottom = vv.height;
  let top = 0;
  for (const bar of document.querySelectorAll('[data-kb-bar]')) {
    const r = bar.getBoundingClientRect();
    if (r.height && r.top < bottom) bottom = Math.min(bottom, r.top);
  }
  // **칸이 든 스크롤 통의 보이는 칸도 띠를 자른다**(2026-10-14 점검 — PITFALLS 47-a). 업무 창 댓글 목록은
  // 아래에 댓글 입력 칸이 붙은 통이라, 창 바닥보다 먼저 잘린다 — 창만 보고 재면 답글 칸이 그 입력 칸 뒤에
  // 20px만 남긴 채 '보인다'로 셌다.
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if (oy !== 'auto' && oy !== 'scroll') continue;
    const r = n.getBoundingClientRect();
    if (r.bottom < bottom) bottom = r.bottom;
    if (r.top > top) top = r.top;
  }
  // 칸이 `data-kb-keep` 안이면 그 묶음(답글 칸 · 메모와 저장 줄)도 같이 보이게 — 자리가 있을 때만(utils.keepShift).
  // 아래끝은 묶음 안의 `data-kb-keep-end`(저장·만들기 줄)가 있으면 그것, 없으면 묶음 자체다.
  const keep = el.closest('[data-kb-keep]');
  let box = null;
  if (keep) {
    const k = keep.getBoundingClientRect();
    const end = keep.querySelector('[data-kb-keep-end]');
    box = { top: k.top, bottom: end ? end.getBoundingClientRect().bottom : k.bottom };
  }
  return { el, dy: keepShift(caretBox(el), box, { top, bottom }) };
}

// 키보드가 올라오는 **0.25초 동안 매 프레임 따라간다**(2026-09-22 실기기 — 시각마다
// 툭툭 밀었더니 "뚜두둑" 끊겨 보였다). 한 프레임에 남은 거리의 일부만 좁히면 움직임이
// 이어지고, 키보드가 아직 올라오는 중이라 목표가 계속 바뀌어도 그때그때 다시 잰다.
// 다 맞으면 dy가 0이라 저절로 멈춘다 — 굴러 있는 화면을 흔들지 않는다.
// 글을 쓰는 동안(selectionchange)도 이 길이다(2026-10-14) — 줄이 늘 때 툭 밀지 않고 같은 곡선으로 따라간다.
// 움직임 줄이기면 비율이 1이라 프레임마다 바로 붙는다(따라가기는 그대로 — 키보드가 올라오는 동안 목표가 바뀐다).
const FOLLOW_MS = 520;        // 아이폰 키보드가 다 올라오고도 조금 남는 길이
const FOLLOW_EASE = 0.34;     // 한 프레임에 좁히는 비율. 크면 딱딱하고 작으면 늘어진다
let followId = 0;
function keepCaretVisibleSettled() {
  cancelAnimationFrame(followId);
  const until = performance.now() + FOLLOW_MS;
  const ease = prefersReducedMotion() ? 1 : FOLLOW_EASE;
  const step = () => {
    const { el, dy } = caretGap();
    // 2px 안쪽은 한 번에 붙인다 — 비율로만 좁히면 영영 안 닿는다
    if (el && dy) shiftBy(el, Math.abs(dy) < 2 ? dy : dy * ease);
    if (performance.now() < until) followId = requestAnimationFrame(step);
  };
  followId = requestAnimationFrame(step);
}
// v2 화면 (docs/V2.md §3) — 각 줄기가 자기 파일만 채운다
import { HomeView } from './views/homeView.jsx';
import { setCacheScope } from './services/cache.js';
// 예배·말씀·모임·청년 명단도 늦게 싣는다 — 첫 화면(홈·대시보드)이 쓰지 않으니 그 탭을 처음 열 때 받는다.
// 폴백은 화면 공용 뼈대 한 장(ScreenWait)이다 — 예전에는 null이라 처음 여는 탭이 조각을 받는 0.3초쯤 텅 비었다(사용자 지적 2026-10-21 ·
// 배포 빌드 실측: 첫 방문마다 300ms 빈 칸 · 두 번째부터 0). 각 화면의 스켈레톤은 '캐시가 없는 첫 진입'이라는 뜻이라 빌려 오지 않는다 —
// 이 뼈대는 조각을 기다리는 동안만 서고, .12s 안에 오면 투명한 채로 지나간다(index.css .dc-screen-wait).
// 실시간이 부르는 전체 재조회의 최소 간격 · 다시 붙을 때 흩는 폭(services/reloadGate.js · 2026-11-09 장애 보완)
const RELOAD_GAP_MS = 10000;
const RECONNECT_JITTER_MS = 5000;

const ScreenWait = () => (
  <div className="dc-screen-wait space-y-3" aria-hidden="true" data-screen-wait="">
    <div className="dc-skeleton border border-line rounded-md h-9 w-56" />
    <div className="dc-skeleton border border-line rounded-lg h-36" />
    <div className="dc-skeleton border border-line rounded-lg h-24" />
  </div>
);
// 조각이 이미 와 있으면(미리 받기 · 한 번 연 탭) lazy를 거치지 않고 바로 그린다 — 마운트할 때 한 번 고른다(같은 마운트에서 갈아 끼우면 화면이 새로 선다).
const lazyView = (menu, pick) => {
  const Lazy = lazy(() => loadView(menu).then(m => ({ default: pick(m) })));
  return function View(props) {
    const [C] = useState(() => (loadedView(menu) ? pick(loadedView(menu)) : Lazy));
    return <C {...props} />;
  };
};
const MembersView = lazyView('members', m => m.MembersView);
const WorshipView = lazyView('worship', m => m.WorshipView);
const WordView = lazyView('word', m => m.WordView);
const GroupsView = lazyView('groups', m => m.GroupsView);
// 위키는 늦게 싣는다 — 첫 화면 번들에 넣지 않는다(다붓이 입구를 눌러야 받는다 · 0088)
const WikiView = lazyView('wiki', m => m.default);
import { ToastHost, showToast } from './components/Toast.jsx';
import { TipHost } from './components/Tip.jsx';
import { setTaskLinkOpener } from './components/RichText.jsx';
import { setEntryQuery, isAppLink } from './services/entryQuery.js';
import * as cloudSync from './services/cloudSync.js';
import { setTrashReload, refreshTrash } from './services/trash.js';
import { createIdBatcher } from './services/realtimeBatch.js';
import { createReloadGate } from './services/reloadGate.js';
import { pendingCardFields } from './services/optimistic.js';
import { subscribePresence, trackWhere } from './services/presence.js';
import { refreshTabFront } from './services/tabFront.js';
import { captureSeenBase, captureGuestSeenBase } from './services/sinceSeen.js';
import logoLight from './assets/logo-light.webp';
import logoDark from './assets/logo-dark.webp';
import { LOGO_VIEWBOX, SCRIPT, HANGUL, STROKES } from './components/logoMark.js';
import { BTN_CONFIRM } from './components/buttons.js';
import { errorReason } from './services/errorText.js';
import { prefetchViewsIdle, loadView, loadedView } from './services/viewChunks.js';
import { kakaoDemo } from './services/inApp.js';
import { quickEnter } from './hooks/quickEnter.js';
// 게스트 시연 표식(?demo=kakao)을 주소가 '/'로 정리되기 전에 붙잡는다(v5 2묶음 · 게스트·미리보기만 — 클라우드는 실제 UA만 · services/inApp.js)
kakaoDemo();

// activeMenu에는 화면 이름이나 프로젝트 id가 들어간다 — 여기 없는 값은 프로젝트로 본다.
// 새 전역 화면을 만들면 이 목록에도 넣어야 그 이름이 프로젝트 id로 오해되지 않는다
// (오해되면 '없는 프로젝트'로 판정돼 대시보드로 튕긴다 · §3).
const GLOBAL_MENUS = ['dashboard', 'myTasks', 'schedule', 'members', 'home', 'worship', 'word', 'groups', 'wiki'];

// 교회 생활 축의 차례 — 하단 바(모바일)·상단 첫 묶음(데스크톱)에 서는 순서 그대로다
// (docs/V2.md §3). 화면 전환 모션의 **방향**을 여기서 읽는다: 차례가 뒤인 쪽으로 가면
// 새 화면이 오른쪽에서, 앞쪽으로 가면 왼쪽에서 들어온다.
// **목록은 내비가 소유한다**(layout.CHURCH_MENUS) — 화면에 서는 순서와 방향이 갈리면
// 탭을 눌렀는데 반대쪽에서 들어오는 화면이 생긴다.
// 업무 축(대시보드·내 업무·일정·프로젝트·팀)은 일부러 빠져 있다 — 그쪽은 지금 그대로
// `.dc-screen` 하나로만 들어오고, 드래그가 있는 화면에 transform 조상을 만들지 않는다(§6-1).
const CHURCH_ORDER = CHURCH_MENUS;

// 클라우드 초기 로드 중 미니멀 스플래시 (로고 + 살짝 pulse)
// **첫 페인트부터 앱까지 이 로고 하나다**(2026-10-15) — index.html의 `#root` 안에 같은 모양(.boot-splash)이 먼저 서 있고,
// 인증을 기다리는 동안·승인을 묻는 동안·첫 로드 동안 모두 이것을 그린다(예전에는 빈 바탕 → 로고 → 앱).
// 마운트가 바뀔 때마다(index.html → AuthGate → WorkspaceShell) 숨쉬기가 처음부터 다시 돌면 투명도가 툭 뛴다 —
// 첫 그림의 애니메이션 시각을 붙잡아 두고 모두 그 박자에 맞춘다(2s = animate-pulse 한 바퀴).
// 2026-12-06부터 숨쉬기 대신 **그려지는 로고**다(사용자 요청 · 모양과 박자는 index.html `.logo-draw`). 3.2초 한 바퀴로 되풀이하고,
// 화면이 바뀌어도 **지나온 만큼을 이어받는다** — 첫 그림이 시작한 시각을 붙잡아 두고 지난 시간을 음수 지연(--ld-t)으로 준다.
let splashT0 = null;
function splashElapsed() {
  if (splashT0 === null) {
    const boot = document.querySelector('.boot-splash .logo-draw')?.getAnimations?.({ subtree: true }) || [];
    splashT0 = performance.now() - Math.max(0, ...boot.map(a => Number(a.currentTime) || 0));
  }
  return `${-Math.round(performance.now() - splashT0)}ms`;
}
function CloudSplash() {
  return (
    <div className="h-dvh bg-canvas text-fg flex items-center justify-center">
      <svg className="logo-draw" viewBox={LOGO_VIEWBOX} role="img" aria-label="더다붓" style={{ '--ld-t': splashElapsed() }}>
        <mask id="ldm" maskUnits="userSpaceOnUse" x="-60" y="-60" width="1465" height="1296">
          <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
            {STROKES.map(s => <path key={s.at} d={s.d} pathLength="1" strokeWidth={s.w} />)}
          </g>
          <rect className="ld-all" x="-60" y="-60" width="1465" height="1296" fill="#fff" />
        </mask>
        <path mask="url(#ldm)" fill="currentColor" fillRule="evenodd" d={SCRIPT} />
        <path className="ld-han" fill="currentColor" fillRule="evenodd" d={HANGUL} />
      </svg>
    </div>
  );
}

// 클라우드 로드 실패 화면 — 스테일 로컬 데이터를 절대 보여주지 않는다
function CloudErrorScreen({ reason, onRetry, retrying }) {
  return (
    <div className="h-dvh bg-canvas flex flex-col items-center justify-center px-6 text-center">
      <img src={logoLight} alt="더다붓" className="h-12 w-auto mb-6 dark:hidden" />
      <img src={logoDark} alt="더다붓" className="h-12 w-auto mb-6 hidden dark:block" />
      <h1 className="text-base font-bold text-fg tracking-[-0.25px] mb-1.5">데이터를 불러오지 못했어요</h1>
      <p className="text-xs text-fg-muted leading-relaxed max-w-sm mb-6 break-words whitespace-pre-line">{reason}</p>
      <button
        onClick={onRetry} disabled={retrying}
        className={BTN_CONFIRM}
      >
        {retrying ? '다시 시도 중...' : '다시 시도'}
      </button>
    </div>
  );
}

// ============================================================================
// 10. Shell & Layout (프레젠테이션 최상위 계층)
// ============================================================================
export default function ChurchApp() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AuthGate />
        <ToastHost />
        <TipHost />
      </AuthProvider>
      <Analytics />
    </ErrorBoundary>
  );
}

// Supabase 설정 시에만 로그인 요구, 미설정이면 게스트 모드
function AuthGate() {
  const { enabled, session, loading, approved } = useAuth();
  // 화면 데이터 캐시는 사용자별이다(services/cache.js) — 계정이 바뀌면 남의 값이 보이면 안 된다.
  useEffect(() => { setCacheScope(session?.user?.id); }, [session?.user?.id]);
  if (loading) return <CloudSplash />;
  if (enabled && !session) return <LoginScreen />;
  // **아직 모르는 것(null)과 아닌 것(false)을 가른다**(2026-09-22 신고 — "가끔 승인
  // 기다려주세요가 뜬다"). 예전에는 `!approved` 하나로 봐서, 물어보기 전(null)에도
  // 승인 대기 화면이 떴다. 토큰은 한 시간마다 갱신되고 그때마다 이 물음을 다시
  // 던지므로, 폰에서 잠깐 신호가 끊기면 멀쩡히 쓰던 사람이 그 화면으로 떨어졌다.
  if (enabled && approved === null) return <CloudSplash />;
  // 승인 전에는 워크스페이스를 아예 마운트하지 않는다 — DB도 막혀 있어서(0022)
  // 들여보내 봐야 빈 화면에 오류만 뜬다. 무엇을 기다리는지 말해 주는 편이 맞다.
  if (enabled && !approved) return <LoginScreen waiting />;
  return <WorkspaceShell />;
}

function WorkspaceShell() {
  const controller = useWorkspaceController();
  const isMobile = useIsMobile();
  const { enabled: authEnabled, session, isAdmin, isMaster } = useAuth();
  const cloudMode = authEnabled && !!session;
  // 딥링크: /?p=<projectId>&t=<taskId>
  // 첫 화면은 홈(교회 생활 요약) — A안 확정(docs/V2.md §3). 업무는 한 번의 탭 거리다.
  const [activeMenu, setActiveMenu] = useState(() => new URLSearchParams(window.location.search).get('p') || 'home');
  // 대시보드 필터는 URL과 맞물리므로 App이 들고 있다(프로젝트 viewMode와 같은 이유).
  // 알 수 없는 값이 주소로 들어오면 기본값으로 떨어진다.
  const [dashFilter, setDashFilter] = useState(() => {
    const f = new URLSearchParams(window.location.search).get('f');
    return DASH_FILTERS.includes(f) ? f : DASH_FILTER_DEFAULT;
  });
  const pendingTaskIdRef = useRef(new URLSearchParams(window.location.search).get('t'));
  const [modalState, setModalState] = useState({ isOpen: false, task: null });
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null); // 이름 수정할 프로젝트
  // 보드/캘린더 선택은 프로젝트를 옮겨도 유지한다(ProjectView는 프로젝트마다 리마운트됨)
  const [projectViewMode, setProjectViewMode] = useState('kanban');
  // 주보의 본문 구절 → 성경 읽기(WordView initialRef). 말씀 화면을 떠나면 비운다 —
  // 안 비우면 다음에 '말씀'을 눌렀을 때 QT가 아니라 옛 구절로 열린다.
  const [wordRef, setWordRef] = useState('');
  useEffect(() => { if (activeMenu !== 'word' && wordRef) setWordRef(''); }, [activeMenu, wordRef]);
  // 성경으로 건너뛸 때는 **그 화면이 스스로 자리를 잡는다**(wordBible이 고른 장으로
  // 스크롤한다) — 아래 '맨 위로' 되돌리기가 그것을 지우지 않게 한 번 비켜 준다.
  const keepScrollRef = useRef(false);
  const openBible = useCallback((ref) => { keepScrollRef.current = true; setWordRef(ref || ''); setActiveMenu('word'); }, []);
  const [cloudReady, setCloudReady] = useState(!cloudMode);
  const [loadError, setLoadError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  // 스토어 구독 — 렌더 중 store.canUndo()를 부르면 값이 갱신되지 않는다
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();

  // 클라우드 상태를 다시 읽어 스토어에 반영
  // 열려 있는 업무 창의 카드 id — 댓글·첨부 변경은 이 카드일 때만 상세를 다시 읽는다
  const openCardIdRef = useRef(null);
  useEffect(() => { openCardIdRef.current = modalState.isOpen ? (modalState.task?.id || null) : null; }, [modalState]);
  // 응답 순서 지키기(감사 2026-10-23) — 늦게 끝난 옛 재조회·카드 읽기가 새 값을 덮지 않게.
  //  · 재조회는 세대 번호 — 더 새 재조회가 시작됐으면 옛 것은 버린다
  //  · 재조회가 도는 동안 따로 읽은 카드는 기억했다가 갈아 끼운 뒤 한 번 더 읽는다(그 사이 바뀐 값을 LOAD_STATE가 옛 값으로 덮는다)
  //  · 카드·상세 읽기는 id마다 순번 — 마지막 요청의 응답만 넣는다
  const reloadGenRef = useRef(0);
  const reloadingRef = useRef(null);
  const syncCardRef = useRef(null);
  const seqRef = useRef(new Map());
  const nextSeq = (k) => { const n = (seqRef.current.get(k) || 0) + 1; seqRef.current.set(k, n); return n; };
  const reloadCloud = useCallback(async () => {
    const gen = ++reloadGenRef.current;
    const touched = new Set();
    reloadingRef.current = touched;
    const since = pendingCardFields.now();
    const { state, profile } = await cloudSync.loadCloudState();
    // 열린 창의 상세는 **갈아 끼우기 전에** 읽어 둔다(2026-09-28) — 업무 창에 수정 모드가 없어져
    // 재조회를 미뤄 둘 자리가 없어졌다. 먼저 넣고 나서 읽으면 그 왕복 동안 창의 댓글·활동이 빈다.
    const openFirst = openCardIdRef.current;
    const openDetail = openFirst ? await cloudSync.loadCardDetail(openFirst).catch(() => null) : null;
    if (gen !== reloadGenRef.current) return profile;
    // 내 쓰기가 아직 안 끝난 칸은 스토어의 값(내가 그린 값)을 그대로 싣는다(syncCard와 같은 규칙 · PITFALLS 70-a)
    const liveById = store.getState().tasks.byId;
    const byId = state?.tasks?.byId;
    if (byId) for (const id of Object.keys(byId)) if (liveById[id]) byId[id] = pendingCardFields.mask(byId[id], since, liveById[id]);
    store.dispatch({ type: 'LOAD_STATE', payload: state });
    reloadingRef.current = null;
    touched.forEach(id => syncCardRef.current?.(id));
    if (openDetail && openCardIdRef.current === openFirst) {
      store.dispatch({ type: 'SYNC_TASK', payload: { id: openFirst, ...openDetail } });
      return profile;
    }
    // **전체 재조회는 모든 카드의 댓글·활동을 빈 배열로 되돌린다**(초기 로드가 읽지
    // 않는 값이다 — §6-20). 업무 창이 열려 있으면 그 카드만 다시 읽어 채워 준다.
    // 이게 없으면 창은 열려 있는데 카드 id가 그대로라 상세 효과가 다시 돌지 않아서,
    // **댓글과 활동 기록이 빈 채로 남는다**(닫았다 열면 보인다 — 사용자 지적).
    // 저장 직후에 특히 잘 났다: 내 저장이 실시간 cards 이벤트로 돌아오고, 편집
    // 중이라 미뤄 둔 전체 재조회가 편집이 끝나는 순간 실행된다.
    // 남이 프로젝트 이름을 바꿔도 같은 일이 난다 — 그쪽도 이 한 줄이 막는다.
    const openId = openCardIdRef.current;
    if (openId) {
      try {
        const detail = await cloudSync.loadCardDetail(openId);
        store.dispatch({ type: 'SYNC_TASK', payload: { id: openId, ...detail } });
      } catch (e) {
        console.error('[cloud] 재조회 후 상세 복구 실패:', e);
      }
    }
    return profile;
  }, []);

  // 초기 클라우드 로드 + 온보딩(프로필 display_name 없으면 프로필 창)
  // 실패 시 cloudReady를 올리지 않고 오류 화면을 띄운다(스테일 데이터 노출 금지)
  const initialLoad = useCallback(async () => {
    try {
      setLoadError(null);
      const profile = await reloadCloud();
      // 지난 방문의 기준 시각(services/sinceSeen.js) — **아래 첫 찍기가 덮기 전에** 붙잡는다.
      // 방금 읽은 내 프로필 행의 last_seen_at이 "지난번에 떠난 때"다. 합친 계정은 두 id가 다 '나'다.
      captureSeenBase({ at: profile?.last_seen_at, me: [profile?.id, profile?.merged_into] });
      // 다녀갔다고 찍는다(0019) — 대시보드의 '오늘 다녀간 사람'이 보는 값.
      // 기다리지 않고 실패도 삼킨다: 얼굴 하나가 덜 뜨는 일이라 로드를 막을 이유가 없다.
      // 방금 읽은 목록에는 이 값이 없다(로드가 먼저 끝났다) — 그래서 화면은 **나를 언제나
      // 다녀간 사람으로 센다**. 지금 이 화면을 보고 있는 사람이 나이기 때문이다.
      // 기다렸다가 로드하는 쪽으로 바꾸면 첫 화면이 그만큼 늦어진다.
      // 간격 0 = 무조건 한 번. 그 뒤로는 cloudSync가 마지막으로 찍은 시각을 들고 있다.
      cloudSync.markSeen(0);
      // 첫 설정이 안 끝난 사람에게만 띄운다 — 이름과 팀이 둘 다 있으면 다시 뜨지 않는다.
      // 팀까지 보는 이유: 이름만 있고 팀이 비면 팀 보드·'내 팀 업무'가 계속 빈다.
      const me = store.getState().currentUser;
      const needsSetup = !profile || !me.name || !(me.teams?.length || me.team);
      if (needsSetup) setIsProfileModalOpen(true);
      setCloudReady(true);
    } catch (e) {
      console.error('[cloud] 초기 로드 실패:', e);
      setLoadError(errorReason(e)); // 원문(message · code · details)은 콘솔에만
      setCloudReady(false);
    }
  }, [reloadCloud]);

  useEffect(() => {
    if (!cloudMode) { captureGuestSeenBase(store.getState().currentUser?.name); setCloudReady(true); return; }
    initialLoad();
  }, [cloudMode, initialLoad]);

  const retryLoad = useCallback(async () => {
    setRetrying(true);
    await initialLoad();
    setRetrying(false);
  }, [initialLoad]);

  // 실시간: 변경 감지 → 카드는 그 카드만, 나머지는 300ms 모아 재조회.
  // **편집 중이라고 미루지 않는다**(2026-09-28 — 업무 창에 수정 모드가 없어졌다). 예전에는 수정 폼이
  // 스토어 카드의 사본을 들고 있어서 LOAD_STATE가 폼을 갈아치웠고, 그래서 수정 중에는 모든 카드 반영을
  // 미뤘다. 지금 업무 창은 칸마다 스토어의 지금 값을 그리고(남이 바꾼 상태·하위 업무가 바로 보인다),
  // 막 치고 있는 제목만 초점이 있는 동안 창이 들고 있으며, 본문은 같이 쓰기(Yjs)가 원본이다 —
  // 덮일 폼이 없다. 남은 보호는 하나: 전체 재조회가 열린 창의 댓글·활동을 비우지 않게
  // reloadCloud가 상세를 먼저 읽는다(위).

  // 카드 1건만 다시 읽어 반영한다 — 예전에는 카드 한 장이 바뀌어도 워크스페이스
  // 전체를 다시 읽었다(쿼리 11개). 서버에서 사라진 카드면 로컬에서도 지운다.
  const syncCard = useCallback(async (cardId) => {
    if (!cardId) return;
    reloadingRef.current?.add(cardId);
    const n = nextSeq(`c:${cardId}`);
    // 내 쓰기가 아직 안 끝난 칸(끌어 놓은 자리 · 업무 창에서 막 바꾼 칸)은 읽어 온 옛 값으로 덮지 않는다(PITFALLS 70-a)
    const since = pendingCardFields.now();
    try {
      const patch = await cloudSync.loadCardPatch(cardId);
      if (n !== seqRef.current.get(`c:${cardId}`)) return;
      if (patch) store.dispatch({ type: 'SYNC_TASK', payload: pendingCardFields.mask(patch, since) });
      else store.dispatch({ type: 'DELETE_TASK', payload: cardId });
    } catch (e) { console.error('[cloud] 카드 갱신 실패:', e); }
  }, []);
  syncCardRef.current = syncCard;

  // 댓글·첨부는 업무 창 안에서만 보인다 → 지금 열려 있는 카드일 때만 상세를 다시 읽는다
  const syncCardDetail = useCallback(async (cardId) => {
    const id = cardId || openCardIdRef.current;
    if (!id || id !== openCardIdRef.current) return;
    const n = nextSeq(`d:${id}`);
    try {
      const detail = await cloudSync.loadCardDetail(id);
      if (n !== seqRef.current.get(`d:${id}`)) return;   // 고정·해결을 연달아 누르면 늦게 온 옛 응답이 새 값을 덮었다
      store.dispatch({ type: 'SYNC_TASK', payload: { id, ...detail } });
    } catch (e) { console.error('[cloud] 업무 상세 갱신 실패:', e); }
  }, []);

  useEffect(() => {
    if (!cloudMode) return;
    // **전체 재조회는 겹치지 않고 RELOAD_GAP_MS에 한 번까지**(services/reloadGate.js · 2026-11-09 장애 보완)
    const reload = createReloadGate(() => reloadCloud().catch(e => console.error('[cloud] 재조회 실패:', e)), { gapMs: RELOAD_GAP_MS });
    let feedTimer = null;
    // 카드 이벤트는 **200ms 모아 id마다 한 번** 읽는다(2026-09-24). 저장 한 번이 cards UPDATE를
    // 여러 건 만들어(내 저장의 에코 포함) 같은 카드를 서너 번 읽었고, 늦게 온 옛 응답이 새 값을
    // 덮을 수도 있었다. 모으는 사이에 편집이 시작되면 그 id들은 편집이 끝날 때로 미룬다.
    const cards = createIdBatcher((ids) => { ids.forEach(id => syncCard(id)); }, 200);
    const unsub = cloudSync.subscribeWorkspace({
      // **그 카드만** 다시 읽는다 — 전체 재조회로 보내면 저장 한 번에 워크스페이스를 통째로 읽는다
      onCard: (id) => cards.add(id),
      onCardDelete: (id) => { if (id) store.dispatch({ type: 'DELETE_TASK', payload: id }); },
      onCardDetail: (id) => syncCardDetail(id),
      // 남이 휴지통에 넣었다(0104 broadcast) — 내 휴지통 줄도 다시 읽는다(업무·프로젝트 자체는 위 onCard·onFullReload가 걷는다)
      onTrash: () => refreshTrash(),
      // 최근 활동 피드만 다시 읽는다(쿼리 1개). 저장 한 번에 기록이 여러 건 생기므로
      // 500ms 모아서 한 번만. 편집 중에도 막지 않는다 — 폼을 건드리는 갱신이 아니다.
      // **새 기록(INSERT)은 읽지 않고 그 줄을 앞에 얹는다**(entry · 2026-09-24 — 쿼리 0개).
      onActivityFeed: (entry) => {
        if (entry) { store.dispatch({ type: 'PREPEND_ACTIVITY', payload: entry }); return; }
        clearTimeout(feedTimer);
        feedTimer = setTimeout(() => {
          cloudSync.loadActivityFeed()
            .then(feed => store.dispatch({ type: 'SET_ACTIVITY_FEED', payload: feed }))
            .catch(e => console.error('[cloud] 활동 피드 갱신 실패:', e));
        }, 500);
      },
      // 다녀간 시각만 바뀐 profiles UPDATE(심장박동)는 그 사람 한 칸만 고친다 — 쿼리 0개.
      // 전체 재조회로 흘리면 접속자 전원이 5분마다 워크스페이스를 통째로 다시 읽는다.
      // 편집 중에도 막지 않는다: 폼을 건드리지 않는 갱신이다(활동 피드와 같은 판단).
      onMemberSeen: (patch) => store.dispatch({ type: 'SYNC_MEMBER_SEEN', payload: patch }),
      onFullReload: () => reload.schedule(300),
      // **끊겼다가 다시 붙으면 전체를 한 번 읽는다**(2026-09-25) — 폰이 잠든 사이의 카드·활동 변경은
      // 이벤트로 오지 않는다. reloadCloud가 카드·프로젝트·활동 피드를 다 읽고 열린 창의 상세도 채운다.
      // 처음 붙을 때는 오지 않는다(realtimeStatus.js).
      onReconnect: () => refetchAll(),
    });
    // **기기가 다시 연결되면(online) 같은 길로 한 번 읽는다**(2026-10-15) — 실시간 소켓은 다시 붙기까지 몇 초~몇십 초가
    // 걸리고, 그 사이에 화면은 끊기기 전 값이다. 둘이 300ms 안에 겹치면 타이머 하나로 묶인다. 더 늦게 붙은 소켓의
    // onReconnect는 건너뛰지 않는다 — 그 사이(읽은 뒤 ~ 소켓이 붙기 전)의 변경은 이벤트로 오지 않는다.
    // 다시 붙는 것은 모두가 거의 같은 순간이다(서버가 흔들렸다 돌아올 때) — 0~5초 흩어서 한꺼번에 몰리지 않게
    function refetchAll() { reload.schedule(300 + Math.random() * RECONNECT_JITTER_MS); }
    window.addEventListener('online', refetchAll);
    return () => { reload.cancel(); clearTimeout(feedTimer); cards.cancel(); unsub(); window.removeEventListener('online', refetchAll); };
  }, [cloudMode, reloadCloud, syncCard, syncCardDetail]);

  // 첫 로드가 끊긴 연결로 실패했으면(오류 화면 '다시 시도') 연결이 돌아오는 순간 그 버튼을 대신 누른다 — 문구는 그대로다.
  useEffect(() => {
    if (!cloudMode || !loadError) return undefined;
    const onOnline = () => { retryLoad(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [cloudMode, loadError, retryLoad]);

  // 프로젝트 탭 줄 앞 칸(services/tabFront.js) — **첫 로드 뒤 한 번 + 앱이 다시 보일 때만** 잰다.
  // 보고 있는 동안에는 다시 재지 않는다: 남의 활동으로 탭이 움직이면 누르려던 탭이 손가락 밑에서 튄다.
  // 클라우드는 첫 로드(프로필 — 합친 계정 풀기)가 끝난 뒤에 잰다.
  useEffect(() => {
    if (!cloudReady) return undefined;
    refreshTabFront(cloudMode);
    const onVisible = () => { if (!document.hidden) refreshTabFront(cloudMode); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [cloudMode, cloudReady]);

  // 휴지통(0104) — 첫 로드 뒤 한 번 줄을 읽고(지운 사람 이름은 프로필 맵이 선 뒤라야 풀린다), 복원하면 전체를 다시 읽어
  // 되살린 업무·프로젝트를 첨부·참고 링크까지 스토어에 얹는다(services/trash.js restoreTrash).
  useEffect(() => {
    if (!cloudMode || !cloudReady) return undefined;
    refreshTrash();
    return setTrashReload(() => reloadCloud().catch(e => console.error('[cloud] 복원 뒤 재조회 실패:', e)));
  }, [cloudMode, cloudReady, reloadCloud]);

  // 늦게 싣는 화면(예배·말씀·모임·청년 명단·위키)을 첫 화면이 선 뒤 한가할 때 미리 받는다(services/viewChunks.js) —
  // 그 탭을 처음 누를 때 조각을 기다리며 빈 화면이 서던 자리(2026-10-15). 폰 하단 탭은 누르는 순간에도 받는다(mobileNav).
  useEffect(() => (cloudReady ? prefetchViewsIdle() : undefined), [cloudReady]);

  // 지금 접속해 있는 사람(presence) — DB에 아무것도 쓰지 않고, 연결이 끊기면 서버가
  // 바로 지운다. 값은 전용 미니 스토어로 흐른다(LOAD_STATE가 상태를 통째로 갈아치우는
  // 워크스페이스 스토어에 섞으면 재조회마다 사라진다). 채널은 presence.js가 소유한다 —
  // 접속 목록만이 아니라 "지금 보고 있는 곳"을 같이 실어 보내기 때문이다.
  useEffect(() => {
    if (!cloudMode) return;
    return subscribePresence();
  }, [cloudMode]);

  // 다녀간 시각 심장박동(0019 · 2026-08-30) — 예전에는 앱을 열 때 한 번뿐이라,
  // 두 시간을 쓰고 있어도 남들에게는 '2시간 전 다녀감'이었다(사용자 지적).
  // **앱이 보이는 동안 5분에 한 번**만 찍는다(utils.dueForHeartbeat).
  //   · 숨겨지면 멈춘다 — 탭이 뒤에 있는 사람은 '지금 있는 사람'이 아니다.
  //   · 다시 보이면 그 자리에서 한 번(단, 간격을 넘겼을 때만 — 탭을 자주 오가는 것이
  //     곧 쓰기가 되면 안 된다).
  //   · **쓰기 비용은 사람당 5분에 UPDATE 1회**다(PITFALLS §4.8). 1분마다 깨어나되 실제 쓰기는
  //     간격 판정을 통과할 때뿐이라, 모바일이 타이머를 늦춰도 값이 어긋나지 않는다.
  // profiles는 Realtime 발행 목록에 있으므로(0018) 남의 화면의 '다녀감'도 따라 갱신된다.
  //   · **쓰기를 한 사람에게는 이 박동이 필요 없다**(2026-09-06). 마지막으로 찍은 시각을
  //     cloudSync가 한 곳에서 들고 있어서, 방금 저장한 사람에게 박동이 또 쓰지 않는다.
  useEffect(() => {
    if (!cloudMode) return;
    // 첫 한 번은 initialLoad가 이미 찍었다 — 여기서 또 찍으면 접속마다 쓰기가 두 번이다
    const beat = () => {
      if (document.hidden) return;
      cloudSync.markSeen();
    };
    // **떠나는 순간 한 번 더 찍는다**(2026-09-05). 박동만 두면 마지막 박동과 실제로
    // 떠난 시각 사이가 최대 5분 비어서, 남들 화면의 'N분 전 다녀감'이 그만큼 낡는다.
    // 하한은 LEAVE_STAMP_MS(1분) — 탭을 자주 오가는 것이 곧 쓰기가 되면 안 된다.
    // 접속해 있는 동안은 presence가 '접속 중'으로 덮으므로, 이 값이 실제로 읽히는 때는
    // **떠난 뒤**다. 그래서 떠나는 순간의 정확도가 이 라벨의 정확도다.
    // **평범한 fetch로는 이 한 번이 자주 안 남았다** — 탭이 닫히면서 취소된다(라이브에서
    // 마지막 쓰기보다 last_seen_at이 225초 뒤처져 있었다). keepalive로 직접 보낸다.
    const stampLeave = () => { cloudSync.markSeenLeaving(); };
    const timer = setInterval(beat, 60000);
    const onVisible = () => (document.hidden ? stampLeave() : beat());
    document.addEventListener('visibilitychange', onVisible);
    // 탭을 닫거나 다른 페이지로 갈 때. visibilitychange가 먼저 오는 경우가 많아 대개
    // 하한에 걸려 아무 일도 안 하고, 그것이 안 오는 경로(모바일 사파리)에서만 실제로 찍는다.
    window.addEventListener('pagehide', stampLeave);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', stampLeave);
    };
  }, [cloudMode]);

  // Ctrl/⌘+Z · Shift+Ctrl/⌘+Z — 버튼 툴팁이 예전부터 이 단축키를 안내하고 있었는데
  // 정작 핸들러가 없었다. 버튼과 같은 조건(게스트 모드)에서만 받고,
  // 글자를 입력하는 중이거나 창이 열려 있으면 넘긴다(입력 되돌리기를 가로채면 안 된다).
  useEffect(() => {
    if (cloudMode) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      if (modalState.isOpen || isProfileModalOpen || isProjectModalOpen || renameTarget) return;
      const el = e.target;
      if (el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || '')) return;
      e.preventDefault();
      if (e.shiftKey) store.redo(); else store.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cloudMode, modalState.isOpen, isProfileModalOpen, isProjectModalOpen, renameTarget]);

  // 업무 창에는 수정 모드가 없다(2026-09-28) — 있는 업무는 연 채로 고치고, id가 없으면 만들기 폼이다
  // **앱 안에서 연 업무 창은 history에 한 자리를 남긴다**(2026-10-14 점검 · PITFALLS 47-c) — 폰 뒤로가기(안드로이드 버튼·
  // 가장자리 밀기)가 창을 닫게. 닫힌 창을 열 때만 한 번이다(창 안에서 다른 업무로 넘어가는 것은 그 자리를 그대로 쓴다).
  // 딥링크·공유 주소로 들어온 창은 남기지 않는다({ history: false }) — 뒤로가기가 들어오기 전 페이지로 나가는 것이 그대로다.
  // 실제 pushState는 아래 URL 동기화 effect가 한다(주소를 만드는 유일한 곳 — '뒤로가기' 주석).
  const modalOpenRef = useRef(false);
  modalOpenRef.current = modalState.isOpen;
  const newFormRef = useRef(false);      // 지금 열린 창이 새 업무 폼(id 없음)이다
  newFormRef.current = modalState.isOpen && !modalState.task?.id;
  const activeMenuRef = useRef(activeMenu);
  activeMenuRef.current = activeMenu;
  const pushModalRef = useRef(false);    // 다음 주소 쓰기를 '업무 창 자리' push로
  const modalHistRef = useRef(false);    // 지금 열린 창이 history에 제 자리를 갖고 있다
  const menuBeforeRef = useRef(null);    // 창을 열기 전 화면 — 검색·알림은 창과 함께 화면도 옮긴다
  const pendingBackRef = useRef(false);  // 닫기(✕·닫기·삭제)가 그 자리를 history.back()으로 걷는 중
  const backLeaveRef = useRef(null);     // 뒤로가기로 닫는 창이 걷히는 중 — 닫히면 부를 것(열기 전 화면으로) · 그동안 주소를 쓰지 않는다
  const lastUrlRef = useRef('');         // 동기화 effect가 마지막으로 만든 주소
  const openTaskModal = useCallback((task, { history: remember = true } = {}) => {
    // 새 업무 폼(id 없음)도 한 자리를 남긴다(2026-10-15) — 예전에는 남기지 않아서 폰 뒤로가기가 폼을 묻지도 않고 닫고(자리가 없으니
    // 앞 화면으로 나갔다) 적던 것이 사라졌다. 지금은 뒤로가기가 ✕와 같은 확인('저장하지 않은 내용이 있어요')을 연다 — 아래 onPop.
    if (remember && !modalOpenRef.current) { pushModalRef.current = true; menuBeforeRef.current = activeMenuRef.current; }
    modalOpenRef.current = true;
    setModalState({ isOpen: true, task });
  }, []);
  // 창을 닫는 길은 모두 이것이다(✕·닫기·딤·Esc·삭제). 창이 history에 제 자리를 갖고 있으면 **그 자리를 뒤로 걷는다** —
  // 그냥 닫으면 걷히지 않은 자리가 남아 다음 뒤로가기 한 번이 아무 일도 안 하는 것처럼 보인다.
  // 지금 자리가 우리 것(state.taskModal)일 때만 — 아니면(창 안에서 링크로 건너뛴 자리 등) 예전처럼 주소만 고친다.
  const closeTaskModal = useCallback(() => {
    const afterBack = backLeaveRef.current;
    backLeaveRef.current = null;
    if (modalHistRef.current && window.history.state?.taskModal) {
      pendingBackRef.current = true;
      window.history.back();
      // popstate가 끝내 안 오면(막힌 history) 주소 쓰기가 멈춘 채 남지 않게 한 번 풀어 준다
      setTimeout(() => {
        if (!pendingBackRef.current) return;
        pendingBackRef.current = false;
        window.history.replaceState(null, '', lastUrlRef.current);
      }, 1000);
    }
    modalHistRef.current = false;
    modalOpenRef.current = false;
    setModalState({ isOpen: false, task: null });
    afterBack?.();
  }, []);

  // 업무 창 핸들러의 기준 카드는 모달을 연 시점의 스냅샷(modalState.task)이 아니라
  // 스토어의 최신 카드여야 한다. 댓글·활동은 창을 연 **뒤에** 스토어로만 채워지므로
  // (loadCardDetail·실시간), 스냅샷 위에서 댓글을 추가하면 방금 로드된 댓글들이 통째로
  // 덮여 사라지고 실시간 재조회가 돌아와야 복구됐다 — "댓글이 나갔다 와야 보인다"의 원인.
  const liveModalTask = () => {
    const t = modalState.task;
    return (t?.id && store.getState().tasks.byId[t.id]) || t;
  };

  // ── 뷰·셸에 내려주는 핸들러는 전부 useCallback으로 고정 ──
  // 인라인 화살표로 내려주면 매 렌더마다 새 함수가 되어 React.memo가 무력해지고,
  // 모달을 열 때(setModalState) 활성 뷰의 카드 전체가 다시 렌더된다(150장 = 150회).
  const openProfile = useCallback(() => setIsProfileModalOpen(true), []);
  // 프로필 메뉴의 '멤버 관리'. 인라인 화살표로 내려주면 렌더마다 새 함수가 되어
  // TopNav·MobileTopBar의 React.memo가 매번 깨진다(바로 위 규칙의 예외로 남아 있었다).
  const openMembers = useCallback(() => setActiveMenu('members'), []);
  const openProjectModal = useCallback(() => setIsProjectModalOpen(true), []);
  const openRenameProject = useCallback((project) => setRenameTarget(project), []);
  const selectMenu = useCallback((menu) => setActiveMenu(menu), []);
  const handleTaskClick = useCallback((t) => openTaskModal(t), [openTaskModal]);
  const saveTask = controller.handleSaveTask;

  // 목록·보드에서 상태를 바꾸면 되돌리기 토스트를 띄운다.
  // 클라우드 모드에는 전역 실행 취소가 없다(다른 사람과 상태가 어긋나므로 숨겼다).
  // 그래서 실수로 옮긴 카드를 되돌릴 길이 손으로 다시 옮기기뿐이었다.
  //
  // 되돌리기는 로컬만 고치면 안 되고 DB까지 같이 돌려야 한다(saveTask가 둘 다 한다).
  // 다만 그 사이에 다른 사람이 같은 카드를 건드렸으면 남의 변경을 덮게 된다 →
  // 되돌리기 직전에 서버 상태를 다시 읽어, 내가 저장한 그 상태가 그대로인지 확인한다.
  // 시각(updated_at) 대신 상태값을 보는 이유: 되돌리려는 것이 상태이므로 "그 상태가
  // 아직 내가 만든 그대로인가"가 정확히 물어야 할 질문이다(제목만 고친 사람의
  // 변경을 이유로 되돌리기를 막을 필요는 없다).
  // **상태를 바꾸면 그 상태의 맨 위로 간다**(사용자 요청 2026-10-02 — 상태 버튼·모바일 상단 칩으로 옮기면 자리가 뒤죽박죽).
  // position은 칸 안 순서(0024)라 그대로 두면 옮겨 간 칸에서 옛 번호대로 아무 데나 끼었다. 그 상태 업무 전체의 가장
  // 작은 값보다 하나 작게 — 프로젝트 보드든 팀·내 업무 보드든 맨 위다. 상태와 한 저장(patch 하나)으로 나간다.
  // `keepPosition` — 카드를 직접 끌어 놓은 자리(보드 ⓪①·컬럼 빈 자리)는 보드가 순서를 따로 매기므로 건드리지 않는다.
  const handleStatusChange = useCallback((t, status, { keepPosition = false } = {}) => {
    const prev = t.status;
    const top = keepPosition || prev === status ? null : topPosition(Object.values(store.getState().tasks.byId), status, t.id);
    saveTask({ ...t, status, ...(top === null ? {} : { position: top }) }, t);
    if (prev === status) return;
    showToast(`'${t.title}'을 ${status}로 옮겼어요`, {
      label: '되돌리기',
      onAction: async () => {
        const live = store.getState().tasks.byId[t.id];
        if (!live) { showToast('업무가 이미 삭제되었어요'); return; }
        if (cloudMode) {
          try {
            const fresh = await cloudSync.loadCardPatch(t.id);
            if (!fresh) { showToast('업무가 이미 삭제되었어요'); return; }
            if (fresh.status !== status) { showToast(`다른 사람이 이미 ${fresh.status}로 바꿨어요`); return; }
          } catch (e) {
            console.error('[cloud] 되돌리기 전 확인 실패:', e);
            showToast('지금은 되돌릴 수 없어요\n잠시 후 다시 시도해주세요');
            return;
          }
        }
        // 자리(position)도 같이 되돌린다 — 옮길 때 그 상태 맨 위 값을 실어서, 상태만 되돌리면 원래 칸의 맨 위에 섰다(2026-10-03)
        saveTask({ ...live, status: prev, position: t.position }, live);
        showToast(`${prev}로 되돌렸어요`);
      },
    });
  }, [saveTask, cloudMode]);
  // dueDate: 캘린더의 날짜별 '+ 새 업무'가 그 날짜를 마감일로 넘긴다.
  // 문자열만 받는 이유: 헤더 버튼의 onClick이 이벤트 객체를 첫 인자로 넘기기 때문.
  const handleNewTask = useCallback((dueDate) => {
    openTaskModal({
      projectId: activeMenu, status: '시작 전', assignees: [], teams: [],
      ...(typeof dueDate === 'string' ? { dueDate } : {}),
    });
  }, [openTaskModal, activeMenu]);

  // 통합 검색 선택: 프로젝트 → 이동 / 업무 → 이동 + 모달 오픈
  const handleSearchSelect = useCallback((kind, item) => {
    if (kind === 'project') { setActiveMenu(item.id); }
    else if (kind === 'task') { setActiveMenu(item.projectId); openTaskModal(item); }
  }, [openTaskModal]);

  // 알림에서 열기: 해당 업무의 프로젝트로 이동 후 모달
  const handleOpenTaskFromNotification = useCallback((task) => handleSearchSelect('task', task), [handleSearchSelect]);

  // 예배·모임 알림의 딥링크('/?p=worship&s=…', 0053)를 **새로고침 없이** 연다 — p로 화면을
  // 바꾸고 나머지 값(s·g·apply)은 entryQuery에 실어 그 화면이 마운트되며 읽는다.
  // 같은 화면에 이미 있으면 setActiveMenu가 무동작이라 화면이 다시 마운트되지 않는데,
  // 그때는 setEntryQuery의 신호(useEntryQuery)를 보고 화면이 스스로 읽는다.
  const handleOpenLink = useCallback((link) => {
    if (!isAppLink(link)) return;
    const q = link.slice(link.indexOf('?') + 1);
    const p = new URLSearchParams(q).get('p');
    setEntryQuery(q);
    if (p && (GLOBAL_MENUS.includes(p) || store.getState().projects.byId[p])) setActiveMenu(p);
  }, []);

  // **앱이 떠 있는 동안 누른 푸시는 제자리에서 연다**(2026-10-15 · public/sw.js openInPlace) — 예전에는 서비스 워커가
  // 탭을 navigate해 앱을 통째로 다시 불러왔다. 워커가 { open: 주소 }를 보내면 알림 종에서 누른 것과 같은 길(업무는
  // handleSearchSelect · 예배·모임 딥링크는 handleOpenLink)로 열고 { ok }로 답한다. 못 여는 주소(우리 앱 첫 화면 주소가
  // 아닌 것 · 아직 스토어에 없는 업무 · 모르는 프로젝트)는 ok:false — 워커가 예전처럼 navigate한다.
  // 새 업무를 쓰는 중이면 그 창을 지킨다(덮으면 적던 것이 묻지도 않고 사라진다) — 알림은 종에 그대로 있다.
  const openPushUrl = useCallback((href) => {
    let u;
    try { u = new URL(href, window.location.origin); } catch { return false; }
    if (u.origin !== window.location.origin || u.pathname !== '/') return false;
    if (modalOpenRef.current && newFormRef.current) return true;
    const s = store.getState();
    const tid = u.searchParams.get('t');
    if (tid) {
      const task = s.tasks.byId[tid];
      if (!task) return false;
      handleSearchSelect('task', task);
      return true;
    }
    const p = u.searchParams.get('p');
    if (!p) { setActiveMenu('home'); return true; }
    if (!(GLOBAL_MENUS.includes(p) || s.projects.byId[p])) return false;
    handleOpenLink(`${u.pathname}${u.search}`);
    return true;
  }, [handleSearchSelect, handleOpenLink]);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return undefined;
    const onMsg = (e) => {
      const href = e.data?.open;
      if (typeof href !== 'string') return;
      const ok = openPushUrl(href);
      e.ports?.[0]?.postMessage({ ok });
    };
    sw.addEventListener('message', onMsg);
    sw.startMessages?.();
    return () => sw.removeEventListener('message', onMsg);
  }, [openPushUrl]);

  // 문자열이라 값 비교 → memo에 안전
  const teamName = activeMenu.startsWith('team:') ? activeMenu.split(':')[1] : '';
  const isProjectScreen = !GLOBAL_MENUS.includes(activeMenu) && !activeMenu.startsWith('team:');
  // 안에서 스크롤하는 화면(보드·캘린더)은 높이가 확정돼야 한다 — 전체 일정도 달력이라
  // 같은 처리가 필요하다(h-full이 없으면 달력이 화면 밖으로 흘러 띠가 잘린다)
  const needsFullHeight = isProjectScreen || activeMenu === 'schedule';

  // ── 키보드가 올라와도 화면 뿌리가 보이는 창 안에 머문다 (§6-9-aa-4) ──────────
  // 아이폰(특히 홈 화면 앱 · standalone PWA)은 키보드가 올라와도 **레이아웃 뷰포트를
  // 줄이지 않는다** — `100dvh`가 그대로다. 대신 **보이는 창(visual viewport)** 만 줄이고
  // 커서를 드러내려고 그 창을 위로 민다. 뿌리가 여전히 100dvh라 위쪽(MobileTopBar와
  // main의 머리)이 화면 밖으로 밀려 나갔고, main 위끝에 붙어 있던 **노트 서식 바가
  // 천장(상태바 자리)에 걸린 것**이 사용자 신고의 정체다(2026-09-18 · 예배·묵상 노트 둘 다).
  // 스티키가 풀린 적은 없다 — 바가 붙어 있는 상자가 통째로 밀렸다.
  //
  // **상수를 계산하지 않는다.** 그 길(키보드 높이를 재서 바를 그 위에 세우기)은 2026-09-11에
  // 세 번 헛돌았고 §7에서 뺐다. 여기서는 브라우저가 말해 주는 값을 **그대로 따라가기만**
  // 한다 — 뿌리 높이를 보이는 창의 높이로 맞추면 밀어낼 것이 없어져 아이폰이 밀지 않는다.
  // `interactive-widget=resizes-content`(2026-09-18에 넣었다 되돌렸다)는 사파리가 안 듣는다.
  //
  // `transform`은 쓰지 않는다 — transform이 걸린 조상이 있으면 `position: fixed`의 기준이
  // 뷰포트가 아니게 되어 탭바·모달·토스트가 전부 어긋난다(§6-1과 같은 함정 · 9-aa-4 ②).
  // `visualViewport`가 없는 브라우저에서는 아무것도 안 하고 `100dvh` 그대로다.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const root = document.documentElement;
    // **작은 값이 남지 않게 한다**(2026-09-27 신고 — 폰·패드에서 어느 페이지를 가도 화면 아래 절반이
    // 비고 스크롤도 그 안에서만 된다). 키보드가 올라와 줄어든 높이는 키보드가 내려갈 때 resize가
    // 와야 되돌아오는데, 그 이벤트가 안 오는 때가 있다(홈 화면 웹앱 · 앱을 오갈 때). 그래서
    // **입력칸에 포커스가 없으면 키보드가 있을 수 없으니** 레이아웃 높이(innerHeight)보다 작게 두지 않는다.
    // 배율을 곱하는 것은 손가락 확대 때 보이는 창이 배율만큼 작아지기 때문이다(2배면 정확히 절반).
    const editing = () => {
      const a = document.activeElement;
      return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    };
    const visibleH = () => {
      const h = vv.height * (vv.scale || 1);
      return editing() ? h : Math.max(h, window.innerHeight);
    };
    let lastH = visibleH();
    let fullH = lastH;
    const apply = () => {
      const h = visibleH();
      root.style.setProperty('--app-vh', `${Math.round(h)}px`);
      // 키보드가 떠 있다는 표시 — 하단 바(fixed)는 키보드 뒤로 가므로 그 몫 여백을 걷는 화면이 쓴다(index.css 위키 물어보기 칸).
      // innerHeight와 견주면 안 된다 — 아이폰은 키보드가 뜨면 innerHeight도 같이 줄어 표시가 끝내 안 섰다(2026-10-04 실기기).
      // 입력칸에 초점이 없을 때 잰 높이를 기준으로 둔다.
      if (!editing()) fullH = h;
      const kb = editing() && h < fullH - 80;
      root.toggleAttribute('data-kb', kb);
      // 아이폰은 키보드가 뜨는 순간 보이는 창을 아래로 옮겼다가(offsetTop 299px) 30ms쯤 뒤 되돌린다 — 칸 위치와 상관없이 늘 그랬다
      // (실기기 기록 2026-10-04). 그 사이 앱이 299px 위로 떠 보였다. 같은 이벤트 안에서 뿌리를 같은 거리만큼 내려 눈에는 안 움직이게 한다.
      // top(relative)이라 fixed 자손의 기준은 그대로다(transform 금지 — 9-aa-4 ②). 손가락 확대 중(배율 > 1)에는 건드리지 않는다.
      const pan = (vv.scale || 1) <= 1.01 ? Math.round(vv.offsetTop) : 0;
      root.style.setProperty('--vv-top', `${pan}px`);
      // 아이폰이 이미 문서를 밀어 놨으면 되돌린다. 뿌리가 보이는 창만큼이면 문서는
      // 스크롤될 것이 없으므로 이 호출은 대개 아무 일도 하지 않는다(되돌릴 때만 움직인다).
      if (window.scrollY > 0) window.scrollTo(0, 0);
      // **키보드가 올라오면 커서를 보이는 자리로 끌어온다**(2026-09-22 신고).
      // 80px은 키보드와 주소창 여닫힘을 가르는 선이다(주소창은 이보다 적게 움직인다).
      const shrank = h < lastH - 80;
      lastH = h;
      if (shrank) requestAnimationFrame(keepCaretVisibleSettled);
    };
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    // 아이폰은 창 옮김(vv scroll) 사이에 문서 스크롤(window scroll)도 따로 보낸다 — 그때도 뿌리 위치를 맞춘다(임시 기록 2026-10-04)
    window.addEventListener('scroll', apply);
    // 뒤로 갔다 돌아오거나 돌렸을 때 resize가 안 오는 브라우저가 있다 — 옛 값이 남지 않게 다시 잰다
    const reapply = () => { if (!document.hidden) apply(); };
    document.addEventListener('visibilitychange', reapply);
    window.addEventListener('pageshow', reapply);
    window.addEventListener('orientationchange', reapply);
    // 입력칸에서 빠지면(키보드가 내려가는 순간) resize를 기다리지 않고 한 번 더 잰다
    let tBlur = 0;
    const onBlur = () => { clearTimeout(tBlur); tBlur = setTimeout(apply, 250); };
    document.addEventListener('focusout', onBlur);
    // 글을 쓰는 동안 커서가 아래로 내려가도 따라간다 — 키보드가 올라와 있을 때만이고,
    // selectionchange는 글자마다 오므로 한 박자 묶는다(매번 굴리면 화면이 떤다).
    let t = 0;
    const onSel = () => {
      if (visibleH() >= window.innerHeight - 80) return;   // 키보드가 없으면 할 일이 없다
      clearTimeout(t);
      t = setTimeout(keepCaretVisibleSettled, 120);
    };
    document.addEventListener('selectionchange', onSel);
    return () => {
      clearTimeout(t);
      document.removeEventListener('selectionchange', onSel);
      document.removeEventListener('visibilitychange', reapply);
      window.removeEventListener('pageshow', reapply);
      window.removeEventListener('orientationchange', reapply);
      clearTimeout(tBlur);
      document.removeEventListener('focusout', onBlur);
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
      window.removeEventListener('scroll', apply);
      root.style.removeProperty('--app-vh');
      root.style.removeProperty('--vv-top');
    };
  }, []);

  // 내가 지금 보고 있는 곳을 presence에 얹는다 — 프로젝트 탭 옆·업무 줄 오른쪽의 얼굴이
  // 이 값을 본다. 갱신 지점은 둘뿐이다: 프로젝트를 옮길 때와 업무 창을 열고 닫을 때
  // (track 한 번이 접속한 모두에게 sync 이벤트를 만든다 — 값이 같으면 안 보낸다).
  const viewingCardId = modalState.isOpen ? (modalState.task?.id || null) : null;
  // **업무 창이 열려 있으면 프로젝트는 그 업무의 것이다.** 내 업무·대시보드·검색에서
  // 연 사람은 isProjectScreen이 false라 projectId가 null로 나갔고, 그래서 카드에는
  // 얼굴이 붙는데 프로젝트 탭 집계에서는 빠졌다(사용자 지적 2026-08-30 — "업무는
  // 3명인데 탭은 1명"). 업무를 보고 있다는 것은 그 프로젝트를 보고 있다는 뜻이다.
  const viewingProjectId = (modalState.isOpen && modalState.task?.projectId)
    || (isProjectScreen ? activeMenu : null);
  useEffect(() => {
    if (!cloudMode) return;
    trackWhere({ projectId: viewingProjectId, cardId: viewingCardId });
  }, [cloudMode, viewingProjectId, viewingCardId]);

  // 딥링크의 taskId → 데이터 준비 후 해당 업무 모달 오픈(존재 검증)
  useEffect(() => {
    const tid = pendingTaskIdRef.current;
    if (!tid) return;
    if (cloudMode && !cloudReady) return; // 클라우드 로드 완료 대기
    const task = store.getState().tasks.byId[tid];
    if (task) { setActiveMenu(task.projectId); openTaskModal(task, { history: false }); }
    pendingTaskIdRef.current = null;
  }, [cloudMode, cloudReady, openTaskModal]);

  // 본문 안의 우리 앱 링크(`?p=&t=`)를 눌렀을 때 — 새 창이 아니라 여기서 연다.
  // AI 다듬기가 관련 업무를 `[제목](주소)`로 걸어 두므로(services/ai.js resolveTaskLinks)
  // 그 글자를 누르면 곧바로 그 업무 창이 뜬다. 등록은 showToast와 같은 방식이다.
  // 여기서 열지 못했으면 false를 돌려준다 — 그러면 뷰어가 클릭을 안 막아서 평범한
  // 링크처럼 주소로 이동하고, 딥링크가 다시 판정한다(없는 프로젝트면 대시보드).
  // 다음 주소 쓰기 한 번만 pushState로(아래 '뒤로가기' 주석 참고)
  const pushNextUrlRef = useRef(false);
  // 공유 버튼 주소(`/s/t/<업무>` · `/s/p/<프로젝트>` — services/appLink.js)도 같은 길이다(share: true · 업무 링크는 프로젝트를 모른다).
  useEffect(() => setTaskLinkOpener(({ projectId, taskId, share }) => {
    const s = store.getState();
    const task = taskId ? s.tasks.byId[taskId] : null;
    // 링크로 건너뛰기 전에 **지금 보던 자리를 history에 남긴다** — 그래야 브라우저
    // 뒤로가기(모바일은 가장자리 스와이프)로 돌아올 수 있다. 실제 pushState는 아래
    // URL 동기화 effect가 한 번만 한다(그 자리가 주소를 만드는 유일한 곳이다).
    if (task) { pushNextUrlRef.current = true; setActiveMenu(task.projectId); openTaskModal(task); return true; }
    // 공유 주소인데 여기 없는 업무 — 지워졌는지 나에게 안 보이는 업무인지 모른다. 주소로 보내 api/share가 정하게 둔다
    if (taskId && share) return false;
    // 가리키던 업무가 사라졌다 — 주소로 옮겨 가 봐야 대시보드로 떨어지므로 여기서 말한다
    if (taskId) { showToast('업무가 이미 삭제되었어요'); return true; }
    if (s.projects.byId[projectId]) { pushNextUrlRef.current = true; setActiveMenu(projectId); return true; }
    return false;
  }), [openTaskModal]);

  // 뒤로가기 — 링크로 건너뛴 뒤 이전 화면으로 돌아온다(사용자 요청 2026-08-30).
  //
  // 이 앱의 주소는 상태의 그림자다: activeMenu·모달·필터가 바뀌면 아래 effect가
  // `?p=&t=&f=`를 다시 쓴다. 그 쓰기는 기본이 **replaceState**라 history에 자리가
  // 늘지 않는다(탭을 옮길 때마다 뒤로가기가 한 칸씩 쌓이면 앱을 빠져나가기가 힘들어진다).
  // 본문 링크로 **건너뛸 때만** pushNextUrlRef를 올려 그 한 번을 pushState로 바꾼다 —
  // 새 주소가 새 자리로 들어가고, 보던 자리는 바로 뒤에 남는다.
  //
  // 업무 창 자리(2026-10-14 · 위 openTaskModal 주석): 앱 안에서 연 창은 그 자리 하나를 push하고, 뒤로가기로 그 자리를
  // 떠나면(주소에 t가 없어지면) **창만 닫는다** — 화면은 열기 전 화면으로(검색·알림이 옮긴 경우). 닫기 버튼이 부른
  // history.back()의 popstate는 이미 닫았으니 주소만 지금 상태로 맞춘다(pendingBackRef).
  //
  // popstate가 오면 주소를 다시 읽어 화면·업무 창을 복원한다. 여기서 상태를 바꾸면
  // 동기화 effect가 한 번 더 돌지만, **같은 상태에서 같은 주소가 나오므로**
  // replaceState 한 번으로 끝난다(되돌아가는 루프가 생기지 않는다). history API는
  // popstate를 다시 일으키지 않는다는 점도 같이 기댄다.
  useEffect(() => {
    const onPop = () => {
      if (pendingBackRef.current) {
        pendingBackRef.current = false;
        window.history.replaceState(null, '', lastUrlRef.current);
        return;
      }
      // **새 업무 폼에서 뒤로가기**(2026-10-15 · PITFALLS 55-a) — 그 자리를 곧바로 다시 세우고(창은 아직 열려 있다) 머리줄 ✕를
      // 대신 누른다. ✕는 적은 것이 있으면 '저장하지 않은 내용이 있어요'(만들고 닫기 · 무시하고 닫기 · 돌아가기)를 열고,
      // 없으면 그냥 닫는다 — 둘 다 closeTaskModal이 방금 세운 자리를 뒤로 걷는다. 확인이 이미 떠 있으면 다시 누르지 않는다
      // (✕는 그 확인을 여닫는 토글이라 또 누르면 닫힌다). 업무 창(modals.jsx)은 손대지 않고 그 창이 딤 클릭에 쓰는 길을 같이 쓴다.
      if (modalHistRef.current && newFormRef.current && !window.history.state?.taskModal) {
        window.history.pushState({ taskModal: 1 }, '', lastUrlRef.current);
        const asking = [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '무시하고 닫기');
        if (!asking) document.querySelector('[data-task-modal] button[aria-label="닫기"]')?.click();
        return;
      }
      const q = new URLSearchParams(window.location.search);
      if (modalHistRef.current && !q.get('t')) {
        modalHistRef.current = false;
        const before = menuBeforeRef.current;
        const back = () => { if (before && before !== activeMenuRef.current) { keepScrollRef.current = true; setActiveMenu(before); } };
        // **창이 스스로 닫는 길로 닫는다**(2026-10-15 · UX 다듬기 2차 · PITFALLS 60-g) — 머리줄 ✕를 대신 누르면 업무 창이
        // 밀린 쓰기를 흘리고 걷히는 모션(.dc-out · useLeave)을 그린 뒤 onClose(closeTaskModal)를 부른다. 예전에는 여기서 곧바로
        // 내려서 폰 뒤로가기만 모션 없이 뚝 사라졌다. 움직임 줄이기면 useLeave가 기다리지 않는다(곧바로 닫힌다).
        // 걷히는 동안은 주소를 쓰지 않는다(backLeaveRef — 창이 아직 열려 있어 t가 붙은 주소가 방금 돌아온 자리를 덮는다).
        // modalHistRef를 먼저 내렸으니 closeTaskModal은 history.back()을 다시 부르지 않는다. 화면 되돌리기는 닫힌 뒤에.
        // ✕가 안 닫으면(없거나 막혔으면) 걷힘 시간 뒤 예전처럼 곧바로 내린다.
        const x = document.querySelector('[data-task-modal] button[aria-label="닫기"]');
        const shut = () => {
          if (backLeaveRef.current !== back) return;
          backLeaveRef.current = null;
          modalOpenRef.current = false;
          setModalState({ isOpen: false, task: null });
          back();
        };
        backLeaveRef.current = back;
        if (x) { x.click(); setTimeout(shut, EXIT_MS + 400); } else shut();
        return;
      }
      // 뒤로가기는 **보던 자리로 돌아가는 것**이다 — 화면을 바꾼다고 스크롤을 맨 위로
      // 끌어올리면 그 뜻이 깨진다. 아래 '맨 위로' 되돌리기를 한 번 비켜 준다.
      keepScrollRef.current = true;
      const f = q.get('f');
      setDashFilter(DASH_FILTERS.includes(f) ? f : DASH_FILTER_DEFAULT);
      const s = store.getState();
      // 스냅샷이 아니라 스토어의 카드를 넣는다 — 창을 연 뒤에 채워지는 댓글·활동이
      // 낡은 사본에 덮이지 않게(openTaskModal 위 주석과 같은 이유).
      const tid = q.get('t');
      const task = tid ? s.tasks.byId[tid] : null;
      if (task) {
        // 앞으로 가기로 업무 창 자리에 다시 섰으면 그 자리는 다시 이 창의 것이다
        if (window.history.state?.taskModal) modalHistRef.current = true;
        setActiveMenu(task.projectId); setModalState({ isOpen: true, task }); return;
      }
      setModalState({ isOpen: false, task: null });
      const pid = q.get('p');
      // 주소가 '/'면 홈이다(첫 화면과 같다 · 감사 2026-10-23 — 예전에는 대시보드로 가서, 모임·일정에서 프로젝트 링크로 건넌 뒤 뒤로가기가 엉뚱한 데 섰다)
      setActiveMenu(pid && (s.projects.byId[pid] || GLOBAL_MENUS.includes(pid)) ? pid : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // activeMenu/모달 상태 → URL(search params) 동기화 (대시보드/일반 뷰는 파라미터 제거)
  useEffect(() => {
    const params = new URLSearchParams();
    const isProject = !GLOBAL_MENUS.includes(activeMenu) && !activeMenu.startsWith('team:');
    if (isProject) params.set('p', activeMenu);
    // 대시보드 필터도 URL에 — 예전에는 '내 팀'을 골라놓고 새로고침하면 '전체'로
    // 돌아갔다. 화면과 열린 업무는 URL에 있는데 필터만 빠져 있었다.
    // '전체'는 기본값이라 적지 않는다(주소가 길어질 뿐이다).
    // p도 같이 적는다 — v2부터 '/'는 홈이라, f만 있는 주소를 새로고침하면 홈으로 열려 필터가 사라진다.
    // 대시보드는 늘 주소에 적는다 — '/'는 홈이라, 안 적으면 뒤로가기로 대시보드에 돌아오지 못한다
    if (activeMenu === 'dashboard') { params.set('p', 'dashboard'); if (dashFilter !== DASH_FILTER_DEFAULT) params.set('f', dashFilter); }
    if (modalState.isOpen && modalState.task?.id) {
      if (modalState.task.projectId) params.set('p', modalState.task.projectId);
      params.set('t', modalState.task.id);
    }
    const qs = params.toString();
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    // 기본은 replaceState(뒤로가기 자리를 늘리지 않는다). 본문 링크로 건너뛴 직후
    // 한 번만 pushState라서 뒤로가기가 보던 자리로 돌아온다 — 위 '뒤로가기' 주석.
    // 주소가 이미 같으면 밀지 않는다: 같은 자리를 두 번 쌓으면 뒤로가기를 두 번
    // 눌러야 움직이는 것처럼 보인다.
    lastUrlRef.current = next;
    // 닫기가 그 자리를 뒤로 걷는 중이면 쓰지 않는다 — 지금 자리는 곧 떠날 업무 창 자리다(onPop이 맞춘다)
    // 뒤로가기로 닫는 창이 걷히는 중에도 — 지금 자리는 이미 돌아온 자리다(창이 닫히면 다시 돈다)
    if (pendingBackRef.current || backLeaveRef.current) return;
    const push = pushNextUrlRef.current;
    pushNextUrlRef.current = false;
    // 앱 안에서 연 업무 창 — 같은 주소여도(새 업무 만들기) 한 자리를 남긴다. 표시(state.taskModal)로 우리 자리임을 안다.
    const pushModal = pushModalRef.current && modalState.isOpen;
    pushModalRef.current = false;
    if (pushModal) { window.history.pushState({ taskModal: 1 }, '', next); modalHistRef.current = true; return; }
    // 창이 열려 있는 동안 고쳐 쓸 때는 그 표시를 지킨다(댓글·저장으로 주소를 다시 쓴다)
    if (push && next !== `${window.location.pathname}${window.location.search}`) window.history.pushState(null, '', next);
    else window.history.replaceState(modalState.isOpen ? window.history.state : null, '', next);
  }, [activeMenu, modalState, dashFilter]);

  // ── 화면을 바꾸면 스크롤 통을 맨 위로 ──────────────────────────────────────
  // 스크롤하는 상자는 아래 `main` 하나다(§6-2 — 뷰는 자기 안에서 스크롤하지 않는다).
  // 그 상자는 화면이 바뀌어도 **그대로 있어서** scrollTop이 남았다: 홈을 한참 내려 읽다가
  // '업무'를 누르면 대시보드가 중간부터 열렸다(사용자 지적 2026-09-07). 리액트가 뷰를
  // 새로 마운트해도(key={activeMenu}) 통은 같은 통이라 저절로 돌아오지 않는다.
  // `useLayoutEffect`인 이유: 그림이 나가기 전에 되돌려야 한 프레임 어긋난 자리가 안 보인다.
  // 비켜 주는 두 경우는 위에 적어 두었다 — 뒤로가기(popstate)와 성경으로 건너뛰기(openBible).
  const mainRef = useRef(null);
  useLayoutEffect(() => {
    if (keepScrollRef.current) { keepScrollRef.current = false; return; }
    const el = mainRef.current;
    if (el && el.scrollTop) el.scrollTop = 0;
  }, [activeMenu]);

  // 교회 화면 사이를 오갈 때만 방향이 있다 — 어느 쪽에서 들어오는지는 탭 차례가 정한다
  // (CHURCH_ORDER). 업무 축은 빈 문자열이라 지금 그대로 `.dc-screen` 하나로 들어온다.
  // 렌더 중에 계산하지만 **activeMenu가 바뀔 때만** 값을 갈므로 StrictMode의 두 번째
  // 렌더에서도 같은 답이 나온다(두 번째에는 menu === activeMenu라 아무 일도 안 한다).
  // again — 이 접속에서 이미 들어가 본 화면으로 돌아왔다(D4 빈도 사다리 · hooks/quickEnter.js · PITFALLS 72-a).
  const seenRef = useRef(null);
  if (!seenRef.current) seenRef.current = new Set([activeMenu]);
  const navRef = useRef({ menu: activeMenu, cls: '', again: false });
  if (navRef.current.menu !== activeMenu) {
    const from = CHURCH_ORDER.indexOf(navRef.current.menu);
    const to = CHURCH_ORDER.indexOf(activeMenu);
    const again = seenRef.current.has(activeMenu);
    seenRef.current.add(activeMenu);
    navRef.current = {
      menu: activeMenu,
      cls: (from >= 0 && to >= 0 && from !== to) ? `dc-nav ${to > from ? 'dc-nav-fwd' : 'dc-nav-back'}` : '',
      again,
    };
  }
  const navClass = navRef.current.cls;
  // 다시 온 화면은 등장을 짧게 · 순번 없이 — 화면이 선 순간(그림이 나가기 전)부터 잠깐 그 안의 등장만 고친다
  const screenRef = useRef(null);
  useLayoutEffect(() => (navRef.current.again ? quickEnter(screenRef.current) : undefined), [activeMenu]);

  if (cloudMode && loadError) return <CloudErrorScreen reason={loadError} onRetry={retryLoad} retrying={retrying} />;
  if (cloudMode && !cloudReady) return <CloudSplash />;

  return (
    // bg-canvas는 body가 이미 깔아준다 — 여기에 또 칠하면 -z-10 글로우가 가려진다
    // 높이는 `--app-vh`(위 useEffect가 재 온 **보이는 창**)이고, 없으면 예전대로 100dvh다
    <div className="relative top-[var(--vv-top,0px)] flex flex-col h-[var(--app-vh,100dvh)] text-fg font-sans overflow-hidden">
      {/* 배경 파스텔 글로우 (장식 전용 · 상호작용 차단 · 스크롤 고정)
          blur 필터 대신 radial-gradient — index.css의 .app-glow 참고 */}
      <div className={`pointer-events-none fixed inset-0 -z-10 app-glow${activeMenu === 'home' ? ' app-glow-tall' : ''}`} aria-hidden="true" />

      {/* CSS(hidden/md:hidden)로만 감추면 양쪽 내비가 동시에 '마운트'된다 →
          알림 종이 둘 다 살아서 같은 Supabase 실시간 채널
          (notifications:<userId>)에 두 번 붙는다. 그래서 폭에 맞는 쪽만 마운트한다. */}
      {isMobile ? (
        <MobileTopBar
          activeMenu={activeMenu} setActiveMenu={selectMenu}
          onSearchSelect={handleSearchSelect} onOpenTask={handleOpenTaskFromNotification} onOpenLink={handleOpenLink}
          onOpenProject={openProjectModal} onRenameProject={openRenameProject}
          onOpenProfile={openProfile} onOpenMembers={openMembers} cloudMode={cloudMode}
        />
      ) : (
        <TopNav
          activeMenu={activeMenu} setActiveMenu={selectMenu}
          onSearchSelect={handleSearchSelect} onOpenTask={handleOpenTaskFromNotification} onOpenLink={handleOpenLink}
          onOpenProfile={openProfile} onOpenMembers={openMembers} onOpenProject={openProjectModal}
          undo={controller.undo} redo={controller.redo} canUndo={canUndo} canRedo={canRedo} cloudMode={cloudMode}
        />
      )}

      {/* 화면을 꽉 쓴다 — 여백은 내용이 벽에 붙지 않을 만큼만.
          모바일 아래 여백 = 탭바 높이 + 홈 인디케이터(safe-area) + 숨 쉴 틈.
          고정값(pb-20)으로 두면 아이폰에서 마지막 카드가 탭바에 잘렸다 */}
      <main ref={mainRef} className="flex-1 overflow-auto px-3 pt-2.5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-4 md:pt-3.5 md:pb-3 relative">
        <ErrorBoundary>
          {/* key로 뷰 전환 시 리마운트 → 각 뷰의 등장 애니메이션 재생.
              h-full은 프로젝트 화면에만 — 보드/캘린더가 안에서 스크롤하려면 높이가
              확정돼야 한다. 나머지 화면에 h-full을 걸면 내용이 이 박스를 넘쳐
              흐르고, 넘친 부분에는 main의 padding-bottom이 적용되지 않아서
              마지막 줄이 하단 탭바에 가렸다(대시보드 '팀별 남은 업무', 팀 보드
              '참여 프로젝트'). */}
          <div key={activeMenu} ref={screenRef} className={`app-screen ${navClass} ${needsFullHeight ? 'h-full' : ''}`}>
          {activeMenu === 'dashboard' && <DashboardView onNavigate={setActiveMenu} onTaskClick={handleTaskClick} onStatusChange={handleStatusChange} filter={dashFilter} setFilter={setDashFilter} />}
          {activeMenu === 'schedule' && <ScheduleView onTaskClick={handleTaskClick} />}
          {activeMenu === 'members' && <Suspense fallback={<ScreenWait />}><MembersView isAdmin={isAdmin} isMaster={isMaster} /></Suspense>}
          {activeMenu === 'home' && <HomeView onNavigate={setActiveMenu} onTaskClick={handleTaskClick} onOpenLink={handleOpenLink} />}
          {activeMenu === 'worship' && <Suspense fallback={<ScreenWait />}><WorshipView onOpenBible={openBible} /></Suspense>}
          {activeMenu === 'word' && <Suspense fallback={<ScreenWait />}><WordView initialRef={wordRef} /></Suspense>}
          {activeMenu === 'groups' && <Suspense fallback={<ScreenWait />}><GroupsView /></Suspense>}
          {activeMenu === 'wiki' && <Suspense fallback={<ScreenWait />}><WikiView onTaskClick={handleTaskClick} onOpenLink={handleOpenLink} /></Suspense>}
          {activeMenu === "myTasks" && <MyTasksView onTaskClick={handleTaskClick} onStatusChange={handleStatusChange} onNavigate={setActiveMenu} />}
          {activeMenu.startsWith('team:') && <TeamView teamName={teamName} onTaskClick={handleTaskClick} onStatusChange={handleStatusChange} onNavigate={setActiveMenu} />}
          {isProjectScreen && (
             <ProjectView projectId={activeMenu} onNavigate={setActiveMenu} onTaskClick={handleTaskClick} onStatusChange={handleStatusChange} onReorder={controller.handleReorderTasks} onNewTask={handleNewTask} onRenameProject={openRenameProject} viewMode={projectViewMode} setViewMode={setProjectViewMode} />
          )}
          </div>
        </ErrorBoundary>
      </main>

      {isMobile && (
        <MobileTabBar
          activeMenu={activeMenu} setActiveMenu={selectMenu}
          onOpenProject={openProjectModal}
        />
      )}

      {/* data-task-modal: 뒤로가기가 새 업무 폼의 ✕를 찾는 자리(onPop) — 상자는 만들지 않는다(contents) */}
      {modalState.isOpen && (
        <div data-task-modal className="contents">
        <ErrorBoundary>
          <TaskModalShell
            task={modalState.task}
            onClose={closeTaskModal}
            // 칸마다 저장한다 — 창이 이전 카드(oldData = 스토어의 지금 카드)를 같이 넘겨서 바뀐 칸만 간다.
            // 새 업무(id 없음)를 만들면 창이 그 카드로 넘어가 곧바로 고칠 수 있다.
            onSave={(newData, oldData, opts) => {
              const isNew = !modalState.task.id;
              const saved = controller.handleSaveTask(newData, isNew ? null : (oldData || liveModalTask()), opts);
              if (isNew) setModalState({ isOpen: true, task: saved });
              return saved;
            }}
            onContentSession={controller.handleContentSession}
            onAddComment={(text, parentId = null) => { const updated = controller.handleAddComment(liveModalTask(), text, parentId); setModalState(prev => ({ ...prev, task: updated })); }}
            onUpdateComment={(commentId, newText) => { const updated = controller.handleUpdateComment(liveModalTask(), commentId, newText); setModalState(prev => ({ ...prev, task: updated })); }}
            onDeleteComment={(commentId) => { const updated = controller.handleDeleteComment(liveModalTask(), commentId); setModalState(prev => ({ ...prev, task: updated })); }}
            onFileActivity={(action) => { const updated = controller.handleFileActivity(liveModalTask(), action); setModalState(prev => ({ ...prev, task: updated })); }}
            onDelete={() => { controller.handleDeleteTask(modalState.task); closeTaskModal(); }}
          />
        </ErrorBoundary>
        </div>
      )}

      {isProfileModalOpen && <ProfileModal onClose={() => setIsProfileModalOpen(false)} onSave={(p) => controller.handleUpdateUser(p)} />}
      {/* 창 하나로 '새로 만들기'와 '이름 수정'을 겸한다 — renameTarget이 있으면 수정 */}
      {(isProjectModalOpen || renameTarget) && (
        <ProjectModal
          project={renameTarget}
          /* 보관하면 보고 있던 그 화면에서 나간다 — 안 그러면 방금 보관한 프로젝트가
             탭에 그대로 남아서 "보관함으로 들어갔다"는 것이 화면에 아무 데도 안 보인다
             (보관된 것을 열어 두면 탭에 끌어올리는 규칙 때문이다). 보관 해제는 그 반대라
             그 자리에 그대로 둔다 — 방금 되살린 것을 왜 떠나야 하는지 알 수 없다. */
          onArchive={(id, archived) => {
            controller.handleArchiveProject(id, archived);
            if (archived && activeMenu === id) setActiveMenu('dashboard');
          }}
          // 복제(사용자 승인 시안 2026-10-17)하면 새 프로젝트로 간다 — 탭 줄의 해도 따라간다(navParts.useTabYear)
          onDuplicate={(srcId, title, year) => {
            const newId = controller.handleDuplicateProject(srcId, title, year);
            if (newId) setActiveMenu(newId);
          }}
          onClose={() => { setIsProjectModalOpen(false); setRenameTarget(null); }}
          onSave={(title, year) => {
            if (renameTarget) { controller.handleRenameProject(renameTarget.id, title, year); setRenameTarget(null); }
            else { const newId = controller.handleAddProject(title, year); setActiveMenu(newId); setIsProjectModalOpen(false); }
          }}
        />
      )}
    </div>
  );
}
