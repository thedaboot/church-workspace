# 주일 출석 — 스티커·QR 주소 바꾸기 인계 (2026-11-28 준비 끝 · 바꾸는 날은 토요일이나 주일)

옛 구글 시트 출석체크(Netlify `spontaneous-daffodil-259c0c.netlify.app` + Apps Script)를 은퇴시키고
**우리 앱으로 완전히 옮긴다**(사용자 결정 2026-11-28). 앱 쪽 준비는 다 끝났다 — 남은 일은 **스티커와 QR의 주소를 바꾸는 것**뿐이다.
이 문서를 받은 Claude Code는 아래 순서로 사용자를 돕는다. 사람이 폰으로 해야 하는 일(스티커 쓰기)은 사용자에게 한 단계씩 안내한다.

## 0. 이미 끝난 것 (확인만)

| 무엇 | 어디 |
|---|---|
| 출석 화면(로그인 없음) | `https://church-workspace.vercel.app/checkin` — `checkin.html` · `src/checkinMain.jsx` |
| 서버(판정·저장) | `api/checkin.js` — 서비스 키로 `attendance`·`people`·`checkin_devices`에 쓴다 |
| DB | 마이그레이션 `0128_self_checkin.sql` — **라이브 적용됨(2026-11-28)** |
| 명단 '확인 전' | 주보 → 출석 체크에서 칩에 점선 테두리 + '확인 전'. 멤버 → 청년 명단. 스스로 등록된 새가족에 '확인 전' 칩 · 마스터만 [기존 사람과 합치기] [새가족으로 확인] |
| 지난 시트 기록 | 11/15·11/22 중 명단에 있는 4건을 넣었다(나머지 44건은 순장이 이미 체크). 명단에 없는 6명은 넣지 않았다 — 아래 5번 |
| 새 QR | `docs/checkin/qr-sticker-tag.svg`(스티커 옆 안드로이드용 · `?tag=1`) — `scripts/checkin-qr.mjs`가 그린다(인쇄용 `qr-sticker-tag.png` 1280x1424도 같이 둔다). **포스터는 쓰지 않기로 했다**(사용자 결정 2026-11-28). |

규칙(사용자 결정): 출석 시간 **주일 12:30~17:30**(KST · 2026-11-28에 09:00~16:30에서 옮겼다) · 그날 **발행된 주일 주보**에 들어간다 · 같은 이름이 둘 이상이면 **순 이름**으로 고른다 ·
명단에 없는 이름은 "최근에 오셨나요?"를 묻고 새가족(`newcomer_at` = 그날) + '확인 전'(`pending_via`)으로 등록 · **한 폰은 그 주일에 한 사람**.
화면 문구는 사용자가 시안(https://claude.ai/artifact/Wb2wDsmABe3gGELB1QrkRo)에서 고친 그대로다.

## 1. 시작 전 확인 (Claude가 한다)

```sh
git pull
curl -s -o /dev/null -w "%{http_code}\n" https://church-workspace.vercel.app/checkin      # 200
curl -s https://church-workspace.vercel.app/api/checkin                                    # {"state":"closed"|"open"|"noService","date":"…"}
```
- 200이 아니면 배포가 안 된 것 — `gh api repos/thedaboot/church-workspace/deployments?per_page=1`로 보고, 없으면 빈 커밋으로 다시 띄운다.
- **dev 서버(`npm run dev`, 게스트 아님)에서 `/api/checkin`에 POST하지 않는다** — `.env`의 서비스 키로 **실DB에 출석이 써진다.**
  화면만 볼 때는 게스트 서버(`npx vite --mode guest --port 4598 --strictPort`)의 `/checkin.html` + `node tests/checkin.mjs http://localhost:4598`(가짜 서버).

## 2. 새 주소

| 쓰는 곳 | 새 주소 |
|---|---|
| NFC 스티커 | `https://church-workspace.vercel.app/checkin?tag=1` |
| 스티커 옆 안드로이드용 QR(같은 주소) | `https://church-workspace.vercel.app/checkin?tag=1` → `docs/checkin/qr-sticker-tag.svg` |
| 순장·임원(옛 `?page=staff`) | 앱의 예배 → 출석 체크(로그인) — 따로 주소가 없다 |

`?tag=1`(·쓰지 않지만 코드에 남아 있는 `?qr=1`)은 **들어온 길 표시**일 뿐이고 화면이 읽자마자 주소에서 지운다(뒤로 가기·방문 기록으로 다시 열려도 자동 출석하지 않게).
폰이 사람을 기억하면 스티커·QR로 들어올 때 이름 입력 없이 바로 출석하고 2.5초 뒤 그날 주보로 넘어간다.

## 3. 스티커 바꾸기 (사용자가 폰으로 · Claude는 한 단계씩 안내)

스티커를 새로 살 필요는 없다 — **주소만 덮어쓴다.**
1. 폰에 무료 앱 **NFC Tools**(안드로이드·아이폰 둘 다 있음)를 깐다.
2. 먼저 **읽기** 탭에서 스티커를 읽는다 → 옛 Netlify 주소가 보이고, '쓰기 가능(Writable): 예'인지 본다.
   - '아니요'(잠김)면 덮어쓸 수 없다 → 그 스티커만 새로 산다(NTAG213 · 장당 몇백 원). 사용자에게 알리고 다음으로.
3. **쓰기** 탭 → 레코드 추가 → **URL/URI** → `https://church-workspace.vercel.app/checkin?tag=1` 입력 → 쓰기 → 스티커에 댄다.
4. 폰 잠금을 풀고 스티커에 다시 대 본다 → 출석 화면이 열리면 끝. **토요일이면 '지금은 출석 시간이 아니에요'가 정상**이다(주소가 맞다는 뜻).
5. 스티커마다 2~4를 되풀이한다. **잠그기(Lock)는 하지 않는다**(나중에 또 바꿀 수 있게).

안드로이드용 QR(스티커 옆)과 포스터 QR은 위 SVG를 인쇄해 붙인다(크기를 키워도 깨지지 않는다). 찍어서 같은 화면이 열리는지 본다.

## 4. 바꾼 뒤 첫 주일에 볼 것

- 12:30 이후 한 사람이 찍어 본다 → 이름 입력 → '○○ 님, 출석했어요' → 주보로 넘어감.
- 앱의 예배 → 그 주일 → 출석 체크에서 그 사람이 체크돼 있는지 본다(순장 화면과 같은 출석이다).
- 멤버 → 청년 명단에 '확인 전'이 생겼으면 사용자(마스터)가 [새가족으로 확인]하거나, 오타면 [기존 사람과 합치기](출석도 같이 옮겨 간다).
- 문제가 나면 Vercel 로그에서 `[checkin]`을 찾는다.

## 5. 옛 시스템 은퇴 (스티커를 다 바꾼 뒤)

- 출석부 구글 시트 → 출석체크 메뉴 → **주차별 출석표 자동 갱신 끄기**(트리거) · 시트는 지우지 말고 보관.
- 양민혁 님께 Netlify 사이트(`spontaneous-daffodil-259c0c`)를 내려 달라고 부탁한다(사용자가 연락).
- 시트에만 있고 우리 명단에 없는 6명(11/15 강준형·김근범·김나은·김세준 · 11/22 김덕호·문지민)은 **사용자에게 물어서** 처리한다
  (명단에 올릴지 · 손님으로만 남길지). 넣을 때는 그날 주보의 `attendance`(명단에 올린 뒤) 또는 `attendance_guests`.

## 되돌리기

스티커 주소만 옛 Netlify 주소로 다시 쓰면 옛 시스템으로 돌아간다(시트를 지우지 않았다면).
DB를 되돌리려면 `supabase/migrations/0128_self_checkin.sql` 맨 아래 주석.
