# 함정 · 구조 색인 — 더다붓 워크스페이스

2026-09-11에 `HANDOFF.md`의 §4(무엇이 어떻게 되어 있나)·§6(이미 밟은 함정)을 여기로 옮겼다. **번호는 절대 바꾸지 마세요** — 코드 주석 여든 곳이 `§6-9-as`·`§6-29-c`처럼, 서른 곳이 `§4.2`처럼 이 번호를 가리킨다.
새 항목은 중간에 끼우지 말고 `9-a`처럼 갈라 쓴다. 한 항목은 세 줄까지다. 경위·날짜·대화 인용은 git 이력에 있다 — 여기는 **무엇이 깨지고, 무엇을 하면 되고, 어느 파일인지**만. 자세한 사정은 그 파일의 머리말 주석에 있다.

---

## §4 무엇이 어떻게 되어 있나

### §4.1 검증

- 기본은 **골라서** `npm run verify -- calfit drag`. 전체(약 7분)는 **사용자가 부를 때만** — 푸시 직전도 아니다. 손잡이: `-- --jobs 3` · `SHOTS=1` · `CHROME=<경로>`. 헤드리스 Chrome이 있는
  로컬에서만 돈다.
- **스위트가 도는 동안 레포 파일을 고치지 마세요.** vite가 아무 파일 변경에도 페이지를 새로고침해서 (`HANDOFF.md`도 그렇다) 좌표를 재던 발밑이 사라지고 **코드가 깨진 것과 똑같이 보인다.**
- **`CRASH`를 그냥 넘기지 마세요.** 셀렉터를 못 찾아 스크립트가 죽은 것이고 `FAIL` 줄이 없어 통과처럼 보인다. 스위트는 못 찾으면 던지지 말고 FAIL로 남긴다(§6-40). 깨진 스위트는 **혼자 다시 돌려 보는 것이 첫 수순**(§6-42-a).

### §4.2 디자인 토큰 · 모션

`src/index.css` 한 곳. `@theme inline`으로 `bg-surface`와 `var(--app-surface)`가 같은 값을 본다.

- **진행 바 파스텔** `--p-track/-blue/-red/…`(다크는 별도) · **이징 하나** `--ease-out-quint`(새로 만들지 않는다).
- **애니메이션 클래스** `.dc-screen` `.dc-row` `.dc-card` `.dc-kpi` `.dc-bar-fill`(scaleX) `.dc-draw`/`-2`/`-3` `.dc-draw-ring` `.dc-skeleton`
  `.dc-fade` `.dc-nav-fwd`/`-back`. 떠 있는 것(메뉴·대화창·시트·뒤판·토스트)은 `.dc-pop` `.dc-dialog` `.dc-sheet-up` `.dc-sheet-dialog` `.dc-rise` `.dc-scrim` `.dc-toast` + 닫힘 `.dc-out`(57).
- **`transform`/`opacity`만** 애니메이션한다(진행 바도 scaleX). `prefers-reduced-motion`에서 전부 해제(`tests/handoff`).
- **순서가 있는 애니메이션은 앞 것이 끝난 뒤에 시작한다**(`.dc-draw` .1+.44 → `-2` .54+.24 → `-3` .78+.24 · `.dc-draw-ring` .28 → `AllClearMark` 체크). **한쪽 길이를 바꾸면 짝도 고친다.**
- **줄 순번 지연은 첫 마운트에서만**(`useEnterStagger`) — fill-mode가 both라 나중에 붙는 줄이 혼자 늦게 나타난다.
- **진행 바는 0에서 자란다**(`Bar` · 160ms 뒤 실제 값 · reduced-motion이면 처음부터 최종 값 — 안 그러면 빈 바가 남는다). **한 줄에 놓인 칸은 전부 애니메이션을 받거나 전부 안 받는다.**
- **빈 화면은 남는 공간의 정가운데 + SVG 선 표식**(`AllClearMark`·`EmptyColumnMark`·`GraphEmptyMark`, 로티는 §7).
- **자리가 안 움직이면 떠오르지 말고 밝아진다** — `.dc-fade`(내용만) · `.dc-nav-*`(교회 축 사이 7px, 업무 축에는 안 붙인다 — 드래그 화면 위에 transform 조상을 만들지 않는다, §6-1). 가로 스크롤 줄은
  `x-scroll-lock`.
- **폰트 SUIT Variable** — `scripts/subset_suit.py`의 두 조각을 커밋해 두었다. **UI에 새 기호를 쓰면** 그 스크립트의 `LATIN` 범위에 넣고 다시 돌린다(범위 밖은 시스템 폰트로 떨어진다). 결합 부호·기하 도형은
  `symbols.css`(§6-9-au).
- **아이콘 lucide**(`stroke-width 1.4px`), 이모지 아이콘 금지, **선으로만 그린 아이콘에 `fill`을 주지 마세요.** 브랜드 마크는 `simple-icons`의 path만 `linkIcons.jsx`에 커밋(패키지 의존성 없음).
- 반응형 그리드 유틸 `.dash-grid` · `.side-grid` · `.kpi-grid`.

### §4.3 알림 · 웹 푸시

- 만드는 자리: `mention`·`reply` = `cloudSync.notifyMentions`/`notifyComment` · `reaction` = `comments.jsx` (그 댓글의 **첫 반응 한 번만**) · `assign` =
  `controllers.handleSaveTask` · `due_soon`·`worship_today` = `api/push.js` GET(크론 둘이 `?job`으로 **같은 입구**를 나눠 쓴다 — Hobby는 크론 2개) ·
  `service_published`·`note_shared` = `worship.js` · 소모임·모임 셋 = `groups.js`.
- **문구는 `services/notifyText.js` 한 곳**(앱 목록과 잠금화면 푸시가 같은 함수를 본다). 딥링크는 `notifications.link`(0053).
- 푸시는 `cloud.insertNotifications` 안에서 같이 보낸다 — 종류가 늘어도 따라오고 본인은 관문에서 거른다(§6-31-g).
- **`showNotification`에 `renotify: true`가 있어야 한다**(`public/sw.js` · 2026-09-27 갤럭시 신고 '푸시는 오는데 진동이 없다') — tag가 `card:<id>`·`link:<주소>`라 같은 업무·같은 주소의 알림이 알림창에 남아 있으면 새 알림이 **소리·진동 없이** 갈아 끼워졌다. `tests/push`가 본다.
- 권한은 **종 팝오버의 '이 기기로 알림 받기'** 에서만 묻는다. iOS는 홈 화면에 추가한 뒤에만 된다(§6-30).
- 키가 없는 환경에서도 앱은 돈다(POST 501 · 마감 배치는 앱 안 알림만). GET에 필요한 것은 `CRON_SECRET` 하나.
- **`VITE_` 값은 빌드에 박히므로 환경변수를 고치면 재배포**(`npx vercel redeploy <URL>`).

### §4.4 3줄 요약 · AI 맥락

- **AI가 무엇을 보고 무엇을 쓰는지는 `docs/AI.md`가 기준이다.** 사람이 바뀌면 코드가 아니라 `profiles.role_note`(0030).
- 저장 자리 `cards.ai_summary`/`_at`/`_by`(0015) · 쓰기는 `cloud.cardSummaryCloud`가 **그 세 칸만** 건드린다.
- **고정해도 열자마자 펼치지 않고, 저장된 것을 보여주므로 AI를 다시 부르지 않는다.** 그래도 '분석하는 중'을 2초 보여준다(`REVEAL_MS`) — **성능 문제로 오해하고 지우지 마세요, 사용자가 원해서 넣은 지연이다.**
- **고정은 마스터만**(0028) — DB는 막지 않는다(§4.5). 배지는 관리자에게만 보이고 고정한 사람 이름은 안 붙인다.
- **다듬기의 관련 업무 링크**: AI에게 uuid를 쓰게 하지 않고 `[[업무:제목]]`만 쓰게 한 뒤 `ai.resolveTaskLinks`가 **제목 정확 일치**로 딥링크를 만든다(못 찾으면 글자로 · 파일 확장자 제목은 제외).
- **순모임 가이드**(`services/sunGuide.js` · 0039·0055): 템플릿을 **JSON으로만** 채우고 `fitGuide`가 문장 경계에서 자른다. `passage.ref`·`title`은 **모델 값이 아니라 주보 값**이고 번호·'Q.'는
  화면이 붙인다. 보기=만들기=순장∨ `can_manage_sun`, **고정은 마스터만**(rpc). 화면의 마스터 판정은 `perms.isMaster`(`useAuth().isMaster`는 게스트에서 참).

### §4.5 권한이 어디서 막히나

- 앱에 들어오기 — 승인 전에는 안내 화면만 · DB도 0행(모든 내용 표에 `is_approved()` · 0022).
- 가입 수락·환송 = 관리자 · **관리자 지정·해제 = 마스터만**(0029 · 자기 자신은 삭제 불가) · 팀 쓰기 = 관리자(0009).
- **프로젝트 삭제 = 전원**(0021 사용자 결정) · 업무 삭제 = 작성자·관리자 · 알림·푸시 구독 = 본인 행만(0005·0017).
- AI 요약 고정은 화면에서 마스터만, **DB는 막지 않는다**(`cards_update`가 authenticated 전체 — 요약은 다시 만들면 되는 값이라는 판단. 진짜로 사라지는 일은 `is_admin()`으로 DB에서 막는다).
- **관리자 원본은 `admins` 표 하나**(0022)이고 화면도 `is_admin()` rpc로 묻는다. `VITE_ADMIN_EMAILS`는 코드·문서·`.env.example`에서 전부 지웠다 — **다시 넣지 마세요.**
- 관리자는 자기 승인 여부와 무관하게 통과한다(관리자가 잠기면 아무도 승인할 수 없다). `AuthGate`는 승인 전에 워크스페이스를 마운트하지 않고, 권한을 모르는 동안(`null`)은 승인된 것으로 본다. v2 자격 표는 `docs/V2.md` §1.

### §4.6 프로젝트 헤더 (모바일)

- **개수가 변하는 것과 고정된 것을 같은 가로 스크롤 칸에 두지 않는다** — 참고 링크는 미는 칸 안, 공유·삭제는 그 칸 **밖**(왼쪽 실선으로 "여기가 끝"을 보여준다). **`+ 참고 링크`도 미는 칸 밖**(안에 두면 점선 상자가 잘린다).
- 모바일 두 줄은 flex가 아니라 **그리드**(`grid-cols-[minmax(0,1fr)_auto]` → `md:flex`)이고 감싸개를 `contents`로 지워 칸 넷이 2×2로 선다. **액션이 `새 업무`와 같은 칸**이라는 것이 핵심(§6-9-a).
- 실선·공유·삭제는 한 덩이로 그 칸의 **가운데**에 서고 `-mr-2`로 아이콘 여백을 상쇄한다(§6-9-b). 세로는 `items-center`.
- **담당자 얼굴은 진척 바 뒤**, `personLoad`로 **남은 업무를 맡은 사람만** 4명까지(나머지 `+N`, 이름 글자 없음).
- 이 줄에서 **양보하는 것은 메타 글자뿐**(`truncate min-w-0`) — 안 그러면 얼굴이 버튼 밑으로 파고든다(§6-9-c). 기준선은 헤더 아래 실선이고 `tests/three.mjs`가 지킨다. 여기서 검토하고 접은 것 셋은 §7에 있다.

### §4.7 프로필 사진

- **사진은 이미 전원 다 있었다** — `ensureMyProfile`이 `avatar_url`을 넣고 있었는데 앱이 읽지 않았을 뿐이다.
- **동그라미는 `components/Avatar.jsx` 한 곳**(9곳에서 쓴다). 없거나 깨지면 이름 첫 글자 원으로 돌아가고, 주소는 이름으로 찾는다(`cloudSync.getAvatar(name)`) — 같은 이름이 여럿이면 §6-34-f.
- **`display`는 이 부품이 정하지 않는다**(기본 클래스에 박으면 호출부의 `hidden`이 진다 · §6-4).
- **카카오 사진 주소는 `http`** 로 온다 → `utils.httpsImage`(순수 함수, logcheck가 검사).
- 직접 바꾸기는 '내 정보'의 `사진 변경`/`기본으로`. 저장소는 본문 이미지의 `content-images` 버킷을 그대로 쓰고 (마이그레이션 없음) `squareThumb`으로 가운데를 정사각 256px jpeg로 줄인다.
- **안 건드렸으면 payload에서 키를 빼야 한다** — `avatarUrl: undefined`를 넘기면 지금 사진이 사라진다.

### §4.8 대시보드 '사람' 칸 · 달력 생일 (0019)

- 데스크톱은 오른쪽 칸 맨 위, 모바일은 KPI 아래(감싸개를 `contents`로 지우고 `order-first`). **세 줄뿐이고 없는 줄은 안 그린다**(오늘 다녀간 사람 · 생일 7일 전부터 · 새로 온 사람 3일) · 상한 `PEOPLE_ROWS = 2`.
- 머리줄 `N명`을 누르면 `MembersModal`이 열리고 **`createPortal`로 body에 띄운다**(§6-1).
- **`last_seen_at`은 심장박동이다** — 보이는 동안 5분마다 · 떠날 때 한 번(`stampLeaveBeacon`, keepalive) · **REST 쓰기가 나갈 때마다**(1분 스로틀). 찍는 자리는 `cloudSync.markSeen` 하나,
  관찰자는 `supabaseClient.setWriteObserver`이고 **rpc는 반드시 제외**(스탬프가 스스로를 불러 무한 루프).
- **시각은 서버가 정한다**(0048 rpc) — 한 화면에 나란히 놓이는 두 값은 같은 시계를 봐야 한다.
- 고르는 순서는 `presence > max(last_seen_at, 최근 activity) > 가입`이고 가운데를 만드는 것이 `utils.mergeActivitySeen`(서버 왕복 0 · 바뀐 게 없으면 **받은 배열을 그대로** 돌려준다). 두 화면이 같은
  함수를 지난다.
- **`activity`로 세지 않는다**(보기만 한 사람이 빠진다) · **카드별 조회 추적은 §7** · **순위·점수·판정어를 두지 않는다.**
- 달력의 생일은 날짜 숫자 **옆의 작은 얼굴**(띠 레인은 두 줄뿐 — `CAL_LANES`). 세는 로직은 전부 `utils.js`의 순수 함수이고 logcheck가 지킨다. `todayLocal()`과 값 파싱을 겸하지 말 것(두 번 데었다).

### §4.9 최근 활동 · 프로젝트 연결 지도 · 업무 선후관계 (0020)

- **최근 활동 피드는 카드별로 묶는다**(`groupFeed` · 다섯 카드까지) · activity 이벤트는 전체 재조회가 아니라 피드만 다시 읽는다(500ms 디바운스) · 피드 줄에 `.dc-row`를 붙이지 말 것(검사가 그 클래스로 마감 행을 센다).
- **연결 지도는 힘 배치 노드 그래프이고 고른 해만 본다.** 물리 `utils.forceStep`, 루프·드래그 `useForceGraph`이며 **프로젝트 그래프 뷰와 한 벌이다 — 갈라 두지 마세요.** x 앵커·열 머리글·선 길이는 `FM.AX_*` 한 곳을
  본다.
- **사용자가 정한 것**: 팀은 가운데 열 고정 · 사람·프로젝트는 자기 영역(`zx`) 밖으로 못 나감 · **alpha 냉각으로 멈춤**(상수 감쇠만 쓰면 깨울 때마다 진동) · **끌어다 놓은 노드는 그 자리 고정**(`pinnedIds`) · **끌기는
  그대로**.
- **첫 페인트 전에 조용히 미리 돌린다**(`SETTLE_*` — 초기 폭발이 "촥 펼쳐짐"으로 읽혔다. 초기 x를 두 열로 벌리는 방법은 효과가 없었다) · **선의 목표 길이는 두 층의 앵커 간격**(`EDGE_OF` — 고정값은 앵커와 줄다리기한다).
- 데스크톱은 카드 폭을 다 쓰고 높이는 `가장 붐비는 층 × 30 + 60`(상한 `FM.H_MAX_*` · 사람 덩어리가 안 들어가면 그만큼 더 — 50-a) · **사람·프로젝트는 자기 팀의 띠 높이에 선다**(`ay` — 가독성을 망친 것은 라벨 겹침이 아니라 선의 교차였다) · **겹침은 그릴 때
  푼다**(`spreadLabels` · 사람 층은 얼굴+이름 상자로 `spreadBoxes` — 50-a).
- **선 굵기 = 같이 맡은 업무 수, 선의 유무는 멤버십**(업무 수로 선을 만들면 일 없는 사람이 팀에서 사라진다) · **강조는 id로 기억하고 호버는 진짜 마우스에만**(`pointerType === 'mouse'`) · **폭을 재기 전에는 노드도 만들지
  않는다.**
- **연도로 거른다** — 값은 `hooks/useProjectYear` **모듈 스토어 하나**라 지도·'프로젝트 진행'·탭 줄이 같이 따라가고, 바꿀 때 지도가 화면에서 안 움직이게 보정한다(`pickYear` · 스크롤하는 것은 창이 아니라 `main`이다).
- **업무 선후관계는 `cards.depends_on`**(uuid[] · §6-27) · 그래프 뷰는 **자리를 먼저 짜고**(`depGraphLayout` — 넓은 판은 깊이 = 열(왼쪽이 먼저), 좁은 판은 깊이 = 줄(위가 먼저) · 선이 없는 업무는 격자로 면에 편다 · 50-b) 힘 배치는
  그 자리를 앵커로 끌기·자리 잡는 모션만 맡는다 · 선행이 끝났으면 초록, 아직이면 회색. 선의 교차는 구조적으로 남는다(고치려면 **먼저 물어보세요**).
- **presence는 `services/presence.js`가 채널을 직접 소유**(스토어에 섞으면 재조회마다 사라진다)하고 `utils.viewersOf`가 사람마다 `at`이 가장 큰 meta **하나만** 남긴다(§6-24-b) · 교회 화면은
  `projectId`가 null · realtime-js의 ref 버그를 `healRefs`가 join·leave **둘 다**에서 메운다. **상대 시간 라벨은 `useMinuteTick`을 그 라벨이 있는 컴포넌트에만** 붙인다.
- **수정 모드에도 업무 창 사이드바를 그대로 둔다** · `useStore` 셀렉터에서 **매번 새 배열을 만들면 무한 리렌더**다.

### §4.10 대시보드 인사말

- 인사말은 **나에게 말을 거는 문장**이라 `utils.myScope`로 내 것만 센다(담당자 없는 업무는 '공통'으로 함께). KPI·목록은 상단 세그먼트를 따라간다 — 그건 필터의 일이다.
- 내 지연은 없는데 KPI에 숫자가 있는 경우(남의 것)를 위해 **`잘하고 있어요!`** 를 따로 둔다. `내가 맡은 업무에는 없네요`는 **남과 견주는 문장**이라 쓰지 않는다(§8).

### §4.11 댓글 답글 (2026-08-31)

- **답글 입력은 댓글 입력과 같은 부품·같은 규칙**(`MentionInput` · Enter=등록 · Shift+Enter=줄바꿈). 갈라 두면 @멘션 자동완성이 없어 **알림이 아무 오류 없이 그냥 안 간다**(표시명 정확 일치 — §6-45).
- **취소·답글 버튼이 있다**(모바일에는 Esc가 없다) 그래서 Enter/Esc 안내 문구를 뺐다. `○○님에게 답글` 한 줄과 `답글 3`(작성 중이면 `· 작성 중`)이 언제나 보인다 — hover로만 나오면 §8 위반.
- **초안은 원 댓글별**(`replyDrafts`)이고 접어도 남는다 · `keepVisible`을 작성칸에 걸어 둔다.
- **답글의 답글은 없다**(한 단계만 · 저장 구조 `comments.parent_id`는 받는다). `tests/modalclose`가 지킨다.

### §4.12 목록 순서 — 무엇이 위로 오나 (2026-08-31)

- 정렬 규칙은 `utils.js`의 순수 함수이고 logcheck가 지킨다. **'끝낸 날'은 언제나 `utils.completedTime` (= `cards.completed_at`)이다** — `updatedAt`은 첨부만 올려도 트리거가 밀어 올린다.
- 마감 목록 = `byDue`("앞으로 무엇이 급한가") · **'끝낸 업무' 구간 = `byCompleted`**(0033, 방금 끝낸 것이 맨 위) 이고 **그 구간은 날짜 칸도 끝낸 날**(`rowDate`) · 칸반 컬럼 안 = `position` →
  `byDue`(0024) · 프로젝트 탭 = `position` → `createdAt`(0021) · 가입한 사람 모달 = `visitOrder`(§4.9).
- 선행 업무 후보 = `byNewest`(`createdAt`↓) — **`updatedAt`을 보지 않는다**(남이 옛 제목만 고쳐도 순서가 흔들린다).
- **정렬 기준은 화면에 보여야 한다** — `무엇으로 세우나`와 `무엇을 보여주나`가 같은 값인지 먼저 확인한다.
- **`completed_at`의 주인은 DB 트리거 하나**(`set_card_updated_meta`) — 저장 경로가 넷이라 앱에서 채우면 한 곳을 빼먹는다. `cardPatch`는 이 칸을 보내지 않고 게스트만 앱이 채운다(규칙이 트리거와 한 글자도 달라선 안
  된다).
- 새 칸을 만들면 **그 값을 쓰던 자리를 전부 grep해서 옮긴다**(0033·0034에서 한 자리를 빼먹었다).

## §6 이미 밟은 함정

코드에는 각 지점에 왜 그렇게 했는지 주석이 달려 있다. 여기 있는 것은 그 주석의 색인이다.

### 레이아웃 · CSS

0. **포털로 띄운 팝오버는 '바깥 클릭' 판정에 자기 자신도 넣어야 한다.** 앵커 ref만 보면 팝오버 안을 누르는 것이 '바깥'이 되어 mousedown에서 닫힌다 — 참고 링크가 이것 때문에 한 건도 저장되지 않았다. 앵커 ref + 본체 ref 둘 다.
   **`el.click()`으로는 재현되지 않는다**(mousedown이 안 나간다).
1. **`position: fixed`가 뷰포트 기준이 아니게 된다** — `.dc-screen`·`.dc-card`의 transform이 조상 containing block이 되어 `DragOverlay`가 100px 아래에서 떴다. fixed로 띄우는 것은 전부
   `createPortal(…, document.body)`.
2. **스크롤 컨테이너의 `padding-bottom`은 넘친 내용에 적용되지 않는다** — `h-full`은 내부 스크롤이 필요한 프로젝트 화면에만(`App.isProjectScreen`). 회귀는 `tests/bottomgap`이 막는다.
3. **CSS로 감추기 ≠ 언마운트** — 내비를 `hidden`/`md:hidden`으로만 가리면 둘 다 마운트되어 알림 종이 두 개가 되고 같은 실시간 채널에 두 번 붙어 앱이 죽는다. `useIsMobile()`로 한쪽만 마운트. **반응형으로 구조가 달라질 때
   컴포넌트를 두 벌 두지 마세요**(`md:contents`로 가는 쪽이 맞다).
4. **Tailwind display 유틸 충돌** — 컴포넌트 기본 클래스의 `inline-flex`가 호출부의 `hidden`과 같은 레이어라 `hidden`이 진다. display는 호출부가 소유한다.
5. **`<button>`은 내용을 수직 중앙 정렬한다** — 형제가 `div`인 grid에서 라벨이 8px 어긋난다(`block` 추가).
6. **iOS Safari의 `transform-box`가 Chrome과 다르다** — 회전한 SVG `<text>`가 부모 밖으로 튄다. HTML을 겹치세요.
7. **`touch-action: pan-x`는 자손 전체에 걸린다** — 안쪽 세로 스크롤까지 죽는다. 보드에는 `overscroll-behavior-x`만.
8. **`overscroll-behavior-x: contain` vs `none`** — contain은 자기 고무줄을 남겨 "더 갈 것처럼" 밀린다 → `none`.
9. **`button` 안에 `button`은 유효하지 않다** — 줄 전체가 클릭 대상이면 줄을 `div`로 바꾸고 여는 영역만 button. (번호는 `§6-N`으로 참조되므로 새 항목은 뒤에 붙이지 말고 `9-a`로 갈라 쓴다.)
9-a. **두 줄을 세로로 맞추려면 같은 칸에 넣으세요 — 마진으로 밀지 마세요.** 프로젝트 헤더에서 액션을 버튼과 같은 칸에 두니(감싸개 `contents` + `justify-end`) 양쪽 선이 저절로 맞았다. 폭 계산은 그때만 맞는다.
9-b. **아이콘은 여백까지가 버튼이라 배경 있는 버튼과 선이 안 맞는다.** `p-1.5`(6px) + lucide의 안쪽 2px = 8px이라 상쇄는 `-mr-2`. 판정은 rect가 아니라 **`getBBox()`로 잉크 상자**를 재세요.
9-b-2. **좁은 묶음을 넓은 버튼에 맞출 때는 한쪽 선이 아니라 가운데를 맞춘다** — 한쪽에 붙이는 순간 반대쪽에 구멍이 생긴다. 가운데도 박스가 아니라 자획으로 잡는다(§6-9-b).
9-c. **한 줄에 폭 고정인 것만 모아 두면 좁은 화면에서 서로 파고든다** — 320px에서 얼굴이 버튼 밑으로 들어갔고 `main`의 가로 스크롤은 0이라 넘침 검사에 안 걸렸다. **줄마다 '양보할 것'을 하나 정하세요**(`truncate min-w-0`).
9-c-2. **`<button>`은 `display:flex`를 줘도 내용 폭으로 줄어든다.** 음수 마진으로 좌우를 넓히는 줄은 `w-[calc(100%+16px)]`로 폭을 직접 준다. 같은 목록에 button 줄과 div 줄이 섞이면 같은 클래스를 준다.
9-d. **모바일 입력 글자 크기를 CSS 한 줄로 덮지 마세요.** `input{font-size:16px!important}`가 11~13px 칸을 키우고 `text-2xl` 제목을 줄여 위계를 무너뜨렸다. 자동 확대는 viewport의
    `maximum-scale=1`로 막는다(`tests/mobbits`).
9-e. **스켈레톤은 `animate-pulse`로 두지 마세요** — 흰 배경 위 옅은 회색에서는 변화가 안 보여 "빈 상자"로 읽힌다. `.dc-skeleton`이 훑고 지나가는 빛으로 그린다(reduced-motion에서는 정적 음영).
9-f. **스켈레톤이 끝나지 않으면 원인은 스켈레톤이 아니다** — 80px 상자에 1.5MB 원본을 받고 있었다. `createSignedUrl(…, { transform })`으로 200px을 받는다(변환은 토큰에 묶여 묶음 발급을 못 쓴다). 자리를 잡는
    스켈레톤은 실제 줄과 **같은 높이**여야 하고 개수를 자르면 안 된다.
9-g. **서명 URL 캐시는 '주소를 오래 유지하는 것'이 전부다** — 브라우저 캐시는 주소가 같을 때만 맞는다. 썸네일만 7일로 서명해 6일까지 재사용하고 저장은 **localStorage**(탭을 닫으면 주소가 바뀌어 캐시가 빗나간다).
9-h. **빈 상태의 `min-h-[46vh]` 같은 고정값은 화면마다 어긋난다** — 스크롤 박스 안에서 제 자리를 재서 남는 만큼을 **min-height로만** 준다(`worshipParts.useFillRest`). 자기 아래에 깔린 것(`pb-*`·뒤
    형제)도 빼야 한다.
9-i. **형광펜·강조 배경은 블록이 아니라 인라인 요소에** — `<mark>` + `box-decoration-break: clone` (`wordBible.HL_STYLE`). 절 번호는 mark 밖에 둔다.
9-j. **눌릴 것처럼 보이는 화살표는 눌려야 한다** — 본문 선택 피커의 ▾가 장식용 SVG였다(`worshipPassage.jsx`). 검사는 `el.click()`이 아니라 실제 mousedown으로 해야 잡힌다.
9-k. **`max-w`는 그리드 트랙 안에서 빈 띠를 만든다** — 말씀 본문 열의 `max-w-[46rem]`이 1000px에서 오른쪽 216px을 비웠다. 칸은 자기 트랙을 다 쓰게 두고 폭은 트랙 정의(`minmax`)로 줄인다. 읽기 폭 상한은 폐기.
9-l. **조건부 Fragment는 그 자리의 DOM 노드를 새로 만든다** — 고른 절만 `<>…</>`로 감싸면 선택·포커스가 끊긴다. 언제나 같은 모양으로 감싼다(`wordBible.PassageText`).
9-m. **위치를 재는 팝오버보다 문서 흐름 배치를 먼저 검토한다** — 형광펜 도구 줄은 눌린 절의 다음 형제로 흐름 안에 그려 해결했다(17-b·17-c 뒤). 잴 것이 없으면 어긋날 자리도 없다.
9-n. **캐시 훅으로 화면을 채울 때는 '어느 키의 값인지'를 값에 담아라** — 앞 날짜 값이 새 날짜를 덮어 묵상이 빈 칸이 됐다. 묶음에 `date`를 담고 같을 때만 반영(`wordView`), 모임은 `useSettled(key, loading)`.
9-o. **등장 애니메이션(transform)은 쌓임 문맥을 만든다** — 아래 카드의 `animate-in`이 위 데이트피커 패널을 덮었다. 패널을 가진 컨테이너에 `relative z-20`.
9-p. **캐시 값을 첫 렌더부터 써라**(`useState` 초기값) — 이펙트에 맡기면 한 프레임 스켈레톤이 그려진다.
9-q. **한 줄에 안 들어가는 메타는 접거나 자르지 말고 도막을 뺀다 — 기준은 화면 폭이 아니라 그 상자 폭.** `.worship-card-meta`에 **컨테이너 쿼리**로 도막을 빼고, 구분점은 각 도막 **앞**에 붙인다(같이 빠지게).
    `truncate`는 규칙이 아니라 마지막 안전망. 카드 폭은 화면 폭에 비례하지 않는다(3열은 `2xl`부터).
9-r. **모바일 한 열 격자에 `grid-cols-1`을 빼면 칸이 내용 폭을 따라 넓어진다** — `auto` 트랙의 최소 폭이 min-content라 긴 메타가 카드를 오른쪽으로 밀어낸다. `grid-cols-1`은
    `minmax(0,1fr)`이다(`tests/home` 6-b).
9-s. **`overflow`도 `text-overflow`도 인라인 상자에는 걸리지 않는다** — 자르는 줄에는 `block`을 같이 준다 (`homeView.ONE_LINE`). flex 안에서는 `min-w-0`도 필요하다.
9-t. **낡은 Blink는 `button`에 `align-items: flex-start`를 걸어 둔다**(카카오 인앱 웹뷰 축) — 카드를 `<button class="flex flex-col">`로 만들면 제목 줄이 글자 폭만큼만 선다.
    `items-stretch`를 직접 적으세요.
9-u. **고정 폭 칸에는 가장 긴 값이 들어가는지 재 보고 `whitespace-nowrap`을 같이 준다** — 홈 마감 날짜 칸이 `w-11`이라 `26. 9. 13.`이 두 줄로 접혔다. 폭을 없애지 말고 재서 늘리세요(제목 시작 자리를 맞추는 값이다).
9-v. **스크롤하는 상자는 `main` 하나이고 화면이 바뀌어도 그 통은 그대로다** — `key`로 리마운트해도 scrollTop이 안 돌아온다. App이 `useLayoutEffect([activeMenu])`로 0으로 되돌리되 의도된 스크롤은
    `keepScrollRef`로 비켜 준다.
9-w. **스켈레톤이 '자리를 지킨다'면 줄 상자까지 같아야 한다** — 높이를 px로 박지 않고 폭 0 글자(U+200B)로 진짜 줄 상자를 만들고 뼈대를 절대 위치로 얹는다(§6-9-e의 짝).
9-x. **'하나라도 오면 있는 것만 세운다'는 순서를 깨뜨린다** — 갈래별 로딩이면 **아직 안 온 자리도 목록에 남긴다** (`homeView.orderedSlots`의 `wait`).
9-y. **가로 스크롤 통의 `padding-right`는 넘친 내용에 안 걸린다**(§6-2의 가로판) — 끝 여백은 `pr-*`이 아니라 `after:content-[''] after:shrink-0 after:w-3`로 flex 항목을 하나
    세운다(`roster.CHIP_ROW`·`views.TEAM_CHIP_ROW`).
9-z. **`flex-wrap`에 줄을 맡기면 좁은 폭에서 마지막 항목만 떨어져 고아 줄이 된다** — 줄을 **정해서** 그린다. `basis-full sm:basis-auto`는 세그먼트 자신이 아니라 **감싸개**에 · `flex-1` 빈 칸 대신
    `ml-auto`를 쓴다.
9-aa. **sticky의 통은 `overflow != visible`로 찾아야 한다** — `auto|scroll`만 보면 `overflow:hidden` 조상을 지나쳐 재는 상자와 붙는 상자가 달라진다(`MarkdownEditor.useStickyTop` ·
    편집기 자신·`window.resize`도 듣는다). **바는 폭과 상관없이 한 벌이다**(사용자 결정 2026-09-11 — "그냥 데스크톱처럼 똑같은 방식으로 모바일·태블릿에서도 되게"): 붙으면 **상자가 아니라 줄**이
    된다 — 둥근 모서리·좌우·위 선을 걷고 아래 선 하나와 `shadow-soft`만 남기며 배경은 `useStickyTop`이 재 온 **통의 바탕색**이다(상수로 박으면 업무 창과 페이지 노트 중 한쪽이 틀어진다 ·
    150ms `--ease-out-quint` · **불투명이고 블러는 없다**). 붙는 자리는 통 안 머리줄의 아래끝이고, 머리줄이 통 **밖**이면 `-paddingTop`이라 통의 테두리 상자 위다 — 모바일 페이지는 그 자리가
    곧 `MobileTopBar` 바로 밑이고(`MobileTopBar`는 `main`의 형제다), 모바일 풀스크린 업무 창은 그 창 머리줄(`shrink-0`) 바로 밑이다. 폭 여섯 × 자리 셋 매트릭스가 `tests/handoff`에 있다.
    **그 전에 모바일만 화면 아래(키보드 위) 고정으로 갈랐다가 걷었다** — 9-aa-4.
9-aa-2. (빈 번호 — 걷어낸 모바일 고정 갈래에 딸린 함정이었다. 번호는 코드가 가리키므로 그대로 둔다 · 9-aa-4)
9-aa-3. **'붙었나'는 관찰자(IntersectionObserver)가 아니라 바와 센티넬의 거리로 잰다**(2026-09-12). 관찰자는 `root`·`rootMargin`·통의 padding을 전부
    맞춰야 했고(2026-09-11에 `root`를 통으로, 아래 margin을 `100000px`로 열어 고쳤는데도) 페이지 통에서는 판정이 뒤집힌 채 굳는 일이 있었다(모바일 390에서
    붙었는데 상자, 안 붙었는데 줄 — Puppeteer 확인). 거리는 단순하다: 센티넬은 바 바로 위 1px 줄이라 안 붙으면 둘의 `top` 차이가 1px, 붙으면 바만 멈춰 벌어진다.
    스크롤은 **`document`에서 capture로** 듣는다(scroll은 버블링하지 않지만 capture는 어느 통이든 지나간다 — 통을 찾아 거기 걸면 통이 늦게 잡혀 창에 걸린다).
    **바는 잴 때마다 찾는다** — `useEditor`가 첫 렌더에서 null이라 Toolbar가 아직 없고, 그때 ref를 한 번만 잡으면 영영 null이다(`data-stuck`이 0에 굳어 있던 원인).
    `data-stuck="0|1"`이 그 상태를 그대로 내놓으니 검사·디버그는 그것을 보면 된다.
9-aa-4. **서식 바를 모바일에서 키보드 위에 고정하려고 했으나 걷었다**(사용자 결정 2026-09-11). 하루 안에 `bottom` → `top` → `body` 포털까지 갔는데 실기기 아이폰에서는 바가 끝내 키보드 위에
    서지 않았다(스크린샷 — iOS 키보드 보조 줄 뒤/저장 버튼 아래의 애매한 자리). `visualViewport` 계산이 헤드리스의 가짜 값과 실기기에서 다르게 움직였다는 뜻이다. 그래서 **모든 폭에서 sticky-top
    하나**로 합쳤다(9-aa) — 폭 분기·포털·`visualViewport` 리스너·포커스 때만 보이기·편집 칸 `padding-bottom`이 전부 빠졌다. `tests/handoff` 매트릭스가 **body 직계 자식 포털이 없다**를
    단정해 되돌아가는 것을 막는다. **다시 시도한다면 실기기에서 `visualViewport.height`·`offsetTop`이 키보드가 열리고 닫힐 때 실제로 어떻게 변하는지 로그로 먼저 확인할 것** — 그 값을 모르는 채로
    계산식을 고치는 일은 이미 세 번 헛돌았다. 곁다리로 남은 사실 둘: ① iOS 사파리의 `position: fixed`는 레이아웃 뷰포트 기준이고 키보드가 열려도 `innerHeight`가 그대로일 수도 줄 수도 있다.
    ② **transform이 걸린 조상이 있으면 fixed의 기준이 뷰포트가 아니다**(§6-1과 같은 함정) — 화면 뿌리 `.dc-screen`의 등장 애니메이션이 끝난 뒤에도 항등 행렬로 남는다.
9-aa-5. **고친 방법(2026-09-18)** — 바를 건드린 게 아니라 **화면 뿌리 높이를 `visualViewport.height`로 따라가게** 했다(`App.jsx`가 그 값을 `--app-vh`로 내보내고 뿌리가 `h-[var(--app-vh,100dvh)]`).
    아이폰(standalone PWA)은 키보드가 올라와도 `100dvh`를 안 줄이고 **보이는 창만 줄인 뒤 화면을 위로 미는데**, 뿌리가 보이는 창만큼이면 밀어낼 것이 없어 sticky-top 바가 제자리에 선다.
    **상수를 계산하지 않고**(9-aa-4가 적어 둔 헛돌이가 그것이다) **transform도 쓰지 않는다**(위 ② — fixed 자손이 어긋난다). `interactive-widget=resizes-content`는 사파리가 안 듣는다
    (2026-09-18에 넣었다 되돌렸다 — 크롬 안드로이드에만 듣는다). 검사는 `tests/mobbits`가 그 변수를 흔들어 본다. **사용자 실기기 확인 완료**("서식바는 일단 완료").
9-aa-5-a. **줄어든 높이가 남으면 어느 화면이든 아래 절반이 빈다**(2026-09-27 신고). `--app-vh`는 키보드가 내려갈 때 오는 resize로만 되돌아오는데
    그 이벤트가 안 오는 때가 있다(홈 화면 웹앱 · 앱을 오갈 때) — 그러면 키보드 높이만큼(대략 절반) 줄어든 뿌리가 남아 스크롤도 그 안에서만 된다.
    **입력칸에 포커스가 없으면 `innerHeight` 아래로 줄이지 않는다**(`App.jsx` `visibleH`) + `focusout`·`visibilitychange`·`pageshow`에서 다시 잰다. 배율도 곱한다(손가락 2배 확대면 보이는 창이 정확히 절반). 검사 `tests/mobbits`.
9-aa-6. **저장 형식은 빈 줄을 합치지 않는다**(2026-09-25 · `markdown.js`) — 빈 문단 N개 = 줄바꿈 N+1개. 끝은 **줄바꿈만** 걷는다(`\s+$`로 걷으면 끝의 빈 항목 `- `가 `-` 글자가 됐다).
    옛 저장은 빈 줄을 하나로 접고 도막 첫 줄 들여쓰기를 지워서, 저장·다시 열기마다 줄이 움직였다(`tests/mdcheck`).
9-aa-7. **블록 안 줄바꿈은 공백으로 적는다**(제목·목록·체크) — 마크다운 한 줄이 한 블록이라 줄바꿈을 그대로 적으면 다시 읽을 때 블록이 갈린다. 편집기도 그 자리의 Shift+Enter·Mod+Enter를 Enter처럼 한다(`BlockBreaks`)
    · 문단 안 Shift+Enter는 줄바꿈 그대로. **중첩 목록은 평평하게 적고 목록 안 Tab은 들이지 않는다**(읽는 쪽이 들여쓰기를 안 본다) · 이어진 번호 줄은 읽을 때의 차례로 적는다(`renumberRuns`).
9-aa-8. **문법처럼 생긴 문단 줄은 `\`로 막는다**(`needsEscape`·`unescapeLine`) — 평문으로 친 `# `·`- `·`1. ` 줄이 저장 뒤 제목·목록이 됐다. 읽는 셋(`mdToDoc`·`RichText`·paper `paperBlocks`)이 같은 함수를 쓴다 —
    **새 읽는 자리를 만들면 `unescapeLine`을 먼저 부를 것**(안 부르면 `\`가 글자로 찍힌다). 이미지 주소 단독 줄은 막지 않는다. 평문 붙여넣기는 `clipboardTextParser`(줄마다 문단 · 빈 줄은 빈 문단).
9-aa-9. **노트 도막 사이 줄은 그대로 되적는다** — `ensureNoteSections`는 `splitRaw`로 도막 사이를 손대지 않고, 종이용 `splitNoteSections`는 도막 앞뒤 **빈 줄만** 걷는다(첫 줄 들여쓰기는 남는다).
    잠긴 도막 바로 뒤 빈 문단(다음이 제목·끝)에서 Backspace·Delete는 아무 일도 안 하고, 지워지면 appendTransaction이 빈 문단을 도로 끼운다(`LockedHeadings`) — 그 줄이 없으면 도막 아래에 커서를 둘 데가 없다.
9-aa-10. **개발 모드 StrictMode는 effect를 두 번 돌린다** — 예배 노트 `MyNote`가 두 번째에 되살린 초안을 서버 note로 덮었다. 같은 주보에서 note만 새로 오면(공유 토글·캐시 뒤 조회) 고치던 글·편집 모드를
    건드리지 않고, **같은 note 객체면 건너뛴다**. 초안은 1.2초 안에 떠나도 열쇠를 떠날 때 `pendingDraft`를 쓴다(말씀·예배 둘 다).
9-aa-11. **읽기 종이 = 편집 화면**(사용자 결정 A1 · 2026-09-25) — 값은 `.note-paper .tiptap`에서 온다: 블록 사이 4px · li 2px · 체크 항목 아래 4px(편집 쪽 `li > div > p`의 margin) · 빈 줄 = 한 줄(`paper-gap`) ·
    break-spaces · 두 열에서 첫 블록 min-height 29px(편집 격자 행이 라벨 높이로 서는 것) · 한 열에서 라벨 line-height 1.6 · row-gap 3px. **`.paper-note` 안쪽만**(주보 종이 불변). **편집 쪽 CSS를 바꾸면 이 값도 같이**
    (`tests/word`·`tests/handoff`가 두 폭에서 줄 위치 차 0을 잰다). 업무 보기(`RichText`)도 빈 줄 = 빈 문단 하나, 문단은 break-spaces.
9-ab. **읽기 상자의 높이는 자리표가 아니라 편집기의 실제 높이다**(센티넬 `h-px` 때문에 1px 크다). `display:none`에서 막 풀린 상자에는 같은 프레임에 focus가 안 먹는다. 달력 격자는 6주 높이를 늘 잡는다.
9-ac. **머리줄을 카드로 바꾸면 그 아래 빈 상태의 '남는 자리'가 그만큼 줄어든다** — `useFillRest`가 재는 값이라 `centered()` 문턱을 조용히 넘는다. "오른쪽 끝" 검사도 content box 기준으로.
9-ad. **'자리를 잡았다'를 ref로 기억하면 도착한 프레임에 다시 그리지 않는다** — `groupsParts.useSettled`가 ref로 키를 들어 스켈레톤이 그대로 섰다("공유된 예배 노트가 계속 스켈레톤"). state로
    바꿨다(`tests/groups`).
9-ae. **하단 탭바 위에 얹는 고정 줄은 상수 rem으로 앉히면 안 된다** — `MobileTabBar`가 ResizeObserver로 실측을 `--mobile-tab-bar-h`로 내보내고 얹는 쪽이 그것을 `bottom`으로 쓴다.
9-af. **낙관적 줄에도 갈래(kind)를 실어야 한다** — `fileKindOf` 기본값이 송폼이라 큐시트가 5~10초 동안 찬양 탭에 섰다(`worshipView.uploadFiles`의 `staged`). 짝으로 읽히는 두 입력칸에 한쪽만 `wide`를 주지
    말 것.
9-ag. **업무의 '이번 주'는 주일(일)~토요일의 달력 주다** — 기준 함수는 `utils.weekEndOf(todayIso)` 하나이고 KPI와 마감 구간이 **같은 함수**를 봐야 한다. 날짜 덧셈은 `Z`로 파싱하고 UTC 게터만 쓴다.
9-ah. **유튜브 제목이 굵게 들어오는 것은 서식이 아니라 글자다**(유니코드 수학 알파벳) — 받는 자리에서 NFKC로 접는다(`services/titleText.cleanTitle`, 폭 없는 글자는 따로). **서버(api/yt.js)와 앱 두 곳**에 둔다.
9-ai. **출석 메모는 명시 저장이다** — `service.attendance_note`가 진실이고, 저장 잠금은 '바뀐 것이 없을 때'뿐이다 (비운 메모도 저장이다). 저장 뒤 값이 갈리는 프레임에 상태를 비우면 '저장되었어요'가 같은 프레임에 지워진다.
9-aj. **라벨이 칸 위에 앉는 줄에서는 칸 높이를 맞춰야 한다**(`items-end`만으로는 이름표가 계단이 된다). 좁은 폭에서는 `order-*`로 제목을 먼저 세운다.
9-ak. **참석 수의 기준 주보는 `groups.attendanceSunday`**(발행된 주일 중 오늘까지 왔고 출석 행이 있는 최근 것, 없으면 `pastSunday`)다. `latestSunday`는 **순모임 가이드 전용**(앞으로 올 주일 포함) —
    **다시 합치지 말 것.**
9-al. **캐시 한 벌로 딥링크를 판정하면 안 된다** — 첫 한 벌은 stale이라 소모임 QR 신청이 그 프레임에 판정돼 사라졌다. 한 번 쓰고 버리는 값은 `!loading && !stale`(`bundleFresh`)까지 들고 있는다.
9-am. **`.dc-nav`는 화면이 살아 있는 내내 붙어 있다** — 그 안의 모든 `dc-screen`은 계속 fade다. 화면 **안쪽** 이동에 방향을 주려면 겉 한 겹(`dc-nav dc-nav-fwd/back` + `key`)을 스스로
    만든다(`groupsClub.ClubsPanel`).
9-an. **터치·좁은 화면에서는 `PersonPick` 목록을 포털이 아니라 칸 바로 아래 보통 흐름에 그린다** (`groupsParts.isTouchNarrow`) — **iOS 사파리는 키보드가 뜬 동안 fixed를 제자리에 안 그린다.** 데스크톱 포털은
    visualViewport 기준 + rAF로 앵커를 견주어 재배치하고, 위로 뒤집기는 위가 더 넓을 때만.
9-ao. **검사에서 등장 애니메이션이 붙은 요소를 밀 때는 transform이 아니라 margin을 쓴다**(`fill-mode: both`가 `transform: none`을 남긴다). `tests/groups`의 주보 날짜는 오늘 기준 상대값이다.
9-ap. **표를 실시간 발행에 더하면 세 자리를 같이 고친다** — 마이그레이션 + `liveV2.TABLE_CACHE` 한 줄 + logcheck의 표 개수. **모임 접두는 `groups:all`·`groups:roster`·`groups:mine` 셋으로 나눠
    적는다** (`dropCache`는 글자 비교라 맨 `groups`로 두면 `groups:guide:*`까지 딸려 지워진다).
9-aq. **본문 검색 풀(`bible.forEachPool`)은 받는 것만 겹치고 훑기는 정경 순서다**(도착 순으로 훑으면 결과와 잘리는 자리가 정경 순을 잃는다). **Cache Storage `bible-v1`은 만료가 없다** — 본문을 갈면 이름의 숫자를
    올린다. fetch를 막아 실패를 만드는 검사는 새로고침 **전에** `caches.delete`(뒤에 지우면 앱 부팅과 경주).
9-ar. **AI 검색은 참조만 받고 본문은 우리 파일이 정답이다**(`bibleSearch.js`). 프롬프트에 **책 이름 목록을 실어야** `parseRef`가 읽는다. 빈 답은 캐시하지 않는다(안내 문구가 굳는다).
9-as. **손대지 않은 템플릿은 빈 노트다**(`noteTemplate.isTemplateOnly`) — 아니면 아무도 안 쓴 제목 줄이 저장되어 나눔·잔디에 오른다. **옛 도막 이름은 `LEGACY_SECTIONS`에 쌓는다**('본문'까지 — 갈아치우면 옛 빈 노트가 '사람이
    쓴 글'이 된다). 편집기를 한 바퀴 돌면 끝의 빈 줄이 사라지므로 줄 단위·빈 줄 무시로 판정한다.
9-at. **멘션 규칙은 한 벌**(`utils.splitMention`) — 뽑는 쪽만 꼬리 문장부호를 떼면 `(@박지호)`의 닫는 괄호가 강조에 들어간다. 알림을 받는 이름과 화면에서 강조되는 글자가 같아야 한다.
9-au. **SUIT에 없는 글자는 한 글꼴에서 나와야 한다** — 보조 글꼴 `Daboot Symbols`(symbols.css)를 `--font-sans`의 SUIT **바로 뒤**에 둔다. 범위를 늘리면 `scripts/subset_symbols.py`의
    RANGE와 symbols.css를 같이 고친다.
9-av. **순모임 가이드 종이 색은 라이트 값으로 박아 두었다**(토큰을 바꿔도 안 따라온다 — index.css `:root`와 손으로 맞춘다). 머리 줄과 섹션 머리줄에 '순모임 가이드'가 두 번 있는 것은 의도다(인쇄물에 제목이 있어야 한다).
9-aw. **스켈레톤은 '기다리는 그림'이 아니라 '자리를 지키는 그림'이다** — 화면 머리의 **조건 없는 줄**은 스켈레톤도 같은 높이로 잡고(`worship-loading-chips`), 자격·건수가 정하는 줄은 잡지 않는다(빈 띠가 남는다).
9-ax. **`max-w`는 트랙 안에 빈 띠를 만든다 — 세 번째 사례**(주보 편집 폼·본문 보기·출석 메모). 새 구역에 폭 상한을 붙이려면 1440에서 옆 구역과 오른쪽 끝을 맞춰 보고 붙인다.
9-ay. **`line-clamp` 넘침 판정은 폭이 바뀌면 다시 잰다**(`NoticeCard` — ResizeObserver). **펼친 동안은 재지 않는다** (늘 '안 넘침'이 나와 접는 프레임에 버튼이 깜빡인다).
9-az. **flex-wrap으로 접히는 줄은 둘째 줄의 왼쪽을 손으로 맞춘다**(`ml-[1.625rem] sm:ml-0`). 접힐 때 **'누구 옆에 서는지'까지 바뀐다** — 인원 수가 순장 칸 줄로 내려가 순장에 딸린 숫자로 읽혔다(`order-*` +
    `basis-full`).
9-ba. **같은 자리에 그려지는 같은 부품은 prop만 갈려도 state를 물려받는다**(§6-18의 새 사례). `key`로 리마운트하면 오갈 때마다 접힘으로 되돌아가니 **state 열쇠에 갈래 이름을 넣는다**(`MarkSection`).
9-bb. **검색어 표시는 첫 등장만 칠하면 안 된다** — `String.split(q)`로 전부 칠한다(`wordBible.highlight`).
9-bc. **성경 상태 그릇은 `useStateBox()` 한 벌이다**(캐시 초깃값 · `edited` · `adopt` · `update`). QT 본문과 리더가 그릇은 같고 읽는 이펙트만 다르다(logcheck가 자리를 못 박는다).
9-bd. **세그먼트에는 `aria-pressed`, 탭 줄에는 `role="tablist"/"tab"`**(`aria-selected`는 tab에만 뜻이 있다).
9-be. **wordView 도구 줄과 worshipDetail `NOTE_TOOLS`는 배치가 다르다**(2열 vs 4열) — 둘 다 고아 줄이 없어 합치지 않았다. §6-9-z의 "같은 배치"라는 설명은 사실이 아니다.
9-bf. **컴포넌트를 화면 함수 안에서 만들면 렌더마다 리마운트다** — `fill-mode: both`라 등장 모션이 다시 돌고, `useMinuteTick` 같은 화면에서는 목록이 **매분 깜빡인다**(멤버 화면 `MemberRow`). 모듈 바깥에 둔다.
9-bg. **한 화면이 자격과 한 벌을 나란히 읽으면 같은 표를 두 번 읽기 쉽다** — `groups.share(key, run)`가 같은 틱의 중복 조회를 묶는다(캐시가 아니라 in-flight 창). 홈도 같은 짝을 부르므로 **서비스 계층**에 둔다.
9-bh. **연도·탭처럼 사람이 방금 누른 조작기는 로딩 중에도 화면에 남는다** — 껍데기는 세워 두고 바뀌는 목록 자리만 잡는다(`SunAdminPanel`의 `ADMIN_SKELETON`).
9-bi. **`ClubsPanel`의 `key={club:<id>}`는 상세를 통째로 다시 마운트한다** — `useEffect([club.id])`로 칸을 닫던 코드는 이제 대개 돌지 않는다. key를 걷으면 되살아나는 함정이라 셋(편집·QR·모임 만들기)을 다
    닫아 둔다.
9-bj. **긴 클라이언트 작업에는 `busy`가 불리언이면 모자란다** — 어느 버튼이 일하는 중인지를 담아야 그 버튼에만 스피너를 놓을 수 있다(`sunGuide`의 `'' | make | save | pin | image`).
9-bk. **같은 구글 iframe을 띄우는 자리가 다섯이다**(`sheet`·`gdoc`·`drive`·`office`·`InlineSheet`) — 갈래를 늘릴 때 **준비 화면(`PreparingFrame`)·`FRAME_SETTLE`·페이드 셋을 같이**
    붙인다(`tests/three`가 소스로 못 박는다).
9-bl. **`useMemo`의 의존성에 매 렌더 새로 만드는 배열을 넣으면 그 memo는 한 번도 맞지 않는다** (`MyTasksView.shown`·`TeamView.openTasks`·`ScheduleView.dated`) — 거른 목록도 같이 묶는다.
9-bm. **dnd-kit은 끄는 동안 모든 draggable을 프레임마다 다시 그린다** — 자식에게 넘기는 **엘리먼트를 인라인으로 만들면 그 자식의 `React.memo`가 무력화된다**(`boards.jsx`의
    `action={<StatusMoveButton/>}`). 엘리먼트도 `useMemo`.
9-bn. **`callGemini`에 상한이 없으면 답이 안 올 때 화면이 스켈레톤에 굳는다** — `CALL_TIMEOUT_MS = 25000`이고 **AbortError는 `needDeploy`가 아니라 `failed`로 가른다**. 서버 함수 셋(drive 55
    · yt 8 · ai 25초)이 플랫폼 maxDuration보다 먼저 끊고 한국어 이유를 실어 보낸다.
9-bo. **`config.js`의 팀 표 셋(TEAMS·TEAM_FG·TEAM_TOKENS)은 Tailwind 안전목록이다** — `bg-tag-pink` 같은 클래스가 소스 통틀어 여기에만 통짜로 있다. 토큰에서 만들게 바꾸면 팀 색이 빌드에서 통째로 사라진다.
9-bp. **한 벌로 모은 규칙 셋**: 교회 축 목록 `layout.CHURCH_MENUS`(App은 `CHURCH_ORDER`로 가져다 쓴다) · 확장자→구글 편집기 표 `utils.GOOGLE_EDITOR` · 화면 가림 비밀번호
    `viewPw.js`(**`cloud.js`를 절대 import하지 않는다** — supabase가 딸려 와 노드 검사가 깨진다) · 홈 날짜 `worship.formatServiceDate` · `BTN_SOFT`.
9-bq. **`tests/assignees.mjs`는 `cloud.js`를 통째로 복사해 돌린다**(import를 절대 경로로 바꿔 자동으로 견딘다). **스위트마다 CDP 포트가 고정**이라 같은 스위트를 병렬로 돌리면 충돌한다 — 배분하세요(§6-42-a).
9-br. **검사 중 화면 좌표를 견줄 때는 `.dc-card`가 붙은 요소를 재지 않는다**(등장 연출로 5px 내려온 프레임이 있어 늘 어긋난다) — 그 부모(격자·상자)를 잰다.
9-bs. **검색 결과 머리줄은 `wordBible.searchHeads()` 한 자리에서 정한다** — 낱말 0건 + AI 있음이면 낱말 줄 없이 AI 줄만. 게스트는 AI 도막이 못 서므로 이 순수 함수로만 검사된다.
9-bt. **검색창 안내 회전은 `layout.useRotatingHint(on, hints)`/`SearchHint` 한 벌**이고 문구 배열만 받는다. AI 문구는 `aiEnabled()`일 때만 넣는다(없는 것을 약속하지 않게). 줄이 하나면 타이머를 안 건다.
    검사에서 `::placeholder`는 `getComputedStyle`로 못 재니 감추는 클래스를 본다.
9-bu. **`inline-flex` 링크를 `items-baseline` 줄에 넣으면 아이콘 밑동이 기준선이 된다**(2~3px 떠오른다) — 글자 크기가 다른 칸이 섞인 줄은 `items-center` + `leading-none`으로 맞춘다.
9-bv. **주보 편집의 재생목록 칸은 주보에 적힌 주소를 그대로 세운다**(빈 칸에서 시작하지 않는다). ×는 `praise_playlist_url`만 비우고 **가져온 곡은 지우지 않는다**(곡은 줄마다 지운다 · 0046).
9-bw. **같은 속성의 Tailwind 유틸리티 둘이 한 요소에 붙으면 이기는 것은 CSS에 나온 차례다**(v4: `rounded` < `rounded-[Npx]` < `rounded-full` < `-lg` < `-md` < `-none` < `-sm` < `-xl` < `-xs`) — 클래스 문자열의 순서가 아니다.
    그래서 **임의 값을 테마 이름으로 바꾸면 겹친 자리의 승자가 바뀐다.** `Skeleton`은 자기 `rounded-md`를 붙여서, 부르는 쪽이 넘긴 `rounded-[4px]`·`[5px]` 여섯 곳이 지금 8px로 그려진다(바꾸면 모양이 바뀐다 · HANDOFF §2 ★).

9-bx. **hover로만 드러나는 조작을 `md:opacity-0`으로 숨기면 아이패드에서 사라진다**(md 이상인데 hover가 없다) — `pointer-fine:md:opacity-0`(Tailwind 4.3에 들어 있다). 지금 쓰는 곳: 참고 링크의 자물쇠·X(`links.jsx`) ·
    댓글 수정·삭제(`comments.jsx`) · 프로젝트 이름 연필(`views.jsx`).
9-by. **작은 아이콘 버튼의 누르는 자리를 넓히는 폭은 이웃 조작과의 틈의 절반까지만** — 넘으면 뒤에 오는 버튼(positioned)이 앞 버튼의 가장자리를 빼앗는다. 모양은 그대로(`before:` 가상 요소 · 배경 없음).
    가로로 미는 줄(`x-scroll-lock` = overflow-y:hidden) 안에서는 세로로 넓힌 몫이 잘린다(참고 링크 X의 실제 자리는 14×줄 높이). `boards.jsx`의 카드 줄은 끌기 검사가 좌표를 재서 손대지 않았다.
9-bz. **`export { X } from './a.js'`는 이 파일 안에 이름 X를 만들지 않는다** — 다시 내보내기만 한다. D9에서 `groupsParts`의 `BTN`을
    `components/buttons.js`로 옮기며 그렇게 적었더니 같은 파일의 `FailTail`이 `BTN`을 읽다가 **ReferenceError**로 죽었다(`vite build`는 못 잡는다 —
    실행해야 터진다). 옮긴 이름을 그 파일에서도 쓰면 `import { X } from …; export { X };`.
9-ca. **`*:focus-visible`(index.css)은 레이어 밖이라 `outline-none` 유틸을 이긴다** — 테두리 없는 input을 둥근 상자 안에 둔 칸(성경 검색 ·
    담당자 칸 등)은 상자 안쪽에 네모 테두리가 뜬다. 성경 검색은 상자에 `has-[input:focus-visible]:outline-*` + input에 `outline-none!`로 옮겼다.
    나머지 칸은 전역 규칙을 고칠지부터 정해야 한다(HANDOFF §2 ★).
9-cb. **flex 항목에 준 z-index는 position 없이도 쌓임 맥락을 만든다** — 상단바 상자(`z-20`) 안의 fixed `z-50` 판이 밖의 탭바(`z-40`) 아래에
    깔렸다. **상단바 안에 fixed 판을 새로 두지 말고 body로 포털한다**(모바일 검색 판이 그렇다).
9-cc. **dvh는 아이폰 키보드를 모른다** — 키보드 위에서 끝나야 하는 높이는 `--app-vh`(App.jsx가 visualViewport로 채운다)로 가둔다(모바일 검색 판 ·
    성경 최근 검색어 판의 `fitHeight`).
9-cd. **내용이 바뀌는 스크롤 상자는 scrollTop을 물려받는다** — 검색 결과 상자는 검색어가 바뀌면 0으로 되돌린다(`SearchBox`의 useLayoutEffect).
9-ce. **달력 모바일 칸은 375에서 49px이다** — 날짜 숫자 + 생일 얼굴(13px) + `+N`(10px)이 틈 4px로 겨우 들어간다(두 자리 날짜에서 여유 0.6px).
    이 줄에 무엇을 더하거나 틈을 넓히면 칸을 넘는다(D9에서 6px 틈이 그랬다 · `tests/calfit`이 잰다).
9-cf. **최소 글자 10px · 12px 미만은 muted**(D9) — 새 줄을 쓸 때 `text-[9px]`·`text-[11px] text-fg-faint` 같은 조합을 쓰지 않는다.
    예외는 얼굴 원 안의 머리글자와 종이(주보 종이 `paper.jsx` · 가이드 표지)다. `tests/handoff`가 소스를, `tests/themefit`이 v2·전역 화면의
    계산값을 본다 — **색을 부모에 두고 글자 크기를 자식에 두면 소스 검사는 못 잡는다**(보드 상태 칩의 개수가 그랬다 · themefit이 잡았다).

그 밖에 이 자리에서 고친 것(번호 없음):
- **`+ 프로젝트`만 `border-b-2 border-transparent`가 없었다** — 탭 줄이 `items-end`라 글자가 2px 내려앉는다.
- **대시보드 '프로젝트 진행'·탭 줄·연결 지도가 같은 연도를 봐야 한다** — 규칙은 `utils.projectsOfYear`/ `projectYear` 한 벌, 고른 값은 `hooks/useProjectYear` 하나(`safeYear`로 떨어질 때 스토어에
  되돌린다).
- **업무 줄의 팀은 `utils.teamsLabel`이 `웰컴팀 외 2팀`으로 만든다**(중복 팀을 먼저 걷어낸다).
- **모바일 대시보드는 `업무 / 청년 / 연결` 세 탭**(사용자 결정) — 감싸개는 `contents`여야 데스크톱 2열이 맞다.
- **달력 격자선은 `utils.snapCols`가 `round(x*dpr)/dpr`로 붙인다**(소수 폭이 장치 픽셀에 걸쳐 두 줄만 굵어 보였다). 요일 줄도 같은 값을 쓰고 `ResizeObserver` 외에 `onDprChange`(matchMedia
  `resolution`)도 듣는다.
- **팀 칩 숫자와 화면에 뜨는 것이 다르면 기준이 둘이라는 뜻이다** — `utils.datedTasks`로 **그 보기가 보여줄 수 있는 것만** 센다(칩의 숫자는 고르기 전에 알아야 하므로 필터 밖에서 센다).
- **필터(`전체·내 업무·내 팀`)는 `scoped` 하나가 KPI·마감 목록·프로젝트 진행을 전부 지배한다** (인사말·사람 칸·팀별·청년별은 필터 밖 — §6-31).
- **숨긴 덩이는 DOM에 그대로 있다** — 검사에서 존재가 아니라 **보이는지**(`rect.width > 0`)를 봐야 한다.
- **`editor.view`는 뷰가 붙기 전에 게터가 던진다**(옵셔널 체이닝으로도 못 막아 수정 창이 통째로 오류 화면이 됐다) — `try/catch` + `editor.on('create', …)`로 두 번 시도한다.
- **제목에서 Enter는 본문으로 떨어진다**(`HeadingExit`) — `splitBlock({keepMarks:true})` 뒤 `setNode('paragraph')` 이고 **뒤쪽이 아직 제목일 때만** `.command()`로 부른다(체인 안 한 명령이
  no-op이면 전체가 false가 되어 ProseMirror가 기본 Enter를 한 번 더 돌려 빈 문단이 생겼다).
- **서식 바는 스크롤을 따라오되 상세 내용 칸의 머리줄로 남는다** — `useStickyTop`이 스크롤 통 안에서 `top:0`에 붙는 것들의 높이를 재서 내려 세운다(`compareDocumentPosition`으로 **완전히 앞에 있는 것**만 · 통의
  패딩만큼은 음수 top). 붙었을 때의 연출은 없다(사용자 결정) — 달라지는 것은 아래 선 하나뿐.
- **에디터 빈 공간을 눌러도 글이 써진다** — 감싸개의 `onMouseDown`에서 `.tiptap` 밖일 때만 문서 끝으로 보낸다.
- **`---`로 구분선** — 판정 모양이 `markdown.js`·`RichText.jsx` **두 곳에 한 쌍**으로 있다. 본문 문법을 더할 때는 두 곳을 고치고 검사도 두 곳에 남긴다.
- **본문 링크의 주소는 절대 주소여야 한다**(`MD_LINK_RE`가 `https?://`만 본다 — `ai.resolveTaskLinks`가 origin을 붙인다). 그리는 자리는 `RichText.InlineLink` 하나이고 같은 origin + `?p=`면
  앱 안에서 연다. **링크에 굵게·형광펜을 겹치면 왕복이 깨진다**(`INLINE_SPLIT_RE`).
- **주소 쓰기는 기본 replaceState, 본문 링크로 건너뛸 때만 pushState 한 번**(`pushNextUrlRef`). popstate 복원 때 업무는 모달 스냅샷이 아니라 **스토어의 카드**를 넣는다(§6-18).
- **내 정보·프로젝트 창도 바깥을 눌러 닫는다**(`useDismissModal` — 누름이 딤에서 시작했을 때만 · 온보딩 중에는 안 닫힌다). 원형이 될 수 있는 칩의 아이콘 버튼에는 좌우 비대칭 패딩을 주지 말 것(정사각 + `justify-center`).
- 검사 쪽: **템플릿 리터럴 안의 주석에 백틱을 넣지 말 것**(문자열이 끊긴다 · `\d`도 깨진다 → `[0-9]`) · **테일윈드 4는 색을 `oklab(… / .9)`로도 적는다**(`/` 뒤 값까지 읽어야 한다) · **서식 바의 '붙은 상태'를 재려면
  본문을 길게 만들어야 한다** · **`tests/handoff`의 크롬 디버그 포트는 9530 하나다**(§6-42-a).

### dnd-kit

10. **가로 자동 스크롤이 드롭 타깃을 빗나가게 만든다** — `autoScroll={{ threshold: { x: 0, y: 0.2 } }}`로 가로만 끈다. 가로 스크롤 줄 자체가 드롭 대상이면(모바일 프로젝트 탭) `autoScroll={false}`로
    통째로 끈다.
11. **`pointerWithin`이 비면 `rectIntersection`으로 떨어진다** — 카드의 큰 사각형이 기준이 되어 엉뚱한 컬럼이 잡힌다.
12. 터치와 마우스는 센서를 분리한다(`MouseSensor` distance 6 / `TouchSensor` delay 200) — 합치면 모바일에서 드래그가 시작되지 않거나 스크롤과 싸운다.
12-a. **"놓은 카드 앞에 끼워 넣기"만 두면 아래로 끌 때 제자리로 돌아온다**(나를 뺀 만큼 아래가 당겨진다) — 원래 자리가 놓은 자리보다 **위였으면 뒤에, 아래였으면 앞에**. 순서 바꾸기를 만들면 **아래로 끄는 경우를 반드시 검사에 넣으세요**(사람
    눈으로는 "안 움직인다"로만 보인다).
12-b. **카드를 드롭 대상으로 만들면 컬럼 드롭 경로가 거의 안 쓰인다** — 그래도 컬럼·상태 칩 갈래는 **빈 자리에 놓는 경우**를 위해 남는다. 지우지 마세요(`drag`·`dragdesk`가 검사한다).
12-c. **draggable 노드의 ref 콜백에 조건을 넣지 말 것** — 콜백 신원이 바뀌면 React가 ref를 떼었다 붙이고 그 순간 dnd-kit이 들고 있던 노드가 사라진다. 부수 동작은 `useEffect`로. 모바일 탭은 길게 누르기
    (TouchSensor delay 300 · tolerance 8)이고 끼워 넣기·저장은 데스크톱과 한 벌(`utils.reorderIds` · 0021).
12-d. **보드 `handleDragEnd`의 마지막 갈래는 모르는 드롭 id를 상태 이름으로 저장한다** — 상시 줄(`ONGOING_DROP = 'ongoing-row'`)의 갈래를 빼 보니 `status: 'ongoing-row'`가 그대로
    저장됐다(2026-09-25 되돌리기 검사). 새 드롭 대상을 더하면 **그 갈래를 ② 앞에** 둔다. 상시 칩은 `.ongoing-chip`이다 — `.board-card`로 두면 첫 카드를 집는 검사(`drag`·`dragdesk`)가 칩을 집는다.
12-f. **탭 줄 앞 칸(`services/tabRank.js`)이 선 뒤의 끌기 번호는 position 순 전체로 매긴다**(2026-09-25) — 화면 순서(앞 칸 + 나머지)로 `reorderIds`를 부르면
    앞 칸 프로젝트들의 position이 맨 앞 번호로 덮여, 활동이 줄어 앞 칸에서 내려올 때 원래 자리가 아니라 맨 앞에 선다. 앞 칸 탭은 끌 수도 놓을 자리도 될 수 없다(데스크톱 `draggable`·폰 `disabled`).
    측정 줄(`useTabFit`)의 세로선 자리는 **연도 뒤**(kids 인덱스를 밀지 않게) — 앞 칸이 있을 때만 폭 계산에 넣는다.

### 캘린더

13. **띠를 절대 배치로 날짜 위에 얹지 말 것** — 주 단위 행 안에서 ①배경 셀 7칸 ②날짜 숫자 줄 ③띠 레인 순서의 세로 흐름.
14. **띠 레인이 클릭을 먹는다** — 레인은 `pointer-events-none`, 띠와 `+N건`만 `pointer-events-auto`.
15. **창이 낮으면 2줄이 안 들어간다** — 주 줄 높이를 `ResizeObserver`로 재서 띠 줄 수를 1~`CAL_LANES`(2)로 정한다.

### 상태 · 팝오버 · 모달

16. **같은 상태로 저장하면 아무 일도 안 한다** — 완료 목록의 완료 버튼이 죽은 것처럼 보였다 → '되돌리기'로 바꿨다.
17. **팝오버 위치는 `useAnchoredPos(triggerRef, open, w, estH, gap, measuredRef)`** — `measuredRef`를 넘기면 실제 높이로 다시 잡는다(추정만 쓰면 위로 뜨는 팝오버가 100px 떠 보인다). 여는 순간
    `place()`를 먼저 부른다.
17-b. **tailwind `duration-150`은 `transition-duration`만 정한다** — `transition-property` 초깃값이 `all`이라 top/left까지 전이되어 첫 배치에서 미끄러져 들어온다. 팝오버에는
    `transition-none`을 두거나 속성을 못 박는다.
17-c. **위치를 state로 든 팝오버는 앵커가 바뀌면 `key`로 새로 마운트한다** — `useAnchoredPos`의 deps는 `open`뿐이라 앞 절 좌표에 그대로 남는다(`wordBible.jsx` `key={pickRef}`).
17-d. **포털로 옮긴 목록은 React 트리로는 여전히 자식이다** — 합성 이벤트가 앵커 쪽 조상으로 버블된다(업무 창 딤의 onMouseDown이 목록 안 누름도 받는다 · 대상이 딤이 아니라 닫히지는 않는다).
    DOM `contains`로 판정하는 바깥 누름 훅은 반대로 목록을 '바깥'으로 본다 — `useDismiss`에 목록 ref를 같이 넘기는 이유(§6-0과 같은 뿌리).
18. **업무 창 안의 state는 카드가 바뀌어도 살아 있다**(모달이 언마운트되지 않는다) — `key={formData.id}`로 카드마다 새로 마운트한다. 안 그러면 다음 카드에 앞 카드의 요약이 보인다.
19. **"고정된 값 우선"과 "방금 만든 값 우선"을 `A || B`로 쓰면 둘 중 하나가 죽는다** — 지금은 `summary || (revealed ? pinned : '')`이고 버튼·배지는 `showingPinned`로 갈린다.
19-a. **'바깥 누름으로 닫기'의 바깥 판정에 "다음에 누를 수 있는 것"이 빠지면 그 기능은 조용히 죽는다** — 형광펜 범위 선택이 실물에서 한 번도 안 됐다(절 전체 `[data-verse]`가 '안'이다). **바깥 클릭 닫기를 검사할 때는
    `click()`이 아니라 mousedown→click을 쏘세요.**
19-b. **낙관적 갱신과 서버 목록을 '이어 붙이면' 그 사이 프레임이 거짓말한다** — 나눔 피드에 내 글이 두 줄로 섰다. `wordView.mergeFeed(shared, mine)`이 내 줄을 언제나 내 상태에서 한 줄만 만들고 키는 `'mine'`
    고정이다.
19-b-1. **나눔은 종이 하나 + 사람 칩이다**(사용자 결정 2026-09-13 — "그 종이 전체를 보여줘야지 … 쌓이지 않는 구조가 중요"). 사람마다 줄로 쌓고 도막을 라벨|글 두 칸으로 접던 요약(`NoteDigest`)은 지웠다. 이유 둘:
    **공유되는 것은 요약이 아니라 그 사람이 쓴 종이**이고(이미지로 나가는 것과 같은 모양이어야 한다), **쌓이면 사람 수만큼 화면이 길어진다**. 종이는 `paper.jsx`의 `NoteSheet`를 '내 묵상' 읽기 종이와 **같은 부품·같은 폭**(`QT_SHEET_BOX`)으로
    세운다 — 여기에만 다른 마크업을 두면 한쪽만 고쳐진다(§6-32-p). 고른 사람은 **순번이 아니라 id로** 든다(남이 하나 올리면 보고 있던 종이가 남의 것으로 바뀐다). '나만 보기' 잠금 표시는 줄이 아니라 **내 칩**에 붙고, 칩 줄은 넘치면 가로로
    민다(`x-scroll-lock` · §8의 '같은 종류가 이어지는 줄'). 도막 없이 쓴 옛 나눔은 `splitNoteSections`가 라벨 없는 도막 하나로 주므로 종이가 그대로 선다.
19-c. **map 안에서 바깥 변수와 같은 이름을 쓰면 잠금이 조용히 풀린다** — 출석의 `open`(펼침)이 13:30 게이트를 이겨 칩이 하나도 안 잠겼다 → `checkOpen`으로 갈랐다.
19-d. **편집 목록의 `key={i}`도, 입력마다 바뀌는 열쇠도 안 된다** — 줄을 지우면 아래 칸이 위 줄의 글을 물려받고, 입력 중에 열쇠가 바뀌면 칸이 새로 마운트되어 글자마다 포커스를 잃는다.
    `utils.stableRowKeys`: 같은 객체 → 그 열쇠 · 그 자리에서 고친 줄 → 자리 열쇠 · 새 줄 → 새 열쇠(주보 편집의 담당자·찬양·광고 · `tests/logcheck`).
19-e. **업무 창의 '고쳤나'는 수정을 누른 순간의 스냅숏과 견준다** — 저장은 옛 `utils.mergeTaskEdit`(19-e-2 뒤로 지웠다): 내가 바꾼 칸만 내 값, 나머지는 **지금** 카드(그 사이 남이 바꾼 칸을 내 저장이 되돌리지 않게).
19-e-1. **그 '지금 카드'는 수정 모드 동안 멈춰 있다**(2026-09-28) — 편집 중에는 실시간 반영을 미루므로(`App.jsx` isEditingRef) live가 곧 수정을 누른 순간이고, 저장이 모든 칸을 통째로 덮어써서 **A가 제목만 고쳐도 그사이 B가 바꾼 상태·하위 업무가 되돌아갔다**. 이제 서버에는 **바뀐 칸만** 간다(`utils.taskChangedKeys` → `cloudSync.cardUpsertCloud`의 `pickCols`), 하위 업무는 보내기 직전에 서버 목록을 읽어 **줄 단위로** 합친다(`utils.mergeSubtasks`). 같은 칸(특히 본문)을 둘이 고치면 여전히 나중 저장이 이긴다. 검사 `logcheck`.
    같은 칸을 둘이 고치면 나중 저장이 이긴다. ✕·딤도 푸터와 같은 확인을 거치고, 고쳤을 때만 beforeunload.
19-e-2. **업무 창에는 수정 모드가 없다**(2026-09-28 · 목업 승인) — 19-e·19-e-1이 풀던 '창이 든 사본' 문제가 자리째 사라졌다. 창은 칸마다 **스토어의 지금 카드**를 그리고,
    저장은 `onSave(새 카드, 지금 스토어 카드)`(TaskModalShell `commit`)라 바뀐 칸만 간다. 창이 드는 것은 **막 치고 있는 것**뿐이다(초점이 있는 제목·하위 업무 이름 — `useNameDraft` · 게스트 본문).
    그래서 `App.jsx`는 **실시간을 더는 미루지 않는다**(isEditingRef·pendingCardsRef를 걷었다 · `tests/logcheck`가 되살아나지 않는지 본다). 남은 보호 하나: 전체 재조회가 열린 창의 댓글·활동을
    비우지 않게 `reloadCloud`가 상세를 **LOAD_STATE 전에** 읽는다(§6-20 · `tests/push`). 닫을 때 묻지 않고 밀린 쓰기를 흘린다(flushers · pagehide) — 새 업무 폼만 예전처럼 묻는다.
    `taskEditDirty`는 이제 새 업무 폼의 '적은 게 있나'에만 쓰인다(`mergeTaskEdit`는 쓰는 곳이 없어 2026-09-30에 지웠다).
19-e-3. **보기/수정은 2026-09-29에 돌아왔지만 저장 모양은 19-e-2 그대로다** — 수정 화면(TaskLive)은 칸마다 저장이고 보기(TaskView)의 가벼운 조작도 같은 commit(바뀐 칸만)이다.
    `수정 완료`는 밀린 쓰기를 흘리고(flushers) 같이 쓰기 세션을 끝낸 뒤(`co.flush` — 거울 · 판 · 활동 한 줄) 보기로 간다. 수정 화면에 들고 있는 사본이 없으니 묻는 창·beforeunload는 여전히 새 업무 폼에만 있다.

### 데이터 로드 · 실시간

20. **목록 화면에서 `task.comments`/`task.activityLog`는 비어 있다** — 댓글·활동은 업무 창을 열 때 그 카드 것만 읽는다(`cloudSync.loadCardDetail`). 목록에 개수를 붙이려면 세는 경로가 따로 필요하다(그래서
    0016).
21. **실시간은 표(`payload.table`)에 따라 갈라진다**(`cloudSync.subscribeWorkspace`) — cards는 1건, comments·files· comment_reactions는 열린 창일 때만, 나머지는 전체 재조회다. **새
    표를 구독에 추가하면 기본이 전체 재조회**이니 라우팅에 같이 적는다. comments의 DELETE payload에는 `card_id`가 없다(replica identity가 PK뿐).
21-a. **모듈 캐시로 들고 있는 표는 그 원본 테이블을 구독하지 않으면 영영 낡는다** — `profileIdToName`이 그랬고, 새로 가입한 사람을 화면이 영영 몰라 담당자가 조용히 지워졌다(0018로 `profiles`를 발행에 넣었다). **캐시해 둔
    조회 결과를 만들 때마다 "이 표가 바뀌면 누가 알려주나"를 같이 정하세요.**
21-b. **업무 채널이 끊겼다 다시 붙으면 그 사이 변경은 오지 않는다**(2026-09-25) — `subscribeAll`이 상태를 받아 `realtimeStatus.reconnectWatcher`가 '끊겼다 → SUBSCRIBED'일 때만
    `onReconnect`를 부르고 App이 `reloadCloud`(편집 중이면 미룸)를 한다. **처음 SUBSCRIBED에서 부르지 마세요** — 첫 로드 직후 워크스페이스를 한 번 더 읽는다. v2 채널(`liveV2.js`)도 같은 규칙이다.
    탭 줄 앞 칸 숫자(`tabFront.js`)는 이 길을 **타지 않는다** — 열 때·보일 때만 잰다(보는 동안 탭이 튀지 않게).
21-c. **전체 재조회로 떨어지는 갈래는 접속자 수만큼 곱해진다**(2026-11-08 주일 모임 장애) — profiles에 배열 칸(`tab_order`·`notif_off`)이
    생긴 뒤 `seenOnlyChange`가 `===`로 견줘 심장박동이 전부 전체 재조회가 됐고, 20명 안팎이 한 사람 심장박동마다 쿼리 16개씩 읽어
    Supabase 연결 풀이 바닥났다(PGRST003 · 504 약 2,760건 · Realtime도 DB 시간 초과). **profiles에 칸을 더하면 `utils/peopleSeen`의 두 판정
    (`seenOnlyChange` · 남의 개인 칸 `personalOnlyChange`)을 같이 보세요.** 그 사람 화면만 읽는 칸이면 `PERSONAL_ONLY`에 넣는다.
    전체 재조회는 `services/reloadGate.js` 문을 지난다(겹치지 않음 · 10초에 한 번까지 · 재접속은 0~5초 흩음). presence `track`은 `sendMeta` 하나로(1초에 한 번).
    장애를 다시 볼 때: Supabase 로그는 `/v1/projects/{ref}/analytics/endpoints/logs`(옛 `logs.all`은 없어졌다 · 표는 `logs` 하나 · `source`로 가른다 ·
    하루까지만 남는다), Vercel Hobby는 함수 로그 30분 · 요청 로그 12시간만 남는다.
    **토큰 만료**(같은 날 17:14 · 16:14에 한꺼번에 들어온 토큰이 1시간 뒤 만료 · DB가 느려 갱신이 끊김): 쓰기가 만료 토큰(401)·익명(0행 406)으로
    거절되면 `cloud/core.withClockSkewRetry`가 세션을 **한 번** 갱신해 다시 보낸다(0행은 세션이 낡았을 때만 — 평소 0행은 '이미 지워진 것') ·
    갱신도 안 되면 '로그인이 풀렸어요'. 업무 쓰기는 연달아 실패하면 `services/backoff.js`로 1→30초 물러난다(cloudSync `paced`).
    세션 없이 읽은 `loadCloudState`는 던진다(익명으로 받은 빈 목록이 화면을 비우지 않게). 그날 로그 한 장: `node scripts/incident-logs.mjs <KST 시작> [끝]`.

22. **스토어 히스토리는 최근 20개까지** — `LOAD_STATE`는 기록을 초기화하고 `SYNC_TASK`는 기록하지 않는다. `SYNC_TASK`는 카드 1건을 **병합**한다(`UPSERT_TASK`로 바꾸면 댓글·활동·첨부가 날아간다).
23. **`store.canUndo()`를 렌더 중에 그냥 부르면 갱신되지 않는다** — `useCanUndo()`/`useCanRedo()`로 구독한다.
24. **`cards.position`은 아무도 채우지 않는다**(전부 0) — 정렬 키로 쓰면 순서가 뒤바뀐다. 컬럼 안 순서는 `dashboardParts.byDue`가 소유한다.
12-c. **컬럼의 빈 자리에 놓는 것은 "이 컬럼으로"가 아니라 "맨 밑으로"다**(상태 칩은 같은 상태면 아무 일도 안 하는 것이 맞다). 이 검사는 **카드가 화면을 채우지 않는 시드**로만 만들 수 있다(`dragdesk`).
12-d. **`profiles` UPDATE를 전부 전체 재조회로 보내면 심장박동이 곧 폭풍이다** — `utils.seenOnlyChange`가 "다녀간 시각만 바뀐 UPDATE"를 가르고 그때만 `SYNC_MEMBER_SEEN`이다. **키를 열거하지 않고**
    모르는 키가 다르면 false로 떨어져 전체 재조회로 안전하게 간다. 직전 행은 `cloudSync.profileRows`에 있다.
12-e. **realtime의 timestamptz는 PostgREST와 글자 모양이 다르다**(공백·`+00` vs `T`·`+00:00`) — 섞어 문자열로 비교하면 `visitOrder`가 같은 날 안에서 뒤집힌다. 스토어에 담기 전
    `utils.isoTime`으로 한 모양을 만든다.
24-a. **v2 실시간은 행을 고치지 않는다 — 표 이름을 캐시 접두로 옮길 뿐이다**(`services/liveV2.js` · 0049). **행 단위 리듀서를 만들지 마세요**(표가 늘 때마다 두 벌을 고치게 된다 — §6-21-a). 캐시는 언제나 비우고
    재조회는 그 화면이 떠 있을 때만, 편집 중이면 신호를 기억했다가 켜질 때 **한 번만** 흘린다(`useLiveRefresh`).
24-b. **presence의 `at`은 '알린 시각'이 아니라 '자리를 옮긴 시각'이다** — 재접속마다 찍으면 백그라운드 탭이 와이파이 복귀만으로 지금 보는 탭을 이긴다. 찍는 자리는 `utils.nextWhereMeta` 하나(같으면 null).
    **정리(teardown)에서 화면 상태를 지우지 마세요** — 재구독 뒤 `{null,null}`로 track되어 얼굴이 사라진다.
24-c. **캐시로 그린 화면에 새 값이 늦게 오면 편집기가 옛 글을 되받는다** — `word.shouldAdoptBody({dateChanged, body, lastSynced, next})`가 넣을지 말지를 한 곳에서 정한다. §6-9-n의 짝(그쪽은 누구
    값인가, 이쪽은 덮어도 되는가).
24-d. **재조회가 실패했다고 캐시로 그린 화면을 비우지 마세요** — `useCached`의 실패 분기는 `loading`·`error`만 바꾸고 `data`는 그대로 둔다(비우면 끊긴 네트워크가 "내용이 없어졌다"로 읽힌다).
24-e. **캐시는 자리도 관리해야 한다**(`services/cache.js`) — scope(사용자)를 바꿀 때 옛 키를 지우고 (`setCacheScope` → `purgeKeys`), 한도에 걸리면 이 scope를 비우고 한 번만 다시
    넣는다(localStorage는 5MB에 닿는 순간부터 모든 쓰기가 조용히 실패해 캐시가 옛 값에 영영 굳는다).
24-f. **캐시 열쇠의 첫 도막을 서로의 접두가 되게 짓지 마세요**(`dropCache`는 접두로 지운다) — 화면 것은 `bible:state`, 사용자별 저장 자리는 `word_bible_state:<uid>`로 **일부러 다른 도막**이다.
24-g. **`useCached`는 다시 읽는 동안에도 `error`를 들고 있다**(성공해야 비운다) — '다시 시도'를 누른 뒤에도 실패 자리가 그대로 서 있지
    않게 **누른 그 실패(`retryOf`)를 기억해 두고 다른 실패일 때만** 실패로 본다(예배 목록·모임 · D2). 그리고 **실패와 빈 목록을 같은 `[]`로
    두지 않는다** — 빈 목록을 앉히면 '아직 없어요'가 서서 실패가 "아직 안 올라왔다"로 읽힌다(주보 목록은 `null` 그대로 · 명단은 `book.error`).
24-c. **딥링크의 나머지 값은 App이 주소를 `/`로 정리하기 전에 붙잡아야 한다** — `services/entryQuery.js`가 모듈 첫 실행 때 스냅샷을 뜬다. **OAuth 왕복은 그 스냅샷보다 늦다** → `auth.consumeReturnTo`가
    다시 실어 준다.
24-c-1. **딥링크 값 이름을 화면끼리 겹치게 짓지 마세요** — 종을 누르면 `setEntryQuery`가 값을 넣고 **지금 떠 있는 화면의 진입 이펙트가 먼저 돈다**.
    예배 화면이 떠 있을 때 `/?p=groups&s=<주보>`를 누르면 예배 화면이 `s`를 집어 그 주보 상세를 열고 나서야 모임으로 간다. 그래서 모임 화면의
    주보 값은 `note`(공유 노트)·`guide`(순모임 가이드)다(2026-09-25).

48-a. **아직 안 온 데이터의 빈 껍데기를 진짜 0으로 그리지 마세요** (2026-10-14 반응형 점검) — 주보 상세는 캐시가 없으면 명단을
    `{ people: [] … }`로 두고 조회를 기다리는데, 그 사이 출석 체크를 열면 `전체 0/0`·순 묶음 없음·빈 메모가 1초 남짓 섰다가 `29/55`로 뛰었고,
    주보 종이의 이름은 호칭 없이 섰다가 바뀌었다. `worshipView`의 `readyId`(그 주보의 명단이 캐시로든 조회로든 들어왔나 · 실패해도 켠다 ·
    늦게 끝난 앞 주보의 조회는 `lastOpen`으로 거른다)가 출석 화면의 `loading`(스켈레톤)과 종이의 `namesReady`(이름 글자만 `visibility: hidden`
    · PDF 잠금 · PDF 열쇠 `rosterKey`는 'wait')를 정한다. **게스트는 조회가 마이크로태스크 안에 끝나 이 틈이 안 생긴다** — `tests/worship`은
    페이지의 `Promise.all`을 늦춰 클라우드 왕복을 흉내 낸다(open이 다섯 조회를 그것으로 묶는다).
48-b. **`<p>` 안에는 Skeleton(`<div>`)을 넣을 수 없다** — 리액트가 콘솔 오류(잘못된 중첩)를 낸다. 글 줄 안의 뼈는 같은 클래스의 `<span>`이다
    (`worshipAttendance`의 `Bone` — 보이지 않는 글자 위에 덮어 높이·폭을 글꼴 지표에서 얻는다). 그리고 Skeleton에 `rounded-full`을 넘기면
    자기 `rounded-md`가 이긴다(§6-9-bw) — 동그라미여야 하는 뼈는 `rounded-full!`(가입자 줄 얼굴 `RowSkeleton` · 예배 목록 칩 뼈 · 공유 피드 사람 칩 뼈 — 52-e).
48-c. **`flex-wrap` 줄의 글 칸에 `break-words`만 주면 띄어쓰기 없는 긴 글이 상자 밖으로 나간다** — flex 칸의 최소 폭은 '가장 긴 낱말'이고
    (한글은 keep-all이라 문장 전체가 한 낱말), overflow-wrap:break-word는 그 최소 폭을 줄이지 않는다. `min-w-0 [overflow-wrap:anywhere]`(소모임 일정 카드 제목).
48-d. **가운데 말줄임은 두 칸이다** — 앞 칸 `min-w-0 overflow-hidden text-ellipsis whitespace-pre` + 꼬리 칸 `shrink-0 whitespace-pre`(`groups.splitNameTail` ·
    모임 활동 보고서 이름). `whitespace-pre`가 없으면 띄어쓰기에서 갈린 앞 칸 끝 공백이 접혀 두 낱말이 붙어 보인다.
48-e. **글 + 아이콘을 `inline-flex` 두 칸으로 두면 글이 접히는 순간 아이콘이 줄 오른쪽 끝으로 간다** — 접힌 글 칸은 줄 폭을 다 먹는다.
    아이콘을 글 흐름 안의 인라인 그림으로 두고 앞에 단어 잇개(U+2060)를 넣는다(주보 찬양 곡 링크 `worship-song-link`).

### 드라이브 · 첨부

29-b. **화면이 어느 뷰어를 쓰는지 조건 없이 적어 두지 마세요** — 상수로 박힌 '마이크로소프트 오피스 미리보기로 표시해요'가 구글로 그리면서도 그렇게 적혀 있었다. `viewerNote(row)`가 행을 보고 정한다.
29-c. **엑셀·csv 미리보기는 구글 화면이다 — 우리가 그리지 않는다**(사용자 결정 2026-08-29 · 세 번 뒤집혔다). 올릴 때 Apps Script가 네이티브 시트 사본을 만들어 둔다(0031 `files.preview_file_id`) — 없으면
    '표로 볼 수 없어요'이고 백필은 `node scripts/backfill_sheet_preview.mjs --fix`. **원본 `.xlsx`는 그대로 둔다**(내려받기· 새 탭·내용 검색이 쓴다). 옛 형식(.doc·.ppt)만 구글 편집기 + 시간
    게이트다(`utils.driveSrc`).
29-c-2. **`blocks()`에서 자기 닫는 태그를 정규식 그룹으로 잡으려 하지 마세요** — `[^>]*`가 끝 슬래시까지 먹어 태그가 '열린 것'이 되고 다음 셀을 삼킨다(공유 문자열이 인덱스 숫자로 보였다). `open.endsWith('/>')`를 본다.
29-c-3. **이름마다 정규식을 만들어 속성을 찾지 마세요** — 여는 태그를 한 번 훑어 객체로 담는 `attrs()`가 정직하고 빠르다.
29-d. **업무를 지우면 첨부도 같이 정리해야 한다** — 안 하면 파일 행이 주인 없이 남고 드라이브에 실체가 남는다 (싱크가 아니라 유실이다). `cloud.deleteCard`가 **드라이브는 폴더째 휴지통으로** 보내고, 실패해도 카드 삭제는 진행한다.
    **순서는 29-e를 보세요 — 행이 먼저다.**
29-d-2. **불리언 하나로 두 가지 상태를 겸하지 마세요** — `approved`가 '승인 안 함'과 '내보냄'을 겸해 환송한 사람이 다시 승인 대기로 올라왔다(0027의 `removed_at`). **환송할 때 `approved_at`을 지우지 마세요.**
29-e. **지우는 일은 DB 행부터. 실체 정리는 그 뒤에 최선으로.** 드라이브 왕복을 먼저 하면 그 사이 다른 조회가 아직 남은 행을 읽어 **지운 파일이 되살아난다**(`deleteAttachment`·`deleteCard`·`deleteProject` 전부
    이 순서). 이중 방어로 `attachments.jsx`가 이번 세션에 지운 id를 모듈 레벨로 기억한다.
29-e. **우리 API가 한국어로 준 이유를 버리지 마세요**(`err.human`) — 버리는 바람에 첨부가 안 올라가는데 화면에도 서버 로그에도 단서가 없었다. **아는 코드가 하나도 없으면 원문이라도 보여준다.** 원인을 못 찾겠으면 **먼저 실패를 읽을 수
    있게 만드세요** — 짐작으로 고치는 것은 두 번 데인 길이다.
29-e-0. **`getSession()`을 쓸 때는 반드시 한 겹 안(`session`)을 보세요** — `cloud.getSession()`은 supabase의 `{data}`를 이미 벗겨서 돌려준다. 토큰이 언제나 undefined라 **앱에서 올리는 첨부가 한
    번도 드라이브로 가지 못했다**(이관 스크립트는 멀쩡해서 더 안 보였다). 이 함정은 이 레포에서 두 번 났다(`tests/push`).
29-f. **드라이브 왕복은 느리다 — 시간 제한을 우리가 고르세요**(바닥값 4초, Apps Script 자체 비용). `vercel.json`으로 `api/drive.js` = 60초를 **명시**하고 `api/drive.js`가 **55초에 스스로 끊는다**(`SCRIPT_BUDGET_MS`)(안
    끊으면 플랫폼이 죽여서 브라우저가 받는 것은 JSON이 아니라 오류 페이지다).
29-g. **업로드는 멱등이 아니다 — 그냥 재시도하면 파일이 두 개가 된다.** 파일마다 **멱등 열쇠**를 붙이고 실패하면 `list`로 확인한 뒤 없을 때만 `retry: true`(모르는 스크립트면 재시도 안 함). **`IDEMPOTENT`에
    `upload`을 넣지 마세요.**
29-h. **폴더는 파일보다 먼저 만들고 id를 파일보다 먼저 적는다** — `cloudSync.ensureCardFolder`가 가벼운 호출로 두 겹을 만들고 `cards.drive_folder_id`를 먼저 적는다(드라이브는 같은 이름 형제를 허용한다).
    `ensureFolder`는 `folderId`를 주면 그 폴더 자체를 주므로 한 겹 더 파려면 `path: [프로젝트, 업무]`로 보낸다.
29-i. **드라이브에 올렸는데 DB 행을 못 만들면 올린 파일을 되돌린다**(`trash` — 30일 복구). 안 되돌리면 "드라이브에는 있는데 앱에는 없는" 파일이 영영 남는다(되돌리기마저 실패하면 `drive_check.mjs`가 잡는다).
29-j. **어긋난 것을 맞추는 길: `node scripts/drive_check.mjs`**(유령·고아·중복) — **읽기가 기본이고 `--fix`를 붙여야 고친다.** 고아는 `--fix`로도 건드리지 않는다(사람이 넣어 둔 자료일 수 있다).
29-k. **첨부는 고르자마자 목록에 보인다(낙관적 업로드) — 화면이 거짓말하지 않는 선까지만.** 새 탭·삭제·비밀번호는 주지 않고(아직 없는 것을 버튼으로 내놓으면 거짓말이다) 내려받기는 준다. 남에게는 안 보인다. 바이트는 **메모리에만**
    둔다(`createObjectURL` · 올리는 중 탭을 닫으려 하면 `beforeunload`가 묻는다).
29-l. **개발 기기에서 잰 업로드 시간으로 정책을 정하지 마세요 — 자기 회선을 재게 됩니다**(파일을 안 쓰는 호출조차 66~87초가 나왔다). **진짜 소요는 서버 로그**(`[drive] upload … → 성공 (N ms)`)에 있다. 브라우저 →
    Vercel 구간이 함수 실행 시간에 들어가고 Hobby의 60초 상한은 못 늘린다.
29-m. **답은 상한을 깎는 것이 아니라 보내는 바이트를 줄이는 것이었다** — `services/image.js`가 긴 변 2560px로 줄인다(본문 이미지 1600px와 **같은 코드**). 사진이 아니면 손대지 않고(gif 포함) 줄였는데 더 커지면 원본을
    쓴다. EXIF 회전을 반영한다(`imageOrientation: 'from-image'`). **화면에는 아무 문구도 붙이지 않는다.**
29-n. **Vercel 함수의 요청 몸통 한도는 4.5MB다 — 큰 파일은 함수에 닿지도 못한다**(4.4MB부터 413). base64가 33%를 붙이니 실제 파일은 3.3MB가 천장이었고 화면은 25MB라고 말하고 있었다. 함수 안에서 고칠 것은 없다(→
    29-o).
29-o. **3MB 넘는 파일은 Storage를 거쳐 나른다**(`cloud.uploadViaStorage`) — 브라우저가 Storage에 직접 올리고 스크립트에는 **주소만** 넘긴다(`uploadFromUrl`). 옮겨 가면 사본을 지운다. **실패 경로에서
    Storage 파일을 지우지 마세요 — 그게 유일한 사본이다.** 사진은 이 갈래를 못 밟는다(29-m).
29-p. **Apps Script에 새 권한이 필요한 판은 승인을 한 번 더 해야 한다 — 재배포만으로는 안 된다.** **에디터에서 아무 함수나 실행해서는 승인 창이 안 뜬다**(그 권한을 실제로 써야 구글이 묻는다) — `권한승인()`을 골라 실행한다. 계정이
    여러 개면 **시크릿 창에서 소유자만 로그인해서** 하는 것이 확실하다.
29-q. **받아 주는 크기와 그려 주는 크기를 따로 두지 마세요** — 상한은 `config.MAX_UPLOAD_MB` 하나이고 첨부 고르기·미리보기·`api/drive-file`의 `MAX_BYTES`가 전부 그것을 본다. PDF·텍스트는 크기로 안 가른다.
29-r. **"올리는 중"은 업무 창보다 오래 산다** — 목록이 컴포넌트 state에만 있어 창을 닫았다 열면 그 줄이 사라졌다. `uploadingByCard`(모듈 레벨 Map)가 들고 인스턴스들이 구독한다. 탭 닫기 경고도 모듈이고, blob 회수는 언마운트가
    아니라 **업로드가 끝나는 자리**에서 한다.
29-s. **업무 창이 첨부에 넘기는 `task`는 스토어가 아니라 폼 스냅샷(`formData`)이다** — 지운 파일이 저장 뒤 도로 한 줄 섰다. 첫 값·조회 결과·스토어 반영 **세 자리가 같은 집합(`deletedFileIds`)을 봐야 한다.**
29-t. **`download` 속성은 같은 출처에서만 듣는다**(드라이브 주소에는 통째로 무시되고 새 탭으로 열린다) — 바이트를 받아 blob 주소에 이름을 붙이고, **blob 주소를 바로 회수하면 안 된다**(10초 뒤).
29-u. **첨부를 올리는 길은 하나여야 한다** — 새 업무 쪽이 딴 구현이라 사진을 줄이지도 폴더를 확보하지도 않았다. 지금은 `attachments.startUploads` 하나다(`tests/drivesync`가 두 번째 구현을 막는다).
29-v. **첨부 목록을 거르는 자리를 늘리지 마세요 — `mergeKnown` 하나다**(세 군데가 제각각 하다가 §6-29-s가 났다).
29-w. **엑셀 파서가 시트를 끝까지 읽고 나서 500줄로 잘랐다**(6.4MB에서 3.3초 → 0.36초) — 그래서 `MAX_SHEET_BYTES`도 없앴다. 우리 표로 못 가더라도 드라이브 파일 뷰어가 아니라 구글 편집기로 간다.
29-x. **`state="visible"`을 숨긴 시트로 보고 있었다** — 다른 도구가 만든 파일이 그 값을 적어 시트가 한 장도 없는 것이 되고 미리보기가 빈 화면이었다. 숨김을 뜻하는 값은 `hidden`·`veryHidden` 둘뿐이다.
29-y. **워드·PPT 우리 렌더러는 이제 폴백이다**(2026-09-08부터) — 사본이 있으면 구글 화면을 iframe으로 띄우고 (`previewKind` `'gdoc'`), `docx.js`·`pptx.js` + `OfficeView.jsx`는 사본 없는 옛
    첨부·변환 실패와 내용 검색에만 남는다. zip·XML 기계는 셋이 `services/ooxml.js` 하나를 같이 쓴다(각자 복사하면 29-c-2를 세 번 고친다).
29-y-2. **아이폰 홈 화면 앱(standalone PWA) 웹뷰에서 구글 슬라이드를 iframe으로 실으면 앱이 통째로 죽는다** — `/embed`(발표 플레이어)도 `/preview`(드라이브식)도 마찬가지다(실기기 3회). 같은 길로 가는
    **워드·엑셀 iframe은 멀쩡하고**, 같은 슬라이드 주소를 **앱 밖 사파리**에서 열면 잘 뜬다 — 주소·공유 설정 문제가 아니라 그 웹뷰가 슬라이드를 못 버티는 것이다. 그래서 폰(`useIsMobile`)에서는
    `previewKind(row, { mobile: true })`가 `'slide-card'`를 내고, 첨부 창이 **iframe 없이** 첫 장 그림(`slideThumbUrl` — 구글이 로그인 없이 내주는 lh3 섬네일)과 '새 탭에서 열기' 버튼만 세운다.
    주소는 한 벌이다 — 폰이라고 다른 주소를 주지 않는다(그런 표 `COPY_VIEW_PHONE`이 있었는데 `/preview`도 죽어서 걷었다). **우리 렌더러(`services/pptx.js`)로 떨어뜨리는 길은 사용자가 거부했다**(§7).
29-z. **`../`가 든 상대 경로를 문자열 치환으로 풀지 마세요** — OOXML rels의 `../slideLayouts/…`(PPT 기본)를 `/../`→`/`로 때우면 레이아웃을 통째로 못 찾아 표지가 도형 0개가
    된다(`ooxml.resolvePath`).
29-z-2. **HTML 첨부는 `<iframe sandbox="allow-scripts" srcDoc referrerPolicy="no-referrer">`로 그린다.** 허용은 그 하나뿐 — **`allow-same-origin`은 절대 함께 주지 마세요**(둘을
    같이 주면 sandbox를 벗을 수 있고, 불투명 출처라야 우리 localStorage의 세션 토큰에 닿지 못한다). 판정은 `services/previewKind.js`.
29-z-3. **중계가 `text/html`을 무조건 "바이러스 검사 경고 페이지"로 보면 .html 첨부는 전부 막힌다** — 실제 파일 바이트는 `Content-Disposition: attachment`로 오고 경고 페이지는 그 머리줄이 없다. 그것으로 가른다.
29-z-4. **dev 서버(vite)에는 Vercel 함수가 없다** — `/api/…`에 Vite가 소스를 변환해 돌려줬다(미리보기 iframe에 `drive-file.js` 코드가 떴다). `vite.config.js`의 dev 전용 미들웨어가 핸들러로
    넘긴다(게스트 모드 제외). `vercel.json`의 rewrite는 dev에 없다 — 공유 카드는 `/api/share?type=…&id=…`로 직접 부른다.
29-z-5. **번들 안의 이미지는 번들이 다 와야 요청이 나간다 — 바로 떠나는 화면에서는 깨진 아이콘이 된다.** 고침 셋: `index.html`의 `<link rel="preload" as="image">`(**href는 소스 경로로** — vite가 해시로
    바꾼다) · `vercel.json`의 `/assets/(.*)` immutable · 로고 `<img>`에 `width`/`height`(logcheck가 셋을 본다).
29-z-6. **구글 편집기 iframe에 `sandbox`를 주지 마세요**(`DocEmbed.jsx`) — 조금이라도 조이면 쿠키·팝업·클립보드가 막혀 편집이 안 된다(29-z-2와 정반대다). 임베드 주소는 `URL`로 파싱해 `searchParams`만
    건드린다(문자열 이어 붙이기는 `#gid=`를 잃고 게시 사본을 없는 주소로 만든다). `tests/three`가 `sandbox === null`을 본다.
29-z-7. **iframe 안 구글 로그인은 사파리(ITP)·카카오 인앱에서 막힌다** — 감지할 길이 없어 '새 탭에서 열기'를 늘 두고 30초 안에 `load`가 없으면 강조한다. 그림으로 굽는 SVG에는 페이지 `@font-face`가 안 따라오니
    `font-family`에 시스템 한글 폰트까지 적는다. **QR은 반전이면 못 읽는 리더가 많다**(흰색을 먼저 칠한다).
29-z-8. **Apps Script 버전 호환 함정** — 클라이언트는 `convert: true`를 안 보내고 `convertTo`만 보내며(**종류는 확장자가 정한다** — 스크립트의 `COPY_AS`), 답마다 실린 `version`이 8 미만이면 워드·PPT
    변환을 안 보낸다. **두 단계**: 업로드는 원본만 올리고 즉시 답하고 사본은 **await 없이** 뒤에서 만든다. 자세한 것은 `docs/APPS_SCRIPT.md`. 드라이브 소유자는 마스터 개인 계정이다(§7 "Drive API 직접").

29-z-9. **한글 PDF는 `cMapUrl` 없이는 글자가 통째로 빈다**(`PdfView.jsx`) — 한글 PDF는 글꼴을 CID로 품고, pdf.js는 그것을 풀 때 `cmaps/Adobe-Korea1-UCS2.bcmap`을 받아야 한다. 못 받으면 경고 한 줄만 내고
    **그 글꼴을 버린다** — 숫자·영문은 다른 글꼴이라 남아서 "반쯤 그려진 종이"가 된다(사용자 신고 2026-09-13). 자료는 `node_modules/pdfjs-dist/`에 이미 있고 `vite.config.js`의 `pdfjsAssets`가
    `/pdfjs/{cmaps,standard_fonts,wasm,iccs}/`로 내준다(dev는 미들웨어, build는 결과물 — public/에 복사해 커밋하면 169개가 눌러앉고 판을 올릴 때 어긋난다). **두 곳이 같은 칸을 봐야 한다** — `tests/drivesync`가 본다.
29-z-10. **blob: 주소는 홈 화면 앱·인앱 웹뷰의 iOS 사파리에서 내려받기가 안 된다** — `a.download` + `URL.createObjectURL`이 저장 대신 "'미리보기'에서 열기" 페이지를 띄웠다(사용자 스크린샷 2026-09-13).
    내려받기는 **`Content-Disposition: attachment`가 달려 오는 진짜 주소**로 보낸다(`cloud.getFileDownloadUrl` — 드라이브는 `uc?export=download`, Storage는 서명 URL + `download`). 그러면 2026-08-28의
    "남의 출처에서 `download` 속성이 무시된다"도 같이 없어진다(그 속성이 아니라 머리줄이 일을 한다). blob은 **아직 올리는 중이라 주소가 없는 파일** 하나에만 남는다.
29-z-11. **`x-scroll-lock`(touch-action: pan-x)으로 iframe을 감싸면 틀 안에서 세로로 못 읽는다** — 칩 줄을 위해 만든 유틸리티인데 구글 문서 미리보기 겉에 둘렀더니 손가락으로 문서를 내려 읽을 수가 없었다
    (감사 2026-09-13). 가로 넘침만 막을 때는 `overflow-x-auto overscroll-x-contain`이다. 같은 자리의 940px 넓히기는 **구글 문서(A4 종이)에만** — 슬라이드 `embed`는 제 틀에 맞춰 줄여 그려서 넓히면 오히려 잘린다.
29-z-12. **틀로 그리는 갈래는 전부 시간을 재야 한다** — `onLoad`가 영영 안 오는 환경이 있고(서드파티 프레임 차단·콘텐츠 차단기) 그때 스켈레톤이 그대로 남는다. 'office' 하나만 재고 있었는데 첨부가 드라이브로
    옮겨진 뒤 그 갈래는 도달하지 않았고, 'drive' 가지는 `timedOut`을 **읽기만** 하고 타이머가 안 켜져 있어 지키는 척만 했다(감사 2026-09-13). 시간이 지나도 **틀은 걷지 않는다**(늦게 뜨면 살아나야 한다) —
    덮개만 '새 탭에서 열기'로 바꾼다. 막다른 길(누를 것 없는 안내 두 줄)을 남기지 마세요.

29-z-13. **`index.html`의 `maximum-scale=1.0`이 안드로이드에서 손가락 확대를 통째로 막는다**(iOS는 접근성 때문에 무시한다) — 그래서 폰에서는 사진 하나 키울 길이 없었고, '화면 가득'은 데스크톱 전용이다.
    미리보기 창의 확대(이때는 단계식 `ZOOM_STEPS` — **지금은 연속 배율이다 · z-13-a**)는 **우리가 그리는 갈래(사진·PDF)에만** 붙는다 — 구글 틀·오피스 뷰어는 안쪽에 손댈 수 없고 저희 확대가 이미 있다. PDF는 CSS로 늘리지 않고
    **그 배율로 다시 그린다**(글자가 뭉개지면 확대하는 뜻이 없다) — 대신 캔버스 실제 픽셀에 상한을 둔다(`MAX_CANVAS_PX_W`). 사진을 확대할 때는 **flex를 걷어야 한다**: `justify-center` 통에서 내용이 넘치면
    시작 쪽이 잘려 거기로 스크롤이 안 된다.

29-z-13-a. **계단식 배율을 연속 배율로 바꾸면 손댈 자리가 넷이다**(사용자 결정 2026-09-14 — "150%, 200% 붙이지 말고 손가락으로 펴고, 마우스로 휠로"). `ZOOM_STEPS`·`nearest()` 스냅과 머리줄 `－ 100% ＋` 버튼을 걷었다.
    ① **안드로이드에는 `gesturestart`가 없다**(그건 사파리 전용이다). 거기서는 `touchstart`/`touchmove`로 **두 손가락 사이 거리를 직접 재야** 한다 — 안 하면 `maximum-scale=1.0`(z-13)이 브라우저 확대를 막고 우리 배율도 안 움직여서 **확대할 길이 아예 없다**.
    ② **사파리는 두 길을 다 준다.** 순서가 `touchstart`(2) → `gesturestart` → `gesturechange`/`touchmove`라, `gesturestart`에서 깃발을 세우고 `touchmove` 맨 앞에서 그 깃발을 보면 배율이 두 번 걸리지 않는다. 기능 감지가 아니라 **이벤트가 실제로 왔을 때만** 꺼야 한다(있다고 광고하고 안 쏘는 브라우저가 있다).
    ③ **데스크톱은 `ctrlKey || metaKey`인 `wheel`만** 배율이다 — 그냥 휠까지 먹으면 긴 PDF를 읽을 수 없다. 트랙패드 오므리기는 `ctrlKey: true`인 wheel이라 같은 길로 따라온다.
    ④ **PDF는 손이 멎은 뒤에 다시 그린다**(`ZOOM_SETTLE`) — 연속 배율에서 매 프레임 50쪽을 래스터화하면 폰이 멈춘다. 그 사이에는 이미 그린 캔버스를 CSS로만 늘린다(잠깐 부드러워졌다가 또렷해진다). 그리고 **비우기 전에 스크롤 자리를 비율로 기억**해야 한다 — 안 그러면 확대할 때마다 1쪽으로 튄다.
    그리고 `zoom > 1` 판정이 손 떨림에 깜빡이면 스크롤 모드·끌기 배선이 붙었다 떨어졌다 하므로, **하한 근처는 정확히 1로 붙인다**.

    ⑤ **연속 배율은 손짓이 도는 동안 상태를 건드리면 안 된다**(사용자 신고 2026-09-17 — "손가락으로 줌인 줌아웃 하면 프레임 단위로 끊겨가지고"). `touchmove`마다 `setZoom`을 부르면 **매 프레임 창 전체가 다시 그려지고**, 사진은 감싸개 폭이 `zoom × 100%`라 레이아웃까지 다시 잡는다(PDF는 캔버스 쉰 장). 폰에서 그 한 바퀴가 16ms를 넘기면 손가락을 못 따라와 계단처럼 보인다.
    고치는 길은 **손짓 동안에는 내용 층(`data-zoom-layer`)에 `transform: scale()`만 먹이고 스크롤을 직접 쓰고, 손가락이 둘 미만이 되는 순간 한 번만 커밋**하는 것이다(합성만 돌아 레이아웃 0). 놓치기 쉬운 것 셋:
    · transform은 **새 배율이 그려진 뒤**에 걷는다(`useLayoutEffect` 맨 앞) — 먼저 걷으면 한 프레임 동안 옛 배율이 번쩍인다.
    · 커밋은 **두 번 불려도 한 번만** 먹어야 한다 — 사파리는 `gestureend`와 `touchend`를 둘 다 준다.
    · 걸리는 자리는 **통이 아니라 내용 층**이다(통에 걸면 스크롤까지 같이 늘어난다). PDF는 쪽 틈도 배율을 따라가야 한다(`PAGE_GAP × 배율`) — 고정이면 transform이 늘린 틈과 어긋나 손을 뗄 때 화면이 튄다. 쪽 테두리 1px은 아직 따라가지 않아 여러 쪽을 크게 볼 때 수십 px이 어긋날 수 있다(3배에서 테두리가 3px이 되는 쪽이 더 나빠 보류했다).

    ⑥ **손짓 동안에는 통의 스크롤을 쓰지 마세요 — `translate`로 주세요**(사용자 신고 2026-09-17 둘째 — "확대가 밑으로 내려가는데... 어디 걸린 것처럼"). ⑤로 `transform`은 붙였는데 기준점 보정을 `scrollLeft/Top`으로 했더니, **맞춤(배율 1)의 통은 `overflow-hidden`이라 그 값이 0으로 잘렸다.** 보정이 통째로 죽어 사진이 그냥 아래로 미끄러진다. 데스크톱 크롬에서는 같은 코드가 멀쩡히 먹어서 **폰에서만 났다.**
    옮길 만큼은 `translate(dx, dy) scale(k)`의 translate로 준다(`dx = 지금 스크롤 − 목표 스크롤`, 목표는 커밋된 배율에서의 값이고 **끝을 넘지 않게 자르는 것까지 같이**). 손을 떼면 그 목표값이 그대로 커밋 기준점이 되어 진짜 스크롤이 된다. 통의 `overflow`는 안 건드린다 — 맞춤에 스크롤바가 생기면 안 된다.
    **가운데 정렬은 범인이 아니다**(짐작했다가 실측으로 반증했다): 층이 `zoom × 100%`이고 사진이 그 안에서 가운데여도 `max-w/max-h`가 무는 한 사진 상자는 자리·크기가 배율에 정확히 비례해서, 원점 `0 0` scale이 커밋된 레이아웃을 그대로 재현한다(여덟 경우에서 크기 차 0px·자리 차 0.7px 이내).
    그리고 **사파리 `GestureEvent.clientX/Y`가 비어 올 수 있다**고 보고 빈 값이면 칸 한가운데·직전 터치 자리로 떨어지게 해 두었다 — 비면 셈이 NaN이 되어 같은 증상이 난다.

    ⑦ **다시 그릴 때 먼저 비우면 하얗게 끊긴다**(사용자 신고 2026-09-17 — "중간중간 프레임이 끊긴 것처럼 하얗게 한 0.01초"). `replaceChildren()`로 비우는 순간 종이가 없어 바탕이 드러나고, 재어 보면 `scrollHeight`가 통째로 접힌다(2688 → 640, `scrollTop` 800 → 0).
    같은 문서·같은 칸 너비면 **비우지 말고 쪽마다 다 그린 뒤 제자리에서 갈아 끼운다**(`replaceChild`). 캔버스는 **붙이기 전에** 그린다 — 붙여 놓고 그리면 쪽마다 빈 종이가 한 번씩 보인다. 두 벌이 같이 사는 순간이 없어 메모리도 쪽 수 + 1장이다.
    갈아 끼우는 중에 배율이 또 바뀌면 **두 배율의 쪽이 층에 섞이므로**, 쪽마다 그려진 배율을 적어 두고(`dataset.z`) CSS 확대가 **쪽마다 제 배율에서** 곱해야 한다. 칸 너비가 바뀐 때(화면 가득·회전)는 쪽 크기 자체가 달라지므로 예전처럼 비우고 비율 스크롤을 복원한다 — **제자리 교체 중에는 스크롤을 건드리지 않는다**(읽던 자리를 뺏는다).
    `mx-auto`도 같이 걷었다: 쪽이 칸보다 넓어지는 순간 0으로 접혀서 여백까지 늘리는 transform과 어긋나고, 손을 뗄 때 종이가 옆으로 뛴다. 좌우 여백도 `PAGE_SIDE × 배율`이다.

    ⑧ **확대 층과 그 안의 그림이 어긋나면, 손을 떼는 순간 도로 줄어든다**(사용자 신고 2026-09-17 셋째 — "확대되면 되는거지 다시 축소되는 현상은 왜 나오는거지"). 원인 둘을 **진짜 컴포넌트에 손가락 동작을 먹여** 잡았다(합성 상자로만 재다가 놓쳤다).
    · `<img>`에 `max-w-full max-h-full`만 주면 **제 원래 크기까지만** 커진다. 층이 그보다 커진 순간부터 그림이 안 따라오는데, 손짓 동안에는 `transform`이 층째로 늘려 보여 주므로 **뗄 때 도로 줄어든다**(작은 그림은 2.5배 → 1배로 튀었다). 큰 그림도 층과 몇십 픽셀 어긋나 그만큼 빈자리가 스크롤 범위에 남았다(가로로 긴 그림 75px). 층이 이미 그림 비율이니 `w-full h-full object-contain`이면 딱 맞는다.
    · 칸 크기를 `getBoundingClientRect()`로 재면 **창이 뜰 때의 등장 애니메이션(`zoom-in-95`)에 95%로 잡힌다.** 맞춤 크기가 그만큼 작게 정해지고, 확대 뒤 스크롤바가 생겨 옵저버가 다시 도는 순간 제 크기로 고쳐지며 **그림이 5.3% 튄다.** `offsetWidth/Height`는 레이아웃 크기라 transform을 안 타고 스크롤바가 생겨도 그대로다.
    그리고 밀 수 있는 끝은 **층에서** 센다(`Math.max(offsetWidth, scrollWidth)`) — PDF 층은 블록이라 제 폭이 칸 폭이고 쪽이 그보다 넓게 삐져나가므로 `scrollWidth`가 진짜 폭이다.
    재는 방법: 임시 페이지에 진짜 `FilePreviewModal`을 띄우고 CDP `Input.dispatchTouchEvent`로 두 손가락을 벌린다. **손을 떼기 직전과 뗀 뒤의 그림 크기 비가 1.000이어야** 한다. 세로로 긴·가로로 긴·작은·정사각 넷 × 데스크톱·모바일 × (확대·상한 넘기기·다시 오므리기)를 다 봐야 한다 — 셋 중 하나만 봐서 두 번 놓쳤다.

29-z-13-b. **종이(공유 그림)에 바깥 출처 사진이 들어가면 굽는 두 길을 다 봐야 한다**(2026-09-14). 기본은 `modern-screenshot`(foreignObject)이고 대비용이 `html2canvas`인데(§6-32-t), foreignObject는 **사진을 data URI로 심지 않으면 그 자리가 빈다**.
    크롬에서는 두 길 다 스스로 인라인하지만(`embedImageElement` · `useCORS`), 실패해도 **경고만 찍고 빈 자리로 굽는다** — 그림에 사진이 없는 채로 나가도 아무도 모른다. 그래서 `shareImage.inlineImages`가 굽기 전에 바꿔 심고 끝나면 되돌린다.
    Supabase Storage 공개 주소에는 `access-control-allow-origin: *`가 붙는다(확인함). **사파리는 재어 보지 못했다** — 실기기 확인 항목이다.

29-z-14. **두 번 눌러 확대하는 자리는 브라우저의 더블탭 확대를 먼저 끊어야 한다**(`tap-zoom-lock` · index.css) — 안 끊으면 우리 배율만 바뀌는 게 아니라 **브라우저가 페이지 자체를 확대**한다. 그러면 `fixed`로 깔린 창이
    보이는 영역보다 커져서, 배율을 되돌려도 버튼이 화면 밖에 남고 "눌리지 않는" 것으로 보인다(사용자 신고 2026-09-13 — "확대했다가 축소하면 다른 버튼이 안 눌리고 업무 상세 밖으로 나가지지도 않는다").
    `touch-action: manipulation`은 밀기·손가락 확대는 그대로 두고 더블탭만 끊는다(`.board-card`가 쓰던 그 값이다). 길게 눌러 뜨는 콜아웃도 같이 막는다 — 두 번째 탭이 그 UI를 닫는 데 쓰여서 한 번에 안 눌린다.
    **iOS는 `maximum-scale=1.0`도 `touch-action`도 무시하고 손가락 확대를 허용한다**(접근성). 그것까지 막는 길은 사파리가 주는 `gesturestart`를 `preventDefault`하는 것 하나뿐이라, 미리보기 창은 그 이벤트를 받아
    **우리 배율로 돌린다**(`gesturechange.scale` → 연속 배율 · z-13-a). 안 막으면 "확대한 뒤 밀면 버튼이 아예 안 먹는다"가 된다(사용자 신고 2026-09-13 두 번째) — `fixed` 창은 레이아웃 뷰포트에 붙어 있는데
    사람이 보는 것은 좁아진 비주얼 뷰포트라, 밀면 머리줄이 보는 화면 밖으로 나간다. **우리 배율이 있는 갈래(사진·PDF)에서만 막는다** — 구글 틀에서 막으면 대신 줄 것이 없어 키울 길을 통째로 뺏는 셈이다.
    확대한 통에는 `overscroll-contain`도 같이 — 끝까지 민 뒤 계속 밀면 스크롤이 뒤 화면으로 넘어가 다음 탭이 엉뚱한 데 떨어진다.
29-z-15. **pdf.js 6은 아주 새 표준 메서드를 확인 없이 그냥 쓴다 — 없으면 PDF가 한 장도 안 그려진다**(`services/pdfPolyfill.js`). 크롬 131에서 `toHex` → `getOrInsertComputed` → `bytes`가 차례로 터졌다.
    가장 늦은 것이 사파리 26이라 **고치기 전에는 iOS 18에서 첨부 PDF가 통째로 막혀 있었다**(화면에는 "미리보기를 그릴 수 없어요"만 떠서 파일 탓으로 보인다). **폴리필은 앱과 워커 두 곳에 각각** 들어가야 한다 —
    `pdf.worker`는 다른 전역이다. 그래서 `workerSrc`가 pdf.worker를 바로 가리키지 않고 껍데기(`pdfWorkerEntry.js` · `?worker&url`)를 지나며, 거기서 **폴리필을 워커보다 먼저** import한다(순서가 뒤집히면 이미 터진 뒤다).
    `Response.bytes()`는 cmaps·standard_fonts를 받는 길이라 이것이 없으면 §6-29-z-9의 한글 빠짐이 옛 브라우저에서 그대로 재현된다. pdfjs-dist를 올린 뒤 PDF가 안 열리면 **빠진 메서드가 또 있는지부터** 보세요.
29-z-15-a. **pdf.js 6.3은 모듈 맨 위에서 `Iterator`를 본다** — 전역 `Iterator`가 없는 브라우저(사파리 18.4 미만·크롬 122 미만)에서는 메서드가 아니라 **모듈 로드에서** ReferenceError로 PDF가 통째로 죽는다.
    `pdfPolyfill.js`가 `Iterator` 전역과 도우미·`Promise.try`·`Math.sumPrecise`를 채운다. **pdf.js를 부르는 자리는 전부 그 폴리필과 `pdfWorkerEntry` 워커를 거친다** — 첨부 발췌(`fileText.js`)가 폴리필 없는 워커로 `GlobalWorkerOptions.workerSrc`를 덮어 미리보기까지 그 워커를 썼다(`tests/drivesync`).

29-z-16. **그림을 마우스로 끌면 브라우저가 '이미지 끌어놓기'를 시작하고, 그동안 `mouseup`·`click`이 통째로 사라진다** — 놓은 자리에 따라 창이 닫히거나 **아무 버튼도 안 먹는 것처럼 보인다**(사용자 신고 2026-09-13 셋째 —
    "마우스로 사진을 드래그하려고만 해도 다른 버튼이나 화면 동작을 안 해"). 데스크톱·모바일 모두, **확대와 상관없이** 늘 그랬다. 고침은 두 짝이다: 그림에 `draggable={false}`, 그리고 끌기를 **밀기로** 받는다
    (`media.usePanDrag` — 손가락은 브라우저가 이미 밀므로 `pointerType === 'mouse'`만). **`pointerdown`에서 `preventDefault`를 부르지 마세요** — 뒤따르는 `click`·`dblclick`이 같이 사라져 '두 번 눌러 확대'가 죽는다.
    같은 자리의 짝: **창 딤은 '누른 곳도 딤일 때만' 닫는다**(`downOnDim`) — 안 그러면 사진을 끌다가 딤에서 손을 떼는 순간 `click`이 **두 곳의 공통 조상**에서 나서 창이 제멋대로 닫힌다(업무 창이 이미 쓰던 판정이다).

29-z-17. **`vercel.json`에 `regions`를 안 적으면 함수가 기본값(`iad1` 워싱턴)에서 돈다 — DB는 서울이다.** 그러면 요청이 태평양을 **두 번** 건넌다(한국 → 워싱턴 함수 → 서울 DB → 워싱턴 → 한국).
    실측 2026-09-14: 정적 파일 70ms · 함수만 270ms · **함수+DB 860ms**(첫 호출 2.1초는 콜드스타트). 그 860ms 중 600ms쯤이 순수한 거리값이었다. `"regions": ["icn1"]` 한 줄로 서울 안에서 끝난다.
    확인은 응답 머리줄 `X-Vercel-Id`다 — `icn1::iad1::`은 "서울로 들어와 워싱턴에서 실행", `icn1::icn1::`이 맞는 모양이다. **Supabase를 옮기면 이 값도 같이 옮긴다**(`tests/drivesync`가 못 박는다).
    `iad1`이 제일 붐비는 리전이라 함수가 덜 식는 이점은 잃는다 — 다만 iad1에서도 첫 호출이 2.1초였다.

29-z-18. **첫 화면 벤더를 따로 칸에 낼 때 `node_modules`를 통째로 묶으면 첫 화면이 2배가 된다**(`vite.config.js`의 `EAGER_VENDORS`) — lazy로 잘 빠져 있던 tiptap 286 · pdfjs-dist 425 · jspdf 332 ·
    html2canvas 199 kB가 그 칸에 끌려 들어와 1,096 → **2,052 kB**가 됐다(2026-09-14에 해 보고 되돌렸다). 목록은 **첫 화면에 이미 있는 패키지 이름만** 적는다. 새 의존성을 더하기 전에 그것이 정말 첫 화면에서
    쓰이는지 보세요 — 한 번도 안 여는 사람까지 받게 된다. 노리는 것은 **크기가 아니라 배포 사이의 캐시**다(`/assets/*`가 immutable이라, 앱만 고친 배포에서 vendor 해시가 그대로면 재방문자는 129 kB(gzip)를 안 받는다).
    번들 구성을 다시 재려면 소스맵을 켜고 `mappings`를 풀어 소스별 바이트를 더하면 된다 — 실측(2026-09-14): 앱 코드 612 · supabase 195 · react-dom 174 · dnd-kit 40 · lucide 18 kB.
29-z-18-a. **그 벤더 칸 옵션의 이름은 `codeSplitting`이다**(2026-09-19). 옛 이름 `advancedChunks`는 rolldown이 deprecated로 표시했고 빌드 때 경고가 뜬다 — 그리고 **둘 다 적으면 옛 이름이 무시된다**. 걷어내는 판이 오면 오류 없이 조용히 벤더 칸만 사라지고 첫 화면이 다시 2배가 된다(위 항목). `groups`의 모양은 그대로다. `tests/drivesync`가 목록뿐 아니라 **이름까지** 단정한다 — 목록만 보던 옛 검사는 이름이 바뀌어도 전부 통과했다.
29-z-19. **맥(사파리·파인더)에서 고른 파일 이름은 NFD다** — 한글이 자모로 풀려 와서 눈에는 같은 이름인데 검색에 안 걸린다. 올릴 때 `cloud.uploadOwnedFile`이 NFC로 맞추고 검색은 양쪽을 NFC로 비교한다(옛 행은 0072). **이름을 비교하는 새 자리도 `normalize('NFC')`를 거친다.**
29-z-20. **로컬(localhost)에서는 lh3 그림이 형식과 상관없이 섞여서 실패한다** — 구글이 `Referer: http://localhost…`가 실린 lh3 요청에 **429(HTML)** 를 주고 크롬은 그것을 ORB로 끊는다(실측 2026-10-02: localhost Referer 60번 중 50번 429 · 배포 주소 Referer와 Referer 없음은 60/60 200).
    그래서 dev 서버에서 gif·webp가 '불러오지 못했어요'여도 **배포 버그가 아니다**. 실측(`scripts/attach-live`)은 `LH3_NOREF=1`로 문서의 리퍼러를 끈다.
29-z-21. **dev 서버 둘이 `node_modules/.vite`를 같이 쓰면 올리던 첨부가 끊긴다** — 워크트리가 node_modules를 이어 붙이면 캐시도 같이 쓰게 되고, 늦게 묶이는 의존성(pdf.js 워커 · 발췌가 처음 부를 때)이 생기면
    vite가 'optimized dependencies changed. reloading'으로 페이지를 새로 고친다. 2026-10-02 실측에서 그 순간 올리던 다섯 개 중 둘은 드라이브에만 남고(행을 못 만듦) 셋은 아예 안 갔고, 섞인 청크 때문에 편집기가 `localsInner`로 죽었다.
    배포에는 없는 일이다. 실측은 `scripts/attach-live/vite.isolated.config.mjs`(캐시 자리만 따로)로 띄우고 올리기 전에 그 의존성을 한 번 불러 둔다.

### 서비스 계층

28-a. **수정 폼이 들고 있는 목록으로 스토어를 덮지 마세요** — 폼(`formData`)은 '수정'을 누른 순간의 스냅샷이라 댓글·활동을 모르고 그대로 저장하면 **저장하는 순간 화면에서 사라진다**. 저장은 `comments`·`activityLog`·
    `attachments`를 payload에서 빼고 `SYNC_TASK`로 병합한다(그 셋은 스토어의 것이 원본 · §6-22).
28-b. **전체 재조회(`LOAD_STATE`)는 열려 있는 업무 창의 댓글·활동을 비운다**(§6-20) — `reloadCloud`가 재조회 뒤 **열린 창의 카드만** 상세를 다시 읽고, 편집 중 카드 변경은 그 카드만 다시
    읽는다(`pendingCardsRef`). **§6-28-a를 고치고도 증상이 그대로였다**(원인이 둘이었다).
28-c. **지연·마감 구간·남은 업무·2주 방치·진척은 `services/taskCounts.js` 하나다**(2026-09-25) — 화면에서 `t.dueDate < today`·`status !== '완료'`를 새로 적지 마세요. 보류 중이
    '지연'으로, 상시가 '남은 업무'·진척 분모로 샌다(그렇게 여섯 곳이 어긋나 있었다 · `logcheck`가 views에 손 판정이 없는지 본다). **`CONFIG.STATUSES`는 보드 칸 넷**이고 상태를 **고르는** 자리는
    `STATUS_PICK`(상시 맨 아래)이다 — 칸·범례·비중 바를 만드는 자리에 `STATUS_PICK`을 쓰면 다섯째 칸이 생긴다.
29-a. **`services/cloudSync.js`에서 스토어를 import하지 마세요** — `assignees`·`push` 검사가 cloudSync를 노드에서 돌리므로 통째로 `ERR_MODULE_NOT_FOUND`가 된다. 화면에 반영할 값은 부르는 쪽이
    넣는다.

### RLS · 저장

25. **RLS가 걸린 표에 '남의 행'을 넣을 때 `.select()`를 붙이면 전부 롤백된다**(`INSERT … RETURNING`) — `notifications`의 SELECT 정책이 본인 수신 행만 허용해 42501이 되고 **멘션 알림이 한 번도 생성되지
    않았다.**
26. **담당자를 표시명으로 붙이면 이름을 바꿀 때 카드가 남의 것이 된다** — 0013의 `card_assignees(profile_id)`가 원본이고 **표시명은 읽을 때 파생한다**(그래서 `task.assignees`는 여전히 이름 배열이다 · 조인 행이
    없으면 옛 컬럼으로 폴백). 담당자 선택기는 **등록된 멤버만** 고를 수 있다.
27. **조인 테이블은 "전부 지우고 전부 넣기"로 맞추면 안 된다**(왕복이 두 번이라 멱등이 아니고 겹치면 23505) — **집합에 없는 것만 지우고 + on conflict do nothing**(`cloud.resetCardJoin`). 이 판단이 하위
    업무를 조인이 아니라 `cards.subtasks` 컬럼으로 둔 이유다(컬럼 통째 쓰기는 겹쳐도 마지막 것이 남을 뿐이다).
28. **"새로 생긴 것"을 나중에 되계산하지 마세요** — `slice(oldData.length)`가 서로 다른 스냅샷을 견주어 `activity_pkey` 중복이 났다. `TaskService.updateWithLogs`가 **이번에 생긴 기록**을 같이 돌려줘
    계산이 없다.
29. **한 겹 더 벗기면 조용히 `undefined`가 되고 그 자리가 "아무도 안 걸리는 필터"가 된다** — `myUserId()`가 언제나 null이라 **알림의 본인 제외가 한 번도 걸리지 않았다.** 이런 방어는 통과가 기본값이라 깨져도 아무 소리가 안
    난다 — 검사를 남기세요(`tests/push`).
30. **웹 푸시의 상태 원본은 DB 행이 아니라 브라우저의 `PushSubscription`이다** — 화면은 `pushManager.getSubscription()`으로 판정하고 죽은 행은 410/404를 받은 서버가 지운다. **iOS는 홈 화면에 추가한
    뒤에만** 되고 탭과 홈 화면 앱을 **별개 저장소로 취급**한다.
31. **화면에 말을 거는 문장은 화면 필터를 따라가면 안 된다** — 인사말은 `utils.myScope`로 내 것만 센다(§4.10).
31-a. **느슨한 정책 하나가 엄한 정책을 무력화한다 — RLS의 permissive는 OR다.** 라이브에서 두 번 물렸다(0051): `content_images_insert`가 버킷만 봐서 '본인 폴더에만'이 무력화됐고, `services_write`가
    `FOR ALL` + 조건 하나뿐이라 `is_approved()`가 풀렸다. **둘 다 '더 열어 주는 쪽'으로 어긋나서 화면에 증상이 없다.** 좁히려면 새 정책을 **더하지 말고** 있는 정책 안에서 `and`로 감싼다(0047의 files 넷이 그
    모양이다).
31-b. **배타 CHECK를 넣으면 그 컬럼들의 FK `on delete set null`이 지뢰가 된다** — 0047의 CHECK 때문에 카드를 지우는 순간 둘 다 null인 행이 생겨 **업무 삭제가 23514로 죽었다**(FK를 cascade로 같이
    바꿨다). **"이 컬럼이 null이 될 수 있는 다른 길"을 먼저 세어 보고 CHECK를 거세요.**
31-c. **없는 액션 이름은 던지지 않는다 — 조용히 아무 일도 안 한다.** 되돌리기 분기가 없는 이름을 걸러 서버에서 온 카드가 기록에 쌓였다(실행 취소가 남의 저장을 되돌린다). 문자열로 가르는 자리는 소스를 읽는 검사로 부족하고 **실제 스토어를 돌려서**
    확인해야 한다.
31-d. **조회 결과의 `error`를 버리면 실패가 빈 화면으로 둔갑한다** — `api/share.js`가 없는 컬럼을 골라 42703이 났는데 구조분해를 안 해 로그에 한 줄도 안 남고 OG 제목·딥링크가 기본값으로 떨어졌다.
31-e. **`groups`에 `description` 칸은 없다 — 설명은 `note`다**(0035). **없는 칸 이름을 문서에서 옮겨 적기 전에 `information_schema.columns`로 보세요.**
31-f. **비밀번호 해시 규칙이 두 곳에 있다** — `cloud.sha256Hex`(첨부·참고 링크)와 `services/viewPw.js`. 한쪽을 고치면 다른 쪽도. **빈 비밀번호로 풀 때 소금만 남기지 말 것**(세 칸 다 비운다).
31-g. **`insertNotifications`가 본인을 거른다**(0053부터). **새 kind는 0053 CHECK와 INSERT 정책 둘 다**에 넣는다 (한쪽만 넣으면 42501 또는 23514).
31-h. **정책은 행을 보고 칸은 안 본다** — `profiles_update`가 자기 행의 **모든 칸**을 열어 미승인 계정이 스스로 승인하고 `merged_into`를 위조했다(0071). 칸을 막을 때는 **예외 대신 옛 값으로 되돌리는** BEFORE 트리거를 쓴다
    (upsert가 행을 통째로 보낸다) · 통과 조건은 `auth.uid() is null or is_admin()`(psql·서비스 키·가입 트리거). 작성자 칸(`created_by`·`uploaded_by`·`author_id`·`actor_id`)도 같은 모양이다.
31-i. **`ON CONFLICT DO UPDATE`도 INSERT 정책의 with check를 먼저 본다** — update 정책만 넓혀서는 upsert가 여전히 42501이다(합친 계정의 내 정보 저장 · 0071이 `profiles_insert`도 `effective_uid()`로 열었다). `INSERT … RETURNING`이 SELECT 정책을 보는 것은 25번.
31-j. **임베딩 표는 원본보다 넓게 읽히면 안 된다** — `bible_vec`·`doc_vec`은 읽기가 `is_approved()` 하나라, 원본의 읽기 규칙이 그보다 좁은 것을 넣으면 그 글이 전원에게 샌다.
    그래서 **주보 첨부**(작성 중 주보의 파일은 `can_edit_service()`만 읽는다)와 **개인 표**(`service_notes`·`qt_entries` — 본인·순·공개로 갈린다)는 `doc_vec`에 없다. 넣으려면 표를 따로 두거나 RLS를 원본과 같게 한다.
31-l. **'가리기' 정책에서 밟은 넷(0092 리더만 보는 프로젝트 · 2026-10-12 리허설).** ① 정책이 줄마다 security definer 함수를 부르면 느리다 — doc_vec 468줄
    count가 0.1초 → 0.4초였다. 가릴 id를 한 벌로 모으는 함수(`hidden_ids()`)를 `(select …)`로 감싸면 **질의마다 한 번**(InitPlan)이다. 단 `x <> all ((select f()))`는
    부분질의 꼴로 읽혀 `uuid <> uuid[]` 오류가 난다 — `((select f())::uuid[])`처럼 형을 붙인다. ② 정책 안에서 다른 표를 다시 읽어 주인을 찾으면(댓글 → 업무)
    **안 보이는 줄이 null로 와서 '가릴 것 없음'으로 뒤집힌다** — 주인 찾기는 RLS 밖(definer)에서. ③ 트리거 함수는 부른 사람 권한이라 **가려진 행을 '없음'으로 읽는다** —
    가드는 definer 판정 함수(`can_see_project`)를 부른다. ④ 받는 사람의 SELECT 정책을 타는 실시간(postgres_changes)은 **가려지는 순간의 변경 자체가 안 온다**
    ('공개 → 리더만'이 리더 아닌 화면에 안 닿는다) — 바꾼 쪽이 공개 채널에 id만 알리고 받은 쪽이 다시 읽는다(`announceProjectVisibility`).
    리허설 팁: 비리더 claims를 세운 채 `reset role`만 하고 `update`하면 보호 트리거가 'leaders'를 'all'로 되돌린다 — **claims를 비우고** 고친다.
31-m. **배타 축에 주인을 하나 더하면 기존 정책의 '아닌 쪽' 조건이 새 갈래를 통과시킨다** — files의 업무 갈래는 `service_id is null`로 적혀 있어서 0093의 모임 보고서 행(card_id·service_id 둘 다
    null)도 그 갈래로 지났다: 승인된 누구나 남의 모임에 보고서를 넣고(files_insert), 업무 첨부를 모임으로 옮길 수 있었다(files_update · psql 리허설로 확인). 기존 정책을 고칠 수 없을 때(다른 묶음이
    같은 정책을 `alter policy` 중 — 0092) 31-a의 예외로 **restrictive**를 더한다 — `meeting_id is null or can_edit_meeting(…)`은 다른 행에 언제나 참이라 그 갈래들은 그대로다.
    새로 쓰는 갈래 조건은 '아닌 것'(`x is null`)이 아니라 '그것인 것'(`card_id is not null`)으로 적으세요. 화면·게스트 검사로는 안 보인다 — ROLLBACK 리허설에서 42501을 직접 본다.
31-n. **'진짜 잠금'에서 고른 것 다섯(0099 업무 잠금 · 2026-10-13 리허설).** ① **해시를 모두가 읽는 행에 두지 않는다** — `cards`는 승인된 누구나
    읽어서 `lock_hash`·소금이 같이 나가면 짧은 비밀번호가 오프라인으로 풀리고 서버의 1분 5회가 뜻을 잃는다. 해시는 `card_secrets`에 두고
    **칸 권한**(`grant select (card_id, description, ai_summary, updated_at)`)으로 여는 사람에게도 안 준다 — 앱은 `select('*')`가 아니라 칸을 골라야 한다.
    ② **보호 트리거의 통과 조건은 `current_user`다** — security definer 함수(`lock_card`) 안의 UPDATE도 `auth.uid()`는 그 사용자 그대로라
    `auth.uid() is null`(0071 방식)로 가르면 잠금 함수 자신이 막힌다. 함수 안에서는 `current_user`가 함수 주인이 된다(리허설로 확인).
    ③ **잠그는 순간 본문을 비워야 서버 키 경로가 저절로 막힌다** — description을 `card_secrets`로 옮기고 `''`로 두면 검색·실시간 cards 행·위키·
    다붓이·크론이 본문을 아예 못 본다. 그 뒤 앱의 거울 쓰기는 트리거(`trg_cards_lock_mirror`)가 여는 사람이면 `card_secrets`로 돌린다 — 앱은 빈 본문을
    `null`로 보내므로(`cardPatch`) `'' → null`도 '바뀜'으로 잡혀 통째로 지운 본문도 거울에 간다. ④ **임베딩 조각은 잠근다고 지우지 않는다** — 크론이
    빈 본문으로 머리줄만 다시 임베딩하면 풀었을 때 다음 크론까지 뜻 찾기에서 빠진다. `_docsync.holdLocked`가 잠긴 몫을 건드리지 않고 정책이 거른다.
    ⑤ `viewPw.verifyViewPw`는 **해시가 없으면 통과**다(첨부 화면 가림의 규칙) — 진짜 잠금의 게스트 흐름에서 그대로 쓰면 해시 없는 잠긴 업무가 아무
    비밀번호에나 열린다. 해시가 없으면 틀린 것으로 먼저 거른다(`modals.tryUnlock`). 리허설 팁: 마이그레이션 파일을 `\i`로 바깥 `begin` 안에 넣지 말 것 —
    안의 `commit`이 바깥 트랜잭션을 닫는다(본문에서 begin/commit 줄을 뺀 사본으로).

그 밖에(번호 없음):
- **"넣으려던 상태가 이미 참"인 유니크 위반(23505)은 실패가 아니다** — 순장 교체가 그렇게 거짓말했다. 저장 **전에** 갈래를 판정하고(`groups.leaderPlan`) DB 오류는 마지막 방어선으로만, 사람 말은 `dupReason`이 얹는다.
- **프로필 자가 복구(`ensureMyProfile`)는 '없으면 만들기'까지만** — upsert여서 OAuth 메타가 사용자가 바꿔 둔 사진·이름을 덮어썼다. 있는 행을 먼저 읽고 없을 때만 insert.
- **로그인 전 자리 복원은 `setSession` 앞에서, 저장소는 sessionStorage**(`auth.jsx`) — `WorkspaceShell`이 `?p=&t=`를 useState 초기값으로 한 번만 읽기 때문이다. `redirectTo`에 쿼리를 싣지
  않는다(허용 목록에 와일드카드가 없으면 조용히 Site URL로 떨어진다). **카카오 자동 시작 표식은 지우는 경로가 없다**(로그아웃 → 자동 재로그인 고리 방지).
- **명단 수정 폼의 이름 초깃값은 `roster_name`이다** — `withDisplayName`이 덮은 `name`을 쓰면 저장 한 번에 `people.name`이 계정 표시명으로 덮인다(라이브에서 두 건이 그렇게 돌아가 있었다).

### 테스트 스크립트 작성 시

- **`/`는 v2부터 홈이다** — 업무 화면을 보는 스위트는 `/?p=dashboard`나 `/?p=<프로젝트>`로 들어간다.
- **CDP 스위트에서 `Page.navigate` 전에 이벤트 큐를 비워라**(옛 `loadEventFired`를 집어 `about:blank`에서 localStorage를 읽고 SecurityError로 죽는다) · lazy 청크가 붙기 전에 클릭하면 통째로
  CRASH다.
- **토스트는 `[data-toast]`로 잡는다**(`[role="status"]`는 dnd-kit의 라이브 리전이 먼저 잡힌다) · **스크립트로 JS 문자열을 고칠 때 `\n`이 실제 줄바꿈으로 들어가면 문자열이 깨진다**(파일로 써서 돌린다) · **"남는
  공간을 채웠나"를 칸의 부모로 재면 늘 0이 나와 통과한다**(감싸개 끝과 스크롤 박스 바닥으로 잰다).
32. 페이지에 주입하는 문자열은 JS 템플릿 리터럴이라 `\d`가 `d`로 죽는다 → `[0-9]`.
33. Chrome은 `linear-gradient` 직렬화에서 `180deg`를 생략한다 → 가로 판정은 `to right`/`90deg`로.
34. `div.hidden.md:block`은 유효한 셀렉터가 아니다(`md\\:block`로 이스케이프).
35. 배지 껍데기와 안쪽 텍스트가 `textContent`가 같다 → `children.length === 0`으로 잎 노드만.
36. `getBoundingClientRect()`는 조상 `overflow`에 잘려 안 보이는 요소도 좌표를 준다 — 보이는지 판정할 때는 조상 clip을 같이 계산한다(`tests/bottomgap`의 `visibleBottom`).
37. **`el.click()`은 `mousedown`을 내보내지 않는다** — 바깥 클릭으로 닫히는 팝오버는 실제 마우스 이벤트로 누른다.
38. **좌표를 미리 재두고 나중에 쓰면 엉뚱한 것을 누른다**(버튼이 밀린다) — 누를 때마다 다시 찾으세요.
39. `Emulation.setTouchEmulationEnabled`의 `maxTouchPoints`는 1~16이다(0을 넘기면 CDP가 던진다).
40. **셀렉터를 못 찾을 때 던지지 말고 FAIL로 남기세요** — 던지면 러너가 `CRASH`로만 찍는다.
41. 리로드 없이 폭만 바꾸면(`setDeviceMetricsOverride`) 넣은 데이터를 그대로 두고 반응형을 볼 수 있다.
42. **시드에 날짜를 박아 두면 달이 바뀌는 날 검사가 스스로 무너진다** — 실행하는 달 기준으로 만든다 (`thisMonth(12)`·`nextMonth(5)`). FAIL을 보면 **먼저 main에서도 실패하는지** 보되, dev 서버가 떠 있거나 다른
    에이전트가 같은 트리에서 일하는 중이면 `git stash` 대신 `git worktree`로 HEAD를 따로 서빙한다.
42-a. **여러 에이전트가 동시에 스위트를 돌리면 코드가 멀쩡해도 깨진다** — 스크립트마다 크롬 디버그 포트가 고정이고 게스트 dev 서버도 한 대라 서로의 크롬에 붙는다(러너를 둘 띄우면 포트 분리 보호가 없다). **깨진 스위트는 혼자 다시 돌려 보는 것이 첫
    수순이고, 재실행으로 갈리는 실패를 코드 회귀로 단정하지 마세요.**
42-b. **두 갈래가 같은 파일 끝에 구역을 덧붙이면 cherry-pick 충돌 풀이가 공통 꼬리(닫는 괄호 `});`·`}`)를 하나로 합친다** — 한 구역이 안 닫혀 다음 구역을 삼키거나 문법 오류가 난다(2026-09-24 `logcheck`·`drivesync`).
    합친 뒤에는 **그 스위트를 한 번 돌려** 요약 줄까지 나오는지 본다.
42-c. **검사가 글을 치지 않고 통과할 수 있다** — `tests/worship`의 '취소하면 고치던 글을 버린다'(`버릴 글`)는 `.tiptap.focus()` 뒤에 쳐서 커서가 첫 도막 제목(잠김)에 앉아 **글이 애초에 안 들어간다**.
    지금도 통과하지만 아무것도 재지 않는 줄이다(2026-09-25 편집 감사 · **아직 안 고쳤다** — HANDOFF §2). 편집기에 치는 검사는 **문단에 커서를 놓고** 치고, 친 글이 들어갔는지 먼저 확인한다.
42-d. **worktree가 CRLF로 풀리면 소스를 `\n`으로 자르는 노드 검사가 앱과 상관없이 깨진다**(전역 `core.autocrlf=true` · `tests/push`의 체크 제약 단정 등) — `git -c core.autocrlf=false checkout -- .`로 LF로 다시 푼다. 본 작업 사본은 LF다.
42-e. **`tests/word`·`tests/aictx`는 `ai.js`를 임시 폴더로 복사해 import를 갈아 끼운다** — `ai.js`에 import를 새로 더하면 **두 파일 다** 갈아 끼우기를 고쳐야 한다(2026-09-25 `aiPeople.js`·`fetchRoster`를 더했을 때
    word가 시작하자마자 죽었다). 순수 모듈은 절대 주소로, supabase를 무는 것은 빈 것으로.
42-f. **등장 연출(zoom-in-95 150ms) 중인 창의 크기를 `getBoundingClientRect()`로 재면 줄어든 값이 나온다**(40px 버튼이 38) — 크기는
    `offsetHeight`로 잰다(변형을 안 탄다). 그리고 Tailwind v4의 `bg-black/50`은 계산값이 `rgba(0, 0, 0, 0.5)`가 아니라 **`oklab(0 0 0 / 0.5)`**다 — 둘 다 받는다.
42-g. **폰 키보드 흉내**: `Object.defineProperty(visualViewport, 'height', { get })` + `visualViewport.dispatchEvent(new Event('resize'))` —
    레이아웃 뷰포트는 그대로라 아이폰과 같다. 끝나면 `delete visualViewport.height`. CDP로 키·`insertText`를 보내기 전에는 `Page.bringToFront` —
    안 하면 포커스 이벤트·키가 안 들어간다(`tests/mobbits`·`word`).
42-h. **게스트에서 읽기 실패를 만드는 법** — 그 화면의 게스트 저장 자리를 모양이 틀린 값으로 덮는다(`church_worship_v1`에 `{ services: 1 }` →
    펼치기에서 던진다). 게스트 캐시는 메모리뿐이라 새로 연 페이지는 '캐시 없는 첫 읽기'다(`tests/worship`·`groups`·`roster`의 D2). 콘솔 줄은 그 검사가 가져간다.
42-j. **노드 검사에서 `setTimeout(…, 1)`로 메시지를 흉내 내면 윈도에서는 한 번에 15ms씩 걸린다** — 세 번 오가는 악수를 `sleep(30)`으로
    기다렸다가 '안 모였다'로 FAIL이 났다(코드는 멀쩡했다 · `tests/coedit`). 시간으로 기다리지 말고 **오가는 것이 다 닿을 때까지** 센다(`bus().settle()`).
42-k. **`y-protocols`의 `Awareness`는 3초 점검 타이머를 건다** — 검사에서 `destroy()`를 빠뜨리면 전부 PASS를 찍고도 노드가 안 끝나 러너가 멈춘다.
    만든 것은 다 `destroy()`하고, 스위트 끝에 `process.exit(0)`을 둔다.
42-l. **헤드리스 창은 초점이 없어서 `el.blur()`가 blur 이벤트를 안 낸다**(`document.hasFocus()` false) — 업무 창 제목의 '떠나면 저장'이 검사에서만 안 됐다. `Emulation.setFocusEmulationEnabled({ enabled: true })`를
    먼저 켠다(`tests/modalclose`). `focus()`는 activeElement만 옮기고 이벤트는 없을 수 있다.

### AI

43. **AI가 돌려준 문자열을 그대로 화면에 넣지 마세요** — 실패해도 안내 문구를 **문자열로** 돌려주므로 truthy라 `if (result) setContent(result)`를 통과해 다듬기에서 **쓰던 본문이 그 한 줄로 갈아치워졌다.**
    `isFallbackText(text)`로 **부르는 쪽이 반드시** 거른다.
44. **AI에게 절차를 베껴 주지 마세요** — 프롬프트에 심은 회계 절차가 앱 안 정본과 어긋났다. 정본이 있는 것은 **그 자리를 가리키게** 하고 "지어내지 마라"만 규칙으로 넣는다(`BUDGET_CONTEXT`).
45. **멘션은 표시명 정확 일치다**(`이시온`의 표시명이 `시온`이라 `@이시온`은 아무에게도 안 간다) — 프롬프트에 `멘션은 @표시명`을 싣고 `sanitizeMentions`가 한 번 더 거른다. 뽑는 규칙은 `utils.extractMentions` 하나.
45-a. **서식 안의 `@이름`** — 굵게·형광펜 안의 멘션은 뒤에 `**`·`==`가 붙어 이름으로 안 읽혔다. `MENTION_TAIL`에 `*=_~`와 백틱을 더했다(**끝에 붙은 것만** 걷는다).
46. **프롬프트에 넣는 값은 실제 모양으로 읽으세요** — 하위 업무 키가 `title`인데 `x.text`로 읽어 항상 빈 목록이 실렸고 겉보기에는 "AI가 체크를 무시한다"였다(**검사 픽스처가 `text` 키라 못 잡았다**). AI 관련 버그는 모델을
    의심하기 전에 **프롬프트에 실제로 실린 글자를 찍어 보세요.**

46-a. **예시의 날짜는 무엇이든 베껴진다** — 다듬기 예시 4의 '9월 26일까지'·'4월 25일'이 기한 없는 카드에 옮겨 왔다. 예시에는 원문의 기한 하나만 두고, 날짜 없는 줄을 날짜 없이 보여 준다(`tests/aictx`가 예시 4의 날짜를 센다).
    예시의 사람도 지은 이름이다 — 실명을 두면 모델이 그 사람을 다른 카드로 끌어왔다.
46-b. **본문에 한두 번 나오는 '순'은 순 일이 아니다** — 수련회 피드백의 '## 순장 피드백' 한 도막으로 찬양팀장이 순장님이 됐다. 본문 신호는 세 번 이상 · 업무 팀 직함보다 뒤(`aiPeople.isSunText`).
46-c. **`taskScope`에 본문은 `content`(또는 둘째 인자)로 넘긴다** — `text` 속성으로 넘기면 빈 글을 본다(검사가 그렇게 한 번 헛돌았다).
46-d. **임베딩 쪽에서 밟은 것** — ① supabase-js의 `head: true`는 **표가 없어도** 204 · error null이 온다 — 표가 있는지는 GET으로 본다. ② 스크립트가 `PGRST303 JWT issued at future`로 멈추면 이 PC 시계가 몇 초 앞선 것이다(다시 돌리면 된다).
    ③ 성경의 편집 표기 36절(`(없음)`·`(N절에 포함되어 있음)`)은 넣지 않는다 — 내용이 없어 어느 질문에도 엉뚱하게 가까워진다(괄호로 감싼 진짜 본문은 넣는다 · `tests/logcheck`).
    ④ 카드 `updated_at`은 담당자·상태만 바뀌어도 밀린다 — 증분 열쇠는 **임베딩한 글의 sha256**이다(`api/_docsync.js`).
46-e. **`callGemini`는 실패해도 던지지 않는다 — 안내 문구를 돌려준다**(§6-43) — 그래서 "AI가 답을 안 했다"와 "답이 빈 배열이었다"가
    둘 다 빈 결과로 떨어진다. 성경 검색의 벡터 대체(S-a)는 앞쪽에만 서야 하므로 `bibleSearch.isAiAnswer`(글에 JSON 배열이 있나)로 가른다
    (`aiBibleSearchOutcome`의 `failed`). 새로 AI 결과를 대체하는 길을 만들면 같은 판정을 쓴다.

### 짧은 목록(MenuPick)은 떠서 나온다 (2026-09-09 · §6-9-an의 예외)

**33-a.** `isTouchNarrow()`로 흐름에 그리는 규칙은 **입력칸이 있는 피커(`PersonPick`)만**이다 — 근거가 iOS 키보드였고 `MenuPick`에는 입력칸이 없다. 흐름에 두면 머리줄에서 제목·가로선이 통째로 내려간다.

**33-b.** `PersonPick`과 `MenuPick`은 한 파일에 있고 `const next = isTouchNarrow();` 줄이 **둘 다에** 있었다 — 하나만 고치려고 찾아 바꾸니 앞의 것이 잡혀 모임 화면이 통째로
    죽었다(`ReferenceError`). **같은 파일의 같은 줄을 고칠 때는 어느 부품의 것인지 확인하세요.**

### 합친 계정 · 그림 내보내기에서 또 밟은 것 (2026-09-10)

**34-a.** **파일이 크면 폰에서 공유가 실패한다**(QR PNG는 10KB지만 주보 1쪽은 본문 전문이 들어 몇 MB다) — `MAX_PIXELS`를 하드 상한(16.7M)이 아니라 **4M**으로 잡고 PDF는 JPEG 0.85로 굽는다. 하드 상한은
    `toBlob`이 null을 주는 자리이고 **그 아래에서도 공유는 실패한다.**

**34-b.** **`저장`이라고 적힌 버튼이 공유 시트를 열면 두 번 같은 일이다** — 폰에서는 내려받기가 막혀 결국 공유로 가므로 이름은 **'이미지로 공유'**·'PDF로 공유'다(소모임 QR은 공유 하나만 남겼다). 하는 일을 그대로 적는다.

**34-c.** **합친 계정으로 로그인하면 '승인 대기'에 갇혔다** — 0059/0060은 데이터만 옮기고 로그인 신원은 그대로다. 0061의 `effective_uid()`가 그 자리를 메운다. **`auth.uid()`를 그대로 보는 자리를 새로 만들 때는
    "합친 계정이면?"을 한 번 물어 보세요.**

**34-d.** **클라이언트도 같은 값을 봐야 한다** — DB 정책만 고치면 화면은 자기 uid로 `.eq('profile_id', …)`를 걸어 **노트·묵상이 한 줄도 안 나온다.** `supabaseClient.myUid()` 한 벌을
    쓰고(`word`·`worship`·`groups`·`people`) 세션이 바뀌면 `resetMyUid()`로 버린다.

**34-e.** **템플릿 문자열 안의 `\s`는 그냥 `s`다** — 그렇게 짠 검사가 조용히 안 맞아 **일부러 되돌려도 통과했다.** 정규식은 리터럴(`/…/`)로 쓰세요. SQL 파일을 글자로 볼 때는 **주석 줄과 `comment on` 문장을 걷어야**
    한다.

**34-f.** **`new Map(배열)`은 같은 열쇠에서 뒤에 온 것이 이긴다** — `nameToAvatar`에서 같은 이름이면 합쳐진 행이 남긴 행을 덮어 합친 계정의 사진이 옛 것으로 나왔다. 지금은 **합쳐지지 않은 행을 먼저 넣고, 합쳐진 행은 그 이름에
    사진이 없을 때만** 채운다(환송한 사람은 그대로 — 지난 댓글의 사진이다). 이 표 하나가 화면 아홉 곳을 정한다.

**34-g.** **합친 계정으로 '내 정보'를 고치면 자기 행에 써져 화면에 안 보였다** — 보이는 것은 남긴 계정 (`loadCloudState`의 `shownProfile`)인데 저장은 `auth.uid()`로 갔다. **0063으로 닫혔다**(2026-09-11):
    `profiles_update`·`profile_teams write own`이 `effective_uid()`를 보고 `updateMyProfile`·`setMyTeams`가 `myUid()`로 쓴다.

**34-h.** **"편집 권한을 줬는데 앱에서 수정이 안 된다"는 두 갈래다.** ① **서드파티 쿠키** — iframe 안의 구글은 브라우저의 구글 로그인 상태를 쓰고 사파리·카카오 인앱·시크릿은 그것을 막는다(**앱 안 창에서는 구조적으로 못 고친다**). ②
    **기본 계정** — 기본 구글 계정이 편집자와 다르면 읽기 화면이라 `authuser=<이메일>`을 붙인다 (`copyEditUrl`·`docEmbedSrc` · 값은 세션의 `user.email`). 첫 갈래를 받는 것이 **'구글 문서에서 편집'(새
    탭)** 이고 자격자에게는 언제나 보인다(§8). `previewCopyUrl`(보기)은 **영영 편집 주소를 만들지 않는다**(§7).
**34-h-2.** **업무 첨부도 같은 길이다**(2026-09-11 · 자격은 올린 사람+마스터+관리자). 다만 **권한을 붙인 뒤에 열어야 한다** — 사본에 편집자가 없는 채로 편집 주소를 열면 구글이 읽기 화면을 주고 그것이 위 신고의 정체다.
    누를 때 **편집 주소를 제스처 안에서 곧장 열고** `grantCopyEditors`(Apps Script v11 `grantEditors` · 멱등)는 뒤에서 붙인다. 처음에는 빈 탭을 열고 권한을 기다렸는데 왕복 3~5초가 "about:blank가 떠 있다"로 보였다(2026-09-11). v11이 사본을 만들 때 편집자를 이미 붙이므로 그 기다림은 옛 사본에만 뜻이 있었다 — 옛 사본은 첫 화면이 읽기일 수 있고 새로고침하면 편집이 된다.
    `window.open('', '_blank', 'noreferrer')`처럼 features를 주면 **null이 와서** 주소를 실을 창이 없다. 관리자 명단은 **서버가** 읽는다(`admins`는 관리자에게만 열려 있어 브라우저에서는 조용히 0행이다).
**34-h-3.** **본문·참고 링크·큐시트가 함께 쓰는 창(`DocEmbedModal`)도 같은 함정이었다**(사용자 신고 2026-09-20 — "ppt 첨부로 들어간 건 해결됐는데 본문에 들어가 있는 건 또 그 문제가 난다"). 첨부는 `FilePreviewModal`이고 이쪽은
    `components/DocEmbed.jsx` + `services/docEmbed.js`라 2026-09-18 수정이 안 닿았다. **모달 한 곳을 고치면 셋이 같이 낫는다**(`RichText.jsx`·`links.jsx`·`worshipDetail.jsx`가 다 이 창을 연다).
    폰에서는 `docEmbedSrc`가 **보기 주소**를 주고(`/preview` · 시트는 `widget=true&rm=minimal` · `#gid=`는 보존) **`authuser`를 붙이지 않는다** — 34-h ①과 같은 쿠키 분할이라 그 인자가 거꾸로 막았다.
    확인한 것: 그 문서는 로그인 없이도 열린다(`/edit?rm=minimal`·`/preview`·`/embed` 전부 200에 진짜 제목) — **주소·공유 설정이 아니라 iframe 안의 로그인 상태**가 문제다.
    **슬라이드는 폰에서 iframe을 아예 만들지 않는다** — 인증만 고치면 덱이 *실제로 그려지기 시작해* §6-29-y-2로 앱 웹뷰가 죽는다(그래서 지금까지 '액세스 권한 필요'만 뜨고 안 죽었던 것이다 · 구글이 인증에서 먼저 막아 덱을 안 그렸다).
    대신 첨부의 `slide-card`와 **같은 모양**으로 첫 장 그림(`docThumbUrl` — lh3 · 로그인 없이 온다) 한 장과 '새 탭에서 열기' 버튼만 세운다(두 파일은 서로 import하지 않는다). 폰에서 고치는 길은 창 머리줄의 **새 탭**(1차 쿠키)이고, 머리줄 뒷절이 그 말을 한다(사용자가 문장을 직접 정했다).

**34-i.** **한 자리만 옮기면 나머지가 조용히 어긋난다 — 0061이 남긴 것을 0063이 덮었다**(읽기 전용 감사 2026-09-11). 0061은 `is_approved`·`my_person_id`와 개인 표 셋의 정책만 옮겼고, **그 밖의
    `auth.uid()`는 그대로였다.** 그래서 합친 계정으로 로그인하면 이런 것들이 **오류 없이** 어긋났다 — 첨부 업로드·드라이브 미리보기 403(`api/drive.js`·`api/drive-file.js`가 서비스 키라 `is_approved()`를
    못 쓰고 승인 칸을 직접 읽었다 · 합친 행은 환송 처리라 `approved = false`) · 알림 벨이 거의 빔(정책 셋 + 클라이언트 + 실시간 필터) · '내 순에 공유된 노트' 0건(`same_sun`) · 옛 댓글·업무·첨부·링크
    삭제 실패 · 반응 토글 안 됨 · 다녀간 시각 안 찍힘 · 멘션 알림이 두세 벌(`nameToIdsMap`이 한 이름에 두 id를 잡았다). 0063이 **정책 열다섯 · 함수 셋 · 컬럼 기본값 하나**를 한 번에 옮겼고
    `alter policy`만 써서 정책 수는 그대로다(§6-31-a).
    **규칙**: "내 것인가"를 보는 자리(using)는 `in (auth.uid(), public.effective_uid())`로 **두 id를 다 내 것으로 본다**(합치기 전후로 행이 두 id에 갈려 있다 — 0059는 '누가 눌렀나' 칸을 일부러 안 옮겼다).
    **주인을 새로 적는 자리**(insert의 with check)는 `effective_uid()` 하나다. `profiles_insert`만 예외로 `auth.uid() = id`다(가입 순간 자기 행을 만드는 자리).
    **`auth.uid()`를 보는 자리를 새로 만들 때는 `effective_uid()`를 쓰세요** — DB 밖(서버 키·클라이언트)이라면 `merged_into`를 따라가거나 `supabaseClient.myUid()`를 쓴다.
    아직 `auth.uid()`인 채로 **남겨 둔 것**: 컬럼 기본값들(`comments.author_id`·`cards.created_by`·`files.uploaded_by`·`activity.actor_id` — 0061이 "누가 눌렀나의 기록"이라 일부러 남긴 것)
    · 개인 표 셋의 `profile_id` 기본값(클라이언트가 언제나 값을 실어 보내서 안 쓰인다) · Storage 정책의 폴더 이름(`0003`·`0004` — 본문 이미지·프로필 사진 경로다).


### 업무 창에는 링크가 없습니다 (2026-09-11에 되돌렸다)

**35. 되돌렸다** — 2026-09-10에 0058의 링크를 첨부 구역 안 한 목록(`+ 파일`·`+ 링크`)으로 옮겼는데 사용자가 걷었다("링크 첨부 방식을 넣지 말고 기존처럼 돌리되"). **업무 창에는 링크 줄도, `+ 링크`도, '참고 링크'라는 말도 없다** —
    첨부 구역은 예전 점선 상자 그대로다(`tests/handoff`·`logcheck`가 단정).

- 링크를 다는 자리는 **프로젝트 헤더 하나**다(칩 · `+ 참고 링크` · §4.6 · §8). 표(`resource_links`)와 `cloudSync.link*Cloud`·`components/links.jsx`는 그 헤더가 쓰므로 남아 있다 — `LinkRow`·`modals.linkOps`만 지웠다.

### 종이 · 그림 내보내기 (2026-09-09)

**32-a.** **`navigator.share`는 사용자 제스처가 살아 있는 동안만 열린다**(크롬 약 5초) — 누른 뒤에 청크를 받고 굽고 share를 부르면 느린 회선에서 `NotAllowedError`다. 종이가 서면 `preloadExport()`로
    **미리** 받는다 (lazy import 자체가 문제가 아니라 **그것을 공유 앞에 두는 것**이 문제다).

**32-b.** **세로로 긴 종이는 캔버스 상한을 넘겨 `toBlob`이 null을 준다**(iOS는 약 16.7M 화소) — `shareImage.nodeToPng`이 배율을 상한 안으로 깎는다. **원하는 배율을 그대로 쓰지 마세요.**

**32-c.** **카카오톡 인앱 웹뷰는 공유 시트도 내려받기도 없다** — 사다리의 마지막은 `window.open`(새 탭)이고 **그마저 팝업 차단에 막히면 토스트로 말해야 한다**(예전에는 `console.error`만 찍어 정말 아무 일도 없었다).

**32-d.** **PDF 안의 글자는 그림이다**(쪽을 캔버스로 구워 담는다 — 복사·검색이 안 된다). **PDF의 값은 "두 쪽이 한 파일로 간다" 하나**로 두고 갔다(§7).

**32-e.** **종이에 `max-w`를 쓰는 것은 §6-9-k의 예외다** — 인쇄물이라 560px에서 멈추는 것이 맞다(가이드 종이도 같은 값). 앱 화면의 상자에는 여전히 쓰지 않는다.

**32-f.** **`SectionHead`의 오른쪽 묶음이 두 줄로 접히면 제목과 가로선이 따라 내려간다**(`items-center`) — 버튼이 넷 이상인 머리줄에는 `wrapRight`를 주세요(위로 맞추고 가로선만 제목 한가운데 높이로 내린다).

**32-g.** **미리 받아 두는 것만으로는 폰에서 공유가 안 된다 — 미리 굽어 둬야 한다.** 남은 시간이 굽는 시간이었고 그 사이 iOS가 자격을 거둬 간다(데스크톱은 빨라서 창 안에 들어왔다). `hooks/useSheetShare`가 종이가 서고 700ms
    뒤에 뒤에서 굽고 버튼은 이미 만든 파일을 보내기만 한다. **`share()` 앞에 `await`를 두지 마세요.**

**32-h.** **홈 화면에 추가한 앱(PWA standalone)은 내려받기가 막힌다** — 카카오 인앱과 같은 갈래로 다룬다 (`shareImage.isStandalone()`이 `navigator.standalone`과 `display-mode`를 같이
    본다).

**32-i.** **종이에 `RichText`를 쓰지 마세요** — 그 뷰어는 앱 토큰으로 칠해 **다크 모드를 따라간다**(그림으로 구우면 어두운 종이가 된다). `paper.jsx`의 `PaperText`가 필요한 만큼만 그린다(`**굵게**`는
    `splitBold` 한 벌).

**32-j.** **`canShare`로 공유의 문을 잠그지 마세요** — 폰에서 아무 일도 없던 **결정적 원인**이다. `canShare`가 없거나 거짓을 주면 share를 아예 부르지 않고 내려받기로 떨어졌고 그것도 막혀 있었다. 지금은
    `navigator.share`가 있으면 **부르고** 거부하면 다음 갈래로 간다. 실패 갈래에서 `console.error`를 쓰지 마세요(검사의 '콘솔 오류 0').

**32-k.** **마지막 갈래는 API가 필요 없어야 한다** — 공유도 내려받기도 막힌 자리가 실재하므로 그때는 **그림을 화면에 띄운다**(`useSheetShare`의 `overlay` — 길게 눌러 저장). PDF는 쪽마다 PNG로 다시 구워 띄운다.

**32-l.** **노트 도막 제목은 저장 자리에서 되살린다**(`noteTemplate.ensureNoteSections`) — 편집기 안에서 손을 막는 대신 **저장되는 글**에서 보장하면 붙여넣기·되돌리기와 안 부딪히고 한 자리만 지키면 된다. 잃는 것이 없어야
    한다(쓴 글·제목 앞의 글·사람이 새로 만든 도막은 뒤에 붙는다). **딸린 자리** — `wordView`의 `syncedBody.current`도 되살린 글로 옮긴다(안 그러면 다음 도착값이 편집기를 덮는다).
    지금 도막은 예배 노트 **말씀 요약·나의 결단·기도**, QT **나의 결단·기도**다 — **구절은 종이 머리(`PaperNoteHead`)에만 선다**('본문' 도막은 2026-09-12에 뺐고 `LEGACY_SECTIONS`에만 남는다).

**32-m.** **마지막 갈래를 그리는 것도 잊지 마세요** — `useSheetShare`가 돌려주는 `overlay`를 네 화면에서 렌더하지 않아 사다리는 끝까지 갔는데 화면에 아무것도 안 나왔다. `{img.overlay}`를 한 줄로 놓으세요.

**32-n.** **실패는 토스트가 아니라 그 전면 화면에 이유까지 적는다** — 폰에서는 토스트를 놓치기 쉽고 무엇이 막혔는지가 다음 걸음의 유일한 재료다. §8의 '실패 문구에 기술 용어 금지'는 **평소 문구**의 규칙이다.

**32-o.** **노트 도막 제목은 편집기 안에서도 지워지지 않는다**(`MarkdownEditor`의 `LockedHeadings`가 `filterTransaction`으로 물린다). **딸린 함정**: 바깥에서 문서를 통째로 교체할 때도 트랜잭션이 돌아 옛
    노트를 못 받으므로 그동안은 `bypass()`로 통과시킨다. 잠그는 것은 **지금 목록만**이다(옛 이름은 지울 수 있어야 한다).

**32-p.** **노트는 종이 안에서 쓴다**(2026-09-10) — 편집 화면이 읽기 종이와 **같은 부품**으로 선다(`paper.jsx`의 `PaperMast`·`PaperNoteHead`·`PaperSheet`·`NotePaper`가 그래서
    export다). 도막 자리에 읽기는 `PaperRow` 여러 줄, 편집은 `MarkdownEditor` 하나(`frame` prop). **도막마다 편집기를 두는 길은 안 갔다**(저장 자리가 갈린다). 라벨·칸은 `index.css` `.note-paper
    .tiptap`의 두 열 격자 한 겹이 만든다(제목은 1열, 그 밖은 2열 — 격자 자동 배치가 줄을 되감지 않는 성질을 쓴다 · DOM 순서는 그대로라 커서·선택이 예전과 같다). 함정 넷: **`.tiptap > * + *`의 margin-top을 0으로
    누른다**(줄 간격은 padding) · **칸 사이는 gap이 아니라 글 칸의 `padding-left`** (gap이면 가로선이 끊긴다) · 가로선은 제목과 다음 블록의 `border-top` 두 조각 · **누를 빈 자리는 `.tiptap`
    밖**(`.note-paper .paper-rows`의 min-height). 색은 `PaperSheet`가 흘려 준 `--paper-*`다. 좁은 화면(<640)에서는 라벨이 칸 위에 서고 가로선을 제목에만 남긴다. 그 대가로 **읽기·편집 두 모드의 높이가
    더는 같지 않았다** — 2026-09-25에 사용자 결정 A1로 읽기를 편집에 맞췄다(9-aa-11). **목록은 예외 하나가 더 붙는다** — 그 `padding-left: 12px`이 `.tiptap ul`의 들여쓰기를 덮어써서 글머리가 칸 밖으로 나갔다(§6-32-u).
    노트 서식 바에는 **제목·구분선·링크가 없다**(`tools="note"` · 2026-09-10·09-11의 사용자 결정) — 옛 글에 남은 `hr`만 종이 선과 같은 1px로 눕는다.

**32-r.** **html2canvas에서 굽는 시간의 대부분은 화소가 아니라 `document` 복제였다**(비용이 DOM 개수라 배율을 낮춰도 줄지 않는다) — `ignoreElements`로 굽는 가지만 남기면 2412ms → 905ms이고 판정식은 하나다
    (`(el) => !(el.contains(node) || node.contains(el) || document.head.contains(el))`). **`<head>`는 반드시 남기세요**(빼면 스타일이 통째로 없는 맨 HTML로 구워진다). **두 쪽은
    각각 굽지 말고 가장 가까운 공통 조상을 한 번 굽고 잘라 담는다**(`shareImage.bakeAndSlice` — 5.3초가 1024ms). 조상은 `backgroundColor: null`로 굽고 **쪽마다 종이 바탕을 먼저 깐 뒤**
    drawImage(안 깔면 카카오톡에서 검은 종이다).

**32-s.** **누를 때 굽고 있으면 그 약속을 이어받으세요 — 다시 구우면 체감이 두 배다.** 굽기를 시작하는 자리를 `useSheetShare.ensure()` 하나로 모으고 `share()`는 그것을 `await`한다(**`share()` 안에서
    `bake()`를 새로 부르지 마세요**). 구운 Blob은 **모듈 레벨 Map**(상한 8개)에 남기고 열쇠는 `kind|fileName|key`다(key만으로는 노트와 주보가 부딪힌다) · 늦게 도착하는 결과는 **세대 번호로 거른다.** '공유' 버튼의
    아이콘은 `Share2`다(§6-34-b).

**32-t.** **html2canvas는 화면을 베끼지 않고 다시 그린다 — 그래서 종이가 화면과 달랐다**(2026-09-11). 글자·줄·flex 정렬을 자기 방식으로 다시 계산해서 마스트·라벨의 기준선이 12화소 밀리고 줄 간격이 벌어지고 가이드 머리줄의
    하트가 제목 위로 떴다. **1차는 `modern-screenshot`이다**(사용자 결정) — 노드를 SVG `foreignObject`에 넣어 **브라우저에게 그리게** 하므로 화면 스크린샷과 픽셀 단위로 같다. `domToCanvas(node, {
    scale, width, height, backgroundColor })` 하나만 쓰고 **`width`·`height`를 명시하세요** (안 주면 소수점 폭 때문에 `bakeAndSlice`의 배율이 어긋나 긴 종이에서 좌표가 밀린다 · 가지치기는 필요
    없다). **html2canvas는 대비용으로 남긴다** — 사파리에서 foreignObject가 빈 캔버스를 주는 보고가 있어 `shareImage.isBlankCanvas`(16×16 격자 256점, **줄 단위로 읽는다**)로 한 색이면 그 길로 떨어지고,
    읽지 못하면 (오염된 캔버스) **비지 않았다고 본다.** 속도는 조금 잃었다(주보 1쪽 0.9 → 1.6초) — 미리 굽기·약속 이어받기· Blob 캐시가 그대로라 **충실도를 골랐다.** 검사는 구운 종이와 **실제 화면 스크린샷**을 겹쳐 ±3화소로
    단정한다 — **화면을 찍을 때는 종이를 창 안으로 들여놓으세요**(앱은 `main`을 스크롤해서 `captureBeyondViewport`가 안 듣는다).

**32-u.** **목록 글머리는 글자 칸 밖에 그려진다** — `list-style-position: outside`의 `::marker`는 상자의 padding 자리에 앉는다. 그래서 종이 격자에서 글 칸의 들여쓰기(`padding-left: 12px`)만 주면
`1.`·`•`가 그 12px을 넘어 **라벨 칸(58px)으로 밀려 나간다**(사용자 스크린샷 2026-09-11 · 좁은 화면에서는 종이 왼쪽 끝까지 갔다). 글 칸 자리에 **목록 들여쓰기를 더해** 글머리가 설 자리를 칸 안에
만든다(`.note-paper .tiptap > :is(ul, ol)` = 글 칸 + 1.25rem · 좁은 화면은 1.25rem). 체크박스 목록은 글머리가 li 안쪽(flex 첫 칸)이라 글 칸 자리만 주면 된다. **`list-style-position:
inside`로 바꾸지 마세요** — TipTap의 `li`는 안에 문단(블록)을 물고 있어서 글머리가 제 줄 하나를 차지한다. 검사는 `tests/word`가 목록과 문단의 `padding-left` 차이로 본다.

**32-w.** **구절을 푸는 자리는 조회 한 곳이다**(2026-09-11 · `bibleRef.fullRef`). QT 읽기표는 약자로 저장되어 있어서(`qt_schedule.passage_ref` · 0038 시드) 보여줄 때 책 이름 전체로 푼다. **화면에서 책
    목록(`loadBibleIndex`)을 따로 읽지 마세요** — 목록도 비동기라 구절이 한 박자 늦게 바뀌고, 그 사이에 만들어 둔 노트 템플릿이 **손대지 않은 글을 '사람이 고친 글'로** 만든다(저장 버튼이 열리고 빈 노트가 저장된다). `wordView`의
    `useCached` 안에서 묵상·나눔과 **같이** 풀어 `refFull`로 실어 오면 그럴 틈이 없다. 옛 캐시에는 그 칸이 없으므로 **저장된 글자로 떨어지게** 두고, 다시 읽으면 풀린 값이 온다. 종이·본문 카드·템플릿이 **같은 한 값**을 쓴다.

**32-x.** **노트에 칸을 더하면 `shouldAdoptBody`도 그만큼 늘어난다**(2026-09-11 · 묵상 제목 · 0062). 제목과 글을 **판정 하나로 묶지 마세요** — 제목이 안 바뀐 프레임마다 `next === body`가 참이 되어 **글까지
    안 들어가고**, 반대로 제목만 고쳐도 남이 고친 글이 편집기를 덮는다(§6-24-c). 규칙은 같고 보는 칸만 다른 판정을 **칸마다 하나씩** 둔다(`syncedBody`·`syncedTitle`). 저장·취소·삭제·공유 토글이 전부 그 칸을
    같이 태워야 한다 — 공유 토글이 `title`을 안 실으면 토글 한 번에 제목이 지워진다.

**32-y.** **감싸개의 `onMouseDown`이 틀 안의 입력 칸 포커스를 빼앗는다**(2026-09-11 · 묵상 제목 칸). `MarkdownEditor`의 `focusEnd`는 `.tiptap` **밖**을 누르면 `preventDefault()`로 막고
    커서를 문서 끝으로 보낸다(빈 여백을 눌러도 글이 써지게 한 규칙 · 2026-08-30). 틀(`frame`)이 들어오면서 그 감싸개 안에 편집기 말고 **누를 것**이 생겼는데(종이 위 제목 `<input>` · §6-32-p) 그것까지
    막혀서, 실기기에서 제목을 눌러도 커서가 안 잡혔다("제목 미정 글자만 있고 못 고친다"). **스스로 포커스를 받는 것은 그대로 두세요** — `closest('input, textarea, button, a, [contenteditable], select, label')`.
    **검사는 진짜 마우스로 눌러야 한다**(`Input.dispatchMouseEvent`) — 합성 `MouseEvent`는 `isTrusted`가 아니라 브라우저가 포커스를 옮기지 않아 고치기 전에도 '통과'한다.

### 엑셀 미리보기 — 우리가 그리던 시절 (지금은 없습니다)

표를 우리 손으로 그리던 화면(`components/SheetView.jsx`)과 조건부 서식 계산기(`services/formula.js`)는 2026-08-30에 통째로 지웠다 — 지금은 구글 시트 사본을 iframe으로 띄우는 것뿐이고(§6-29-c) 남은 것은
`services/xlsx.js`의 파서 하나(첨부 내용 검색이 쓴다). 그 화면을 지키던 함정 다섯(**옛 47~51번**)도 같이 뺐다 — **그 번호는 다시 쓰지 마세요**(지난 커밋과 코드 주석이 아직 그 뜻으로 가리킬 수 있다).

### 교회력 · 주보 스토리 · 광고 달력 · 내 노트 모아 보기 (2026-09-25)

**32-za.** **인라인 `background` 줄임말은 클래스의 `background-image`를 이긴다** — 카드·상세 머리에 `style={{ background: 'var(--app-surface)' }}`가 있으면 `.season-wash`의 절기 물이 통째로 사라진다(줄임말이 이미지를 none으로 되돌리고
    인라인이 더 세다). 물을 얹는 상자는 **`backgroundColor`**로 준다(`worshipView` `CARD_SEASON_STYLE` · 상세 머리). 표지 사진(다음 배치)도 같은 자리다.

**32-zb.** **`service_notes`의 읽기 정책은 '내 것 OR 같은 순에 공유된 것'이다** — '내 예배 노트'를 모으면서 `profile_id`로 거르지 않으면 순원이 공유한 노트가 내 목록에 섞인다. `worship.fetchMyNotes`가
    `.eq('profile_id', myUid())`를 지키고 `tests/logcheck`가 소스로 단정한다. 쓰기 정책은 내 것만이라 저장 쪽은 이 함정이 없다.

**32-zc.** **`.ics`는 브라우저가 주소를 직접 연다 — Authorization 머리가 없다.** 아이폰 Safari는 `text/calendar`를 **탐색으로** 받아야 캘린더 '추가' 화면을 띄운다(blob은 내려받기로 떨어진다). 그렇다고 접근 토큰을 주소에
    실으면 방문 기록·서버 로그에 남는다. `api/ics.js`는 두 걸음이다 — 로그인 POST가 승인을 보고 **10분짜리 HMAC 서명 주소**를 주고, GET은 서명·만료만 본 뒤 **같은 파서**(`noticeDate.js`)로 광고를 다시 읽는다.
    안드로이드는 이 길을 안 탄다(구글 캘린더 앱은 .ics를 못 여는 기기가 많아 템플릿 주소를 누른 자리에서 연다 — await 뒤에 새 창을 열면 막힌다).

**32-zd.** **스토리의 누름 넘김을 덮개 버튼으로 두지 마세요** — 한 장을 넘는 절·광고는 그 장 안에서 세로로 내려야 하는데 덮개가 손가락을 먹는다. 뿌리의 click에서 x로 가르고(왼쪽 1/3 이전) 링크·버튼은 그냥 통과시킨다.
    **밀기 검사는 움직일 수 있는 방향으로 해야 한다** — 첫 장에서 '이전'으로 밀면 가장자리 확인을 지워도 제자리라 되돌리기 검사가 통과했다(`tests/worship`은 둘째 장에서 오른쪽 가장자리→왼쪽으로 민다).

**32-ze.** **노트 칸으로 내려간 뒤에 위가 자란다** — 주보 탭의 종이는 본문(개역한글)이 늦게 붙어 길어져서, 한 번 `scrollIntoView`하면 노트 칸이 도로 화면 밖으로 밀렸다(검사가 세 번에 한 번 잡았다). `MyNote`의 `focus`는
    2초 동안 위가 자랄 때마다 다시 맞추고, 사람이 손으로 움직이면(wheel·touchstart) 그만둔다.

**32-zf.** **dev 서버가 뜰 때 파싱 오류가 있으면 의존성 미리 묶기를 건너뛴다**(`Failed to run dependency scan`) — 그 뒤로는 새 의존성을 만날 때마다 vite가 페이지를 통째로 다시 불러서 브라우저 스위트가
    `Inspected target navigated or closed`·엉뚱한 `null`로 죽는다(코드 원인이 아니다). 고친 뒤에는 **게스트 서버를 껐다가 다시 띄우세요**(Windows에서 백그라운드 셸만 끄면 node가 남아 포트를 쥔다 — 프로세스를 직접 끈다).
### 흔적과 움직임 (2026-09-25)

12-g. **폰 앞 칸 탭은 끌기만 막고 놓을 자리로는 켜 둔다**(`MobileProjectTab`의 `useDroppable({ disabled: archived })`) — 놓을 자리까지 끄면
뒤쪽 탭을 그 위로 가져와도 dnd-kit이 `over`를 안 알려 줘서 넛지(`앞에 있는 프로젝트는 자동으로 조정돼요.`)를 띄울 수 없다. 놓아도 순서가
안 바뀌는 것은 `onDragEnd`의 `frontIds` 거르기가 지킨다 — 그 줄을 지우면 앞 칸 위에 놓은 탭이 position을 바꾼다. 앞 칸 위의
`bg-accent-weak`(놓을 자리 표시)도 끈다(`!front`).

12-h. **데스크톱 앞 칸 탭은 `draggable`이 아니라 dragstart가 안 온다** — '끌려고 한다'는 마우스를 누른 채 6px 넘게 움직인 것으로
잡는다(`onPointerDown`·`onPointerMove` · 마우스만). hover 말풍선은 `(hover: hover) and (pointer: fine)`에서만이고, 한 번이라도 말풍선을
본 브라우저(`front_nudge_seen`)에서는 hover로 안 뜬다 — 끌 때는 언제나 뜬다. dragover는 쉬지 않고 오므로 **같은 탭·같은 말이 떠 있으면
타이머를 늘리지 않는다**(안 그러면 올려 둔 동안 안 사라진다).

9-cg. **마감 목록의 완료 손맛은 저장 전에 그린다** — 대시보드는 끝낸 줄을 목록에서 빼므로 저장부터 하면 움직일 자리가 사라진다.
완료를 확정하면 그 줄이 360ms(`COMPLETE_DRAW_MS`) 동안 채운 원 + 선 체크(`.dc-ring-now`·`.dc-check-now`)로 서고 **그 뒤에**
`onComplete`를 부른다. 그래서 **확정 직후 상태를 보는 검사는 기다려야 한다**(`tests/traces`는 0.7초). 되돌리기와 reduced-motion은
기다리지 않는다. 실시간으로 남이 끝낸 줄은 이 길을 안 타서 그리지 않는다.

9-ch. **하위 업무 취소선은 그리는 동안만 가상 요소다** — `.dc-strike-now`가 `text-decoration-line`을 끄고 `::after`를 scaleX로
늘린다. `::after`의 animationend는 **원래 요소에서** 온다(`e.animationName === 'dc-strike'`) — 그때 클래스를 떼어 보통
`line-through`로 돌아간다(여러 줄 제목도 줄마다 그어진다). 수정 모드의 입력칸(`input`)에는 가상 요소가 없어 그리지 않는다.
reduced-motion에서는 `::after`가 없어 animationend가 안 오므로 CSS가 line-through를 되살린다.

31-k. **최근 활동에 섞는 업무 밖 움직임은 RLS에만 기대지 말고 조회에서 거른다**(`services/feedExtras.js`) — `services_select`는
주보 편집 자격자에게 **초안**도 돌려주고, `qt_entries_select`는 **내 비공개 묵상**도 돌려준다. 그대로 섞으면 편집자의 대시보드에
발행 안 한 주보가, 내 대시보드에 남에게 안 보이는 묵상 줄이 선다. `status = 'published'`·`shared = true`를 쿼리에 직접 건다
(`tests/logcheck`가 단정한다). 0079 칸(`published_at` 등)이 없을 때는 그 갈래만 비운다 — 대시보드의 곁가지라 오류 화면을 띄우지 않는다.

42-i. **게스트의 '지난 방문'(`seen_base_v1`)은 앱을 열 때마다 지금으로 바뀐다** — 한 번 심고 여러 번 이동하면 두 번째 화면부터
점이 하나도 안 선다. 검사는 **이동할 때마다 다시 심는다**(`tests/traces`의 `go`). 클라우드의 기준 시각은 `App.initialLoad`에서
`reloadCloud`가 돌려준 **내 프로필 행**의 `last_seen_at`이다 — 바로 다음 줄의 `markSeen(0)`이 덮기 전 값이라야 "지난번에 떠난 때"다
(스토어의 members 값은 곧 실시간 박동으로 바뀐다). 두 줄의 차례는 `tests/logcheck`가 본다.
### 은혜와 리듬 — 홈의 날짜로 켜지는 자리 · 마음 칩 (2026-09-25 · '이 장을 본 사람'은 2026-10-12에 뺐다)

53-a. **홈의 '지금'은 `homeView.momentNow` 한 자리다** — 주일 모드(08:00~자정)·지난 해의 오늘·발자취가 이 값을 본다. 개발 서버에서만 `window.__kstNow`로 정할 수 있고(`tests/home`이
    기본 오늘 07:00으로 심는다 — **안 심으면 오늘 주보를 심는 옛 검사가 08시 뒤에 돌 때 주일 모드로 바뀌어 깨진다**), 배포 빌드는 `import.meta.env.DEV`가 거짓이라 그 갈래가 없다.
53-b. **홈에 `useCached` 열쇠를 더하지 않는다** — 홈의 열쇠 넷은 liveV2 실시간 접두와 짝이라(`tests/logcheck` ③-b) 다섯째를 만들면 그 단정이 깨진다. 지난 해의 오늘은 `useState`+`useEffect`로 한 번 묻고,
    창이 activity 기록 시작일(`homeMoments.ACTIVITY_SINCE` 2026-07-25)보다 앞이면 **묻지도 않는다**(창이 ±7일이라 처음 닿는 날은 2027-07-18).
53-c. **발자취는 App의 전역 화면이 아니라 홈 안의 한 상태(`page`)다** — `GLOBAL_MENUS`·`App.jsx`를 건드리지 않으려고. 새로고침하면 홈으로 돌아오는 것이 정상이다.
53-d. **오늘의 예배 카드의 광고는 주보 종이 2쪽(`paper.jsx ServiceSheetTwo`)과 같은 규칙이다** — 번호 칸 · 왼쪽 정렬 · 제목 굵게 + 본문 `whitespace-pre-line` · 본문이 빈 광고는 제목만 같은
    들여쓰기로. 가운데 정렬로 두면 본문 빈 광고가 떠서 오류로 읽힌다(목업에서 사용자가 짚었다). 찬양 인도자는 **싣지 않는다**(2026-09-06 결정 · `tests/logcheck`가 `praise_leader`를 홈 소스에서 찾으면 깬다).
53-e. (뺐다 2026-10-12 · 0095 — '이번 주 이 장을 본 사람'의 `share_reads` 왕복. 번호만 남긴다.)
53-f. **마음 칩은 실제로 그린 폭을 재서 고른다**(`moodPick.fitMoods` · 보이지 않는 줄의 `offsetWidth + 1`) — 글자 수로 어림하면 넘친다. `getBoundingClientRect`를 쓰지 않는 이유는 판의 `zoom-in-95`
    등장 연출이 그 값을 줄이기 때문이다. **칩이 있는 판은 검색 줄 전체 폭**(`searchRowRef`)이다 — 칸 폭(375에서 약 237px)만 쓰면 폰에 칩이 둘밖에 안 든다. 게스트(칩 없음)는 예전처럼 칸 폭이다.
    섞은 차례는 localStorage `bible_mood_memo` 한 벌 — 닫히는 순간 그때 보인 칩(`last`)과 시각을 적고, 1분이 지나 열면 새로 섞어 `last`를 뒤로 민다.
53-g. (뺐다 2026-10-12 · 0095 — 장을 '본' 5초 기록과 11:30 지난주 정리. 번호만 남긴다.)

### 주보 표지 사진 (2026-09-26 · 0081)

**32-zg.** **lh3 주소에 `-c`(가운데 자르기)를 붙이지 않는다** — 서버가 잘라 버리면 `object-position`으로 고른 위치가 사라진다. 자르지 않은 `=w720`(1x `=w360`)을 받아
    CSS `object-fit: cover`가 자른다(`serviceView.coverImage` · `tests/logcheck`). 방금 올린 사진은 드라이브가 섬네일을 만들기 전 몇 초 동안 lh3가 비어 있을 수 있어
    **브라우저 안 주소(`_src`)를 쥔 채 둔다** — 목록을 다시 읽어도 같은 행이면 이어 준다(`worshipView` covers 병합). lh3가 깨지면 `CoverImg`가 스스로 빠지고 절기 색으로 선다.

**32-zh.** **`.has-cover`에 position을 주지 않는다** — 커스텀 CSS는 층 밖이라 Tailwind 유틸리티를 이긴다. `position: relative`를 두면 스토리 장의
    `absolute inset-0`이 풀려 장이 겹치지 않고 아래로 쌓인다. 자리는 부모가 `relative`/`absolute`로 정하고 `.has-cover`는 `isolation`·`overflow`·덮개만 맡는다.

**32-zi.** **주보 파일이 드라이브로 가는 자리는 `worshipView.sendServiceFile` 하나다** — 표지를 붙이면서 `uploadServiceFile(` 호출이 둘이 되자 `tests/drivesync`의
    '업로드 길은 하나'(§6-29-u)가 깨졌다. 폴더 확보도 `serviceFolder` 한 벌이고 송폼·큐시트·표지가 **폴더를 먼저** 받아 넘긴다. 표지는 **새 행을 넣은 뒤에** 옛 행을 지운다
    (올리다 실패하면 옛 표지가 남게) — 그래서 유일 인덱스를 두지 않았고 읽는 쪽(`coverMap`)은 가장 최근 한 장을 쓴다.

### 주보 공개 보기 (2026-09-26)

**32-zj.** **공개 페이지는 supabase를 부르는 모듈을 한 줄도 import하지 않는다** — `worship.js`·`people.js`·`groupsParts.jsx`(→ `groups.js`)를
    물면 `supabaseClient.js`가 모듈을 읽는 순간 클라이언트를 만들고, 같은 출처에 앱 세션이 남아 있으면 토큰 갱신까지 나간다. 그래서 종류 이름·찬양팀은
    `serviceView.js`로, 호칭은 `honorific.js`로 옮기고(원래 자리는 다시 내보낸다) 표지 도구 줄(`CoverTools`)은 `worshipDetail.jsx`로 옮겼다.
    `tests/logcheck`가 `src/serviceViewMain.jsx`에서 상대 import를 **따라가며**(맨 `import '…'`까지) 닿는지 본다. 벤더 칸에 @supabase가 들어 있어도 부르지 않으면 붙지 않는다.

**32-zk.** **서버에서 이름을 다 풀어 보낸다** — 공개 페이지에 명단(`people`)을 넘기면 화면에 안 서는 사람의 이름·성별·직분까지 로그인 없이 읽힌다.
    `publicService`가 역할·찬양 인도·'다음 주 예배 위원' 줄을 본명 + 호칭으로 바꿔 글자만 싣고 personId도 뺀다. 공개 보기는 `nameOf`가 글자 그대로다.

**32-zl.** **공유 주소는 누르기 전에 받아 둔다** — 서명은 서버 비밀로만 만들 수 있어 서버에 물어야 하는데, 누른 뒤 `await fetch` 다음에
    `navigator.share`를 부르면 폰 브라우저가 사용자 동작이 끝났다고 보고 거절한다(PDF를 미리 굽는 것과 같은 이유 · §32-g). 주보 탭이 열릴 때 받아 두고
    (`worshipView.getShareLink` — 주보마다 한 번), 실패했을 때만 누른 순간 다시 묻는다.

**32-zm.** **공개 보기 검사는 CDP Fetch로 서버 응답을 흉내 낸다** — 게스트 서버에는 `/api`가 없다. `tests/worship`이 진짜 `servePublic`을 가짜 조회로 불러
    HTML을 만들고 `/w/…` 요청을 가로채 돌려준다. `Page.navigate`는 응답이 올 때까지 끝나지 않으므로 **기다리지 말고** 먼저 `Fetch.requestPaused`를 받는다.
    가로챈 페이지에서는 vite HMR 소켓이 안 붙어 콘솔에 `[vite]` 줄이 남는다(dev 소음 — 그 묶음에서만 거른다).
    테마 스크립트 대조는 CRLF를 LF로 바꿔 잰다 — 윈도 작업 사본의 index.html은 CRLF다.

### 업무 본문 같이 쓰기 (2026-09-28 · 0084)

**32-zn.** **TipTap 3의 Collaboration은 `y-prosemirror`가 아니라 `@tiptap/y-tiptap`(그 갈래)을 문다** — 심기·되돌리기·통째로 갈기에서 `y-prosemirror`를
    따로 불러 쓰면 `ySyncPluginKey`가 두 벌이 되어 편집기의 되돌리기(그 열쇠를 출처로 따라간다)가 우리 트랜잭션을 못 알아본다. 같이 쓰기 코드는
    `@tiptap/y-tiptap`에서만 가져온다(`services/coedit/core.js`). 스키마도 한 벌이다(`services/editorSchema.js` — 편집기와 심기가 같이 쓴다).

**32-zo.** **기록을 접을 때 id 차례를 커밋 차례로 믿으면 글이 빈다** — bigserial은 넣을 때 매겨지고 커밋은 늦을 수 있어서, 102까지 읽고 102로 접으면
    아직 안 보이던 101이 스냅샷 없이 지워진다. `card_doc_compact`가 30초 넘게 지난 기록까지로 upto를 줄이고, upto는 앞으로만 간다(둘이 동시에 접으면 뒤 것은 false).

**32-zp.** **시간 초과 뒤 다시 보낼 때 새 편집과 섞어 보내면 기록이 겹친다** — '실패'가 아니라 '모른다'라서 이미 들어갔을 수 있다. 덩어리를 봉하고
    **같은 열쇠(client_id)로** 다시 보낸다(`core.createBatcher` · DB는 on conflict do nothing). 새 편집은 다음 덩어리다.

**32-zq.** **열 때 description이 문서와 다르면 한 번 받아들이되, 셋이 다 맞을 때만**(`modals/coedit.jsx` useCoedit · 엔진 `adoptCheck`) — 옛 앱(캐시)을 쓰는 사람이 같이 쓰기 밖에서 본문을 고치면
    Yjs가 모르고, 다음 거울이 그 글을 문서의 옛 글로 덮어 **그 사람의 편집이 조용히 사라진다**. 그런데 거꾸로 문서가 새것일 때도 달라 보인다 — 누가 지금 쓰는 중(거울은 2초 뒤)이거나, 탭이 닫혀 거울이 끊겼다.
    그때 받아들이면 **그 사람이 막 친 글이 그 사람 화면에서 지워진다**. 그래서 ① 심었다 읽은 모양끼리 달랐고(`core.normalizeMarkdown` — 날것끼리면 옛 표기 `**==x==**`만으로도 늘 다르다)
    ② 1.5초(hello 왕복) 뒤에도 문서에 나 말고 아무도 없고 ③ `cards.updated_at`이 문서의 마지막 기록보다 늦을 때만, 그리고 그 사이 내가 안 쳤을 때만 `replaceAll`한다.
    받아들인 세션은 곧바로 끝내고(flush) 그 onVersion을 건너뛴다 — 내 이름의 활동·멘션이 서지 않게(판은 한 줄 선다).

**32-zr.** **거울은 조용한 저장이다 — 활동·멘션은 세션 끝에 한 번**(`controllers.handleSaveTask({ silentContent })` · `handleContentSession`) — 거울은 2초 조용할 때마다 description을 쓰므로 예전 저장
    길을 그대로 타면 '상세 내용을 수정했습니다'가 몇 초마다 쌓이고 멘션이 반쯤 친 이름으로 간다. 게스트 본문(800ms 자동 저장)도 같은 규칙이다 — 활동 한 줄은 창을 닫을 때. 치는 동안의 '저장됨' 돌기는
    ydoc의 내 편집(출처가 심볼이 아닌 것)으로 세우고, 거울이 안 가면(쳤다 지웠다) 2.6초 뒤 스스로 푼다.

**32-zs.** **끝낸 하위 업무의 이름은 글자(span)로 선다**(업무 창 SubtaskTitle) — 방금 체크한 줄의 취소선을 긋는 자리가 그 인라인 글자라서(9-ch) 입력칸이면 그릴 곳이 없다. 글자를 누르면 입력칸이 된다.
    안 끝낸 줄은 늘 입력칸이다(`data-subtask-title`은 둘 다에 있다 — `tests/traces`가 둘을 같은 이름으로 찾는다).

**32-zt.** **보기 화면에서 본문을 고치는 조작은 문서로 간다**(2026-09-29 · 업무 창 TaskView) — 보기에서도 본문 체크리스트를 누르고 담당 업무를 내린다. 같이 쓰기가 열려 있는데
    이것을 예전처럼 description에 곧장 쓰면 문서가 모르고, 다음 거울(누구든 2초 조용할 때)이 그 체크를 문서의 옛 글로 되돌린다(32-zq와 같은 구조). 그래서 체크는
    `co.replaceAll(toggleTodoLine(co.markdown(), i))`, 내리기는 `co.actions.replace(남은 줄)` + 하위 업무만 commit이다. 문서를 여는 동안(coPending)은 체크·내리기를 잠깐 막는다 —
    그 사이 description에 쓰면 곧 열릴 문서가 옛 글로 심긴다. 게스트·실패는 예전 길(commit)이다.

**32-zu.** **줄 표시는 '마크다운 줄 번호'로 주고받는다**(엔진 `core.caretLine` · RichText `lineAttrs`) — 보는 쪽에는 편집기가 없어서 ProseMirror 자리를 쓸 수 없다. 쓰는 쪽이
    커서 자리에 표시 글자(U+E000)를 끼운 문서를 `docToMd`로 적어 그 글자가 든 줄을 싣고(`line` · 120ms에 한 번 · 바뀔 때만), 보는 쪽은 문서의 마크다운을 줄마다 그린
    `[data-line=N]`에 얼굴을 세운다. 최상위 블록 번호로 세면 목록·체크리스트·하드 브레이크 뒤에서 어긋난다(`tests/coedit`이 되돌려 확인했다). 본문 줄은 거울(담당 업무 도막이 뒤에 붙은
    글)의 같은 줄이다. **초점이 없으면 null** — 제목 칸에 가 있는 사람의 줄을 본문에 남기지 않는다(이름표 커서가 걷히는 것과 같게). 편집기가 내려가면(수정 완료) 걷는다.

**32-zv.** **줄 표시가 부모 통을 ref 객체로 받으면 한 번도 안 선다** — PresenceMarks는 본문 통의 **자식**이라 첫 레이아웃 효과가 부모의 ref보다 먼저 돈다(React는 자식부터 붙인다).
    그 뒤로 deps가 안 바뀌면 다시 재지 않아 얼굴이 영영 없었다. 통을 `useState` + 콜백 ref로 **요소**째 넘긴다. 얼굴은 통 **안**(오른쪽 3px)에 서고 통은 오른쪽 28px(`pr-7`)를 늘 비운다 —
    목업은 얼굴을 통 밖에 두어 스크롤 통에 잘렸고, 비워 두지 않으면 글자가 얼굴 밑으로 들어간다(`tests/modalclose`가 375·1280에서 잰다 · `pr-7`을 걷어 FAIL 확인).

**32-zw.** **'카드가 바뀌면 보기로'를 효과로 하면 첫 상태가 무엇이든 보기가 된다** — `useEffect(() => setMode('view'), [cardId])`는 마운트에도 돌아서 `useState('edit')`로 되돌려도
    검사가 안 깨졌다(되돌리기 검사가 헛돌았다). 이전 카드 id를 state로 들고 **렌더 중에** 견줘 돌린다(`if (modeCard !== cardId) …`) — 앞 카드의 수정 화면이 한 번 그려지지도 않는다.
    같은 까닭으로 데스크톱 업무 창의 스크롤 통은 `scrollbar-gutter: stable`이다 — 보기(짧다)와 수정(길다)을 오가며 막대가 생겼다 없어져 닫기 버튼이 옆으로 뛰었다.
**32-zx.** **나간 사람은 awareness가 아니라 채널 presence로 안다**(2026-09-29 두 사람 실측) — awareness는 30초 동안 소식이
    없어야 사람을 지워서, 고치던 사람이 브라우저를 끄거나 폰을 잠그면 `수정 중`이 32초 남았다. `coedit/index.js` 채널이 clientID를
    presence 열쇠로 track하고, leave가 오면 그 clientID의 awareness를 바로 지운다(0.3초). 다시 붙으면 hello가 되살린다.
    **실측 함정**: 윈도우에서 크롬 본체만 죽이면 네트워크 프로세스가 소켓을 붙잡아 '끄기'가 흉내 나지 않는다 — `taskkill /T /F`.
**32-zy.** **같이 쓰기 전부터 있던 본문은 기준 판으로 남긴다**(0086 `card_doc_baseline` · kind `baseline`) — 없으면 처음 고친 사람의
    판이 `처음 작성한 본문`으로 서고 고친 곳 보기가 빈 글과 견줬다. 문서를 열 때 한 번(판이 있으면 DB가 거른다 · 둘이 동시에 열어도
    업무 id에서 만든 client_id로 한 줄). `처음 작성한 본문`은 기준 판에만 붙는다(`view.versionLabel`).
**32-zz.** **판에는 그 사이에 같이 고친 사람을 전부 싣는다**(0087 `editors`) — 판은 세션을 끝낸 사람의 본문이라 그 세션 동안 남이 친
    글도 들어간다. 편집 메시지('u')에 보낸 이 clientID를 싣고 받는 쪽이 awareness의 user.id로 바꿔 세션에 모은다(`core.createMirror`
    noteRemote — 세션 밖의 남은 안 싣는다). 목록은 `○○○ 외 N명` + 겹친 얼굴.

### 위키 · 다붓이 (2026-10-03 · 0088)

**33-a.** **모델에게 열쇠를 그대로 보이면 앞머리를 떼고 돌려준다** — 블록 열쇠 `s:<uuid>`를 보였더니 `"b":"<uuid>"`로 와서
설교 장의 문장이 전부 '조각 번호가 맞지 않음'으로 버려졌다. 프롬프트에는 짧은 번호(B1·S3·E2)만 싣고 코드가 되짚는다.
**33-b.** **검사 모델은 문제없는 번호를 빼먹고, JSON 끝에 `]`를 하나 더 붙인다** — '모든 번호에 답하라'고 해도 문제 있는 것만 돌려줘
나머지가 '검사 답에 없음'으로 버려졌고, 꼬리 `]` 하나로 통째로 못 읽었다. `responseSchema`로 모양을 강제하고 **문제 있는 번호만** 받는다
(못 읽으면 전부 버린다 — 확인 안 된 문장은 싣지 않는다).
**33-c.** **검증 근거를 문장이 단 번호로만 주면 맞는 문장이 걸린다** — 모델이 옆 조각 번호를 달면 '39명 참석'·'송폼은 전주 금요일'이
근거에 없다고 걸렸다. 위키는 그 블록의 조각 전체, 다붓이는 근거 전체를 준다. 여러 문장을 한 덩어리로 보면 한 마디 때문에 전부 버려져
문장마다 갈라 본다. 긴 블록은 문장마다 근거를 되풀이하지 말고 묶음 한 번 + 그 아래 문장들(잘려서 뒤쪽 사실이 걸렸다).
**33-d.** **글이 다 걸러진 업무를 '기록 전'에 넣지 않는다** — 글이 있는데 기록 전이라고 거짓말이 된다. 제목과 근거 칩만 남긴다.
**33-e.** **뜻 찾기 조각은 앞 380자가 아니라 질문 낱말이 든 줄부터** — 답은 대개 `### 리더 가을 MT` 소제목 **아래 목록**에 있다.
소제목이 걸리면 그 아래 몇 줄까지 싣는다.
**33-f.** **금지어는 낱말 경계로** — '배부하고'가 '부하'에 걸렸다(`(?<![가-힣])`).
**33-g.** **스티키 입력 칸에 하단 바 높이를 또 더하지 않는다** — 스티키 자리는 스크롤 통(main)의 아래 여백(폰은 하단 바 몫 88px)을
이미 뺀 곳이라, `bottom: var(--mobile-tab-bar-h)`를 주면 하단 바 높이만큼 위에 떠 있었다. 판 높이는 main 안쪽 높이를 재서(`--wiki-h`) 준다.
**33-h.** **흔한 낱말이 드문 낱말을 밀어낸다** — '예배 송폼…'에서 '예배'가 걸린 줄이 '송폼' 줄을 덮었다. 낱말마다 드문 정도로 무게
(`wikiCore.termWeights`)를 매기고, 동사 꼬리('나오나요'·'나왔어요')는 찾을 낱말에서 뺀다.
**33-i.** **근거는 확실한 것부터 · 기호식 말고 문장으로** — 근거 상한(22줄)에서 뜻 찾기가 앞에 있으면 파일 줄이 잘렸고, `자리: A > B` 표기는
검사 모델이 '말씀 탭에 있어요'와 같은 뜻으로 못 읽었다. 내용 낱말이 가리킨 근거에 글자 그대로 다 있으면 모델 검사를 건너뛴다(`groundedIn`).
**33-j.** **'이번 주·다음 주·지난 주'는 코드가 주일을 짚는다** — 토요일에 '다음 주'를 '내일 주일'로 읽었다.
**33-k.** **업무 날짜는 행사 날짜가 아니다** — '가을 체육대회 개요'의 마감(10/25)이 장 제목 옆에 붙어 체육대회 날짜(10/31)로 읽혔다.
블록 제목에는 업무 이름만, 날짜는 옆에 `업무 날짜·업무 기간·마감`으로(`wikiCore.taskWhen`) · 다붓이 근거도 '업무 마감'으로 밝히고 준비 업무의 날짜로 행사를 답하지 않는다.
**33-l.** **시간표 선은 점과 같은 요소에 그린다** — 부모 테두리(선)와 자식 가상 요소(점)를 따로 반올림하면 아이폰에서 점이 선 옆으로 비켰다.
**33-m.** **접히는 프로젝트 줄 높이를 더해 판 높이를 잰다** — 줄이 0.3초 접히는 동안 main이 프레임마다 커져 위키가 매 프레임 다시 그려 버벅였다.
위키 화면에 있는 동안은 main에 `scrollbar-gutter: stable`(긴 장·짧은 장을 오갈 때 판이 8px씩 움직였다).
**33-n.** **다시 붙는 판에서 '맨 아래로'·반응 애니메이션을 다시 돌리지 않는다** — 폰은 위키 목록으로 가면 물어보기 판이 빠졌다 다시 붙는데,
`scrollIntoView`가 그때 또 돌아 페이지 전체가 밀렸고 👍/👎 반응도 처음부터 다시 돌았다. 스크롤은 새 말풍선일 때만 main 안에서, 반응은 누른 직후 1초만.
**33-o.** **하단 바 몫 여백은 '키보드가 떴을 때'만 걷는다 — 초점만으로 걷지 않는다** — 하단 바는 fixed라 키보드 뒤로 가는데 main의 88px 여백이 남아
물어보기 칸과 키보드 사이가 비었다. 초점으로 걷으면 안드로이드 뒤로 가기(키보드만 내려가고 초점은 남는다)에서 칸이 하단 바 뒤로 숨는다.
`App.jsx`가 **초점이 없을 때 잰 높이**보다 보이는 창이 80px 넘게 줄면 `html[data-kb]`를 단다. **`innerHeight`와 견주면 안 된다** — 아이폰은 키보드가 뜨면
`innerHeight`도 같이 줄어 표시가 끝내 안 섰다(2026-10-04 실기기 · 첫 판이 그랬다). `tests/wiki`는 창 높이를 통째로 줄여(둘이 같이 주는 아이폰 흉내) 본다.
**33-p.** **바닥 칸을 누르면 아이폰이 화면 전체를 끌어올렸다가 되돌린다** — 실기기 기록(2026-10-04): 누르고 77ms에 visualViewport가 873→487로
줄면서 **offsetTop 299**(scrollY·main.scrollTop은 0 — 앱이 아니라 아이폰이 민다) → 92ms 뿌리가 487로 → 108ms offsetTop 0. 초점 순간 한 프레임
`opacity: 0`은 **안 막았다**. 누르기 전에 뿌리를 미리 줄여도(칸 329px — 이미 키보드 위) **똑같이 299px** 옮겼다 — 칸 때문이 아니라 아이폰이 키보드 때
보이는 창을 늘 옮긴다. 고친 것: `App.jsx`가 visualViewport `scroll`·`resize` 안에서 뿌리를 `top: offsetTop`(relative)만큼 같이 내린다 — 같은 이벤트라
눈에는 안 움직인다(transform 금지 · 손가락 확대 중엔 0). 그 사이 window `scroll`만 따로 오는 프레임도 있어 그것도 듣는다. 버린 길: touchstart에서 뿌리 줄이기는 칸이 손가락 아래에서 옮겨가 **키보드가 아예 안 떴다**(7aab0a6).
**33-q.** **고치기 칸(`.wiki-draft`)에 음수 바깥 여백을 주지 않는다** — 글이 안 움직여 보이게 `margin: -2px -6px` · `width: calc(100% + 12px)`를 줬더니
더다붓 머리에서 제목 칸 아래가 글 칸 위를 덮었고(위아래 -2px끼리 맞닿음), 칸이 블록·팀 카드 밖으로 나가 가로를 자르는 판에서 잘렸다(2026-10-04).
칸은 바깥 여백 0 · 너비 100% · 테두리는 `inset` 그림자(자르는 조상에 안 잘린다) · 제목 칸과 글 칸 사이는 부모가 띄운다. `tests/wiki`가 겹침·넘침을 잰다.
**33-r.** **댓글의 '@이름'은 그 말을 들은 사람이지 주어가 아니다** — '@정민경 장제훈 (4주차/6주차) 완료'(재훈이 씀)를 모델이 '정민경은 장제훈과 …'으로 옮겼다(2026-10-04).
댓글은 위키·다붓이 모두 `commentLine`(쓴 사람 · 부른 사람 · 답글이면 누구 댓글에)으로 넘긴다. 다붓이 뜻 찾기 댓글 조각은 `comment_id`로 다시 읽는다(`commentLinesFor`) — 조각 본문만 넘기면 같은 착각을 한다.
**33-s.** **팀 몫에서 일반 직함(순장·총무·회계·리더순장)을 빼는 규칙은 임원진 장에 거꾸로 걸린다** — 찬양팀 장에 '순장 · 찬양팀장'이 서서 일반 직함을 뺐더니 임원진 장이 비었다.
`teamPart`는 팀마다 다르다: 보통 팀은 그 팀 몫만('찬양팀장' → '팀장') · 임원진은 임원 직함이 곧 몫(순장·다른 팀 몫은 뺀다) · 교역자는 전도사. 다붓이 팀 줄도 같은 함수를 쓴다.
**33-t.** **윈도 셸에서 JS·마크다운 고치기** — Bash 히어독(`<<'EOF'`)·`node -e` 안의 역슬래시가 벗겨진다(`/\\/g` → 깨진 정규식 · `'\n'` → 실제 줄바꿈) · 레포 파일은 CRLF라 `'…\n  ]);'` 같은 줄 걸친 찾기가 안 맞는다.
고칠 스크립트는 Write로 파일에 쓰고, 읽을 때 `\r\n`→`\n`으로 바꿔 찾고 쓸 때 되돌린다. 병렬 갈래가 `tests/logcheck.mjs` 끝에 블록을 덧붙이면 cherry-pick 때 충돌한다 —
두 블록을 다 살리고 닫는 `}`를 하나 더한 뒤 반드시 돌려 본다. worktree에 원본 `node_modules` junction을 걸면 지울 때 원본까지 지운다 — 지우기 전에 `cmd /c rmdir`로 연결만 끊는다.
**33-u.** **sticky의 조상에 `overflow-x: hidden`을 두지 않는다 — `clip`을 쓴다** — 한쪽만 hidden이어도 다른 쪽이 `auto`로 바뀌어 그 판이 스크롤 통이 된다.
폰 위키 판(`.wiki-mobile`)이 넘김 애니메이션 때문에 `overflow-x-hidden`이었더니, 물어보기 칸의 `sticky bottom-0`이 실제로 스크롤되는 main이 아니라 이 판(스크롤 안 됨)에 붙어
대화가 길 때 키보드를 열면 칸이 화면 밖으로 잘렸다(사용자 지적 2026-10-05 · 대화가 짧으면 티가 안 났다). `overflow-x-clip`은 스크롤 통을 만들지 않는다. `tests/wiki`가 판의 `overflowY`와 칸 위치를 잰다.
**33-v-a.** **폰 업무 창은 위끝도 뿌리를 따라간다(`top-[var(--vv-top,0px)]`)** — 높이만 `--app-vh`이고 `top-0`이면, 아이폰이 키보드를 올리며 보이는 창을
아래로 옮긴 채 둘 때(`visualViewport.offsetTop` > 0 · 뿌리는 `--vv-top`만큼 내려간다) 창만 레이아웃 뷰포트 꼭대기에 남아 머리줄이 화면 위로 잘리고
바닥 줄 아래로 뒤 화면이 비친다(사용자 신고 2026-12-05 — 대시보드에서 연 업무의 수정 화면). 다른 시트(events·handover·opsDesk …)는 처음부터 이 줄이었다.
키보드는 헤드리스에서 못 띄운다 — 검사는 소스 단정(logcheck '같은 높이·같은 위끝'). 넓은 창(태블릿 딤 `inset-0`)은 그대로 두었다 — 같은 신고가 오면 같은 줄을 더한다.

**33-v.** **넓은 업무 창(태블릿)도 높이를 보이는 창(`--app-vh`)에 맞춘다** — 아이패드는 키보드가 레이아웃 뷰포트(innerHeight)를 줄이지 않아 `fixed inset-0`·`85dvh` 창의 아래(댓글 칸)가 키보드 밑에 남았다
(사용자 지적 2026-10-05 · 폰 창은 2026-09-22에 같은 길로 고쳤다). 딤은 `inset-0`을 그대로 두고 `h-[var(--app-vh)]`을 더한다(top·bottom·height가 다 있으면 height가 이긴다 —
여러 검사가 `.fixed.inset-0.z-50`으로 업무 창을 찾는다). 창은 `min(85dvh, --app-vh - 2rem)`. **`duration-150`은 전환 대상이 기본 `all`이라 높이도 0.15초에 걸쳐 바뀐다** —
검사는 바꾼 직후가 아니라 0.45초 뒤에 잰다(바로 재면 옛 높이가 나와 원인을 한참 헤맸다). `tests/modalclose`가 visualViewport 높이만 700으로 흉내 내 잰다.
**33-w.** **빈 칸이 있는 열을 내림차순 `limit(1)`로 '마지막 때'를 읽으면 빈 칸이 먼저 온다** — Postgres는 `desc`에서 NULL이 맨 앞이다(NULLS FIRST).
답 캐시 도장(`_wikiAsk.dataStamp`)에 배운 것의 `decided_at`(대기 중이면 비었다)을 그대로 더했으면 늘 null이 나와 '데이터가 안 바뀜'으로 읽혔을 것이다
(20차 ⑧ · 0098). 승인된 것만(`eq('status','approved')`) 몇 줄 받아 빈 값을 걸러 고른다. 다른 도장 열(updated_at · edited_at · created_at)은 `not null`이라 괜찮다.
가짜 DB(`tests/logcheck-wiki` 20차 ⑧)의 `update`는 표의 행을 그대로 고치므로, 같은 행 객체를 여러 가짜 DB에 넣으면 앞 검사가 닫은(resolved_at) 행이 뒤 검사로 샌다 — 표마다 복사본(`{ ...row }`)을 넣는다.
**33-x.** **다붓이가 받아친 말(2026-10-17 '다붓이 말투')은 `answered`로 저장되지만 👎 하나로 열린 질문이 된다** — `openGroups`는 '몰랐거나 👎'를 연다.
그래서 `answer.talk`를 달고 `faq.openGroups` · `reaskTodo`가 따로 뺀다(아침 고리가 다시 물어 받아친 말이면 cause `talk`로 닫는다). 새 받아치는 갈래를 붙일 때도 `talk: true`를 달 것 —
안 달면 같은 말 기억(`dabooti.jsx` memoPut)이 앞 대화가 다른 답을 다시 쓰고, '학습하지 마'는 두 번째부터 서버에 안 가 앞 질문을 못 뺀다.
**33-y.** **`dabooti_questions`의 '사람이 물은 행'을 `via !== 'nightly'`로 가르면 아침 미리 답하기(warm · 0115) 행이 물음으로 섞인다** — 물은 횟수가 늘고(자주 묻는 질문 n),
열린 물음보다 늦은 warm 행이 마지막 물음 자리를 차지해 아침 고리·열린 질문에서 빠지고, 짝(`pairFrom`)은 늦은 warm 행에 가려 못 찾음 근거를 잃는다. 물음은 `wikiCore.isAskRow` 한 벌로 가른다.
같은 묶음에서 캐시를 **날을 넘겨** 쓰게 되면서(v5 2묶음) 날에 기대는 답('다음 월례회는 10월 11일')은 데이터가 그대로여도 틀린다 — `crossDayOk`가 그날만 쓰게 한다. 지운 표시(휴지통)는 `updated_at`을 안 밀어 도장에 안 남으니 꺼낼 때 `liveCited`로 본다.

### 폰 키보드 · 업무 창 뒤로가기 (2026-10-14 반응형 점검)

47-a. **커서 띠는 보이는 창만이 아니라 칸이 든 스크롤 통으로도 잘린다**(`App.jsx` `caretGap`) — 업무 창 댓글 목록은 아래에 댓글 입력 칸(`.cmt-input`)이 붙은 통이라
    창 바닥보다 먼저 잘린다. 창(visualViewport)과 `data-kb-bar`만 빼서 재던 때는 답글 칸이 그 입력 칸 뒤에 20px만 남은 채 '보인다'로 셌고, 취소·답글 버튼이 끝내 안 보였다
    (키보드 흉내 · SE·아이폰16·아이패드 미니). 고친 것 셋: ① 커서에서 위로 올라가며 `overflow-y: auto|scroll` 통의 위·아래끝으로 띠를 자른다 ② 칸이 `data-kb-keep` 안이면
    그 묶음(아래끝은 안의 `data-kb-keep-end`, 없으면 묶음 자체)까지 같이 보이게 — **자리가 있을 때만**(`utils.keepShift`: 통째로 들어가면 통째로 · 커서 줄부터 아래끝까지 들어가면 아래끝까지 ·
    아니면 커서만. 긴 노트 가운데를 쓰는 중에 저장 버튼을 보려고 화면을 끌지 않는다) ③ SE 폭은 그래도 자리가 없다(목록 통 91px < 답글 칸+버튼 97px) — 키보드가 떠 있는 동안 목록 안에서
    글을 쓰면 아래 댓글 입력 칸을 비킨다(`index.css` `html[data-kb] :has(> [data-cmt-box] :focus) > .cmt-input`). 글을 쓰는 동안(selectionchange)도 키보드가 올라올 때와 같은
    프레임 따라가기(비율 0.34 · 움직임 줄이기면 1)다 — `scrollIntoView`·`behavior: 'smooth'`는 여러 번 부르는 따라가기와 서로 민다(`tests/logcheck` 단정). 답글 칸이 **열릴 때**만은
    키보드가 없으니 `scrollIntoView({ block: 'nearest', behavior: 'smooth' })` 한 번(`comments.jsx` `revealReply` · 키보드가 떠 있으면 따라가기에 맡긴다).
    `data-kb-keep`을 단 자리: 답글 칸 · 예배 노트 · 출석 메모 · 묵상(제목·글) · 소모임 일정 만들기 · 명단 사람 폼. 새 입력 묶음도 이 속성만 달면 된다. SE의 묵상 **제목**은 저장 줄이
    319px 아래라 자리가 없어 커서만 지킨다(③ 갈래 — 일부러).
47-b. **본문 편집기의 @멘션 목록도 `useAnchoredPos`로 선다**(`MarkdownEditor.jsx`) — 예전에는 늘 `top: 커서 + 4`라 키보드가 떠 있으면 목록이 키보드 밑으로 들어갔다(업무 본문 · 예배 노트 · 묵상).
    앵커는 `{ getBoundingClientRect }` 가짜 상자로 **그때그때** `view.coordsAtPos(mention.to)`를 잰다 — 훅의 rAF 고리가 매 프레임 보니 키보드가 올라오거나 통이 굴러도 따라온다.
    그 상자는 **렌더에서 바로 든 ref**(`mentionNow`)를 읽는다 — `mentionRef`는 효과에서 옮겨져서 목록이 처음 서는 레이아웃 효과에서는 아직 null이라 한 프레임 (0,0)에 그려진다.
    목록은 포털이 아니라 제자리 `position: fixed` 그대로다(예전과 같다 · `.max-h-48`은 검사가 찾는 클래스).
47-c. **앱 안에서 연 업무 창은 history에 한 자리를 남긴다**(`App.jsx` `openTaskModal`·`closeTaskModal`·`onPop`) — 폰 뒤로가기가 창을 닫게. 지키는 것:
    ① 닫힌 창을 열 때만 한 번(`pushState({ taskModal: 1 })` — 창 안에서 다른 업무로 넘어가는 것은 그 자리를 그대로 쓴다) · 창이 열린 동안 주소를 고쳐 쓰는 replaceState는 그 표시를 지킨다
    ② 뒤로가기로 t가 없어지면 **창만 닫고** 화면은 열기 전 화면으로(`menuBeforeRef` — 검색·알림은 창과 함께 화면도 옮긴다. 주소의 p만 읽으면 내 업무·예배 같은 전역 화면이 대시보드로 튄다)
    ③ ✕·닫기·딤·Esc·삭제는 그 자리를 `history.back()`으로 **걷는다** — 그냥 닫으면 걷히지 않은 자리가 남아 다음 뒤로가기 한 번이 헛돈다. back의 popstate는 이미 닫았으니 주소만 맞추고
    (`pendingBackRef`), 그동안 동기화 effect는 주소를 쓰지 않는다(떠날 자리를 고치면 앞으로 가기 자리가 망가진다). popstate가 1초 안에 안 오면 스스로 푼다
    ④ 딥링크·공유 주소로 들어온 창은 남기지 않는다(`{ history: false }` — 뒤로가기는 들어오기 전 페이지로) ⑤ **새 업무 폼(id 없음)도 남기지 않는다** — 뒤로가기는 묻지 않고 닫아 적던 것이 사라진다(✕·닫기는 묻는다).
    본문 링크로 건너뛰기(pushNextUrlRef)는 그대로다. history API는 popstate를 다시 일으키지 않으니 고리가 없다. 검사 `tests/modalclose`(앞으로 가기·다시 열기·딥링크까지) · `tests/logcheck` 배선.
    **검사에서 '닫기' 직후 `Page.navigate`를 부르면** back이 아직 안 끝났을 수 있다 — 새 검사는 닫은 뒤 한 박자(400ms쯤) 기다리고 부른다.
47-d. **업무 창을 닫으면 연 것(보드 카드·버튼)으로 초점이 돌아가고, 보기 화면의 Esc는 창을 닫는다**(`modals.jsx`) — 연 것은 첫 렌더의 `document.activeElement`
    (보드 카드는 dnd-kit이 tabIndex 0을 준다). 글 칸(검색 칸)에는 돌리지 않는다(폰에서 키보드가 다시 올라온다) · 닫는 사이 초점이 다른 데로 갔으면 그대로.
    Esc는 수정 화면·새 업무 폼에서는 닫지 않고 글 칸 안의 Esc(답글 닫기·멘션 목록)도 건드리지 않는다. **떠 있는 판(팝오버·확인)이 있으면 그 판만** — 그 판들은 body 포털이고 저마다
    document에서 Esc를 들으며 preventDefault를 안 한다. 그래서 누른 순간(window capture — 판이 닫히기 전)에 `#root` 밖에 그려진 body 자식이 있는지 본다.
    포털이 아닌 판(창 안 absolute)이 생기면 이 판정에 안 걸린다 — 새 판은 HANDOFF §8대로 포털로.

### 반응형 점검 후속 — 좁은 폭에서 밟은 것 (2026-10-14)

49-a. **열 틀 없는 `grid`는 열이 내용의 최소 폭만큼 커진다** — 다붓이 대화(`dabooti.jsx AskPanel`)가 `grid gap-3`·`grid-cols-[34px_1fr]`이라 띄어쓰기 없는 긴 낱말·주소 하나가
열을 밀어 질문·답 말풍선이 둘 다 화면 밖으로 나갔다(`1fr`도 최소가 `auto`다). 열은 `minmax(0,1fr)`로 두고, 말풍선 글은 `[overflow-wrap:anywhere]`(break-words는 최소 폭을
줄이지 못한다 — 몸 전체가 `word-break: keep-all`이라 한글 덩어리도 한 낱말이다). 둘 중 하나만 있어도 막히는 겹친 방어다(`tests/wiki` 폰 라이트).
49-b. **반투명 칸 위의 안내 글자는 faint가 아니라 muted** — 데스크톱 상단 검색 칸은 머리 그라데이션 위 `bg-surface/60`이라 faint가 라이트 2.5:1 · 다크 3.3:1이었다.
`SearchHint`에 `tone`을 두고 상단 칸만 `text-fg-muted`(라이트 5.3 · 다크 5.9). 폰 검색 판·성경 검색 칸은 단단한 surface라 그대로 faint(`tests/navsmoke`).
대비를 잴 때 `bg-surface/60`의 계산값은 `oklab(… / 0.6)` 꼴로 온다 — 숫자를 뽑아 rgb로 읽으면 엉뚱한 값(1.09:1)이 나온다. 1px 캔버스에 바탕 → 칸 색을 겹쳐 칠해 읽는다.
49-c. **업무 보기의 본문 통 `min-h-[120px]`은 본문이 있을 때만** — 빈 본문에도 자리를 잡아 칸과 '첨부 파일' 사이에 120~200px 빈 띠가 남았다. 수정 화면(편집기)은 그대로(`tests/modalclose` ①).
49-d. **미리보기 넘김 필(`1 / N`)은 사진 칸 위에 떠 있다** — 사진이 칸 높이를 꽉 채우면(가로로 긴 사진 · 1440×900) 필이 아래 끝을 덮었다. 넘길 수 있을 때(`canNav`)만 칸 아래를
`pb-14`로 비운다 — 사진 칸(`boxSize`)이 그만큼 줄어 맞춤 배율이 따라온다. `md:p-4`가 뒤에 오므로 `md:pb-14`도 같이 준다(`tests/modalclose` ②).
49-e. **가로 스크롤 통(`overflow-x-auto`) 안의 그림자는 잘린다** — 세로도 `auto`가 되어 통 가장자리에서 잘린다. 폰 보드 상태 칩의 `shadow-soft`가 둥근 칩 뒤 네모난 회색 조각으로 보였다.
칩에는 그림자를 두지 않는다(고른 칩은 accent 테두리 · `tests/drag`).
49-f. **알림 판은 좁은 폰(640 미만)에서 화면 폭 - 32px · 좌우 16px** — 320px 판을 종 오른쪽 끝에 맞추면 왼쪽 8~9px · 오른쪽 24~47px로 어긋났다. `usePopover`는 폭을 인라인 `width`로
박으므로 판 클래스는 **`max-sm:w-[calc(100vw-2rem)]!`**(tailwind v4의 `!` — 스타일시트의 important가 인라인 값을 이긴다)로 주고, `measure: true`로 그 실제 폭을 재서 가두며
`gap: 16`이 거터다. 종은 클라우드에서만 서서 `tests/navsmoke`가 앱과 같은 react로 직접 그려 잰다(SE 375 · 폴드 겉화면 344 · 데스크톱 1440은 320 그대로).
49-g. **브랜드 아이콘을 글자 하나 색(`#191919`)만으로 그리지 않는다** — 카카오 말풍선이 다크 판에 묻혔다. 노란 칸(`#FEE500`) 위 검은 말풍선으로 두 테마 같은 모양.
연결된 계정은 클라우드에서만 서서 `tests/handoff`가 소스로 본다('연결됨'은 상태 배지 한 벌 10.5px 굵게).
51-a. **데스크톱 상단 바 오른쪽 묶음은 `flex-1 min-w-0`이라 넘치면 메뉴 위로 겹쳐 그려진다**(자리를 달라고 밀지 않는다) — 768~1023에서 다붓이 알약(151px)과
46px로 눌린 찾기 칸이 '전체 일정'을 덮었다. 이 폭에서는 알약 → 폰과 같은 얼굴 버튼(`DaboutiFace`) · 찾기 칸 → 돋보기(`SearchBox variant="icon"` — 폰과 같은
판이 위에서 열린다) · 사이 간격 `gap-3`·`gap-1.5`(1024부터 `gap-5`·`gap-2` 그대로). 갈래는 `useIsNarrowDesk`로 **한쪽만 마운트**한다(§6-3 — 칸과 버튼을
CSS로 같이 두면 숨은 칸이 검색 입구로 둘 잡힌다 · `tests/onebar` 820). 게스트는 실행 취소·다시 실행(56px)이 더 서서 클라우드(알림 종)보다 오른쪽 묶음이
넓다 — 768 게스트가 가장 빠듯하다(`tests/navsmoke` 768·820·1023·1024 × 두 테마 · 버튼마다 elementFromPoint).
51-b. **폰 상단바 리더 프로젝트 표시는 칩이 아니라 제목 앞 자물쇠**(`leaderOnly.LeaderTitleLock`) — '리더만' 칩(약 60px)이 제목 자리를 먹어 344px에서
'더다…'까지 잘렸다. 자물쇠는 이름 바꾸기 버튼 **밖**의 형제 버튼이다(버튼 안에 버튼을 두지 않는다 — 제목·연필은 그대로 이름 바꾸기). 누르면 프로젝트 머리
자물쇠와 같은 팝오버(`useLeaderSwitch` 한 벌)이고 저장도 한 벌(`useSetVisibility` — 프로젝트 머리와 같이 쓴다 · 바꿀 수 없는 사람이면 누르지 않는 표시만).
누름 자리는 36px 높이 · 왼쪽은 `-ml-1.5`로 바 여백에 내밀어 자물쇠 획이 바 왼쪽 14px에 맞는다(`tests/three`).


### 반응형 점검 후속 C3 — 폰 '⋯' 메뉴 · 모임 머리줄 · 넓은 화면 사람 칸 (2026-10-14)

52-a. **떠 있는 메뉴 안에 `ConfirmPopover`를 넣지 마세요** — 메뉴(usePopover)의 바깥 누름 판정은 mousedown이고 확인 판은 body 포털이라, 확인 판의 '삭제'를
    누르는 mousedown에서 메뉴가 먼저 닫혀 확인 판째 사라지고 click이 허공에 떨어진다. 폰 가입자 줄 '⋯'(`membersView` `MemberMenu`)은 메뉴를 닫고
    **같은 '⋯'에 걸린 ConfirmPopover를 밖에서 연다**(`open` + `onOpenChange` · 열리면 첫 버튼 '취소'로 초점 · 닫히면 '⋯'로). 메뉴 초점: 열리면 첫 줄 ·
    ↑↓·Home·End · Esc는 useDismiss가 닫고 onKeyDown이 '⋯'로 초점을 돌린다(판이 사라지면 초점이 body로 떨어진다) · Tab은 닫고 '⋯'로. 첫 줄 초점은 rAF
    뒤에 준다(판이 그려지기 전이면 없다) — 손가락으로 연 사람에게는 `focus-visible`이 안 걸려 테두리가 서지 않는다(`tests/roster`).
52-b. **[글 + 숫자 + 버튼]을 한 `flex-wrap` 줄의 형제로 두면 좁은 폭에서 버튼만 다음 줄 왼쪽에 떨어진다** — 소모임 일정 카드 머리. 접히는 것은
    왼쪽 칸(날짜 nowrap + 제목) 하나로 묶고 인원·휴지통은 그 밖의 shrink-0 형제로(바깥 줄 `items-baseline` — 접힌 칸의 기준선은 첫 줄이라 인원이
    날짜 줄에 선다). 글자 없는 아이콘 버튼은 baseline이 아래 끝이라 `self-start -my-[3px]`로 날짜 줄 가운데에 맞췄다(실측 차 0.2px · `tests/groups` ⑦).
52-c. **명단을 기다리는 동안 이름을 숨기는 자리는 종이(48-a)만이 아니다** — 같은 상세의 담당자 탭(얼굴도 — 명단이 오면 글자 원이 사진으로 바뀐다) ·
    찬양 탭 '찬양 인도' · 광고 탭과 종이의 '다음 주 예배 위원' 글(본명으로 바뀐다) · 넘기면서 보기(찬양 인도·섬기는 이들·다음 주 예배 위원)가 모두
    `rosterReady`를 받아 글자만 `visibility: hidden`(`worshipDetail` HELD · `worshipStory` namesReady). 넘기면서 보기는 모든 장이 DOM에 있고 안 보이는 장은
    `invisible`이라 계산값으로는 못 가른다 — 검사는 **인라인** `style.visibility`를 본다(`tests/worship`).
52-d. **`repeat(auto-fill, minmax(A, B))`의 칸 수는 최대(B)가 정해져 있으면 B로 센다** — 그래서 칸은 늘 B 폭이고 남는 자리는 줄 끝에 남는다(A는 통이
    B보다 좁을 때만 쓰인다). 순 편성·소모임 구성원 칸(`groupsParts.PEOPLE_GRID`)은 1024부터 `minmax(min(100%,240px),260px)`, 그 밑은 예전
    `minmax(min(100%,17rem),1fr)` 그대로(폰은 한 칸이 통 폭). **화면 폭에는 max-w를 걸지 않는다**(2026-09-01 사용자 결정 · `tests/groups`가 구역 폭도 본다).
52-e. **동그라미 뼈는 `rounded-full!`** — 48-b의 남은 두 자리(예배 목록 거르기 칩 셋 · 공유 피드 사람 칩)를 고쳤고, `tests/handoff`가 소스에서
    `<Skeleton … rounded-full>`(느낌표 없이)을 찾으면 깨진다. `rounded-[Npx]` 뼈(9-bw의 여섯 곳)는 바꾸면 모양이 바뀌어 그대로다.

### 그래프 · 연결 지도 · 보드 칸 (2026-10-14 · 반응형 점검 후속 · 시안 'Graph'·'NetMap'·'Board')

**50-a.** **힘 배치의 밀어내기는 점과 점 사이다 — 모양을 모른다.** 그래프 알약(글자 폭 120~210px)이 서로 덮고, 지도 사람의 이름이 아래 사람 얼굴 밑에 깔렸다(실측 폰 6~7쌍).
노드에 `box: [반폭, 반높이]`를 주면 `forceStep`이 상자끼리 밀어낸다(`collide` — 다음 자리를 보고 **속도로** 민다 · 자리를 바로 옮기면 다음 스텝이 도로 밀어 넣어 떤다).
충돌은 alpha로 줄이지 않으므로 식은 뒤에도 풀린다 — `useForceGraph`는 민 양이 `PUSH_MIN`을 넘는 동안 루프를 잇는다(alpha만 보고 멈추면 반쯤 겹친 채 굳는다).
**덜 겹친 축으로만 밀면 꽉 찬 한 줄이 굳는다** — 가운데 사람이 위아래에서 같이 밀려 지도 사람 14쌍이 그대로 멈췄다. 위아래로 밀 때 옆으로 ¼ 비껴 옆 줄로 빠질 길을 연다(벽에 막힌 쪽은 안 민다).
그릴 때의 안전망 `spreadBoxes`는 **1px 미만 겹침을 겹침으로 안 본다** — 시뮬이 남긴 0.1px 겹침을 밀기 시작하면 한 줄이 통째로 밀려 아래 경계를 넘고, 되밀기가 판 전체를 다시 세워 사람이 50px씩 튀었다.
**50-b.** **그래프 뷰는 자리를 먼저 짠다**(`depGraphLayout`) — 높이 고정 힘 배치는 자리가 모자라면 판 위아래 벽에 눌려 알약이 줄지어 붙었다(25건 · 폰 21쌍 겹침). 폭이 깊이 열을 받으면 가로 흐름
(열 간격이 알약보다 좁으면 s줄 톱니 · 셋까지 · 같은 열 안 자리는 앞 업무의 띠를 물려받는다), 안 받으면 세로 흐름(깊이 = 줄 · 나란히 들어가면 한 줄에, 깊이마다 오른쪽으로 비껴 내려가 왼쪽이 먼저 읽힌다 ·
안 들어가면 왼쪽→오른쪽 길에 하나씩 — 시안의 두 갈래). 판 높이는 짠 높이(폰 최소 360 · 넓은 판 440) · 알약 width = 잰 글자 폭이라 짠 자리와 그린 크기가 어긋나지 않는다 · 선 길이 = 두 앵커 사이 거리.
**예전 고정 열·행 배치로 돌아가지 말 것**(선이 없으면 0열에 세로로만 쌓였다 — 선 없는 업무는 격자로 편다). 짠 자리와 상자 충돌은 서로의 안전망이다 — 되돌리기 검사는 **둘 다** 되돌려야 실패한다(`tests/dashfix`).
**50-c.** **이미 그려진 노드를 다시 짤 때 '미리 돌리기'를 하면 툭 튄다** — 미리 돌리기(SETTLE)는 첫 페인트 전의 폭발을 감추려는 것인데, 업무가 늘거나 폭·높이가 바뀌어 다시 짤 때도 돌렸더니
노드가 한 프레임에 39px 옮겨 앉았다. 기억한 자리가 있으면(`resumed`) 미리 돌리지 않고 `ALPHA_RESUME`으로 보이는 채 미끄러진다(실측 프레임당 4px) · 판 높이도 `height .42s` quint로 · 움직임 줄이기면 즉시(동기 수렴 · 전이 없음).
**50-d.** **보드 가로 넘김의 옅은 끝은 넘칠 때만 마스크를 건다** — 마스크는 늘 걸어 두면(불투명 100%여도) 합성 층이 하나 더 생긴다. `over`(scrollWidth > clientWidth)일 때만 `.x-fade-edge`,
오른쪽에 더 있을 때만 `data-fade-r`(옅음 32px) — 옅음의 폭은 `@property --x-fade`라 끝까지 넘기면 같은 곡선으로 걷힌다. 칸 최소 180px(`md:`)이라 아이패드 세로 820부터 네 칸이 다 들어온다(210이던 때는 '완료'가 잘렸다).

### UX 다듬기 α (2026-10-15)

**54-a.** **토스트 자리는 둘이다**(`Toast.jsx`) — 동작 토스트(되돌리기·열기) 하나와 그냥 토스트 하나. 한 자리이던 때는 '되돌리기'가 떠 있는 동안 저장 실패·다른 안내가 오면
되돌리기가 그 자리에서 사라졌다. 그냥 토스트는 동작 토스트 **위에** 선다(묶음 아래끝이 그대로라 누르려던 버튼이 안 움직인다). 동작 토스트끼리는 여전히 새것이 옛것을 갈아 낀다 —
업무를 지운 직후 새 알림 토스트('열기')가 오면 되돌리기는 사라지고, 붙든 삭제는 제 시간에 나간다(알림 종에 줄은 남는다).
**54-b.** **지운 업무는 토스트 동안 서버에 보내지 않고 붙든다**(`services/optimistic.js` `createDeleteHold` · `controllers.handleDeleteTask`) — 붙든 동안 서버에는 그 카드가 그대로라
실시간 카드 1건(SYNC_TASK)·전체 재조회(LOAD_STATE)가 **그 업무를 되살린다.** 스토어를 구독해 다시 들어오면 같은 흐름에서 DELETE_TASK로 뺀다(스토어 알림은 차례로 불리고 리액트는 그 뒤에
그려서 되살아난 모습이 안 보인다 · 구독은 붙든 것이 있을 때만). 되돌리면 놓기만 하고 그 카드를 한 번 다시 읽는다(붙든 동안 버린 남의 변경). pagehide면 붙든 것을 바로 보낸다.
붙드는 시간은 동작 토스트 시간 + 300ms(`HOLD_MS_ACTION` — 버튼을 누를 수 있는 동안은 안 보낸다). 확인 팝오버(§8 `ConfirmPopover`)는 그대로 둔다. 게스트는 서버가 없어 되살리기만 한다.
먼저 그린 쓰기의 실패 되돌리기(`rollbackPatch`)는 **내가 바꾼 칸만, 지금 값이 내가 쓴 값과 같을 때만** — 그 사이 남·나의 다음 저장이 덮었으면 그대로 둔다. 업무 저장에서 되돌리는 칸은
상태·자리뿐이다(제목·본문은 창의 초안·같이 쓰기 문서가 원본이라 스토어만 돌리면 칸과 어긋난다). 카드 쓰기 뒤의 활동·알림이 실패한 것은 되돌리지 않는다(`cardOk`).
**54-c.** **쓰던 댓글·답글은 모듈 표에 둔다**(`comments.jsx` `drafts` · 업무 id 열쇠) — 댓글 입력 칸은 댓글 탭에만 서서 탭을 옮기면 내려가고, 답글 초안은 목록의 state였다.
브라우저 저장소에는 두지 않는다(며칠 뒤에 열린 창에 남아 있으면 그게 더 놀랍다). 등록하면 지운다. 목록·입력 칸은 업무마다 `key`로 새로 선다(다른 업무로 넘어가도 따라가지 않게).
자라는 칸(`useAutoGrow`)은 다시 잴 때 칸을 잠깐 'auto'로 줄이는데, 그 순간 든 통이 짧아져 바닥에서 읽던 자리가 끌려 올라간다 — 든 통(`.overflow-y-auto`)의 scrollTop을 지켜 둔다.
칸의 `transition-all`은 걷었다(높이까지 전이되면 재는 값이 흔들린다 · 테두리·그림자만).
**54-d.** **알림·검색 → 업무 창의 '어느 댓글로'는 App을 거치지 않는다**(`modals/taskFocus.js`) — 그 길은 업무 하나만 넘긴다. 열기 **직전에** `setTaskFocus`로 적고 창이 렌더에서
`peekTaskFocus`로 읽는다(StrictMode가 초기값 함수를 두 번 부르므로 읽기는 순수 · 지우기는 효과에서 · 5초 지난 것은 버린다). 창 안에서 다른 업무로 넘어가도 다시 읽는다.
굴리기는 댓글 칸의 '바닥에 붙이기' 레이아웃 효과보다 **뒤에** 선언한다 — 같은 커밋에서 바닥으로 내린 뒤 그 댓글로 오고, 바닥 붙이기(`cmtPin`)를 푼다. 클라우드는 댓글이 창을 연 뒤에 오므로(§6-20)
댓글 목록이 바뀔 때마다 다시 찾는다(한 번 굴렸으면 그만). 그 댓글이 '이전 댓글 N개 더 보기' 안이면 렌더에서 바로 편다(효과로 펴면 그 커밋에 아직 없어 못 찾는다).
멘션 알림은 본문 멘션일 수도 있어서 미리보기(댓글 앞 80자)로 댓글을 찾았을 때만 댓글로 간다. 창은 열릴 때 `noteTaskOpen` — 알림 종이 그 업무의 안 읽은 알림을 한 번의 update로 읽음으로 하고,
그 업무에 새 알림이 오면 토스트 없이 읽음으로 둔다.
**54-e.** **검사에서 `import('/src/…')`로 앱 모듈을 부르면 HMR 뒤에는 다른 사본이다** — 앱은 고친 모듈을 `?t=` 붙은 주소로 다시 받는다. 검사 도중 파일을 되돌려 보는(§3-5) 동안
`import('/src/components/Toast.jsx').showToast`는 마운트되지 않은 사본이라 토스트가 안 떠서, 되돌리기 검사가 엉뚱한 까닭으로 깨졌다. 토스트는 앱 화면으로 띄운다(새 업무 폼을 제목 없이 `만들기`).
또 **적힌 새 업무 폼을 연 채 다음 `Page.navigate`를 부르면** '떠나기 전 확인'(beforeunload)에 걸려 응답이 영영 안 온다 — 못 만들었으면 '무시하고 닫기'로 닫고 넘어간다.

### UX 다듬기 γ (2026-10-15)

**56-a.** **Vercel 함수는 버퍼로 보낸 응답 몸통이 4.5MB를 넘으면 끊는다 — 흘려보내면 그 한도가 없다**(요청 쪽 4.5MB는 29-n). `/api/drive-file`이 드라이브 파일을 `arrayBuffer()`로 통째로 받아
`res.send(buf)`로 보내서 7MB 첨부가 미리보기에서 실패했다. 지금은 `Readable.fromWeb(r.body)` → 바이트 세기(Transform) → `res`를 `pipeline`으로 잇는다. 25MB 상한은 두 번 본다 —
머리줄 `content-length`로 먼저(413 · 압축돼 왔으면 실제보다 작으니 아래 한계일 뿐) · 흘리면서 센 바이트로 끝까지(이미 200이 나갔으므로 413은 못 주고 끊는다).
**흘리는 도중 실패하면 `res.status(502).json()`을 다시 쓰지 않는다**(`headersSent`) · `Content-Length`는 압축 안 된 응답에만 싣는다(fetch가 풀어서 주므로 길이가 안 맞는다).
`tests/drivesync`가 소스 글자가 아니라 **핸들러를 노드에서 직접 돌린다**(인증 머리만 가짜 · 가짜 드라이브 6MB → 여러 번 나눠 쓰고 send 없음).

**56-b.** **업무 창 밖·보기 화면에 파일을 놓으면 브라우저가 그 파일로 이동한다**(창과 쓰던 글이 통째로 사라진다). dragover/drop을 막는 자리는 점선 칸뿐이었다.
`attachments.useWindowFileDrop` — 첨부 칸이 떠 있는 동안 window에서 파일 끌기(`types`에 `'Files'`)만 받는다. 수정은 어디에 놓든 첨부로 · 보기는 `dropEffect = 'none'`으로 막기만.
**이미 누가 받은 놓기(`defaultPrevented`)는 건드리지 않는다** — 본문 편집기가 사진을 본문으로 받은 것(MarkdownEditor `handleDrop`)과 점선 칸 자신의 onDrop(React 루트가 window보다 먼저 받는다).
안 보면 같은 파일이 두 번 올라간다. 끄는 동안 점선 칸 켜기는 dragleave를 믿지 않고(자식 사이를 지날 때도 온다) dragover가 끊기고 150ms 뒤에 끈다.
보기 화면은 첨부가 없으면 `return null`이라 **훅을 그 위에서 건다**(빈 목록이어도 막아야 한다).

**56-c.** **사진 미리보기를 확대하면 큰 그림으로 바꿔 끼우되 층 크기(natural)는 첫 그림의 것을 쓴다.** 첫 화면은 lh3 `=s1600`인데 배율은 3배까지라 글자가 뭉갰다. 배율이 처음 1을 넘을 때
`=s2560`(올릴 때 줄이는 크기 · `image.FILE_MAX_DIM` — 그 위는 원본에도 없다)을 `new Image()`로 받아 두고, 다 받으면 같은 층에 `absolute inset-0 object-contain`으로 겹친다.
`SmartImage`의 src를 갈면 뼈대가 다시 서고 `onReady`가 natural을 새 값으로 바꿔 **맞춤 배수(fit)가 달라진다**(작은 그림은 자리가 튄다) — 그래서 바꾸지 않고 겹친다. 넘긴 뒤 도착한 것은 id로 버린다.

**56-d.** **폰 사진 넘기기(한 손가락 옆 밀기)는 마지막 손가락이 떨어질 때 한 번만 본다**(`FilePreviewModal.swipeStep`): 배율 1 · 손가락이 한 번도 둘이 아니었다(사파리 `gestureRef`도) ·
옆 50px 넘게 · 옆이 위아래의 1.5배 넘게. 오므리기·확대 중 밀기와 같은 리스너에 붙어 있으므로 **커밋 줄(`touches.length < 2` → `liveCommit`)은 맨 앞 그대로 둔다**(drivesync가 본다).
넘기기는 `go`가 아래에서 정의되어 터치 효과의 의존성 배열이 먼저 평가되므로 ref(`swipeRef`)로 건넨다 — 의존성에 `go`를 넣으면 TDZ로 렌더가 죽는다.

**56-e.** **쓰기 뒤의 꼬리(다시 읽기)를 쓰기와 같은 try에서 기다리면, 쓰기는 됐는데 실패 문구가 뜬다.** QT 묵상 `afterWrite`(나눔 다시 읽기 · 캐시 비우기 · 잔디)가 그랬다 —
초안까지 지운 뒤라 '저장하지 못했어요'가 더 헷갈렸다. 쓰기가 끝나면 성공을 말하고 꼬리는 기다리지 않는다(실패는 콘솔에만 · 그 사이 날짜를 넘겼으면 받은 나눔을 앉히지 않는다).
게스트에서 꼬리만 실패시키는 법: `Storage.prototype.getItem`을 **한 번만** 깨진 값으로 돌려준다(`lsGet`이 getItem 예외는 삼키므로 던지는 대신 `{날짜: 5}`를 준다 — `tests/word`).

**56-f.** **이어읽기 절은 이 기기에만, 이어읽기로 같은 장을 열 때만.** `word_bible_spot = { ref: 'psa 119', verse: '119:80' }` — 맨 위에 보이던 절(첫 절이면 지운다). 장 넘기기·검색·
형광펜·주보에서 들어온 길(`goto`)은 지우고 예전 그대로 장 머리. 통 찾기·위 여백(내비 64 · 안쪽 통 8)은 `scrollToHead`와 **한 벌**(`readScroller`)이어야 저장한 절과 돌아온 절이
어긋나지 않는다. 첫 진입은 `Swap`이 세로 8px로 들어오는 중이라 그 이동(`DOMMatrix.m42`)을 빼고 잰다 · 짧은 장은 main이 스크롤 통이 아니게 되어 통을 골라 걸면 스크롤을 놓친다 —
문서에 `capture`로 듣는다.

**56-g.** **스크롤을 부드럽게 옮길 때는 `behavior: 'smooth'`가 아니라 `hooks/scrollGlide.glideTo`**(앱 quint · .42s · 움직임 줄이기면 즉시 · 휠·터치·키가 닿으면 멈춘다).
브라우저 smooth는 곡선을 못 고르고 움직임 줄이기를 안 보며, `scrollIntoView`는 폰에서 main 말고 페이지까지 민다(위키 목차가 그랬다 — 지금은 main만 · 위 여백은 `.wiki-sec`의
scroll-margin-top 12px과 같다). 다붓이 답: **질문 말풍선부터 답 끝까지가 보이는 높이(아래 sticky 입력 줄 뺀)보다 크면 질문을 맨 위에**, 아니면 예전처럼 맨 아래.
질문을 맨 위에 세울 때는 키보드 바닥 붙이기(`stickRef`)를 푼다(맨 아래가 아니다).

**56-h.** **목록 → 상세 → 목록의 자리는 `hooks/useScrollMemory(inDetail)` 한 벌**(주보 목록 · 소모임 목록 · 폰 위키 첫 화면). 목록 자리는 **스크롤할 때마다 적어 둔다** — 상세로 바뀐 뒤에
재면 이미 상세 높이에 눌린(clamp) 값이다. 그래서 **넘어가는 순간에 부르는 쪽이 main을 맨 위로 올리면 안 된다**(그 0이 목록 자리로 적힌다 — 위키 `go()`가 그래서 목록↔장에서는 안 올린다).
돌아올 때는 즉시(움직이면 '어디로 가나'가 보인다) · 처음 마운트가 상세면(딥링크) 아무것도 안 한다 · App의 화면 바꿈 되돌리기(activeMenu)와는 겹치지 않는다(그건 뷰째 다시 마운트된다).

### UX 다듬기 β (2026-10-15)

**55-a.** **새 업무 폼도 history 한 자리를 남기고, 뒤로가기는 ✕를 대신 누른다**(`App.jsx` `openTaskModal`·`onPop` · 47-c의 뒤). 자리가 없던 때는 뒤로가기가 앞 화면으로 나가며 폼이 묻지도 않고 사라졌다.
popstate는 이미 자리를 떠난 뒤라 막을 수 없다 — **그 자리를 곧바로 다시 세우고**(같은 주소 pushState `{ taskModal: 1 }`) 머리줄 ✕를 누른다. 적은 것이 있으면 ✕가 `저장하지 않은 내용이 있어요`를 열고,
없으면 그냥 닫는다(둘 다 closeTaskModal이 다시 세운 자리를 뒤로 걷는다). **확인이 이미 떠 있으면 누르지 않는다** — ✕는 ConfirmPopover의 토글이라 또 누르면 확인이 닫힌다.
`modals.jsx`는 고치지 않았다: dirty 판정은 창 안에 있고, 딤 클릭이 쓰는 길(✕ 클릭)을 App이 같이 쓴다. ✕는 업무 창을 감싼 `data-task-modal`(display: contents) 안에서 찾는다 — 다른 판의 `닫기`를 누르지 않게.
**55-b.** **AuthGate의 `approved === null` 갈래는 서지 않는다** — 컨텍스트의 `approved`는 `perm.approved !== false`라 '모름'(null)을 승인으로 준다(승인 대기 화면이 번쩍이지 않게 · 2026-09-22).
그래서 첫 자격 물음이 두 번 다 실패해도 빈 화면에 갇히지 않고 워크스페이스가 선다 — 대신 isAdmin·isMaster가 다음 토큰 갱신(약 한 시간)까지 false였다. 지금은 `shouldRetryPerm`(stuck + null)일 때
다시 보일 때·초점·online·4초마다 다시 묻는다. 그 갈래에 '10초 뒤 오류 화면'을 붙이지 말 것 — 닿지 않는 코드다. 갈래 자체는 CloudSplash로 남겨 두었다(logcheck-sec가 단정).
**55-c.** **`vite:preloadError`는 빌드에서만 온다**(빌드의 preload 도우미가 쏜다 — 개발 서버에서는 안 온다). 오프라인에서 새로 고치면 브라우저 '오프라인' 페이지에 떨어지므로 `navigator.onLine === false`면
online을 기다렸다 한 번 새로 고친다(`services/chunkRecovery.js` — 10초 고리 판정보다 앞). 브라우저 스위트로는 못 보니 logcheck-v2가 본다.
**`/assets/*`의 404에도 `immutable`(1년)이 붙는다**(vercel.json 머리글은 상태 코드를 못 가른다). 배포가 바뀌는 순간 조각을 404로 한 번 받은 기기는 새로 고쳐도 서버에 다시 묻지 않는다 —
**나중 배포에서 같은 이름이 돌아오면** 계속 깨진다. 2027-01-02 신고가 이것이다: 댓글 반응에 lucide `Angry`를 더했다가(00:14 `d73b503`) 직접 그린 얼굴로 바꾸며 뺐더니(00:46 `990771d`) `vendor`와 그것만 무는 조각 25개의 이름이
바뀌었다가 그대로 돌아왔다. 그 사이 옛 판 탭에서 예배를 부른 기기는 ReadBar·paper·ShareToggle 따위를 404로 쥐었고, 00:46 판의 예배·말씀·모임이 그 이름을 다시 불렀다(홈 로딩 두 번 → 예배 오류 → 다른 탭도 계속 · 커밋 넷을 차례로 띄워 그대로 재현).
즉 아이콘·의존성을 넣었다 빼거나 배포를 되돌리면 언제든 다시 생길 수 있는 조건이다.
그래서 새로 고치기 전에 `healChunks`가 실패한 조각을 `cache: 'reload'`로 덮는다 · 미리 받기 실패로는 새로 고치지 않는다 · 본문 `ErrorBoundary`는 탭마다 `key` · 실패한 `lazy`는 1초 뒤에 새로 만든다(바로 바꾸면 React가 끝없이 다시 시도한다).
앱의 online 재조회는 실시간 onReconnect와 **같은 300ms 타이머**(refetchAll)다 — 둘이 붙어 오면 한 번이다. 늦게 붙은 소켓의 onReconnect를 '방금 읽었다'고 건너뛰지 말 것(읽은 뒤 ~ 소켓이 붙기 전의 변경은 이벤트로 오지 않는다).
**55-d.** **폰 하단 탭 다시 누르기 = 스크롤 통(`main`)을 맨 위로**(`mobileNav` `scrollMainTop`). `scroll-behavior`가 없는 통이라 rAF로 직접 민다(남은 거리 (1-t)^5 · 480ms) · 움직임 줄이기면 즉시 ·
오르는 중 wheel/touchstart가 오면 그 자리에서 멈춘다. 팀 탭은 **내 팀 보드일 때만** 다시 누르기다(남의 팀 보드에서 누르면 예전처럼 내 팀으로 간다).
**55-e.** **푸시 클릭은 focus가 먼저, 메시지가 뒤다**(`public/sw.js` `openInPlace`). `WindowClient.focus()`는 notificationclick 직후에만 허락된다 — 앱의 답을 1초 기다린 뒤 부르면 막힐 수 있다.
답은 MessageChannel로 받고 **포트를 닫는다**(안 닫으면 노드 스위트 `push`가 끝나지 않는다). 앱은 못 여는 주소에 `{ ok: false }`로 곧바로 답한다 — 침묵이면 워커가 1초를 헛기다린다.
앱 쪽 `openPushUrl`은 알림 종과 같은 길(업무 = handleSearchSelect · 딥링크 = handleOpenLink)이고, 새 업무 폼이 열려 있으면 덮지 않는다(ok:true만 — 폼을 지킨다).
**55-f.** **순 편성 쓰기는 먼저 화면에 얹는다**(`groupsView` `runSunOp`·`applySunOps` · 소모임 순서 clubOrder와 같은 길). 얹기는 멱등이어야 한다 — 다시 읽은 한 벌에 같은 모양이 이미 있는 채로 한 번 더 얹힌다.
실패하면 얹은 것을 걷고 한 벌을 다시 읽는다(옮기기는 넣기만 되고 빼기가 막힌 반쪽일 수 있다).
**줄(`dc-row`)에 opacity를 걸면 안 먹는다** — 등장 애니메이션이 `both`라 끝 키프레임의 opacity 1을 붙든다. 흐림은 안쪽 칸들에(`[&>*]:opacity-60`).
옮긴 칩의 FLIP(`useMovedChips`)은 칩을 `display: contents` 감싸개(`data-pid`·`data-gid`)로 찾고, **순(gid)이 바뀐 사람만** 움직인다(넣기·빼기·연도 바꾸기는 옛 자리가 없거나 상관없다).
검사 함정 둘: 게스트 쓰기·다시 읽기는 **마이크로태스크 안에 끝나** setTimeout 뒤에 보면 이미 지나갔다 — MutationObserver로 지나간 모양을 모은다(`tests/groups` 5-a).
게스트 저장(`people.guestStore`)은 읽기·쓰기 실패를 다 삼킨다(사파리 비공개 모드 — JSON.stringify도 try 안이다) — 실패를 흉내 내려면 누른 직후 **첫 읽기 한 번만** group_members를 배열이 아닌 값으로 돌려준다(addMember의 filter가 던진다 · 다시 읽기는 제 값). 일부러 낸 실패의 콘솔 줄은 '콘솔 오류 0'에서 뺀다.
**55-g.** **첫 페인트 로고(`index.html` `.boot-splash`)는 Tailwind가 아니라 인라인 style 값이다** — 개발 서버는 CSS를 JS가 넣어서 번들 전에는 클래스가 안 먹는다. 값(바탕 = --app-canvas 라이트/다크 · 3rem · 2s 숨쉬기)을
바꾸면 `CloudSplash`도 같이(logcheck가 대조한다). 새 인라인 `<script>`는 넣지 말 것 — CSP 테마 스크립트 해시(drivesync)가 깨진다. 박자는 React가 첫 그림의 애니메이션 시각을 읽어 잇는다(`splashElapsed`).
**55-g-a.** **로고(2026-12-06 새 로고)는 원본 한 장(`scripts/brand/logo-source.png`)에서 `scripts/make_icons.py`가 자리마다의 색으로 굽는다** — 글자색(로그인·헤더·바탕) · 남색(흰 종이: 주보·순모임 가이드·새가족 카드) · 파스텔 바탕+검정(아이콘·파비콘·og). 손으로 그림을 바꾸지 말고 스크립트를 고쳐 다시 굽고, 아이콘이 바뀌면 `?v=`를 올린다. 로딩의 써지는 로고는 `public/logo-draw.js`가 canvas에 그린다(획 순서 1.5초 → 다붓 → 3.2초 한 바퀴로 **되풀이** — 멈춰 있으면 안 된다 · 번들 밖 파일이라 index.html이 `<script src>`로 싣고, 첫 화면은 스스로 시작해 `window.__logoT0`을 남기며 `CloudSplash`가 그 시각으로 잇는다). **SVG `<mask>` 안의 획을 CSS로 움직여 그리지 말 것**: 처음에 그렇게 올렸더니 아이폰 사파리(iOS 26.5)에서 로그인 화면 로고가 안 뜨고 버튼이 안 눌렸고, 그것을 걷자 풀렸다. 같은 마크업만 따로 띄운 시험 페이지는 그 아이폰에서도 돌았으니 **정확한 원인은 모른다**(앱 안에서만 — React 재마운트·`getAnimations`·음수 지연 중 무엇과 겹쳤는지 가르지 못했다 · 크롬과 Playwright WebKit에서는 재현되지 않아 검사로 못 잡는다).
늦게 싣는 화면 미리 받기(`services/viewChunks.js`)는 App의 lazy와 **같은 import 주소**라 같은 조각이다 — App의 lazy 줄은 logcheck-v2·logcheck-wiki가 글자 그대로 단정하니 그대로 둔다.

### 모달·떠 있는 것 모션 (2026-10-15)

57-a. **quint는 길이의 1/3에서 90%를 와 버린다 — 150ms면 3프레임에 다 떠서 '뚝'이다.** 10/14에 tw-animate 이징을 quint로 바꾼 뒤 `duration-150` 판이 전부 그랬다(실측 프로필 메뉴 opacity .53·.79·.90이 9·25·42ms ·
    폰 업무 창은 opacity 없이 16px만 움직여 안 보였다). 떠 있는 것은 `index.css` '떠 있는 것 모션' 한 벌을 쓴다(`.dc-pop` 260 · `.dc-dialog` 320 · `.dc-rise`·`.dc-sheet-up` 380 · `.dc-scrim` 260 · 닫힘 180ms).
    새 판에 `animate-in … duration-150`을 다시 붙이지 말 것(`tests/handoff` '떠 있는 것').
57-b. **판은 앵커 쪽에서 자란다** — `useAnchoredPos`가 `pos.up`·`pos.ax`를 돌려주고 `popMotion(pos)`가 `--pop-dy`·`--pop-origin`으로 바꾼다(가운데서 커지면 옆에서 날아온 것처럼 보인다).
    `useAnchoredPos`를 안 쓰는 판(흐름 안 목록·폰 검색 판·형광펜 도구)은 `[--pop-origin:…]`로 준다. 자리를 state로 잡는 판의 `transition-none`(17-b)은 그대로 둔다.
57-c. **등장의 fill은 backwards다(both 아님)** — 끝난 뒤에도 transform이 남으면 그 판이 fixed 자손의 기준 박스가 된다(§6-1). 닫힘(`.dc-out`)만 forwards로 걷힌 채 내려간다.
    업무 창 판·뒤판 · 파일 미리보기 · 문서 창에 남은 `duration-150`·`transition-[…]`은 **넓히기 전이**용이다(애니메이션 길이가 아니다 · 지우면 전체 화면 전환이 뚝 바뀐다).
57-d. **닫힘은 `hooks/useExit.js`** — 팝오버·토스트는 `usePresence(open)`, 스스로 닫는 창은 `useLeave()`(설정·프로젝트 창 · 업무 창). 걷히는 동안 판은 누름을 놓고(`.dc-out`) 뒤판은 막는다.
    업무 창은 App이 key 없이 같은 창에 새 카드를 넣으므로 걷히는 사이 카드가 바뀌면 닫지 않는다(id 대조). 움직임 줄이기면 기다리지 않는다(CSS가 animation: none이라 기다리면 판이 멈춰 선다).
    폰 뒤로가기(App.jsx popstate)도 같은 길로 걷힌다(60-g — 처음에는 곧바로 내렸다).
57-e. **검사는 열자마자 rect를 재면 등장 transform 중이다**(최대 380ms · scale .96부터) — `offsetWidth`·계산값 top으로 재거나 그 뒤에 잰다. 닫은 판은 180ms 동안 DOM에 남는다(`aria-hidden`) —
    '닫혔나'는 `:not([aria-hidden="true"])`로 보고, 닫을 때 붙는 저장(본문 활동 한 줄 등)은 그만큼 늦게 온다(`tests/modalclose` ⑥ · `tests/roster` 환송).
57-f. **폰 업무 창(.dc-rise)은 투명도를 앞 12%에서 끝낸다**(UI 다듬기 2026-10-26) — 투명도와 28px 이동이 같이 가면 뒤판이 없는 전면 창이라
    첫 0.1초 동안 뒤 보드 글자와 창 글자가 두 겹으로 겹쳐 '깨진 화면'처럼 보인다(1/10 속도 프레임 `node scripts/ui-shots.mjs --deep --motion --only task-new`로 확인).
    키프레임에서 투명도만 12%에 1을 찍고 transform은 0%→끝 한 구간이다(빠진 속성은 그 속성을 가진 키프레임끼리만 잇는다). 같은 이유로 **회색 토글의 고른 칸은
    `--app-seg-on`**(다크 #393836 — 통 #2a2a2a보다 밝게)이고 흰 칸은 `.ops-seg-thumb`이 미끄러지며 칠한다(segmented.jsx · 버튼은 투명 · 통이 안 보여 못 재면 버튼이 스스로 칠한다).

### UX 다듬기 2차 P3 (2026-10-15)

**58-a.** **홈 카드의 '못 읽음'은 'none'이 아니라 'fail'이고 'ready'보다 먼저 본다**(`orderedSlots` · 시안 B4). 못 읽음 = `error && data === undefined` — 캐시가 있으면 지난 값을 둔 채 조용히 넘어간다(홈은 토스트가 없다).
'none'으로 떨어뜨리면 카드가 통째로 빠지고, 셋 다 못 읽으면 '아직 올라오지 않았어요'가 거짓으로 선다. 'ready'를 먼저 보면 주일 모드(지난 날 캐시 힌트로도 켜진다)가 오늘 주보 없이 오늘의 예배 카드를 그리려 든다.
실패 카드의 제목 줄은 `leading-[22.5px]` — 보통 카드 초점 줄(15px · 줄 높이 22.5)과 같아야 같은 행의 높이가 안 흔들린다(13.5px 글자에 기본 줄 높이를 두면 1px 낮다).
**58-b.** **순모임 가이드 다시 만들기의 덮개(RegenVeil)는 늘 감싼다**(on이 아닐 때도) — 켤 때만 감싸면 종이가 다시 마운트되어 굽기 ref·편집 초점이 끊긴다. 얼굴 자리는 렌더가 아니라 `style.top`을 바로 고친다(스크롤마다 리렌더 금지).
**main의 scroll은 거품이 안 올라온다** — `document`에 capture로 듣는다. 보이는 영역 = main 상자 ∩ `[data-tab-bar]` 위. 게스트 AI는 곧바로 답해 '만드는 중'이 한 프레임뿐이라 검사는 개발 서버의 `window.__guideHold`로 붙잡는다(배포 빌드에서 빠진다).
CDP `Runtime.evaluate`에 `awaitPromise: true`로 `window.__guideHold = new Promise(…)`를 보내면 **그 약속을 기다리느라 영영 안 돌아온다** — 식 끝에 `; true`.
**58-c.** **데스크톱 위키는 처음 자리가 물어보기('ask')라, 못 읽은 실패가 어디에도 안 보였다** — 옆 목록은 비고 본문 칸은 물어보기였다. 지금은 사람이 물어보기를 누르기 전(`asked`)이면 본문 칸에 실패가 선다(`askShown` · 시안 E6).
폰 실패 묶음의 높이는 **하단 탭바 위까지 잰다** — main의 아래 여백(5.5rem + safe-area)이 탭바보다 커서 `--wiki-h`로 셈하면 가운데가 위로 뜬다. 판이 들어오는 모션 동안 잰 자리가 어긋날 수 있어 360ms 뒤 한 번 더 잰다.
**58-d.** **주보 빈 탭에 '수정'이 붙은 뒤로 `.worship-empty`의 innerText는 '문구\n수정'이다** — 빈 문구를 견주는 검사는 `p`의 글만 본다(`tests/worship` EMPTY). 탭 판은 `key={activeTab}` + `.dc-fade`라 탭을 바꿀 때마다 새로 들어온다(수정 들어가기·나오기는 같은 탭이라 다시 안 돈다).
`motion-reduce:transition-none`은 **transition-property만 none**으로 바꾼다 — duration은 그대로 남으니 검사는 property를 본다(`tests/groups` B6).

### UX 다듬기 2차 P1 (2026-10-15)

**59-a.** **못 보낸 댓글은 스토어가 아니라 모듈 표에 적는다**(`services/optimistic.js` `failedComments` · `controllers.handleAddComment` · `comments.jsx` CommentPanel). 댓글은 먼저 서고
서버가 뒤따르는데, 클라우드는 창을 연 뒤·실시간 때마다 그 업무의 댓글을 **서버 것으로 통째로 갈아 끼운다**(§6-20 `loadCardDetail`) — 스토어 댓글에 '실패' 표시를 달면 다음 재조회가
말없이 지운다. 표(업무 id → 댓글)에 적어 두고 목록이 렌더에서 합친다(목록에 없으면 끝에 · `useSyncExternalStore`). 다시 보내기는 **처음 보낸 그 함수**(`send`)를 다시 부른다 — 같은 id라
두 벌이 안 생기고(`cloud.addComment`가 id를 그대로 쓴다) 활동 줄·알림까지 같이 간다. 되면 표에서 빼고, 그 사이 갈아 끼워진 목록에 없으면 스토어에 다시 붙인다(곧 올 실시간이 맞춘다).
못 보낸 댓글에는 수정·삭제·반응·답글을 걷는다(서버에 없는 행이라 그 쓰기가 0행으로 조용히 끝난다). 토스트는 **그 업무 창이 닫혀 있을 때만**(`openTaskId`) — 열려 있으면 자리에 선 줄이 말한다.
뒤따르는 활동·알림의 실패는 댓글 실패가 아니다(활동 토스트만). 탭의 수명만 간다 — 새로 고치면 사라진다(서버에 없는 글을 브라우저 저장소에 두지 않는다 · 54-c와 같은 판단).
게스트에는 실패가 없어 `window.__devFail = { comment: true }`(개발 빌드만)로 검사한다(`tests/modalclose` P1).

**59-b.** **바뀐 칸만 보내는 저장은, 실패한 칸을 '실패하기 전 값'으로 기억해야 다시 보낸다**(`optimistic.createSaveRetry` · `modals.jsx` commit · 19-e-1의 뒤). 창은 스토어의 지금 카드와
견줘 바뀐 칸만 보내는데(`taskChangedKeys`), 실패해도 스토어에는 내가 쓴 값이 남아 있어서(되돌리는 칸은 상태·자리뿐 · 54-b) 다음 저장·'다시 시도'가 그 칸을 '안 바뀐 칸'으로 보고
**영영 안 보냈다.** 그래서 견줄 카드(`begin`의 base)를 지금 카드 + 못 간 칸의 실패 전 값으로 만든다 — 그러면 바뀐 칸 셈·활동 줄·새 멘션·새 담당자 알림·하위 업무 셋 갈래 병합(`mergeSubtasks`의
base)이 모두 '실패하기 전'부터 다시 센다. 성공하면 **그 저장이 실어 간 칸 중 그 저장보다 먼저 실패한 것만** 지운다(seq — 늦게 시작한 저장의 실패는 남는다). 같은 까닭으로 컨트롤러는 실패한 저장이
스토어에 붙인 활동 줄을 걷는다(다시 보낼 때 같은 줄이 새로 생긴다 — 안 걷으면 두 줄). `onSettled(false)`는 **카드 쓰기가 실패했을 때만**이다(뒤따른 활동·알림 실패는 저장된 것).
본문은 조용한 저장(자동 저장 · 같이 쓰기 거울)으로 못 갔으면 다음 저장도 본문은 조용히 보낸다 — 아니면 '상세 내용 수정' 활동과 멘션 알림이 세션 끝(handleContentSession)과 두 번 간다.
'저장하지 못했어요'는 hold의 ok가 아니라 **못 간 칸 수**가 정한다 — 같이 쓰기의 타자 돌기는 2.6초 뒤 `release(true)`로 스스로 풀리는데, 그것이 실패 표시를 지우면 안 된다.
상태·자리는 실패하면 되돌려지므로(54-b) '다시 시도'에서 바뀐 칸이 없을 수 있다 — 그때도 성공으로 쳐서 비운다(화면은 이미 정직하다). 창을 닫으면 기억도 걷힌다(업무마다 새 표).

**59-c.** **업무 창 보기 화면의 상태 칩은 보드의 팝오버를 그대로 쓰되, 저장은 창의 길(commit)로 한다**(`boards.StatusMenu` · `modals.jsx` `moveStatus`). App.handleStatusChange는 창에
내려오지 않으므로(App.jsx는 그대로) 같은 일 — 그 상태의 맨 위 자리(`topPosition`) · 같은 되돌리기 토스트 · 되돌리기 전에 서버 상태 확인 · 자리까지 되돌림 — 을 창에서 한 번 더 적었다.
**두 곳의 문구·순서를 같이 고친다.** 팝오버는 칩 왼쪽 끝에 맞춘다(`align: 'start'` — 기본은 카드 우상단 버튼이라 오른쪽 끝). 잠금 판이 서 있으면(나에게 닫힌 업무) 글자 그대로다('수정'도 없는 자리).
보기 화면 Esc(47-d)는 떠 있는 판이 있으면 창을 안 닫으므로 Esc는 팝오버만 닫는다.

**59-d.** **유튜브 링크 카드는 줄마다, 제목은 영상 id마다 한 번**(`RichText.jsx` `ytCards` · 댓글·업무 보기 본문만). 썸네일은 공개 주소(i.ytimg.com)라 곧바로 서고 제목은 `api/yt`(승인된 사람만 ·
oEmbed)로 받는다 — 받는 동안 제목 자리에 막대, 못 받으면(게스트 · 비공개 · 서버 실패 · 썸네일 실패) **카드를 걷고 링크만** 남긴다. 실패도 표에 적는다(그릴 때마다 서버를 두드리지 않게).
영상 주소만(`youtubeVideoId` — 재생목록 주소는 카드가 없다). 잠긴 업무는 본문·댓글을 아예 안 그려서 묻지도 않는다 · 본문 링크에는 비밀번호가 없다(InlineLink 머리말).
게스트 검사는 `window.__ytTitleFake`(개발 빌드만 · 값이 Promise면 '받는 중'을 볼 수 있다)로 답을 정한다.

**59-e.** **담당 업무 댓글 알림(0103 `assignee_comment`)은 같은 댓글의 멘션·답글을 받는 사람을 뺀다**(`cloudSync.notifyComment` — 멘션 > 답글 > 담당자 차례로 한 사람에게 한 통).
본인은 auth id로 빼고 **이름으로도 한 번 더** 뺀다 — 합친 계정은 세션 id와 이름이 가리키는 남긴 계정 id가 달라 id만으로는 내가 맡은 업무에 내가 단 댓글이 나에게 왔다(멘션의 excludeName과 같은 까닭).
새 종류는 **CHECK와 INSERT 정책을 같이** 넓혔다(0103 · 정책은 alter만 · 0101의 `(select …)` 꼴 그대로) — 넓히기만이라 마이그레이션이 먼저 나가도 라이브 앱은 그대로다.
알림을 누르면 그 댓글로 연다(taskFocus `FOCUS_KINDS` · 답글처럼 보낸 사람의 댓글을 먼저 고른다).

### UX 다듬기 2차 P2 (2026-10-15)

**60-a.** **올리는 진행은 fetch로 못 받는다 — XHR `upload.onprogress`**(`services/transfer.xhrSend` · `cloud/drive.js`). 진행·멈춤(`net`)을 넘긴 올리기만 XHR이고
(업무 첨부 — 송폼·모임 보고서는 안 넘겨 예전 fetch 그대로) 돌려받는 값은 fetch Response 모양이라 `driveOnce`가 같은 줄로 읽는다. 끊긴 연결은 **상태 없는 TypeError**로
던진다 — `worthRetry`가 그것을 '다시 해볼 만한 실패'로 읽어 확인(list) → 재시도 길이 그대로 산다. 3MB 넘는 파일은 Storage를 거치는데 supabase-js `upload`·`uploadToSignedUrl`도
fetch라 진행이 없다 — `createSignedUploadUrl` 주소에 XHR `PUT`(몸통은 storage-js와 같은 FormData: `cacheControl` + 빈 이름 칸의 파일 · `x-upsert: false`).
작은 파일의 진행은 base64 JSON 몸통의 바이트다(실제 파일보다 4/3 크다 — 퍼센트는 몸통 기준이라 그대로 맞다).
**60-b.** **바이트를 다 보낸 뒤가 더 길 수 있다 — '드라이브로 옮기는 중'**(`_phase: 'move'`). 함수가 Apps Script로 넘기거나(작은 파일) 스크립트가 Storage 주소를 받아 가는(큰 파일)
시간이다. `upload.onload`에서 단계를 바꾸고 퍼센트는 걷되 막대는 가득 찬 채 둔다. 시간 초과 → 확인 → **재시도는 진행을 다시 세지 않는다**(0으로 되감기면 거짓말).
막대는 2px `--p-track` 위 accent · 폭 `.42s quint`(`motion-reduce` 즉시) · 바이트 진행을 알기 전(사진 줄이기·폴더 확보)에는 막대도 퍼센트도 없다.
**60-c.** **올리기 멈춤(X)은 세 갈래다**(`uploadQueue.cancelUpload`): 차례 전 → 목록에서 빼고 보내지 않는다 · 바이트를 보내는 중 → `abort`(끊긴 몸통은 서버가 못 받는다) ·
다 보낸 뒤 → **끊지 않는다**(함수·스크립트는 계속 돌아 파일을 만든다 — 끊으면 드라이브에 고아가 남는다). `_cancel`로 표시해 화면에서 곧바로 빼고, 올라오면 거둔다 —
행을 세우기 전이면 `uploadOwnedFile`이 실체를 되돌리고(`undoBody` · 행을 못 세운 때와 한 벌), 선 뒤면 `deleteAttachment`. 멈춘 줄의 실패는 실패가 아니다(토스트·빨간 줄 없음).
`_cancel` 줄은 거둘 때까지 **올리는 중으로 센다**(탭 닫기 경고 — 닫으면 거두는 일이 사라진다). 멱등 열쇠·시간 초과 확인 길은 그대로다: 끝나고 보니 올라가 있었으면(`found`) 그 파일을
돌려받아 위 갈래가 거두고, 멈춘 뒤 '정말 안 됐다'면 다시 보내지 않는다. 남는 틈 하나 — 마지막 바이트와 `upload.onload` 사이에 X가 끼면 끊어도 서버가 이미 다 받았을 수 있다(드라이브 고아 ·
`scripts/drive_check.mjs`가 찾는다).
**60-d.** **미리보기 '다시 시도'는 받기 실패에만**(`FilePreviewModal` · 시안 C9). 실패 상태가 `{ msg, retry }`다 — 받기(`failFetch` · `previewFail`)는 참, 그리기(`failDraw` · pdf.js·문서 파서)는
거짓(같은 바이트를 다시 그려도 같다). 다시 시도는 실패를 걷고 `attempt`를 올린다 — 받는 효과 넷(주소·글·문서·PDF·영상)의 의존성에 들어 있다. 실패 카드 그림은 종류 표시:
PDF는 다붓이 파일 카드(`dabooti.jsx` `EXT_PAINT`)의 'PDF' 글자 칩 색(#c4302b)을 48px로(그 파일을 import하지 않으려고 값만 옮겼다 — 바꾸면 둘 다) · 그 밖은 첨부 줄 칩(`fileKind(…, 22)`).
받는 진행 '다운로드 중 N%'는 `readBody`가 `Content-Length`로 센다 — 중계가 압축돼 온 응답에는 길이를 안 싣는다(56-a)라 그때는 줄이 없다. 진행은 **파일 id와 같이** 든다(넘긴 뒤 앞 파일의 값이 서지 않게).
**60-e.** **PDF는 화면 가까운 쪽만 그린다 — 50쪽 상한을 걷었다**(`PdfView`). 쪽마다 **자리(빈 div · 그 쪽의 비율)** 를 먼저 다 깔아 스크롤 높이가 처음부터 맞고(그래서 `keepScroll`도 한 번),
IntersectionObserver(`root: host · rootMargin 150%`) 안의 자리만 캔버스로 바꾸며, 범위를 나간 캔버스는 같은 크기의 자리로 돌린다(메모리). 자리와 캔버스는 **같은 dataset**(`cssw`·`z`·`ratio`·`page`)이라
손짓 중 CSS 확대(layout effect — 높이는 `dataset.ratio`로 · 빈 div는 `width`가 없다)와 제자리 교체(`layer.children[n - 1]`)가 둘을 가리지 않는다. 배율이 바뀌면 범위 안의 옛 배율 캔버스만 다시 그린다.
처음 '준비 중'을 걷는 것은 **관찰자의 첫 답이 온 뒤** 범위 안을 다 그렸을 때다(첫 답 전에는 범위가 비어 있어 곧바로 걷힌다). 같은 문서를 배율만 바꿔 다시 열 때 쪽 비율은 다시 묻지 않는다(`ratiosRef`).
'3 / 7' 알약은 보이는 곳 세로 가운데의 쪽 — 자리의 `offsetTop`은 스크롤 내용 안의 값이라 반으로 갈라 찾는다 · 바닥 24px · 멎고 1.2초 뒤 `.42s quint`로 걷힘 · `pointer-events-none` · 한 쪽짜리에는 없다.
**60-f.** **참고 링크 이름 받기는 서버가 아무 주소나 받으러 가는 자리다 — SSRF를 두 겹으로**(`api/link-title.js` · 순수 판정 `services/linkTitle.js`). ① 주소 글자: http/https · 기본 포트 · 계정 정보 없음 ·
localhost·`.internal` 같은 내부 이름·사설 IP 글자 금지 ② **연결할 IP**: fetch는 DNS를 갈아 끼울 수 없어서 `node:http(s)`에 `lookup`을 주고 그 답이 하나라도 안쪽(사설·루프백·링크 로컬
169.254 메타데이터·CGNAT·IPv6 ULA/링크 로컬·v4 매핑)이면 연결하지 않는다 — 글자만 보면 공개 이름이 127.0.0.1로 풀리는 경우(재바인딩 포함)를 못 막는다 ③ 넘겨주기는 직접 따라간다(셋까지 · 매번 ①②)
④ 4초 · 512KB(풀린 뒤 2MB) · 제목 글자만 돌려준다. 유튜브는 oEmbed(재생목록도 된다 — `api/yt.js`는 영상 id만 받는다). 구글 문서는 공개가 아니면 로그인 화면 제목('Google Docs: Sign-in')이
와서 그때는 빈 값 → 앱이 '도메인 · 마지막 경로 한 토막'(`fallbackTitle` — `/edit`·긴 id는 건너뛴다). 이름은 **받은 뒤 한 번 저장한다**(onAdd · 다시 받지 않는다 · 이름 있는 옛 링크는 그대로).
받는 동안의 옅은 칸(500 muted — 시안은 faint였지만 11px라 D9 규칙대로 muted · `tests/handoff`가 막는다)은 `LinkAddPopover`가 '+ 참고 링크' 앞에 세운다(projectView를 고치지 않으려고 — 진짜 칩은 링크 줄 끝, 같은 자리에 들어온다) · 받는 사이 화면을 옮겨도 마지막 `onAdd`(ref)로 저장된다.
게스트는 받으러 가지 않아 옅은 칸이 한 프레임도 안 설 수 있다(같은 틱에 칩으로) — `tests/three`는 섰으면 모양을, 소스로도 본다. Vercel Hobby 함수는 12개까지다(이것으로 9개).
**60-g.** **폰 뒤로가기도 걷히며 닫힌다**(`App.jsx` `onPop` · 57-d의 '곧바로 내린다'를 바꿨다). 창이 스스로 닫는 길을 같이 쓴다 — `[data-task-modal]`의 ✕를 누르면 밀린 쓰기를 흘리고 `.dc-out`을
그린 뒤 `onClose`(closeTaskModal). `modalHistRef`를 먼저 내려 closeTaskModal이 `history.back()`을 또 부르지 않게 하고, 걷히는 동안은 **주소를 쓰지 않는다**(`backLeaveRef` — 창이 아직 열려 있어
t가 붙은 주소가 방금 돌아온 자리를 덮는다). 열기 전 화면으로 돌리기(47-c ②)는 닫힌 뒤. ✕가 안 닫으면(없거나 막혔으면) `EXIT_MS + 400` 뒤 예전처럼 곧바로 내린다. 움직임 줄이기면 `useLeave`가
기다리지 않는다. 새 업무 폼 갈래(55-a)는 그대로다. `modals.jsx` 머리의 '폰 뒤로가기는 App이 곧바로 내린다' 주석은 그 파일을 만지는 회차에 고친다(같은 날 다른 묶음이 만지는 중이었다).
검사에서 파일을 고친 직후 같은 서버로 브라우저 스위트를 돌리면 HMR 때문에 `import('/src/…')`로 바꿔 끼운 것(다듬기 가짜 등)이 엉뚱하게 깨진다(54-e) — 되돌려 보기가 끝나면 서버를 새로 띄워 다시 돈다.

### 휴지통 · 복제 · 업무 링크 (v5 A · 2026-10-17 · 0104)

**61.** **휴지통(0104)은 지운 표시다 — 행을 지우지 않는다.** 함정 넷.
**61-a.** **지운 표시를 클라이언트 update로 적지 않는다.** `cards_select`·`projects_select`에 `deleted_at is null`을 넣으면 PostgreSQL은 update로 생긴 새 행도 select 정책으로 본다 — 그래서 `update … set deleted_at = now()`는 42501(new row violates)로 떨어진다(소프트 삭제의 흔한 함정). 지우기·되살리기는 security definer 함수(`trash_card`·`trash_project`·`restore_card`·`restore_project`)만이고, update의 with check에도 `deleted_at is null`을 넣어 길을 하나로 묶었다.
**61-b.** **지운 업무 자신은 칸으로, 그 아래는 `hidden_ids()`로 가린다.** 업무 정책은 0092부터 `project_id`만 hidden_ids와 견준다 — 지운 업무 id를 hidden_ids에 넣어도 그 업무 행은 안 가려진다. 반대로 댓글·첨부·활동·담당·참고 링크·반응·같이 쓰기·doc_vec·채널은 hidden_ids를 그대로 부르므로 함수 한 곳에 휴지통 갈래를 더하면 고치지 않고 따라온다. **hidden_ids를 다시 쓰는 마이그레이션(보는 사람 직접 고르기 등)은 0104의 본문을 바탕으로** — 0092 본문으로 덮으면 휴지통의 댓글·첨부가 도로 보인다.
**61-c.** **지운 것은 남에게 실시간으로 안 간다.** 받는 사람의 SELECT 정책이 새 행을 가려서 UPDATE 이벤트가 없다(0092 '공개 → 리더만'과 같은 성질). 지운 화면이 `workspace-all`에 `trashed` broadcast(id만)를 보내고 받은 쪽이 업무는 다시 읽어(없으면 지운다)·프로젝트는 전체 재조회 + 휴지통 줄 다시 읽기(`cloud.announceTrashed` · `cloudSync.subscribeWorkspace`의 `TRASHED`). 복원은 행이 다시 보이므로 평소 UPDATE로 온다.
**61-d.** **서버 키 경로는 RLS를 안 탄다 — 휴지통을 읽은 자리에서 걷는다**(`api/_trash.js trashedIds` + `trashItems.dropTrashed`): 위키 빌드(`_wiki/gather.js`) · 다붓이 아침 고리(`_wikiAsk.collectAll`의 `db === admin`일 때만 — 묻는 사람 세션은 RLS가 이미 가려 왕복을 늘리지 않는다) · 임베딩 원본(`_docsync.loadSources` — 지운 업무의 조각은 '원본 없음'으로 지워지고 복원하면 다시 임베딩) · 마감 알림 · 달력 구독(`ics.js`) · 공유 카드(`share.js`). 새로 서버 키로 cards·projects를 읽는 자리를 만들면 같이 걷는다. 칸이 없으면(0104 전 · 42703) 빈 Set이라 코드가 먼저 나가도 돈다.
**61-e.** **정리 크론은 앱의 예전 삭제와 같은 차례다**(`purgeTrash` — 준비물 읽기 → 행 삭제 → 첨부 행 → 드라이브 폴더째 → 업무 폴더째 → 파일 단위 · Storage 실체). 드라이브는 서버가 Apps Script `trash`를 직접 부른다(`api/drive.js`와 같은 `DRIVE_WEBAPP_URL`·토큰). 지운 프로젝트 안의 업무는 자기 표시가 없어도 폴더·첨부를 모아야 해서 `project_id in (…)`로 한 번 더 읽는다. 던지지 않는다 — 실패한 것은 행이 남아 다음 아침에 다시 잡힌다(행을 지운 뒤 드라이브가 실패하면 그 폴더는 드라이브에 남는다 — 예전 삭제와 같다).
**61-f.** **복제는 잠긴 업무(0099)의 본문·하위 업무를 옮기지 않는다**(`projectCopy.keptOf`) — 여는 사람의 스토어에는 card_secrets 본문이 들어 있어 그대로 복사하면 잠금 밖의 새 공개 업무로 나간다. 리더만 보는 원본은 새 프로젝트도 리더만으로 **업무를 넣기 전에** 만든다(`projectCreateCloud`의 visibility). 직접 선택(0105) 원본은 custom으로 만들고 업무를 넣기 전에 같은 고른 사람을 싣는다 — 리더가 아니면 트리거가 'all'로 되돌리므로 그 빈 프로젝트를 지우고 실패로 돌려준다(합치기 2026-10-17 · `tests/push` '복제: 직접 선택 원본'). 클라우드의 댓글·첨부 수는 업무 창을 열기 전에는 `commentCount`·`fileCount`(0016)에만 있어 미리보기는 둘 중 큰 쪽을 센다.

### 보는 사람 직접 선택 · 비밀번호 재설정 요청 (v5 B · 2026-10-17 · 0105·0106)

**62-a.** **'가리기'를 넓힐 때는 `hidden_ids()` 한 곳을 고친다** — 0092가 정책 마흔여 개를 `hidden_ids()`로 묶어 둬서 0105는 그 함수와 `can_see_project`·`can_see_card`만 바꿨다(정책은 한 글자도 안 고침). 예외는 `projects` 정책 셋이다 — 칸을 바로 보는 식(`visibility <> 'leaders' or is_leader()`)이라 `custom`이 그대로 지난다. 같은 회차에 다른 묶음(휴지통)이 그 정책을 만질 수 있어 본문을 통째로 다시 쓰지 않고 **restrictive 하나**(`projects_custom_guard` · custom이 아니면 참)를 더했다(31-m의 예외). with check는 바꾸기 **전** 판정(InitPlan)이라 'all → custom'을 막지 않고, 바꾼 사람은 AFTER 트리거(`trg_projects_custom_self`)가 고른 사람에 넣는다 — 이 트리거가 없으면 리더가 visibility만 바꿔도 스스로 잠겨 나간다.
**62-b.** **고른 사람 행은 합친 계정의 옛 id일 수 있다** — `is_project_viewer`·`hidden_ids`는 `v.profile_id = 나` 말고 `그 행 계정의 merged_into = 나`도 본다. `project_audiences`는 `coalesce(merged_into, id)`로 남긴 계정 id를 준다(알림 받는 사람). 화면이 보내는 id는 `nameToIdsMap`이 이미 남긴 계정으로 접는다.
**62-c.** **서버 키에는 직접 선택도 '안 보이는 업무'다** — `dropLeaderOnly`·`leaderCardIdsOf`는 이름 그대로 리더만 ∪ 직접 선택을 걷고(`isRestricted`), `unseenCardIds`는 리더 ∪ 직접 선택 ∪ 잠긴이다. 받는 사람이 정해진 자리(푸시·마감 임박·달력)는 `project_audiences`로 그 사람이 드는지 보고, 다붓이 캐시 꺼내기는 묻는 사람 세션의 `hidden_ids`(`_leaders.hiddenFor`)로 본다 — `is_leader()`로 가르면 고르지 않은 리더에게 샌다. 못 읽으면 셋 다 닫힌 쪽.
**62-d.** **DB 함수가 넣는 알림은 INSERT 정책에 넣지 않는다** — `lock_reset`은 `request_lock_reset`(definer)이 마스터에게 넣는다. CHECK만 넓혔다(0103의 due_soon과 같은 이유 — 정책에 넣으면 로그인한 누구나 마스터에게 가짜 요청을 만든다). 푸시는 함수가 돌려준 마스터 id로 앱이 `/api/push`만 부른다(`cloud.requestPush` · 알림 행은 이미 있다). 같은 사람의 두 번째 요청은 빈 배열(알림 두 번 없음).
**62-e.** **낡은 요청은 트리거가 걷는다** — 비밀번호가 바뀌면(`card_secrets.lock_hash` · 마스터 설정 · 만든 사람의 다시 설정은 upsert라 update 트리거가 돈다) 그 업무 전부 · 잠금이 풀리면(cards.locked true → false) 전부 · 맞혀서 열리면(card_unlocks insert) 그 사람 것. plpgsql 트리거 함수에서 표마다 칸이 다르면 `coalesce(new.card_id, new.id)`처럼 쓰지 말 것 — 없는 칸은 실행 때 'record has no field'로 터진다(함수를 나눴다). 마스터 설정은 맞혀 둔 계정(card_unlocks)을 **걷지 않는다**(시안 결정 — 잊은 사람만 새 비밀번호를 받는다 · lock_card의 다시 설정과 다르다).
**62-f.** **코드가 마이그레이션보다 먼저 나가도 오류 화면이 없게** — `project_viewers`·`project_audiences`·`card_lock_requests`는 전부 '없어도 되는 값'으로 읽는다(`loadCloudState`의 viewerInfo · 업무 창의 `loadLockAsk`). 못 읽으면 자물쇠 판은 예전 토글(`viewersReady` false), 잠금 판에는 `비밀번호를 까먹었어요`가 안 선다. custom 프로젝트가 있는데 audience를 못 읽으면 그 알림은 아무에게도 안 간다(`customProjects`로 닫는다).
**62-g.** **브라우저 스위트 도중 dev 서버가 의존성을 새로 묶으면 페이지를 다시 불러 `Inspected target navigated or closed`로 CRASH다**(새 worktree의 첫 실행 · pdf.js 워커) — 혼자 다시 돌리면 지나간다. 레포 파일(문서 포함)을 고쳐도 같다(tests/README 머리).

### v5 1묶음 C — 직분 · 인수인계 · 탭 차례 (2026-10-17 · 0107~0110)
**63-a.** **팀장의 원본은 `people_roles`(team_lead + team)이고 role_note는 그해 팀장 줄이 하나도 없을 때만 본다**(`aiPeople.withTeamLead`). 사람 줄을 만드는 두 자리
(`cloudSync` 가입자 `role` · `api/_wikiAsk.loadRoster`)가 role을 한 번 고쳐 두므로 그 아래(pickTitle · 위키 팀 몫 `teamPart` · 다붓이 사람 줄)는 손대지 않았다.
새로 사람 줄을 만드는 자리가 생기면 거기도 `withTeamLead`를 거친다 — 안 거치면 role_note의 옛 팀장이 다시 선다. 팀장은 그 팀 소속이 아니므로(63-b) 팀 사람을
고르는 식은 `wikiLive.inTeam`(소속 또는 '{팀}장')이다 — `teams.includes(team)`만 보면 위키 팀 장에서 팀장이 빠진다.
**63-b.** **자리 겹침은 '새로 생기는 겹침'만 막는다**(0107 트리거 둘 · 23514). 2026 팀장을 role_note에서 옮길 때 그 팀 소속이기도 한 사람이 있다 — 그 줄은 트리거를
만들기 전에 넣어 남겨 두고, 그 사람의 다른 칸을 고쳐도 막지 않는다(소속을 **새로** 넣을 때만). 팀장 ↔ 소속은 **올해 줄만** 본다(지난해 줄은 기록 · 다음 해 줄은
아직 아니다 — 소속은 '지금'이다). 다음 해 팀장이 지금 그 팀 팀원이면 1월 1일 아침 `apply_handovers` ①이 그 팀 소속에서 빼고 `handover_seat_log`에 남긴다 —
매일 돌므로 **2026 줄은 거기서 뺐다**(`r2.year > 2026` · 안 빼면 배포 다음 아침에 지금 팀장들의 소속이 빠진다).
**예배팀장(worship_lead)은 팀 칸이 없어 이 판정에 안 걸린다**(찬양팀 소속 + 예배팀장 허용 · 사용자 결정). 화면(`handover.blockedSeats`·`leadTeamsBlocked`)도 트리거와
견주는 해가 같다(`handover.seatYearApplies` — 고른 해가 올해 이하일 때만 막는다 · 저장 `roster.setTeamLead`도 같다).
**63-c.** **`is_leader()`의 이름·인자를 바꾸지 않는다**(B 묶음 정책·`api/_leaders.js`가 부른다). 해마다 가르는 몸은 `is_leader_for(y)` 하나 — 지난해 리더(0110)는
`my_leader_years()`로 프로젝트 연도와 견준다. **0110은 0104(휴지통)·0105(보는 사람)의 hidden_ids·can_see_project·projects 정책 몸통을 합친 것이다** — 그 둘이
바뀌면 0110도 다시 맞춘다(뒤에 적용한 쪽이 이긴다 · 63-h).
**63-d.** **인계 목록은 마스터 화면이 내려 둔다**(`handoverStore.cloudSync` → `sync_handovers`). 넘기는 사람은 계획(handover_plans)을 못 읽으니 줄이 있어야 홈 카드가
선다 — 마스터가 명단 탭에서 다음 해 직분을 고친 뒤에는 **인수인계 탭을 한 번 열어야** 줄이 따라온다(탭을 열 때마다 내린다). 쓴 줄(written_at)은 짝이 바뀌어도
지우지 않고 active=false로 둔다 — 짝을 되돌리면 같은 열쇠(해·넘기는·받는)라 그대로 살아난다. 한 해 줄이 하나라도 적용되면 sync는 아무것도 안 한다.
**63-e.** **1월 1일 적용은 08:00 크론의 한 단계다**(`api/push.js runHandover` · 마감 알림 → 휴지통 정리 → 인수인계 → 임베딩 → 위키 · Vercel 크론 두 자리 그대로). `apply_handovers()`는 서버 키만(authenticated EXECUTE 회수) ·
`year <= kst_year()`인 적용 안 된 줄만 · 계정이 이어진 두 사람 사이에서만 담당자를 바꾼다(card_assignees · 넘기는 사람이 담당자가 아니면 그 업무는 건너뜀).
그날 실패해도 다음 아침에 다시 돈다. 리허설은 올해 줄로 만들어야 적용된다(다음 해 줄은 1월 1일 전에는 안 돈다).
**63-f.** **탭 차례(0108)는 '*'로 읽는 프로필 행에 따라온다** — `getMyProfile`·`listProfiles`가 `select('*')`라 칸이 없어도 깨지지 않는다(§3-4). 쓰기는 본인 행 update
한 번(`myUid` — 합친 계정은 남긴 계정 행)이고, 관리자 정책이 남의 행을 열어 두므로 **칸 가드 트리거**가 막는다(42501). 회원이 남의 행을 고치면 RLS가 0행으로 끝낸다
(오류 없음 — 리허설에서 둘을 따로 본다).

### v5 1묶음 합치기 (2026-10-17 · A·B·C → main)
**63-g.** **정책 식에서 배열 함수는 `= ANY ((SELECT f())::type[])`로 쓴다** — `year = ANY ((SELECT my_leader_years()))`는 `ANY(서브쿼리)`로 읽혀 서브쿼리의 한 줄(정수 배열)과 정수를
견주므로 `operator does not exist: integer = integer[]`(42883)로 마이그레이션이 멈춘다. 0101의 `( SELECT hidden_ids() AS hidden_ids)::uuid[]`처럼 캐스트를 붙이면 식이 된다(InitPlan 한 번은 그대로).
0110이 이 꼴이었고 합치기 리허설(PGlite)에서 처음 잡혔다 — 정책 식을 새로 쓰면 리허설로 한 번은 돌린다(`logcheck-v2`가 캐스트를 단정).
**63-h.** **같은 함수·정책을 여러 마이그레이션이 다시 쓰면 '번호 차례로 마지막 정의'가 모든 갈래를 가져야 한다** — `hidden_ids`(0104 휴지통 · 0105 custom · 0110 연도) ·
`can_see_project`(0105 · 0110) · `project_audiences`(0105 · 0110) · 휴지통 함수 넷(0104 → 0105가 `can_see_project`로) · projects 정책(0104 · 0105 restrictive · 0110).
`logcheck-sec` '합치기' 블록이 파일을 번호 차례로 훑어 마지막 정의를 단정한다 — 새 마이그레이션이 이 함수들을 다시 쓰면 그 블록의 기대 파일 이름을 같이 고친다.
판정은 될 수 있으면 `can_see_project` 한 함수를 부르게 둔다(휴지통 함수처럼) — 그러면 뒤 파일이 그 함수만 고쳐도 따라온다.
**63-i.** **`cloudSync.js`의 import 줄을 바꾸면 `tests/push`·`tests/assignees`의 가짜 패치도 같이 본다** — 두 스위트는 소스 글자를 정규식으로 바꿔 끼워 노드에서 돌린다
(`supabaseClient` · `tabOrder` · `aiPeople` · `config`). 패치가 못 맞으면 모듈을 못 찾아 CRASH다(C 묶음의 import가 합칠 때 둘을 깨뜨렸다).

### 비밀번호 칸 (2026-10-18 · 사용자 피드백)
**64.** **비밀번호 칸에 `type="password"`를 쓰지 않는다 — `components/SecretInput.jsx` 한 벌이다**(업무 잠금 셋 · 첨부 둘 · 참고 링크 · 문서 창 = 일곱). 우리 비밀번호는 같이 아는
문지기 값인데, password 칸이면 크롬·사파리 키체인·삼성 패스·구글 자동완성이 강력한 비밀번호 제안·저장·자동 채우기를 계속 띄운다(`autocomplete=off`는 무시된다).
그래서 `type=text` + `-webkit-text-security: disc`(값이 있을 때만 — 빈 칸에 걸면 placeholder까지 점이 된다) · name/id 없음 · 관리자 무시 표시. 그 CSS를 모르는 브라우저만 password로.
**대신 잃은 것 하나**: password 칸은 윈도 크롬이 한글 입력기를 끄고 맥이 영문으로 돌려 '한' 상태로 쳐도 글쇠가 들어갔다. 일반 칸은 한글이 조합되고 점으로 가려진다 —
그래서 칸이 넘기는 값은 **누른 글쇠**다(`services/secretKeys.js` · '사랑' → 'tkfkd'). 거는 칸·여는 칸이 같은 규칙 · 예전에 한글로 걸어 둔 값은 여는 칸이 원래 글자로 한 번 더(`matchSecret` —
틀림(false)일 때만 · 업무 잠금 1분 5회 중 하나를 더 쓴다). 칸은 안에 친 글자를 들고(조합 중 DOM을 다시 쓰지 않게) 부르는 쪽 value는 글쇠다. `logcheck-sec`가 src 전체를 훑는다.

### 행사 일정 (2026-10-18 · 0112)
**65-a.** **liveV2 채널에 표를 더하면 마이그레이션이 먼저다** — `church-v2` 채널 하나가 `V2_TABLES` 전부를 `postgres_changes`로 구독한다. 발행에 없는(또는 없는) 표가 끼면
그 채널 구독이 오류로 끝날 수 있고, 그러면 행사뿐 아니라 예배·모임·명단·홈의 실시간이 같이 멈춘다. 0112(events · event_tasks)는 **적용 → 푸시** 차례를 지킨다.
**65-b.** **시연 재료(게스트 생일)는 '목록이 비었나'가 아니라 '게스트인가'로 고른다** — 시안은 `members.length ? null : 시연 생일`이었는데 클라우드에서 명단을 읽는 동안(빈 배열)
가짜 생일 셋이 달력에 선다. `eventStore.guestBirthdays()`(supabase가 없을 때만)로 바꿨고 `logcheck`가 단정한다.
**65-c.** **`save_event`는 definer다** — 관련 업무를 갈아 끼울 때 '있는 업무만' 거르는데, invoker면 카드 RLS가 고치는 사람이 못 보는 업무(직접 선택 · 지난해 리더 · 휴지통)를
없는 것으로 보고 그 줄을 지운다. 그래서 첫 줄에서 `is_leader() or is_master()`를 직접 보고(42501) 업무 존재는 RLS 밖에서 본다. 표의 쓰기 정책도 같은 판정이라 지우기는 표 delete 하나다.

### 댓글 고정·해결 (2026-10-18 · 0114)
**66-a.** **리허설 클레임에 email을 싣는다** — `is_master()`·`is_admin()`은 sub가 아니라 `auth.jwt() ->> 'email'`로 admins 표를 본다. sub만 실으면 마스터·관리자가 순원으로 판정된다.
그리고 '담당자'·'쓴 사람' 자리를 실데이터에서 고를 때 **관리자 계정을 빼고** 고른다 — 0114 리허설의 첫 담당자가 마스터 계정이어서 '담당자 고정 통과'가 마스터 갈래로 지나갔다.
**66-b.** **댓글 행을 고치면 업무의 '마지막으로 고친 사람'이 바뀐다** — comments update → `trg_recount_card_comments`(0016)가 cards를 update → `set_card_updated_meta`가 updated_at·updated_by를 찍는다.
고정·해결도 댓글 고치기·달기와 같이 업무를 '방금 고친 업무'로 만든다(지금은 그대로 · 바꾸려면 recount가 값이 같을 때 update하지 않게).

### 관리자 메뉴 · 피드백 · 알림 설정 (2026-10-18 · 0113)
**67-a.** **알림 설정 표는 두 벌이다** — 화면·푸시는 `services/notifyPrefs.js` NOTIF_GROUPS, 넣는 자리(BEFORE INSERT 트리거)는 DB `notif_slot()`(그 SQL 사본). 한쪽만 고치면 화면에서는 꺼졌는데 행이 들어오거나(또는 반대) 푸시만 간다 — 표를 고치면 `notif_slot`을 다시 쓰는 마이그레이션을 같이 낸다(`tests/logcheck-sec` 0113 ①이 둘을 견준다). 표 밖 종류(`feedback_fixed`)는 늘 간다.
**67-b.** **끈 알림은 트리거가 `return null`로 조용히 버린다** — insert는 성공으로 끝나고 행만 없다. 앱·배치는 그 사실을 모르므로 푸시는 `api/push.js loadTargets`가 따로 거른다(DB 함수가 돌려준 id로 부탁하는 `lock_reset` 푸시도 여기를 지난다). 배치의 '같은 날 두 번 안 보내기'는 행으로 세서, 끈 사람은 다음 실행에도 다시 골라졌다가 또 버려진다(무해).
**67-c.** **관리 기록(admin_audit)은 `auth.uid()`가 있을 때만 남는다** — 크론(1월 1일 인수인계의 직분 줄)·psql·서버 키 변경은 안 남는다. psql 리허설에서 기록을 보려면 `request.jwt.claims`를 넣어야 하고, 리허설 도중 postgres로 돌아올 때는 claims를 비워야 한다(안 비우면 본인만 고치는 칸 가드 — `notif_off`·`tab_order` — 가 42501). 같은 직분 upsert(팀이 그대로)는 남기지 않는다.

### 폰 바닥·접기 (2026-10-18 · 아이폰 실기기 지적 셋)
**68-a.** **h-full 화면에서 넘친 몫에는 main의 아래 여백(탭바 + safe-area)이 붙지 않는다** — 프로젝트 화면(`needsFullHeight`)의 그래프 판이 그 상자를 넘쳐 흘러, 끝까지 내려도 맨 아래 알약이 탭바 밑에 깔렸다. 판 높이(`depGraphLayout`의 H)는 맞았다 — 모자란 것은 바닥 여백이다. 폰에서 h-full 안에 길게 자라는 것을 두면 **그 뿌리에 main과 같은 아래 여백**(`pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0`)을 준다(`depgraph.jsx` · 검사 `dashfix` '그래프 폰 393').
**68-b.** **스크롤 통 안의 `sticky bottom-0`은 통의 padding 위에 선다 — 그 아래 띠는 비어 있다.** 위키 물어보기 입력 줄과 탭바 사이(main 아래 여백 − 탭바 높이)로 지나가는 말풍선이 비쳤다. 띠를 덮는 것은 `.dab-dock`의 box-shadow(아래로 오프셋 = 퍼짐 → 위로는 안 는다 · 넘침 높이에 안 든다 · main 밖은 잘린다) — 폰만(옆으로도 퍼져 데스크톱 옆 목록을 덮는다). 검사 `wiki` '입력 줄 아래 띠'.
**68-c.** **grid로 접고 펴는 판(`Fold`)은 열을 `minmax(0,1fr)`로, 끝을 시간으로도 낸다.** ① 그냥 grid면 열이 안의 `truncate` 한 줄(nowrap) 전체 폭으로 늘어 해결한 댓글 줄이 업무 창을 가로로 밀었다(폰 +496px). ② transitionend는 안 올 때가 있다(펴기 rAF 전에 다시 접기 · 전이 끊김) — 그 끝만 기다리면 펴진 채 안이 잘리거나(overflow가 안 풀림) 접힌 뒤에도 안을 쥔 채 남는다. 지금은 `FOLD_MS + 120` 시계로도 끝내고, 접힌 끝은 `visibility:hidden`(CSS가 전이 뒤에) + 안을 뗀다. 검사 `modalclose` '해결한 댓글'.
**68-d.** **다 접힌 `Fold`는 판째 뺀다(`.dc-fold[data-fold='closed'] { display: none }`).** 아이폰 Safari에서 해결한 댓글을 펴고 다시 접으면 높이 0 · `visibility:hidden` · 안을 뗀 뒤에도 얼굴·이름 한 토막이 해결됨 줄 밑에 남았다(사용자 지적 2026-10-21 · 데스크톱 크롬 헤드리스로는 재현되지 않는다 — 투명도 전이에 쓰던 층의 그림을 WebKit이 지우지 않은 것으로 본다 · 추정). 펴기는 `opening`에서 0fr로 다시 그린 뒤 rAF 두 번 뒤에 `data-open`을 켜므로 전이는 그대로다. 검사 `modalclose` '해결한 댓글'(접힌 끝 `display:none`).
**68-e.** **접고 펴기에 투명도 전이를 쓰지 않는다 — `Fold`는 height만 Web Animations로 움직인다.** 68-d(판째 빼기) 뒤에도 아이폰에서 토막이 남았다. 사용자 화면 녹화(2026-10-21 · 30fps)를 보면 잘 닫힐 때는 내용이 흐려지며 줄고, 토막이 남을 때는 **한 번도 안 흐려진 채** 높이만 줄다 멈췄다 — 투명도 전이가 쓰는 합성 층이 얼어붙은 것으로 본다(추정 · 헤드리스 크롬·데스크톱 WebKit 18.2로는 재현 안 됨). 그래서 grid 0fr↔1fr + opacity + visibility 전이를 걷고, 지금 높이(px) ↔ 0만 `el.animate`(quint · fill forwards)로 움직인다. 끝은 `finished` 또는 시계 · 도중에 누르면 그 순간 높이에서 되돈다. 검사 `logcheck-dash`(height만 · 투명도 없음) · `modalclose` '해결한 댓글'.

### 늦게 싣는 화면과 Suspense (2026-10-21 · 사용자 지적 — 홈에서 예배·말씀·모임으로 갈 때 한 번에 안 뜬다)
**69-a.** **React는 Suspense 폴백을 한 번 내면 내용을 최소 300ms 늦게 드러낸다(폴백 깜빡임 막기).** 그래서 조각을 이미 미리 받아 둔(viewChunks) 탭도 `lazy`를 거치면
처음 열 때마다 300ms 비었다(배포 빌드 실측 — 조각은 0.5초에 와 있었는데 첫 방문마다 정확히 300ms · 두 번째부터 0). 미리 받은 모듈을 `viewChunks.loadedView`에 들고 있다가
App의 `lazyView`가 **마운트할 때 한 번** 고른다 — 와 있으면 Suspense 없이 바로 그린다(20ms), 아니면 lazy + 공용 뼈대 `ScreenWait`(.12s 늦게 떠오름 · 그 안에 오면 안 비친다).
같은 마운트에서 lazy ↔ 직접을 갈아 끼우지 않는다(컴포넌트 종류가 바뀌어 화면이 새로 선다 — useState 초기값으로 한 번만). 새 늦게 싣는 화면은 VIEW_CHUNKS에 넣고 lazyView로.

### 깊이 · 배경 · 카카오 사진 (UI 다듬기 2차 · 2026-10-27)
**71-a.** **그림자 값은 `:root`의 `--app-shadow-soft`·`--app-shadow-elevated`에 테마마다 있다**(`@theme`의 `--shadow-*`는 그것을 가리킬 뿐). 라이트는 바탕(자색 기운)과 같은 색조 `rgb(46 36 80 / …)`, 다크는 검정을 훨씬 진하게 — 라이트 값을 다크에 쓰면 #191919 위에서 보이지 않아 카드가 바닥에 붙는다. 새 그림자는 이 둘 중 하나를 쓴다(soft = 카드 · elevated = 떠 있는 판).
**71-b.** **홈 인사 글로우(`.home-hero-glow`)는 main의 좌우 여백까지(`-inset-x-3 md:-inset-x-4`) 덮고 아래는 mask로 흐려진다.** 안쪽(`inset-x-0`)에 두면 양옆에 빈 띠가, mask가 없으면 420px 끝에 네모 선이 보였다(다크에서 또렷).
**71-c.** **카카오 썸네일 주소는 `thumb/C…`(가운데 정사각 자르기)다. `R`은 비율을 무시하고 늘린다** — 카카오 프로필 원본은 대개 480×640이라 R220x220이 사진을 납작하게 만들었다(10-23 감사에서 R로 넣고 크기만 확인했다). `tests/logcheck`가 지킨다.
**71-d.** **2차 모션 클래스(index.css 끝 'UI 다듬기 2차 모션')**: `.dc-spring`(스위치 손잡이 · transform만 — `left`로 옮기면 탄성이 안 걸린다) · `.dc-react-pop`(반응을 **켤 때만**) · `.dc-num-roll`(`RollNum` — 처음 그릴 때는 붙이지 않는다 · 붙이면 화면을 열 때마다 숫자가 굴러 들어온다) · `.dc-breathe`/`.dc-squish`(홈 다붓이 · 그림에 이미 `.dc-card` 등장이 걸려 있어 **감싸는 칸**에 건다) · `.dc-lift`(`@media (hover: hover)`만 — 폰에서는 누른 뒤 떠 있는 채로 남는다 · 업무 보드 줄은 상자가 아니라 줄이라 걸지 않는다). **창 뒤 흐림은 넣지 않는다** — 막(`.dc-scrim`)이 opacity로 떠오르는 동안은 backdrop root라 흐림이 끊기고, 다 뜬 순간 툭 켜진다. 막에 직접 backdrop-filter를 걸면 portal 없는 팝오버의 fixed 기준도 바뀐다.
**71-e.** **줄이 미끄러지는 것(`hooks/useFlip.js`)은 `data-flip="<업무 id>"`가 달린 줄을 감싼 칸(ref) 기준으로 잰다**(+ 그 칸의 scrollTop) — 화면 기준으로 재면 사용자가 스크롤한 만큼 모든 줄이 움직인다. 처음 그릴 때는 재기만 한다(등장은 `.dc-row`). 지금 붙은 곳: 표(폰·데스크톱) · 대시보드 마감 구간 목록. 보드 칸은 끌기 라이브러리가 transform을 쓰므로 붙이지 않는다(`data-flip`은 M1 출발점으로만 단다).
**71-f.** **업무 창이 줄에서 자라는 것(`hooks/morph.js`)은 창을 키우지 않고 빈 판(유령)을 키운다** — 글이 든 창을 scale하면 움직이는 동안 글자가 눌리고, 편집기·댓글을 그리는 첫 프레임이 무거워 끊긴다. 유령은 transform만 움직여 합성 단계에서 돈다. 출발점은 누른 순간(pointerdown, 캡처) 잰 `data-flip` 줄이고 **0.8초 안에 같은 업무 창이 열릴 때만** 쓴다 — 검색·알림·주소로 연 창은 예전처럼 열린다. 닫을 때 돌아갈 줄이 화면 밖이면 유령 없이 줄만 잠깐 연한 파랑(`.dc-was-open` · C1).
**유령과 창이 동시에 반투명인 순간을 만들지 않는다**(사용자 지적 2026-10-28 — 창이 떠오르는 동안 유령이 걷혀 그 사이로 뒤 화면이 비쳤다 · 폰은 뒤판이 없어 대시보드가 통째로 겹쳤다). 열 때: 창 자신의 등장(.dc-dialog·.dc-rise)을 끄고(움직이면 도착 자리가 어긋난다) 창은 유령이 85%(크기 98%) 클 때까지 숨었다가 불투명하게 서고, 그 위에서 유령만 140ms에 걷힌다. 닫을 때: 유령이 창 위에서 먼저 짙어지고(66ms) 창은 그때까지 불투명하게 붙들었다가 덮인 뒤 바로 숨긴다(남겨 두면 폰에서 줄어드는 유령 둘레에 창이 보였다). 데스크톱은 창을 품은 뒤판(.dc-scrim)의 걷힘이 창까지 흐리므로 뒤판도 같이 붙든다 — 붙든 애니메이션은 fill forwards라 EXIT_MS 뒤에 푼다(걷히는 사이 다른 업무로 바뀌어 창이 남는 길). 검사 modalclose(시간을 옮기며 잰다).
### 먼저 그린 쓰기와 뒤따르는 에코 (2026-10-27 · UX 감사)
**70-a.** **내 쓰기가 아직 안 끝난 칸은 재조회가 덮지 않는다**(`services/optimistic.pendingCardFields` · `App.syncCard`·`reloadCloud` · `controllers.handleSaveTask`·`handleReorderTasks`). 보드에서 카드를 끌어 놓으면 상태 저장의 실시간 에코(+200ms 모아 읽기)가
아직 안 간 순서(position)를 옛 값으로 들고 와 카드가 옛 칸으로 튀었다가 순서 저장이 끝나면 돌아왔다. 업무 창에서 칸을 빨리 두 번 바꾸면 앞 쓰기의 에코가 중간 값을 한 번 그렸다.
컨트롤러가 보낼 때 그 카드의 칸을 적고(begin) 쓰기가 끝나면 끝낸다. 재조회는 읽기를 시작할 때 `now()`를 받아 두고, **지금 쓰는 중이거나 읽기가 시작된 뒤에 끝난** 칸을 걷는다 —
읽는 도중에 끝난 쓰기는 그 읽기에 실렸는지 모른다(곧 그 쓰기의 에코가 온다). 전체 재조회는 걷는 대신 스토어 값을 싣는다(LOAD_STATE는 통째로 갈아 끼운다). 실패한 쓰기를 되돌리는 것은 여전히 부르는 쪽(`rollbackPatch`)이다.
같은 까닭으로 **같은 카드의 쓰기는 한 줄로 선다**(`cloudSync.cardUpsertCloud`의 `await before` — 예전에는 하위 업무만 기다렸다 · `cardOrderCloud`도 그 카드의 앞 쓰기 뒤에). 검사 `logcheck-task` · `assignees`.

**70-b.** **배열 전체를 쓰는 토글은 줄 세우고, 실패하면 그 한 번만 되돌린다**(`optimistic.createSerialToggles` · `groupsView` 소모임 일정 출석). 칩 하나에 출석 배열 전체를 쓰므로 빨리 누르면 늦게 닿은 옛 배열이 이겼고,
앞 쓰기가 실패하면 "누르기 전 배열"로 되돌려 뒤에 누른 것까지 지웠다. 쓰기는 **보낼 때의 지금 배열**을 보내고, 실패하면 그 사람 칸이 아직 내가 누른 값일 때만 뒤집는다 — 되돌린 배열은 줄의 다음 쓰기가 실어 간다.
지금 배열은 렌더를 기다리지 않게 ref(`attNow`)가 들고 있다가 줄이 비면 놓는다. 검사 `logcheck-task`.

**70-c.** **댓글 고치기·지우기도 실패하면 되돌린다 — 댓글 행 쓰기가 실패했을 때만**(`optimistic.restoreComments` · `controllers.undoCommentWrite`). 예전에는 토스트만 떠서 고친 글·지운 댓글이 화면에만 남았다.
고친 글은 지금 글이 내가 쓴 글 그대로일 때만 전 글로(반응 같은 다른 칸은 지금 것), 지운 댓글은 답글까지 원래 차례에 되살리고, 그 쓰기가 붙인 활동 줄을 걷는다. 뒤따른 활동 줄·멘션 알림의 실패는
댓글이 이미 바뀐 것이라 "활동 기록을 남기지 못했어요"만 띄운다(예전에는 멘션 알림 실패가 "댓글을 고치지 못했어요"로 떴다). 검사 `logcheck-task`.

**70-d.** **예배 노트의 저장·순에 공유는 화면이 먼저다**(`worshipNote.jsx` MyNote `optBody`·`optShared`). 예전에는 서버 왕복이 끝나야 읽기 종이로 넘어가고 세그먼트가 바뀌었다.
보내는 동안의 값을 MyNote가 들고 서버 쓰기가 끝나면 걷는다 — 그때는 부르는 쪽(worshipView)이 돌려준 행을 `setNote`로 이미 세웠다. 실패하면 걷기만 하면 저장된 값으로 돌아가고, 저장은 쓰던 글 그대로
편집기로(`userEditing` — 위 효과가 편집을 닫지 않게). **초안은 서버에 있는 글과 견준다**(보내는 동안에도 남는다 · 성공하면 지운다). 보내는 사이 다른 주보로 넘어가면(`keyRef`) 돌아온 결과로 칸을 건드리지 않는다.
게스트는 실패가 없어 `window.__devFail.note`(worshipView `devNoteGate` · 개발 빌드만 · 약속이면 기다렸다가 거짓이면 실패)로 검사한다(`tests/worship`).

### 토스트 · 툴팁 (UI 다듬기 2차 M6~M9 · 2026-10-27)
**74-a.** **툴팁은 `components/Tip.jsx` 한 벌이고 `data-tip` + `aria-label`로 단다 — `title`을 같이 두지 않는다**(브라우저 기본 툴팁이 겹쳐 뜬다 · 기본 툴팁은 시간을 못 고친다).
App의 `TipHost` 하나가 문서에서 받는다 — 처음 것만 500ms 뒤 .16s로 떠오르고, 떠 있는 동안·닫힌 뒤 400ms 안에는 옆 것이 바로. 마우스와 키보드 초점(:focus-visible)만 받는다(손가락은 안 받는다 — 서식을 켤 때마다 이름이 글 위에 남는다).
지금은 **편집기 서식 줄만** 옮겼다. 앱 곳곳의 아이콘 버튼은 여전히 `title`이다 — 검사 수십 곳이 `button[title="설정"]`·`[title="업무 삭제"]`로 버튼을 잡아서, 옮기면 그 검사를 같이 고쳐야 한다(서식 줄은 word·worship의 `button[data-tip]`으로 고쳤다).
**74-b.** **쓸어 닫기(`hooks/useSwipeAway.js`)는 포인터를 잡지 않는다(setPointerCapture 금지)** — 잡으면 그냥 누른 탭의 click이 안의 버튼(되돌리기 · 알림 열기)이 아니라 바깥 줄로 가서 버튼이 안 눌린다. 손가락은 브라우저가 처음 누른 요소에 저절로 잡아 두므로 밖으로 나가도 move가 온다. 쓸었으면 뒤따르는 click 한 번은 캡처에서 막는다.
손가락만 받는다(마우스는 x·시간). 그래서 **폰에서는 그냥 토스트도 누름을 받는다**(`(hover: none) and (pointer: coarse)` · pan-y) — 4초 동안 토스트 아래는 눌리지 않는다(쓸어서 치우면 된다).
토스트에서는 바깥(`.dc-toast-at` — 묶음 자리 transform)과 안(`.dc-toast-swipe` — 쓸기 transform)을 나눈다. 한 요소에 둘을 걸면 쓸다가 돌아올 때 transform을 비워 묶음 자리가 지워진다. 알림 판 줄은 x 버튼과 같은 `dismiss`를 부른다.
**74-c.** **그냥 토스트는 쌓이고(M7) 가려진 동안 시계가 멈춘다(M9) — 동작 토스트는 둘 다 아니다.** 동작 토스트는 54-a대로 한 자리(새것이 갈아 낌)이고 벽시계다 — 업무 삭제는 `HOLD_MS_ACTION + 300ms` 뒤 서버로 나가므로(54-b) 토스트만 멈춰 두면 이미 나간 삭제에 '되돌리기'가 눌린다.
쌓인 그냥 토스트는 **DOM에 새것이 먼저**다(`querySelector('[data-toast]')`가 가장 최근 것을 잡는다 — 검사들이 그렇게 읽는다). 같은 글이 또 오면 쌓지 않고 맨 앞 것을 새로 띄운다(같은 실패가 연달아 와도 한 장).
묶음 상자(폭 전체)는 누름을 받지 않고, 데스크톱에서는 둘 이상 쌓였을 때만 토스트가 받는다(올리면 펼침) — 상자에 걸면 화면 아래 띠 전체가 막힌다.

### 모션 토대 (UI 다듬기 2차 D · 2026-10-27)
**72-a.** **D4 빈도 사다리 — 이미 들어가 본 화면으로 돌아오면 등장이 150ms · 순번 0**(`hooks/quickEnter.js` · App의 `seenRef`·`screenRef` · `--dur-quick`). 화면이 선 뒤 600ms 동안만 그 안의 `dc-screen/row/card/fade/nav` 애니메이션을 Web Animations로 고친다 — CSS 표시(`[data-again]`)로 하면 한참 뒤 붙는 줄까지 바뀌고, 떼면 남은 지연이 되살아나 끝난 줄이 다시 들어온다. 계산 스타일(`animationDuration`)은 그대로라 검사는 `getAnimations()`의 timing을 본다(`navsmoke` D4).
감사(하루 빈도 · 지금 → 바꿈): 탭 이동 등장(수십 번 · .26~.32s+순번 최대 .6s → 다시 오면 .15s) · 팝오버·대화창·시트(수십 번 · .26/.32/.38s → **둠**: 10-15 '딱딱하게 뜬다'로 맞춘 값 · 57) · 업무 창이 줄에서 자람(.36s → 둠: M1 승인) · 완료 체크 그려짐(.24s+줄긋기 → 둠: 승인된 '이미 있는 것') · 반응 톡(.42s · 켤 때만 → 둠: M4 승인) · 누름 `.dc-press`(.09s → 이미 150 아래) · 잠금·모두 끝냄 그림(드묾 → 제대로 둠).
**72-b.** **스프링 곡선 토큰 `--ease-spring`(linear() 71점 · 강성 170 · 감쇠 13 · 0.7초를 풀어 찍은 값)은 `@supports (transition-timing-function: linear(0, 1))` 안에서만 쓴다** — 모르는 브라우저(사파리 17.2 아래 등)는 `linear()`가 든 선언째 버려 전환이 아예 사라진다. 그래서 `.dc-spring`은 베지어 .42s를 먼저 두고 @supports로 덮는다. 곡선은 시간 비율이라 길이를 바꾸면 흔들림 빠르기도 같이 바뀐다 — 0.7초와 짝이다.
**72-c.** **테마를 바꿀 때는 그 순간만 `html.dc-theme-swap`으로 모든 전환을 끈다**(D8 · `layout.jsx ThemeMenuItem`). 붙이고 → `dataset.theme` → `getComputedStyle`로 새 색을 한 번 계산시킨 뒤 → rAF 두 번 뒤에 뗀다. 계산을 건너뛰면 떼는 순간 옛 색에서 전환이 시작되어 얼룩이 그대로다. 테마를 바꾸는 새 자리가 생기면 같은 순서를 따른다(`navsmoke` D8).
**72-d.** **줄바꿈은 `text-wrap-style`(longhand)만 준다** — 제목 `balance`만(본문 `pretty`는 2026-12-06에 뺐다 — 사파리는 pretty로 문단 전체 줄 길이를 고르게 맞춰, keep-all과 겹치면 줄마다 오른쪽이 크게 빈다 · index.css base · `:where`라 아무 클래스가 덮는다 · contenteditable 안은 뺀다 — 치는 동안 앞 줄이 흔들린다). 줄임말 `text-wrap: balance`는 접기 여부(text-wrap-mode)까지 wrap으로 덮어, 부모의 nowrap(truncate)을 물려받던 제목이 두 줄이 된다. 한국어는 body의 `word-break: keep-all`과 같이 간다. 홈 쇼케이스 설명은 줄 나눔을 사용자가 정했다 — span이라 걸리지 않는다(`handoff` D6·D11).

### 면 — 모서리 · 그림자 · 선 · 끝 흐림 · 종이 결 · 칸 모양 (UI 다듬기 2차 S2~S11 · 2026-10-27)
**73-a.** **그림자 색조는 `--app-shadow-tint`(rgb 세 값) 한 곳이고, 두 단의 식은 `:root, .shadow-tint`에 적는다**(index.css '그림자 식'). 사용자 속성 안의 `var()`는 **그 속성을 적은 요소에서 풀려** 값으로 내려간다 —
식을 뿌리에만 두면 칸에서 색조를 바꿔도 이미 풀린 그림자가 내려와 물들지 않는다. 영역 색이 있는 칸은 `.shadow-tint`를 달고 `--app-shadow-tint`만 바꾼다(지금은 절기 색 예배 카드 —
`--season-*-sh` · 소모임·성경은 영역 색이 아직 없다). 색조 **숫자**를 바꿀 때(C3)는 `--app-shadow-tint` 두 줄(라이트·다크)만 고친다. 빛은 위에서 하나 — 새 층도 x 0 · y만 아래로(handoff S5가 단정).
S2 모서리: 떠 있는 판(팝오버·메뉴·창) 12px(`rounded-lg`) · 폰 시트 16px · 카드 12px(옛 10px). 10px로 남은 것은 큰 버튼과 업무 잠금 판(시안 ⑨ — handoff '잠금'이 단정)뿐이다.
**73-b.** **데스크톱 상단 바(TopNav)는 로고·내 얼굴만 옅게(.8 · .6) 쉬고 바에 마우스를 올리면(`group/bar`) 또렷하다** — 메뉴 글자는 이미 muted라 더 낮추지 않는다(faint는 바탕 위 4.5:1 아래).
쉬는 옅음은 `[@media(hover:hover)]`에만 — 터치 아이패드는 올릴 마우스가 없어 늘 옅게 남는다. 프로필 판이 열려 있는 동안은 얼굴을 또렷하게 둔다. **다붓이 알약은 물러나지 않는다**(입구). 굵기는 바꾸지 않았다(켜고 끌 때 폭이 바뀌어 옆 메뉴가 밀린다).
**73-c.** **업무 창 칸(TaskProps · 보기의 속성 줄)은 묶음 사이 한 줄만**(`data-prop-group` · line 55%) — 보기의 뒤 묶음(선행 업무·일정)이 다 비면 `empty:hidden`으로 판째 숨는다(빈 선 하나가 남지 않게).
**쓰는 칸은 바탕(surface-hover · 테두리 투명), 고르는 칸은 테두리**(S11) — 담당자 찾기 칸·설정의 이름·프로젝트 이름은 바탕, 날짜·선행 업무 select는 테두리. 초점은 둘 다 accent.
**73-d.** **양끝 흐림(`hooks/useEdgeFade.js` · `FadeRow`)은 class가 아니라 data 속성(`data-x-fade` · `data-fade-l/r`)을 단다** — 리액트가 그 줄의 className을 다시 쓰면 훅이 붙인 class가 지워진다.
넘칠 때만 마스크(50-d와 같은 까닭) · 칩이 늘고 줄면 MutationObserver가 다시 잰다. 보드 네 칸의 `.x-fade-edge`(오른쪽만 32px)는 그대로다. 마스크는 줄의 테두리까지 흐린다 — 주보 탭 줄(아래 선이 탭 표시의 바닥)에는 걸지 않았고, 폰 프로젝트 탭 줄은 위 선이 넘칠 때 끝에서 같이 옅어진다(받아들였다).
**73-e.** **붙었을 때만 머리 선(`.stuck-edge`)은 CSS 스크롤 상태 질의다** — 머리 자신이 `container-type: scroll-state`이고 선·그림자는 그 머리의 `::after`가 갖는다(컨테이너는 자기 자신이 아니라 자식·가상 요소만 질의로 칠할 수 있다).
`::after`의 opacity만 움직인다(box-shadow를 전이하지 않는다). 모르는 브라우저(사파리)는 @supports 밖의 `inset 0 -1px` 늘 선 — 지금과 같다. 머리에 `border-b`를 다시 달지 않는다(두 줄이 된다).
**73-f.** (걷음 2026-10-28 — 사용자 결정 '노트·주보 종이 결은 기존처럼'. 종이 결 판 `.paper-grain`과 굽는 길의 `isGrain` 거르기를 함께 걷었다. 번호는 비워 둔다.)
### 시트 · 넘김 · 스크롤 (UI 다듬기 2차 M10~M16 · 2026-10-27)
**75-a.** **폰 업무 창을 끌어 내려 닫는 손잡이는 머리줄 하나다**(`hooks/useSheetDrag.js` · `modals.jsx` `[data-sheet-grab]`). 창 전체에 걸면 본문 스크롤·편집기 끌기·댓글 칸과 다툰다.
손가락만 받고(마우스는 ✕·닫기), 머리줄 안의 버튼·글 칸에서 시작한 누름은 끌기가 아니다. 닫을 때 **`useLeave`의 걷는 모양(.dc-rise.dc-out — 20px 아래로 가며 흐려짐)을 그대로 두면
손이 놓인 자리(수백 px 아래)에서 창이 20px 자리로 튀어 올라간다** — `data-flung`으로 그 애니메이션을 끄고 창은 인라인 transform으로 아래로 마저 내려가며, `leave(fn, 500)`이 그만큼 기다린다(`useLeave`에 기다림 길이 인자를 붙였다).
줄로 줄어드는 유령(morph · 71-f)은 이 길에서 쓰지 않는다. 저장 안 한 새 업무면 닫지 않고 제자리로 돌아와 ✕의 확인을 연다. 검사 `modalclose`(M10).
**75-b.** **아이폰 시트 곡선(500ms · `--ease-sheet`)은 폰 아래 시트의 등장에만**(M12 · `.dc-sheet-up`·폰의 `.dc-sheet-dialog` · index.css 맨 끝 구역). 닫힘은 `--dur-exit` 그대로(닫힘이 열림보다 짧다).
폰 업무 창(.dc-rise)의 등장은 전면 창이 28px 떠오르는 모양이라(57-f) 시트가 아니다 — 이 곡선을 주지 않았다. 끌기에서 돌아오고 마저 내려가는 것만 같은 곡선이다.
**75-c.** **성경 장 쓸기는 가로/세로를 10px에서 한 번만 정하고, 넘기면 카드가 마저 빠진 뒤 `flushSync`로 장을 바꾸고 나서 카드를 되돌린다**(M14 · `wordBible.jsx` useSwipe).
되돌림을 장 바꿈보다 먼저(또는 같은 틱의 보통 setState와) 하면 새 장이 그려지기 전 한 프레임 동안 옛 장이 가운데로 튀어 돌아온다. 새 장은 예전 그대로 `Swap`(28px · 사용자 피드백 2026-09-02의 값)이 들인다.
카드를 오른쪽으로 옮기면 main의 가로 스크롤 폭이 늘어난다 — 옮기는 동안만 쓸기 칸에 `overflow-x: clip`(.dc-turn-clip · hidden이 아니라 clip이라 스크롤 통이 생기지 않아 sticky 화살표가 그대로). 늘 걸면 카드 옆 그림자가 잘린다.
쓸기 칸은 `touch-action: pan-y pinch-zoom`이다(none·pan-x는 `tests/word`가 막는다 — 세로 굴리기를 죽인다). move가 없는 쓸기(합성 이벤트)는 예전처럼 놓은 자리로만 판단한다. 검사 `word`(M14).
**75-d.** **달 넘김(M13)은 View Transitions가 아니라 복제 + Web Animations다**(`hooks/pageTurn.js` · `calendar.jsx` shift). View Transitions의 그림은 맨 위 층에 그려져 부모 overflow로 잘리지 않아,
45% 밀린 달력이 옆 목록·머리 위로 지나간다(자르려면 겹친 묶음이 필요하고 사파리·카카오 인앱이 다 받지 않는다). 복제는 `data-*`·`id`를 걷고 `inert` — 안 걷으면 `[data-cal-cell]`을 찾는 코드·검사가 복제를 잡는다.
상태 바꿈은 `flushSync`로 곧바로 그린다 — React가 **같은 격자 요소**에 새 달을 그려야 그 요소에 들어오는 애니메이션을 걸 수 있다(격자에 key를 주면 깨진다).
나머지 넘김(성경 장 · QT 날짜 · 잔디 달)은 이미 `Swap`(bibleParts · 28px · 사용자 피드백으로 정한 값)으로 방향이 있어 그대로 두었다. 예배 주보에는 날짜 앞뒤 넘김이 없다. 검사 `calfit`(M13).
**75-e.** **긴 목록이 보일 때 들어오는 것(M16 · `hooks/useRevealRows.js`)은 인라인 style로 건다** — 줄에 `.dc-row`(fill both) 등장 애니메이션이 있으면 클래스의 opacity가 그 애니메이션에 덮이고,
className으로 걸면 React가 줄의 className을 다시 쓰는 순간(펼침·고름) 등장 애니메이션이 처음부터 다시 돈다. 처음 잴 때 **한 픽셀도 안 보이는** 줄만 숨긴다(15%로 가르면 화면 끝에 걸친 줄이 깜빡 사라진다).
알림 판 줄은 쓸어 닫기(74-b)와 같은 요소의 transform·opacity를 쓰므로, 들어온 뒤에는 인라인 값을 모두 비운다. 검사 `roster`(M16).
**75-f.** **읽은 만큼 차는 막대(M15 · `components/ReadBar.jsx` · `.dc-read-bar`)는 스크롤 위치를 직접 읽어 칠한다**(scroll 이벤트 → 한 프레임에 한 번 scaleX). 처음에는 CSS 스크롤 타임라인(`scroll(nearest block)`)이었는데 폰에서 관성 스크롤을 손가락으로 멈추는 순간 막대가 확 줄었다(사용자 지적 2026-10-28) — 다시 타임라인으로 바꾸지 않는다. 붙은 곳은 성경 장·위키 장뿐이다 — 예배 노트는 넣었다가 뺐다(사용자 결정 2026-10-28).
막대는 높이 2px · 아래 여백 -2px로 자리를 차지하지 않는다(읽기 = 편집 줄 위치를 재는 검사가 있다).
**sticky `top: 0`은 main의 안쪽 여백 아래에 붙는다** — 그대로 두면 막대가 머리에서 10~14px 떨어져 서고 그 위로 글이 지나간다. 그래서 top을 main의 pt(App.jsx `pt-2.5 md:pt-3.5`)만큼 음수로 준다 — main 여백을 바꾸면 같이 바꾼다.
노트 종이(`NoteSheet`)는 그림으로 내보내는 부품이라 막대를 그 안에 두지 않는다 — 감싸는 읽기 칸에 둔다.
**75-g.** **뒤 화면 물러남(M11)은 하지 않았다** — 업무 창(TaskModalShell)이 앱 뿌리 **안**에서 그려져 뿌리를 scale하면 창까지 줄고, 뿌리는 바탕을 칠하지 않는다(뒤의 -z-10 글로우를 가리지 않으려고)라
물러나는 '한 장'을 그릴 바탕이 없으며, 하단 탭바(`fixed`)가 뿌리 안에 있어 기준 박스가 바뀐다. 게다가 폰 업무 창은 불투명 전면 창이고 투명도가 45ms에 다 차서(57-f) 물러남은 끌어 내릴 때만 보인다.
하려면 창을 body 포털로 빼고 뿌리에 바탕·글로우 층을 다시 짜야 한다.

### 색 (UI 다듬기 2차 C2~C11 · 2026-10-27)
**77-a.** **중립 회색은 따뜻한 회색이다(C3) — 자색 기운(#f6f5f7 계열 · 로그인 글로우에 맞춘 옛 결정)은 사용자가 2026-10-27에 뒤집었다.** canvas·surface-hover·line·muted는 시안 값, ink·secondary·faint·태그 회색·진행 바 회색·다크 surface는 제 밝기(OKLCH L)를 지키고 색조만 그 가족(h≈80~90)으로 옮겼다. 그림자 색조 `--app-shadow-tint`도 55 42 28(다크 8 6 3)로 맞췄다. 절기 그림자(`--season-*-sh`)는 절기 색이라 그대로다.
같은 값을 손으로 옮겨 적은 곳이 있다 — `paper.jsx PAPER`·`sunGuide.jsx`·`ClubQr.jsx`(늘 밝은 종이) · `index.html`(첫 그림 바탕 · theme-color) · `coedit/view.js SURFACE`. 토큰을 바꾸면 여기도 같이. **라이트 surface #fffdfc는 그대로**(이미 따뜻한 흰색 · 주보 종이·공동 편집 표면·worship 굽기 비교가 그 값을 쓴다). 로그인·새가족 카드(`LoginScreen`·`newcomerCard`)는 자기 글로우와 한 벌인 공개 화면이라 옛 값 그대로 뒀다.
**77-b.** **hover·눌림은 accent에서 계산한다(C4)** — `--app-accent-strong` = accent + 검정 12%(hover), `--app-accent-press` = 24%(눌림 · `bg-accent-press`). 식은 `:root`에만 적는다: 다크도 `:root` 요소라 `--app-accent`만 바꾸면 그 자리에서 다시 풀린다(다크 블록에 다시 적지 않는다 — 적으면 손으로 적은 색으로 돌아간다). logcheck-dash 대비 검사는 다크 줄을 `--app-accent: #…; --app-accent-text`로 찾는다.
**77-c.** **칩 아홉 색(`--app-tag-X` · `-fg`)은 바탕·글자를 한 단씩 올린 값이다(C6) — 짝 대비 4.5:1 이상과 바탕끼리 갈림은 handoff C5·C6이 숫자로 지킨다.** 바탕끼리 OKLab 거리 .02 이상 · 카드(surface)와 .08 이상. 따뜻한 회색(77-a) 뒤로 회색과 갈색이 붙어(옛 거리 .007) 갈색만 채도를 더 올렸고, 다크 갈색은 주황·노랑과 붙지 않게 색조를 붉은 쪽(h 35)으로 뒀다. 새 색을 더하거나 한 짝을 고치면 이 두 단정이 먼저 본다. 손으로 옮긴 짝: `sunGuide RED`(red-fg) · `paper.check`(green-fg).
**77-d.** **P3 화면(C8)은 바탕 빛 · `--app-brand-grad` · 다붓이 고리만 `color(display-p3 …)`로 다시 적는다** — `@supports (color: color(display-p3 1 1 1)) { @media (color-gamut: p3) }` 안. 값은 sRGB 색의 OKLCH 밝기·색조 그대로 채도만 1.3배(P3 안). 글자·칩·버튼은 건드리지 않는다(대비 단정이 sRGB 값을 잰다).
바탕 빛의 `color-mix`는 **`in display-p3`**로 섞는다 — `in srgb`면 섞은 결과가 sRGB 값으로 계산돼 P3로 적은 의미가 흐려진다(handoff C8이 계산값에 display-p3가 남는지 본다). **다붓이 고리 P3 규칙은 원래 `.dab-ring`보다 뒤에** 둔다(같은 특정성 — 앞에 두면 sRGB가 이긴다). 헤드리스 검사는 `Emulation.setEmulatedMedia`의 `color-gamut`으로 본다.
**77-e.** **역할 표(C9 역할 먼저 · C7 10단)는 index.css '역할 표' 주석 한 곳이고, 그 안의 `--이름 #라이트/#다크`는 handoff가 실제 값과 맞는지 잰다** — 토큰을 바꾸면 표도 같이 고친다(표만 낡으면 C7·C9 단정이 깨진다). 표의 형식(`--이름 #hex/#hex`)을 바꾸면 검사가 줄을 못 읽는다(40줄 미만이면 깨진다).
화면 className에 hex(`bg-[#…]`)나 Tailwind 원색 팔레트(`bg-gray-100`)를 쓰지 않는다 — 다크에서 안 따라온다. 예외는 표 아래 목록(늘 밝은 종이 · 공개 화면 · 파일 종류 색 · 브랜드 마크 · 절기 색)이고, className 검사는 공개 화면 둘(`LoginScreen`·`newcomerCard`)만 건너뛴다.
**C2(세 값 → 계산)는 표·검사까지만 했다**: 계산식으로 바꾸면 토큰 계산값이 hex가 아니라 `oklch(…)`/`color(srgb …)` 문자열이 되어 hex를 읽는 검사·사본(navsmoke 첫 그림·logcheck-dash 대비·handoff C5·`paper`·`index.html`·`coedit SURFACE`)이 같이 흔들리고, 따뜻한 회색 가족의 색조가 밝기마다 80~92로 달라 색조 하나로는 C3 값을 8비트까지 같게 못 낸다. 고대비 테마를 만들 때 다시 본다.
**77-f.** **다 찬 순간의 빛(C11)은 끝낸 몫 막대(`Bar`의 color가 `var(--app-brand-grad)`)에만, 보는 동안 100% 아래→100%가 되는 순간에만 한 번 지나간다** — 처음부터 100%로 뜬 막대는 조용하다(D4 · 대시보드를 열 때마다 번쩍이지 않게). 규칙 밖(강조색은 파랑 하나 · 승인 2026-10-27)이라 막대 두께(3~4px) 안에만 쓴다 — 큰 판·버튼에 옮기지 않는다.
시안은 배경 위치(@property)를 움직였지만 여기서는 빛 띠 한 장(`.dc-bar-sweep`)을 **transform으로 민다**(같은 값 · 합성만 · 통이 `overflow: hidden`으로 자른다 — 통에 `relative`가 있어야 띠가 통 안에 선다). 진척도 칸은 폰·데스크톱 두 벌이 그려지고 한쪽이 숨는다 — 숨은 쪽은 애니메이션이 돌지 않아 `animationend`가 안 오므로 1.6초 시계로도 걷는다. 움직임 줄이기면 띠를 그리지 않는다.
**C10(모임마다 색조)은 하지 않았다**: 소모임·순(`groups` 표)에 색 칸이 없고 코드에서 이름으로 색을 정하는 곳도 없다 — 색조를 고르려면 새 칸(마이그레이션)과 그 색을 고르는 화면·문구가 필요하다(사용자에게 물을 것).
### 움직임 M17~M21 (UI 다듬기 2차 · 2026-10-27)
**76-a.** **회색 토글의 글자색은 버튼 color가 아니라 글 칸(`.dc-seg-l`)의 진한 겹(::after)을 흰 칸 자리로 잘라 바꾼다**(`segmented.jsx` `segClip` · 시안 M17 · 규칙 밖 clip-path — 승인).
버튼 color를 누르는 순간 바꾸면 흰 칸이 .3s 동안 미끄러지는 사이 글자가 먼저 진해져 칸과 글이 어긋났다. 겹은 `content: attr(data-l)`이라 **글이 문자열인 칸만** 된다(아이콘·요소 칸은 예전처럼 버튼 색) —
요소를 복제해 겹을 만들면 버튼의 `textContent`가 두 번 읽혀 검사 수십 곳이 깨진다. 흰 칸과 겹은 **같은 길이 토큰(`--dur-seg-slide`)·quint**여야 가장자리가 같이 간다(둘 다 px 값 보간).
겹의 바탕은 `--app-seg-on`(흰 칸 색)이라 아래 흐린 글자를 덮는다 — 잘리는 영역이 흰 칸 안이라 바깥에 칠이 새지 않는다. 버튼의 `style.color`(segStyle)는 그대로 둔다(`dashfix`가 읽는다 · 보이는 색은 글 칸이 정한다).
clip-path는 글 한 줄 크기라 작다. 검사에서 `inset()` 계산값은 줄인 꼴(`inset(0px -12px round 4px)`)로 읽힌다 — 넷으로 펴서 잰다(`tests/dashfix` M17).
**76-b.** **사진 드러남(`.dc-reveal-in`)은 전이가 아니라 애니메이션이고, 받기 전에는 clip-path로 숨기지 않는다**(시안 M18 · 규칙 밖 clip-path — 승인 · 업무 첨부 썸네일 `SmartImage reveal` · 주보 표지 `CoverImg`).
① 다 잘린 clip-path(`inset(0 0 100% 0)`)로 숨겨 둔 `loading="lazy"` 그림은 **브라우저가 안 보이는 것으로 쳐서 영영 받지 않았다**(썸네일이 뼈대에 굳는다) — 받기 전에는 예전 opacity-0 그대로다.
② 전이로 하면 사진이 첫 프레임 전에 다 오는 경우(작은 그림·blob) '처음 모양'이 계산된 적이 없어 전이가 서지 않는다 — 애니메이션은 클래스가 붙는 순간부터 돈다.
③ **붙는 순간 이미 다 받은 사진(ref에서 `complete && naturalWidth`)은 드러냄 없이** 그냥 선다 — 목록을 오갈 때마다 같은 표지가 다시 열리면 '새로 온 것'처럼 보인다. SmartImage는 효과가 상태를 'loading'으로 되돌리므로 캐시 판정을 주소로 든다.
자리는 부르는 쪽이 미리 잡은 칸(썸네일 h-20 w-20 · 표지는 absolute)이라 아무것도 밀지 않는다. 미리보기 창·본문 그림은 넘기지 않았다(그대로 opacity). 검사 `tests/worship` M18(앱 react로 직접 그려 프레임마다 잰다) · `drivesync`(첨부 썸네일에 reveal).
**76-c.** **알림 종은 새 알림이 올 때만 흔들린다**(`notificationBell.useBellRing` · 시안 M19). 처음 그릴 때(클라우드는 첫 목록을 받은 때 — 그 전의 빈 목록을 기준으로 삼으면 첫 목록이 통째로 '새 것'이다)는
본 id를 적기만 하고, 그 뒤에 **본 적 없는 id의 안 읽은 줄**이 shown(끈 종류를 거른 목록)에 생길 때만 센다 — 읽음·지우기로 줄 때, 지금 보던 업무라 읽음으로 들어온 줄, 꺼 둔 종류는 흔들지 않는다.
다시 돌리는 것은 `key`(종 `b{n}` · 숫자 `n{n}`)를 바꿔 다시 붙이는 것이다. 클라우드 종은 게스트 스위트에 없어 `tests/navsmoke`가 게스트 종을 앱 react로 직접 그려 잰다.
**76-d.** **보드 카드는 누르는 순간 들린다(`boards.pressLift` · `.dc-press-up` · 시안 M20) — `transform`이 아니라 `scale` 속성이다.** `.dc-card` 등장 애니메이션이 fill `both`로 transform을 쥐고 있어
transform으로 주면 먹지 않는다(`.dc-lift`가 translate를 쓰는 것과 같은 까닭). 클래스는 DOM에 바로 붙인다 — 상태로 두면 누를 때마다 카드가 다시 그려진다(9-bm). 끌기가 시작되면 React가 className을 통째로 다시 써서 저절로 내려온다.
① 카드 자신이 `role="button"`(dnd-kit attributes)이라 '안쪽 버튼이면 들지 않는다'를 `closest('[role=button]')`로만 보면 카드 전체가 걸러진다 — 만난 것이 카드 자신이 아닐 때만 거른다.
② 놓을 때는 전이 없이 내려온다(누른 채 놓으면 곧 업무 창이 열리고, 창이 자라는 출발점은 morph.js가 pointerdown 캡처에서 — 들리기 전에 — 이미 쟀다).
③ **손가락은 100ms 뒤에 든다**(시안은 즉시) — 보드를 굴리려고 카드에 닿을 때마다 들렸다 떨어지면 깜빡인다. 굴리기는 그 안에 pointercancel이 와서 들지 않는다. 실기기에서 손맛을 볼 것.
'순 옮기기'는 끌기가 아니라 고르기 목록(MenuPick)이라 붙일 곳이 없다. M21(가벼운 것은 도중에 · 위험한 것은 손 뗄 때)은 이미 그 흐름이라 바꾸지 않았다 — 보드는 끄는 동안 칸·칩·카드 자리가 밝아지고
놓을 때 저장한다(dnd-kit onDragEnd), 쓸어 닫기(useSwipeAway)는 따라오다가 손을 뗄 때 90px·튕김으로 정한다. 검사 `tests/dragdesk` M20.
**78-a.** **줄·카드 등장 순번은 `hooks/stagger.js` `staggerMs(i, 첫 간격)` 한 벌이다**(M22) — 첫 간격은 그 목록이 쓰던 값(22·30ms) 그대로, 다음부터 0.78배씩 줄고 14ms 아래로 안 내려가며 출발은 260ms에서 멈춘다(시안 값).
예전 `Math.min(i, 12) * 22`는 열세 번째 줄부터 다 같이 264ms에 섰다. 첫 렌더에서만 순번(useEnterStagger)·다시 온 화면은 순번 0(72-a)은 그대로 — 값만 바뀐다.
보드 카드(`boards.jsx`·`welcomeBoard.jsx` DraggableCard의 `Math.min(index, 10) * 24`)는 끌기 코드와 같은 줄이라 이번에 두었다. 홈 카드 넷(`i * 40`)·쇼케이스·다붓이 칩은 짧은 묶음이라 그대로. 검사 `logcheck-dash`(M22).
**78-b.** **자리를 옮기는 움직임만 `--ease-move`(cubic-bezier(.65, 0, .35, 1) · 천천히 출발해 천천히 선다)**(M23) — 줄 재정렬 FLIP(`useFlip.js`)과 업무 창이 줄에서 자라고 돌아가는 유령(`morph.js`)이 `easeMove()`로 읽는다.
등장·퇴장은 그대로 quint(핸드오프 규칙의 'ease-in 금지'는 등장·퇴장 얘기다 — 옮기기는 이미 화면에 있던 것이라 출발이 느려도 늦게 뜨는 것으로 읽히지 않는다).
곡선을 바꾸면 **morph의 엇갈림 박자도 같이** 옮긴다 — quint는 40%에 9할을 갔지만 이 곡선은 70%에야 9할이라, 옛 박자(창 40%부터)로 두면 다 자라지 않은 유령 위로 큰 창이 먼저 떴다(지금: 창 60% · 유령 65% · 닫을 때 유령 75% · 연한 파랑 80%). 검사 `handoff`(M23).
**78-c.** **상태가 바뀔 때 흐림(M25 · `components/BlurSwap.jsx` · `.dc-swap-out/in`)은 규칙 밖(filter)이라 작은 칸에만 쓴다** — 지금은 업무 표 상태 칩과 업무 창 보기의 상태 칩 글자뿐이다. filter는 그 칸을 따로 한 장 그려 합성하므로
넓은 판(탭 내용 · 다붓이 답 전체)에 걸면 그리기가 무겁고 글자 전체가 번져 보인다. 2px · 300ms ease-in-out으로 옛 값과 새 값이 겹쳐 빈틈을 가린다. 옛 값은 `absolute`·`aria-hidden`이라 폭은 곧바로 새 값을 따르고 읽기 프로그램에는 새 값만 읽힌다.
옛 값은 `animationend`로 걷고, 오지 않으면(취소 · 리액트에는 onAnimationCancel이 없다) 400ms 타이머로 걷는다 — 움직임 줄이기면 아예 남기지 않는다(JS). 그 칸의 textContent를 재는 검사는 300ms 뒤에 잰다. 검사 `modalclose`(M25).
**78-d.** **다붓이 기다림은 두 점(`.dab-orbit` · M24)이다 — 위키 다붓이 답 기다림과 순 가이드 다시 만들기 두 곳.** 점 색은 값을 따로 적지 않고 `--app-brand-grad`를 점마다 20배로 늘려 왼끝(파랑)·오른끝(분홍)만 보이게 한다 —
그라데이션 값을 바꾸면(C 색 묶음 · 다크) 점도 따라간다. 움직임 줄이기면 첫 박자(좌우 6px로 벌어진 두 점)에 멈춘다. 옛 `.dab-dots`(점 셋)는 걷었다. 검사 `wiki`(M24) · `groups`(가이드 기다림 두 점).
### 브라우저 기본 팝오버 D9 (UI 다듬기 2차 · 2026-10-28)
**79-a.** **브라우저 기본 팝오버(`usePopover({ native: true })` · `.dc-pop-native`)는 지금 알림 판 하나만 켠다** — 폰 사파리·카카오 인앱 실기기에서 본 뒤 다른 판으로 넓힌다.
`nativePopover()`가 popover(`showPopover`) · `transition-behavior: allow-discrete` · `@starting-style`을 **셋 다** 알 때만 이 길이다(@starting-style은 CSS.supports로 못 물어 규칙 하나를 넣어 보고 남는지 본다).
하나라도 모르면 예전 `.dc-pop`·`.dc-out` 길 그대로 — 퇴장 전이를 모르는 브라우저(사파리 17.0~17.3)에서 팝오버만 쓰면 닫을 때 툭 사라져 지금보다 나빠진다.
① **`popover="manual"`이다(auto 아님)** — 바깥 누름·Esc는 지금처럼 `useDismiss`가 정한다. auto의 가벼운 닫기는 종을 다시 누를 때 pointerdown에 닫고 click에 곧 다시 연다.
② 브라우저 기본 `[popover]`(inset 0 · margin auto · padding · 글자색 CanvasText)를 `.dc-pop-native`가 걷는다 — 걷지 않으면 bottom 0이 남아 판이 max-height까지 늘어난다. 자리는 그대로 인라인 left/top(맨 위 층의 fixed 기준도 화면이라 좌표가 같다).
③ 판은 ref가 붙는 순간 `showPopover()`로 띄운다 — 그런데 **판 안 자식의 레이아웃 효과는 부모 ref보다 먼저 돈다**. 그 사이 판은 display: none이라 자식이 자기 높이를 재면 0이다
(알림 판 `useSmoothHeight`가 0을 잡아 판이 0에서 자랐고, 첫 줄까지 M16 '들어옴'을 탔다) — 안 보일 때(`getClientRects()`가 비면) 재지 않는다. 다른 판으로 넓힐 때 그 판 안에 자기를 재는 자식이 있는지 본다.
④ 닫히면 `hidePopover()`로 퇴장 전이(opacity·transform + overlay·display allow-discrete · --dur-exit)를 걸고 EXIT_MS 뒤 걷는다(usePresence 그대로). 값은 `.dc-pop`과 같다(앵커 쪽 4px · .96/.97 · quint · 원점 --pop-origin) — 두 길이 같아 보인다. 시안 D9의 8px·.22s는 가운데 대화창 예시라 옮기지 않았다.
⑤ 맨 위 층이라 판은 z-index와 상관없이 업무 창·토스트보다 위다 — 알림 줄을 눌러 업무 창이 열리면 걷히는 180ms 동안 판이 창 위에 있다(시안 D9가 말한 '닫히는 동안에도 맨 위').
검사 `handoff` D9(맨 위 층 · 등장 전이 · 자리·폭 · 판 안 M16·S7·M8 · Esc 퇴장 · 안/바깥/종 다시 누름 · `showPopover`를 지운 대체 길) · `navsmoke`(폰 좌우 16px · M19 종).
**79-b.** **꾹 눌러 확정(`ConfirmPopover`의 `hold` · `HoldButton`)은 되돌릴 수 없는 두 곳만 — 주보 삭제·계정 합치기**(UI 다듬기 2차 M26 · 사용자 결정 2026-10-28 · 문구 '꾹 눌러 삭제'·'꾹 눌러 합치기').
확인 판은 그대로 두고 확정 버튼만 바꿨다(판을 없애면 무엇이 사라지는지 말할 자리가 없어진다). 1.2초 · scaleX만 · **막대는 WAAPI(`el.animate`)로 돌린다** — rAF로 프레임마다 칠했더니 화면이 바쁠 때 중간중간 끊겼다(사용자 지적 2026-10-28). 떼면 그 자리(currentTime)에서 220ms에 돌아간다 · 떼기·취소·포인터 놓침·초점 잃음이 모두 멈춤이다(`setPointerCapture` — 손가락이 버튼 밖으로 미끄러져도 같은 버튼이 받는다).
막대는 검정 25% — 다크의 옅은 빨강 바탕에서도 글자 4.84:1(현재색으로 칠하면 라이트가 4.59로 낮다). 폰 길게 누름의 문맥 메뉴·글자 선택은 `contextmenu` 막기·`select-none`·`-webkit-touch-callout:none`으로 끈다.
### 그래프 뷰 (UI 다듬기 2차 G · 2026-10-28)
**80-a.** **그래프 선은 알약 가장자리에서 가장자리로 가는 흐름 방향 S곡선 + 작은 화살촉이다**(G1·G2 · `depgraph.jsx` `edgeGeom` · 시안 값 그대로). 두 알약이 옆으로 10px 넘게 떨어져 있으면 가로로 나가 가로로 들어가고, 아니면 세로로 —
나가는 끝은 가장자리 1px 밖, 들어가는 끝은 1.5px 밖에 화살촉(길이 5 · 반폭 3)이 서고 선은 그 4px 뒤에서 멈춘다(곡선 손잡이 = 거리의 절반 · 최소 16/12). 예전 중심끼리의 위로 휜 곡선 + 끝 점은 알약 밑으로 깔려 방향이 안 보였다.
색: 선행이 끝났으면 초록(.75) · 아니면 `--dg-edge`(라이트 faint .5 · **다크 muted .8** — G24, 다크의 faint .5는 바탕에 묻혔다) · 둘 다 안 끝났는데 선행 마감이 후행 마감보다 늦으면 `--app-tag-red-fg` .9(G6 · **마감이 둘 다 있을 때만** — 빈 마감을 문자열로 견주면 빨강이 된다).
선 key는 `선행id>후행id`다(인덱스였다) — 이미 그려진 판에 새로 생긴 선만 `.dg-edge-new`(pathLength 1 · `dc-draw` .6s quint)로 그려진다(G19). 첫 그림·폭이 바뀐 다시 짜기에는 없다(지난 선 목록과 id로 견준다). 화살촉은 처음부터 서 있다(시안 그대로). 검사 `dashfix` 'G1·G2'·'G6'·'G19'·'G24'.
**80-b.** **그래프 강조는 사슬 전체이고, 마우스 호버 · 키보드 초점 · 폰 첫 탭 세 길이 같은 강조를 켠다**(G4·G8·G9 · `depgraph.jsx` `lit`). 사슬 = 고른 업무에서 앞으로 이어진 선행 전부 + 뒤로 이어진 후행 전부 ·
선은 **같은 쪽 사슬 안의 선만** 켠다(선행 쪽끼리 · 후행 쪽끼리 — 형제 갈래(장소 답사 → 포스터)는 흐린 채로).
① 폰(손가락·펜)은 첫 탭이 강조, 같은 알약을 다시 탭하면 업무 창이다 — 포인터 종류는 알약의 pointerdown에서 기억한다(드래그의 onPointerDown을 감싸 부른다).
마우스 클릭·키보드(`click`의 detail 0)는 예전처럼 바로 연다. 판 빈 곳(판 div 자체)을 누르면 걷힌다.
② 초점 강조는 **`:focus-visible`일 때만** 켠다 — 손가락 탭도 버튼에 초점을 주는데, 그걸로 강조가 켜지면 첫 탭의 click이 '이미 강조된 알약'으로 보고 창을 바로 연다.
초점으로 켠 강조만 blur에서 걷는다(`focusHiRef` — 마우스로 켠 강조를 다른 데 클릭한 blur가 지우지 않게).
③ 폰 판(`.dg-hit`)의 알약은 `::before`로 누를 자리를 위아래 7 · 좌우 3px 넓힌다(G21 — 알약 모양은 그대로). 줄 사이 12px이라 이웃과 2px 겹친다(시안 그대로). 검사 `dashfix` 'G4'·'G8(폰)'·'G9'·'G21'.
**80-c.** **그래프 자리 짜기 — 같은 열 다시 줄 세우기 · 부딪히는 알약만 톱니 · 최소 높이 없음 · 다시 짤 때 .46s로 옮기기**(G14·G16·G20·G18 · `utils/graphLayout.js` `depGraphLayout` · `useForceGraph`의 `glideMs`).
① 가로 흐름에서 띠를 물려받은 뒤 **앞뒤 열의 평균 자리로 네 번 다시 줄 세운다**(barycenter — 앞→뒤는 선행 평균, 뒤→앞은 후행 평균 · 다시 세운 차례가 곧 띠). 시안 수련회에서 선 겹침 2 → 0.
② 톱니(열 간격이 알약보다 좁은 s줄)는 **옆 열과 실제로 부딪히는 알약만** 한 줄 내리고, 띠 높이는 그 띠에서 쓴 줄 수만큼이다 — 예전에는 열마다 `d % s`줄씩 내려 넓은 화면에 대각선 계단이 섰다(560px 수련회 줄 8 → 7 · 판 446 → 326).
③ 그래프 뷰는 `minH: 0`(판 = 내용 높이) — 예전 최소 높이(폰 360 · 넓은 판 440)는 업무가 적을 때 큰 빈 판을 남기고 줄 간격을 2.4배까지 벌렸다. `depGraphLayout`의 기본 minH(360)는 그대로다(검사가 넘긴다).
④ 이미 그려진 판을 다시 짤 때(업무 추가 · 선행 변경 · 폭) 50-c의 힘 미끄러짐(1초 넘게 · 지수 꼬리) 대신 **도착 자리를 동기로 풀어 두고 .46s quint(`easeOutQuint` — index.css 곡선을 JS로)로 옮긴다**.
CSS 전이(left/top)로 하면 선이 도착 자리로 먼저 튀어 알약과 떨어진다 — 자리 자체를 매 프레임 옮겨 선이 따라온다. 옮기는 중 끌기를 시작하면 그 자리에서 멈춘다(`glideRef` 취소 → 예전 힘 배치). 연결 지도는 glideMs가 없어 예전 그대로.
새로 온 알약은 `.dg-pop`(.82 · 투명 → 제자리 · .46s) — 키프레임에 `translate(-50%, -50%)`를 같이 적어야 자리가 안 튄다. 새 알약·새 선(80-a) 둘 다 '이미 그려진 판에 새로 온 id'만이다(`seenRef`). 움직임 줄이기면 예전처럼 동기 수렴 · 애니메이션 없음.
검사 `logcheck-dash`(G14 선 겹침 · G16 톱니) · `dashfix` 'G20'·'G18' · 기존 '툭 튀지 않고(프레임당 10px 이하)'.
**80-d.** **하위 업무가 있는 알약은 상태 점 대신 진행 링이다**(G11 · `depgraph.jsx` `StatusMark` · 시안 값 그대로) — 10px · 반지름 3.6 · 굵기 2.2 · 바탕 고리 `--app-line` · 채운 몫은 상태 색으로 12시부터 시계 방향(`subtaskProgress`의 ratio).
링은 점보다 2px 넓어 **알약 폭 계산에도 2px을 더한다**(짠 자리 = 그린 크기 · 50-b). 툴팁(title)에 '하위 n/m'·'마감'은 넣지 않는다(사용자 결정 2026-10-29). 검사 `dashfix` 'G11'.
**80-e.** **폰 폭 그래프는 늘 세로 흐름이고, 칸(줄 × 갈래)마다 '선이 남의 알약 밑을 지나나'를 재서 자리를 고른다**(`depGraphLayout` · 사용자 요청 2026-10-29).
① 폭 480 미만에서는 톱니 가로 흐름을 쓰지 않는다 — 390 안팎 폰에서 톱니(s=2)가 골라져 열이 서로 겹치고, **참가 신청 받기(깊이 2)가 숙소 예약(깊이 1)보다 위에** 섰다.
② 세로 흐름은 갈래(가장 넓은 알약이 한 줄에 몇 개 · 폰은 둘) × 줄 칸에 하나씩. 업무마다 빈 칸을 견줘 값 = 알약 밑 지남 × 100 + 선 엇갈림 × 3 + 내려간 줄 × 2 + 선행과 갈래 차이.
곡선은 그리는 쪽과 **같은 `edgeCurve`**로 잰다(depgraph의 `edgeGeom`이 그 점으로 그린다 — 둘이 갈라지면 잰 것과 그린 것이 어긋난다). 한 업무의 두 선행 중 하나 밑을 다른 선이 지나는 것도 센다(자기 선의 시작 알약만 뺀다).
③ 놓는 차례 셋(사슬을 길게 잇는 업무부터 · 깊이 차례 · 끝나는 업무부터)을 다 놓아 보고 값이 가장 작은 판을 쓴다 — 한 차례만으로는 먼저 놓인 업무가 뒤 업무의 곧은 자리를 막았다.
사슬 끝에 업무를 달면 다른 알약이 두 줄까지 자리를 바꿀 수 있다(80-c ④로 .46s 미끄러짐). 예전 세로 흐름(깊이마다 한 줄 · 안 들어가면 비껴 내려가는 길)은 선이 사이 줄 알약 밑으로 깔렸다.
검사 `logcheck-dash` '80-e'(344~472px 수련회 · 392px 25건 — 480 조건을 지우면 '아래로'가, 값에서 알약 밑을 빼면 '알약 밑'이 깨진다) · `dashfix` '툭 튀지 않고'(프레임당 16px — 업무 둘을 달아 판이 늘게).
**81.** **주일 출석 `/checkin`은 로그인 없는 공개 입구다 — 판정과 쓰기는 전부 `api/checkin.js`(서비스 키)가 한다**(0128 · 사용자 결정 2026-11-28 · 인계 `docs/CHECKIN_SWITCH.md`).
① 화면(`src/checkinMain.jsx`)은 supabase를 부르지 않는다 · `?tag=1`(NFC 스티커 · 안드로이드용 같은 주소 QR)·`?qr=1`(포스터용이었으나 쓰지 않는다)은 읽자마자 주소에서 지운다(다시 열려도 자동 출석 안 함 · 옛 Netlify 판단).
② 시간 창은 주일 12:30 ≤ t < 17:30 KST(`isOpen` · 2026-11-28에 09:00~16:30에서 옮김) · 출석은 그날 **발행된** `kind='sunday'` 주보에만 · 이름은 띄어쓰기를 빼고 견준다(`normName`) · 환송한 사람은 맞추지 않는다.
②-a 스스로 등록한 새신자는 `people`+`attendance`로 들어간다 — **`attendance_guests`(미등록 출석자)에는 넣지 않는다**(넣으면 한 사람이 출석 수와 손님 수에 두 번 세어진다 · 사용자 결정 2026-11-28). 주보 출석 화면에서는 칩에 점선 테두리 + '확인 전'이 붙는다(worshipAttendance PersonChip).
③ 같은 이름이 둘 이상이면 **순 이름만** 내보낸다(다른 사람 이름을 공개 화면에 내지 않는다 · 순 없으면 '순 미정') · 명단에 없으면 `confirmNew`를 받고서야 `people`에 새가족(`newcomer_at`) + `pending_via`로 넣는다.
④ 한 폰은 그 주일에 한 사람 — `checkin_devices(service_id, device)` PK. 폰 표시는 브라우저가 만든 무작위 값(localStorage `daboot_checkin_v1`)이라 막는 힘은 거기까지다(옛 시트와 같은 수준 · ponytail 주석).
⑤ `checkin_devices`는 RLS를 켜고 정책이 없다(서비스 키만). '확인 전' 합치기는 `merge_pending_person`(마스터 · 출석·순·폰 기록·환영 카드를 옮기고 지운다 · 확인 전 사람만).
⑥ **dev 서버(게스트 아님)의 `/api/checkin` POST는 실DB에 쓴다** — 화면 검사는 게스트 서버 + 가짜 fetch(`tests/checkin.mjs`). 시간 밖에 열어 보려면 `CHECKIN_ANYTIME=1`(그래도 그날 주보가 없으면 '아직 오늘 주보가 없어요').
검사 `logcheck-checkin`(서버 판정 다섯 갈래 — 각각 되돌려 실패 확인) · `checkin`(화면 — 셋 되돌려 실패 확인) · `roster`('확인 전' — 셋 되돌려 실패 확인) · `worship`(출석 칩의 '확인 전' — 되돌려 실패 확인).
