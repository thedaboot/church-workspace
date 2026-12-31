import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Church, ChevronRight, ClipboardCheck, ExternalLink, History, ListChecks, ListMusic,
  Lock, Map as MapIcon, PencilLine, Users } from 'lucide-react';
import { useStore } from '../store/workspaceStore.js';
import { selectCurrentUser, selectMyTasks, selectTasksList, selectProjectsList } from '../store/selectors.js';
import { useEnterStagger } from '../hooks/useEnterStagger.js';
import { Skeleton } from '../components/media.jsx';
import { CARD, CARD_STYLE, Empty, BTN } from '../components/groupsParts.jsx';
import { errorReason } from '../services/errorText.js';
import { ISO_TODAY, byDue } from './dashboardParts.jsx';
import { isOpen, isOverdue } from '../services/taskCounts.js';
import { kstToday, shortDayLabel, fetchSchedule, fetchMyEntry, countSharedEntries, shiftDay } from '../services/word.js';
import { loadPassage } from '../services/bible.js';
import { kindLabel, formatServiceDate, fetchServices, fetchAttendance, fetchAttendanceCounts, pastSunday, countsSince, HOME_SERVICE_COLS,
  kstNow, attendanceOpen, ATTEND_OPEN_HM } from '../services/worship.js';
import { sundayMode, yearAgoWindow, pickYearAgo, footprintYear, ACTIVITY_SINCE } from '../services/homeMoments.js';
import { isCloudEnabled } from '../services/supabaseClient.js';
import { fetchActivityBetween } from '../services/moments.js';
import { guestActivityRows } from '../services/tabRank.js';
import { fetchGroupPerms, fetchGroupsRoster, mySun, groupPeople, countSunSharedNotesByService, attendanceSunday } from '../services/groups.js';
import { useCached, pruneCache, readCache, writeCache } from '../services/cache.js';
import { fetchPeople, fetchRoles, honorificsOf } from '../services/people.js';
import { realNameOf } from '../services/serviceView.js';
import { useLiveRefresh, refreshTouched } from '../services/liveV2.js';
import { mdDot } from '../utils.js';
import { Cut, cutSet, Showcase } from './showcase.jsx';
import { FootprintPage, SkelLine } from './footprint.jsx';
import { ensureHandoverDemo } from '../services/handoverStore.js';
import logoLight from '../assets/logo-light.webp';
import logoDark from '../assets/logo-dark.webp';

// ============================================================================
// v2 홈 — 교회 생활 한 화면 (docs/V2.md §3 · IA A안의 첫 탭)
// ----------------------------------------------------------------------------
// 모바일 하단 바의 첫 탭이자 **앱의 첫 화면**이다(App.jsx activeMenu 기본값 'home').
//
// **여기서 새로 만드는 저장 자리도, 새로 짜는 조회도 없다.** 세 줄기가 이미 가진
// 서비스를 조립만 한다 — 말씀(fetchSchedule·fetchMyEntry) · 예배(fetchServices) ·
// 모임(fetchGroupPerms·fetchGroupsRoster) · 업무(스토어 셀렉터). 줄기가 바뀌면 홈은
// 저절로 따라간다. 반대로 홈이 자기 셈을 갖기 시작하면 같은 숫자가 두 곳에서 갈린다.
//
// **다섯 갈래를 따로 잡는다.** 한 줄기가 넘어져도 나머지 카드는 그대로 서야 한다 —
// 홈은 첫 화면이라 여기서 빈 화면이 뜨면 앱이 죽은 것처럼 보인다.
//
// **카드는 있는 것만 선다.** 게스트 모드(클라우드 없음)에서는 세 서비스가 전부 빈 값을
// 주므로 카드가 하나도 없을 수 있고, 그때는 인사말 + 빈 자리 한 줄이다.
// **못 읽은 카드는 빠지지 않는다**(시안 B4 · 2026-10-15) — 같은 크기로 남아 실패를 말한다(FailCard).
//
// 오늘의 기준이 둘인 이유: QT·예배는 **한국 시간**(services/word.js kstToday), 업무
// 마감은 업무 화면과 같은 브라우저 로컬(dashboardParts.ISO_TODAY)이다. 각 카드가
// 자기 줄기와 같은 값을 봐야 같은 날짜가 두 화면에서 다르게 읽히지 않는다.
//
// 카드 껍데기(CARD·CARD_STYLE)는 예배·모임 화면과 같은 한 벌이고 값은
// dashboardParts의 Card와 같다 — 화면마다 카드 모서리·선이 달라지지 않게.
//
// **머리에 히어로가 선다**(사용자 피드백 2026-09-02 — "홈의 특성이 없고 너무 휑해서
// 놀랐다 … 웹앱의 대표 홈페이지다"). 카드 넷만 있던 화면은 데스크톱에서 아래 2/3이
// 통째로 비었다. 히어로는 상자를 두르지 않는다 — App.jsx가 화면 위쪽에 이미 파스텔
// 글로우(`.app-glow`)를 깔아 두었고, 그 위에 불투명한 판을 얹으면 그 글로우가 히어로
// 자리에서만 사라져 오히려 어긋난다. 캐릭터 그림이 배경 없는 투명 webp라서 라이트·
// 다크 어디에 놓아도 그대로 얹힌다.
// ============================================================================

// 캐릭터 — `public/chars/sparkle-wave.webp` **한 장**(203×168, 배경 투명).
//
// 사용자 피드백 세 번을 지나 여기 왔다(2026-09-03): 큰 일러스트 한 장 → "너무 크다"
// → 작은 마크 → "밍밍하다" → 컷 다섯 장 무리 → **"캐릭터는 홈에 딱 하나만"**.
// 그래서 시각별로 컷을 바꾸던 것도 없앴다 — 그림은 언제나 이 한 장이다.
// **인사말은 그대로 시각에 따라 바뀐다**(아래 heroGreeting).
//
// 크기는 높이로만, 그리고 원본 이하로만 준다. 폭을 함께 적어 두는 이유는 캐싱이 아니라
// **자리 잡기**다 — width/height가 없으면 그림이 도착하는 순간 아래 카드가 밀려난다.
//
// **레티나에서 실제로 그려지는 픽셀은 CSS 높이 × dpr이다.** 1x 컷(203×168)만 있을 때
// 140px로 두었더니 280px까지 늘어나 흐려졌다(사용자 지적 2026-09-03 — "화질이 구려
// 보인다"). 지금은 컷마다 `@2x`(2배, 406×336)가 있어서 `srcset`으로 갈라 주고 상한을
// 140px로 되돌렸다(2x 화면 280px ≤ 336px). `image-rendering`은 손대지 않는다(auto) —
// 억지로 픽셀을 세우면 파스텔 그라디언트가 더 상한다.
// 컷(Cut · cutSet)은 views/showcase.jsx 한 벌이다 — 쇼케이스 블록과 히어로가 같이 쓴다.
const HERO_CUT = { src: '/chars/sparkle-wave.webp', w: 203, h: 168 };

// 인수인계(components/handover.jsx · 0109) — 게스트 시연이면 처음 여는 브라우저에 시연 명단·업무를 심는다(클라우드는 아무것도 안 한다)
ensureHandoverDemo();
// 카드 부품은 늦게 싣는다 — 넘기는 사람·인수자에게만 서는 카드라 첫 번들에 얹지 않는다(첫 페인트 뒤에 줄을 한 번 읽는다)
const HandoverHomeCards = React.lazy(() => import('../components/handover.jsx').then(m => ({ default: m.HandoverHomeCards })));

// 히어로 컷은 **번들이 읽히는 순간** 받기 시작한다. 홈은 첫 화면이라 이 그림이 가장
// 먼저 보여야 하는데, 리액트가 트리를 다 그린 뒤에야 <img>가 생겨서 그만큼 늦었다.
// index.html의 <link rel=preload>가 정석이지만 그 파일은 이 회차의 소유가 아니라
// 여기서 한 줄로 대신한다(브라우저 캐시에 들어가므로 <img>는 그것을 그대로 쓴다).
// `/chars/*`는 vercel.json에서 1년 불변이라 두 번째 방문부터는 네트워크가 없다.
if (typeof Image !== 'undefined') {
  const pre = new Image();
  pre.srcset = cutSet(HERO_CUT.src);
  pre.src = HERO_CUT.src;
}

// 인사말은 시각에 따라 바뀐다. 담백한 존댓말 한 줄이고 느낌표·이모지를 붙이지 않는다(§8).
// 이름이 없는 계정(아직 이름을 안 적은 사람)에는 이름 자리를 비운 문장을 쓴다 —
// '님, 안녕하세요'처럼 앞이 잘린 줄이 되지 않게. 기준은 QT·예배 카드와 같은 한국
// 시간이다(브라우저 시간대로 재면 나라마다 다른 인사말이 뜬다).
// 네 구간이다(사용자 결정 2026-09-03 — 처음엔 셋이었다). 경계는 여기 한 곳뿐이다.
export function heroSlot(hour) {
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';   // 23시 ~ 다음 날 6시
}
// 문구는 사용자가 정한 그대로다(2026-09-03). 이름 자리와 문장의 앞뒤가 구간마다
// 다르므로(아침·밤은 앞, 낮·저녁은 뒤) 한 틀로 합치지 않는다.
const HERO_GREETINGS = {
  morning: (who) => (who ? `좋은 아침이에요, ${who}님` : '좋은 아침이에요'),
  day: (who) => (who ? `${who}님, 기쁜 날이에요` : '기쁜 날이에요'),
  evening: (who) => (who ? `${who}님, 아름다운 밤이에요` : '아름다운 밤이에요'),
  night: (who) => (who ? `고생이 많아요, ${who}님` : '고생이 많아요'),
};
export const heroGreeting = (hour, name = '') => HERO_GREETINGS[heroSlot(hour)](String(name || '').trim());

const kstHour = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }));
// 주일 모드 · 지난 해의 오늘 · 발자취가 보는 '지금'(KST 'YYYY-MM-DD HH:mm:ss'). **개발 서버에서만** 검사가
// `window.__kstNow`로 시각을 정할 수 있다(tests/home — 08시·13:30·12월을 기다릴 수 없다). 배포 빌드에서는
// import.meta.env.DEV가 거짓이라 이 갈래가 통째로 빠진다(workspaceStore의 window.__store와 같은 관례).
const momentNow = () => (import.meta.env?.DEV && typeof window !== 'undefined' && window.__kstNow) || kstNow();

// 배경 글로우 — 캐릭터의 파스텔(하늘·라벤더)과 같은 계열이다. **토큰으로 만든다**:
// accent-weak·tag-purple은 다크에서 어두운 남색·보라로 바뀌므로 테마를 저절로 따라간다
// (index.css의 `.app-glow`는 생색을 쓰고 다크에서 opacity로 눌러 두었는데, 그 파일은
// 이 회차의 소유가 아니라 건드리지 않았다 — 겹쳐도 둘 다 아주 옅어 서로 먹지 않는다).
// blur가 아니라 radial-gradient다(§4.2 — 큰 블러 레이어는 모바일 래스터 비용이 크다).
const HERO_GLOW = {
  backgroundRepeat: 'no-repeat',
  maskImage: 'linear-gradient(to bottom, #000 62%, transparent)',
  WebkitMaskImage: 'linear-gradient(to bottom, #000 62%, transparent)',
  backgroundImage: [
    'radial-gradient(52rem 24rem at 22% 6%, color-mix(in srgb, var(--app-accent-weak) 92%, transparent), transparent 70%)',
    'radial-gradient(40rem 20rem at 80% 0%, color-mix(in srgb, var(--app-tag-purple) 62%, transparent), transparent 72%)',
    'radial-gradient(34rem 18rem at 52% 92%, color-mix(in srgb, var(--app-tag-pink) 42%, transparent), transparent 74%)',
  ].join(','),
};

// ponytail: 태그라인은 사용자가 정한 문구 그대로다(2026-09-03). '다붓하다'(정답게,
// 매우 가깝게 붙어 있다)의 뜻을 그대로 풀어 쓴 줄이다.
const TAGLINE = '정답게, 매우 가깝게 붙어 함께 걷는 공동체';

// 홈에 세울 예배 한 건 — **발행된 주보 중 날짜가 가장 최근인 것**이다(앞으로 올 날짜도
// 포함한다). 사용자 결정 2026-09-14. 예전에는 '다가오는 것 중 가장 이른 것, 없으면 가장
// 최근에 지난 것'이었고 작성 중인 주보도 셌는데, 그러면 아직 손보는 중인 주보가 첫
// 화면에 서서 정해지지도 않은 설교 제목을 보여 줬다(작성 중 주보는 편집 자격자에게만
// 오지만 — RLS 0036 — 그 사람들에게도 홈은 **정해진 것**을 보는 자리다).
// 발행본이 하나도 없으면 null이고, 그러면 이 카드는 아예 서지 않는다(church.service가
// null일 때의 길 그대로 — orderedSlots가 그 자리를 뺀다).
// 종류는 가리지 않는다: 금요 예배만 발행돼 있으면 그것이 홈에 서고, 무슨 예배인지는
// kindLabel이 말한다(결정 14).
// 날짜가 없거나 모양이 깨진 행은 애초에 세지 않는다 — 문자열 비교로 줄을 세우기 때문에
// 그런 행 하나가 맨 앞을 차지하면 홈이 엉뚱한 주보를 편다.
// **오늘을 보지 않는다.** 미래·과거를 가르던 자리가 없어졌다 — 오늘이 하는 일은 이제
// 카드 라벨을 고르는 것뿐이고, 그 셈은 아래 homeWorshipLabel 한 곳이다.
export function pickService(services = []) {
  return (services || [])
    .filter(s => s?.status === 'published' && /^\d{4}-\d{2}-\d{2}$/.test(String(s?.service_date || '')))
    .sort((a, b) => b.service_date.localeCompare(a.service_date))[0] || null;
}

// 예배 카드의 머리 글자 — **주보 날짜가 정한다**(사용자 결정 2026-09-14). 예전에는
// '돌아오는 주 예배'로 박혀 있어서, 발행본이 지난주 것뿐인 주간에도 카드가 앞날을
// 가리키는 말을 했다. 셋으로 갈린다:
//   · 오늘보다 앞 → '지난 예배'
//   · 오늘        → '오늘 예배'
//   · 오늘보다 뒤 → '다가오는 예배'   (두 주 뒤라도 아직 안 온 예배다)
//
// **주를 보지 않는다**(사용자 결정 2026-09-18). 2026-09-14~18에는 '이번 주 / 다음 주'로
// 갈랐는데 주의 시작을 어디로 두든 한쪽이 틀렸다: 월요일 시작이면 금요일에 보는 다가오는
// 주일이 '이번 주 예배'가 되고(사용자 신고 — 9/18 금에 9/20 주보가 '이번 주 예배'),
// 주일 시작이면 월요일에 보는 어제 주일이 '이번 주 예배'로 남는다. 게다가 예배는 주일만이
// 아니라 금요 열정 예배도 있어서(§7), 주 단위 말은 금요 예배 주보에 애초에 안 맞는다.
// 오늘과 주보 날짜만 견주면 두 문제가 같이 없어지고 주 경계 셈이 통째로 빠진다.
// 무슨 예배인지는 바로 아래 메타 줄(kindLabel)이 말한다.
//
// 오늘은 언제나 한국 시간(kstToday)이고 여기서 새 시간대 셈을 만들지 않는다.
// **Date를 만들지 않는다** — `YYYY-MM-DD`는 자리 수가 고정이라 문자열 비교가 곧 날짜
// 비교다(pickService의 정렬과 같은 근거다). 시간대에 하루가 밀릴 자리가 아예 없어진다.
export function homeWorshipLabel(iso, today = kstToday()) {
  const date = String(iso || '');
  const base = String(today || '');
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!ok(date) || !ok(base)) return '';
  if (date < base) return '지난 예배';
  return date === base ? '오늘 예배' : '다가오는 예배';
}

// **카드에 고정 최소 높이를 주지 않는다.** 한때 네 카드에 같은 min-height를 걸었더니
// 줄이 둘뿐인 카드 아래가 통째로 비었다(사용자 지적 2026-09-03, 두 번). 카드는 내용
// 만큼만 서고, **같은 행의 두 카드만** 그리드가 서로 맞춰 준다(items-stretch는 행마다
// 따로 계산된다 — 행끼리는 달라도 된다). 그래서 오늘의 QT·예배 행은 두 줄
// 높이이고, 내 업무·내 순 행은 업무 건수만큼(최대 네 줄) 높다.
//
// 행이 과하게 커지지 않는 것은 내 업무의 줄 수 상한이 막는다.
const TASK_ROWS = 3;

// ── 홈 카드의 날짜 표기 (사용자 결정 2026-09-03 — 두 자리 연도) ─────────────
// 문자열을 그대로 쪼갠다 — `new Date('2026-09-06')`은 UTC 자정이라 시간대에 따라
// 하루가 밀린다(§0019의 'MM-DD' 관례와 같은 이유).
const ymd = (iso) => /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));

// '2026-09-06' → '26년 9월 6일 (일)'  (예배 메타 줄)
// **주보 화면과 같은 한 벌**(worship.formatServiceDate)이다 — 예전에는 여기에 요일 표와
// 정규식을 또 두어서, 홈과 예배가 같은 날짜를 다르게 적을 수 있는 짝이 둘이었다.
// 다른 점은 하나: 못 읽는 값에 빈 글자를 준다(홈 메타는 `filter(Boolean)`으로 도막을
// 통째로 빼고, 예배 카드는 적힌 글자를 그대로 보여 준다).
export function homeDateLabel(iso) {
  return ymd(iso) ? formatServiceDate(iso) : '';
}

// '2026-09-04' → '26. 9. 4.'  (내 업무 줄의 마감). 마감이 없으면 '미정'이다 —
// '없어요'로 끝나는 짧은 부정을 쓰지 않는다(§8).
export function homeDueLabel(iso) {
  const m = ymd(iso);
  return m ? `${m[1].slice(2)}. ${+m[2]}. ${+m[3]}.` : '미정';
}
// 한 줄로 자르는 한 벌 — 카드의 모든 줄이 이 규칙을 쓴다(높이가 흔들리지 않게).
// **`block`이 빠지면 자르지 못한다.** `overflow`도 `text-overflow`도 인라인 상자에는
// 걸리지 않아서, `whitespace-nowrap`만 남은 긴 줄이 잘리는 대신 카드 밖으로 흘러나갔다
// (사용자 지적 2026-09-06 — 예배 카드 메타). 카드가 그만큼 넓어진 것은 격자 쪽 일이다
// (아래 .home-cards). `min-w-0`은 flex 안에서 쓸 때다: flex 항목의 기본 최소 폭이
// 내용 폭이라, 이게 없으면 잘리는 대신 형제를 밀어낸다(내 순 카드의 이름 + 순장).
const ONE_LINE = 'block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap';



// ── 카드 껍데기 ─────────────────────────────────────────────────────────────
// 통째로 눌리는 카드. 화살표는 언제나 보인다 — hover에서만 나타나는 조작은 터치
// 기기에 없는 것과 같다(§8).
function LinkCard({ className, slot, enter = 'dc-card', label, icon: Icon, onOpen, delay, title, focus, meta }) {
  return (
    <button
      type="button" onClick={onOpen} title={title} data-slot={slot} data-state="ready"
      // 높이 셈: 제목 줄 18 + 8 + 본문 42 + 6 + 꼬리 17 + 패딩 = 네 카드가 같은 높이.
      // **flex flex-col + justify-start이라야 한다.** 버튼은 내용을 세로 가운데에
      // 놓는 상자(anonymous flex box)를 갖고 있어서, 같은 행의 옆 카드가 더 높아
      // 이 카드가 늘어나면 **제목 줄까지 통째로 아래로 내려간다** — 그래서 카드마다
      // 화살표 높이가 달라 보였다(사용자 지적 2026-09-03 · 실측 410 / 571px).
      // **items-stretch도 적어 둔다.** 낡은 Blink(카카오 인앱 웹뷰가 이 축이다)는 UA
      // 스타일시트에서 button에 align-items:flex-start를 걸어 둔다 — 그러면 제목 줄이
      // 글자 폭만큼만 서서 화살표가 카드 오른쪽 끝이 아니라 라벨 바로 옆에 붙는다
      // (실측 Chromium 131). 요즘 크롬·사파리는 안 그렇지만 여기서 못 박아 둔다.
      // 호버는 **쇼케이스 블록과 같은 결**이다(사용자 요청 2026-09-07 — "기존 업무 쪽이랑
      // 결 맞게"). 예전에는 `transition-[translate,box-shadow]`만 적혀 있고 그 두 값을
      // 바꾸는 규칙이 없어서 전이가 아무 일도 하지 않았다. 카드 넷은 통째로 눌리는 버튼이니
      // 쇼케이스와 똑같이 살짝 떠오른다(내 업무 카드는 통짜 버튼이 아니라 안 떠오른다 —
      // 눌리지 않는 것이 떠오르면 누를 수 있는 것처럼 보인다).
      className={`home-card ${className} ${enter} flex flex-col items-stretch justify-start w-full text-left p-4 md:p-[18px] ${CARD} transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-elevated active:scale-[.995]`}
      style={{ ...CARD_STYLE, animationDelay: `${delay}ms` }}
    >
      {/* 제목 줄 — 아이콘 · 라벨 · (오른쪽 끝) 화살표. 화살표는 이 줄 안에 있고
          내용 높이와 무관하다. 네 카드가 같은 줄 높이를 갖도록 h를 못 박는다. */}
      <span className="home-card-head flex items-center justify-between gap-1.5 h-[18px] mb-2">
        <span className="flex items-center gap-1.5 min-w-0">
          <Icon size={13} className="text-fg-faint shrink-0" />
          <span className="text-[11.5px] font-semibold text-fg-muted truncate">{label}</span>
        </span>
        <ChevronRight size={14} className="home-card-go text-fg-faint shrink-0" />
      </span>
      {/* 본문은 **초점 한 줄 + 메타 한 줄**이다(사용자 지적 2026-09-03 — "줄바꿈이 너무
          많아 무엇을 봐야 할지 고민하게 된다"). 예전에는 칩·날짜·부제·상태를 각각 줄로
          쌓아서 카드마다 읽을 순서가 달랐다. 지금은 눈이 굵은 줄에 먼저 닿고, 나머지는
          가운뎃점으로 이어 붙인 한 줄이다. 높이를 못 박아 네 카드가 같은 구조다. */}
      <span className="home-card-body block">
        {/* 데스크톱은 규격 단계로 한 칸씩 크게(16.5 · 12.5 — UI 다듬기 2026-10-26): 1440 폭의 넓은 카드에 15·12px가 앉아
            '큰 판에 작은 글'로 보였다. 폰은 그대로다. 줄 높이는 22.5px로 묶는다 — 못 읽은 카드의 제목 줄과 같아야 같은 행 높이가 안 흔들린다(PITFALLS 58-a). */}
        <span className={`home-card-focus block text-[15px] md:text-[16.5px] md:leading-[22.5px] font-extrabold text-fg tracking-[-0.3px] ${ONE_LINE}`}>
          {focus}
        </span>
        <span className="home-card-meta block mt-1 text-[12px] md:text-[12.5px] leading-[1.45] text-fg-muted">
          {meta}
        </span>
      </span>
    </button>
  );
}

// ── 카드 3 · 내 업무 ────────────────────────────────────────────────────────
// 카드 머리는 목록으로, 줄은 그 업무 창으로 간다 — 그래서 이 카드만 통짜 버튼이
// 아니다(버튼 안에 버튼을 넣을 수 없다).
function TasksCard({ tasks, today, onOpenList, onOpenTask, delay, slot, enter = 'dc-card' }) {
  // 남은 업무 = 완료·상시 빼고(taskCounts.isOpen) — 내 업무 화면의 'N건 남음'과 같은 수
  const open = useMemo(() => tasks.filter(isOpen), [tasks]);
  // 가까운 마감 **셋까지**. 마감이 없는 업무는 byDue가 뒤로 보낸다(목록 화면과 같은
  // 규칙). 넘치는 것은 세지 않고 마지막 줄에 '+N건 더'로 접는다 — 업무가 쌓일수록
  // 이 카드만 자라서 옆 카드와 높이가 어긋났다(사용자 지적 2026-09-03).
  const near = useMemo(() => [...open].sort(byDue).slice(0, TASK_ROWS), [open]);
  const more = open.length - near.length;
  return (
    <div data-slot={slot} data-state="ready"
      className={`home-card home-tasks ${enter} flex flex-col items-stretch justify-start p-4 md:p-[18px] ${CARD}`}
      style={{ ...CARD_STYLE, animationDelay: `${delay}ms` }}>
      {/* 다른 세 카드와 같은 제목 줄이다 — 아이콘 · 라벨 · 오른쪽 끝 화살표, 높이 18px */}
      <button type="button" onClick={onOpenList}
        className="home-card-head w-full flex items-center justify-between gap-1.5 h-[18px] mb-2 text-left">
        <span className="flex items-center gap-1.5 min-w-0">
          <ListChecks size={13} className="text-fg-faint shrink-0" />
          <span className="text-[11.5px] font-semibold text-fg-muted">내 업무</span>
          <span className="home-task-count text-[11.5px] font-semibold text-fg tabular-nums">{open.length}건</span>
        </span>
        <ChevronRight size={14} className="home-card-go text-fg-faint shrink-0" />
      </button>
      {/* 줄은 셋까지 + '+N건 더' 한 줄 — 업무가 몇 건이든 이 칸은 더 자라지 않는다. */}
      <div className="home-tasks-body">
        {near.length ? near.map(t => (
          <button
            key={t.id} type="button" onClick={() => onOpenTask(t)}
            className="home-task-row w-full flex items-center gap-3 h-[21px] px-2 -mx-2 rounded-[6px] text-left hover:bg-surface-hover transition-colors"
          >
            {/* 날짜 칸은 **줄바꿈 없이 가장 긴 날짜가 들어가는 폭**이다. 44px(w-11)로
                두었더니 '26. 9. 13.'처럼 두 자리 날짜에서 줄이 접혀 21px 줄 밖으로
                삐져나왔다(사용자 지적 2026-09-06). 가장 긴 표기는 '27. 11. 28.'이고
                이 글꼴·크기에서 57.5px다 — 60px면 어떤 날짜도 한 줄이다. 폭을 못 박는
                이유는 그대로다: 세 줄의 제목이 같은 자리에서 시작해야 한다. */}
            <span className="home-task-due shrink-0 w-[60px] whitespace-nowrap text-[11.5px] font-bold tabular-nums"
              style={{ color: isOverdue(t, today) ? 'var(--app-tag-red-fg)' : 'var(--app-ink-muted)' }}>
              {homeDueLabel(t.dueDate)}
            </span>
            <span className="flex-1 min-w-0 text-[12.5px] font-semibold text-fg truncate">{t.title}</span>
          </button>
        )) : (
          // 사용자가 고른 문구다(§8) — 없는 것을 세는 문장 대신 끝난 상태를 그대로 말한다
          <p className="home-tasks-clear text-[12.5px] text-fg-muted leading-[21px]">다 정리되었어요</p>
        )}
        {/* 넘치는 건수는 **오른쪽 끝 한 줄**이다(사용자 지적 2026-09-07 — 줄바꿈으로
            어색하게 보인다). 예전에는 왼쪽에 붙은 `<p>`라, 세 줄의 날짜 칸 아래에 글자만
            덩그러니 남아 네 번째 업무 줄이 반쯤 그려진 것처럼 읽혔다. 지금은 카드 오른쪽
            끝에 서서 제목 줄의 화살표와 같은 세로선에 맞고, **눌리면 목록으로 간다** —
            화살표가 붙은 것은 눌려야 한다(§6-9-j). 카드 넷의 규칙(초점 1줄 + 메타 1줄,
            화살표는 오른쪽 끝)은 그대로다. 글자 크기·색은 제목 줄의 라벨과 같다. */}
        {more > 0 && (
          <div className="home-tasks-more mt-1 flex justify-end">
            <button type="button" onClick={onOpenList}
              className="home-tasks-more-go inline-flex items-center gap-0.5 h-[15px] text-[11.5px] font-semibold text-fg-muted whitespace-nowrap hover:text-fg transition-colors">
              {`+${more}건`}
              <ChevronRight size={12} className="shrink-0" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 랜딩 쇼케이스는 views/showcase.jsx다(카드 넷 아래 네 블록) ──

// ── 오늘의 예배 (주일 모드 · 사용자 결정 2026-09-25 · 목업 '은혜와 리듬' 3번) ────────────
// 발행된 주보의 날짜가 오늘(KST)이면 08:00~자정(homeMoments.sundayMode) 예배 카드가 격자 맨 앞에서
// **두 칸**을 차지하고 말씀 · 찬양 · 광고 · 출석을 한 장에 담는다. 08시 뒤에 발행되면 발행된 주보를
// 읽는 순간부터 켜진다(주보 실시간이 예배 목록을 다시 읽는다). 머리 글자는 기존 '오늘 예배'
// (homeWorshipLabel) 그대로다. 13:30(worship.ATTEND_OPEN_HM) 전에는 찬양이 앞, 뒤에는 출석이 앞 —
// 순서만 바뀐다. 내 순 카드는 출석 칸으로 들어가 격자에서 빠진다(orderedSlots의 sunday).
// **히어로 캐릭터(HERO_CUT)는 그대로 선다**(사용자 확인 — 캐릭터가 사라지면 안 된다).
//
// 찬양 줄은 **주보에 적힌 제목 한 줄 그대로**다('팀 - 제목' 표기는 주보 쪽 순수 함수가 따로 맡는다).
// 찬양 칸 머리는 `찬양 인도 OOO 형제`다(사용자 결정 2026-09-25 · 가운뎃점은 2026-09-30에 걷었다 — 주보 상세의
// '찬양 인도 OOO'와 같은 말). 평소 홈 예배 카드에는 싣지 않는다(2026-10-02 다시 뺐다). 이름은 주보 상세와 같은 규칙 — 명단 본명 +
// 호칭(serviceView.realNameOf · people.honorificsOf). 명단을 못 읽으면 주보에 적힌 글자 그대로.
// 광고는 **주보 종이 2쪽과 같은 모양**이다(components/paper.jsx ServiceSheetTwo — 사용자 요구
// 2026-09-25: 목업에서 본문이 빈 광고가 가운데로 떠서 오류로 보였다). 번호 칸 · 왼쪽 정렬 · 제목 굵게 +
// 본문은 줄바꿈 그대로, 본문이 빈 광고는 제목만 같은 들여쓰기로. 제목도 본문도 없는 줄은 뺀다.
const TODAY_PART = 'home-today-part min-w-0 px-4 pt-3 pb-3.5 md:px-[18px] border-t border-line first:border-t-0 lg:border-t-0 lg:border-l lg:first:border-l-0';
const PART_LABEL = 'home-today-label flex items-center justify-between gap-1.5 mb-1.5 text-[11px] font-bold text-fg-muted';
const LINE_BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-[11.5px] font-semibold text-fg whitespace-nowrap hover:bg-surface-hover transition-colors';
export const noticeRows = (rows) => (Array.isArray(rows) ? rows : [])
  .map(n => ({ title: String(n?.title || '').trim(), body: String(n?.body || '').trim() }))
  .filter(n => n.title || n.body);

function TodayWorshipCard({ service, open, att, leader = '', onOpen, onOpenSun, delay, enter = 'dc-card' }) {
  const songs = (Array.isArray(service.songs) ? service.songs : []).filter(s => String(s?.title || '').trim());
  const notices = noticeRows(service.notices);
  const playlist = String(service.praise_playlist_url || '').trim();
  const parts = {
    songs: songs.length ? (
      <div key="songs" data-part="songs" className={TODAY_PART}>
        <p className={PART_LABEL}>
          <span className="home-today-songs-head min-w-0 truncate">{leader ? `찬양 인도 ${leader}` : '찬양'}</span>
          {playlist ? (
            <a href={playlist} target="_blank" rel="noreferrer"
              className="home-today-playlist shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline">
              <ListMusic size={12} className="shrink-0" />재생목록
            </a>
          ) : null}
        </p>
        <ol className="list-none p-0 m-0">
          {songs.map((s, i) => {
            const link = String(s.link || '').trim();
            const body = (
              <>
                <span className="w-[14px] shrink-0 text-[11px] font-bold text-fg-muted tabular-nums">{i + 1}</span>
                <span className="home-today-song flex-1 min-w-0 truncate">{s.title}</span>
                {link ? <ExternalLink size={12} className="shrink-0 text-fg-faint" /> : null}
              </>
            );
            return (
              <li key={i}>
                {link
                  ? <a href={link} target="_blank" rel="noreferrer" className="flex items-center gap-2 h-[26px] text-[12.5px] text-fg hover:text-accent-text">{body}</a>
                  : <span className="flex items-center gap-2 h-[26px] text-[12.5px] text-fg">{body}</span>}
              </li>
            );
          })}
        </ol>
      </div>
    ) : null,
    notices: notices.length ? (
      <div key="notices" data-part="notices" className={TODAY_PART}>
        <button type="button" onClick={onOpen} className={`${PART_LABEL} w-full text-left`}>
          <span>광고</span><ChevronRight size={13} className="shrink-0 text-fg-faint" />
        </button>
        <ol className="home-today-notices list-none p-0 m-0">
          {notices.map((n, i) => (
            <li key={i} data-notice="" className="flex gap-2 py-[3px] text-[12.5px] leading-[1.6] text-left">
              <span className="w-[14px] shrink-0 text-[11px] font-bold text-fg-muted tabular-nums pt-[2px]">{i + 1}</span>
              <span className="min-w-0 break-words">
                {n.title ? <span className="block font-bold text-fg">{n.title}</span> : null}
                {n.body ? <span className="block whitespace-pre-line text-fg-secondary">{n.body}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
    ) : null,
    // 출석 — 13:30 전에는 잠긴 표시만, 뒤에는 우리 순의 오늘 참석 수. 순이 없는 계정은 전체 수만.
    // 버튼은 그 주보 상세로 간다(출석 체크는 순장에게만 — 체크할 수 있는 사람만 보게).
    att: (
      <div key="att" data-part="att" className={TODAY_PART}>
        <button type="button" onClick={att.sunName ? onOpenSun : onOpen} className={`${PART_LABEL} w-full text-left`}>
          <span className="min-w-0 truncate">{att.sunName ? `출석 · ${att.sunName}` : '출석'}</span>
          <ChevronRight size={13} className="shrink-0 text-fg-faint" />
        </button>
        {!open ? (
          <>
            <span data-att-lock="" className="inline-flex items-center gap-1 px-2 py-[3px] rounded-full bg-surface-hover text-[11px] font-bold text-fg-muted">
              <Lock size={11} className="shrink-0" />{`${ATTEND_OPEN_HM}부터`}
            </span>
            {att.sunName ? (
              <p className={`mt-2 text-[12px] text-fg-muted ${ONE_LINE}`}>
                {[`${att.count}명`, att.present != null && !att.presentToday ? `지난 주일 ${att.present}명 참석` : ''].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </>
        ) : (
          <>
            {att.sunName ? (
              <p data-att-count="" className="leading-none">
                <span className="text-[22px] font-extrabold text-fg tracking-[-0.6px] tabular-nums">{att.presentToday ? att.present : 0}</span>
                <span className="text-[12px] font-semibold text-fg-muted">{` / ${att.count}명 참석`}</span>
              </p>
            ) : null}
            <p className={`mt-1.5 text-[12px] text-fg-muted ${ONE_LINE}`}>
              {['이번 주일', att.total ? `전체 ${att.total}명` : '', att.leaderName ? `숲지기 ${att.leaderName}` : ''].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {att.amLeader ? <button type="button" onClick={onOpen} className={LINE_BTN}><ClipboardCheck size={13} className="shrink-0" />출석 체크</button> : null}
              <button type="button" onClick={onOpen} className={LINE_BTN}><PencilLine size={13} className="shrink-0" />예배 노트</button>
            </div>
          </>
        )}
      </div>
    ),
  };
  const order = open ? ['att', 'songs', 'notices'] : ['songs', 'notices', 'att'];
  return (
    <div data-slot="worship" data-state="ready" data-today={open ? 'after' : 'before'}
      className={`home-card home-today ${enter} md:col-span-2 flex flex-col items-stretch overflow-hidden ${CARD}`}
      style={{ ...CARD_STYLE, animationDelay: `${delay}ms` }}>
      <button type="button" onClick={onOpen} title="예배로"
        className="home-today-top block w-full text-left p-4 pb-3.5 md:p-[18px] md:pb-4">
        <span className="home-card-head flex items-center justify-between gap-1.5 h-[18px] mb-2">
          <span className="flex items-center gap-1.5 min-w-0">
            <Church size={13} className="text-fg-faint shrink-0" />
            <span className="text-[11.5px] font-semibold text-fg-muted truncate">{homeWorshipLabel(service.service_date, service.service_date)}</span>
          </span>
          <ChevronRight size={14} className="home-card-go text-fg-faint shrink-0" />
        </span>
        <span className="home-today-title block text-[17px] font-extrabold text-fg tracking-[-0.3px] leading-snug">
          {service.title || '설교 제목 미정'}
        </span>
        <span className={`home-today-meta mt-1 text-[12px] leading-[1.45] text-fg-muted ${ONE_LINE}`}>
          {[kindLabel(service.kind), service.passage_ref || '', service.preacher || ''].filter(Boolean).join(' · ')}
        </span>
      </button>
      <div className="home-today-grid grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,.9fr)] border-t border-line">
        {order.map(k => parts[k]).filter(Boolean)}
      </div>
    </div>
  );
}

// ── 지난 해의 오늘 · 한 해의 발자취 입구 (목업 '은혜와 리듬' 7·8번 · 사용자 결정 2026-09-25) ──────
// 태그라인 아래 알약 한 줄. 모양은 날짜 칩과 같은 껍데기다. 발자취 기간(12월 둘째 주일~1월 6일)에는
// 발자취 입구가 이 자리를 쓴다(homeMoments.footprintYear).
// 지난 해의 오늘은 **모두에게 같은 줄**이다 — 누르면 그 창에 마감·완료가 걸린 업무 셋까지 펴지고,
// 줄은 업무 창으로, 머리는 그 프로젝트로 간다(보관된 것이어도). activity가 2026-07-25부터라 창(±7일)이
// 처음 닿는 2027-07-18 전에는 안 보이는 것이 정상이다.
const PILL = 'home-pill inline-flex items-center gap-1.5 max-w-full mt-3 pl-3 pr-2 py-[5px] rounded-full text-[12px] text-fg-muted shadow-soft transition-colors hover:bg-surface-hover';

function YearAgoPill({ pick, onOpenProject, onOpenTask }) {
  const [open, setOpen] = useState(false);
  const { project, window: win, tasks } = pick;
  return (
    <>
      <button type="button" data-year-ago="" aria-expanded={open} onClick={() => setOpen(o => !o)} className={PILL} style={CARD_STYLE}>
        <History size={13} className="shrink-0 text-fg-faint" />
        <span className="shrink-0">작년 이맘때</span>
        <b className="min-w-0 truncate font-bold text-fg">{project.title}</b>
        <ChevronRight size={14} className={`shrink-0 text-fg-faint transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div data-year-ago-panel="" className="mx-auto mt-2.5 max-w-[340px] text-left p-2 rounded-lg border border-line bg-surface shadow-elevated">
          <button type="button" data-year-ago-project="" onClick={() => onOpenProject(project)}
            className="w-full flex items-center justify-between gap-2 px-1.5 pt-0.5 pb-1.5 text-[11px] font-bold text-fg-muted text-left hover:text-fg transition-colors">
            <span className="min-w-0 truncate">{`${win.year} · ${project.title}`}</span>
            <ChevronRight size={13} className="shrink-0" />
          </button>
          {tasks.map(({ task, date }) => (
            <button key={task.id} type="button" data-year-ago-task={task.id} onClick={() => onOpenTask(task)}
              className="w-full flex items-center gap-2 p-1.5 rounded-md text-left text-[12.5px] text-fg hover:bg-surface-hover transition-colors">
              <span className="w-[52px] shrink-0 text-[11.5px] font-bold text-fg-muted tabular-nums">{mdDot(date)}</span>
              <span className="min-w-0 truncate">{task.title}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// ── 한 해의 발자취(나만 보는 한 장)는 views/footprint.jsx다 ──

// ── 자리를 지키는 스켈레톤 카드 ─────────────────────────────────────────────
// **카드와 같은 상자, 같은 줄 높이**다. 예전에는 카드 줄 전체를 104px짜리 회색 상자 넷으로
// 대신했는데, 갈래가 하나라도 도착하면 그 통짜 스켈레톤이 통째로 사라지고 **있는 카드만**
// 섰다 — 늦게 오는 갈래가 나중에 자기 자리로 끼어들며 이미 읽던 카드를 아래로 밀었다
// (사용자 지적 2026-09-07). 지금은 자리마다 따로 서고, 그 자리의 갈래가 도착할 때
// 그 칸만 내용으로 바뀐다. 줄 하나는 footprint.jsx의 SkelLine(같은 줄 높이 뼈대)이다.
// wide: 주일 모드의 예배 자리 — 오늘의 예배 카드(TodayWorshipCard)와 같은 두 칸이다.
function CardSkeleton({ slot, delay, enter = 'dc-card', wide = false }) {
  return (
    <div data-slot={slot} data-state="wait" aria-hidden="true"
      className={`home-skel home-skel-${slot} ${enter}${wide ? ' md:col-span-2' : ''} flex flex-col items-stretch justify-start w-full p-4 md:p-[18px] ${CARD}`}
      style={{ ...CARD_STYLE, animationDelay: `${delay}ms` }}>
      {/* 라벨 자리 — 카드의 제목 줄과 같은 18px 칸 */}
      <span className="home-skel-head flex items-center h-[18px] mb-2">
        <span className="relative block h-[10px] w-[54px]"><Skeleton className="w-full h-full rounded-[4px]" /></span>
      </span>
      <span className="home-skel-body block">
        <SkelLine className="home-skel-focus text-[15px] md:text-[16.5px] md:leading-[22.5px] font-extrabold tracking-[-0.3px]" w="58%" />
        <SkelLine className="home-skel-meta mt-1 text-[12px] md:text-[12.5px] leading-[1.45]" w="84%" />
      </span>
    </div>
  );
}

// ── 못 읽은 자리의 카드 (시안 B4 · 사용자 승인 2026-10-15) ───────────────────────
// 캐시 없는 첫 읽기가 실패하면 그 자리에 **같은 크기의 카드**가 선다 — 머리 줄(아이콘 · 라벨)은 그대로,
// 화살표 자리에 '다시 시도'(작은 단 BTN · 머리 줄 높이를 늘리지 않게 -my), 본문은 초점·메타 두 줄 자리에
// 제목(무엇을 못 받았는지)과 이유(errorReason)다. 예배·모임 화면의 실패 자리와 같은 두 줄이다(§8 · D2).
// 통짜 버튼이 아니다(안에 버튼이 있다) — 눌리지 않는 카드는 떠오르지 않는다(LinkCard 주석).
// 다시 시도는 **그 갈래만** 다시 읽는다(useCached.refresh). 읽는 동안 버튼만 잠근다.
function FailCard({ slot, label, icon: Icon, title, reason, onRetry, delay, enter = 'dc-card' }) {
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try { await onRetry(); } finally { setBusy(false); }
  };
  return (
    <div data-slot={slot} data-state="fail" role="alert"
      className={`home-card home-${slot} load-failed ${enter} flex flex-col items-stretch justify-start w-full text-left p-4 md:p-[18px] ${CARD}`}
      style={{ ...CARD_STYLE, animationDelay: `${delay}ms` }}>
      <span className="home-card-head flex items-center justify-between gap-1.5 h-[18px] mb-2">
        <span className="flex items-center gap-1.5 min-w-0">
          <Icon size={13} className="text-fg-faint shrink-0" />
          <span className="text-[11.5px] font-semibold text-fg-muted truncate">{label}</span>
        </span>
        <button type="button" onClick={retry} disabled={busy} className={`load-fail-retry shrink-0 -my-1.5 -mr-1 ${BTN}`}>다시 시도</button>
      </span>
      {/* 줄 높이는 LinkCard의 초점(15px 줄)·메타(12px × 1.45) 자리와 같게 — 카드가 실패로 바뀌어도 격자가 흔들리지 않는다 */}
      <span className="home-card-body block">
        <span className={`load-fail-title block text-[13.5px] leading-[22.5px] font-semibold text-fg ${ONE_LINE}`}>{title}</span>
        <span className={`load-fail-reason block mt-1 text-[12px] leading-[1.45] text-fg-muted ${ONE_LINE}`} title={reason}>{reason}</span>
      </span>
    </div>
  );
}

// ── 카드 자리 넷의 차례 ─────────────────────────────────────────────────────
// 순서는 docs/V2.md §3 그대로 고정이다 — 오늘의 QT · 예배 · 내 업무 · 내 순.
// 갈래마다 상태가 셋이다:
//   · 'wait'  — 아직 안 왔다(캐시도 없다)  → 그 자리에 스켈레톤 카드
//   · 'ready' — 와서 보여줄 것이 있다        → 내용
//   · 'none'  — 와서 보니 보여줄 것이 없다    → 그때 자리를 뺀다
//   · 'fail'  — 캐시 없는 첫 읽기가 실패했다   → 같은 크기의 실패 카드(제목 · 이유 · 다시 시도)
// 'none'만 목록에서 빠지므로 남은 카드가 격자의 빈 칸을 차례로 메운다(1열 · md 2열).
// **'wait'을 빼면 안 된다** — 그게 예전의 버그다(늦은 갈래가 나중에 끼어들어 자리가 밀렸다).
// **'fail'을 'none'으로 떨어뜨리면 안 된다**(시안 B4 · 2026-10-15) — 예전에는 못 읽은 카드가 통째로 빠져서
// 실패가 '없음'으로 읽혔고, 셋 다 못 읽으면 '아직 올라오지 않았어요'가 거짓으로 섰다(§8 읽기 실패 자리).
// 'fail'은 'ready'보다 먼저 본다 — 주일 모드는 지난 날 캐시(svcHint)로도 켜지는데, 예배 목록을 못 읽은 채
// 'ready'로 서면 오늘 주보 없이 오늘의 예배 카드를 그리려 든다(PITFALLS 58-a).
const SLOT_ORDER = ['qt', 'worship', 'tasks', 'sun'];
// **예배 날(주일 모드)에는** 예배가 맨 앞에서 두 칸을 차지하고 내 순은 그 카드의 출석 칸으로 들어간다
// (사용자 결정 2026-09-25) — 격자에는 오늘의 QT · 내 업무 한 쌍이 남는다(짝이 홀수로 남지 않게).
const SUNDAY_ORDER = ['worship', 'qt', 'tasks'];
export function orderedSlots(branch = {}, { sunday = false } = {}) {
  return (sunday ? SUNDAY_ORDER : SLOT_ORDER)
    .map((key) => {
      const b = branch[key] || {};
      return { key, state: b.loading ? 'wait' : b.failed ? 'fail' : (b.has ? 'ready' : 'none') };
    })
    .filter(s => s.state !== 'none');
}

export function HomeView({ onNavigate, onTaskClick, onOpenLink }) {
  const currentUser = useStore(selectCurrentUser);
  const myTasks = useStore(selectMyTasks);
  // 화면이 서 있는 동안 날짜가 흔들리지 않게 한 번만 잡는다(자정을 넘겨도 홈을 다시
  // 열면 새 날짜다 — App이 화면을 바꿀 때마다 이 뷰를 다시 마운트한다).
  const [day] = useState(kstToday);
  const [squish, setSquish] = useState(false);   // 다붓이를 누른 순간(K2)
  // 인사말이 보는 시각. 날짜와 같이 **한 번만** 잡는다 — 렌더마다 다시 재면
  // 구간 경계(heroSlot의 6·10·18·23시)를 넘는 순간 리렌더 하나 때문에 인사말이 바뀐다.
  const [hour] = useState(kstHour);
  const year = Number(day.slice(0, 4)) || new Date().getFullYear();
  // 주일 모드·지난 해의 오늘·발자취가 보는 '지금' — 인사말처럼 **한 번만** 잡는다(보는 동안 카드가 바뀌지 않게).
  // 지난 해의 오늘은 업무 셈과 같은 **로컬 날짜**다(§8) — 검사가 시각을 정했으면 그 날짜.
  const [nowK] = useState(momentNow);
  const momentDay = (import.meta.env?.DEV && typeof window !== 'undefined' && window.__kstNow) ? nowK.slice(0, 10) : ISO_TODAY();
  // 홈 안의 한 장 — 'footprint'면 발자취 화면(App의 전역 화면이 아니다)
  const [page, setPage] = useState('home');

  // **캐시가 있으면 그것을 먼저 그린다**(사용자 요청 2026-09-03 — "매번 스켈레톤이
  // 아니라 캐시된 값이 먼저 보이게"). services/cache.js의 useCached가 마지막에 읽은
  // 값을 즉시 돌려주고 뒤에서 다시 읽어 갈아 끼운다. 스켈레톤은 **캐시가 하나도 없는
  // 첫 진입**에만 나온다. 홈은 하루에 여러 번 여는 첫 화면이라 여기가 가장 크게 체감된다.
  //
  // **갈래를 셋으로 나눈 채로 둔다**(예전 Promise.all 하나에서). 하나가 실패해도 나머지
  // 카드는 서고, 키가 따로라 QT는 날짜별·순은 연도별로 캐시가 걸린다. 실패는 콘솔에
  // 원문으로 남기고 **다시 던진다** — 실패한 값을 캐시에 넣으면 다음 진입에서 그 빈
  // 값이 먼저 그려진다.
  const loud = (what, fn) => async () => {
    try { return await fn(); } catch (e) { console.error(`[home] ${what}을 받지 못했어요:`, e); throw e; }
  };

  // 본문 첫 절까지 같이 싣는다 — 구절 번호만 있으면 카드의 둘째 줄이 늘 비어 있다
  // (사용자 지적 2026-09-03 — "오늘의 QT·내 순은 아래가 빈다"). 성경은 정적 파일이라
  // 게스트에서도 읽히고, 캐시에 함께 들어가서 다음 진입에는 네트워크가 없다.
  // 열쇠에 날짜가 들어 있어 **어제 열쇠는 다시 읽힐 일이 없다** — 새로 읽을 때 오늘 것만 남기고
  // 치운다(안 치우면 날마다 한 벌씩 localStorage에 쌓인다 · 2026-09-24). 예배 목록 열쇠도 같다.
  const qtQ = useCached(`home:qt:${day}`, loud('오늘 본문', async () => {
    pruneCache('home:qt:', `home:qt:${day}`);
    // 나눔 수는 곁줄이다 — 못 읽으면 그 도막만 안 선다(0과 같은 모양 · 카드는 그대로)
    const [qt, entry, shared] = await Promise.all([
      fetchSchedule(day), fetchMyEntry(day), countSharedEntries(day).catch(() => 0),
    ]);
    let first = '';
    if (qt?.passage_ref) {
      try {
        const p = await loadPassage(qt.passage_ref);
        first = p?.verses?.[0]?.text || '';
      } catch (e) { console.error('[home] 본문 첫 절을 읽지 못했어요:', e); }
    }
    return { qt: qt || null, first, written: !!String(entry?.body || '').trim(), shared };
  }), [day]);

  // **주보 목록은 한 번만 읽는다.** 예전에는 여기서 한 번, 아래 '내 순'에서 지난 주일을
  // 찾느라 또 한 번 불렀다 — 같은 목록을 홈 한 판에 두 번 받아 오는 낭비였다. 이번 주
  // 예배(pickService)와 지난 주일(pastSunday)은 **같은 목록에서 파생되는 값**이라
  // 캐시 키도 하나다. 갈래를 나눈 이유는 실패를 가르기 위해서지 조회를 가르기 위해서가
  // 아니다(이 파일 머리 주석).
  // '지난 주일'은 **오늘보다 앞선** 발행 주일 주보다(worship.pastSunday). 예전에는 가장
  // 최근 발행 주일이라, 주일 당일에 홈이 **오늘 주보**를 '지난 주일'이라 부르며 참석 수를
  // 세었다(사용자 지적 2026-09-06). 그런 주보가 없으면 null이고 그 도막은 그리지 않는다.
  //
  // 그 위에 한 겹이 더 붙었다(사용자 결정 2026-09-08 — "홈페이지 출석 인원도 마찬가지"):
  // 참석 수를 세는 주보는 **출석이 실제로 들어온 가장 최근 주일**이다(groups.attendanceSunday).
  // 주일 당일이라도 출석을 부르고 나면 그날 것으로 바뀌고, 아직 아무 주일에도 출석이
  // 없으면 지난 주일로 떨어진다. 그래서 주보별 출석 수를 같이 받아 온다 — 목록 한 번에
  // 조회 하나가 더 붙을 뿐이고, 예배 목록과 같은 열쇠에 담기므로 다음 진입에는 네트워크가 없다.
  // **둘 다 가볍게 읽는다**(2026-09-24): 주보는 이 카드가 읽는 칸만(worship.HOME_SERVICE_COLS),
  // 출석 수는 최근 여덟 주 주보 것만(countsSince) — 찾는 것이 '출석이 든 가장 최근 주일' 하나라서다.
  const svcQ = useCached(`home:services:${day}`, loud('예배 목록', async () => {
    pruneCache('home:services:', `home:services:${day}`);
    const [list, counts] = await Promise.all([
      fetchServices({ columns: HOME_SERVICE_COLS }),
      fetchAttendanceCounts({ since: countsSince(day) }),
    ]);
    // **한 번만 고른다.** 예전에는 `latest`와 `latestToday`가 각각 attendanceSunday를
    // 불러서 같은 목록을 두 번 거르고 두 번 정렬했다 — 값이 갈릴 일은 없지만 한쪽만
    // 고치면 조용히 어긋나는 짝이 하나 더 있는 셈이었다.
    const withAtt = attendanceSunday(list, counts, day);
    return {
      service: pickService(list) || null,
      // 오늘의 예배(주일 모드)가 찾는 자리 — 발행본 중 앞쪽 몇 개와 주보별 출석 수(전체 N명)
      published: list.filter(s => s?.status === 'published').slice(0, 6),
      counts: counts || {},
      latest: withAtt || pastSunday(list, day) || null,
      // 참석 수를 세는 주보가 **오늘** 것인가 — 주일 당일에 출석을 부른 뒤에는 그 날
      // 주보가 잡히므로 '지난 주일'이라 부르면 사실과 어긋난다(사용자 결정 2026-09-08:
      // "당일 출석 부른 뒤에는 이번 주일 N명 참석, 그 날이 지나면 지난 주일 N명 참석").
      latestToday: (withAtt?.service_date || '') === day,
    };
  }), [day]);

  // 메타 줄의 재료를 싣는다: 인원 · 지난 주일 참석 수 · 공유된 예배 노트 수.
  // **문구는 화면이 만든다** — 여기서 문장을 만들어 캐시에 넣으면 문구를 고칠 때
  // 지난 캐시가 옛 문장을 먼저 그린다. 남과 견주는 값이 아니라 우리 순의 사실이다
  // (docs/V2.md §1 — 랭킹·비교 금지).
  const sunQ = useCached(`home:sun:${year}`, loud('내 순', async () => {
    const [perms, roster] = await Promise.all([fetchGroupPerms(year), fetchGroupsRoster(year)]);
    const me = perms?.myPerson || null;
    const sun = me && roster ? mySun(me, roster.suns, roster.members) : null;
    // 전체 출석을 체크할 수 있는 사람(마스터 · 관리자 · 교역자 · 리더순장 — can_check_all_attendance와 같은 줄)에게도 '출석 체크'(감사 2026-10-23 · V2 권한 표)
    const checksAll = !!perms?.canManageSun;
    if (!sun) return { sun: null, amLeader: checksAll };
    const people = groupPeople({ people: roster.people, group: sun, members: roster.members });
    // 나눔은 **주보별 개수만** 쓴다 — 본문·이름·사진까지 실어 와서 .length를 읽던 자리다.
    // 카드가 세는 것은 그중 **참석 수를 센 그 주보**의 것이다(아래 church.sunNotes) — 예전에는 전
    // 기간 합계라 '지난 주일 N명 참석 · 공유된 노트 12'가 그 주일과 상관없는 수였다(2026-09-25).
    // 주보 목록(svcQ)을 기다리지 않으려고 주보별로 받아 두고 화면이 꺼낸다 — 열쇠·실시간 접두는 그대로다.
    const notes = await countSunSharedNotesByService().catch(() => ({}));
    return {
      sun,
      // 오늘의 예배 카드의 '출석 체크'는 체크할 수 있는 사람만 — 그 순의 순장 · 전체 출석을 체크하는 사람
      amLeader: checksAll || (!!me?.id && sun.leader_person_id === me.id),
      ids: people.map(p => p.id),
      count: people.length,
      leaderName: roster.people.find(p => p.id === sun.leader_person_id)?.name || '',
      notes,
    };
  }), [year]);

  // 지난 주일 주보의 **우리 순** 참석 수. 주보 목록(svcQ)과 명단(sunQ)이 둘 다 와야
  // 셀 수 있어서 갈래를 따로 뒀다 — 내 순 안에서 세면 주보가 도착할 때마다 명단 조회가
  // 통째로 다시 돈다. 발행된 주일 예배가 없거나 내 순이 없으면 null(그 도막을 뺀다).
  const lastSundayId = svcQ.data?.latest?.id || '';
  const sunIds = sunQ.data?.ids || null;
  // **deps는 열쇠에 들어간 값을 다 담아야 한다.** useCached의 loader는 deps가 바뀔 때만
  // 다시 만들어지므로, 열쇠에만 있고 deps에 없는 값(순 id)이 바뀌면 새 열쇠에 옛 loader가
  // 도는 짝이 생긴다. 지금은 순이 바뀌면 ids도 같이 바뀌어 드러나지 않지만 그건 우연이다.
  const mySunId = sunQ.data?.sun?.id || '';
  const attQ = useCached(`home:present:${lastSundayId}:${mySunId}`,
    loud('지난 주일 참석', async () => {
      if (!lastSundayId || !sunIds?.length) return null;
      const ok = await fetchAttendance(lastSundayId).catch(() => []);
      const mine = new Set(sunIds);
      return ok.filter(id => mine.has(id)).length;
    }), [lastSundayId, mySunId, sunIds?.join(',') || '']);

  // 홈은 첫 화면이라 여기가 가장 오래 떠 있다 — 주보 발행·나눔·명단이 바뀌면 **그 표에
  // 딸린 카드만** 다시 읽는다(0049 · services/liveV2.js). 주보 자동 저장 한 번에 카드 넷
  // 조회 14개가 통째로 돌던 것을 2026-09-24에 갈랐다 — 주보가 바뀌면 예배 목록과 참석 수만.
  // 접두 넷은 liveV2의 TABLE_CACHE와 글자가 같아야 한다(거기 주석 · tests/logcheck).
  useLiveRefresh('home', (tables) => refreshTouched(tables, {
    'home:qt': qtQ.refresh,
    'home:services': svcQ.refresh,
    'home:sun': sunQ.refresh,
    'home:present': attQ.refresh,
  }));

  // ── 지난 해의 오늘 · 발자취 입구 (homeMoments) ─────────────────────────────
  // 발자취 기간(12월 둘째 주일~1월 6일)에는 발자취 입구가, 그 밖에는 지난 해의 오늘이 태그라인 아래에 선다.
  // 지난 해의 오늘은 **useCached를 쓰지 않는다** — 홈의 캐시 열쇠 넷은 liveV2 실시간 접두와 짝이다
  // (tests/logcheck). activity 창은 홈을 열 때 한 번 묻고, 창이 기록 시작일(ACTIVITY_SINCE)보다 앞이면
  // 묻지도 않는다. 게스트는 스토어 업무의 activityLog로 같은 줄을 만든다(tabRank.guestActivityRows).
  const footYear = footprintYear(momentDay);
  const tasksList = useStore(selectTasksList);
  const projectsList = useStore(selectProjectsList);
  const [yaRows, setYaRows] = useState(null);   // null = 아직(또는 게스트) · [] = 없음
  useEffect(() => {
    const win = yearAgoWindow(momentDay);
    if (footYear || !win || !isCloudEnabled() || win.to < ACTIVITY_SINCE) return undefined;
    let alive = true;
    fetchActivityBetween(win.from, win.to)
      .then(rows => { if (alive) setYaRows(rows || []); })
      .catch(e => console.warn('[home] 작년 이맘때 활동을 읽지 못했어요:', e));
    return () => { alive = false; };
  }, [momentDay, footYear]);
  const yearAgo = useMemo(() => {
    if (footYear) return null;
    const rows = isCloudEnabled()
      ? (yaRows || [])
      : guestActivityRows({ byId: Object.fromEntries(tasksList.map(t => [t.id, t])), allIds: tasksList.map(t => t.id) });
    return pickYearAgo({ today: momentDay, rows, projects: projectsList, tasks: tasksList });
  }, [footYear, yaRows, momentDay, projectsList, tasksList]);

  // 값은 **언제나** 이 모양이다. 예전에는 셋이 다 로딩 중일 때만 `null`(=통짜 스켈레톤)
  // 이었는데, 하나라도 오면 그 순간 있는 카드만 세워서 늦은 갈래가 나중에 앞자리로
  // 끼어들었다. 지금은 카드 자리가 먼저 서고(orderedSlots) 갈래마다 제 칸이 바뀐다.
  const church = {
    qt: qtQ.data?.qt || null,
    written: !!qtQ.data?.written,
    service: svcQ.data?.service || null,
    sun: sunQ.data?.sun || null,
    sunCount: sunQ.data?.count || 0,
    leaderName: sunQ.data?.leaderName || '',
    sunPresent: attQ.data ?? null,
    sunPresentToday: !!svcQ.data?.latestToday,
    // 옛 캐시는 전 기간 합계(숫자)를 들고 있다 — 그 값은 쓰지 않는다(다시 읽으면 주보별로 바뀐다)
    sunNotes: (lastSundayId && sunQ.data?.notes && typeof sunQ.data.notes === 'object')
      ? (sunQ.data.notes[lastSundayId] || 0) : 0,
    qtFirst: qtQ.data?.first || '',
    qtShared: qtQ.data?.shared || 0,
  };

  const name = currentUser?.name || '';
  const today = ISO_TODAY();

  // 카드 자리 넷 — 순서는 처음부터 고정이고, 아직 안 온 갈래는 스켈레톤으로 그 자리에
  // 서 있는다(위 orderedSlots). 업무는 스토어 값이라 기다릴 것이 없다(loading 없음).
  // 오늘의 예배(주일 모드) — 발행된 오늘 주보 + 08:00~자정(homeMoments.sundayMode). 13:30 전후로 칸 순서만 바뀐다.
  const nowDay = nowK.slice(0, 10);
  const todayOf = (list) => (list || []).find(s => s.service_date === nowDay) || null;
  const todayService = todayOf(svcQ.data?.published);
  // 예배 목록이 아직 없을 때(캐시 없는 첫 진입의 뼈대)는 지난 날 열쇠에 남은 발행본으로 **같은 판정**을 미리 한다 —
  // 뼈대가 평소 차례로 섰다가 예배 카드(두 칸)가 앞으로 오며 격자가 다시 짜이던 자리다. 지난 날 열쇠는
  // 예배 목록을 새로 읽을 때 지워지므로(pruneCache) 첫 그림에서 한 번만 집는다. 없으면 평소 차례 그대로다.
  const [svcHint] = useState(() => {
    for (let i = 1; i <= 7; i++) {
      const v = readCache(`home:services:${shiftDay(day, -i)}`);
      if (Array.isArray(v?.published)) return v.published;
    }
    return [];
  });
  const sunday = sundayMode(svcQ.data ? todayService : todayOf(svcHint), nowK);
  // 오늘의 예배 카드의 찬양 인도자 — 주일 모드일 때만 명단을 읽는다(평소 카드에는 싣지 않는다 · 2026-10-02 사용자 결정으로 다시 뺐다)
  const leaderRaw = sunday ? String(todayService?.praise_leader || '').trim() : '';
  // 호칭 붙은 이름(형제·자매·전도사님)은 캐시에 두고 다시 들어올 때 그 값으로 바로 그린다 — 예전에는 홈에 들어올 때마다
  // 빈 칸 → 적힌 이름 → 호칭 붙은 이름으로 한 번씩 바뀌어 보였다(사용자 지적 2026-11-01). 명단은 뒤에서 다시 읽어 바뀌었을 때만 고친다.
  const leaderKey = `home:leader:${year}`;
  const cachedLeader = (raw) => { const c = readCache(leaderKey); return c?.raw === raw ? c.label : raw; };
  const [leaderLabel, setLeaderLabel] = useState(() => cachedLeader(leaderRaw));
  useEffect(() => {
    let off = false;
    setLeaderLabel(cachedLeader(leaderRaw));
    if (!leaderRaw) return undefined;
    Promise.all([fetchPeople(), fetchRoles(year)]).then(([people, roles]) => {
      if (off) return;
      const r = realNameOf(people)(leaderRaw);
      const label = honorificsOf(people, roles)(r.found ? r.name : leaderRaw);
      writeCache(leaderKey, { raw: leaderRaw, label });
      setLeaderLabel(label);
    }).catch(() => {});
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaderRaw, year]);
  // 못 읽음 = 에러가 났고 **보여 줄 지난 값도 없다**(캐시가 있으면 그 값을 둔 채 조용히 넘어간다 — 홈은 토스트가 없다)
  const failedOf = (q) => !!q.error && q.data === undefined;
  const slots = orderedSlots({
    qt: { loading: qtQ.loading, failed: failedOf(qtQ), has: !!church.qt },
    worship: { loading: svcQ.loading, failed: failedOf(svcQ), has: sunday || !!church.service },
    tasks: { loading: false, has: myTasks.length > 0 },
    sun: { loading: sunQ.loading, failed: failedOf(sunQ), has: !!church.sun },
  }, { sunday });
  // 실패 카드 한 장의 재료 — 제목은 무엇을 못 받았는지, 이유는 errorReason, 다시 시도는 그 갈래만 다시 읽는다
  const FAIL = {
    qt: { q: qtQ, label: '오늘의 QT', icon: BookOpen, title: '오늘 본문을 받지 못했어요' },
    worship: { q: svcQ, label: '예배', icon: Church, title: '예배 소식을 받지 못했어요' },
    sun: { q: sunQ, label: '내 나무', icon: Users, title: '내 나무 소식을 받지 못했어요' },
  };

  // 등장 방식은 **처음 그려질 때 한 번만** 정해지고 그 뒤로 바뀌지 않는다 — 클래스가
  // 바뀌면 애니메이션이 처음부터 다시 돌아서, 가만히 있던 카드가 이유 없이 한 번 더
  // 깜빡인다. 규칙은 둘이다:
  //   · 첫 그림에 이미 선 것(캐시 적중 · 스켈레톤)  → `.dc-card` + 자리 순번 지연
  //   · 스켈레톤 자리에 뒤늦게 도착한 카드          → `.dc-fade` + 지연 0
  // 뒤늦게 온 카드가 다시 떠오르지 않는 이유: 그 칸에는 이미 같은 크기의 상자가 서
  // 있었다. 자리가 안 움직이니 바뀌는 것은 내용뿐이고, 그러면 밝아지기만 하는 편이 맞다.
  // 지연을 0으로 두는 이유도 Cut과 같다 — 이미 늦었는데 또 기다릴 이유가 없다(§4.2).
  const firstPaint = useEnterStagger();
  const enterRef = useRef({});
  const enterOf = (kind, key) => {
    const at = `${kind}:${key}`;
    if (!enterRef.current[at]) enterRef.current[at] = firstPaint ? 'dc-card' : 'dc-fade';
    return enterRef.current[at];
  };

  // 자리마다 무엇을 그리는지. 차례는 SLOT_ORDER가 정하고 여기는 **모양만** 안다.
  // 등장 지연은 실제로 선 자리를 따른다(빠진 카드가 있어도 한 칸씩 차례로, §4.2).
  const cards = {
    // 초점은 오늘 구절, 메타는 본문 첫 절이다. 묵상을 쓴 날에는 그 줄 끝에 한 마디를
    // 붙인다 — 안 쓴 날에는 아무 말도 하지 않는다(없는 것을 굳이 말하지 않는다).
    // 잔디와 마찬가지로 남과 견주지 않는다.
    qt: (delay, enter) => (
      <LinkCard slot="qt" enter={enter} className="home-qt" label="오늘의 QT" icon={BookOpen} delay={delay} title="말씀으로"
        onOpen={() => onNavigate('word')}
        focus={<span className="home-qt-ref">{church.qt.passage_ref}</span>}
        // '오늘의 나눔 N'(사용자 요청 2026-09-25) — 그 날 더다붓에 공유된 묵상 수. 누가 썼는지는
        // 말하지 않고 0이면 도막째 없다. 꼬리 둘(묵상 기록함 · 오늘의 나눔)은 **잘리지 않는다** —
        // 긴 첫 절만 말줄임이 되고 꼬리는 줄 끝에 남는다(예전에는 첫 절이 길면 '묵상 기록함'이 잘려 나갔다).
        meta={
          <span className="home-qt-first flex min-w-0 overflow-hidden whitespace-nowrap">
            <span className="home-qt-verse min-w-0 overflow-hidden text-ellipsis">{church.qtFirst || church.qt.label || ''}</span>
            {/* 앞 공백은 NBSP다 — flex 항목 맨 앞의 보통 공백은 접혀 사라진다 */}
            {church.written && <span className="home-qt-done shrink-0">{' · 묵상 기록함'}</span>}
            {church.qtShared > 0 && <span className="home-qt-shared shrink-0">{` · 오늘의 나눔 ${church.qtShared}`}</span>}
          </span>
        } />
    ),
    // 초점은 **설교 제목**이다. 예배 종류·날짜·설교자는 메타 한 줄로 이어 붙인다 —
    // 예전에는 칩 · 날짜 · 제목 · 부제가 각각 줄이라 넉 줄이었다. 칩(둥근 배경)을 쓰지
    // 않는 이유도 같다: 줄마다 무게가 생겨 초점이 흐려진다.
    // **메타 끝은 설교자다**(사용자 결정 2026-09-14 — 담당자 N · 찬양 N을 뺐다). 숫자
    // 둘은 홈에서 할 일을 알려주지 않았고, '누구의 설교인가'가 제목 다음으로 궁금한 것이다.
    // `services.preacher`는 자유 텍스트라 호칭을 붙이지 않는다(이미 '임성빈 전도사님'처럼
    // 적는다 — services/people.js 호칭 주석). 빈 값이면 그 도막만 빠진다(filter(Boolean)).
    // 인도자는 **평소 카드에 싣지 않는다**(사용자 결정 2026-09-06 · 2026-09-30에 실었다가 2026-10-02에 다시 뺐다).
    // 주보 상세와 오늘의 예배 카드(찬양 칸 머리)에는 그대로 있다.
    // 카드 머리 글자는 날짜가 정한다(homeWorshipLabel) — 홈이 잡아 둔 그 날(day)로 센다.
    //
    // **누르면 목록이 아니라 그 주보 상세로 간다**(사용자 결정 2026-09-18 — "해당 걸
    // 누르면 해당 발행된 주보 상세로 바로". 지난 예배도 같다 — 카드에 선 그 주보로).
    // 길은 알림 딥링크와 **같은 것**을 탄다(App.handleOpenLink → entryQuery →
    // worshipView의 진입 이펙트)라서 주보 상세로 드는 문이 둘이 되지 않는다.
    // setEntryQuery를 여기서 직접 부르지 않는 이유도 그것이다 — 딥링크 진입점은 App 하나다.
    // onOpenLink가 없으면(HomeView를 다른 데서 쓰면) 예전처럼 목록으로 떨어진다.
    worship: (delay, enter) => (sunday ? (
      <TodayWorshipCard enter={enter} delay={delay} service={todayService} leader={leaderLabel}
        open={attendanceOpen(todayService, nowK)}
        att={{
          sunName: church.sun?.name || '', count: church.sunCount, leaderName: church.leaderName,
          present: church.sunPresent, presentToday: church.sunPresentToday, amLeader: !!sunQ.data?.amLeader,
          total: svcQ.data?.counts?.[todayService.id] || 0,
        }}
        onOpen={() => (onOpenLink ? onOpenLink(`/?p=worship&s=${todayService.id}`) : onNavigate('worship'))}
        onOpenSun={() => onNavigate('groups')} />
    ) : (
      <LinkCard slot="worship" enter={enter} className="home-worship" icon={Church} delay={delay} title="예배로"
        label={homeWorshipLabel(church.service.service_date, day)}
        onOpen={() => (onOpenLink
          ? onOpenLink(`/?p=worship&s=${church.service.id}`)
          : onNavigate('worship'))}
        focus={<span className="home-worship-title">{church.service.title || '설교 제목 미정'}</span>}
        meta={
          <span className={`home-worship-sub ${ONE_LINE}`}>
            {[
              kindLabel(church.service.kind),
              homeDateLabel(church.service.service_date),
              church.service.preacher || '',
            ].filter(Boolean).join(' · ')}
          </span>
        } />
    )),
    tasks: (delay, enter) => (
      <TasksCard slot="tasks" enter={enter} tasks={myTasks} today={today} delay={delay}
        onOpenList={() => onNavigate('myTasks')} onOpenTask={onTaskClick} />
    ),
    // 명단에 안 이어진 계정에는 이 카드가 아예 없다(모임 화면이 그 사정을 말한다).
    // 초점은 순 이름 + 순장이고, 메타는 우리 순의 사실 한 줄이다 — 인원 · 지난 주일
    // 참석 · 공유된 예배 노트 수. 남과 견주는 값이 아니다(docs/V2.md §1).
    sun: (delay, enter) => (
      <LinkCard slot="sun" enter={enter} className="home-sun" label="내 나무" icon={Users} delay={delay} title="모임으로"
        onOpen={() => onNavigate('groups')}
        focus={
          <span className="flex items-baseline gap-2">
            <span className={`home-sun-name ${ONE_LINE}`}>{church.sun.name}</span>
            {church.leaderName && (
              <span className="home-sun-leader shrink-0 text-[11.5px] font-semibold text-fg-muted">숲지기 {church.leaderName}</span>
            )}
          </span>
        }
        meta={
          <span className={`home-sun-meta ${ONE_LINE}`}>
            {[
              `${church.sunCount}명`,
              church.sunPresent != null ? `${church.sunPresentToday ? '이번 주일' : '지난 주일'} ${church.sunPresent}명 참석` : '',
              // '공유 노트'가 아니라 '공유된 노트'다(사용자 지시 2026-09-07) — 노트의
              // 종류 이름이 아니라 '공유된 상태'를 말하는 자리다.
              church.sunNotes ? `공유된 노트 ${church.sunNotes}` : '',
            ].filter(Boolean).join(' · ')}
          </span>
        } />
    ),
  };

  if (page === 'footprint' && footYear) {
    return <FootprintPage year={footYear} onBack={() => setPage('home')} onOpenLink={onOpenLink} onNavigate={onNavigate} />;
  }

  return (
    <div className="home-screen dc-screen pb-8">
      {/* 히어로 — 가운데 정렬 랜딩. 글이 먼저 서고 그 아래에 컷 무리가 한 장면으로
          앉는다(사용자 피드백 2026-09-03 — "조금 더 랜딩 페이지같이, 확 임팩트가 오게").
          상자를 두르지 않는다: 배경은 토큰으로 만든 글로우 한 겹뿐이다.
          `-z-10`이라야 뒤로 간다 — 자리를 잡은(absolute) 요소는 기본적으로 흐름 안의
          글보다 위에 그려져서, 그냥 두면 글로우가 인사말을 덮는다. */}
      <section className="home-hero relative text-center pt-3 pb-6 md:pt-5 md:pb-6">
        {/* 옆은 main의 좌우 여백(px-3 · md:px-4)까지 덮고 아래는 흐려지며 끝난다 — 안쪽에 두면 양옆에 빈 띠가, 아래에는 네모 끝선이 보였다(사용자 지적 2026-10-27 · 다크에서 또렷) */}
        <div className="home-hero-glow pointer-events-none absolute -z-10 -inset-x-3 md:-inset-x-4 -top-6 h-[300px] md:h-[420px]"
          style={HERO_GLOW} aria-hidden="true" />

        <div className="home-hero-text dc-card mx-auto max-w-[720px]">
          {/* 인사말과 날짜는 **한 줄**이다(사용자 요청 2026-09-03). baseline으로 맞춰야
              큰 인사말과 작은 날짜 칩의 글자 밑선이 같아진다(items-center로 두면 칩이
              한가운데 떠서 따로 붙인 표처럼 보인다). 데스크톱은 반드시 한 줄이고
              (인사말 + 칩이 720px 안에 든다), 좁은 화면에서는 flex-wrap이 넘긴다. */}
          <div className="home-hero-line flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1">
            <h2 className="home-greeting text-[27px] md:text-[40px] font-extrabold text-fg leading-[1.15]"
              style={{ letterSpacing: '-1px' }}>
              {heroGreeting(hour, name)}
            </h2>
            {/* 날짜는 QT·예배 카드와 같은 한국 시간이다 — 카드는 오늘 본문인데 머리줄만
                하루 어긋나면 그 화면을 믿을 수 없게 된다 */}
            <p className="home-date shrink-0 px-2.5 py-1 rounded-full text-[11.5px] font-semibold text-fg-muted"
              style={CARD_STYLE}>{shortDayLabel(day)}</p>
          </div>
          <p className="home-tagline mt-2.5 text-[15px] md:text-[17px] text-fg-muted">{TAGLINE}</p>
          {/* 태그라인 아래 알약 한 줄 — 발자취 기간이면 발자취 입구, 아니면 지난 해의 오늘(있을 때만) */}
          {footYear ? (
            <button type="button" data-footprint="" onClick={() => setPage('footprint')} className={PILL} style={CARD_STYLE}>
              <MapIcon size={13} className="shrink-0 text-fg-faint" />
              <b className="min-w-0 truncate font-bold text-fg">{`${footYear}년의 발자취`}</b>
              <ChevronRight size={14} className="shrink-0 text-fg-faint" />
            </button>
          ) : yearAgo ? (
            <YearAgoPill pick={yearAgo} onOpenProject={(p) => onNavigate(p.id)} onOpenTask={onTaskClick} />
          ) : null}
        </div>

        {/* 캐릭터 한 장 — 글이 다 들어온 뒤에 선다(§4.2 · 글의 .dc-card가 .28s다).
            width/height를 적어 두면 그림이 도착하기 전에도 이 자리가 확보되어 아래
            카드가 밀리지 않는다. eager + fetchpriority=high: 첫 화면에 바로 보이는
            그림이라 미루면 홈이 한 번 비어 보인다. decoding=async: 디코딩이 첫 페인트를
            붙잡지 않게. 등장 연출은 **그림이 도착한 뒤에** 걸린다(showcase.jsx의 Cut). */}
        {/* 다붓이가 숨 쉬고(4초에 1.5%) 누르면 말랑하게 눌린다(UI 다듬기 2차 K2) — 그림에는 등장 연출(.dc-card)이
            이미 걸려 있어 감싸는 칸에 건다. 장식이라 탭 순서에 넣지 않는다(aria-hidden · 기능 없음). */}
        <span aria-hidden="true" onClick={() => setSquish(true)} onAnimationEnd={(e) => { if (e.animationName === 'dc-squish') setSquish(false); }}
          className={`home-cut-wrap block w-fit mx-auto mt-4 md:mt-5 cursor-pointer select-none ${squish ? 'dc-squish' : 'dc-breathe'}`}>
          <Cut src={HERO_CUT.src} w={HERO_CUT.w} h={HERO_CUT.h} eager
            className="home-cut block w-auto h-[112px] md:h-[140px] select-none pointer-events-none" />
        </span>
      </section>

      {/* **`grid-cols-1`을 빼지 말 것.** 없으면 모바일의 한 칸이 `auto` 트랙이라 폭을
          내용의 min-content에 맞춘다 — 카드 안의 한 줄짜리 메타(ONE_LINE)가 길면 트랙이
          그만큼 늘어나서 카드 넉 장이 통째로 화면 밖으로 밀린다. 왼쪽 여백(main px-3)은
          남고 오른쪽만 사라져서, 모바일에서 카드가 오른쪽 벽에 붙어 보였다(사용자 지적
          2026-09-06 · 430pt에서 카드 406→416px). `grid-cols-1`은 `minmax(0,1fr)`이라
          트랙 최소가 0이 된다. md 위는 `md:grid-cols-2`가 이미 같은 일을 하고 있었고,
          그래서 이 증상이 모바일에서만 났다. */}
      {/* 인수인계 카드(0109 · 게스트는 시연) — 넘기는 사람의 '인계 내용 작성' · 인수자의 '인계받았어요'(적용 뒤 · 확인 전) */}
      <React.Suspense fallback={null}><HandoverHomeCards onTaskClick={onTaskClick} /></React.Suspense>

      {slots.length ? (
        <div className="home-cards grid grid-cols-1 gap-3 md:gap-3.5 md:grid-cols-2">
          {/* 자리(key)가 바뀌지 않으므로 스켈레톤 → 내용은 **같은 칸에서** 갈린다.
              키를 자리 이름으로 두는 것이 핵심이다 — 번호로 주면 앞 카드가 빠질 때
              뒤 카드들이 통째로 다시 마운트되며 등장 연출이 또 돈다. */}
          {slots.map(({ key, state }, i) => {
            const kind = state === 'wait' ? 'skel' : state === 'fail' ? 'fail' : 'card';
            const enter = enterOf(kind, key);
            const delay = enter === 'dc-card' ? i * 40 : 0;
            if (state === 'fail') {
              const f = FAIL[key];
              return <FailCard key={key} slot={key} enter={enter} delay={delay} label={f.label} icon={f.icon}
                title={f.title} reason={errorReason(f.q.error)} onRetry={f.q.refresh} />;
            }
            return state === 'wait'
              ? <CardSkeleton key={key} slot={key} enter={enter} delay={delay} wide={sunday && key === 'worship'} />
              : <React.Fragment key={key}>{cards[key](delay, enter)}</React.Fragment>;
          })}
        </div>
      ) : (
        // 히어로가 이미 화면을 채우므로 빈 자리는 마크 없이 한 줄이고 높이도 줄인다 —
        // 여기에 46vh를 그대로 두면 히어로 아래가 통째로 비어 보인다(§8 · 작은 구역의
        // 빈 자리는 글자 한 줄).
        <Empty className="home-empty" minH="18vh" title="예배 · 말씀 · 모임 소식이 아직 올라오지 않았어요" />
      )}

      <Showcase onNavigate={onNavigate} />

      {/* 대표 홈페이지의 발문 — **글자가 아니라 로고**다(사용자 요청 2026-09-03).
          자산과 테마 분기는 헤더(layout.jsx)가 쓰는 것을 그대로 쓴다: 라이트·다크
          두 장을 다 두고 `dark:` 변형으로 가른다(index.css의 @custom-variant dark).
          자바스크립트로 테마를 읽어 한 장만 고르면, 헤더의 토글로 테마를 바꿀 때
          이 그림만 다시 그려지지 않는다. */}
      <p className="home-mark mt-9 flex justify-center">
        <img src={logoLight} width="412" height="360" alt="더다붓" decoding="async"
          className="home-mark-logo h-6 w-auto opacity-60 dark:hidden" />
        <img src={logoDark} width="412" height="360" alt="더다붓" decoding="async"
          className="home-mark-logo h-6 w-auto opacity-60 hidden dark:block" />
      </p>
    </div>
  );
}
