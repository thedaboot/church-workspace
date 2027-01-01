import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Skeleton } from '../components/media.jsx';
import { showToast } from '../components/Toast.jsx';
import { failText, errorReason, objectParticle } from '../services/errorText.js';
import { useAuth } from '../services/auth.jsx';
import { useCached, dropCache } from '../services/cache.js';
import { useLiveRefresh } from '../services/liveV2.js';
import { takeEntryParam, useEntryQuery } from '../services/entryQuery.js';
import { MySunPanel, SunNotesSection, SunAdminPanel } from '../components/groupsSun.jsx';
import { ClubsPanel } from '../components/groupsClub.jsx';
import { WITH_ICON, useClosing, useSettled, Empty, PeopleMark, FailTail } from '../components/groupsParts.jsx';
import { guideServices, pinnedGuideId, SUN_GUIDE_ON } from '../services/sunGuide.js';
import { fetchServices, fetchAttendance, fetchAttendanceCounts, pastSunday, countsSince, GUIDE_SERVICE_COLS } from '../services/worship.js';
import {
  fetchGroupPerms, fetchGroupsRoster, fetchApplications, fetchSunSharedNotes, fetchMeetings, fetchNextMeetings,
  createGroup, saveGroup, saveClubInfo, addMember, removeMember, moveMember, reorderClubs,
  applyToClub, cancelApplication, acceptApplication, declineApplication,
  createMeeting, saveMeetingAttendance, deleteMeeting, setNoteShared,
  meetingQueueKey, ensureMeetingDriveFolder, uploadMeetingReport, removeMeetingReport, grantReportEditors,
  notifyClubApply, notifyClubAccepted, notifyMeetingNew,
  groupPerms, mySun, myGroupIds, groupPeople, latestSunday, attendanceSunday,
  yearOptions,
  leaderPlan, dupReason, duplicateName, dupNameText, nameReceipts, receiptPlan,
} from '../services/groups.js';
import { runUploads, stagedRow, failedRow, uploadingByCard } from '../modals/uploadQueue.js';
import { cancelledError } from '../services/transfer.js';
import { createSerialToggles } from '../services/optimistic.js';
import { MAX_UPLOAD_MB, MAX_UPLOAD_BYTES } from '../config.js';

import { Segmented } from '../components/segmented.jsx';
import { prepareReportForm, markGenerated, canCheckSupport, isGenerated, receiptFile, readReportDraft, importReportForm, formOf, reportFileName } from '../services/clubReport.js';
import { ClubReportBoard } from '../components/clubReportBoard.jsx';
import { ClipboardList, ChevronRight, QrCode } from 'lucide-react';
import { WelcomeBoard } from '../components/welcomeBoard.jsx';
import { JoinQrModal } from '../components/joinQr.jsx';
import { ReceiptPicker } from '../components/receiptPicker.jsx';
import { sunText } from '../services/sunWords.js';
// ============================================================================
// v2 모임 화면 — 내 순 · 소모임 · 순 편성 (docs/V2.md §1 결정 1·2·3·7 · §2 · §3)
// ----------------------------------------------------------------------------
// **이 파일은 통신과 상태만 가진다.** 그리는 일은 components/groupsSun ·
// groupsClub이 props로 받아서 한다 — 그래야 검사가 가짜 순·소모임·신청으로
// 화면을 그대로 눌러 볼 수 있다(tests/groups.mjs).
//
// 자격 판정(groups.js fetchGroupPerms)은 0035·0039의 can_manage_sun()·groups_insert·
// groups_update·group_members_write를 옮긴 것이고 **버튼을 감추는 용도**다. 어긋나도
// DB가 이긴다. 마스터·관리자 여부는 로그인 계정 속성이라 useAuth가 준다 — App.jsx가
// props 없이 부르는 화면이지만 그 두 값은 컨텍스트에 있다(worshipView와 같은 길).
//
// 연도가 둘인 이유: '내 순'과 소모임은 언제나 **올해**를 본다(순은 해마다 다시 짜고,
// 내가 지금 속한 순은 올해 편성이다). 순 편성 구역만 연도를 골라 지난 편성을 손본다.
// 그래서 올해 한 벌(state)과 고른 해 한 벌(admin)을 따로 들고 있다.
//
// 쓰기 뒤에는 한 벌을 다시 읽는다 — 명단·순·소모임은 다 합쳐도 작고(53명·11개),
// 화면 곳곳의 인원 수·'참여 중' 표시가 한 번의 조작으로 같이 움직이기 때문이다.
// 예외는 둘, 손이 결과를 기다리면 굼떠 보이는 것들이다: 모임 출석 토글(한 명씩
// 누른다)과 소모임 카드 순서(끄는 도중 손 밑에서 카드가 돌아오면 안 된다).
//
// 폭은 대시보드 계열과 하나다(사용자 지시 2026-09-01) — 이 화면 어디에도 max-w가
// 없고, 내 순·소모임·순 편성이 views/views.jsx와 같은 `dc-screen pb-6` 폭에 선다.
// ============================================================================

const THIS_YEAR = new Date().getFullYear();

// 순 편성의 아직 저장 중인 넣기·옮기기·빼기를 구성원 목록에 얹는다(GroupsView runSunOp). op = { from?, to?, personId } —
// from이 있으면 그 순에서 빼고, to가 있으면 그 순에 넣는다(이미 있으면 그대로). 다시 읽은 목록에 또 얹어도 같은 답이다.
function applySunOps(members, ops) {
  let out = members;
  for (const o of ops) {
    if (o.from) out = out.filter(m => !(m.group_id === o.from && m.person_id === o.personId));
    if (o.to && !out.some(m => m.group_id === o.to && m.person_id === o.personId)) out = [...out, { group_id: o.to, person_id: o.personId }];
  }
  return out;
}

// 순모임 가이드 패널(components/sunGuide.jsx · 35kB)은 **볼 자격이 있을 때만** 받는다(2026-09-24).
// 자격자는 순장·관리자뿐이라 대다수는 이 파일을 받을 일이 없다. React.lazy + Suspense로 두면 받는
// 동안 폴백이 **두 번째 스켈레톤**으로 꽂혀 자리가 두 번 흔들린다(사용자 지적 2026-09-03 · tests/groups
// '딸린 두 섹션의 스켈레톤은 하나다') — 그래서 자격이 서는 순간 미리 받아 두고, 받을 때까지는 딸린
// 섹션의 스켈레톤(MINE_SKELETON) 한 덩이가 그대로 선다. 한 번 받으면 모듈에 남아 다음 진입은 기다리지 않는다.
let guideModule = null;
const loadGuideModule = () => import('../components/sunGuide.jsx').then((m) => { guideModule = m; return m; });

// 이 화면이 들고 있는 캐시 접두 — **쓰기 뒤에 비우는 것과 다시 읽는 것이 같아야 한다**
// (아래 refresh 주석). `groups:guide:*`는 여기 없다: 그것은 주보 한 건에 붙는 별개의
// 한 벌이고 순·소모임 쓰기로 낡지 않으며, 다시 읽는 것도 가이드 패널 자신이다.
const GROUP_KEYS = ['groups:all', 'groups:roster', 'groups:mine'];

// ── 딥링크로 들어온 값 (services/entryQuery.js의 약속: g = 소모임 id · apply=1이면 신청까지)
// **주소도 한 번 더 본다.** entryQuery는 모듈이 처음 실행될 때 `location.search`를
// 붙잡아 두는데, 카카오 로그인을 거쳐 들어오면 그 스냅샷이 비어 있다 — auth.jsx가
// `?p=groups&g=…`를 sessionStorage에서 꺼내 replaceState로 되돌리는 시점이 모듈 로드보다
// **늦기** 때문이다. 이 화면의 마운트 effect는 App의 주소 정리 effect(자식이 먼저 돈다)보다
// 앞서므로 그 자리에서는 주소에 값이 아직 살아 있다. 종에서 누른 경우는 setEntryQuery가
// 한 벌을 다시 채우므로 첫 갈래로 잡힌다.
const entryOf = (key) => {
  const taken = takeEntryParam(key);
  if (taken !== null) return taken;
  try { return new URLSearchParams(window.location.search).get(key); } catch { return null; }
};

// 스켈레톤은 **캐시가 하나도 없는 첫 진입**에만 나온다(services/cache.js).
const LOADING = (
  <div className="groups-loading dc-screen pb-8 space-y-2">
    <Skeleton className="h-8 w-40 rounded-md mb-4" />
    <Skeleton className="h-[120px] w-full rounded-lg" />
    <Skeleton className="h-[86px] w-full rounded-lg" />
  </div>
);

// 내 순의 딸린 섹션(공유된 노트 + 순모임 가이드) 자리. **한 덩이다** — 둘이 저마다
// 스켈레톤을 들면 자리가 두 번 흔들린다(사용자 지적 2026-09-03). 종이는 한 장 몫만
// 잡는다: 세 장을 다 그리면 가이드가 없는 순장(대다수)에게 큰 빈 상자가 떴다가 접힌다.
const MINE_SKELETON = (
  <div className="mine-skeleton mt-6 space-y-3">
    <Skeleton className="h-4 w-40 rounded-md" />
    <Skeleton className="w-full h-[86px] rounded-lg" />
    {/* 가이드 종이의 모서리와 같다(sunGuide의 rounded-[14px]) — 자리가 바뀔 때 모서리가 튀지 않게 */}
    <Skeleton className="w-full h-[120px] rounded-[14px]" />
  </div>
);

// 읽지 못했을 때 **탭 줄을 세우는** 한 벌 — 자격은 groupPerms() 기본값이다. 손으로 적은 한 벌을
// 두면 자격이 하나 늘 때마다 이 줄이 뒤처져서, 아무것도 못 하는 화면이 아니라 **되지 않을
// 버튼이 선 화면**이 된다. 탭 내용은 이 한 벌로 그리지 않는다 — 빈 목록이 '아직 없어요'로
// 읽혀서, 그 자리에는 실패가 선다(baseFailed · D2).
const BASE_FAIL = '내 나무와 소모임을 불러오지 못했어요';
const EMPTY_BUNDLE = { perms: groupPerms(), apps: [], people: [], suns: [], clubs: [], members: [], allGroups: [], nextMeet: {} };

export function GroupsView() {
  const { isMaster, isAdmin } = useAuth();
  const [year, setYear] = useState(THIS_YEAR);
  const [tab, setTab] = useState('mine');
  const [picking, setPicking] = useState(null);   // 영수증 선택 시트(올린 엑셀의 그림 · components/receiptPicker.jsx)
  const [joinQr, setJoinQr] = useState(false);   // 새가족·워크스페이스 가입 QR(components/joinQr.jsx)
  const [openClubId, setOpenClubId] = useState(null);
  const [board, setBoard] = useState(false);   // 보고서 현황(시안 mock/b4 · 마스터 · 총무)
  const [meetings, setMeetings] = useState([]);
  const [clubOrder, setClubOrder] = useState(null);  // 끌어 놓은 직후의 순서(아래 주석)
  const [creating, setCreating] = useState(null);    // null | 'club' | 'sun' — 만들기 칸은 머리줄에서 연다
  // 만들기 칸은 닫힐 때 짧게 접힌다 — 그 150ms 동안 칸을 살려 둔다(groupsParts useClosing)
  const [closingCreate, closeCreate] = useClosing();
  const shutCreate = useCallback(() => closeCreate(() => setCreating(null)), [closeCreate]);

  // ── 읽기 ──────────────────────────────────────────────────────────────────
  // **캐시가 있으면 그것을 먼저 그린다**(사용자 요청 2026-09-03 — "매번 스켈레톤이
  // 아니라 캐시된 값이 먼저 보이게"). 홈과 같은 훅이다(services/cache.js) — 마지막에
  // 읽은 한 벌을 즉시 돌려주고 뒤에서 다시 읽어 갈아 끼운다. 스켈레톤은 캐시가 없는
  // 첫 진입에만 나온다. 실패는 **다시 던진다** — 빈 값을 캐시에 넣으면 다음 진입에서
  // 그 빈 화면이 먼저 그려진다.
  //
  // 캐시는 JSON을 거치므로 **한 벌에 함수를 담지 않는다** — 자격 판정은 바깥 함수다
  // (groups.js canEditClub·canManageClub). 예전에 perms가 메서드를 들고 있었다.
  const baseQ = useCached(`groups:all:${THIS_YEAR}`, async () => {
    try {
      // 소모임 카드의 '다음 소모임 일정'(groups.fetchNextMeetings)은 곁줄이다 — 못 읽으면 그 줄만
      // 안 서고 목록은 그대로 선다(빈 값 {}는 '다음 모임 없음'과 같은 모양이지만 줄 하나라 가르지 않는다).
      const [perms, roster, apps, nextMeet] = await Promise.all([
        fetchGroupPerms(THIS_YEAR, { isMaster, isAdmin }),
        fetchGroupsRoster(THIS_YEAR),
        fetchApplications(),
        fetchNextMeetings().catch((e) => { console.error('[groups] 다음 모임 날짜 실패:', e); return {}; }),
      ]);
      return { perms, apps, nextMeet, ...roster };
    } catch (e) {
      console.error('[groups] 모임 목록 실패:', e);
      throw e;
    }
  }, [isMaster, isAdmin]);

  // 고른 해의 순 편성. **올해는 위의 한 벌이 이미 들고 있다** — 그때는 읽지 않는다
  // (loader가 null을 돌려주면 캐시에도 null이 남아 스켈레톤이 뜨지 않는다).
  const adminQ = useCached(`groups:roster:${year}`, async () => {
    if (year === THIS_YEAR) return null;
    try {
      return { year, ...await fetchGroupsRoster(year) };
    } catch (e) {
      console.error('[groups] 순 편성 연도 실패:', e);
      throw e;
    }
  }, [year]);

  // 캐시 없는 첫 읽기가 실패했다(D2 · 사용자 결정 2026-09-25). retryOf는 '다시 시도'로 다시
  // 읽는 중인 그 실패다 — useCached는 다시 읽는 동안에도 error를 들고 있다(그동안은 스켈레톤).
  const [retryOf, setRetryOf] = useState(null);
  const baseFailed = !baseQ.data && !!baseQ.error && baseQ.error !== retryOf;
  const state = baseQ.data || (baseFailed ? EMPTY_BUNDLE : null);
  const admin = adminQ.data || null;

  // 읽기 실패는 한 번만 말한다 — 캐시된 값이 있으면 화면은 그대로 서 있고 토스트가 말한다.
  // 캐시가 없으면 탭 자리의 실패 두 줄이 말한다(토스트는 띄우지 않는다).
  useEffect(() => {
    if (baseQ.error && baseQ.data) showToast(failText(BASE_FAIL, baseQ.error));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseQ.error]);
  useEffect(() => {
    if (adminQ.error) showToast(failText('그 해 나무 편성을 불러오지 못했어요', adminQ.error));
  }, [adminQ.error]);

  // ── 내 순의 딸린 섹션은 **한 벌로 읽는다** (사용자 지적 2026-09-03) ──────
  // "공유된 예배 노트와 순모임 가이드가 각각 따로 스켈레톤이 된다." 키를 나눠 두면
  // 둘이 저마다 다른 프레임에 도착해서 자리가 두 번 흔들린다. 한 키에 Promise.all로
  // 묶으면 스켈레톤도 한 덩이고 한 번에 실제 내용으로 바뀐다.
  //
  // 기준 예배(가장 최근 발행 주일 예배)는 **명단 연결과 무관하게 읽는다** — 마스터·
  // 관리자 계정이 명단에 이어지지 않은 경우가 실제로 있고, 그때 가이드 자리까지
  // 사라지면 만들 길이 없다. 출석·노트는 '내 순 소식'이라 명단이 이어진 사람만.
  //
  // **예배가 둘인 이유**(사용자 결정 2026-09-08): 가이드는 '가장 최근 발행 주일'에
  // 붙는다 — 그 주 예배로 무엇을 나눌지는 예배 **전에** 준비한다. 출석 줄은
  // `attendanceSunday`가 고른다 — 오늘까지 온 주일 중 **출석이 실제로 들어온** 것이라,
  // 목요일에 발행된 이번 주일 주보가 카드에 `0/N`으로 서지 않는다. 아무 주일에도 출석이
  // 없으면 지난 주일로 떨어진다(홈과 같은 조합 — homeView svcQ).
  //
  // 가이드는 볼 자격이 있을 때만 묻는다(0039 sun_guides_select) — 자격이 없으면 어차피
  // 행이 오지 않는데 질의 한 번이 더 붙는다. 여기서 읽는 것은 **고정된 주보 id 하나**이고
  // (0055), 가이드 본문은 패널이 고른 주보에 맞춰 스스로 읽는다(components/sunGuide.jsx).
  const perms = state?.perms;
  const me = perms?.myPerson || null;
  const myPersonId = me?.id || null;
  const sun = useMemo(() => mySun(me, state?.suns || [], state?.members || []), [me, state]);
  const sunId = sun?.id || '';
  const leadsASun = useMemo(
    () => !!me && (state?.suns || []).some(g => g.leader_person_id === me.id),
    [me, state],
  );
  // 가이드 자격(0039 select · 0055 write). **보는 사람 = 만드는 사람**이다(사용자 스펙
  // 2026-09-08 — "마스터 or 관리자 or 리더 순장 or 순장들이 선택하게"). 고정만 마스터다
  // (§4.4의 3줄 요약 고정과 같은 판단 — AI로 만들어 모두에게 남는 글을 고르는 일).
  // SUN_GUIDE_ON이 꺼져 있으면 아무도 못 본다 — 패널도 안 그리고 가이드도 안 읽는다(services/sunGuide.js)
  // 마스터 여부는 **한 벌의 perms**에서 읽는다(useAuth가 아니라) — groups.js
  // fetchGroupPerms가 클라우드에서는 useAuth의 값을, 게스트에서는 시드의 me를 담는다.
  // useAuth().isMaster는 게스트에서 늘 참이라(로그인이 없는 모드) 여기 쓰면 검사에서
  // 아무나 고정할 수 있는 화면이 된다.
  const guidePerms = useMemo(() => {
    const canView = SUN_GUIDE_ON && (leadsASun || !!perms?.canManageSun);
    return { canView, canCreate: canView, canPin: canView && !!perms?.isMaster };
  }, [perms, leadsASun]);
  const canViewGuide = guidePerms.canView;
  // 패널 부품 — 자격이 서면 받는다(위 loadGuideModule). 못 받으면(오프라인 등) 가이드 자리만 빠지고
  // 노트는 그대로 선다 — 스켈레톤이 영영 남으면 안 된다.
  const [GuidePanel, setGuidePanel] = useState(() => guideModule?.SunGuidePanel || null);
  const [guideFailed, setGuideFailed] = useState(false);
  useEffect(() => {
    if (!canViewGuide || GuidePanel || guideFailed) return undefined;
    let alive = true;
    loadGuideModule()
      .then((m) => { if (alive) setGuidePanel(() => m.SunGuidePanel); })
      .catch((e) => { console.error('[groups] 순모임 가이드를 불러오지 못했어요:', e); if (alive) setGuideFailed(true); });
    return () => { alive = false; };
  }, [canViewGuide, GuidePanel, guideFailed]);
  const guideWait = canViewGuide && !GuidePanel && !guideFailed;

  const mineKey = `groups:mine:${sunId || 'none'}:${myPersonId || 'anon'}`;
  const mineQ = useCached(mineKey, async () => {
    try {
      // 주보 목록과 주보별 출석 수를 **한 번에** 받는다 — 둘 다 짧은 목록이고, 출석
      // 수가 있어야 어느 주일을 셀지 정해진다(groups.js attendanceSunday).
      // 고정된 가이드는 곁가지다 — 못 읽어도 나머지는 서야 한다(그때는 가장 최근 주일이
      // 기본이 된다). 짧은 질의 하나라 목록·출석 수와 같이 보낸다.
      // 주보는 가이드 프롬프트까지 읽는 칸만(worship.GUIDE_SERVICE_COLS), 출석 수는 최근 여덟
      // 주 것만(countsSince) 받는다 — 홈과 같은 판단이다(2026-09-24).
      const [services, counts, pinnedGuide] = await Promise.all([
        fetchServices({ columns: GUIDE_SERVICE_COLS }), fetchAttendanceCounts({ since: countsSince() }),
        canViewGuide ? pinnedGuideId().catch(() => null) : null,
      ]);
      const service = latestSunday(services) || null;                              // 가이드 몫
      const attService = attendanceSunday(services, counts) || pastSunday(services) || null;
      const [present, notes] = await Promise.all([
        attService && myPersonId ? fetchAttendance(attService.id) : [],
        myPersonId ? fetchSunSharedNotes() : [],
      ]);
      // 고를 수 있는 주보(발행된 주일 · 최근 여덟 건 + 고정된 것). 목록이 캐시에 같이
      // 담기므로 다시 들어와도 고르는 자리가 바로 선다.
      const guideServiceList = canViewGuide ? guideServices(services, pinnedGuide || '') : [];
      return { service, attService, present, notes, pinnedGuide, guideServiceList };
    } catch (e) {
      console.error('[groups] 내 순 소식을 받지 못했어요:', e);
      throw e;
    }
  }, [sunId, myPersonId, canViewGuide]);
  // 한 프레임이라도 앞 키의 값으로 그리지 않는다(groupsParts useSettled 주석)
  const mineSettled = useSettled(mineKey, mineQ.loading);
  const service = mineQ.data?.service || null;
  const attService = mineQ.data?.attService || null;
  // Set은 JSON으로 담기지 않는다 — 캐시에는 배열로 두고 여기서 Set으로 세운다
  const present = useMemo(() => new Set(mineQ.data?.present || []), [mineQ.data]);

  // 쓰기 뒤에는 **캐시를 비우고 다시 읽는다** — 비우지 않으면 저장 직후 옛 값이
  // 한 번 깜빡인다(cache.js 주석).
  //
  // **비운 것은 셋인데 다시 읽는 것이 둘이었다**(2026-09-06). dropCache('groups')는 접두
  // 비교라 `groups:mine:…`까지 가져가는데 mineQ만 refresh를 안 받아서, '내 순 소식'은
  // 화면에는 옛 값이 남고 캐시는 비어 있는 상태가 됐다 — 다음에 이 화면에 들어오면
  // 캐시가 없어 **스켈레톤부터 다시**다(캐시를 둔 이유가 사라진다).
  // 그래서 이제 **비우는 접두를 손으로 적는다**(GROUP_KEYS) — 같은 어긋남이 순모임
  // 가이드(`groups:guide:<주보 id>`)에 남아 있었다. 접두 'groups' 하나로 지우면 가이드
  // 캐시까지 가져가는데 여기서 다시 읽는 것은 셋뿐이라, 소모임에서 사람 하나 넣을 때마다
  // 내 순의 가이드가 다음 진입에서 스켈레톤부터 다시 떴다(가이드는 순·소모임 쓰기와
  // 아무 상관이 없다 — 주보 한 건에 붙는 별개의 한 벌이다).
  // mineQ보다 아래에 선언하는 이유는 adminData와 같다 — 위에 두면 의존성이 선언 전
  // 변수를 읽어 TDZ로 죽는다.
  const refresh = useCallback(async () => {
    GROUP_KEYS.forEach(dropCache);
    await Promise.all([baseQ.refresh(), adminQ.refresh(), mineQ.refresh()]);
  }, [baseQ.refresh, adminQ.refresh, mineQ.refresh]);

  // 남이 순을 편성하거나 소모임에 신청·수락하면 몇 초 안에 이 화면에 뜬다
  // (0049 · services/liveV2.js — 캐시는 liveV2가 이미 비웠다). 끌어 놓은 소모임 순서는
  // 안전하다 — clubOrder는 그릴 때 얹는 값이라 한 벌을 다시 읽어도 그대로다.
  useLiveRefresh('groups', () => { baseQ.refresh(); adminQ.refresh(); mineQ.refresh(); });

  // 소모임 상세를 열 때 그 소모임의 모임을 읽는다. **캐시에 넣지 않는다** — 출석을
  // 누르면 그 자리에서 바뀌는 값이라(toggleMeeting) 캐시와 화면이 갈리기 쉽고,
  // 상세로 들어가는 한 번의 조작에 딸린 짧은 읽기다.
  // **못 읽으면 '다음 모임 미정'(빈 상태)으로 두지 않는다**(D2 · HANDOFF §8 '읽기 실패 자리') —
  // 예전에는 콘솔에만 남아 빈 목록과 같은 화면이었다. 캐시가 없는 읽기라 언제나 모임 자리에
  // 실패 두 줄 + '다시 시도'가 선다(meetingsFail · 토스트는 띄우지 않는다). meetingsTry는 다시 읽기 신호다.
  const [meetingsFail, setMeetingsFail] = useState(null);
  const [meetingsTry, setMeetingsTry] = useState(0);
  // 읽는 동안은 빈 목록('다음 모임 미정')이 아니라 모임 카드 모양 스켈레톤(사용자 지적 2026-10-22 — 지난 모임이 늦게 툭 떴다)
  const [meetingsLoading, setMeetingsLoading] = useState(false);
  useEffect(() => {
    setMeetingsFail(null);
    if (!openClubId) { setMeetings([]); setMeetingsLoading(false); return undefined; }
    let alive = true;
    setMeetingsLoading(true);
    setMeetings([]);   // 앞 소모임의 모임이 남아 보이지 않게
    fetchMeetings(openClubId)
      .then(rows => { if (alive) setMeetings(rows); })
      .catch(e => {
        console.error('[groups] 모임 일정 실패:', e);
        if (alive) { setMeetings([]); setMeetingsFail(e || true); }
      })
      .finally(() => { if (alive) setMeetingsLoading(false); });
    return () => { alive = false; };
  }, [openClubId, meetingsTry]);

  // 내 노트의 공유를 그 줄에서 켜고 끈다(사용자 결정 2026-09-03). 노트 한 벌만
  // 다시 읽는다 — 순·소모임은 그대로다.
  const shareNote = useCallback(async (note, next) => {
    try {
      await setNoteShared(note.serviceId, next);
      dropCache('groups:mine');
      await mineQ.refresh();
      return true;
    } catch (e) {
      console.error('[groups] 노트 공유를 바꾸지 못했어요:', e);
      showToast(failText('노트 공유를 바꾸지 못했어요', e));
      return false;
    }
  }, [mineQ.refresh]);

  // 지금 순 편성 화면이 보고 있는 한 벌(올해면 state, 지난 해면 admin). 순장 지정
  // 판정이 이것을 보므로 **쓰기보다 위에** 둔다 — 아래에 두면 useCallback의 의존성이
  // 선언 전 변수를 읽어 TDZ로 죽는다.
  const adminData = year === THIS_YEAR ? state : (admin?.year === year ? admin : null);

  // ── 쓰기 ──────────────────────────────────────────────────────────────────
  // 한 벌로 감싼다 — 실패는 콘솔에 원문, 화면에는 무엇이 안 됐는지만(§8 · errorText).
  // dup은 **유니크 위반일 때만** 쓰는 한 줄이다(무엇이 이미 있는지는 부르는 쪽만
  // 안다 — groups.js dupReason). 사용자 지적 2026-09-03: "'이미 같은 것이 있어요'는
  // 무슨 말인지 모르겠다."
  const run = useCallback(async (what, fn, done, dup) => {
    try {
      await fn();
      await refresh();
      if (done) showToast(done);
      return true;
    } catch (e) {
      console.error(`[groups] ${what} 실패:`, e);
      showToast(failText(what, dupReason(e, dup)));
      return false;
    }
  }, [refresh]);

  // 저장하러 가기 전에 막힌 경우 — 서버에 물어볼 것도 없이 이유가 분명하다.
  // 문구 모양은 실패 토스트와 같다(errorText가 err.human을 가장 먼저 본다).
  const refuse = useCallback((what, why) => { showToast(failText(what, { human: why })); return false; }, []);

  // 그 사람의 계정(profile) id — 알림은 명단(person)이 아니라 계정에 간다. 명단에만
  // 있고 가입하지 않은 청년은 profile_id가 null이라 받는 사람 목록에서 빠진다.
  const profileOf = useCallback(
    (personId) => (state?.people || []).find(p => p.id === personId)?.profile_id || null,
    [state],
  );

  // 신청·수락·모임에는 알림이 딸린다(0053 · groups.js notify*). **본 동작 뒤에 부르고
  // 실패는 그 안에서 삼킨다** — 알림이 막혔다고 '신청을 보내지 못했어요'가 뜨면 사람은
  // 같은 신청을 또 눌러 23505를 본다.
  const applyTo = useCallback((club, done) => run('가입 신청을 보내지 못했어요', async () => {
    await applyToClub(club.id, me.id);
    await notifyClubApply(club, me.name, profileOf(club.leader_person_id));
  }, done, `${club.name}에는 이미 신청해 두었어요`), [run, me, profileOf]);

  const apply = useCallback((club) => applyTo(club, '가입 신청을 보냈어요'), [applyTo]);

  const cancelApply = useCallback((app) => run('가입 신청을 취소하지 못했어요',
    () => cancelApplication(app.id), '가입 신청을 취소했어요'), [run]);

  const accept = useCallback((app) => {
    const person = state?.people.find(p => p.id === app.person_id) || null;
    const name = person?.name || '';
    const club = (state?.clubs || []).find(c => c.id === app.group_id) || null;
    return run('가입 신청을 수락하지 못했어요', async () => {
      await acceptApplication(app);
      await notifyClubAccepted(club, me?.name || '', person?.profile_id || null);
    },
    name ? `${name}님을 소모임 명단에 넣었어요` : '소모임 명단에 넣었어요',
    name ? `${name}님은 이미 그 소모임 멤버예요` : '이미 그 소모임 멤버예요');
  }, [run, state, me]);

  const decline = useCallback((app) => run('가입 신청을 거절하지 못했어요',
    () => declineApplication(app.id), '가입 신청을 거절했어요'), [run]);

  const dropClubMember = useCallback((club, person) => run('소모임에서 내보내지 못했어요',
    () => removeMember(club.id, person.id), `${person.name}님을 소모임에서 내보냈어요`), [run]);

  const addClubMember = useCallback((club, personId) => {
    const name = state?.people.find(p => p.id === personId)?.name || '';
    return run('소모임 멤버로 넣지 못했어요', () => addMember(club.id, personId),
      name ? `${name}님을 ${club.name}에 넣었어요` : '멤버를 넣었어요',
      name ? `${name}님은 이미 ${club.name} 멤버예요` : `이미 ${club.name} 멤버예요`);
  }, [run, state]);

  // 순서는 먼저 화면에 반영한다 — 저장을 기다렸다 다시 읽으면 놓은 카드가 잠깐
  // 제자리로 돌아갔다 온다. 실패했을 때만 한 벌을 다시 읽어 되돌린다.
  // 한 벌은 이제 캐시가 들고 있어서(useCached) 직접 고쳐 넣을 수 없다 — **놓은 순서를
  // 따로 들고 있다가 그릴 때 얹는다.** 저장이 성공하면 다음에 읽어 온 한 벌도 같은
  // 순서라 이 값은 그대로 맞고, 실패하면 비우고 다시 읽어 되돌린다.
  // 성공한 뒤에는 **한 벌 캐시를 비운다**(2026-09-06). clubOrder는 이 화면이 살아 있는
  // 동안만 얹히는 값이라, 캐시를 그대로 두면 다음 진입에서 **놓기 전 순서**가 먼저
  // 그려졌다가 다시 읽어 온 뒤에 제자리로 뛴다. 다시 읽지는 않는다 — 지금 화면은 이미
  // 맞는 순서다(여기서 refresh를 부르면 놓은 카드가 잠깐 되돌아간다).
  const reorderClubList = useCallback(async (ids) => {
    setClubOrder(ids);
    try {
      await reorderClubs(ids);
      dropCache('groups:all');
    } catch (e) {
      console.error('[groups] 소모임 순서 저장 실패:', e);
      showToast(failText('소모임 순서를 저장하지 못했어요', e));
      setClubOrder(null);
      await refresh();
    }
  }, [refresh]);

  // 같은 이름은 0041이 DB에서 막는다 — 화면은 저장하러 가기 전에 같은 말을 한다.
  const newClub = useCallback(({ name, note, leaderPersonId }) => {
    const taken = duplicateName({ groups: state?.allGroups || [], type: 'club', name });
    if (taken) return refuse('소모임을 만들지 못했어요', taken);
    return run('소모임을 만들지 못했어요',
      () => createGroup({ type: 'club', name, note, leaderPersonId }),
      `${name}${objectParticle(name)} 만들었어요`, dupNameText('club'));
  }, [run, refuse, state]);

  // 소모임 이름·설명 고치기 — 마스터·관리자 또는 그 소모임장(0039 groups_update).
  // 순 이름 바꾸기와 같은 결의 조작이라 문구도 같은 결로 둔다.
  const editClub = useCallback((club, { name, note }) => {
    const taken = duplicateName({ groups: state?.allGroups || [], type: 'club', name, exceptId: club.id });
    if (taken) return refuse('소모임 정보를 바꾸지 못했어요', taken);
    return run('소모임 정보를 바꾸지 못했어요',
      () => saveClubInfo(club.id, { name, note }), '소모임 정보를 바꿨어요', dupNameText('club'));
  }, [run, refuse, state]);

  const newMeeting = useCallback(async (club, { date, title }) => {
    try {
      await createMeeting(club.id, { date, title });
      setMeetings(await fetchMeetings(club.id));
      baseQ.refresh();                     // 목록 카드의 '다음 소모임 일정'도 따라오게
      // 그 소모임 구성원 전부에게 한 통(0053 meeting_new). 소모임장은 groupPeople이
      // 맨 앞에 세우고, 만든 사람 자신은 insertNotifications가 걸러 낸다.
      const ids = groupPeople({ people: state?.people || [], group: club, members: state?.members || [] })
        .map(p => p.profile_id).filter(Boolean);
      await notifyMeetingNew(club, me?.name || '', ids, date);
      showToast('모임을 만들었어요');
      return true;
    } catch (e) {
      console.error('[groups] 모임을 만들지 못했어요:', e);
      showToast(failText('모임을 만들지 못했어요', e));
      return false;
    }
  }, [state, me, baseQ.refresh]);

  // 모임 일정 삭제 — 만들 때와 같은 결이다(모임은 캐시에 넣지 않으므로 dropCache도
  // 한 벌 다시 읽기도 없다. 그 소모임의 모임만 다시 읽어 내 화면을 바로 맞춘다).
  // group_meetings는 실시간 발행 목록에 일부러 빠져 있어(0049) 남의 화면은 다음 진입에
  // 맞춰진다 — 여기서 실시간을 켜지 않는다.
  const removeMeeting = useCallback(async (meeting) => {
    try {
      // 활동 보고서(0093)의 드라이브 실체도 같이 정리한다 — 지우기 전에 든 값을 넘긴다(groups.deleteMeeting)
      await deleteMeeting(meeting.id, { folderId: meeting.drive_folder_id || null, files: meeting.files || [] });
      setMeetings(await fetchMeetings(meeting.group_id));
      baseQ.refresh();
      showToast('모임을 지웠어요');
      return true;
    } catch (e) {
      console.error('[groups] 모임을 지우지 못했어요:', e);
      showToast(failText('모임을 지우지 못했어요', e));
      return false;
    }
  }, [baseQ.refresh]);

  // 출석은 먼저 화면에 반영하고 실패하면 되돌린다(예배 출석과 같은 방식).
  // 쓰기는 배열 **전체**라 모임마다 한 줄로 세우고, 실패하면 그 한 번 누른 것만 되돌린다(services/optimistic.createSerialToggles · PITFALLS 70-b) —
  // 빨리 여러 번 누르면 늦게 닿은 옛 배열이 새 배열을 덮었고, 앞 쓰기의 실패가 뒤에 누른 것까지 지웠다.
  // 지금 배열은 렌더를 기다리지 않고 attNow가 들고 있다(줄이 비면 놓는다 — 그 뒤로는 모임 목록이 원본).
  const meetingsRef = useRef(meetings);
  meetingsRef.current = meetings;
  const attNow = useRef(new Map());
  const attendance = useMemo(() => createSerialToggles({
    get: (id) => (attNow.current.has(id) ? attNow.current.get(id)
      : (meetingsRef.current.find(m => m.id === id)?.attendance || [])),
    set: (id, arr) => {
      attNow.current.set(id, arr);
      setMeetings(rows => rows.map(m => (m.id === id ? { ...m, attendance: arr } : m)));
    },
    save: (id, arr) => saveMeetingAttendance(id, arr),
    onFail: (e) => {
      console.error('[groups] 모임 출석 변경 실패:', e);
      showToast(failText('모임 출석을 바꾸지 못했어요', e));
    },
  }), []);
  const toggleMeeting = useCallback(async (meeting, personId) => {
    await attendance.toggle(meeting.id, personId);
    if (!attendance.busy(meeting.id)) attNow.current.delete(meeting.id);
  }, [attendance]);

  // ── 지난 모임의 활동 보고서 (0093 · 시안 4-C) ─────────────────────────────
  // 올리는 길은 업무 첨부와 **한 벌**이다 — 큐(uploadQueue.runUploads · 열쇠 `meeting:<id>` · 동시 3 · 못 올린
  // 줄은 빨간 줄 + 다시 시도 · 탭 닫기 경고) → 폴더를 먼저(§6-29-h) → groups.uploadMeetingReport →
  // cloud.uploadMeetingFile → uploadOwnedFile(§6-29-u). 올라간 행은 그 자리에서 모임 행의 files에 넣는다 —
  // 큐가 줄을 빼는 순간(unstage)과 다시 읽기 사이에 줄이 깜빡 사라지지 않게. 모임은 캐시에 없으므로 그것으로 끝이다.
  const patchMeeting = useCallback((id, fn) => setMeetings(rows => rows.map(m => (m.id === id ? fn(m) : m))), []);
  const sendReports = useCallback((club, meeting, rows, { awaitCopy = false } = {}) => {
    let folderId = null;
    return runUploads({
      cardId: meetingQueueKey(meeting.id), rows,
      prepare: async () => {
        folderId = await ensureMeetingDriveFolder(club, meeting);
        if (folderId && !meeting.drive_folder_id) patchMeeting(meeting.id, m => ({ ...m, drive_folder_id: folderId }));
      },
      // ctl — 진행(줄의 퍼센트·막대)과 멈춤(줄의 X)을 드라이브 길까지 넘긴다(업무 첨부와 같은 길 · 2026-10-19 사용자 요청)
      send: async (file, _ctx, ctl) => {
        const row = await uploadMeetingReport(club, meeting, file, folderId, { awaitCopy, net: ctl });
        // 행이 선 뒤에 멈춘 줄 — 목록에 넣지 않고 그 자리에서 거둔다(업무 첨부 send와 같은 자리)
        if (ctl?.isCancelled()) {
          removeMeetingReport(row).catch(e => console.error('[groups] 멈춘 보고서를 거두지 못했다:', e));
          throw cancelledError();
        }
        // 폴더를 미리 못 잡았으면(스크립트가 path로 판 경우) 첫 파일에서 받아 둔다 — DB에는 rememberFolder가 적었다
        if (!folderId && row._driveFolderId) {
          folderId = row._driveFolderId;
          patchMeeting(meeting.id, m => ({ ...m, drive_folder_id: folderId }));
        }
        patchMeeting(meeting.id, m => ({ ...m, files: [...(m.files || []).filter(f => f.id !== row.id), row] }));
        return row;
      },
      onError: (file, e) => {
        console.error('[groups] 활동 보고서 올리기 실패:', e);
        showToast(failText(`'${file.name}'을(를) 올리지 못했어요`, e));
      },
    });
  }, [patchMeeting]);
  const report = useMemo(() => ({
    onPick: (club, meeting, fileList) => {
      const picked = Array.from(fileList || []);
      // 용량 초과는 여기서 걸러 낸다 — 상한은 config.js 한 곳이고 첨부·주보 파일과 같은 값이다
      picked.filter(f => f.size > MAX_UPLOAD_BYTES)
        .forEach(f => showToast(`'${f.name}'은(는) ${MAX_UPLOAD_MB}MB를 넘어 첨부하지 못했어요.`));
      const fits = picked.filter(f => f.size <= MAX_UPLOAD_BYTES);
      if (!fits.length) return;
      // 이름은 우리 이름으로 — '<소모임> 활동보고서(M월 D일).<확장자>'(작성 화면 엑셀과 같은 꼴 · 드라이브와 칸 모두 · 사용자 요청 2026-10-22) ·
      // 이 모임에 같은 이름이 있으면 뒤에 ' 2'·' 3'(영수증 낱장과 같은 번호 꼴)
      // 아직 올라가는 중인 줄의 이름도 센다 — 올라가기 전에 하나 더 고르면 두 파일이 같은 이름이 됐다
      const used = new Set([...(meeting.files || []), ...(uploadingByCard.get(meetingQueueKey(meeting.id)) || [])]
        .map(f => String(f.name || '').normalize('NFC')));
      const base = reportFileName(club, meeting).replace(/\.xlsx$/, '');
      const ok = fits.map(f => {
        const ext = (/\.([A-Za-z0-9]+)$/.exec(f.name) || [])[1]?.toLowerCase() || 'xlsx';
        let name = `${base}.${ext}`;
        for (let n = 2; used.has(name); n += 1) name = `${base} ${n}.${ext}`;
        used.add(name);
        return new File([f], name, { type: f.type, lastModified: f.lastModified });
      });
      // 보고서 양식 엑셀이면 작성 화면을 그 내용으로 채운다(사용자 요청 2026-10-22) — 작성 내용이 없는 모임만 · 첫 엑셀 하나.
      // 내용은 읽자마자(영수증 선택 뒤) 바로 둔다 — 드라이브 올리기(수 초)를 기다렸다 두면 그 사이 연 작성 화면이 빈 채였다(사용자 지적 2026-10-22).
      // 엑셀 파일은 올라간 뒤에 이 보고서의 파일로 적는다(file_id). 영수증은 작성 화면 저장과 같은 길로 드라이브에도.
      const xlsx = !formOf(meeting)?.saved_at && ok.find(f => /\.xlsx$/i.test(f.name));
      const reading = xlsx ? readReportDraft(xlsx).catch(e => { console.warn('[groups] 보고서 엑셀을 읽지 못했다:', e); return null; }) : null;
      // 양식 엑셀이면 사본이 선 뒤에 줄을 세운다 — 아래에서 행을 새 객체로 펴 넣으면 늦게 붙는 사본 id가 화면에 닿지 않는다(onSaveForm과 같은 이유)
      const uploading = sendReports(club, meeting, ok.map(stagedRow), { awaitCopy: !!xlsx });
      if (!reading) return;
      (async () => {
        let draft = await reading;
        if (!draft) return;
        // 손으로 만든 엑셀은 어느 그림이 영수증인지 모른다 — 올리는 동안 '영수증 선택' 시트로 고르게 한다(사용자 승인 시안 A-1)
        if (!draft.sorted && draft.photos.length) {
          const ids = new Set(await new Promise(resolve => setPicking({ photos: draft.photos, resolve })));
          setPicking(null);
          draft = { ...draft, photos: draft.photos.filter(p => !ids.has(p.id)), receipts: draft.photos.filter(p => ids.has(p.id)) };
        }
        let form;
        try {
          form = await importReportForm(meeting, { ...draft, receipts: nameReceipts(club?.name, meeting, draft.receipts) });
          patchMeeting(meeting.id, m => ({ ...m, report_form: { ...form, file_id: m.report_form?.file_id || null } }));
          showToast('엑셀 안에 있는 내용을 불러왔어요');   // 사용자 문구 2026-10-22
          const slips = (await Promise.all(form.receipts.map(r => receiptFile(r).catch(() => null)))).filter(Boolean);
          if (slips.length) sendReports(club, meeting, slips.map(stagedRow));
        } catch (e) {
          console.error('[groups] 올린 엑셀로 보고서를 채우지 못했다:', e);
          showToast(failText('보고서를 저장하지 못했어요', e));
          return;
        }
        // 이름은 NFC로 맞춰 비교한다 — 올리는 길(cloud/drive.js)이 NFC로 바꿔 적는데 아이폰·맥 파일 이름은 NFD라, 그대로 비교하면
        // 운영에서만 못 찾고 조용히 끝났다(사용자 지적 2026-10-22 — 게스트는 이름을 안 바꿔 통과했다)
        const want = xlsx.name.normalize('NFC');
        const row = (await uploading)?.find(r => String(r?.name || '').normalize('NFC') === want);
        if (!row) { console.warn('[groups] 올린 보고서 엑셀 행을 찾지 못해 파일로 적지 않았다:', want); return; }
        try { await markGenerated(meeting.id, row.id); } catch (e) { console.error('[groups] 올린 엑셀을 보고서 파일로 적지 못했다:', e); return; }
        patchMeeting(meeting.id, m => ({ ...m, report_form: m.report_form ? { ...m.report_form, file_id: row.id } : m.report_form,
          files: (m.files || []).map(f => (f.id === row.id ? { ...f, generated: true } : f)) }));
      })();
    },
    // '다시 시도' — 못 올린 줄을 같은 자리에서 다시 '올리는 중'으로 돌려 같은 길로 보낸다
    onRetry: (club, meeting, id) => {
      const row = failedRow(meetingQueueKey(meeting.id), id);
      if (row) sendReports(club, meeting, [row]);
    },
    // 줄을 먼저 빼고 서버에 알린다(첨부·주보 파일과 같은 순서 · §6-29-e) — 실패하면 되돌린다
    onRemove: async (meeting, row) => {
      patchMeeting(meeting.id, m => ({ ...m, files: (m.files || []).filter(f => f.id !== row.id) }));
      try {
        await removeMeetingReport(row);
      } catch (e) {
        console.error('[groups] 활동 보고서 지우기 실패:', e);
        patchMeeting(meeting.id, m => ({ ...m, files: [...(m.files || []).filter(f => f.id !== row.id), row] }));
        showToast(failText(`'${row.name}'을(를) 지우지 못했어요`, e));
      }
    },
    onGrantEdit: (row) => grantReportEditors(row),
    // 작성 화면 저장·제출(사용자 승인 시안 mock/b4 · 0117) — 작성 내용을 두고 엑셀을 만든 뒤 창을 닫고,
    // 엑셀은 보고서 칸의 올리기 길로 보낸다(진행 막대·멈춤·다시 시도 — 파일 올리기와 같은 줄). 다 올라가면 앞에 만든 엑셀을 걷는다.
    // 영수증은 드라이브 모임 폴더에도 낱장으로 — 같은 올리기 길로 엑셀과 함께(groups.receiptPlan 머리말 · 사용자 요청 2026-10-21)
    onSaveForm: async (club, meeting, draft, { submit }) => {
      const named = { ...draft, receipts: nameReceipts(club?.name, meeting, draft.receipts) };
      const { form, file } = await prepareReportForm(club, meeting, state?.people || [], named, { submit });
      const olds = (meeting.files || []).filter(f => isGenerated(meeting, f));
      const { send, drop } = receiptPlan(meeting, form.receipts);
      const slips = (await Promise.all(send.map(r => receiptFile(r)
        .catch(e => { console.error('[groups] 영수증을 꺼내지 못했다:', e); return null; })))).filter(Boolean);
      const slipNames = new Set(slips.map(f => f.name));
      patchMeeting(meeting.id, m => ({ ...m, report_form: form, files: (m.files || []).filter(f => !drop.some(d => d.id === f.id)) }));
      for (const d of drop) removeMeetingReport(d).catch(e => console.error('[groups] 뺀 영수증을 지우지 못했다:', e));
      // awaitCopy — 아래에서 행을 새 객체로 펴 넣으므로, 몇 초 뒤 사본 id를 원래 행에 적는 길(attachPreviewCopy)이 화면에 닿지 않는다.
      // 사본이 선 뒤에 줄을 세워야 저장 직후에도 표 미리보기가 열린다(사용자 지적 2026-10-22 '이 파일은 표로 볼 수 없어요')
      sendReports(club, meeting, [file, ...slips].map(stagedRow), { awaitCopy: true }).then(async (done) => {
        const row = done?.find(r => !slipNames.has(r.name));
        if (!row) return;
        try { await markGenerated(meeting.id, row.id); } catch (e) { console.error('[groups] 만든 보고서를 적지 못했다:', e); }
        patchMeeting(meeting.id, m => ({ ...m, report_form: m.report_form ? { ...m.report_form, file_id: row.id } : m.report_form,
          files: (m.files || []).filter(f => !olds.some(o => o.id === f.id)).map(f => (f.id === row.id ? { ...f, generated: true } : f)) }));
        for (const o of olds) await removeMeetingReport(o).catch(e => console.error('[groups] 앞 보고서를 걷지 못했다:', e));
      });
    },
  }), [sendReports, patchMeeting, state]);

  // 새 순의 순장도 같은 판정을 거친다(사용자 지시 2026-09-03). 피커가 이미 '어느 순에도
  // 없는 사람'만 올리므로 화면에서는 걸릴 일이 없고, 목록이 낡았을 때의 마지막 방어선이다.
  // 아직 없는 순이라 id가 없는 껍데기를 넘긴다 — 어느 구성원 줄과도 맞지 않는다.
  const newSun = useCallback(({ name, leaderPersonId }) => {
    const plan = leaderPlan({
      group: { id: null, name, leader_person_id: null, year }, personId: leaderPersonId,
      people: adminData?.people || [], suns: adminData?.suns || [], members: adminData?.members || [],
    });
    if (!plan.ok) return refuse(sunText('순을 만들지 못했어요', year), plan.why);
    // 순은 **같은 해 안에서만** 유일하다(0041) — 지난 해에 같은 이름이 있어도 만든다
    const taken = duplicateName({ groups: state?.allGroups || [], type: 'sun', name, year });
    if (taken) return refuse(sunText('순을 만들지 못했어요', year), taken);
    return run(sunText('순을 만들지 못했어요', year),
      () => createGroup({ type: 'sun', name, year, leaderPersonId }),
      `${name}${objectParticle(name)} 만들었어요`, dupNameText('sun', year));
  }, [run, refuse, year, adminData, state]);

  const renameSun = useCallback((group, name) => {
    const taken = duplicateName({
      groups: state?.allGroups || [], type: 'sun', name, year: group.year, exceptId: group.id,
    });
    if (taken) return refuse(sunText('순 이름을 바꾸지 못했어요', group.year), taken);
    return run(sunText('순 이름을 바꾸지 못했어요', group.year),
      () => saveGroup(group.id, { name }), sunText('순 이름을 바꿨어요', group.year), dupNameText('sun', group.year));
  }, [run, refuse, state]);

  // 순장 지정 — **저장하러 가기 전에 네 갈래를 판정한다**(groups.js leaderPlan · 사용자
  // 지시 2026-09-03). 이미 다른 순의 순장이거나 다른 순의 순원이면 세우지 않고 이유를
  // 말하고, 이 순의 순원이면 그대로 세우고(구성원 추가를 건너뛴다), 아무 순에도 없으면
  // 세운 뒤 이 순 구성원에 넣는다. 출석 정책(leads_sun_of)이 구성원을 보기 때문에
  // '리더인데 구성원이 아닌' 상태를 남기지 않는다(0037).
  const setLeader = useCallback((group, personId) => {
    const plan = leaderPlan({
      group, personId, people: adminData?.people || [],
      suns: adminData?.suns || [], members: adminData?.members || [],
    });
    if (!plan.ok) return refuse(sunText('순장을 지정하지 못했어요', group.year), plan.why);
    if (plan.same) return true;
    return run(sunText('순장을 지정하지 못했어요', group.year), async () => {
      await saveGroup(group.id, { leader_person_id: personId || null });
      if (plan.addMember) await addMember(group.id, personId);
    }, plan.name ? `${plan.name}님을 ${group.name} ${sunText('순장으로', group.year)} 지정했어요` : sunText('순장을 비웠어요', group.year));
  }, [run, refuse, adminData]);

  // **순 편성의 넣기·옮기기·빼기는 먼저 화면에 선다**(2026-10-15 · PITFALLS 55-f). 예전에는 쓰기 + 한 벌 다시 읽기를 다
  // 기다린 뒤에야 바뀌어서, 누른 뒤 아무 표시 없이 멈춰 있다가 이름이 사라졌다 다시 나타났다. 지금은 바뀔 모양(sunOps)을
  // 따로 들고 있다가 그릴 때 구성원 목록에 얹고(applySunOps — 소모임 순서 clubOrder와 같은 길), 다시 읽는 동안 그 순의 줄을
  // 흐리게 둔다(busySuns). 다시 읽은 한 벌에는 같은 모양이 이미 있으므로 얹기는 겹쳐도 같은 답이다(멱등). 실패하면 얹은 것을
  // 걷고(되돌림) 토스트 — 옮기기는 넣기가 되고 빼기가 막힌 반쪽일 수 있어 한 벌을 다시 읽어 서버 모양을 그린다.
  const [sunOps, setSunOps] = useState([]);
  const opSeq = useRef(0);
  const runSunOp = useCallback(async (op, ...args) => {
    const id = ++opSeq.current;
    setSunOps(ops => [...ops, { ...op, id }]);
    const ok = await run(...args);
    setSunOps(ops => ops.filter(o => o.id !== id));
    if (!ok) refresh();
    return ok;
  }, [run, refresh]);
  const sunMembers = useMemo(() => applySunOps(adminData?.members || [], sunOps), [adminData, sunOps]);
  // 새가족 보드의 순은 언제나 올해 것(state) — 순 편성의 연도 고르기와 상관없다
  const welcomeMembers = useMemo(() => applySunOps(state?.members || [], sunOps), [state, sunOps]);
  const busySuns = useMemo(() => new Set(sunOps.flatMap(o => [o.from, o.to]).filter(Boolean)), [sunOps]);

  const addSunMember = useCallback((group, personId) => {
    const name = state?.people.find(p => p.id === personId)?.name || '';
    return runSunOp({ to: group.id, personId }, sunText('순원을 넣지 못했어요', group.year), () => addMember(group.id, personId),
      name ? `${name}님을 ${group.name}에 넣었어요` : sunText('순원을 넣었어요', group.year),
      name ? `${name}님은 이미 ${group.name} ${sunText('순원이에요', group.year)}` : sunText('이미 그 순의 순원이에요', group.year));
  }, [runSunOp, state]);

  const moveSunMember = useCallback((group, toGroupId, person) => runSunOp({ from: group.id, to: toGroupId, personId: person.id },
    sunText('순을 옮기지 못했어요', group.year), () => moveMember(group.id, toGroupId, person.id), `${person.name}님의 ${sunText('순을', group.year)} 옮겼어요`,
    `${person.name}님은 ${sunText('이미 그 순의 순원이에요', group.year)}`), [runSunOp]);

  const dropSunMember = useCallback((group, person) => runSunOp({ from: group.id, personId: person.id },
    sunText('순원을 제외하지 못했어요', group.year), () => removeMember(group.id, person.id), `${person.name}님을 ${sunText('순에서', group.year)} 제외했어요`), [runSunOp]);

  // ── QR·알림으로 들어온 자리 ───────────────────────────────────────────────
  // `/?p=groups&g=<소모임 id>`면 그 소모임 상세를 열고, `&apply=1`이면 신청까지 한다.
  // 가입 신청 QR(components/ClubQr.jsx)이 이 주소로 보내고, 로그인이 필요하면 auth가
  // 그 자리를 기억했다가 돌려준다 — 여기서는 이미 로그인된 화면만 본다.
  //
  // **세 걸음이다.** ① 값은 마운트(그리고 종에서 누른 신호)에 곧바로 집어 온다.
  // ② 한 벌(state)에 그 소모임이 보이면 **바로 연다** — 사람이 화면에서 기다리는 것은
  //    그 페이지다. ③ 신청은 **내가 누구인지 확정된 뒤에** 판정하고, 그때 값을 비운다.
  //
  // ③을 따로 뗀 이유(사용자 보고 2026-09-08 — "QR로 해당 소모임 페이지까지 이동은
  // 되는데 가입 신청 목록에는 들어가지 않는다"): 예전에는 state가 있으면 그 프레임에
  // 곧바로 entry를 비우고 신청까지 판정했다. 그런데 **화면이 처음 그리는 한 벌은 캐시일
  // 수 있고**(services/cache.js는 지난 한 벌을 먼저 그리고 뒤에서 다시 읽는다), 그
  // 한 벌의 `perms.myPerson`은 지난번에 읽어 둔 값이다 — 계정이 명단에 이어지기 전에
  // 담겼거나 그때 `fetchMyPerson`이 빈손으로 왔으면 null이라, 실제로는 이어져 있는데도
  // '청년 명단과 계정이 아직 연결되지 않았어요'가 뜨고 **신청은 사라진다**(entry를 이미
  // 비운 뒤라 다시 시도할 길이 없다). 소모임 목록도 같다 — 캐시에 없는 새 소모임이면
  // '찾지 못했어요'가 뜬다. 그래서 판정은 **새로 읽은 한 벌**을 기다린다.
  const entryTick = useEntryQuery();
  const [entry, setEntry] = useState(null);
  const openedRef = useRef(null);
  // 알림이 가리키는 **내 순 탭의 한 주보**(entryQuery의 note · guide). 노트 공유 알림은 그 주보의
  // 공유 노트를, 가이드 고정 알림은 그 주보의 가이드를 편다 — 값이 없으면 두 구역은 저마다의
  // 기본(가장 최근 · 고정된 것)을 연다. 매번 새 객체라 같은 알림을 두 번 눌러도 다시 편다.
  const [mineFocus, setMineFocus] = useState(null);
  const [welcomeFocus, setWelcomeFocus] = useState(null);   // 새가족 알림이 가리키는 카드
  useEffect(() => {
    const g = entryOf('g');
    const ap = entryOf('apply');
    if (g) setEntry({ g, apply: ap === '1' });
    const note = entryOf('note');
    const guide = entryOf('guide');
    if (note || guide) {
      setTab('mine'); setOpenClubId(null); setCreating(null);
      setMineFocus({ note: note || '', guide: guide || '' });
    }
    // 새가족 알림(0121 · link '/?p=groups&tab=welcome&wc=<카드 id>') — 새가족 탭을 열고 그 카드 창을 띄운다(매번 새 객체 — 같은 알림을 두 번 눌러도)
    const wtab = entryOf('tab');
    const wc = entryOf('wc');
    if (wtab === 'welcome' || wc) {
      setTab('welcome'); setOpenClubId(null); setCreating(null);
      setWelcomeFocus({ id: wc || '' });
    }
  }, [entryTick]);

  // 지금 그리는 한 벌이 **캐시가 아니라 방금 읽어 온 것**인가(cache.js의 stale 신호).
  const bundleFresh = !baseQ.loading && !baseQ.stale;

  useEffect(() => {
    if (!entry || !state) return;
    const club = (state.clubs || []).find(c => c.id === entry.g);
    // ② 찾는 즉시 연다. **한 딥링크는 한 번만 연다** — 아니면 '목록으로'를 눌러도
    //    다음 렌더에 상세가 되돌아온다(entry는 ③이 끝날 때까지 살아 있다).
    if (club && openedRef.current !== entry) {
      openedRef.current = entry;
      setTab('club');
      setOpenClubId(club.id);
    }
    // ③ 아직 판정할 수 없으면 **entry를 들고 기다린다**(위 주석)
    if (!bundleFresh && (!club || (entry.apply && !me))) return;
    setEntry(null);
    if (!club) { showToast(failText('소모임을 열지 못했어요', { human: '그 소모임을 찾지 못했어요' })); return; }
    if (!entry.apply) return;
    // 명단에 이어지지 않은 계정은 신청할 사람(person)이 없다 — RLS도 같은 자리에서
    // 막는다(0035 club_applications: person_id = my_person_id).
    if (!me) {
      showToast(failText('가입 신청을 못 했어요', { human: '청년 명단과 계정이 아직 연결되지 않았어요' }));
      return;
    }
    if (myGroupIds(me, state.clubs || [], state.members || []).includes(club.id)) {
      showToast('이미 이 소모임에 있어요');
      return;
    }
    if ((state.apps || []).some(a => a.group_id === club.id && a.person_id === me.id)) {
      showToast('이미 신청했어요');
      return;
    }
    // 신청이 들어가면 run()이 한 벌을 다시 읽는다(refresh — dropCache('groups') 뒤
    // baseQ·adminQ·mineQ). 그래서 내 '신청 대기' 칩과 소모임장의 '가입 신청 N건'이
    // 새로고침 없이 그 자리에서 선다.
    applyTo(club, '소모임 신청이 완료되었어요!');
  }, [entry, state, me, bundleFresh, applyTo]);

  // ── 그리기 ────────────────────────────────────────────────────────────────
  const years = useMemo(() => yearOptions(state?.allGroups || []), [state]);
  // 끌어 놓은 순서가 있으면 그것으로 세운다(위 reorderClubList 주석)
  const clubs = useMemo(() => {
    const list = state?.clubs || [];
    if (!clubOrder) return list;
    const at = new Map(clubOrder.map((id, i) => [id, i]));
    return [...list].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  }, [state, clubOrder]);
  const openClub = useMemo(
    () => clubs.find(c => c.id === openClubId) || null,
    [clubs, openClubId],
  );

  const tabs = useMemo(() => {
    const list = [['mine', '내 나무'], ['club', '소모임']];
    if (perms?.canManageSun) list.push(['sun', '나무 편성']);
    // 새가족 정착 보드 — 웰컴팀·리더진·교역자·마스터만(groups.groupPerms canSeeWelcome · DB는 0120 can_see_welcome)
    if (perms?.canSeeWelcome) list.push(['welcome', '새가족']);
    return list;
  }, [perms]);

  if (!state) return LOADING;
  const active = tabs.some(([k]) => k === tab) ? tab : 'mine';

  return (
    <div className="groups-screen dc-screen pb-6">
      {/* 탭 줄도 아래 카드와 같은 폭 안에 선다 — 왼쪽 끝에 두면 내용과 세로선이 어긋난다.
          '새 …'는 이 줄의 오른쪽에 둔다: 따로 한 줄을 차지하면 버튼만 떠 있게 보인다. */}
      <div className="flex items-center gap-2 pb-3.5">
        <Segmented className="flex p-[3px] rounded-md shrink-0" items={tabs} value={active}
          onPick={key => { setTab(key); setCreating(null); setMineFocus(null); }}
          btnClassName="groups-tab px-3.5 py-[6px] rounded-sm text-[12.5px] font-semibold transition-colors" />
        <span className="flex-1" />
        {/* 아이콘과 글자 사이는 gap 하나로만 벌린다 — 글자를 span으로 감싸지 않으면
            JSX의 앞 공백이 그대로 남아 버튼마다 사이가 달라진다(groupsParts WITH_ICON) */}
        {active === 'club' && !openClub && !board && !creating && canCheckSupport(perms) && (
          <button type="button" onClick={() => setBoard(true)} data-report-board-open=""
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line bg-surface text-[11.5px] font-semibold text-fg hover:bg-surface-hover transition active:scale-95`}>
            <ClipboardList size={13} /><span>보고서 현황</span>
          </button>
        )}
        {active === 'club' && !openClub && !board && perms.canCreateClub && !creating && (
          <button type="button" onClick={() => setCreating('club')}
            className={`club-new-open ${WITH_ICON} px-3 py-1.5 rounded-md bg-accent text-white text-[11.5px] font-semibold transition active:scale-95`}>
            <Plus size={13} /><span>새 소모임</span>
          </button>
        )}
        {active === 'welcome' && (
          <button type="button" onClick={() => setJoinQr(true)} data-join-qr-open=""
            // QR 보기는 확정이 아니라 연한 단(UI 다듬기 2026-10-26 · §8 진한 accent = 확정 · 멤버 '가입 QR'도 무채색)
            className={`${WITH_ICON} px-3 py-1.5 rounded-md bg-accent-weak text-accent-text text-[11.5px] font-semibold transition active:scale-95`}>
            <QrCode size={13} /><span>새가족 QR</span>
          </button>
        )}
        {active === 'sun' && !creating && (
          <button type="button" onClick={() => setCreating('sun')}
            className={`sun-new-open ${WITH_ICON} px-3 py-1.5 rounded-md bg-accent text-white text-[11.5px] font-semibold transition active:scale-95`}>
            <Plus size={13} /><span>{sunText('새 순', year)}</span>
          </button>
        )}
      </div>

      {/* 가이드는 **순 카드 밑**이다(사용자 지시 2026-09-03 — 처음에는 위에 두었다).
          이 탭의 주인은 내 순이고, 가이드는 그 순으로 무엇을 할지에 대한 딸린 섹션이다.
          위에 두면 탭을 열자마자 AI 종이 세 장이 화면을 채우고 순 명단이 접혀 내려갔다.
          가이드의 기준 예배는 '가장 최근 발행 주일 예배'(service)이고, 출석 줄은 다른
          예배를 본다(attService — 위 mineQ 주석). 2026-09-08에 갈라졌다. */}
      {baseFailed && (
        <Empty className="groups-load-failed" mark={<PeopleMark />} title={BASE_FAIL}>
          <FailTail reason={errorReason(baseQ.error)}
            onRetry={() => { setRetryOf(baseQ.error); baseQ.refresh(); }} />
        </Empty>
      )}

      {active === 'mine' && !baseFailed && (
        <>
          {/* 출석 줄은 **자리부터 잡는다** — 첫 진입(캐시 없음)에 아무것도 안 그리면
              값이 도착하는 순간 카드가 한 줄만큼 튄다. loading은 노트·가이드와 같은
              신호를 쓴다(useSettled — 도착한 프레임에 바로 풀린다, §6-9-ad). */}
          <MySunPanel myPerson={me} sun={sun} people={state.people} members={state.members}
            service={attService} present={present} loading={!mineSettled} />
          {/* 노트와 가이드는 **한 덩이로** 뜬다(한 키·한 스켈레톤 — 위 주석). 순 카드
              밑이다: 이 탭의 주인은 내 순이고 가이드는 그 순으로 무엇을 할지다. 위에
              두면 탭을 열자마자 AI 종이 세 장이 화면을 채우고 명단이 접혀 내려갔다. */}
          {mineSettled && !guideWait ? (
            <>
              {!!sun && <SunNotesSection notes={mineQ.data?.notes || []} onShare={shareNote} focus={mineFocus} />}
              {/* 가이드 본문은 **패널이 읽는다** — 기준 주보를 사람이 고르므로(0055·사용자
                  스펙 2026-09-08) 한 벌을 미리 읽어 두는 것으로는 모자란다. 여기서 주는 것은
                  고를 수 있는 주보들과 기본값(고정 · 없으면 가장 최근 주일)이다. 저장·고정
                  뒤에는 캐시를 비우고 한 벌을 다시 읽어 다음 진입에도 새 값이 먼저 선다. */}
              {/* 볼 자격이 없으면 패널이 어차피 null을 그린다 — 부품을 받지도 않는다(위 GuidePanel). */}
              {SUN_GUIDE_ON && GuidePanel && (
                <GuidePanel service={service} perms={guidePerms}
                  services={mineQ.data?.guideServiceList || []}
                  pinnedServiceId={mineQ.data?.pinnedGuide || ''}
                  loading={mineQ.loading} focus={mineFocus}
                  onChanged={() => { dropCache('groups:mine'); mineQ.refresh(); }} />
              )}
            </>
          ) : MINE_SKELETON}
        </>
      )}

      {active === 'club' && !baseFailed && board && !openClub && (
        <ClubReportBoard year={Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 4))}
          me={perms?.myPerson?.name || ''} people={state.people} onBack={() => setBoard(false)}
          onOpenClub={(c) => { setOpenClubId(c.id); }} />
      )}
      {/* 폰의 '보고서 현황'은 목록 위 한 줄 — 머리줄에 두면 탭·'새 소모임'와 함께 글자가 두 줄로 꺾였다(375 · 2026-10-21) */}
      {active === 'club' && !baseFailed && !openClub && !board && !creating && canCheckSupport(perms) && (
        <button type="button" onClick={() => setBoard(true)} data-report-board-open-m=""
          className="md:hidden w-full mb-3 flex items-center gap-2 px-4 py-3 rounded-lg bg-surface shadow-soft text-left transition active:scale-[.99]">
          <ClipboardList size={15} className="shrink-0 text-fg-muted" />
          <span className="flex-1 text-[13px] font-semibold text-fg">보고서 현황</span>
          <ChevronRight size={15} className="shrink-0 text-fg-faint" />
        </button>
      )}
      {active === 'club' && !baseFailed && !(board && !openClub) && (
        <ClubsPanel clubs={clubs} people={state.people} members={state.members} apps={state.apps}
          nextMeet={state.nextMeet || {}}
          perms={perms} openClub={openClub} meetings={meetings}
          meetingsLoading={meetingsLoading}
          meetingsFail={meetingsFail ? { reason: errorReason(meetingsFail), onRetry: () => setMeetingsTry(n => n + 1) } : null}
          creating={creating === 'club'} closingCreate={closingCreate} onCloseCreate={shutCreate}
          onOpen={g => setOpenClubId(g.id)} onBack={() => setOpenClubId(null)}
          onCreateClub={newClub} onEditClub={editClub} onApply={apply} onCancelApply={cancelApply}
          onAccept={accept} onDecline={decline}
          onAddMember={addClubMember} onRemoveMember={dropClubMember} onReorder={reorderClubList}
          onCreateMeeting={newMeeting} onToggleMeeting={toggleMeeting} onDeleteMeeting={removeMeeting} report={report} />
      )}

      {/* 지난 해를 처음 고르면 그 해 편성이 오는 동안 잠깐 비어 있다. 예전에는 그때
          **구역째** 스켈레톤으로 갈아 끼워서 방금 누른 연도 고르개가 사라졌다가 돌아왔다.
          이제 껍데기(연도 줄·만들기 칸)는 그대로 서 있고 순 목록 자리만 스켈레톤이다. */}
      {active === 'welcome' && (
        <WelcomeBoard suns={state.suns || []} members={welcomeMembers} people={state.people || []}
          meName={perms?.myPerson?.name || ''} onChanged={refresh} focus={welcomeFocus} />
      )}
      {joinQr && <JoinQrModal initial="newcomer" onClose={() => setJoinQr(false)} />}
      {picking && <ReceiptPicker photos={picking.photos} onDone={picking.resolve} />}

      {active === 'sun' && !baseFailed && (
        <SunAdminPanel year={year} years={years} loading={!adminData}
          suns={adminData?.suns || []} people={adminData?.people || []}
          members={sunMembers} busy={busySuns} onYear={setYear}
          creating={creating === 'sun'} closingCreate={closingCreate} onCloseCreate={shutCreate}
          onCreateSun={newSun} onRenameSun={renameSun} onSetLeader={setLeader}
          onAddMember={addSunMember} onMoveMember={moveSunMember} onRemoveMember={dropSunMember} />
      )}
    </div>
  );
}
