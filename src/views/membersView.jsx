import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserCheck, UserX, ShieldCheck, Shield, Plus, Loader2, SquaresUnite, Ellipsis, QrCode } from 'lucide-react';
import { JoinQrModal } from '../components/joinQr.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { ConfirmPopover } from '../components/ConfirmPopover.jsx';
import { usePopover } from '../hooks/usePopover.js';
import { RosterPanel, RowSkeleton, rowDelay, ProfileLinkPanel } from '../components/roster.jsx';
import { FailLeft } from '../components/groupsParts.jsx';
import { BTN } from '../components/buttons.js';
import { showToast } from '../components/Toast.jsx';
import { failText, errorReason, objectParticle } from '../services/errorText.js';
import { agoLabel, visitOrder, isoTime, mergeActivitySeen } from '../utils.js';
import { usePresence, usePresenceLeft } from '../services/presence.js';
import { useMinuteTick } from '../hooks/useMinuteTick.js';
import { useEnterStagger } from '../hooks/useEnterStagger.js';
import { useStore } from '../store/workspaceStore.js';
import { selectMembers, selectActivityFeed } from '../store/selectors.js';
import * as cloud from '../services/cloud.js';
import { onProfilesChanged } from '../services/cloudSync.js';
import { isCloudEnabled, isMyUid, myUid } from '../services/supabaseClient.js';
import { useAuth } from '../services/auth.jsx';
import { readCache, writeCache, dropCache } from '../services/cache.js';
import { useLiveTick } from '../services/liveV2.js';
import * as roster from '../services/roster.js';
import { guestStore } from '../services/people.js';

import { Segmented } from '../components/segmented.jsx';
import { HandoverPanel } from '../components/handover.jsx';
import { useHandover, ensureHandoverDemo, TO_YEAR } from '../services/handoverStore.js';
import { graduatesOf } from '../services/handover.js';
// 게스트 모드의 계정 목록(roster.guestProfiles와 같은 칸) — 수락을 게스트 스위트가 눌러 볼 수 있게
// 그 칸에 승인 값을 적는다(클라우드에는 없는 길 · 아래 approve).
const guestAccounts = guestStore('church_roster_v1');

// ============================================================================
// 전역 '멤버' 화면 — 관리자만 (0022)
// ----------------------------------------------------------------------------
// 사용자가 "전역 화면 신설"로 정했다. 대시보드의 '가입한 사람' 목록(MembersModal)은
// **누가 있는지 보는 자리**로 그대로 두고, 여기는 **손을 대는 자리**다.
//
// 네 가지만 한다. 승인 대기 수락 · 환송해주기 · 다시 초대하기 · 관리자 지정·해제.
// (함께하는 사람 줄의 계정 합치기·환송해주기는 640부터 글자 버튼 둘, 폰은 '⋯' 메뉴 하나 — 아래 MemberMenu.)
// '환송해주기'는 접근만 끊는다(0022) — 지난 댓글·기록의 이름은 그대로 남는다.
// 환송한 사람은 '승인을 기다리는 사람'으로 **다시 올라오지 않는다**(0027):
// approved 하나로 둘을 겸했더니 방금 내보낸 사람을 다시 수락하라고 화면이 졸랐다.
// 계정을 지우는 길은 두지 않았다 — 프로필 행을 지워도 다시 로그인하면 되살아나고
// (auth.users가 남는다), 계정을 지우려면 뭔가 쓴 적 있는 사람은 DB가 막는다.
//
// 관리자 지정은 **가입자 목록에서 고른다**. 예전에는 이메일을 타이핑해야 했는데
// (관리자 원본이 `admins.email`이고 profiles에 이메일이 없었다), 0028이
// `profiles.email`을 채워서 얼굴·이름으로 고를 수 있게 됐다. 지정·해제 버튼은
// **마스터에게만 보인다** — DB도 막는다(0029). 화면만 감추는 상태를 만들지 않는다.
//
// ── v2에서 붙은 '청년 명단' 탭 (docs/V2.md 결정 1·13 · 권한 표: 마스터 + 관리자) ──
// 청년 ~50명은 대부분 계정이 없다. 그래서 사람의 축이 둘이다 —
//   **가입자**(profiles)   = 워크스페이스에 가입한 사람. 위의 네 가지가 그대로다.
//   **청년 명단**(people)  = 청년부 전체. 출석·순 편성이 이 축을 쓴다.
// 둘을 잇는 열쇠가 `people.profile_id`이고, **관리자가 눈으로 골라** 연결한다.
// 이름이 같아도 자동으로 연결하지 않는다(§6-26).
// (탭 이름은 사용자가 정했다 — 2026-09-05 '계정' → '가입자' · '명단' → '청년 명단'.)
//
// 명단 쪽 통신은 전부 여기서 하고(services/roster.js), 화면은 props만 받는
// components/roster.jsx가 그린다 — 게스트 스위트가 가짜 명단으로 눌러 볼 수 있게.
// 게스트 모드에는 클라우드가 없으므로 계정 목록도 roster.guestProfiles()로 떨어진다
// (예전에는 여기서 던져서 콘솔 오류와 토스트가 같이 났다).
//
// **명단 한 벌은 캐시를 먼저 그린다**(services/cache.js — 홈·예배·말씀과 같은 방식).
// 예전에는 탭을 누를 때마다 `setBook(null)`로 되돌려 네 번의 왕복을 기다리는 동안
// 스켈레톤이 다시 떴다(사용자 지적 2026-09-05 — "명단이 계속 스켈레톤으로 나온다").
// 지금은 두 번째 진입·연도 되돌리기에서 지난 값이 바로 그려지고 새 값이 뒤에서 온다.
// ============================================================================

const TABS = [['account', '가입자'], ['roster', '청년 명단']];
// 인수인계(0109 · components/handover.jsx) — 마스터만(handover_plans·handovers의 RLS도 마스터 · 게스트 시연은 게스트 마스터)
const HANDOVER_TAB = ['handover', '인수인계'];
ensureHandoverDemo();
const THIS_YEAR = new Date().getFullYear();
// 직분(people_roles)과 순 편성(groups)은 연도별이다. 고를 수 있는 해는 명단이 시작된
// 2026부터 **내년까지**이고 적어도 2028까지다(사용자 지시 2026-09-05 — 2026·2027·2028).
// 해가 바뀌어도 지난해 직분을 볼 수 있게 앞을 자르지 않는다(2026-12-31). 2026보다 앞선 해는
// 두지 않는다 — 그 해에는 아무 줄도 없어서 빈 화면이 거짓말처럼 읽힌다(0035·0037).
const ROSTER_FIRST_YEAR = 2026;
const YEARS = Array.from({ length: Math.max(2028, THIS_YEAR + 1) - ROSTER_FIRST_YEAR + 1 }, (_, i) => ROSTER_FIRST_YEAR + i);
const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'ko');

const Section = ({ title, count, children, hint }) => (
  <section className="mb-7">
    <div className="flex items-center gap-2 mb-2.5">
      <h3 className="text-[13px] font-bold text-fg">{title}</h3>
      {count != null && <span className="text-[11px] text-fg-muted tabular-nums">{count}명</span>}
      <span className="flex-1 h-px" style={{ background: 'var(--app-line)' }} />
    </div>
    {hint && <p className="text-[11px] text-fg-muted mb-2.5 leading-relaxed">{hint}</p>}
    {children}
  </section>
);

// 가입자 한 줄. **화면 함수 밖에 둔다** — 안에서 만들면 렌더마다 새 컴포넌트 타입이라
// 리액트가 줄을 통째로 떼었다 다시 붙이고, `.dc-row` 등장 모션이 그때마다 처음부터 돈다.
// 이 화면은 useMinuteTick으로 1분마다 다시 그리므로 목록이 1분마다 한 번씩 떠올랐다.
//
// 접속 표시는 대시보드 '가입한 사람' 목록(MembersModal)과 같은 모양이다 — 아바타
// 귀퉁이의 초록 원 + '접속 중'. 지금 보고 있는 사람에게 '1초 전 다녀감'이 뜨면
// 어색하다(사용자 지적). 방문 기록이 없으면 '다녀감' 줄을 아예 안 그린다 — 그 사람의
// 가장 최근 시각은 가입 시각이고(대시보드 목록이 lastVisitOf로 그것을 쓴다), 이 화면은
// 그 값을 이미 왼쪽의 'N분 전 가입'으로 보여주고 있다. 같은 값을 두 번 적지 않는다.
// `below` — 줄 아래에 펴지는 판(계정 합치기의 고르는 목록). 줄 안에 넣으면 아바타·이름과
// 같은 가로 흐름에 끼어 이름이 짜부라진다.
// `chip` — 이름 옆에 붙는 것('명단 미연결' 칩). 이름이 길면 이름이 줄고 칩은 남는다.
function MemberRow({ row, action, delay = 0, isOnline = false, at = '', below = null, chip = null }) {
  return (
    <div className="dc-row py-2.5"
      style={{ borderBottom: '1px solid var(--app-line)', animationDelay: `${delay}ms` }}>
    <div className="flex items-center gap-2.5">
      <span className="relative shrink-0 inline-flex">
        <Avatar name={row.display_name} url={row.avatar_url} className="flex w-8 h-8 text-[13px]" />
        {isOnline && (
          <span aria-hidden className="absolute -bottom-px -right-px w-2.5 h-2.5 rounded-full"
            style={{ background: 'var(--app-tag-green-fg)', boxShadow: '0 0 0 2px var(--app-surface)' }} />
        )}
      </span>
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-fg truncate">{row.display_name || '이름 미입력'}</span>
          {chip}
        </p>
        <p className="text-[10.5px] truncate" style={{ color: isOnline ? 'var(--app-tag-green-fg)' : 'var(--app-ink-muted)' }}>
          {[row.created_at && `${agoLabel(row.created_at)} 가입`,
            isOnline ? '접속 중' : (at && `${agoLabel(at)} 다녀감`)].filter(Boolean).join(' · ')}
        </p>
      </div>
      {action}
    </div>
    {below}
    </div>
  );
}

// ── 폰(640 미만)의 '⋯' 메뉴 — 계정 합치기 · 환송해주기 (시안 Members.dc · 사용자 승인 2026-10-14) ─────
// 344px에서 글자 버튼 둘이 줄 절반을 먹어 '다녀감'이 잘렸다. 640부터는 지금처럼 두 버튼이 글자째 선다.
// 판은 앱의 다른 메뉴(프로필·프로젝트 더보기)와 같은 껍데기다(usePopover — 같은 등장 모션 · body 포털 ·
// 화면 안에 가둠 · 바깥 누름/Esc로 닫힘). 메뉴답게 초점을 다룬다: 열리면 첫 줄로 · ↑↓·Home·End로 오가고 ·
// Esc·Tab·고르기로 닫히면 '⋯'로 돌아온다. '환송해주기'는 메뉴를 닫고 **같은 '⋯' 자리에서** 확인 판을 연다
// (ConfirmPopover를 밖에서 여닫기 — 메뉴 안에 확인 판을 두면 바깥 누름 판정이 메뉴를 먼저 닫아 확정 누름이 사라진다 · PITFALLS 52-a).
// 환송은 메뉴 안에서도 빨간 글씨다(잘못 누르기 어렵게).
// 아이콘: 계정 합치기는 lucide `SquaresUnite`(두 칸이 한 윤곽으로 합쳐진 꼴) — 예전 `Merge`(갈래 화살표)는
// 13px에서 위로 가는 화살표로 읽혔다. '합친 계정' 구역의 표시도 같은 그림이다.
const MENU_W = 168;
function MemberMenu({ name, canMerge, busy = false, onMerge, farewellMessage, onFarewell }) {
  const pop = usePopover(MENU_W, canMerge ? 90 : 50, { gap: 8, measure: true });
  const [confirm, setConfirm] = useState(false);
  const listRef = useRef(null);
  const btn = () => pop.btnRef.current?.querySelector('button');
  const back = () => btn()?.focus({ preventScroll: true });
  // 열리면 첫 줄로 초점 — 손가락으로 연 사람에게는 테두리가 서지 않는다(focus-visible)
  useEffect(() => {
    if (!pop.open) return undefined;
    const raf = requestAnimationFrame(() => listRef.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [pop.open]);
  const choose = (fn) => () => { pop.close(); fn(); };
  const onKey = (e) => {
    const items = [...(listRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    const at = items.indexOf(document.activeElement);
    const go = (i) => { e.preventDefault(); items[(i + items.length) % items.length]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') back();   // 닫기는 usePopover(useDismiss)가 한다
    else if (e.key === 'Tab') { e.preventDefault(); pop.close(); back(); }
  };
  const item = 'members-menu-item w-full h-10 flex items-center gap-[9px] px-2.5 rounded-[7px] text-[13.5px] text-left outline-none transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover disabled:opacity-40';
  return (
    <span ref={pop.rootRef} className="members-more-wrap sm:hidden inline-flex shrink-0">
      <ConfirmPopover open={confirm} onOpenChange={(v) => { setConfirm(v); if (!v) back(); }}
        message={farewellMessage} onConfirm={onFarewell}>
        <span ref={pop.btnRef} className="inline-flex">
          <button type="button" disabled={busy} aria-label={`${name} 더 보기`} aria-haspopup="menu" aria-expanded={pop.open}
            onClick={() => { setConfirm(false); pop.toggle(); }}
            className={`members-more w-9 h-9 -my-1 inline-flex items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40 ${
              pop.open || confirm ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:bg-surface-hover hover:text-fg'}`}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Ellipsis size={18} />}
          </button>
        </span>
      </ConfirmPopover>
      {pop.panel('members-menu z-[90] bg-surface border border-line rounded-lg shadow-elevated p-1', (
        <div ref={listRef} role="menu" aria-label={`${name} 더 보기`} onKeyDown={onKey}>
          {canMerge && (
            <button type="button" role="menuitem" tabIndex={-1} onClick={choose(() => { onMerge(); back(); })}
              className={`members-menu-merge ${item} text-fg-secondary`}>
              <SquaresUnite size={16} className="shrink-0 text-fg-muted" /> 계정 합치기
            </button>
          )}
          <button type="button" role="menuitem" tabIndex={-1} onClick={choose(() => setConfirm(true))}
            className={`members-menu-farewell ${item} text-tag-red-fg`}>
            <UserX size={16} className="shrink-0" /> 환송해주기
          </button>
        </div>
      ))}
    </span>
  );
}

export function MembersView({ isAdmin, isMaster, onNavigate }) {
  const [tab, setTab] = useState('account');
  const [joinQr, setJoinQr] = useState(false);   // 가입 QR(components/joinQr.jsx)
  const hv = useHandover();
  const [rows, setRows] = useState(null);       // null = 아직 받는 중(또는 못 받음 — rowsError)
  // 가입자 목록을 못 받았다(D2) — 이 목록은 캐시가 없어서 실패하면 언제나 첫 읽기다. 빈 목록을
  // 앉히지 않고 그 자리에 실패 두 줄 + '다시 시도'가 선다(토스트는 띄우지 않는다 — 한 번만 말한다).
  const [rowsError, setRowsError] = useState(null);
  // 명단을 '다시 시도'로 다시 읽을 때 올리는 숫자 — 명단 읽기 effect의 deps에 얹는다
  const [bookRetry, setBookRetry] = useState(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [admins, setAdmins] = useState(null);
  const [busy, setBusy] = useState({});         // { profileId|email|personId|'add': true }
  const [pickOpen, setPickOpen] = useState(false);   // 관리자로 지정할 사람 고르기
  const [year, setYear] = useState(THIS_YEAR);
  // 명단 한 벌. **어느 해의 것인지 같이 들고 있는다** — 연도를 바꾼 첫 프레임에 지난 해의
  // 값이 스치지 않게(§6의 캐시 훅 한 프레임 함정과 같은 이유. groupsParts.useSettled).
  const [book, setBook] = useState(null);       // { key, data } | null
  const online = usePresence();
  // **내 줄에는 환송해주기·계정 합치기가 없다**(사용자 결정 2026-10-14 — 의도한 것이 아니었다). 나를
  // 내보내거나 남의 계정을 내 줄로 끌어오는 버튼이 내 줄에 서 있었다. '나'는 앱 다른 자리와 같은 규칙이다 —
  // 세션 uid와 남긴 계정 id(0061 effective_uid) **둘 다**(supabaseClient.isMyUid · 0063). 합친 계정으로
  // 들어오면 세션 uid는 '합친 계정' 구역의 옛 줄이고, 함께하는 사람의 내 줄은 남긴 계정 id다.
  // 남긴 계정 id는 한 번 물어 둔 값이라(알림 종이 앱이 뜰 때 묻는다) 여기서도 물어 두고 다시 그린다.
  const sessionUid = useAuth().session?.user?.id || '';
  const [, setMeKnown] = useState(0);
  useEffect(() => {
    let alive = true;
    if (isCloudEnabled()) myUid().then(() => { if (alive) setMeKnown(n => n + 1); }).catch(() => {});
    return () => { alive = false; };
  }, [sessionUid]);
  const isMe = (id) => isMyUid(id, sessionUid);
  // 줄마다 'N분 전 가입 · N분 전 다녀감'이 있다 — 이 화면을 열어 두면 그 글자가 굳는다
  useMinuteTick(tab === 'account' ? 10000 : 60000);   // 초 단위 '다녀감'은 가입자 탭에만 있다 — 명단 탭까지 10초로 그리지 않는다
  // 줄 등장은 앱의 관례대로 `.dc-row` + 순번 지연이고 **첫 마운트에만** 준다
  // (useEnterStagger 주석 — 수락·환송으로 줄이 구역을 옮길 때 그 줄만 뒤늦게 나타나면
  //  "순서"가 아니라 지각으로 읽힌다). 지연 상한도 둔다 — 가입자가 쉰 명이면 아래쪽이
  //  1.5초 뒤에 뜬다(rowDelay는 명단 탭과 한 벌 · components/roster.jsx).
  const stagger = useEnterStagger();
  // **'다녀감'은 대시보드와 같은 값이어야 한다**(사용자 지적 2026-09-05 — 두 화면의
  // 싱크). 이 화면의 목록(cloud.listMembersAdmin)은 열 때 한 번 받는 스냅샷이라 그대로
  // 두면 그 시각이 굳고, 위의 useMinuteTick이 굳은 값을 늙히기까지 해서 열어 둔 만큼
  // 대시보드와 벌어졌다. 스토어의 members는 profiles 실시간을 타므로(§6-21의 profiles
  // 라우팅) 거기서 **다녀간 시각만** 겹쳐 쓴다 — 같은 값·같은 경로다.
  // 목록 자체를 스토어로 갈지 않는 이유: 이 화면은 승인 대기·환송한 사람과 이메일까지
  // 다루는데 스토어의 members는 그들을 걸러 낸다(0027).
  // **활동까지 같이 본다**(2026-09-06 · 사용자 지적 "1분 전 수정 · 4분 전 다녀감").
  // 대시보드 사람 칸과 **같은 함수**(utils.mergeActivitySeen)를 지나야 두 화면이 같이 움직인다.
  const storeMembersRaw = useStore(selectMembers);
  const feed = useStore(selectActivityFeed);
  const left = usePresenceLeft();
  const storeMembers = useMemo(() => mergeActivitySeen(storeMembersRaw, feed, left), [storeMembersRaw, feed, left]);
  const seenById = useMemo(
    () => new Map(storeMembers.map(m => [m.id, m.lastSeenAt || ''])), [storeMembers]);
  // 둘 중 나중 것. 스토어를 항상 믿지 않는 이유는 업무 창을 편집하는 동안 전체 재조회가
  // 보류될 수 있어서다(App). 두 값 다 isoTime을 지나 같은 모양이라 글자 비교로 된다.
  const seenAt = (row) => {
    const live = seenById.get(row.id) || '';
    const mine = isoTime(row.last_seen_at);
    return live > mine ? live : mine;
  };

  const load = useCallback(async () => {
    setRowsError(null);
    // 게스트 모드에는 클라우드가 없다 — 던지게 두면 화면을 열 때마다 콘솔 오류다
    if (!isCloudEnabled()) { setRows(roster.guestProfiles()); setAdmins([]); return; }
    try {
      const [ms, as] = await Promise.all([cloud.listMembersAdmin(), cloud.listAdmins()]);
      setRows(ms);
      setAdmins(as);   // [{ email, is_master }]
    } catch (e) {
      console.error('[cloud] 멤버 목록 실패:', e);
      // 받아 둔 목록이 있으면(이 화면에서 다시 읽은 경우) 그대로 두고 토스트로 말한다
      if (rowsRef.current) showToast(failText('멤버 목록을 받지 못했어요', e));
      else setRowsError(e);
      setAdmins(prev => prev || []);
    }
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);
  // 누가 가입하거나 다른 관리자가 수락·환송하면 다시 받는다(박동은 오지 않는다 · cloudSync) — 한 박자 모아서
  useEffect(() => {
    if (!isAdmin || !isCloudEnabled()) return undefined;
    let t = 0;
    const off = onProfilesChanged(() => { clearTimeout(t); t = setTimeout(load, 400); });
    return () => { clearTimeout(t); off(); };
  }, [isAdmin, load]);

  // 명단은 **가입자 탭에서도** 받는다(2026-09-25) — 가입을 수락한 자리에서 명단과 잇고, 아직 명단에
  // 이어지지 않은 사람 이름 옆에 '명단 미연결' 칩을 세우려면 누가 이어져 있는지 알아야 한다(아래 잇기 판).
  // 예전에는 '청년 명단' 탭을 열 때만 받았다. 캐시(roster:<해>)를 먼저 그리므로 두 탭이 한 벌을 나눠 쓴다.
  // 연도를 바꾸면 그 해의 직분·순 편성을 다시 받는다.
  //
  // **캐시가 있으면 그것이 첫 화면이다.** readCache는 render에서 읽는다(effect는 그림을
  // 그린 뒤에 돌아서, effect에서 채우면 매 진입마다 스켈레톤이 한 프레임 스친다).
  // 남이 명단·직분·순 편성을 고치면 신호가 온다(0049 · services/liveV2.js). 여기는
  // useCached가 아니라 effect가 읽으므로 **숫자 하나**를 받아 deps에 얹는다.
  const rosterTick = useLiveTick('roster');
  const bookKey = `roster:${year}`;
  const shownBook = book?.key === bookKey ? book.data : readCache(bookKey);
  // 그 해 명단을 못 받았고 캐시도 없다(D2) — 빈 명단이 아니라 실패 자리다
  const bookError = book?.key === bookKey && !shownBook ? book.error : null;
  // 명단을 고치면 **명단을 읽는 다른 화면의 캐시도 비운다**(2026-09-06). 사람·직분·순
  // 편성은 여기서만 고치는데, 모임(groups:*)과 예배 상세(worship:svc:* — 출석 명단)는
  // 그 값을 각자 캐시해 두고 있다. 안 비우면 순장을 바꾸거나 새 청년을 넣은 뒤 예배·모임
  // 화면이 **다음 진입에서 옛 명단을 먼저** 그린다(그 자리에서 출석을 체크하면 사라진
  // 사람이 서 있다). 여기서는 비우기만 한다 — 그 화면들이 열릴 때 스스로 다시 읽는다.
  const putBook = (data) => {
    writeCache(bookKey, data);
    setBook({ key: bookKey, data });
    dropCache('groups'); dropCache('worship:svc'); dropCache('home');
  };

  useEffect(() => {
    if (!isAdmin) return undefined;
    const key = `roster:${year}`;
    let alive = true;
    (async () => {
      try {
        const data = await roster.loadRoster(year);
        const next = { ...data, people: [...data.people].sort(byName) };
        // 캐시는 끊긴 뒤에도 채운다 — 받아 온 값은 여전히 그 해의 값이다
        writeCache(key, next);
        if (alive) setBook({ key, data: next });
      } catch (e) {
        console.error('[roster] 명단 조회 실패:', e);
        if (!alive) return;
        // 캐시가 있으면 지난 값이 그대로 서 있다 — 토스트로 한 번 말한다. 캐시도 없으면
        // 빈 명단을 앉히지 않고(그러면 '청년 명단이 아직 비어 있어요'가 선다) 실패 자리를
        // 세운다(D2 · 그때는 토스트 없이 그 자리가 말한다). 캐시를 덮으면 지난 값이 사라진다.
        if (readCache(key) === undefined) setBook({ key, data: null, error: e });
        else showToast(failText('명단을 받지 못했어요', e));
      }
    })();
    return () => { alive = false; };
  }, [isAdmin, year, rosterTick, bookRetry]);

  if (!isAdmin) {
    return (
      <div className="dc-screen max-w-3xl mx-auto py-16 text-center">
        <p className="text-[13px] text-fg-muted">관리자만 볼 수 있는 화면이에요.</p>
      </div>
    );
  }

  const mark = (key, on) => setBusy(prev => ({ ...prev, [key]: on }));

  // withLink: 승인 대기에서 수락했을 때만 잇기 판을 편다('다시 초대하기'는 이미 명단에 있던 사람이다)
  const approve = async (row, next, withLink = false) => {
    mark(row.id, true);
    try {
      if (isCloudEnabled()) await cloud.setApproved(row.id, next);
      else {
        guestAccounts.set('profiles', guestAccounts.rows('profiles').map(r => (r.id === row.id
          ? { ...r, approved: next, removed_at: next ? null : new Date().toISOString() } : r)));
      }
      // removed_at도 같이 바꾼다 — 안 그러면 환송한 사람이 어느 구역에도 안 남는다
      setRows(prev => prev.map(r => (r.id === row.id
        ? { ...r, approved: next, removed_at: next ? null : new Date().toISOString() }
        : r)));
      showToast(next ? `${row.display_name || '이 분'}을 수락했어요` : `${row.display_name || '이 분'}을 환송했어요`);
      if (next && withLink) { setJustAccepted(prev => ({ ...prev, [row.id]: true })); setLinkFor(row.id); }
      // 수락된 사람에게 알림 한 건(0076 · 문구는 notifyText SYSTEM_TEXT). 대기 화면은 그쪽
      // auth.jsx가 승인을 지켜보다 저절로 넘기고, 이 알림은 들어온 뒤 종에 남는다.
      // actor_name은 not null이라 싣지만 DB가 내 표시 이름으로 덮는다(0071).
      // 실패해도 수락은 이미 끝났다 — 콘솔에만 남긴다(0076 전에는 체크 제약에 걸린다).
      if (next) {
        cloud.insertNotifications([row.id], { kind: 'approved', actorName: '관리자' })
          .catch(err => console.warn('[cloud] 승인 알림 실패:', err));
      }
    } catch (e) {
      console.error('[cloud] 승인 변경 실패:', e);
      showToast(failText(next ? '수락하지 못했어요' : '환송하지 못했어요', e));
    } finally { mark(row.id, false); }
  };

  // 이메일을 손으로 치지 않고 **가입한 사람 목록에서 고른다**(0028에서 profiles.email을
  // 두면서 가능해졌다). "어차피 노준석이잖아" — 사람으로 다루는 것이 맞다.
  const addAdmin = async (person) => {
    const email = (person.email || '').trim().toLowerCase();
    if (!email) { showToast('이 분은 로그인 이메일이 없어서 관리자로 지정할 수 없어요'); return; }
    mark(email, true);
    try {
      await cloud.addAdmin(email);
      setAdmins(prev => [...prev, { email, is_master: false }].sort((a, b) => a.email.localeCompare(b.email)));
      setPickOpen(false);
      showToast(`${person.display_name || email}님을 관리자로 지정했어요`);
    } catch (e) {
      console.error('[cloud] 관리자 지정 실패:', e);
      showToast(failText('관리자로 지정하지 못했어요', e));
    } finally { mark(email, false); }
  };

  // ── 계정 합치기 (0059 · 마스터만) ─────────────────────────────────────────
  // 한 사람이 구글·카카오·네이버로 여럿 들어온 경우다(사용자 요청 2026-09-09 —
  // "한 사람이 여러 계정으로 들어오는 경우, 통합을 시켜야 함"). 라이브에 실제로 문진혁
  // 청년이 셋, 임재훈 청년이 둘이었다.
  //
  // **남길 계정을 먼저 고르고 합칠 계정을 고른다.** 남길 쪽은 보통 **명단에 연결된**
  // 계정이다 — 거기에 순 소속·출석·직분이 매달려 있고, 연결되지 않은 계정으로 로그인하면
  // my_person_id()가 null이라 자격이 통째로 사라진다(0035).
  // 되돌릴 수 없으므로 ConfirmPopover로 한 번 묻는다.
  const [mergeFor, setMergeFor] = useState('');   // 남길 계정 id (팝업이 열린 줄)
  // ── 수락하며 명단 잇기 (사용자 결정 2026-09-25 · 목업 mockup-traces 7 권장안) ─────────────
  // 수락하면 그 줄은 **자리를 지키고** 버튼 자리에 '수락됨'이 서며, 줄 아래로 '청년 명단과 잇기' 판이
  // 펴진다(ProfileLinkPanel). 판을 닫을 때(잇거나 '닫기') 그 줄이 '함께하는 사람'으로 내려간다 — 누른 줄이
  // 손가락 밑에서 사라지지 않게. 미룬 사람은 '함께하는 사람' 이름 옆 '명단 미연결' 칩이 같은 판을 다시 편다.
  // 자동으로 잇지 않는다(§6-26) — 이름이 같아도 미리 골라 두지 않는다.
  const [justAccepted, setJustAccepted] = useState({});   // { [계정 id]: true } — 판이 닫힐 때까지 위 구역에
  const [linkFor, setLinkFor] = useState('');              // 잇기 판이 열린 계정 id
  const closeLink = () => { setLinkFor(''); setJustAccepted({}); };
  // 합칠 계정 고르는 판 여닫기 — 글자 버튼(640부터)과 '⋯' 메뉴(폰)가 같은 것을 부른다
  const toggleMerge = (id) => { setLinkFor(''); setMergeFor(v => (v === id ? '' : id)); };
  const farewellMessage = (row) => `${row.display_name || '이 분'}을 환송할까요? 지난 댓글·기록은 그대로 남아요.`;
  const mergeInto = async (keep, drop) => {
    mark(keep.id, true);
    try {
      await cloud.mergeProfiles(keep.id, drop.id);
      // 합친 계정은 환송 처리된다 — 목록에서 그 줄을 그쪽으로 옮긴다(다시 받지 않는다)
      setRows(prev => prev.map(r => (r.id === drop.id
        ? { ...r, approved: false, removed_at: new Date().toISOString(), merged_into: keep.id }
        : r)));
      setMergeFor('');
      showToast(`${drop.display_name || '그 계정'}을 ${keep.display_name || '이 계정'}으로 합쳤어요`);
    } catch (e) {
      console.error('[cloud] 계정 합치기 실패:', e);
      showToast(failText('계정을 합치지 못했어요', e));
    } finally { mark(keep.id, false); }
  };

  const dropAdmin = async (email) => {
    mark(email, true);
    try {
      await cloud.removeAdmin(email);
      setAdmins(prev => prev.filter(a => a.email !== email));
      showToast('관리자에서 해제했어요');
    } catch (e) {
      console.error('[cloud] 관리자 해제 실패:', e);
      showToast(failText('관리자에서 해제하지 못했어요', e));
    } finally { mark(email, false); }
  };

  // ── 명단 ──────────────────────────────────────────────────────────────────
  // 쓰기가 성공하면 그 줄만 갈아 끼운다(목록을 통째로 다시 받지 않는다 — 가입자 쪽
  // approve와 같은 방식). 막히면 화면은 그대로 두고 토스트만 낸다 — RLS가 진실이다.
  // **고친 값이 곧 다음 진입의 첫 화면이다** — 화면과 캐시를 같이 갈아 끼운다.
  // 비우고 다시 받지 않는 이유: 왕복 네 번을 다시 물면 방금 고친 줄이 한 번 깜빡인다.
  const editBook = (fn) => {
    const base = shownBook;
    if (!base) return;
    putBook(fn(base));
  };
  const patchPerson = (id, patch) => editBook(prev => ({
    ...prev, people: prev.people.map(p => (p.id === id ? { ...p, ...patch } : p)),
  }));

  // 한 벌로 쓰는 쓰기 껍데기 — busy 표시 · 성공 토스트 · 실패 토스트가 전부 같다
  const write = async (key, run, done, whatFailed) => {
    mark(key, true);
    try {
      const out = await run();
      done(out);
      return true;
    } catch (e) {
      console.error(`[roster] ${whatFailed}:`, e);
      showToast(failText(whatFailed, e));
      return false;
    } finally { mark(key, false); }
  };

  const rosterOn = {
    year: setYear,
    add: (row) => write('add', () => roster.addPerson(row), (made) => {
      editBook(prev => ({ ...prev, people: [...prev.people, made].sort(byName) }));
      showToast(`${made.name}${objectParticle(made.name)} 청년 명단에 올렸어요`);
    }, '청년 명단에 올리지 못했어요'),

    // 겹침은 올해 팀장 줄만 본다 — 다음 해 팀장은 지금 그 팀 팀원이어도 된다(1월 1일 적용이 뺀다 · handover.seatYearApplies)
    save: (p, patch) => write(p.id, () => roster.updatePerson(p.id, patch, {
      ledTeam: year !== THIS_YEAR ? null : (shownBook?.roles || []).find(r => r.person_id === p.id && r.role === roster.TEAM_LEAD)?.team || null,
    }), () => {
      patchPerson(p.id, patch);
      showToast(`${patch.name || p.name} 정보를 저장했어요`);
    }, '저장하지 못했어요'),

    remove: (p, next) => write(p.id, () => roster.setRemoved(p.id, next), () => {
      patchPerson(p.id, { removed_at: next ? new Date().toISOString() : null });
      showToast(next
        ? `${p.name}${objectParticle(p.name)} 환송했어요`
        : `${p.name}${objectParticle(p.name)} 청년 명단으로 되돌렸어요`);
    }, next ? '환송하지 못했어요' : '되돌리지 못했어요'),

    // 스티커·QR 출석으로 스스로 등록된 '확인 전' 사람(0128) — 마스터만 버튼이 보인다(RosterPanel canConfirm)
    confirm: (p) => write(p.id, () => roster.confirmPending(p.id), () => {
      patchPerson(p.id, { pending_via: null });
      showToast(`${p.name}${objectParticle(p.name)} 새가족으로 확인했어요`);
    }, '확인하지 못했어요'),
    merge: (p, into) => write(p.id, () => roster.mergePending(p.id, into.id), () => {
      editBook(prev => ({ ...prev, people: prev.people.filter(x => x.id !== p.id),
        groupMembers: (prev.groupMembers || []).filter(m => m.person_id !== p.id) }));
      showToast(`${p.name}${objectParticle(p.name)} ${into.name}에게 합쳤어요`);
    }, '합치지 못했어요'),

    link: (p, profileId) => write(p.id, () => roster.linkProfile(p.id, profileId), () => {
      patchPerson(p.id, { profile_id: profileId || null });
      showToast(profileId ? '계정을 연결했어요' : '계정 연결을 해제했어요');
    }, profileId ? '계정을 연결하지 못했어요' : '계정 연결을 해제하지 못했어요'),

    // 성별은 호칭('형제'·'자매')이 보는 칸이다(0064). 끄면 null이고 그동안은 '청년'이다 —
    // 그래서 토스트도 '해제'가 아니라 비웠다고 말한다. 캐시 비우기는 putBook이 한다:
    // 예배 상세(호칭이 붙는 자리)가 옛 명단을 들고 있으면 바꾼 호칭이 안 보인다(위 주석).
    gender: (p, next) => write(p.id, () => roster.setGender(p.id, next), () => {
      patchPerson(p.id, { gender: next });
      showToast(next ? `${p.name} ${roster.GENDER_LABEL[next]}로 저장했어요` : `${p.name} 성별을 비웠어요`);
    }, next ? '성별을 저장하지 못했어요' : '성별을 비우지 못했어요'),

    pastor: (p, next) => write(p.id, () => roster.setPastor(p.id, next), () => {
      patchPerson(p.id, { is_pastor: next });
      showToast(next ? `${p.name} 교역자로 지정했어요` : '교역자 지정을 해제했어요');
    }, next ? '교역자로 지정하지 못했어요' : '교역자 지정을 해제하지 못했어요'),

    role: (p, role, next) => write(p.id, () => roster.setYearRole(p.id, year, role, next), () => {
      const label = roster.roleName(role, year);
      editBook(prev => ({
        ...prev,
        roles: next
          ? [...prev.roles, { person_id: p.id, year, role }]
          : prev.roles.filter(r => !(r.person_id === p.id && r.year === year && r.role === role)),
      }));
      // '으로/로' — 받침이 없거나 ㄹ이면 '로'('비전 메이커로' · '총무로' — 예전에는 늘 '으로'였다)
      const tail = (label.charCodeAt(label.length - 1) - 0xac00) % 28;
      showToast(next ? `${year}년 ${label}${tail > 0 && tail !== 8 ? '으로' : '로'} 지정했어요` : `${year}년 ${label} 지정을 해제했어요`);
    }, next ? '직분을 지정하지 못했어요' : '직분 지정을 해제하지 못했어요'),

    // 팀장(0107) — 한 사람이 그 해 한 팀. team이 null이면 푼다 · 같은 팀 소속이면 막힌다(화면·저장·DB)
    teamLead: (p, team) => write(p.id, () => roster.setTeamLead(p.id, year, team, p.teams || []), () => {
      editBook(prev => ({
        ...prev,
        roles: [...prev.roles.filter(r => !(r.person_id === p.id && r.year === year && r.role === roster.TEAM_LEAD)),
          ...(team ? [{ person_id: p.id, year, role: roster.TEAM_LEAD, team }] : [])],
      }));
      showToast(team ? `${year}년 ${roster.teamLeadPhrase(team)}으로 지정했어요` : `${year}년 팀장 지정을 해제했어요`);
    }, team ? '팀장으로 지정하지 못했어요' : '팀장 지정을 해제하지 못했어요'),
  };

  // 가입자 → 명단 사람 잇기. 명단 탭의 '계정 연결'(rosterOn.link)과 같은 쓰기·같은 토스트다.
  const linkAccount = (account, person) => write(person.id, () => roster.linkProfile(person.id, account.id), () => {
    patchPerson(person.id, { profile_id: account.id });
    showToast('계정을 연결했어요');
    closeLink();
  }, '계정을 연결하지 못했어요');
  const people = shownBook?.people || null;
  // 그 해 졸업 표시 — 한국 나이 31세 자동 목록(people.birth_year) · 다음 해는 인수인계에서 확정한 사람(계획을 읽었을 때)
  const graduates = people
    ? new Set(year === TO_YEAR && hv.grads ? hv.grads : graduatesOf(people, year).map(p => p.id)) : null;
  const tabs = isMaster ? [...TABS, HANDOVER_TAB] : TABS;
  const linkedIds = new Set((people || []).map(p => p.profile_id).filter(Boolean));
  const linkPanel = (row) => (
    <ProfileLinkPanel account={row} people={people || []} ready={!!people}
      busy={Object.values(busy).some(Boolean)} onLink={(p) => linkAccount(row, p)} onClose={closeLink} />
  );

  // 환송한 사람은 '승인을 기다리는 사람'으로 다시 올라오지 않는다(0027) —
  // 방금 내보낸 사람을 다시 수락하라고 화면이 조르면 안 된다(사용자 지적).
  // 방금 수락한 줄은 잇기 판이 닫힐 때까지 이 구역에 남는다(위 justAccepted)
  const waiting = (rows || []).filter(r => (!r.approved && !r.removed_at) || justAccepted[r.id]);
  // **합친 계정은 환송한 사람과 따로 센다**(사용자 요구 2026-09-10 — "환송 쪽 말고 그냥
  // 아예 구분해서 보여주면 안 되나"). 겉모습은 같지만(둘 다 approved=false + removed_at)
  // 성격이 다르다: 환송은 다시 부를 수 있고, 합친 계정은 다시 부를 것이 없다(0060).
  const removed = (rows || []).filter(r => !r.approved && r.removed_at && !r.merged_into);
  const mergedRows = (rows || []).filter(r => !r.approved && r.merged_into);
  // 어느 계정으로 합쳐졌는지 이름으로 말해 준다 — id는 사람에게 아무것도 알려주지 않는다
  const nameById = new Map((rows || []).map(r => [r.id, r.display_name || r.email || '']));
  // 함께하는 사람은 **다녀간 순**이다 — 대시보드 '가입한 사람' 목록과 같은 정렬
  // (utils.visitOrder). 가입순으로 두면 오래 안 온 사람이 계속 맨 위에 선다.
  // 접속 중인 사람이 맨 위인 것까지 같다 — 그 자리를 안 넘기면 같은 목록이 두 화면에서
  // 다른 순서로 선다(MembersModal은 넘긴다).
  const members = visitOrder(
    (rows || []).filter(r => r.approved && !justAccepted[r.id])
      .map(r => ({ ...r, name: r.display_name || '', lastSeenAt: seenAt(r), joinedAt: r.created_at })),
    online,
  );

  // 줄 하나에 넘길 값 — 접속 여부와 다녀간 시각은 이 화면이 정한다(MemberRow는 그리기만).
  const rowProps = (row) => ({ isOnline: online.has(row.id), at: seenAt(row) });

  return (
    <div className="dc-screen max-w-3xl mx-auto pb-8">
      <div className="mb-4">
        <h2 className="text-lg md:text-xl font-extrabold text-fg tracking-[-0.4px]">멤버 관리</h2>
        <p className="text-[11.5px] text-fg-muted mt-1">가입 수락, 관리자 지정을 할 수 있고, 청년 명단을 확인할 수 있습니다.</p>
      </div>

      {/* 사람의 축이 둘이다 — 가입한 '계정'과 청년부 전체 '명단'(파일 머리말) */}
      <div className="flex items-center gap-2 pb-4">
        <Segmented className="flex p-[3px] rounded-md shrink-0" items={tabs} value={tab} onPick={setTab}
          btnClassName="px-3.5 py-[6px] rounded-sm text-[12.5px] font-semibold transition-colors" />
        <span className="flex-1" />
        {/* 가입 QR — 워크스페이스 가입이 기본(명단에 있는데 아직 계정이 없는 사람) · 새가족으로도 바꿔 볼 수 있다 */}
        {tab === 'account' && (
          <button type="button" onClick={() => setJoinQr(true)} data-join-qr-open=""
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-surface text-[11.5px] font-semibold text-fg hover:bg-surface-hover transition active:scale-95">
            <QrCode size={13} /><span>가입 QR</span>
          </button>
        )}
      </div>
      {joinQr && <JoinQrModal initial="member" onClose={() => setJoinQr(false)} />}

      {/* 탭을 바꾸면 그 내용이 살짝 들어온다(.dc-screen · §4.2 260ms). '청년 명단' 쪽은
          RosterPanel의 뿌리가 이미 .dc-screen이라 여기서 한 겹 더 씌우지 않는다. */}
      {tab === 'handover' ? (
        <HandoverPanel onNavigate={onNavigate} onEditRoster={(y) => { setYear(y); setTab('roster'); }} />
      ) : tab === 'roster' ? (
        <RosterPanel {...(shownBook || {})} graduates={graduates} profiles={rows || []} profilesReady={rows !== null}
          year={year} years={YEARS} busy={busy} loading={!shownBook && !bookError} on={rosterOn} canConfirm={isMaster}
          failed={bookError ? {
            title: '명단을 받지 못했어요', reason: errorReason(bookError),
            onRetry: () => { setBook(b => ({ ...b, error: null })); setBookRetry(n => n + 1); },
          } : null} />
      ) : rows === null ? (
        rowsError ? (
          <div className="dc-screen">
            <FailLeft className="members-load-failed" title="멤버 목록을 받지 못했어요"
              reason={errorReason(rowsError)} onRetry={load} />
          </div>
        ) : (
          <div className="dc-screen"><RowSkeleton /><RowSkeleton /><RowSkeleton /></div>
        )
      ) : (
        <div className="dc-screen">
          {/* 대기자가 있을 때만 그린다 — 없는 줄을 그리면 "할 일이 있다"로 읽힌다 */}
          {waiting.length > 0 && (
            <Section title="승인을 기다리는 사람" count={waiting.length}
              hint="수락하기 전에는 프로젝트도 업무도 볼 수 없어요.">
              {waiting.map((row, i) => (
                <MemberRow key={row.id} row={row} delay={rowDelay(i, stagger)} {...rowProps(row)} action={
                  justAccepted[row.id] ? (
                    <span className="members-accepted shrink-0 px-2 py-0.5 rounded-full bg-tag-green text-tag-green-fg text-[10.5px] font-bold">수락됨</span>
                  ) : (
                    <button type="button" disabled={!!busy[row.id]} onClick={() => approve(row, true, true)}
                      className={`shrink-0 inline-flex items-center gap-1.5 ${BTN}`}>
                      {busy[row.id] ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />} 수락
                    </button>
                  )
                } below={linkFor === row.id ? linkPanel(row) : null} />
              ))}
            </Section>
          )}

          <Section title="함께하는 사람" count={members.length}>
            {members.map((row, i) => (
              <MemberRow key={row.id} row={row} delay={rowDelay(i, stagger)} {...rowProps(row)}
                chip={people && !linkedIds.has(row.id) ? (
                  <button type="button" data-unlinked={row.id} aria-expanded={linkFor === row.id}
                    onClick={() => { setMergeFor(''); setLinkFor(v => (v === row.id ? '' : row.id)); }}
                    className="members-unlinked shrink-0 px-1.5 py-px rounded-xs bg-tag-yellow text-tag-yellow-fg text-[10px] font-bold transition active:scale-95">
                    명단 미연결
                  </button>
                ) : null}
                action={isMe(row.id) ? null : (<>
                {/* 640부터는 두 버튼이 글자째 · 폰은 '⋯' 하나(MemberMenu · 시안 Members.dc) */}
                <span className="members-actions hidden sm:flex items-center gap-1">
                  {/* 합치기는 마스터만 — 남의 댓글·담당자를 다른 계정으로 옮기는 일이다 */}
                  {isMaster && (
                    <button type="button" disabled={!!busy[row.id]}
                      onClick={() => toggleMerge(row.id)}
                      className="members-merge shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-fg-muted hover:text-fg hover:bg-surface-hover text-[11px] font-semibold transition active:scale-95 disabled:opacity-40">
                      {busy[row.id] ? <Loader2 size={13} className="animate-spin" /> : <SquaresUnite size={13} />} 계정 합치기
                    </button>
                  )}
                  <ConfirmPopover message={farewellMessage(row)}
                    onConfirm={() => approve(row, false)}>
                    <button type="button" disabled={!!busy[row.id]}
                      className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-fg-muted hover:text-tag-red-fg hover:bg-surface-hover text-[11px] font-semibold transition active:scale-95 disabled:opacity-40">
                      <UserX size={13} /> 환송해주기
                    </button>
                  </ConfirmPopover>
                </span>
                <MemberMenu name={row.display_name || '이름 미입력'} canMerge={isMaster} busy={!!busy[row.id]}
                  onMerge={() => toggleMerge(row.id)}
                  farewellMessage={farewellMessage(row)} onFarewell={() => approve(row, false)} />
              </>)} below={linkFor === row.id ? linkPanel(row) : mergeFor === row.id ? (
                <div className="members-merge-pick mt-2 border border-line rounded-lg p-1.5 max-h-60 overflow-y-auto">
                  <p className="px-2 py-1.5 text-[11px] text-fg-muted leading-relaxed">
                    <span className="font-bold text-fg">{row.display_name || '이 계정'}</span>으로 합칠 계정을 고르세요.
                    고른 계정의 업무·댓글·노트·알림이 이쪽으로 옮겨지고 그 계정은 환송돼요. 되돌릴 수 없어요.
                  </p>
                  {members.filter(m => m.id !== row.id && !m.merged_into).map(m => (
                    <ConfirmPopover key={m.id}
                      message={<>
                        <span className="font-bold text-fg">{m.display_name || '그 계정'}</span>
                        을 <span className="font-bold text-fg">{row.display_name || '이 계정'}</span>으로 합칠까요?
                        <br />되돌릴 수 없어요.
                      </>}
                      hold confirmLabel="꾹 눌러 합치기" onConfirm={() => mergeInto(row, m)}>
                      <button type="button" disabled={!!busy[row.id]}
                        className="w-full flex items-center gap-2.5 px-2 py-2 rounded-md hover:bg-surface-hover transition-colors text-left disabled:opacity-40">
                        <Avatar name={m.display_name} url={m.avatar_url} className="flex w-7 h-7 text-xs shrink-0" />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13px] text-fg truncate">{m.display_name || '이름 미입력'}</span>
                          <span className="block text-[10.5px] text-fg-muted truncate">{m.email || '로그인 이메일 미등록'}</span>
                        </span>
                      </button>
                    </ConfirmPopover>
                  ))}
                  <button type="button" onClick={() => setMergeFor('')}
                    className="w-full mt-1 py-2 rounded-md text-[11px] font-semibold text-fg-muted hover:bg-surface-hover transition-colors">닫기</button>
                </div>
              ) : null} />
            ))}
          </Section>

          {/* 합친 계정 — **환송한 사람과 따로 둔다**(0060의 merged_into). 이 계정의
              업무·댓글·노트는 이미 다른 계정으로 옮겨졌고 다시 부를 것이 없다.
              지우지 않는 이유는 0059 머리말이다(지우면 다시 로그인해 새 프로필이 생긴다). */}
          {mergedRows.length > 0 && (
            <Section title="합친 계정" count={mergedRows.length}
              hint="한 사람이 여러 계정으로 들어온 경우예요. 업무·댓글·노트는 남긴 계정으로 옮겨졌어요.">
              {mergedRows.map((row, i) => (
                <MemberRow key={row.id} row={row} delay={rowDelay(i, stagger)} {...rowProps(row)} action={
                  <span className="members-merged shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-fg-muted">
                    <SquaresUnite size={13} />
                    {nameById.get(row.merged_into)
                      ? `${nameById.get(row.merged_into)}(으)로 합쳤어요`
                      : '다른 계정으로 합쳤어요'}
                  </span>
                } />
              ))}
            </Section>
          )}

          {/* 환송한 사람 — 다시 부를 수 있다. 프로필 행을 지우지 않는 이유는
              0027 주석에 있다(지워도 다시 로그인하면 되살아난다). */}
          {removed.length > 0 && (
            <Section title="환송한 사람" count={removed.length}
              hint="다시 초대하면 수락 대기 없이 바로 돌아와요. 지난 댓글·기록은 계속 남아 있어요.">
              {removed.map((row, i) => (
                <MemberRow key={row.id} row={row} delay={rowDelay(i, stagger)} {...rowProps(row)} action={
                  <button type="button" disabled={!!busy[row.id]} onClick={() => approve(row, true)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-surface-hover text-fg-muted text-[11px] font-semibold transition active:scale-95 disabled:opacity-40">
                    {busy[row.id] ? <Loader2 size={13} className="animate-spin" /> : <UserCheck size={13} />} 다시 초대하기
                  </button>
                } />
              ))}
            </Section>
          )}

          {/* 마스터라는 말은 화면에 쓰지 않는다 — 사용자 결정("마스터 권한은 나만 알고
              있을게"). 문구도 배지도 마스터에게만 보인다. 경계 자체는 DB가 막으므로
              (0029) 감춰도 '화면만 감추는' 상태가 되지 않는다. */}
          <Section title="관리자" count={(admins || []).length}
            hint="관리자는 멤버 관리와 업무 삭제를 할 수 있어요.">
            {(admins || []).map((a, i) => {
              // 같은 사람이 계정을 여럿 쓰면(구글·카카오) 행이 둘이다 — 이름으로 묶어 보여준다
              const who = (rows || []).find(r => (r.email || '').toLowerCase() === a.email);
              return (
                <div key={a.email} className="dc-row flex items-center gap-2.5 py-2.5"
                  style={{ borderBottom: '1px solid var(--app-line)', animationDelay: `${rowDelay(i, stagger)}ms` }}>
                  {who
                    ? <Avatar name={who.display_name} url={who.avatar_url} className="flex w-8 h-8 text-[13px] shrink-0" />
                    : <span className="w-8 h-8 rounded-full bg-accent-weak flex items-center justify-center shrink-0"><ShieldCheck size={15} className="text-accent-text" /></span>}
                  <div className="flex-1 min-w-0">
                    {/* 뱃지는 잘리는 글자 **밖**의 형제다 — 안에 두면 이름(또는 긴 이메일)이 길 때
                        '마스터'가 같이 말줄임에 먹혀 사라졌다. 줄은 baseline으로 맞춰 모양이 같다. */}
                    <p className="flex items-baseline min-w-0 text-[13px] font-semibold text-fg">
                      <span className="truncate">{who?.display_name || a.email}</span>
                      {isMaster && a.is_master && <span className="ml-1.5 shrink-0 text-[10px] font-bold text-accent-text">마스터</span>}
                    </p>
                    <p className="text-[10.5px] text-fg-muted truncate">{a.email}</p>
                  </div>
                  {isMaster && (
                    <ConfirmPopover message={`${who?.display_name || a.email}을 관리자에서 해제할까요?`} onConfirm={() => dropAdmin(a.email)}>
                      <button type="button" disabled={!!busy[a.email]}
                        className="shrink-0 px-2.5 py-1.5 rounded-md text-fg-muted hover:text-tag-red-fg hover:bg-surface-hover text-[11px] font-semibold transition active:scale-95 disabled:opacity-40">
                        해제하기
                      </button>
                    </ConfirmPopover>
                  )}
                </div>
              );
            })}

            {/* 지정은 마스터만. 관리자에게 이 줄을 보여 주고 누르면 DB가 막는 것은
                §4.4가 지적한 '화면만 감추는' 상태와 반대다 — 아예 안 보여준다. */}
            {isMaster && (pickOpen ? (
              <div className="mt-3 border border-line rounded-lg p-1.5 max-h-64 overflow-y-auto">
                {members.filter(m => !(admins || []).some(a => a.email === (m.email || '').toLowerCase())).map(m => (
                  <button key={m.id} type="button" disabled={!!busy[m.email]} onClick={() => addAdmin(m)}
                    className="w-full flex items-center gap-2.5 px-2 py-2 rounded-md hover:bg-surface-hover transition-colors text-left disabled:opacity-40">
                    <Avatar name={m.display_name} url={m.avatar_url} className="flex w-7 h-7 text-xs shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] text-fg truncate">{m.display_name || '이름 미입력'}</span>
                      <span className="block text-[10.5px] text-fg-muted truncate">{m.email || '로그인 이메일 미등록'}</span>
                    </span>
                  </button>
                ))}
                <button type="button" onClick={() => setPickOpen(false)}
                  className="w-full mt-1 py-2 rounded-md text-[11px] font-semibold text-fg-muted hover:bg-surface-hover transition-colors">닫기</button>
              </div>
            ) : (
              <button type="button" onClick={() => setPickOpen(true)}
                className={`mt-3 inline-flex items-center gap-1.5 ${BTN}`}>
                <Plus size={13} /> 가입한 사람 중에서 지정하기
              </button>
            ))}

            <p className="mt-2.5 text-[10.5px] text-fg-muted leading-relaxed">
              <Shield size={11} className="inline -mt-0.5 mr-1" />
              자기 자신은 해제할 수 없어요.
            </p>
          </Section>
        </div>
      )}
    </div>
  );
}
