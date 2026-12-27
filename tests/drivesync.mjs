import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { readSplit } from './_load.mjs';

// ============================================================================
// 드라이브 ↔ 앱 싱크 검사 — 소스 단정.
// ----------------------------------------------------------------------------
// 이 경로는 게스트 모드에 없고(첨부는 클라우드 전용) 실제 드라이브를 부르지 않고는
// 돌려볼 수 없다. `cloud.js`는 노드에서 import도 안 된다(import.meta.env를 읽는다).
// 그래서 push.mjs와 같은 방식으로 **소스를 읽어 불변식을 단정**한다.
//
// 여기 있는 항목은 전부 2026-08-28에 실제로 겪었거나 실측으로 확인한 것이다.
// ============================================================================
let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS  ${name}`); }
  catch (e) { fails++; console.log(`FAIL  ${name}\n      ${e.message}`); }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const cloud = readSplit('src/services/cloud.js');
const api = read('api/drive.js');
const sync = read('src/services/cloudSync.js');
const att = read('src/modals/attachments.jsx');
const vercel = JSON.parse(read('vercel.json'));
// **붙여넣는 코드의 원본은 이 문서 하나다**(docs/DRIVE.md는 배경 설명이고 코드가 없다).
// 판마다 문서를 두던 것은 2026-09-11에 걷었다 — 옛 판 코드는 git 이력에 있고, 무엇이
// 언제 바뀌었는지는 그 문서의 '판 이력' 표에 한 줄씩 남는다. 그래서 v7 문서를 읽어
// 액션 목록을 맞춰 보던 단정도 이 한 벌로 합쳤다(액션 목록은 v7~v10이 같다 — 표에 적혀 있다).
const scriptmd = read('docs/APPS_SCRIPT.md');
const backfill = read('scripts/backfill_sheet_preview.mjs');
const cfg = read('src/config.js');
const filesvc = read('api/drive-file.js');
const preview = read('src/components/FilePreviewModal.jsx');
// 종류 판정은 2026-09-05부터 순수 모듈이다(노드에서 직접 부르는 검사는 tests/logcheck.mjs)
const kinds = read('src/services/previewKind.js');

// ── 상한 ────────────────────────────────────────────────────────────────────
// 세 곳이 같은 값을 봐야 한다. 어긋나면 "받아는 주는데 우리 뷰어로는 안 보이는
// 파일"이 생긴다 — 미리보기가 15MB에서 갈라서 19MB PDF가 드라이브의 어두운 파일
// 뷰어로 떨어졌다(사용자 신고 2026-08-28 — "이쁜 뷰로 안 보이는 이유는 뭐지").
const mbIn = (src, name) => Number((new RegExp(name + String.raw`\s*=\s*(\d+)`).exec(src) || [])[1]);

check('첨부 상한 · 중계 상한이 같은 값이다', () => {
  const cap = mbIn(cfg, 'MAX_UPLOAD_MB');
  const relay = mbIn(filesvc, 'MAX_BYTES');
  assert.ok(cap > 0, 'config.js에서 MAX_UPLOAD_MB를 못 읽었다');
  assert.strictEqual(relay, cap, `중계가 ${relay}MB인데 첨부 상한은 ${cap}MB다 — 그 사이 크기는 올라가고도 안 보인다`);
});

check('미리보기가 크기로 우리 뷰어를 포기하지 않는다', () => {
  // PDF·텍스트는 크기와 무관하게 우리가 그린다. 큰 텍스트만 앞부분을 자른다.
  assert.ok(!(preview + kinds).includes('MAX_PDF_PREFETCH'), 'PDF에 크기 게이트가 다시 생겼다');
  assert.ok(kinds.includes("if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';"),
    '드라이브 PDF가 크기 조건 없이 pdf로 가야 한다');
  assert.ok(preview.includes('slice(0, MAX_TEXT_CHARS)'), '큰 텍스트는 거절이 아니라 앞부분을 그린다');
  // 스프레드시트도 같다 — 파서가 500줄에서 멈추므로 크기로 가를 이유가 없어졌다
  assert.ok(kinds.includes('const MAX_SHEET_BYTES = MAX_UPLOAD_BYTES;'),
    '스프레드시트 상한이 첨부 상한과 따로 논다');
  // 어쩌다 떨어지더라도 어두운 파일 뷰어가 아니라 구글 편집기 미리보기로 간다
  assert.ok(kinds.includes("if (OFFICE_EXT.includes(ext) || SHEET_EXT.includes(ext)) return 'drive';"),
    '큰 스프레드시트가 어두운 파일 뷰어로 떨어진다');
  // 워드·PPT도 우리가 그린다 — 드라이브에서 온 것이든 아직 올리는 중이든 같다.
  const docAt = [...kinds.matchAll(/if \(ext === 'docx'\) return 'doc';/g)].length;
  const sldAt = [...kinds.matchAll(/if \(ext === 'pptx'\) return 'slide';/g)].length;
  assert.strictEqual(docAt, 2, "docx가 드라이브·로컬 양쪽에서 우리 뷰로 가야 한다");
  assert.strictEqual(sldAt, 2, "pptx가 드라이브·로컬 양쪽에서 우리 뷰로 가야 한다");
});


// ── HTML 첨부 (2026-09-05) ──────────────────────────────────────────────────
// 남이 올린 HTML을 **우리 출처 안에서** 연다. 실물 첨부가 Tailwind CDN(자바스크립트가
// CSS를 만든다)으로 짜여 있어 스크립트는 열어 줬지만, allow-same-origin이 함께 들어오면
// 문서가 sandbox를 스스로 벗고 우리 세션(localStorage의 Supabase 토큰)을 읽는다 —
// 허용 목록이 allow-scripts 하나인지가 방어선이다.
check('HTML 첨부는 allow-scripts 하나만 준 sandbox iframe으로 그린다', () => {
  assert.match(preview, /<iframe\s+sandbox="allow-scripts"\s+srcDoc=\{text\}/, 'sandbox="allow-scripts" + srcdoc이 아니다');
  // 속성 값만 본다 — 주석은 지우고 센다(주석이 sandbox=""를 인용하는 것은 괜찮다)
  const code = preview.replace(/^[ \t]*\/\/.*$/gm, '');
  for (const [, v] of code.matchAll(/sandbox="([^"]*)"/g)) {
    const tokens = v.split(/\s+/).filter(Boolean);
    assert.deepStrictEqual(tokens, ['allow-scripts'],
      'sandbox 허용 목록이 allow-scripts 하나가 아니다(' + v + ') — allow-same-origin이 같이 들어오면 남의 HTML이 우리 세션을 읽는다');
  }
  assert.match(preview, /referrerPolicy="no-referrer"/, '문서 안 외부 요청에 우리 주소(?p=&t=)가 실려 나간다');
  // 종류 판정: html은 text보다 **먼저**여야 한다(mime 'text/html'이 text/*에 먹힌다)
  // return 'html'로 자르면 [앞·드라이브 가지·로컬 가지] 셋이다 — 앞에는 text가 없고, 뒤 둘에는 있다
  const parts = kinds.split("return 'html'");
  assert.strictEqual(parts.length, 3, '드라이브·로컬 양쪽에 html 판정이 하나씩');
  assert.ok(!parts[0].includes("return 'text'"), 'html보다 앞에 text 판정이 있다');
  assert.ok(parts[1].includes("return 'text'") && parts[2].includes("return 'text'"), '드라이브·로컬 양쪽에서 html 판정이 text보다 앞이어야 한다');
  assert.ok(!/TEXT_EXT = \[[^\]]*'html'/.test(kinds), 'html이 TEXT_EXT에 남아 있으면 소스가 <pre>로 뜬다');
});

check('중계가 HTML 첨부를 경고 페이지로 오판하지 않는다', () => {
  // 구글의 바이러스 검사 경고도 text/html이다. 종류만 보고 끊으면 .html 첨부가 전부 막힌다 —
  // 실제 파일은 Content-Disposition: attachment로 오고 경고 페이지는 그 머리줄이 없다.
  assert.match(filesvc, /content-disposition/i, '중계가 Content-Disposition을 보지 않는다');
  assert.match(filesvc, /type\.startsWith\('text\/html'\) && !\/attachment\/i\.test\(disposition\)/,
    'text/html 거절이 attachment 머리줄로 가려지지 않는다');
});

// ── 자리 ────────────────────────────────────────────────────────────────────
check('함수가 DB와 같은 대륙에서 돈다', () => {
  // 실측 2026-09-14: 정적 파일 70ms · 함수만 270ms · 함수+DB 860ms(첫 호출 2.1초).
  // `X-Vercel-Id`가 `icn1::iad1::`이었다 — 요청은 서울로 들어오는데 함수는 워싱턴에서
  // 돌고 DB는 서울(ap-northeast-2)이라, **태평양을 두 번 건너고 있었다.** 860ms 중
  // 600ms쯤이 순수한 거리값이었다. `regions`를 안 적으면 기본값(iad1)이다.
  //
  // **Supabase를 다른 리전으로 옮기면 이 값도 같이 옮겨야 한다** — 그게 어긋나는 순간
  // 모든 함수가 조용히 느려지고, 화면에는 아무 표시도 안 난다(그래서 검사로 못 박는다).
  // 첨부 중계(/api/drive-file)는 25MB를 통째로 나르므로 여기서 제일 크게 갈린다.
  assert.deepStrictEqual(vercel.regions, ['icn1'],
    '함수 리전이 서울(icn1)이 아니다 — DB가 ap-northeast-2다');
});

// ── 시간 ────────────────────────────────────────────────────────────────────
// 실측(2026-08-28): 폴더 만들기 3.5초 · 100KB 4.3초 · 1MB 5.8초 · 3MB 8.5초 · 8MB 26.7초.
// 바닥값이 4초라 기본값에 맡기면 흔한 업로드가 시간 제한에 걸린다.
check('함수 시간 제한을 우리가 명시한다', () => {
  const d = vercel.functions?.['api/drive.js'];
  assert.ok(d, 'vercel.json에 api/drive.js 설정이 없다');
  assert.ok(d.maxDuration >= 60, `maxDuration이 ${d.maxDuration}초 — 8MB 업로드가 26.7초다`);
});

check('프록시가 스스로 시간을 재고 한국어 이유를 돌려준다', () => {
  // 안 끊으면 함수가 죽을 때까지 매달리고, 브라우저는 JSON이 아닌 오류 페이지를 받는다.
  // 그러면 부르는 쪽이 이유를 못 읽어 "드라이브가 응답하지 않았어요"만 뜬다(사용자 신고).
  assert.match(api, /signal: AbortSignal\.timeout\(SCRIPT_BUDGET_MS\)/, '시간 상한(AbortSignal.timeout)이 없다');
  assert.match(api, /if \(isTimeout\(e\)\)/, '시간 초과를 isTimeout으로 가르지 않는다(AbortSignal.timeout은 TimeoutError다)');
  assert.match(api, /SCRIPT_BUDGET_MS/, '시간 예산 상수가 없다');
  assert.match(api, /status\(504\)/, '시간 초과를 504로 구분하지 않는다');
  assert.match(api, /timeout: true/, '시간 초과 표시를 안 실어 보낸다');
  const budget = Number(/SCRIPT_BUDGET_MS = (\d+)/.exec(api)?.[1] || 0);
  const max = vercel.functions['api/drive.js'].maxDuration;
  assert.ok(budget > 0 && budget < max, `예산(${budget}초)이 maxDuration(${max}초)보다 짧아야 우리가 먼저 잡는다`);
});

// ── 재시도 ──────────────────────────────────────────────────────────────────
check('업로드는 멱등 목록에 없다', () => {
  // 스크립트의 upload은 파일을 **새로 만든다**. 그냥 재시도하면 "타임아웃은 났지만
  // 사실 올라갔던" 경우 파일이 두 개가 된다 — 사용자가 겪은 바로 그 상황이다.
  const set = /const IDEMPOTENT = new Set\(\[([^\]]*)\]\)/.exec(cloud)?.[1] || '';
  assert.ok(!set.includes("'upload'"), '업로드가 멱등 목록에 들어 있다 — 중복 파일이 생긴다');
  for (const a of ['ensureFolder', 'renameFolder', 'trash', 'list']) {
    assert.ok(set.includes(`'${a}'`), `${a}는 여러 번 불러도 같으므로 재시도해야 한다`);
  }
});

check('다시 해도 소용없는 실패는 재시도하지 않는다', () => {
  // 401(로그인)·403(미승인)·413(용량)은 되풀이해도 같다
  const fn = /const worthRetry = \(e\) =>([\s\S]*?);\r?\n/.exec(cloud)?.[1] || '';
  assert.ok(fn.includes('timeout') && fn.includes('502') && fn.includes('504'), '재시도할 실패를 안 가린다');
  assert.ok(fn.includes('notConfigured'), '드라이브 미설정은 재시도 대상이 아니다');
  assert.ok(!/40[13]/.test(fn) || /!==\s*40[13]/.test(fn), '401·403을 재시도 대상에 넣지 않는다');
});

check('업로드 재시도는 먼저 확인하고 retry 표시를 붙인다', () => {
  assert.match(cloud, /action: 'list'/, '올라갔는지 확인하는 list 호출이 없다');
  assert.match(cloud, /\.\.\.payload, retry: true/, '재시도에 retry 표시가 없다 — 스크립트가 중복 검사를 건너뛴다');
  assert.match(cloud, /key,/, '멱등 열쇠를 안 보낸다');
});

// ── 싱크 구멍 ───────────────────────────────────────────────────────────────
check('행을 못 만들면 올린 파일을 되돌린다', () => {
  // 안 되돌리면 "드라이브에는 있는데 앱에는 없는" 파일이 영영 남는다 = 유실
  // 되돌리기는 한 벌(undoBody)이다 — 행을 못 세운 때와 멈춘 줄(C3 · '올라가면 곧 지움')이 같이 쓴다(2026-10-15)
  const block = /files 행 생성 실패[\s\S]{0,400}/.exec(cloud)?.[0] || '';
  assert.match(block, /await undoBody\(\)/, '고아 파일을 되돌리지 않는다');
  const undo = /const undoBody = async \(\) => \{[\s\S]{0,300}/.exec(cloud)?.[0] || '';
  assert.match(undo, /action: 'trash'/, '고아 파일을 휴지통으로 보내지 않는다');
});

check('업무 폴더를 파일보다 먼저 확보한다', () => {
  assert.match(sync, /export async function ensureCardFolder/, 'ensureCardFolder가 없다');
  assert.match(sync, /setCardFolder/, '폴더 id를 cards에 적지 않는다');
  assert.match(att, /ensureCardFolder/, '업로드 전에 폴더를 확보하지 않는다');
  // 폴더 id를 먼저 저장해야 다음 업로드가 같은 이름 폴더를 또 만들지 않는다.
  // 인자 이름이 바뀌어도 흔들리지 않게 호출 자체를 찾는다(예전에는 'uploadAttachment(file'
  // 로 찾다가 인자가 sending으로 바뀌면서 -1이 나와 조용히 통과할 뻔했다).
  const upAt = att.search(/\bawait uploadAttachment\(/);
  const folderAt = att.search(/\bawait ensureCardFolder\(|ensureCardFolder\(\s*$/m);
  assert.ok(upAt > 0, 'uploadAttachment 호출을 못 찾았다');
  assert.ok(folderAt > 0, 'ensureCardFolder 호출을 못 찾았다');
  assert.ok(folderAt < upAt, '폴더 확보가 업로드보다 뒤에 있다');
});

check('폴더 id를 스토어에도 넣는다', () => {
  // cloudSync는 스토어를 물 수 없다(노드에서 도는 검사가 깨진다 — §6-29-a).
  // 부르는 쪽이 넣지 않으면 이번 세션 내내 배치마다 폴더를 다시 찾는다.
  assert.ok(!/from '\.\.\/store\//.test(sync), 'cloudSync가 스토어를 import하면 안 된다');
  assert.match(att, /UPDATE_PROJECT[\s\S]{0,120}driveFolderId/, '프로젝트 폴더 id가 스토어로 안 간다');
  assert.match(att, /SYNC_TASK[\s\S]{0,120}driveFolderId/, '업무 폴더 id가 스토어로 안 간다');
});

// ── 스크립트 ────────────────────────────────────────────────────────────────
check('스크립트가 멱등 열쇠·list·변환 사본을 안다', () => {
  assert.match(scriptmd, /case 'list'/, 'list 액션이 없다');
  assert.match(scriptmd, /KEY_PROP/, '열쇠를 appProperties에 안 적는다');
  assert.match(scriptmd, /if \(body\.retry\)/, '첫 시도에도 폴더를 훑으면 파일 많은 업무가 느려진다');
  assert.match(scriptmd, /childFolderIfExists/, 'list가 폴더를 만들어 버리면 안 된다');
  assert.match(scriptmd, /makePreviewCopy/, '변환 사본을 만들지 않는다(0031)');
  // 사본이 원본의 열쇠를 물려받으면 findByKey가 사본을 원본으로 착각한다(2026-08-29)
  assert.match(scriptmd, /wskey: null/, '사본에서 열쇠를 안 지운다');
  assert.match(scriptmd, /LockService/, '폴더 만들기에 잠금이 없다 — 병렬 업로드에서 같은 폴더가 여럿 생긴다');
});

// ── 워드·PPT 사본 (v8부터) ──────────────────────────────────────────────────
check('스크립트가 워드·PPT도 네이티브 사본으로 만든다', () => {
  assert.match(scriptmd, /GOOGLE_DOCS/, '워드를 구글 문서로 안 옮긴다');
  assert.match(scriptmd, /GOOGLE_SLIDES/, 'PPT를 구글 슬라이드로 안 옮긴다');
  assert.match(scriptmd, /GOOGLE_SHEETS/, '엑셀 변환이 사라졌다(v7 동작이 깨진다)');
  assert.match(scriptmd, /convertTo/, 'convertTo를 모르면 워드·PPT 요청이 무시된다');
  // 버전을 안 실어 보내면 부르는 쪽이 v7에 워드를 보내 쓰레기 사본을 만든다
  // 앱의 게이트는 `>= 8`이다(cloud.attachPreviewCopy) — 지금 판(12)은 그 조건을 그대로 지난다
  assert.match(scriptmd, /const SCRIPT_VERSION = 12;/, '버전 상수가 12가 아니다');
  assert.match(scriptmd, /out\.version = SCRIPT_VERSION/, '답에 버전을 안 싣는다');
  // 사본 종류는 **확장자**가 정한다 — 부르는 쪽 값을 믿으면 잘못 보낸 한 번이 영영 남는다
  assert.ok(/COPY_AS\[String\(name/.test(scriptmd), '사본 종류를 확장자로 정하지 않는다');
  // 사본은 copy 한 번이다(v7은 만든 뒤 update로 열쇠를 지우러 한 번 더 갔다)
  const fn = scriptmd.slice(scriptmd.indexOf('function makePreviewCopy'), scriptmd.indexOf('// 주소에서 받아'));
  assert.ok(fn, 'makePreviewCopy를 못 찾았다');
  assert.ok(!/Drive\.Files\.update/.test(fn), '사본을 만든 뒤 고치러 한 번 더 간다 — copy 본문에 실어야 한다');
  assert.ok(!/Drive\.Files\.get/.test(fn), '사본을 만들며 파일을 다시 묻는다');
  // 링크를 아는 누구나 고칠 수 있게 되면 안 된다(HANDOFF §7 '첨부에 편집 권한 주기') — 'anyone'은 언제나 reader다.
  // v10부터 'writer'가 코드에 있지만 그것은 **이름 있는 계정**(type: 'user')뿐이다(아래 검사).
  assert.ok(!/role: 'writer'[^)]*type: 'anyone'/.test(scriptmd), "'anyone'에게 편집 권한을 준다");
  assert.ok(!/type: 'anyone'[^)]*role: 'writer'/.test(scriptmd), "'anyone'에게 편집 권한을 준다");
});

// ── v11: 편집은 **계정 단위**로만 (2026-09-11 — 큐시트 둘 · 첨부는 올린 사람+관리자) ──
// 링크를 아는 누구나(`writer`+`anyone`)는 여전히 금지다(위 검사 · HANDOFF §7).
// 무엇이 달라졌나: v10은 큐시트만이었고 명단이 스크립트 상수 하나였는데, v11부터
// **앱이 `editors` 배열을 보낸다**(업무 첨부). `cueEditors`는 v10 앱 호환으로 남는다.
check('사본 편집자는 이름 있는 계정뿐이다 (editors · CUE_EDITORS)', () => {
  assert.match(scriptmd, /var CUE_EDITORS = \[/, '큐시트 편집자 명단(CUE_EDITORS)이 없다');
  assert.match(scriptmd, /role: 'writer', type: 'user', emailAddress: editors\[i\]/,
    '편집자를 이름 있는 계정으로 주지 않는다');
  assert.match(scriptmd, /sendNotificationEmail: false/,
    '파일을 올릴 때마다 편집자들에게 메일이 간다');
  // 명단을 만드는 자리는 하나다 — 두 벌이 되면 호환 갈래(cueEditors)가 한쪽에서만 산다
  assert.match(scriptmd, /function editorsFor\(body\)/, '편집자 명단을 만드는 함수가 없다');
  assert.match(scriptmd, /if \(body\.cueEditors\) out = out\.concat\(CUE_EDITORS\);/,
    'v10 앱이 보내는 cueEditors를 더는 못 받는다(배포 직후 캐시된 탭이 있다)');
  assert.match(scriptmd, /if \(body\.editors && body\.editors\.length\) out = out\.concat\(body\.editors\);/,
    '앱이 보낸 editors를 안 읽는다');
  assert.match(scriptmd, /function makePreviewCopy\(fileId, name, folderId, editors\)/,
    'makePreviewCopy가 editors를 받지 않는다');
  assert.match(scriptmd, /makePreviewCopy\(body\.fileId, name, parent, editorsFor\(body\)\)/,
    'convert 액션이 편집자를 넘기지 않는다');
  // 이미 만들어진 사본에 뒤늦게 붙이는 길(옛 첨부 · 새 관리자)
  assert.match(scriptmd, /case 'grantEditors': +return json\(grantEditors\(body\)\);/,
    'grantEditors 액션이 없다');
  assert.match(scriptmd, /function grantEditors\(body\)/, 'grantEditors 함수가 없다');
  // 실패는 **이메일마다** 삼킨다 — 한 사람이 구글 계정이 아니라고 나머지가 막히면 안 되고
  // 사본 자체는 더더욱 살아야 한다
  const add = scriptmd.slice(scriptmd.indexOf('function addEditors('), scriptmd.indexOf('function grantEditors('));
  assert.ok(add, 'addEditors를 못 찾았다');
  assert.match(add, /try \{[\s\S]*\} catch \(permErr\) \{/, '편집자 추가 실패를 이메일마다 삼키지 않는다');
});

check('앱이 보내는 편집자 — 큐시트는 둘, 첨부는 올린 사람+관리자', () => {
  // 큐시트: 앱은 `cueEditors: true`만 보내고 **누구인지는 스크립트가 안다**(개인 지메일
  // 주소를 브라우저 번들에 박지 않는다). 판단은 `files.kind === 'cuesheet'` 한 줄이다.
  assert.match(cloud, /cueEditors: [^\n]*cuesheet/, "cloud.js가 큐시트에만 cueEditors를 싣지 않는다");
  // 첨부: 올린 사람(세션 이메일)을 싣고 관리자·마스터는 **서버가** 더한다.
  assert.match(cloud, /const mine = cueEditors \? null : \(await getSession\(\)\)\?\.user\?\.email \|\| null;/,
    'cloud.js가 올린 사람 이메일을 싣지 않는다');
  assert.match(cloud, /\.\.\.\(cueEditors \? \{ cueEditors: true \} : \{ editors: mine \? \[mine\] : \[\] \}\)/,
    '첨부 사본에 editors를 안 보낸다');
  // 뒤늦게 붙이는 길 — '구글 문서에서 편집'을 누를 때마다 부른다(멱등)
  assert.match(cloud, /export async function grantCopyEditors\(row, emails = \[\]\)/,
    'grantCopyEditors가 없다(옛 첨부에 편집 권한을 줄 길이 없다)');
  assert.match(cloud, /action: 'grantEditors', fileId, editors: emails\.filter\(Boolean\)/,
    'grantCopyEditors가 사본 id로 grantEditors를 부르지 않는다');

  // **관리자 명단은 서버가 읽는다.** `admins`는 관리자에게만 열려 있어서(0022
  // admins_select) 브라우저에서 읽으면 일반 사용자에게는 조용히 0행이 온다 —
  // 그러면 관리자가 빠진 채 편집자가 붙고 아무도 그것을 모른다.
  assert.ok(!/from\('admins'\)/.test(cloud.slice(cloud.indexOf('function attachPreviewCopy'))) ||
    /supabase\.from\('admins'\)/.test(api), 'cloud.js가 관리자 표를 직접 읽는다');
  assert.match(api, /const EDITOR_ACTIONS = new Set\(\['convert', 'grantEditors'\]\)/,
    '프록시가 편집자 액션을 모른다');
  assert.match(api, /body\.editors = await editorsFor\(supabase, user\);/,
    '프록시가 편집자 명단을 채우지 않는다');
  const ef = api.slice(api.indexOf('async function editorsFor('), api.indexOf('async function mayGrantEditors('));
  assert.ok(ef, 'editorsFor를 못 찾았다');
  assert.match(ef, /supabase\.from\('admins'\)\.select\('email'\)/, '관리자·마스터를 명단에 안 넣는다');
  assert.match(ef, /\[user\.email, \.\.\./, '부르는 사람을 명단에 안 넣는다');
  // 브라우저가 보낸 목록은 섞지 않는다(2026-09-24) — 섞으면 아무 이메일이나 편집자가 된다
  assert.ok(!/body\.|asked/.test(ef), '편집자 명단에 브라우저가 보낸 editors를 섞는다');
  assert.match(ef, /EMAIL_RE\.test\(e\)/, '이메일 형식을 안 본다');
  // 큐시트는 `editors`를 아예 안 보내므로 여기서 관리자가 얹히면 안 된다
  assert.match(api, /EDITOR_ACTIONS\.has\(action\) && Array\.isArray\(body\.editors\)/,
    'editors를 안 보낸 요청(큐시트)에도 명단을 채운다 — 그러면 큐시트 결정이 넓어진다');
});

check('upload은 변환을 기다리지 않는다 (v8부터)', () => {
  // v7은 upload 안에서 변환까지 끝내고 답해서 올리는 시간에 변환 시간이 더해졌다.
  // convertTo(새 화면이 쓰는 칸)가 upload 자리에 있으면 그 자리에서 또 기다린다.
  const up = scriptmd.slice(scriptmd.indexOf('function upload(body)'), scriptmd.indexOf('// **F: 오피스 파일을'));
  assert.ok(up, 'upload 함수를 못 찾았다');
  assert.ok(!/body\.convertTo/.test(up), 'upload이 convertTo를 보고 변환한다 — 사본은 convert 액션이 만든다');
});

// ── 업로드 왕복 둘 (v9부터) ─────────────────────────────────────────────────
check('upload은 드라이브 왕복 둘이다(만들기 + 공유)', () => {
  // v8까지는 createFile · 열쇠 update(stampKey) · setSharing 셋이었다. 이름·부모·열쇠·설명을
  // Drive.Files.create 한 요청에 실으면 둘이 된다 — 남는 하나(공유)는 다른 API라 합칠 수 없다.
  assert.match(scriptmd, /function createInFolder\(/, '공용 만들기 함수가 없다');
  assert.match(scriptmd, /Drive\.Files\.create\(meta, blob/, '메타와 바이트를 한 요청에 싣지 않는다');
  assert.ok(!/\.createFile\(/.test(scriptmd), 'DriveApp createFile로 만든다(그 뒤 열쇠·공유 왕복이 따로 붙는다)');
  assert.ok(!/stampKey\(/.test(scriptmd), '만든 뒤 열쇠를 update로 붙인다');
  assert.ok(!/setSharing\(/.test(scriptmd), 'DriveApp setSharing을 쓴다 — Permissions.create 한 벌로');
  // 공유는 언제나 보기다(§7 마지막 줄)
  assert.match(scriptmd, /Drive\.Permissions\.create\(\{ role: 'reader', type: 'anyone' \}, file\.id/, '올린 파일에 보기 공유가 없다');
  // upload·uploadFromUrl 둘 다 같은 길
  const ups = scriptmd.match(/createInFolder\(folder\.getId\(\), blob/g) || [];
  assert.strictEqual(ups.length, 2, `upload·uploadFromUrl 둘이 createInFolder를 써야 한다(${ups.length})`);
});

check('프록시가 아는 액션과 스크립트가 아는 액션이 같다', () => {
  const apiSet = new Set([...(/ACTIONS = new Set\(\[([^\]]*)\]\)/.exec(api)?.[1] || '')
    .matchAll(/'([a-zA-Z]+)'/g)].map(m => m[1]));
  // 액션 목록은 v7부터 지금 판까지 같다(APPS_SCRIPT.md '판 이력') — 어긋나면 그 액션이 막힌다
  const scriptSet = new Set([...scriptmd.matchAll(/case '([a-zA-Z]+)':\s+return json/g)].map(m => m[1]));
  for (const a of scriptSet) assert.ok(apiSet.has(a), `스크립트는 ${a}를 아는데 프록시가 막는다`);
  for (const a of apiSet) assert.ok(scriptSet.has(a), `프록시는 ${a}를 통과시키는데 스크립트가 모른다`);
});

// ── 화면에 나가는 문구 ──────────────────────────────────────────────────────
check('시간 초과 문구에 초 단위를 넣지 않는다', () => {
  // 쓰는 사람에게 "50초 안에"는 아무 소용이 없다 — 무엇이 막혔고 무엇을 하면
  // 되는지만 말한다(사용자 결정 2026-08-28). 몇 초 걸렸는지는 서버 로그에 남는다.
  const msg = /status\(504\)[\s\S]{0,220}?error: `([^`]*)`/.exec(api)?.[1] || '';
  assert.ok(msg, '시간 초과 문구를 못 찾았다');
  assert.ok(!/\d+\s*초/.test(msg), `문구에 초 단위가 들어 있다: ${msg}`);
  assert.match(msg, /개발자에게 알려주시고/, '무엇을 하면 되는지가 없다');
  assert.match(msg, /\\n/, '두 마디를 한 줄로 붙이면 토스트가 길어진다');
});

check('토스트가 줄바꿈을 그리고 폭이 묶여 있다', () => {
  const toast = read('src/components/Toast.jsx');
  assert.match(toast, /whitespace-pre-line/, '줄바꿈이 무시된다');
  // max-w가 화면 폭뿐이면 데스크톱에서 긴 문구가 한 줄로 화면을 가로지른다
  assert.match(toast, /max-w-\[min\(/, '토스트 폭에 상한이 없다');
});

const { failText } = await import('../src/services/errorText.js');
check('failText: 무엇과 왜는 언제나 줄을 바꿔 잇는다', () => {
  assert.strictEqual(failText('저장하지 못했어요', { human: '인터넷을 확인해주세요' }),
    '저장하지 못했어요\n인터넷을 확인해주세요');
  const long = failText("'2026 하계 수련회 견적서.xlsx'을(를) 올리지 못했어요", { human: '드라이브에 파일을 올리는 데 문제가 있어요' });
  assert.ok(long.includes('\n'), '긴 문구를 한 줄로 붙였다');
  assert.ok(!long.includes(' · '), '가운뎃점으로 이었다');
  // 이유 자체가 여러 줄이면 언제나 나눈다
  assert.ok(failText('짧아요', { human: '첫 줄\n둘째 줄' }).startsWith('짧아요\n'), '여러 줄 이유를 가운뎃점으로 붙였다');
});

// ── 낙관적 업로드 (2026-08-28) ──────────────────────────────────────────────
// 고른 파일이 **드라이브를 기다리지 않고** 바로 목록에 보이고 미리보기가 된다.
// 대신 화면이 거짓말을 하면 안 된다 — 아직 없는 주소를 버튼으로 내놓지 않는다.

check('고른 파일이 드라이브를 기다리지 않고 바로 목록에 든다', () => {
  // 업로드를 기다린 뒤에 넣으면 그게 지금의 "기다려야 한다" 그대로다
  // 줄 세우기는 uploadQueue.runUploads가 한다 — 폴더 확보(prepare)보다 먼저다
  const queue = read('src/modals/uploadQueue.js');
  const run = queue.slice(queue.indexOf('export async function runUploads'));
  const stage = run.indexOf('stageUploads(cardId, rows)');
  const wait = run.indexOf('await prepare()');
  assert.ok(stage > 0, '대기 목록에 넣는 자리가 없다');
  assert.ok(stage < wait, '대기 목록에 넣기가 드라이브 호출보다 뒤에 있다');
  assert.ok(/prepare: async \(\) => \{\s*folderId = project \? await ensureProjectFolder/.test(att), '폴더 확보가 prepare에 없다');
});

check('첨부 목록은 한 곳에서만 걸러진다', () => {
  // 폼 스냅샷(formData)·조회 결과·스토어 세 갈래가 제각각 거르다가 **첫 값만**
  // 빠뜨려서, 지우고 저장하면 그 파일이 도로 한 줄 섰다(§6-29-s).
  assert.ok(att.includes('export const mergeKnown = (cardId, rows)'), '병합 자리가 없다');
  assert.ok(att.includes('const visible = mergeKnown(task.id, task.attachments)'), '첫 값이 병합을 안 거친다');
  assert.ok(att.includes('rows = mergeKnown(task.id, rows)'), '조회 결과가 병합을 안 거친다');
  // 컴포넌트가 직접 거르는 자리가 새로 생기면 또 갈라진 것이다
  const comp = att.indexOf('export const AttachmentSection');
  for (const m of att.matchAll(/deletedFileIds.has/g)) {
    assert.ok(m.index < comp, 'deletedFileIds를 컴포넌트에서 직접 본다 — mergeKnown 한 곳이어야 한다');
  }
});

check('첨부 올리는 길이 하나다', () => {
  // 새 업무에서 붙일 때가 두 번째 구현이었다: 사진을 안 줄이고, 업무 폴더를 미리
  // 안 잡고, 순차로 올리고, '올리는 중'도 이름만 있는 다른 표시였다(사용자 지적).
  const modals = read('src/modals/modals.jsx');
  assert.ok(att.includes('export async function startUploads'), '공용 업로드 함수가 없다');
  assert.ok(modals.includes('startUploads({ task: saved'), '새 업무 첨부가 공용 길을 안 쓴다');
  assert.ok(!modals.includes('uploadAttachment('), 'modals에 두 번째 업로드 구현이 남아 있다');
  assert.ok(!modals.includes('uploadingNames'), '이름만 있는 옛 올리는 중 표시가 남아 있다');
  // 사진 줄이기·폴더 먼저는 그 하나의 길에 있어야 한다
  const up = att.indexOf('export async function startUploads');
  assert.ok(att.indexOf('downscaleImage(file, FILE_MAX_DIM') > up, '공용 길이 사진을 안 줄인다');
  assert.ok(att.indexOf('await ensureCardFolder(') > up, '공용 길이 업무 폴더를 먼저 안 잡는다');
});

check('내려받기가 attachment 주소로 간다 (blob을 만들지 않는다)', () => {
  // 두 번 데인 자리다.
  //  · 2026-08-28: `download` 속성만 걸었더니 남의 출처(드라이브·Storage)에서는
  //    브라우저가 그 속성을 무시하고 새 탭으로 열기만 했다. → 바이트를 받아 blob으로 저장.
  //  · 2026-09-13: 그 blob 길이 **홈 화면에 담은 앱·인앱 웹뷰의 iOS 사파리**에서 저장이
  //    아니라 "'미리보기'에서 열기" 페이지로 떨어졌다(사용자 스크린샷). blob: 주소는
  //    사파리의 내려받기로 들어가지 않는다.
  // 지금은 **`Content-Disposition: attachment`가 달려 오는 진짜 주소**로 보낸다 —
  // 두 문제가 함께 없어지고 바이트가 브라우저를 두 번 지나지도 않는다.
  const save = preview.slice(preview.indexOf('const saveFile = async'), preview.indexOf('const editHref ='));
  assert.ok(save, 'saveFile을 못 찾았다');
  assert.match(save, /await getFileDownloadUrl\(cur\)/, '내려받기 주소를 안 쓴다(blob으로 돌아갔나)');
  assert.ok(!/fetchDriveFileBlob/.test(save), '드라이브 파일을 다시 바이트로 받아 저장한다');
  // blob은 **아직 올리는 중인 파일 하나**에만 남는다(드라이브 주소가 없어 다른 길이 없다)
  assert.match(save, /local\s*\?\s*\(objectUrl = URL\.createObjectURL\(local\)\)/, '올리는 중 파일의 길이 사라졌다');
  // 새 탭을 열면 안 된다 — attachment 응답은 페이지를 옮기지 않고 내려받기만 시작한다.
  // target을 주면 폰에서 빈 탭이 남는다.
  assert.ok(!/a\.target|target="_blank"/.test(save), '내려받기가 새 탭을 연다');
  // 이름은 attachment 머리줄이 정한다. `download` 속성은 blob 갈래에서만 듣지만,
  // 두 갈래가 한 앵커를 쓰므로 그대로 둔다(남의 출처에서는 브라우저가 무시한다).
  assert.match(save, /a\.download = cur\.name/, '올리는 중 파일의 저장 이름이 없다');

  // 주소를 만드는 쪽 — 드라이브는 공개 내려받기 주소, Storage는 서명 URL + download.
  assert.match(cloud, /export async function getFileDownloadUrl/, '내려받기 주소 함수가 없다');
  const dl = cloud.slice(cloud.indexOf('export async function getFileDownloadUrl'));
  assert.match(dl, /drive\.google\.com\/uc\?export=download&id=/, '드라이브 내려받기 주소가 아니다');
  assert.match(dl, /createSignedUrl\([\s\S]{0,80}download: row\.name/, 'Storage 서명 URL에 download를 안 준다');
  // '열기'와 '내려받기'는 다른 주소다 — 열기는 보기 좋은 화면(편집기·뷰어)으로 간다
  assert.ok(cloud.indexOf('export async function getFileOpenUrl') < cloud.indexOf('export async function getFileDownloadUrl'),
    '두 주소 함수가 갈라져 있지 않다');
});

check('한글 PDF 글꼴 자료(cmaps)가 실제로 나간다', () => {
  // 사용자 신고 2026-09-13 — 한글 PDF가 **숫자·영문만 남고 한글이 통째로 빈 종이**로
  // 그려졌다('TalkFile_1회 학점 라디오대본.pdf'). 한글 PDF는 글꼴을 CID로 품는데
  // pdf.js가 그것을 풀 때 `cmaps/Adobe-Korea1-UCS2.bcmap`을 받아야 하고, `cMapUrl`을
  // 안 주면 경고 한 줄만 내고 그 글꼴을 버린다(노드에서 그 파일로 재현·확인했다).
  const pdfview = read('src/components/PdfView.jsx');
  const vite = read('vite.config.js');
  assert.match(pdfview, /cMapUrl: '\/pdfjs\/cmaps\/'/, 'cMapUrl을 안 준다 — 한글이 사라진다');
  assert.match(pdfview, /cMapPacked: true/, '.bcmap은 바이너리라 cMapPacked가 필요하다');
  // 넘긴 값이 실제로 getDocument에 실려야 한다(상수만 두고 안 쓰면 아무 일도 안 한다)
  assert.match(pdfview, /\{ \.\.\.PDFJS_ASSETS,/, '자료 주소를 getDocument에 안 싣는다');
  // 주소를 내주는 쪽과 물고 있는 쪽이 같은 칸을 봐야 한다
  for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    assert.ok(vite.includes(`'${d}'`), `vite가 ${d}를 안 내준다`);
    assert.match(pdfview, new RegExp(`/pdfjs/${d}/`), `PdfView가 ${d} 주소를 안 쓴다`);
  }
  // 설치된 pdfjs-dist에 그 파일이 정말 있는가(판을 올리다 자리가 바뀌면 여기서 걸린다)
  assert.ok(existsSync(new URL('../node_modules/pdfjs-dist/cmaps/Adobe-Korea1-UCS2.bcmap', import.meta.url)),
    '한글 cmap이 설치본에 없다 — pdfjs-dist 판을 확인하세요');
});

check('올리는 중 표시가 업무 창을 닫아도 남는다', () => {
  // 창을 닫아도 업로드는 계속 돈다. 목록이 컴포넌트 안에만 있으면 다시 열었을 때
  // 그 줄이 사라져 화면이 "아무 일도 안 한다"고 거짓말한다(사용자 지적 2026-08-28).
  // 목록은 2026-10-09부터 uploadQueue.js(모듈)에 있다 — 노드에서 돌려 보려고 떼어 냈다
  const queue = read('src/modals/uploadQueue.js');
  assert.ok(queue.includes('export const uploadingByCard = new Map()'), '올리는 중 목록이 모듈 레벨이 아니다');
  assert.ok(att.includes('useState(() => uploadingByCard.get(task.id)'), '다시 열 때 모듈 목록에서 시작하지 않는다');
  assert.ok(att.includes('uploadWatchers.add(sync)'), '다른 인스턴스의 업로드를 따라가지 않는다');
  // 탭 경고도 모듈에 있어야 한다 — 컴포넌트에 매달면 창을 닫는 순간 같이 풀린다
  assert.ok(queue.includes("window.addEventListener('beforeunload', warnUnload)"), '탭 경고가 모듈에 없다');
  assert.ok(!att.includes("addEventListener('beforeunload'"), '탭 경고가 컴포넌트 쪽에 있다');
});

check('올리는 중에는 새 탭 버튼을 두지 않는다', () => {
  // 드라이브 주소가 아직 없다. 버튼을 내놓으면 화면이 거짓말한다(사용자 결정).
  assert.match(preview, /\{!local && \(/, '새 탭 버튼이 로컬 파일에서도 보인다');
  // 내려받기는 올리는 중에도 둔다 — 고른 파일 그대로 blob으로 저장한다.
  // (드라이브 파일은 2026-09-13부터 attachment 주소로 간다 — 위 '내려받기가 attachment
  //  주소로 간다' 참고. blob 갈래는 주소가 아직 없는 이 한 경우에만 남았다.)
  assert.ok(preview.includes('URL.createObjectURL(local)'), '올리는 중에 고른 파일로 내려받지 못한다');
});

check('올리는 중에는 삭제·잠금을 두지 않는다', () => {
  // 아직 DB에 없는 것을 지울 수 없고, 비밀번호는 files 행에 붙는 값이다
  assert.match(att, /\{!pending && canDelete && \(/, '올리는 중에 삭제 버튼이 있다');
  assert.match(att, /\{!pending && canLock && \(/, '올리는 중에 잠금 버튼이 있다');
});

check('사진·PDF는 로컬 바이트로 바로 보이고, 엑셀은 안 보인다', () => {
  // 사진·PDF는 고른 파일 그대로 그릴 수 있으니 드라이브를 안 기다린다.
  assert.match(preview, /const local = cur\.source === 'local'/, '미리보기가 로컬 파일을 모른다');
  // **엑셀은 다르다**(2026-08-30). 표는 이제 구글이 그리고, 그 화면은 드라이브에
  // 변환 사본이 생긴 뒤에만 있다. 올리는 중에 열면 옛 화면이 잠깐 나왔다 바뀌어서
  // 두 벌처럼 보였다(사용자 지적) — 그래서 미리보기·펼쳐보기 버튼을 아예 안 준다.
  assert.match(att, /const sheetPending = pending && isSheetName\(row\.name\)/, '올리는 중인 엑셀을 가리지 않는다');
  assert.match(att, /\{!sheetPending && \(/, '올리는 중인 엑셀에 미리보기 버튼이 남아 있다');
  assert.ok(!/row\.source === 'local' && row\._file/.test(att), '펼쳐보기가 아직 로컬 바이트를 읽는다');
});

check('탭을 닫으려 하면 묻는다 · blob 주소를 되돌려준다', () => {
  // 메모리에만 있어서 닫으면 드라이브에도 DB에도 남지 않는다
  const queue = read('src/modals/uploadQueue.js');
  assert.match(queue, /beforeunload/, '올리는 중에 탭을 닫아도 아무 말이 없다');
  assert.match(queue, /revokeObjectURL/, 'blob 주소를 되돌려주지 않는다');
});

// ── 큰 파일 (2026-08-28 실측) ───────────────────────────────────────────────
// 8MB 26.7초 · 12MB 41.0초 · 16MB 56.8초 · 20MB 59.2초 · 25MB 57.9초.
// Hobby 플랜의 함수 상한이 60초라 16MB 위는 구조적으로 못 넣는다. 그리고 예산으로
// 끊어도 스크립트는 계속 돌아 파일을 다 쓰므로, **예산을 넘는 크기를 아예 받지
// 않는 것**이 중복을 막는 유일한 길이다.
check('첨부 상한을 화면과 서버가 같은 값으로 본다', () => {
  const client = mbIn(cfg, 'MAX_UPLOAD_MB');   // 상한은 config.js가 원본이다
  const server = mbIn(api, 'MAX_MB');
  assert.ok(client > 0 && server > 0, '상한 상수를 못 찾았다');
  assert.strictEqual(client, server, `화면 ${client}MB · 서버 ${server}MB — 어긋나면 한쪽이 거짓말한다`);
});

check('사진은 보내기 전에 줄인다', () => {
  // 브라우저 → Vercel 구간이 함수 실행 시간에 들어가고 Hobby 상한 60초는 못 늘린다.
  // 남은 길은 보내는 바이트를 줄이는 것뿐이다(첨부 232건 중 226건이 사진이다).
  assert.match(att, /downscaleImage\(file, FILE_MAX_DIM/, '첨부가 사진을 안 줄이고 보낸다');
  const img = read('src/services/image.js');
  assert.match(img, /imageOrientation: 'from-image'/, 'EXIF 회전을 안 보면 세로 사진이 눕는다');
  assert.match(img, /blob\.size >= file\.size\) return file/, '줄였는데 커지면 원본을 써야 한다');
  assert.match(img, /image\/gif/, 'gif를 줄이면 애니메이션이 죽는다');
});

check('끊긴 뒤에는 기다렸다 확인한다', () => {
  // 곧바로 확인하면 아직 쓰는 중이라 "없다"로 보고 다시 보내 파일이 두 개가 된다
  assert.match(cloud, /VERIFY_WAIT_MS/, '확인 전 대기가 없다');
  assert.match(cloud, /if \(e\.timeout\) await sleep\(VERIFY_WAIT_MS\)/, '시간 초과일 때 안 기다린다');
});

check('상한 문구를 손으로 두 벌 적지 않는다', () => {
  // 숫자를 문구에 직접 박으면 상한을 바꿀 때 화면만 옛말이 된다.
  // 주석은 뺀다 — 실측값을 적어 둔 줄에는 25MB가 정당하게 남아 있다.
  const code = att.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  const stale = code.match(/\d+MB/g)?.filter(m => m !== `${'$'}{MAX_UPLOAD_MB}MB`) || [];
  assert.ok(!/(?<!\{)\b\d+MB/.test(code), `문구에 숫자가 직접 박혀 있다: ${stale.join(', ')}`);
  assert.match(att, /\$\{MAX_UPLOAD_MB\}MB/, '문구가 상수에서 오지 않는다');
});

// ── 4.5MB 벽 (2026-08-28 실측) ──────────────────────────────────────────────
// 배포된 함수에 크기별로 던져 봤다: 4MB는 401까지 가고 4.4MB부터 413
// FUNCTION_PAYLOAD_TOO_LARGE다. base64가 33%를 붙이니 실제 파일은 3.3MB가 천장이고,
// 그보다 크면 **함수에 닿지도 못한 채** 가장자리에서 잘린다 — 우리가 준비한 한국어
// 이유가 나올 기회조차 없다(사용자 신고: 20MB PDF가 올리자마자 실패).
check('큰 파일은 함수를 거치지 않고 Storage로 나른다', () => {
  assert.match(cloud, /const INLINE_MAX = /, '몸통 한도 상수가 없다');
  const mb = Number(/const INLINE_MAX = (\d+) \* 1024 \* 1024/.exec(cloud)?.[1] || 0);
  // base64가 33%를 붙이므로 3.3MB가 실제 천장이다. 여유를 둬야 한다.
  assert.ok(mb > 0 && mb <= 3, `INLINE_MAX가 ${mb}MB — base64를 붙이면 4.5MB 벽을 넘는다`);
  assert.match(cloud, /uploadViaStorage/, 'Storage 경유 경로가 없다');
  assert.match(cloud, /action: 'uploadFromUrl'/, '스크립트에 주소를 넘기지 않는다');
  // 드라이브로 옮겨 갔으면 옮겨 담는 자리는 치워야 한다
  assert.match(cloud, /\.remove\(\[path\]\)/, '임시 사본을 안 지운다');
});

check('스크립트가 v5여도 큰 파일은 올라간다', () => {
  // uploadFromUrl을 모르는 스크립트에서 파일을 버리면 안 된다. 이 앱은 원래
  // Storage에 파일을 두던 구조이고 읽기 경로가 파일 한 건 단위로 갈라져 있어서
  // (files.source), 그대로 두어도 미리보기·썸네일·새 탭이 다 동작한다.
  // 스크립트를 못 고치는 상황에서도 올라가기는 해야 한다(사용자가 모바일이었다).
  const fn = /async function uploadViaStorage[\s\S]*?\n}/.exec(cloud)?.[0] || '';
  assert.ok(fn, 'uploadViaStorage를 못 찾았다');
  assert.match(fn, /return \{ storagePath: path \}/, '옮기기 실패 시 파일을 버린다');
  // 실패를 받는 catch 블록 안에서는 파일을 지우면 안 된다 — 그게 유일한 사본이다
  const lastCatch = fn.slice(fn.lastIndexOf('} catch (e) {'));
  assert.ok(lastCatch.includes('storagePath: path'), '실패 경로가 Storage를 안 쓴다');
  assert.ok(!lastCatch.includes('remove('), '실패 경로에서 파일을 지운다 — 그게 유일한 사본이다');
  // 행을 만들 때 두 갈래를 모두 쓴다
  assert.match(cloud, /source: 'storage', storage_path: storagePath/, 'Storage 행을 안 만든다');
  assert.match(cloud, /source: 'drive', drive_file_id: up\.id/, '드라이브 행을 안 만든다');
});

check('uploadFromUrl도 그냥 재시도하면 안 된다', () => {
  // upload과 같은 성질이다 — 스크립트가 파일을 새로 만든다
  const set = /const IDEMPOTENT = new Set\(\[([^\]]*)\]\)/.exec(cloud)?.[1] || '';
  assert.ok(!set.includes("'uploadFromUrl'"), 'uploadFromUrl이 멱등 목록에 있다 — 중복 파일이 생긴다');
  // 대신 uploadOnceOrFind를 지나야 한다(열쇠 + 확인 후 재시도).
  // 길이로 자르지 말 것 — 주석이 늘면 조용히 어긋난다. 함수 전체를 본다.
  const fn = /async function uploadViaStorage[\s\S]*?\n}/.exec(cloud)?.[0] || '';
  assert.ok(fn, 'uploadViaStorage를 못 찾았다');
  assert.match(fn, /uploadOnceOrFind\(\{\s*\n?\s*action: 'uploadFromUrl'/, '확인 없이 보낸다');
});

check('문서의 스크립트가 uploadFromUrl을 안다 (v5부터)', () => {
  // 이 셋을 v6 코드 상자(DRIVE.md)에서 보고 있었다 — 그 상자는 2026-09-11에 지웠고
  // 지금 붙여넣는 코드 한 벌만 남았다. 보는 뜻은 그대로다.
  assert.match(scriptmd, /case 'uploadFromUrl'/, 'uploadFromUrl 액션이 없다');
  assert.match(scriptmd, /UrlFetchApp\.fetch/, '주소에서 받아오지 않는다');
  assert.match(scriptmd, /getResponseCode\(\) >= 300/, '받아오기 실패를 안 가린다');
});

// ── 주보에 붙는 파일 — 송폼 · 큐시트 (0047 · 갈래는 0054) ───────────────────
// 주보에도 파일이 붙는다. **업무 첨부와 같은 files 표·같은 업로드 한 벌**을 쓰는 것이
// 이 기능의 전제다 — 두 벌로 갈라지면 3MB 갈래·멱등 열쇠·되돌리기 중 어느 하나가
// 한쪽에만 고쳐진다(§6-29 머리말의 그 함정, 2026-08-28에 실제로 겪었다).
// 큐시트를 파일로도 붙이게 되면서(2026-09-08) 그 함정을 화면에서 다시 밟을 자리가
// 생겼다 — 갈래는 `files.kind` 한 칸이고 업로드 길은 여전히 하나다(0054 · §6-29-u).
const view = read('src/views/worshipView.jsx');
const wsvc = readSplit('src/services/worship.js');
const wdet = read('src/components/worshipDetail.jsx');
const wparts = read('src/components/worshipParts.jsx');   // 파일 줄 부품은 19차에 공용 부품 파일로 갔다
const mig = read('supabase/migrations/0047_service_files.sql');
const migKind = read('supabase/migrations/0054_files_kind.sql');

check('송폼이 업무 첨부와 같은 업로드 한 벌을 지난다', () => {
  assert.match(cloud, /async function uploadOwnedFile\(file, \{ folderHint, owner, prefix, rememberFolder(, awaitCopy = false)? \}(, net = null)?\)/,
    '공용 업로드 함수(uploadOwnedFile)가 없다');
  // 3MB 갈래를 판정하는 자리가 둘이면 한쪽만 고쳐진다
  const gates = [...cloud.matchAll(/> INLINE_MAX/g)].length;
  assert.strictEqual(gates, 1, `INLINE_MAX 갈래가 ${gates}군데다 — 한 곳이어야 두 갈래가 같이 고쳐진다`);
  const attach = /export async function uploadAttachment[\s\S]*?\n}/.exec(cloud)?.[0] || '';
  const svc = /export async function uploadServiceFile[\s\S]*?\n}/.exec(cloud)?.[0] || '';
  assert.match(attach, /return uploadOwnedFile\(/, '업무 첨부가 공용 길을 안 쓴다');
  assert.match(svc, /return uploadOwnedFile\(/, '송폼이 공용 길을 안 쓴다');
  // 주인 칸은 service_id이고, 갈래(0054)가 같은 insert에 실린다 — 두 벌로 갈라지지 않는다
  assert.match(svc, /owner: \{ service_id: serviceId, kind: /, '주보 파일 행의 주인 칸이 service_id + kind가 아니다');
  // 지우는 길도 한 벌이다 — DB 행부터, 실체는 그 뒤 최선으로(§6-29-e)
  assert.match(wsvc, /return deleteAttachment\(row\)/, '송폼 삭제가 두 번째 구현이다');
});

check('송폼 드라이브 자리는 예배/<날짜> 한 벌이고 폴더가 파일보다 먼저다', () => {
  assert.match(cloud, /export const SERVICE_DRIVE_ROOT = '예배'/, '드라이브 뿌리 이름이 상수가 아니다');
  assert.match(cloud, /serviceFolderPath = \(serviceDate\) => \[SERVICE_DRIVE_ROOT, String\(serviceDate/,
    'path가 [예배, 날짜] 두 겹이 아니다 — 주보마다 폴더가 갈리거나 한 폴더에 다 쌓인다');
  assert.match(cloud, /export async function ensureServiceFolder/, '주보 폴더를 미리 확보하지 않는다');
  assert.match(cloud, /await setServiceFolder\(service\.id, folderId\)/,
    '폴더 id를 services에 안 적는다 — 다음 업로드가 같은 이름 폴더를 또 만든다');
  // §6-29-h: 무거운 호출(파일 쓰기)이 폴더 만들기까지 겸하면 첫 업로드가 가장 느리다
  const folderAt = view.search(/ensureServiceDriveFolder\(service\)/);
  // 2026-09-26(표지 0081): 폴더 확보는 serviceFolder 한 벌, 드라이브로 가는 자리는 sendServiceFile 한 벌이고
  // 송폼·큐시트(uploadFiles)와 표지(uploadCover)가 둘 다 **폴더를 먼저** 받아 넘긴다
  const upAt = view.search(/uploadServiceFile\(service/);
  assert.ok(folderAt > 0, 'ensureServiceDriveFolder 호출을 못 찾았다');
  assert.ok(upAt > 0, 'uploadServiceFile 호출을 못 찾았다');
  assert.ok(folderAt < upAt, '폴더 확보가 업로드보다 뒤에 있다');
  const bulk = view.slice(view.indexOf('const uploadFiles = useCallback'));
  assert.ok(bulk.search(/await serviceFolder\(\)/) > 0 && bulk.search(/await serviceFolder\(\)/) < bulk.search(/sendServiceFile\(ok\[i\]/),
    '송폼·큐시트가 폴더를 받기 전에 올린다');
  assert.match(view, /sendServiceFile\(file, await serviceFolder\(\), COVER\)/, '표지가 폴더를 받기 전에 올린다');
});

check('초기 로드가 주보 송폼까지 끌어오지 않는다', () => {
  // files 한 표를 업무와 주보가 같이 쓴다(0047). 안 거르면 워크스페이스 스토어가
  // 주보 파일까지 지고 다니고, 주보가 쌓일수록 첫 로드가 그만큼 무거워진다.
  assert.match(cloud, /from\('files'\)\.select\('\*'\)\.is\('service_id', null\)/,
    'listAllFiles가 service_id로 안 거른다');
  assert.match(sync, /if \(!f\.card_id\) return;/, 'filesByCard가 card_id 없는 행을 안 거른다');
  // 실시간도 같다 — 송폼 한 장에 접속자 전원이 열어 둔 업무를 다시 읽으면 안 된다
  assert.match(sync, /if \(row\.service_id(?: \|\| row\.meeting_id)?\) return;/, 'files 실시간이 주보 갈래를 안 가른다');
});

// ── 소모임 일정 활동 보고서 (0093 · 20차 묶음 ④) ─────────────────────────────
// 세 번째 갈래도 **같은 업로드 한 벌**이다 — 주인 칸(meeting_id)·폴더 자리(모임/<소모임>/<날짜>)·폴더 id 칸만 다르다.
// 되돌리기 검사: uploadMeetingFile의 `return uploadOwnedFile(`을 다른 길(uploadToStorageOnly)로 바꾸면 첫 단정이,
// groupsView sendReports의 prepare(폴더 확보)를 지우면 '폴더가 먼저'가 깨진다.
check('모임 보고서도 업무 첨부와 같은 업로드 한 벌을 지나고 폴더가 파일보다 먼저다 (0093)', () => {
  const up = /export async function uploadMeetingFile[\s\S]*?\n}/.exec(cloud)?.[0] || '';
  assert.match(up, /return uploadOwnedFile\(/, '모임 보고서가 공용 길(uploadOwnedFile)을 안 쓴다');
  assert.match(up, /owner: \{ meeting_id: meetingId \}/, '보고서 행의 주인 칸이 meeting_id가 아니다');
  assert.match(up, /rememberFolder: meetingFolderId \? null : \(folderId\) => setMeetingFolder\(meetingId, folderId\)/,
    '스크립트가 판 폴더 id를 모임에 안 적는다 — 다음 업로드가 같은 이름 폴더를 또 만든다');
  assert.match(cloud, /export const MEETING_DRIVE_ROOT = '모임'/, '드라이브 뿌리 이름이 상수가 아니다');
  assert.match(cloud, /meetingFolderPath = \(clubName, meetingDate\) =>\s*\n?\s*\[MEETING_DRIVE_ROOT, String\(clubName/,
    'path가 [모임, 소모임, 날짜] 세 겹이 아니다 — 스크립트(v7 folderFor)가 멱등하게 파는 path 배열이어야 한다');
  assert.match(cloud, /from\('files'\)\.select\('\*'\)\.is\('service_id', null\)\.is\('meeting_id', null\)/,
    '초기 로드(listAllFiles)가 모임 보고서까지 워크스페이스 스토어로 끌어온다');
  const groups = read('src/services/groups.js');
  const gview = read('src/views/groupsView.jsx');
  assert.strictEqual((groups.match(/uploadMeetingFile\(/g) || []).length, 1, 'groups.js에 드라이브로 가는 자리가 둘 이상이다');
  assert.match(groups, /export async function removeMeetingReport[\s\S]*?return deleteAttachment\(/, '보고서 지우기가 두 번째 구현이다(§6-29-e)');
  const send = gview.slice(gview.indexOf('const sendReports = useCallback'));
  const folderAt = send.search(/await ensureMeetingDriveFolder\(club, meeting\)/);
  const upAt = send.search(/await uploadMeetingReport\(club, meeting, file, folderId/);
  assert.ok(folderAt > 0 && upAt > folderAt, '보고서가 폴더를 받기 전에 올린다(§6-29-h)');
});

check('files RLS 넷이 전부 주보 갈래로 갈라져 있다 (0047)', () => {
  for (const p of ['files_select', 'files_insert', 'files_update', 'files_delete']) {
    const at = mig.indexOf(`create policy ${p} on public.files`);
    assert.ok(at > 0, `${p} 정책을 못 찾았다`);
    const body = mig.slice(at, mig.indexOf('\n\n', at));
    assert.ok(body.includes('service_id'), `${p}가 주보 갈래를 안 가른다 — 작성 중 주보의 송폼이 새어 나간다`);
  }
  // 쓰기 셋은 can_edit_service, 읽기는 발행 여부까지 본다
  const sel = mig.slice(mig.indexOf('create policy files_select'));
  assert.match(sel.slice(0, sel.indexOf('\n\n')), /s\.status = 'published' or public\.can_edit_service\(\)/,
    '작성 중 주보의 송폼이 발행 전에도 읽힌다');
  assert.match(mig, /check \(\(card_id is null\) <> \(service_id is null\)\)/, '주인 배타 CHECK가 없다');
  // set null이면 업무를 지우는 순간 card_id·service_id가 둘 다 null이 되어 그 CHECK에 걸린다
  assert.match(mig, /references public\.cards\(id\) on delete cascade/,
    'card_id가 아직 set null이다 — 배타 CHECK 때문에 업무 삭제가 23514로 죽는다');
});

// 큐시트 파일이 붙으면서 생긴 자리 — **업로드 길은 하나**이고 갈래만 인자로 갈린다.
// **되돌리기**: worshipDetail에서 kind 필터(filesOfKind)를 빼면 큐시트 파일이 송폼 줄에도 선다.
check('큐시트 파일이 송폼과 같은 길을 지나고 갈래는 kind 한 칸이다 (0054)', () => {
  // 저장 자리: 0054가 CHECK로 값을 못 박고, 옛 주보 파일은 송폼으로 백필된다
  assert.match(migKind, /check \(kind is null or kind in \('songform', 'cuesheet'\)\)/,
    'files.kind의 값이 CHECK로 못 박혀 있지 않다');
  assert.match(migKind, /update public\.files set kind = 'songform' where service_id is not null/,
    '0054 이전 주보 파일이 송폼으로 백필되지 않는다');
  // 업로드 길은 **하나**다 — 큐시트가 두 번째 uploadServiceFile 호출부를 만들면 §6-29-u다
  const ups = [...view.matchAll(/uploadServiceFile\(/g)].length;
  assert.strictEqual(ups, 1, `worshipView에 uploadServiceFile 호출이 ${ups}군데다 — 첨부를 올리는 길은 하나여야 한다`);
  assert.match(view, /uploadServiceFile\(service, file, folderId, \{ kind(, \.\.\.opts)? \}\)/,
    '업로드가 갈래를 안 싣는다 — 큐시트로 고른 파일이 송폼으로 저장된다');
  assert.match(view, /sendServiceFile\(ok\[i\], folderId, kind(, \{ awaitCopy(, net)? \})?\)/, '송폼·큐시트 업로드가 갈래를 안 넘긴다');
  assert.match(wsvc, /export async function uploadServiceFile\(service, file, folderId = null, \{ kind = SONGFORM(, awaitCopy = false)?(, net = null)? \} = \{\}\)/,
    'worship.uploadServiceFile의 기본 갈래가 송폼이 아니다 — 옛 호출부의 뜻이 바뀐다');
  // 게스트 저장 자리도 갈래를 들고 있어야 브라우저 검사가 두 줄을 갈라 볼 수 있다
  const svcUp = wsvc.slice(wsvc.indexOf('export async function uploadServiceFile'));
  const guest = svcUp.slice(0, svcUp.indexOf('return { ...row, _file: file };'));
  assert.match(guest, /kind: k,/, '게스트 files 행이 kind를 안 든다');
  // 화면이 갈래로 가른다 — 조회는 한 번이고 목록은 하나다(§6-29-v와 같은 문법)
  assert.match(wsvc, /export const filesOfKind = /, '갈래 필터가 서비스 계층 한 곳에 없다');
  assert.match(wdet, /filesOfKind\(files, SONGFORM\)/, '찬양 탭이 송폼만 세우지 않는다');
  assert.match(wdet, /filesOfKind\(files, CUESHEET\)/, '말씀 탭이 큐시트 파일만 세우지 않는다');
  // 파일 줄 부품도 한 벌이다 — 두 벌이면 크기 표기·종류 칩이 화면마다 갈라진다
  assert.ok(!/function SongFormRow\(/.test(wdet + wparts), '송폼 전용 줄 부품이 남아 있다 — 큐시트와 한 벌이어야 한다');
  assert.match(wparts, /export function ServiceFileRow\(/, '공용 파일 줄 부품(ServiceFileRow)이 없다');
  assert.ok(!/function ServiceFileRow\(/.test(wdet), '파일 줄 부품이 worshipDetail에 한 벌 더 있다');
});

check('파일 중계는 불변 캐시다(재열람 왕복 0)', () => {
  // drive_file_id의 바이트는 불변이다(첨부는 보기 링크 · 다시 올리면 id가 새로 생긴다).
  // 1시간짜리로 되돌리면 다음 날 같은 3.8MB 결산안을 열 때마다 통째로 다시 받는다.
  assert.match(filesvc, /Cache-Control', (asDocx \? 'private, no-store' : )?'private, max-age=2592000, immutable'/, '불변 캐시가 아니다');
  // 구글 문서 내보내기(as=docx · 지난 큐시트)만 캐시하지 않는다 — 내용이 바뀌는 문서다
  // public로 바꾸면 안 된다 — 승인 검사를 지난 응답이 공유 캐시(CDN)에 앉으면
  // 그 검사가 비켜진다
  assert.ok(!/Cache-Control', 'public/.test(filesvc), '공유 캐시에 앉히면 승인 검사가 비켜진다');
});

// ── 합친 계정의 승인 확인 (0063 · 감사 2026-09-11) ──────────────────────────
// 이 두 경로는 **서비스 키로 돌아서 RLS도 auth.uid()도 없다.** 그래서 DB의
// is_approved()(0061부터 effective_uid()를 본다)를 못 쓰고 profiles를 직접 읽는데,
// 합친 계정의 행은 환송 처리(approved = false)라 **첨부 업로드도 미리보기도 403**이었다.
check('승인 확인이 합친 계정을 따라간다(두 경로가 같은 헬퍼)', () => {
  const helper = read('src/services/approval.js');
  assert.match(helper, /select\('approved, merged_into'\)/, '승인 칸만 읽고 있다 — 합친 계정을 못 따라간다');
  assert.match(helper, /me\.merged_into/, '남긴 계정 행을 한 번 더 읽지 않는다');
  // 두 경로는 api/_lib.js의 requireApprovedUser 한 벌을 거치고, 그 안에서 이 헬퍼를 부른다(2026-09-24)
  assert.ok(/isApprovedProfile\(supabase, user\.id\)/.test(read('api/_lib.js')), 'api/_lib.js가 공용 헬퍼를 안 쓴다');
  for (const [name, code] of [['api/drive.js', api], ['api/drive-file.js', filesvc]]) {
    assert.ok(/requireApprovedUser\(req, res/.test(code), `${name}이 공용 머리(requireApprovedUser)를 안 쓴다`);
    assert.ok(!/from\('profiles'\)\.select\('approved'\)/.test(code),
      `${name}이 아직 승인 칸을 직접 읽는다 — 합친 계정이 403이 된다`);
  }
});

// ── 워드·PPT를 구글 화면으로 (2026-09-08) ──────────────────────────────────
// 사용자 요청: "PPT도 보면 좀 잘리고 그러는데, 이 pptx 뷰어나 docs도 마찬가지고, 그냥
// 실제 뷰로 볼 수 있게끔 해줄 수 있나? 우리 엑셀 미리보기 하는 것처럼!!"
// 엑셀과 같은 길이다 — 올릴 때 만든 네이티브 사본(files.preview_file_id)을 iframe으로.
{
  const { previewKind, previewCopyUrl, copyEditUrl, previewCopyOf, slideThumbUrl, copyEditLabel } = await import('../src/services/previewKind.js');
  const { sheetPreviewUrl } = await import('../src/utils.js');
  const drive = (name, extra = {}) => ({ name, mime_type: '', source: 'drive', drive_file_id: 'f1', ...extra });
  const copy = (name) => drive(name, { preview_file_id: 'COPY1' });

  check('한글 파일은 우리가 그리고(hwp), 못 그리면 그 파일만 예전 길로', () => {
    assert.strictEqual(previewKind(drive('2027 계획.hwp')), 'hwp', '드라이브 한글 파일이 구글 미리보기로 간다(조판 부호가 글자로 찍힌다)');
    assert.strictEqual(previewKind(drive('양식.HWPX')), 'hwp', 'hwpx도');
    assert.strictEqual(previewKind({ name: 'a.hwp', source: 'storage' }), 'hwp');
    const modal = read('src/components/FilePreviewModal.jsx');
    assert.ok(/k === 'hwp' && hwpFail === cur\.id \? \(cur\.source === 'drive' \? 'drive' : 'none'\)/.test(modal), '그리기 실패 때 예전 길로 돌리는 갈래가 없다');
    assert.ok(/lazy\(\(\) => import\('\.\/HwpView\.jsx'\)/.test(modal), 'HwpView는 열 때만 불러야 한다(wasm 11MB)');
    assert.ok(read('package.json').includes('"@rhwp/core": "0.8.7"'), '@rhwp/core는 0.8.7로 묶는다(0.9는 wasm 29MB)');
    // 확대 — 사진·PDF와 같은 손짓 기계(통 onBox + 배율에 정비례하는 data-zoom-layer)
    assert.ok(/ZOOM_KINDS = new Set\(\[[^\]]*'hwp'/.test(modal), '한글 파일은 손가락 확대 갈래에 없다');
    assert.ok(/<HwpView blob=\{officeBlob\} zoom=\{zoom\} onBox=\{setZoomBox\}/.test(modal), 'HwpView에 배율·통을 넘기지 않는다');
    const hv = read('src/components/HwpView.jsx');
    assert.ok(/data-zoom-layer="" style=\{\{ width: w \+ gap \* 2/.test(hv) && /const w = fit \* zoom/.test(hv) && /const gap = GAP \* zoom/.test(hv), '층 크기가 배율에 정비례하지 않는다(손을 뗄 때 튄다)');
    assert.ok(/touchAction: 'pan-x pan-y'/.test(hv), '두 손가락을 브라우저가 집어삼킨다');
    assert.ok(/prefetchHwp/.test(read('src/modals/attachments.jsx')), '첨부 목록에 한글 파일이 있으면 렌더러를 미리 받아 둔다');
  });

  check('사본이 있는 워드·PPT는 구글 화면(gdoc), 없으면 우리 렌더러', () => {
    assert.strictEqual(previewKind(copy('회의록.docx')), 'gdoc', '사본 있는 워드가 구글로 안 간다');
    assert.strictEqual(previewKind(copy('발표.pptx')), 'gdoc', '사본 있는 PPT가 구글로 안 간다');
    assert.strictEqual(previewKind(copy('옛문서.doc')), 'gdoc', '옛 형식도 사본이 있으면 구글로');
    assert.strictEqual(previewKind(copy('옛발표.ppt')), 'gdoc', '옛 형식도 사본이 있으면 구글로');
    // 사본이 없으면 **지금 그대로** — 옛 첨부·변환 실패·스크립트가 낮은 판이 여기로 온다
    assert.strictEqual(previewKind(drive('회의록.docx')), 'doc', '사본이 없는데 구글로 보낸다');
    assert.strictEqual(previewKind(drive('발표.pptx')), 'slide', '사본이 없는데 구글로 보낸다');
    assert.strictEqual(previewKind(drive('옛문서.doc')), 'drive', '사본 없는 옛 형식은 그대로 편집기 미리보기');
    // 엑셀은 건드리지 않았다(사본이 있든 없든 'sheet')
    assert.strictEqual(previewKind(copy('명단.xlsx')), 'sheet', '엑셀 판정이 바뀌었다');
    assert.strictEqual(previewKind(drive('명단.xlsx')), 'sheet', '엑셀 판정이 바뀌었다');
    // 올리는 중인 파일에는 사본이 있을 수 없다 — 예전 그대로 우리 렌더러
    assert.strictEqual(previewKind({ name: 'a.pptx', source: 'local' }), 'slide', '올리는 중인 PPT');
  });

  // 사본을 만드는 확장자는 **전부** 그 사본으로 열려야 한다(첨부 실측 2026-10-02 — xlsm은 시트 사본을 만들어
  // 놓고 미리보기가 드라이브 파일 뷰어였다). 표가 한 벌(COPY_TARGET)이라도 여는 쪽 목록(SHEET_EXT·OFFICE_EXT)에
  // 빠지면 같은 일이 난다 — 확장자를 늘릴 때 이 검사가 그 짝을 잡는다.
  check('사본을 만드는 확장자는 전부 사본으로 연다 (xlsm 포함)', () => {
    for (const ext of ['xlsx', 'xlsm', 'xls', 'csv', 'docx', 'doc', 'pptx', 'ppt']) {
      const k = previewKind(copy(`a.${ext}`));
      assert.ok(['sheet', 'gdoc'].includes(k), `사본 있는 .${ext}가 ${k}로 간다 — 사본을 안 쓴다`);
      assert.strictEqual(k === 'sheet', previewCopyOf(`a.${ext}`) === 'spreadsheet', `.${ext}의 갈래가 사본 종류와 어긋난다`);
    }
    assert.ok(sheetPreviewUrl(copy('매크로.xlsm'))?.includes('/spreadsheets/d/COPY1/'), 'xlsm 사본 보기 주소가 없다');
  });

  // **폰에서는 슬라이드 사본을 iframe에 싣지 않는다**(사용자 결정 2026-09-18 · 목업 B안).
  // 구글 슬라이드를 iframe으로 실으면 홈 화면 앱(PWA) 웹뷰가 **통째로 죽는다** —
  // `/embed`(발표 플레이어)도 `/preview`(드라이브식)도 마찬가지였다(사용자 실기기 3회).
  // 가른 방법: 같은 길로 가는 워드·엑셀 iframe은 폰에서 멀쩡하고, 같은 슬라이드 주소를
  // 앱 밖 사파리에서 열면 잘 뜬다 — 구글 iframe 전체가 아니라 슬라이드 하나다. 우리
  // 렌더러(services/pptx.js)로 떨어뜨리는 길은 사용자가 거부했다(HANDOFF §7). 그래서
  // 폰에서만 종류가 'slide-card'로 갈라지고, 화면은 첫 장 그림(lh3)과 새 탭 버튼만 세운다.
  // **되돌리기**(§3-5): previewKind.js의 `return 'slide-card'` 줄을 지우면 첫 줄이 깨진다.
  check('폰에서 슬라이드 사본은 iframe 없이 첫 장 그림 카드로 (previewKind)', () => {
    const phone = { mobile: true };
    assert.strictEqual(previewKind(copy('발표.pptx'), phone), 'slide-card',
      '폰에도 슬라이드 iframe을 싣는다 — 앱이 나간다');
    assert.strictEqual(previewKind(copy('옛발표.ppt'), phone), 'slide-card',
      '사본이 있으면 옛 형식도 같은 종류다');
    // 폰에서 멀쩡한 길은 건드리지 않는다 — 워드·엑셀 iframe은 죽지 않았다
    assert.strictEqual(previewKind(copy('회의록.docx'), phone), 'gdoc', '워드까지 같이 갈랐다');
    assert.strictEqual(previewKind(copy('명단.xlsx'), phone), 'sheet', '엑셀까지 같이 갈랐다');
    // 데스크톱은 2026-09-08 결정 그대로 구글 iframe이다
    assert.strictEqual(previewKind(copy('발표.pptx')), 'gdoc', '데스크톱까지 바뀌었다');
    // 사본이 없으면 그릴 그림도 없다 — 예전 그대로 우리 렌더러가 받는다
    assert.strictEqual(previewKind(drive('발표.pptx'), phone), 'slide', '사본 없는 PPT 판정이 바뀌었다');
    // 첫 장 그림은 구글 이미지 CDN(lh3)이 로그인 없이 내준다(실측 200 · image/png · 800×450)
    assert.strictEqual(slideThumbUrl(copy('발표.pptx')), 'https://lh3.googleusercontent.com/d/COPY1=w1200');
    assert.strictEqual(slideThumbUrl(drive('발표.pptx')), null, '사본이 없는데 그림 주소를 만든다');
    // 사본 주소는 **한 벌로 되돌렸다** — 폰 갈래를 주소에서 걷고 종류에서 가른다
    assert.strictEqual(previewCopyUrl(copy('발표.pptx')),
      'https://docs.google.com/presentation/d/COPY1/embed?start=false&loop=false&delayms=60000',
      '데스크톱 사본 주소가 바뀌었다');
  });

  // 배선 — 판정이 갈라져도 화면이 폭을 안 넘기면 폰에서도 그대로 iframe이다
  check('첨부 창의 폰 슬라이드 카드에는 iframe이 없다 (FilePreviewModal)', () => {
    assert.match(preview, /previewKind\(cur, \{ mobile: isMobile \}\)/,
      '종류 판정에 폭을 안 넘긴다 — 폰에서도 슬라이드 iframe이 실린다');
    const branch = preview.slice(preview.indexOf("if (kind === 'slide-card')"), preview.indexOf("if (kind === 'gdoc')"));
    assert.ok(branch, 'slide-card 가지를 못 찾았다');
    assert.ok(!/<iframe/.test(branch), '폰 슬라이드 카드에 iframe이 들어갔다 — 그게 앱을 죽인 것이다');
    assert.match(branch, /slideThumbUrl\(cur\)/, '첫 장 그림을 안 쓴다');
    assert.ok(/새 탭에서 열기/.test(branch) && /<Fallback/.test(branch),
      '새 탭으로 나가는 길이 없다 — 그림만 남으면 막다른 길이다');
  });

  check('사본 주소는 종류를 맞춘다 (previewCopyUrl)', () => {
    // 문서 사본을 spreadsheets 주소로 열면 아무것도 안 뜬다 — 칸이 종류마다 다르다
    assert.strictEqual(previewCopyUrl(copy('회의록.docx')),
      'https://docs.google.com/document/d/COPY1/preview?rm=minimal');
    assert.strictEqual(previewCopyUrl(copy('옛문서.doc')),
      'https://docs.google.com/document/d/COPY1/preview?rm=minimal');
    // 슬라이드는 embed다 — preview는 머리줄을 남기고 슬라이드를 작게 둔다.
    // start=false·delayms가 없으면 열자마자 저 혼자 넘어간다(기본이 자동 재생).
    // **슬라이드에만 rm=minimal이 없다**(사용자 요청 2026-09-09 "화살표로 다음·이전
    // 장표 갈 수 있게") — 구글이 아래에 그려 주는 `◀ 1 ▶` 줄이 그 인자에 같이 걷힌다.
    assert.strictEqual(previewCopyUrl(copy('발표.pptx')),
      'https://docs.google.com/presentation/d/COPY1/embed?start=false&loop=false&delayms=60000');
    assert.ok(!/rm=minimal/.test(previewCopyUrl(copy('발표.ppt')) || ''), '슬라이드에서 화살표 줄을 걷었다');
    assert.ok(/rm=minimal/.test(previewCopyUrl(copy('회의록.docx')) || ''), '문서에서는 머리줄을 남긴다');
    // 엑셀은 utils.sheetPreviewUrl과 같은 주소여야 한다(같은 사본을 두 곳에서 연다)
    assert.strictEqual(previewCopyUrl(copy('명단.xlsx')), sheetPreviewUrl(copy('명단.xlsx')),
      '엑셀 사본 주소가 두 곳에서 갈라졌다');
    // **편집 주소를 만들면 안 된다** — 링크를 아는 누구나 고칠 수 있다(HANDOFF §7 '첨부에 편집 권한 주기')
    assert.ok(!/\/edit/.test(previewCopyUrl(copy('회의록.docx')) || ''), '편집 주소를 내준다');
    assert.strictEqual(previewCopyUrl(drive('회의록.docx')), null, '사본이 없으면 주소도 없다');
    assert.strictEqual(previewCopyUrl(copy('결산.pdf')), null, 'PDF에는 구글 편집기가 없다');
    assert.strictEqual(previewCopyUrl(null), null, '값이 없어도 안전하다');
  });

  // 편집 주소는 **따로 있는 함수**가 만든다(copyEditUrl) — 위 previewCopyUrl은 영영
  // 보기다. 이 함수를 쓰는 곳은 둘이다: 주보 큐시트(교역자·마스터 — 2026-09-09)와
  // 업무 첨부(올린 사람·관리자·마스터 — 2026-09-11). 주소만 /edit이어도 실제 경계는
  // 드라이브의 편집자 목록이다(Apps Script v11 — 이름 있는 계정뿐. 'anyone writer'가 아니다).
  check('자격자만 편집 주소를 받는다 (copyEditUrl)', () => {
    assert.strictEqual(copyEditUrl(copy('큐시트.docx')),
      'https://docs.google.com/document/d/COPY1/edit?rm=minimal');
    assert.strictEqual(copyEditUrl(copy('명단.xlsx')),
      'https://docs.google.com/spreadsheets/d/COPY1/edit?rm=minimal');
    assert.strictEqual(copyEditUrl(copy('발표.pptx')),
      'https://docs.google.com/presentation/d/COPY1/edit?rm=minimal');
    assert.strictEqual(copyEditUrl(drive('큐시트.docx')), null, '사본이 없으면 주소도 없다');
    assert.strictEqual(copyEditUrl(copy('결산.pdf')), null, 'PDF에는 구글 편집기가 없다');
    assert.strictEqual(copyEditUrl(null), null, '값이 없어도 안전하다');
  });

  // 자격자인데도 읽기 화면이 뜨던 두 갈래 중 하나 — **브라우저의 기본 구글 계정**이
  // 편집자 계정과 다르면 구글이 읽기로 준다(사용자 신고 2026-09-10 — "편집 권한을 줬는데
  // 주보에서 수정이 안 된다"). `authuser=<이메일>`이 어느 계정으로 열지를 정한다.
  // 나머지 한 갈래(iframe의 서드파티 쿠키)는 주소로 못 고쳐서 새 탭 버튼이 받는다.
  check('이메일을 주면 authuser가 붙는다 (copyEditUrl)', () => {
    assert.strictEqual(copyEditUrl(copy('큐시트.docx'), { email: 'a@b.com' }),
      'https://docs.google.com/document/d/COPY1/edit?rm=minimal&authuser=a%40b.com',
      '이메일을 줘도 authuser가 안 붙는다');
    // 새 탭 버튼의 주소 — 폭이 넉넉하니 rm=minimal 없이 온전한 편집기다
    assert.strictEqual(copyEditUrl(copy('큐시트.docx'), { email: 'a@b.com', minimal: false }),
      'https://docs.google.com/document/d/COPY1/edit?authuser=a%40b.com');
    assert.strictEqual(copyEditUrl(copy('큐시트.docx'), { minimal: false }),
      'https://docs.google.com/document/d/COPY1/edit', '인자가 없으면 물음표도 없다');
    // + 는 이메일에 쓸 수 있는 글자다(joshua+church@gmail.com) — 안 감싸면 구글이 빈칸으로 읽는다
    assert.match(copyEditUrl(copy('큐시트.docx'), { email: 'a+c@b.com' }), /authuser=a%2Bc%40b\.com$/,
      '이메일을 encodeURIComponent로 감싸지 않았다');
    // 이메일이 없으면 **지금까지와 같은 주소**다(게스트·세션 없음)
    assert.strictEqual(copyEditUrl(copy('큐시트.docx'), {}), copyEditUrl(copy('큐시트.docx')),
      '이메일이 없을 때 주소가 달라졌다');
    // 보기 주소는 영영 보기다 — 이메일을 줘도 편집으로 새지 않는다(§7)
    assert.ok(!/\/edit/.test(previewCopyUrl(copy('큐시트.docx'), { email: 'a@b.com' }) || ''),
      'previewCopyUrl이 편집 주소를 만든다');
    assert.ok(!/authuser/.test(previewCopyUrl(copy('큐시트.docx')) || ''), '보기 주소에 계정을 싣지 않는다');
  });

  // 자격자에게는 **새 탭** 버튼이 언제나 있다(§8 기능을 숨기지 않음). 앱 안 창은
  // 서드파티 쿠키가 막힌 폰에서 읽기 화면이라, 이 버튼이 유일한 편집 길이다.
  check("자격자에게만 '구글 문서에서 편집'이 뜬다 (FilePreviewModal)", () => {
    assert.match(preview, /const editHref = canEditCopy \? copyEditUrl\(cur, \{ email: myEmail, minimal: false \}\) : null;/,
      '편집 주소가 자격(canEditCopy)에 매여 있지 않다');
    const btn = preview.slice(preview.indexOf('{editHref && ('), preview.indexOf('{!isMobile && ('));
    assert.ok(btn, '편집 버튼을 못 찾았다');
    assert.match(btn, /\{copyEditLabel\(cur\.name\)\}/, '버튼 글자가 사본 종류를 안 따른다');
    assert.match(btn, /target="_blank"/, '새 탭이 아니면 서드파티 쿠키에 다시 걸린다');
    assert.match(btn, /rel="noreferrer"/, 'rel이 없다');
    // 숨기는 조건(hover·모바일 감추기)을 달지 않는다 — 폰에서 이것뿐이다
    assert.ok(!/hidden|group-hover|isMobile/.test(btn), '버튼을 숨기는 조건이 붙었다');
    // 앱 안 iframe도 같은 계정으로 연다
    const branch = preview.slice(preview.indexOf("if (kind === 'gdoc')"), preview.indexOf("if (kind === 'sheet') {"));
    assert.match(branch, /copyEditUrl\(cur, \{ email: myEmail \}\)/, 'iframe 주소에 계정을 안 싣는다');
    // **폰·태블릿에는 편집 주소를 싣지 않는다**(사용자 신고 2026-09-18 · §6-34-h).
    // 아이폰 사파리가 iframe 안 구글 쿠키를 분할해서, 계정 목록은 읽히는데 문서를 열
    // 자격은 안 와 '액세스 권한 필요'가 떴다(읽기 화면조차 아니다). 보기 주소는
    // 로그인을 안 쓰므로 늘 뜨고, 폰에서 고치는 길은 위 새 탭 버튼 하나다.
    assert.match(branch, /canEditCopy && (inlineEdit && )?!isMobile && copyEditUrl\(cur, \{ email: myEmail \}\)/,
      '폰에서도 편집 주소를 싣는다 — 아이폰 사파리에서 첨부가 통째로 안 열린다');
  });

  // 업무 첨부는 **주소로 곧장 가고 편집자 붙이기는 뒤에서** 한다(2026-09-11 · §6-34-h).
  // 처음에는 빈 탭을 열고 권한을 기다린 뒤 주소를 실었는데 Apps Script 왕복 3~5초가
  // "about:blank가 떠 있다"로 보였다(사용자 지적). v11이 사본을 만들 때 편집자를 이미
  // 붙이므로 여기 grant는 옛 사본을 위한 보험이고, 기다릴 이유가 없다.
  check("첨부의 '구글 문서에서 편집'은 제스처 안에서 곧장 열고 권한은 뒤에서 붙인다", () => {
    const fn = preview.slice(preview.indexOf('const onEditClick = (e) => {'), preview.indexOf('const body = (() => {'));
    assert.ok(fn, 'onEditClick을 못 찾았다');
    const openAt = fn.indexOf("window.open(editHref, '_blank', 'noreferrer')");
    const grantAt = fn.indexOf('.then(onGrantEdit)');
    assert.ok(openAt > 0, '편집 주소를 제스처 안에서 곧장 열지 않는다(기다리면 팝업 차단·빈 탭 5초)');
    assert.ok(grantAt > openAt, '편집자 붙이기(onGrantEdit)가 여는 것보다 앞에 있다 — 그 기다림이 빈 탭이었다');
    assert.ok(!/window\.open\('', '_blank'\)/.test(fn) && !/tab\.location/.test(fn), '빈 탭을 먼저 여는 옛 길이 남아 있다');
    assert.match(fn, /showToast\(failText\(/, '권한 붙이기 실패를 말해 주지 않는다');
    // ⌘/Ctrl 누름은 브라우저에 맡긴다(앵커의 href가 그대로 남아 있어야 한다)
    assert.match(fn, /e\.metaKey \|\| e\.ctrlKey/, '보조키 누름을 브라우저에 안 넘긴다');
    // 자격은 올린 사람 + 관리자(마스터 포함 — 0028은 admins의 한 행이다)
    assert.match(att, /canEditCopy=\{isAdmin \|\| preview\.uploaded_by === userId\}/,
      '첨부 편집 자격이 올린 사람+관리자가 아니다');
    assert.match(att, /onGrantEdit=\{\(\) => grantCopyEditors\(preview, \[\]\)\}/,
      '첨부가 편집자 붙이기를 안 건다');
  });

  check('무엇에 사본을 만들지가 앱과 스크립트에서 같다 (previewCopyOf)', () => {
    for (const n of ['a.xlsx', 'a.xlsm', 'a.xls', 'a.csv']) assert.strictEqual(previewCopyOf(n), 'spreadsheet', n);
    for (const n of ['a.docx', 'a.doc']) assert.strictEqual(previewCopyOf(n), 'document', n);
    for (const n of ['a.pptx', 'a.ppt']) assert.strictEqual(previewCopyOf(n), 'presentation', n);
    for (const n of ['a.pdf', 'a.png', 'a.zip', 'a', '']) assert.strictEqual(previewCopyOf(n), null, n);
    // 편집 버튼 글자는 사본의 종류 이름(2026-10-02)
    assert.strictEqual(copyEditLabel('결산.xlsx'), '구글 시트에서 편집');
    assert.strictEqual(copyEditLabel('큐시트.docx'), '구글 문서에서 편집');
    assert.strictEqual(copyEditLabel('설교.pptx'), '구글 슬라이드에서 편집');
    // 스크립트의 표와 확장자 목록이 같아야 한다 — 한쪽만 늘면 "사본은 있는데 안 열리는 파일"
    const inScript = new Set([...scriptmd.matchAll(/(\w+):\s*\['GOOGLE_(\w+)'/g)].map(m => m[1]));
    for (const ext of ['xlsx', 'xlsm', 'xls', 'csv', 'docx', 'doc', 'pptx', 'ppt']) {
      assert.ok(inScript.has(ext), `스크립트의 COPY_AS에 ${ext}가 없다`);
    }
  });
}

check('앱이 v7에 워드·PPT 변환을 보내지 않는다', () => {
  // v7의 convert는 종류를 안 보고 **시트** 사본을 만든다. 워드를 보내면 글자가 표 칸에
  // 흩어진 사본이 preview_file_id에 박히고, 되돌리려면 사본을 지우고 칸을 비워야 한다.
  assert.ok(!/convert:\s*true/.test(cloud), 'cloud.js가 convert: true를 보낸다 — v7이 그것만 보고 시트 사본을 만든다');
  const fn = cloud.slice(cloud.indexOf('function attachPreviewCopy'));
  assert.ok(fn, 'attachPreviewCopy가 없다');
  assert.match(fn.slice(0, 400), /kind !== 'spreadsheet' && Number\(version \|\| 0\) < 8/,
    '스크립트 판을 안 보고 워드·PPT 변환을 보낸다');
  // 주석 길이에 흔들리지 않게 **호출 자리에서** 잰다(앞에서 900자를 세다가 주석 몇 줄에 깨졌다)
  assert.match(fn.slice(fn.indexOf("action: 'convert'"), fn.indexOf("action: 'convert'") + 120),
    /convertTo: kind/, 'convert 액션에 convertTo를 안 싣는다');
});

check('사본 만들기가 업로드 응답을 막지 않는다', () => {
  // v7은 upload 안에서 변환까지 끝내고 답해서 올리는 시간에 변환 시간이 그대로 더해졌다
  // (사용자 지적 — "미리보기에서 엄청 오래 기다렸다가 봐야하는데"). 지금은 행을 만든 뒤
  // 뒤에서 붙인다. await을 붙이면 그 개선이 통째로 사라진다.
  assert.ok(!/await attachPreviewCopy/.test(cloud), 'attachPreviewCopy를 기다린다 — 두 단계로 가른 뜻이 없어진다');
  assert.match(cloud, /attachPreviewCopy\(row, \{/, '올린 뒤 사본을 붙이지 않는다');
  // 사본 id는 행에 UPDATE로 따라 붙는다(RLS files_update는 승인된 사람에게 열려 있다 · 0047)
  assert.match(cloud.slice(cloud.indexOf('function attachPreviewCopy')),
    /from\('files'\)\.update\(\{ preview_file_id: out\.previewId \}\)/, '사본 id를 행에 안 적는다');
  // 실패는 조용히 — 첨부는 이미 목록에 있고, 사본이 없으면 예전 길로 떨어질 뿐이다
  assert.ok(!/showToast[^\n]*사본/.test(cloud), '사본 실패로 토스트를 띄운다');
});

check('백필이 v8 미만에서 워드·PPT를 건너뛴다', () => {
  assert.match(backfill, /Number\(probe\.version \|\| 0\)/, '스크립트 판을 안 읽는다');
  assert.match(backfill, /r\.kind === 'spreadsheet' \|\| VERSION >= 8/, 'v8 미만에서도 워드·PPT를 보낸다');
  // 목록을 여기 따로 들면 앱과 갈라진다
  assert.match(backfill, /from '\.\.\/src\/services\/previewKind\.js'/, '확장자 표를 앱과 나눠 쓰지 않는다');
  // 읽기가 기본이고 --fix는 명시해야 한다(사본을 만드는 일은 되돌리기가 번거롭다)
  assert.match(backfill, /const FIX = process\.argv\.includes\('--fix'\)/, '읽기가 기본이 아니다');
});

check('gdoc은 구글 화면을 그대로 띄운다 (FilePreviewModal)', () => {
  const branch = preview.slice(preview.indexOf("if (kind === 'gdoc')"), preview.indexOf("if (kind === 'sheet') {"));
  assert.ok(branch, 'gdoc 가지를 못 찾았다');
  // 폭 갈래는 이 주소가 아니라 **종류**가 가른다(위 '첨부 창의 폰 슬라이드 카드에는 …')
  assert.match(branch, /previewCopyUrl\(cur\)/, '사본 주소를 안 쓴다');
  // 구글 미리보기는 언제나 밝은 화면이다 — 투명하게 두면 다크 모드에서 글자가 안 보인다
  assert.match(branch, /bg-white/, '흰 바탕을 안 깐다');
  assert.match(branch, /w-full h-full/, '틀을 꽉 안 채운다');
  // 뜨기 전에는 스켈레톤이 같은 자리를 채운다(빈 흰 칸이 먼저 보이면 그게 더 나쁘다)
  assert.match(branch, /!frameReady && <PreparingFrame absolute stalled=/, '준비 중 자리가 없다');
  // 모바일에서 틀을 940px로 넓히는 것은 **구글 문서(A4 종이)** 이야기다. 슬라이드
  // `embed`는 제 틀에 맞춰 줄여 그리므로 넓히면 다 보이던 장표가 잘린다(감사 2026-09-13).
  assert.match(branch, /previewCopyOf\(cur\.name\) !== 'presentation'/, '슬라이드까지 940px로 넓힌다');
  // `x-scroll-lock`은 touch-action: pan-x라 **틀 안의 세로 스크롤을 막는다** — 손가락으로
  // 문서를 내려 읽을 수가 없었다. 가로 넘침만 막는 쪽으로 갈랐다.
  assert.match(branch, /panMobile \? 'overflow-x-auto overscroll-x-contain' : ''/,
    '구글 틀을 touch-action: pan-x(x-scroll-lock)로 감쌌다 — 세로로 못 읽는다');
  assert.match(branch, /FRAME_SETTLE/, 'onLoad 직후에 걷으면 첫 장이 안 그려진 채로 보인다');
  // 어느 뷰어인지 화면이 거짓말하지 않는다(§6-29-b) — 사본은 구글이다
  const note = /const viewerNote = \(row\) => \(([\s\S]{0,200}?)\);/.exec(preview)?.[1] || '';
  assert.match(note, /preview_file_id/, '사본으로 그리는 파일이 마이크로소프트로 적힐 수 있다');
});

check('틀로 그리는 갈래는 전부 시간 제한이 있다', () => {
  // 감사 2026-09-13: 'office' 하나만 시간을 재고 있었는데 첨부가 전부 드라이브로
  // 옮겨진 뒤 그 갈래는 도달하지 않는다. 구글 틀이 막히면(서드파티 프레임 차단·
  // 콘텐츠 차단기) onLoad가 영영 안 와서 **스켈레톤이 그대로 남았다**. 'drive' 가지는
  // timedOut을 읽고 있으면서 타이머는 안 켜져 있어, 지키는 척만 하고 있었다.
  assert.match(preview, /const FRAME_KINDS = new Set\(\['office', 'drive', 'sheet', 'gdoc'\]\)/,
    '틀 갈래 목록이 없다');
  assert.match(preview, /if \(!FRAME_KINDS\.has\(kind\) \|\| frameReady\) return;/, '시간 제한이 갈래 하나에만 걸려 있다');
  // 시간이 지나도 **틀은 그대로 둔다** — 늦게라도 뜨면 살아나야 한다(내용을 바꿔치면
  // 그 뒤에 온 onLoad가 갈 곳이 없다). 덮개만 '새 탭에서 열기'로 바뀐다.
  assert.ok(!/timedOut && !frameReady\) return <Fallback/.test(preview), '시간이 지나면 틀을 통째로 걷어낸다');
  assert.match(preview, /function PreparingFrame\(\{ absolute = false, stalled = false, onOpen = null(, pct = null)? \}\)/,
    '준비 중 자리가 나가는 길을 줄 수 없다');
  // 표에 사본이 없는 갈래도 같은 카드를 쓴다 — 예전에는 여기만 누를 것 없는 글자 두 줄이었다
  assert.match(preview, /<Fallback row=\{cur\} message="이 파일은 표로 볼 수 없어요\." onOpen=\{openExternal\} \/>/,
    '표를 못 그릴 때 새 탭으로 갈 길이 없다');
});

check('확대는 우리가 그리는 갈래에만 있고 PDF는 다시 그린다', () => {
  // 사용자 결정 2026-09-13 — `index.html`의 `maximum-scale=1.0`이 안드로이드에서 손가락
  // 확대를 막고 '화면 가득'은 데스크톱 전용이라, 폰에서 사진 하나 키울 길이 없었다.
  const pdfview = read('src/components/PdfView.jsx');
  const html = read('index.html');
  // 한글 파일(hwp)도 우리가 그리는 갈래다(2026-12-08 · HwpView)
  assert.match(preview, /const ZOOM_KINDS = new Set\(\['image', 'pdf', 'hwp'\]\)/,
    '확대 갈래 목록이 없다(구글 틀·오피스 뷰어에는 붙이지 않는다 — 안쪽에 손댈 수 없다)');
  // 머리줄의 `－ 100% ＋` 버튼은 걷었다(사용자 결정 2026-09-14 — "150%, 200% 붙이지 말고
  // 손가락으로 펴고, 마우스로 휠로 펼 수 있게끔"). 배율은 연속이고 키우는 길은 셋이다 —
  // 손가락 오므리기 · 컨트롤/⌘+휠 · 두 번 누르기.
  assert.ok(!/\{canZoom && \(/.test(preview), '머리줄 확대 버튼이 되살아났다(사용자가 뺀 것이다)');
  assert.match(preview, /const ZOOM_MIN = 1;[\s\S]{0,600}const ZOOM_MAX = 3;/, '배율 상·하한이 없다');
  // **안드로이드에는 gesture*가 없다** — 두 손가락 사이 거리를 우리가 직접 재야 한다.
  assert.match(preview, /e\.touches\.length === 2/, '안드로이드에서 손가락으로 확대할 길이 없다');
  assert.match(preview, /addEventListener\('touchmove', onTouchMove, opt\)/,
    'touchmove가 passive라 preventDefault가 안 먹는다');
  // 사파리는 터치와 gesture를 둘 다 준다 — 한쪽이 손을 떼야 배율이 두 번 걸리지 않는다
  assert.match(preview, /if \(gestureRef\.current\) return;/, '사파리에서 배율이 두 번 적용된다');
  // 데스크톱은 컨트롤/⌘+휠만 배율이다 — 그냥 휠은 스크롤이어야 긴 PDF를 읽는다
  assert.match(preview, /if \(!e\.ctrlKey && !e\.metaKey\) return;/, '그냥 휠까지 확대로 먹는다');
  // 파일을 바꾸면 배율이 돌아온다(앞 사진을 3배로 보던 채로 다음 사진이 열리면 안 된다)
  assert.match(preview, /zoomRef\.current = ZOOM_MIN; setZoom\(ZOOM_MIN\);/, '사진을 넘길 때 배율이 남는다');
  // PDF는 CSS로 늘리지 않고 그 배율로 **다시 그린다** — 대신 실제 픽셀에 상한이 있다
  assert.match(pdfview, /const MAX_CANVAS_PX_W = 3000;/, '캔버스 픽셀 상한이 없다(확대에서 메모리가 터진다)');
  assert.match(pdfview, /\(\(host\.clientWidth \|\| boxW\) - 16\) \* drawZoom/, 'PDF가 배율대로 다시 그려지지 않는다');
  assert.match(pdfview, /\}, \[blob, src, boxW, drawZoom\]\);/, '배율을 바꿔도 다시 그리지 않는다');
  // 연속 배율이라 **손이 멎은 뒤에** 다시 그린다 — 따라가며 50쪽을 매번 그리면 폰이 멈춘다
  assert.match(pdfview, /const ZOOM_SETTLE = \d+;/, 'PDF가 손가락을 따라 매번 다시 그려진다');
  // 이 함정이 사라지면 확대 줄의 존재 이유 절반이 없어진다 — 값이 바뀌면 여기서 알린다
  assert.match(html, /maximum-scale=1\.0/, 'viewport의 maximum-scale이 바뀌었다 — §6-29-z-13을 다시 보세요');
});

check('손가락 확대는 손짓 동안 리액트를 거치지 않는다', () => {
  // 사용자 신고 2026-09-17 — "손가락으로 줌인 줌아웃 하면 프레임 단위로 끊겨가지고".
  // touchmove마다 setZoom을 부르면 매 프레임 창 전체가 다시 그려지고, 사진은 감싸개 폭이
  // `zoom × 100%`라 레이아웃까지 다시 잡힌다(PDF는 캔버스 쉰 장). 그래서 손짓 동안에는
  // 내용 층(data-zoom-layer)에 transform만 먹이고, 커밋은 손가락이 둘 미만이 되는 순간 한 번뿐이다.
  const pdfview = read('src/components/PdfView.jsx');
  assert.match(preview, /liveScale\(d \/ startD, midX\(e\.touches\), midY\(e\.touches\)\);/,
    'touchmove가 transform이 아니라 상태로 배율을 바꾼다 — 폰에서 프레임 단위로 끊긴다');
  assert.ok(!/onTouchMove = \(e\) => \{[\s\S]{0,700}?setZoom\(/.test(preview),
    'touchmove가 setZoom을 부른다 — 손가락마다 창 전체가 다시 그려진다');
  // 아이폰의 실제 경로는 gesture*다 — 거기도 같은 대접이어야 한다
  assert.match(preview, /const onChange = \(e\) => \{ e\.preventDefault\(\); liveScale\(e\.scale \|\| 1, e\.clientX, e\.clientY\); \};/,
    '사파리 gesturechange가 매 프레임 리렌더를 일으킨다');
  assert.ok(!/const onChange = \(e\) => \{[^}]*zoomTo\(/.test(preview),
    'gesturechange가 배율을 곧바로 커밋한다');
  // 커밋은 손가락이 둘 미만이 되는 순간 한 번. 사파리는 gestureend와 touchend를 둘 다 준다.
  // (2026-10-15부터 같은 자리에서 밀어서 넘기기도 본다 — 커밋 줄은 맨 앞 그대로)
  assert.match(preview, /const onTouchEnd = \(e\) => \{\s*if \(e\.touches\.length < 2\) \{ startD = 0; liveCommit\(\); \}/,
    '손을 뗄 때 커밋하지 않는다');
  assert.match(preview, /const liveCommit = useCallback[\s\S]{0,160}?pinchRef\.current = null;/,
    '커밋이 두 번 먹는다(사파리는 gestureend·touchend를 둘 다 준다)');
  // transform은 **새 배율이 그려진 뒤**에 걷는다 — 먼저 걷으면 한 프레임 옛 배율이 번쩍인다
  assert.match(preview, /if \(!pinchRef\.current\) liveStrip\(\);/,
    '라이브 transform을 커밋 전에 걷는다 — 한 프레임 동안 옛 배율이 보인다');
  assert.match(preview, /pinchRef\.current = null; liveStrip\(\);/,
    '사진을 넘길 때 라이브 transform이 남는다');
  // 걸리는 자리는 통이 아니라 내용 층이다 — 통에 걸면 스크롤까지 같이 늘어난다
  // (relative — 확대용 큰 그림이 같은 층에 겹친다 · 56-c)
  assert.match(preview, /<div data-zoom-layer=""( className="relative")? style=\{layerStyle\}>/, '사진에 확대 층이 없다');
  // 층은 **통 크기의 배수가 아니라 그림만큼**이다(사용자 지적 2026-09-17 — 세로로 긴 표를
  // 키우면 아래·오른쪽 빈 자리가 스크롤 범위에 들어갔다). 통의 배수로 두면 `object-contain`의
  // 레터박스 여백까지 같은 배수로 커져 빈 종이를 스크롤하게 된다.
  assert.match(preview, /width: natural\.w \* fit \* zoom, height: natural\.h \* fit \* zoom/,
    '확대 층이 그림 크기의 배수가 아니다 — 레터박스 여백까지 스크롤 범위가 된다');
  assert.match(preview, /Math\.min\(boxSize\.w \/ natural\.w, boxSize\.h \/ natural\.h, 1\)/,
    '작은 그림이 배율 1에서 늘어난다(옛 max-w-full의 뜻이 빠졌다)');
  // 가운데 맞추기는 여백이 아니라 격자가 한다 — `safe`가 없으면 넘친 내용의 왼쪽·위가 잘린다
  assert.match(preview, /placeContent: fit > 0 \? 'safe center' : 'stretch'/,
    "넘친 그림의 시작 쪽으로 스크롤할 수 없다(safe가 빠졌다)");
  // 층 크기는 픽셀이어야 한다 — 격자로 가운데를 맞추면 퍼센트가 순환이 되어 0으로 무너진다
  assert.ok(!/data-zoom-layer[\s\S]{0,200}?\$\{zoom \* 100\}%/.test(preview),
    '층 크기가 퍼센트다 — 격자 안에서 0으로 무너진다');
  // 밀 수 있는 끝은 **층**을 재서 셈한다 — 내용이 칸보다 작을 때 scrollWidth는 칸 크기라 거짓이다
  assert.match(preview, /sw: Math\.max\(el\.offsetWidth, el\.scrollWidth\), sh: Math\.max\(el\.offsetHeight, el\.scrollHeight\),/,
    '손짓 중 밀 수 있는 끝을 통이 아니라 층에서 세지 않는다 — 손 뗄 때 튄다');
  // 층 크기를 `getBoundingClientRect`로 재면 창이 뜰 때의 등장 애니메이션(zoom-in-95)에
  // 95%로 잡히고, 나중에 스크롤바가 생겨 다시 재는 순간 그림이 5.3% 튄다(2026-09-17 실측).
  assert.match(preview, /setBoxSize\(\{ w: zoomBox\.offsetWidth, h: zoomBox\.offsetHeight \}\)/,
    '칸 크기를 transform 먹은 값으로 잰다 — 등장 애니메이션 중에는 95%다');
  // `<img>`에 폭·높이가 없으면 제 원래 크기까지만 커진다 — 작은 그림이 손을 떼는 순간 도로 줄었다
  assert.match(preview, /className="w-full h-full object-contain rounded-md[" ]/,   // 뒤에 bg-white(투명 PNG · f1bab20)가 붙어도 된다
    '사진이 층을 채우지 않는다 — 원래 크기보다 못 커져서 손 떼면 도로 줄어든다');
  // 내용이 칸보다 작으면 격자가 가운데로 잡아 주는데, 손짓 중 transform은 층의 왼쪽 위에서
  // 자란다 — 그 여백이 줄어드는 만큼을 안 더하면 **배율 1에서 시작한 손짓이 또 미끄러진다**.
  assert.match(preview, /const dl = s\.pl > 0\.5 \? Math\.max\(0, \(s\.cw - s\.sw \* k\) \/ 2\) - s\.pl : 0;/,
    '가운데 맞추기 여백이 줄어드는 만큼을 안 더한다 — 맞춤에서 시작한 손짓이 미끄러진다');
  assert.match(preview, /pl: el\.offsetLeft, pt: el\.offsetTop,/, '손짓 시작에 그 여백을 재지 않는다');
  // 앞 사진의 크기를 들고 있으면 다음 사진이 그 비율로 선다
  assert.match(preview, /setNatural\(null\);/, '사진을 넘길 때 앞 그림의 크기가 남는다');
  assert.match(pdfview, /<div ref=\{layerRef\} data-zoom-layer="" \/>/, 'PDF에 확대 층이 없다');
  // PDF 쪽 틈은 배율을 따라간다 — 8px 고정이면 transform이 늘린 틈과 어긋나 손을 뗄 때 튄다
  assert.match(pdfview, /const PAGE_GAP = 8;/, 'PDF 쪽 틈 값이 없다');
  assert.match(pdfview, /marginBottom = `\$\{PAGE_GAP \* zoom\}px`/, 'PDF 쪽 틈이 배율을 안 따라간다');
  assert.match(pdfview, /marginBottom = `\$\{PAGE_GAP \* drawZoom \* live\}px`/, '다시 그린 쪽의 틈이 배율과 어긋난다');
  // 데스크톱 휠은 그대로 커밋 방식이다(이산 이벤트라 그게 자연스럽고 문제도 없었다)
  assert.match(preview, /zoomTo\(zoomRef\.current \* Math\.exp\(-dy \* WHEEL_ZOOM_K\), e\.clientX, e\.clientY\);/,
    '컨트롤/⌘+휠 확대가 사라졌다');
  // 손짓 동안 통의 스크롤을 직접 쓰면 안 된다 — 맞춤(배율 1)의 통은 `overflow-hidden`이라
  // 그 값이 아이폰에서 먹지 않았고, 기준점 보정이 죽어 **사진이 그냥 아래로 미끄러졌다**
  // (사용자 신고 2026-09-17 두 번째 — "확대가 밑으로 내려가는데"). 옮길 만큼은 translate로 준다.
  assert.match(preview, /translate\(\$\{dl \+ s\.box\.scrollLeft - s\.tl\}px, \$\{dt \+ s\.box\.scrollTop - s\.tt\}px\) scale\(\$\{k\}\)/,
    '손짓 중 기준점 보정이 translate가 아니다 — 배율 1에서는 스크롤이 안 먹는다');
  assert.ok(!/const liveScale = useCallback[\s\S]{0,1200}?s\.box\.scroll(Left|Top) =/.test(preview),
    '손짓 동안 통의 스크롤을 직접 쓴다');
  // 손짓 중 보여 주던 그 자리가 손을 뗄 때 그대로 진짜 스크롤이 된다
  assert.match(preview, /anchorRef\.current = \{ k: 1, ox: 0, oy: 0, sl: s\.tl, st: s\.tt \};/,
    '손짓 중 보여 주던 자리가 커밋으로 이어지지 않는다');
  // 사파리 GestureEvent의 clientX/Y는 실기기로 재어 보지 못했다 — 비면 셈이 NaN이 되어
  // 기준점이 통째로 0이 된다(= 같은 증상). 빈 값은 여기서 멎어야 한다.
  assert.match(preview, /const cx = Number\.isFinite\(px\) \? px : r\.left \+ r\.width \/ 2;/,
    '손가락 가운데를 못 받으면 기준점이 NaN이 된다');
  assert.match(preview, /const ox = Number\.isFinite\(px\) \? px - s\.rl : s\.ox;/,
    '손짓 중 손가락 가운데가 비면 셈이 NaN이 된다');
});

check('PDF는 다시 그리는 동안 화면을 비우지 않는다', () => {
  // 사용자 신고 2026-09-17 — "확대를 하면 중간중간 프레임이 끊긴 것처럼 하얗게 한 0.01초
  // 끊겼다가 돌아온다". 먼저 비우고 다시 붙이면 첫 쪽이 붙을 때까지 종이가 없어 바탕이
  // 드러난다(비우는 순간 scrollHeight가 통째로 접히는 것도 같이 재 봤다).
  const pdfview = read('src/components/PdfView.jsx');
  assert.match(pdfview, /if \(!inPlace\) layer\.replaceChildren\(\);/,
    '다시 그리기 전에 무조건 비운다 — 그 사이가 하얗게 보인다');
  assert.match(pdfview, /const old = layer\.children\[n - 1\];[\s\S]{0,80}?if \(old\) layer\.replaceChild\(canvas, old\); else layer\.appendChild\(canvas\);/,
    '쪽을 제자리에서 갈아 끼우지 않는다');
  // 다 그린 뒤에 끼운다 — 빈 캔버스를 먼저 붙이면 그 자리가 그리는 동안 빈 종이다
  assert.match(pdfview, /await page\.render\(\{ canvasContext: canvas\.getContext\('2d'\), viewport \}\)\.promise;[\s\S]{0,900}?layer\.replaceChild\(canvas, old\)/,
    '빈 캔버스를 먼저 붙이고 그린다');
  // 다시 그리는 도중 배율이 또 바뀌면 두 배율의 쪽이 층에 섞인다 — 쪽마다 제 배율에서 곱해야 한다
  assert.match(pdfview, /canvas\.dataset\.z = String\(drawZoom\);/, '쪽이 어느 배율에서 그려졌는지 적지 않는다');
  assert.match(pdfview, /base \* \(zoom \/ \(Number\(el\.dataset\?\.z\) \|\| drawZoom\)\)/,
    'CSS 확대가 섞인 배율을 셈하지 못한다');
  // 좌우 여백도 배율을 따라간다 — `mx-auto`는 쪽이 칸보다 넓어지는 순간 0으로 접혀서
  // 손짓 중의 transform(여백까지 늘린다)과 어긋나고, 손을 뗄 때 종이가 옆으로 뛴다.
  assert.match(pdfview, /const PAGE_SIDE = 8;/, '쪽 좌우 여백 값이 없다');
  assert.match(pdfview, /marginLeft = el\.style\.marginRight = `\$\{PAGE_SIDE \* zoom\}px`/,
    '좌우 여백이 배율을 안 따라간다');
  assert.ok(!/canvas\.className = '[^']*mx-auto/.test(pdfview),
    'mx-auto가 살아 있다 — 배율이 커지면 여백이 0으로 접힌다');
  // 비율 스크롤 기억은 **비우는 길에만** 쓴다(제자리 교체 중에 끌어올리면 읽던 자리를 뺏는다)
  assert.match(pdfview, /const keepScroll = \(\) => \{[\s\S]{0,40}?if \(inPlace\) return;/,
    '제자리 교체 중에 스크롤을 끌어올린다');
});

check('옛 브라우저에서도 PDF가 그려진다 (pdf.js가 그냥 쓰는 최신 API 채우기)', () => {
  // 크롬 131에서 재현했다: 고치기 전에는 PDF가 **한 장도** 안 그려지고
  // "a.toHex is not a function" → "…getOrInsertComputed is not a function" →
  // "t.bytes is not a function"으로 차례로 떨어졌다. 셋을 채우니 한글까지 그대로 나온다.
  // 가장 늦은 것이 사파리 26이라, 고치기 전에는 **iOS 18에서 첨부 PDF가 통째로 막혀
  // 있었다.** 화면에는 "미리보기를 그릴 수 없어요"만 떠서 파일 탓으로 보인다.
  const poly = read('src/services/pdfPolyfill.js');
  const entry = read('src/services/pdfWorkerEntry.js');
  const pdfview = read('src/components/PdfView.jsx');
  for (const m of ['toHex', 'toBase64', 'fromBase64', 'getOrInsertComputed', 'bytes']) {
    assert.ok(poly.includes(m), `${m}을 안 채운다`);
  }
  // **워커에도 들어가야 한다** — pdf.worker는 다른 전역이라 앱 쪽 폴리필이 안 따라간다.
  // 그리고 **폴리필이 워커보다 먼저** import돼야 한다(뒤면 이미 터진 뒤다).
  const iPoly = entry.indexOf("import './pdfPolyfill.js'");
  const iWorker = entry.indexOf('pdf.worker');
  assert.ok(iPoly >= 0 && iWorker > iPoly, '워커 껍데기가 폴리필을 워커보다 먼저 부르지 않는다');
  // PdfView는 pdf.worker를 바로 가리키면 안 된다 — 껍데기를 지나야 폴리필이 돈다.
  assert.match(pdfview, /pdfWorkerEntry\.js\?worker&url/, '워커 껍데기를 지나지 않는다(폴리필이 워커에 안 들어간다)');
  assert.ok(!/pdf\.worker\.min\.mjs\?url/.test(pdfview), 'pdf.worker를 그대로 가리키고 있다');
  assert.match(pdfview, /import '\.\.\/services\/pdfPolyfill\.js'/, '앱 쪽 폴리필이 없다');
});

check('두 번 눌러 확대하는 창은 브라우저 확대를 끊는다', () => {
  // 사용자 신고 2026-09-13 — "확대했다가 축소하면 다른 버튼이 안 눌리고 업무 상세
  // 밖으로 나가지지도 않는다". 더블탭을 안 끊으면 우리 배율만 바뀌는 게 아니라
  // **브라우저가 페이지 자체를 확대**해서, fixed로 깔린 창이 보이는 영역보다 커진다.
  // 배율을 되돌려도 버튼은 화면 밖이라 "안 눌리는" 것으로 보인다.
  const css = read('src/index.css');
  assert.match(css, /@utility tap-zoom-lock \{[\s\S]{0,200}touch-action: manipulation;/,
    'tap-zoom-lock이 더블탭 확대를 안 끊는다');
  // 두 번 눌러 확대하는 자리(사진)가 이 창 안에 있으므로 창 전체에 건다
  assert.match(preview, /tap-zoom-lock bg-canvas/, '미리보기 창에 tap-zoom-lock이 없다');
  assert.match(preview, /onDoubleClick=\{\(e\) => zoomTo\(/, '두 번 눌러 확대가 사라졌다');

  // 손가락으로 오므리는 것도 **우리 배율로 받는다**(사파리 전용 gesture*).
  // iOS는 maximum-scale을 무시해 페이지 자체가 확대되고, 그러면 fixed로 깔린 이 창이
  // 보는 화면 밖으로 나가 "확대한 뒤 밀면 버튼이 안 먹는" 상태가 된다(신고 두 번째).
  // touch-action으로는 못 막는다 — gesturestart를 preventDefault 하는 길뿐이다.
  assert.match(preview, /addEventListener\('gesturestart'/, '손가락 확대가 페이지 확대로 샌다');
  assert.match(preview, /passive: false/, 'preventDefault가 먹지 않는다(passive 기본값)');
  // **우리 배율이 있는 갈래에서만** 막는다 — 구글 틀에서 막으면 키울 길을 뺏는 것이다
  assert.match(preview, /if \(!canZoom\) return;[\s\S]{0,600}?gesturestart/,
    '손가락 확대 처리가 canZoom으로 갈라져 있지 않다 — 구글 틀에서는 키울 길을 뺏으면 안 된다');
  // 끝까지 민 뒤 스크롤이 뒤 화면으로 넘어가지 않게
  assert.match(preview, /overflow-auto overscroll-contain/, '확대한 통이 스크롤을 뒤로 넘긴다');
  assert.match(read('src/components/PdfView.jsx'), /overflow-y-auto overscroll-contain/, 'PDF 통이 스크롤을 뒤로 넘긴다');
});

check('확대한 그림·PDF는 끌어서 밀고, 브라우저 끌어놓기는 끊는다', () => {
  // 사용자 신고 2026-09-13 세 번째 — "마우스로 미리보기 화면에서 사진을 드래그하려고만
  // 해도 다른 버튼이나 화면 동작을 안 해". 원인 둘:
  //  · 손가락은 브라우저가 알아서 밀지만 **마우스에는 그런 것이 없다** — 확대해 놓고
  //    데스크톱에서 볼 수가 없었다.
  //  · 그냥 끌면 브라우저가 **이미지 끌어놓기**를 시작해서 그 손짓 동안 mouseup·click이
  //    통째로 사라진다. 놓은 자리에 따라 창이 닫히거나 아무 일도 안 난 것처럼 보였다.
  const media = read('src/components/media.jsx');
  const pdfview = read('src/components/PdfView.jsx');
  // 그림이 안 오면 '준비하고 있어요'(돌아가는 고리)가 걷혀야 한다 — 예전에는 `state !== 'ready'`를 따라가
  // '불러오지 못했어요'와 같은 자리에 겹쳐 서서 끝나지 않는 로딩으로 읽혔다(첨부 실측 2026-10-02).
  assert.match(media, /\{loadingText && state === 'loading' && \(/, '그림이 실패해도 준비 중 문구가 남는다(실패 문구와 겹친다)');
  assert.match(media, /export function usePanDrag/, '끌어서 미는 한 벌이 없다');
  // **주석이 아니라 `<img>`에 실제로 붙어 있어야 한다** — 처음 쓴 단정은 머리말의
  // 낱말에도 걸려서, 속성을 지워도 통과했다(되돌려 확인하다 잡았다).
  const tag = media.slice(media.indexOf('src={src} alt={alt} title={title}'), media.indexOf('loading="lazy"'));
  assert.match(tag, /draggable=\{false\}/, '그림이 브라우저 끌어놓기 대상으로 남아 있다');
  // preventDefault를 pointerdown에서 부르면 뒤따르는 click·dblclick이 같이 사라져서
  // '두 번 눌러 확대'가 죽는다 — 끌어놓기는 draggable={false}가 막는다.
  const hook = media.slice(media.indexOf('export function usePanDrag'), media.indexOf('// 본문 이미지처럼'));
  assert.ok(!/e\.preventDefault\(\)/.test(hook), 'pointerdown에서 preventDefault를 부른다 — 두 번 눌러 확대가 죽는다');
  // 손가락·펜은 브라우저가 이미 밀고 있다(여기서 또 밀면 두 번 밀린다)
  assert.match(hook, /e\.pointerType !== 'mouse'/, '손가락까지 우리가 민다 — 두 번 밀린다');
  // 사진과 PDF가 **같은 한 벌**을 쓴다
  assert.match(preview, /usePanDrag\(\)/, '사진 통이 끌어서 밀리지 않는다');
  assert.match(pdfview, /usePanDrag\(\)/, 'PDF 통이 끌어서 밀리지 않는다');
  // 사진을 끌다가 딤에서 손을 떼면 click이 공통 조상(딤)에서 난다 — 누른 곳도 딤이어야 닫는다
  assert.match(preview, /downOnDim\.current = e\.target === dimRef\.current/, '딤 누름 판정이 없다');
  assert.match(preview, /e\.target === dimRef\.current && downOnDim\.current/, '끌다 떼면 창이 제멋대로 닫힌다');
});

check('첫 화면 벤더 칸이 lazy 무거운 것을 삼키지 않는다', () => {
  // 2026-09-14: `/assets/*`가 immutable 캐시라(vercel.json), 잘 바뀌지 않는 벤더를 따로
  // 칸에 내면 **앱만 고친 배포에서 재방문자가 129 kB(gzip)를 다시 안 받는다**(실측 —
  // 앱 코드를 고쳐도 vendor 해시가 그대로였다).
  //
  // **함정**: `node_modules`를 통째로 묶으면 지금 lazy로 잘 빠져 있는 것들이 그 칸에
  // 끌려 들어와 첫 화면이 1,096 → **2,052 kB**가 된다(그렇게 해 보고 되돌렸다).
  // 그래서 목록은 **첫 화면에 이미 있는 패키지 이름**만이어야 한다.
  const vite = read('vite.config.js');
  const list = /const EAGER_VENDORS = \[([\s\S]*?)\]/.exec(vite)?.[1];
  assert.ok(list, '첫 화면 벤더 목록(EAGER_VENDORS)이 없다');
  // 한 번도 안 여는 사람까지 받게 되는 것들 — 여기 끼면 안 된다
  for (const heavy of ['tiptap', 'pdfjs', 'jspdf', 'html2canvas', 'modern-screenshot', 'qrcode', 'dompurify']) {
    assert.ok(!list.includes(heavy), `${heavy}가 첫 화면 벤더 목록에 있다 — lazy인데 끌려 들어간다`);
  }
  // 통째로 잡는 모양으로 돌아가지 않았는지(그게 2배로 만든 그 코드다)
  assert.ok(!/test: *\/node_modules\//.test(vite) && !/=> *id\.includes\('node_modules'\)/.test(vite),
    'node_modules를 통째로 묶고 있다 — 첫 화면이 2배가 된다');
  assert.match(vite, /name: 'vendor', test: isEagerVendor/, '벤더 칸이 목록을 안 쓰고 있다');
  // **옵션 이름이 `codeSplitting`인지도 본다**(2026-09-19). 옛 이름 `advancedChunks`는
  // rolldown이 deprecated로 표시했고 **둘 다 적으면 옛 이름이 무시된다** — 걷어내는 판이
  // 오면 오류 없이 조용히 벤더 칸만 사라지고 첫 화면이 2배가 된다. 위 단정들은 목록만
  // 보므로 이름이 옛것으로 돌아가도 전부 통과한다(그래서 이 한 줄이 따로 있다).
  assert.match(vite, /output: \{ codeSplitting:/, '벤더 칸이 옛 이름(advancedChunks)을 쓰고 있다');
  // 주석에서 옛 이름을 설명하는 것은 괜찮다 — **옵션으로 적혀 있는지**만 본다.
  assert.ok(!/advancedChunks\s*:/.test(vite), '옛 이름을 아직 옵션으로 쓰고 있다 — 둘 다 있으면 옛 이름이 무시된다');
});

// ── 보안 감사 2026-09-24: 프록시가 부르는 사람·대상·칸을 본다 (api/drive.js · api/_lib.js) ──
// 예전 프록시는 **로그인·승인만** 보고 몸통을 통째로 스크립트에 넘겼다. 그래서 승인된 누구나
// 아무 파일 id로 자기를 편집자로 붙이고(grantEditors), 아무 이메일을 편집자로 싣고(editors),
// 아무 주소를 스크립트가 받아 가게 할 수 있었다(uploadFromUrl). 트리 밖 id는 Apps Script v12가
// 막는다(아래 마지막 검사) — 프록시는 id가 드라이브 어디 있는지 모른다.
// 가짜 DB로 **실제 함수를 돌린다**(노드에서 api/drive.js를 import한다 — 부작용 없는 모듈이다).
// 되돌리기 검사: mayGrantEditors에서 `mine.has(r.uploaded_by)` 갈래를 `true`로 바꾸면
// '남의 사본' 줄이 깨진다.
{
  const mockDb = ({ profiles = {}, files = [], admins = [], users = {}, tables = {} } = {}) => ({
    auth: {
      getUser: async (t) => (users[t]
        ? { data: { user: users[t] }, error: null }
        : { data: { user: null }, error: new Error('invalid token') }),
    },
    from(table) {
      const filters = [];
      const rows = () => {
        let r = table === 'profiles' ? Object.entries(profiles).map(([id, p]) => ({ id, ...p }))
          : table === 'files' ? files : table === 'admins' ? admins.map(email => ({ email })) : (tables[table] || []);
        for (const [k, v, op] of filters) {
          r = r.filter(x => (op === 'ilike' ? String(x[k]).toLowerCase() === String(v).toLowerCase() : op === 'in' ? v.includes(x[k]) : (x[k] ?? null) === v));
        }
        return r;
      };
      const q = {
        select: () => q,
        eq: (k, v) => { filters.push([k, v]); return q; },
        ilike: (k, v) => { filters.push([k, v, 'ilike']); return q; },
        in: (k, v) => { filters.push([k, v, 'in']); return q; },
        is: (k, v) => { filters.push([k, v]); return q; },
        limit: () => q,
        single: async () => ({ data: rows()[0] ?? null }),
        maybeSingle: async () => ({ data: rows()[0] ?? null }),
        then: (ok, bad) => Promise.resolve({ data: rows() }).then(ok, bad),
      };
      return q;
    },
  });
  const mockRes = () => ({
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
  });

  process.env.VITE_SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://abc.supabase.co';
  const OURS = new URL(process.env.VITE_SUPABASE_URL).origin;
  const lib = await import('../api/_lib.js');
  const drive = await import('../api/drive.js');

  // requireApprovedUser — 다섯 갈래
  const db = mockDb({
    profiles: { A: { approved: true }, B: { approved: false, merged_into: 'A' }, U: { approved: false }, M: { approved: false } },
    admins: ['boss@x.com'],
    users: { ta: { id: 'A', email: 'a@x.com' }, tb: { id: 'B', email: 'b@x.com' }, tu: { id: 'U', email: 'u@x.com' }, tm: { id: 'M', email: 'Boss@x.com' } },
  });
  const run = async (auth, opts = {}) => {
    const res = mockRes();
    const user = await lib.requireApprovedUser({ headers: auth ? { authorization: auth } : {} }, res, { supabase: db, ...opts });
    return { user, res };
  };
  const noTok = await run(null);
  const badTok = await run('Bearer nope');
  const unapproved = await run('Bearer tu', { forbidden: '승인된 사용자만 파일을 올릴 수 있습니다.' });
  const approved = await run('Bearer ta');
  const merged = await run('Bearer tb');
  const admin = await run('Bearer tm');
  check('공용 머리가 로그인·승인·합친 계정·관리자를 가른다 (requireApprovedUser)', () => {
    assert.strictEqual(noTok.user, null); assert.strictEqual(noTok.res.statusCode, 401, '토큰 없음 → 401');
    assert.strictEqual(badTok.user, null); assert.strictEqual(badTok.res.statusCode, 401, '틀린 토큰 → 401');
    assert.strictEqual(unapproved.user, null); assert.strictEqual(unapproved.res.statusCode, 403, '미승인 → 403');
    assert.strictEqual(unapproved.res.body?.error, '승인된 사용자만 파일을 올릴 수 있습니다.', '부르는 쪽의 403 문구를 싣는다');
    assert.strictEqual(approved.user?.id, 'A', '승인된 사람은 통과');
    assert.strictEqual(merged.user?.id, 'B', '합친 계정은 남긴 계정의 승인 칸을 본다(0063)');
    assert.strictEqual(admin.user?.id, 'M', '관리자 표(이메일, 대소문자 무시)에 있으면 통과 — DB의 is_approved()도 그렇다');
  });

  // grantEditors 자격 — 사본의 주인(두 id)·관리자만
  const gdb = mockDb({
    profiles: { A: { approved: true }, B: { approved: false, merged_into: 'A' }, C: { approved: true } },
    files: [{ uploaded_by: 'A', preview_file_id: 'COPY_A', drive_file_id: 'ORIG_A' }, { uploaded_by: 'B', preview_file_id: 'COPY_B' }],
    admins: ['boss@x.com'],
  });
  const may = async (id, email, fileId) => drive.mayGrantEditors(gdb, { id, email }, fileId);
  const grant = {
    own: await may('A', 'a@x.com', 'COPY_A'),
    mergedOwnsKeep: await may('B', 'b@x.com', 'COPY_A'),
    mergedOwnsOwn: await may('B', 'b@x.com', 'COPY_B'),
    other: await may('C', 'c@x.com', 'COPY_A'),
    admin: await may('C', 'boss@x.com', 'COPY_A'),
    unknown: await may('A', 'a@x.com', 'SOMEONE_ELSES_DOC'),
    empty: await may('A', 'a@x.com', ''),
    // convert는 원본 id로 같은 자격(2026-10-23) — 되돌리기: api/drive.js 가드의 EDITOR_ACTIONS를 grantEditors 하나로 되돌리면 소스 단정이 깨진다
    convOwn: await drive.mayGrantEditors(gdb, { id: 'A', email: 'a@x.com' }, 'ORIG_A', 'drive_file_id'),
    convOther: await drive.mayGrantEditors(gdb, { id: 'C', email: 'c@x.com' }, 'ORIG_A', 'drive_file_id'),
  };
  check('grantEditors는 그 사본을 올린 사람(두 id)·관리자만 (api/drive.js mayGrantEditors)', () => {
    assert.strictEqual(grant.own, true, '올린 사람');
    assert.strictEqual(grant.mergedOwnsKeep, true, '합친 계정 — 남긴 계정이 올린 사본');
    assert.strictEqual(grant.mergedOwnsOwn, true, '합친 계정 — 자기 id로 올린 사본');
    assert.strictEqual(grant.other, false, '남의 사본에 자기를 편집자로 붙일 수 있다');
    assert.strictEqual(grant.admin, true, '관리자');
    assert.strictEqual(grant.unknown, false, '앱이 모르는 파일 id(files.preview_file_id에 없음)도 통과한다');
    assert.strictEqual(grant.empty, false, '빈 id');
  });

  // 드라이브 대상 확인(보안 감사 2026-10-23) — trash는 살아 있는 행이 가리키면 관리자만 · list·renameFolder는 볼 수 있는 행/프로젝트만
  // 되돌리기: mayTouchDrive 첫 줄을 `return true`로 바꾸면 깨진다.
  {
    const live = mockDb({ files: [{ id: 'f1', drive_file_id: 'LIVE' }], admins: ['boss@x.com'], tables: { cards: [{ id: 'c1', drive_folder_id: 'CARD_F' }] } });
    const seen = mockDb({ tables: { cards: [{ id: 'c1', drive_folder_id: 'CARD_F' }], projects: [{ id: 'p1', name: '가을 행사' }] } });
    const blind = mockDb({});
    const t = (body, who = { email: 'a@x.com' }, as = seen) => drive.mayTouchDrive(live, who, body.action, body, () => as);
    const r = {
      trashLive: await t({ action: 'trash', fileId: 'LIVE' }), trashGone: await t({ action: 'trash', fileId: 'GONE' }),
      trashAdmin: await t({ action: 'trash', fileId: 'LIVE' }, { email: 'boss@x.com' }), trashFolder: await t({ action: 'trash', fileId: 'CARD_F' }),
      listSeen: await t({ action: 'list', folderId: 'CARD_F' }), listBlind: await t({ action: 'list', folderId: 'CARD_F' }, undefined, blind),
      feedback: await t({ action: 'list', path: ['피드백'] }), worship: await t({ action: 'list', path: ['예배', '2026-10-18'] }),
      projSeen: await t({ action: 'list', projectName: '가을 행사', cardTitle: 'x' }), projBlind: await t({ action: 'list', path: ['가을 행사'] }, undefined, blind),
      rename: await t({ action: 'renameFolder', folderId: 'CARD_F' }, undefined, blind), upload: await t({ action: 'upload', path: ['피드백'] }),
    };
    check('드라이브 대상 확인 — 살아 있는 행의 실체는 관리자만 휴지통 · 목록·이름 바꾸기는 볼 수 있는 것만 · 피드백 목록은 관리자 (api/drive.js mayTouchDrive)', () => {
      assert.deepStrictEqual(r, { trashLive: false, trashGone: true, trashAdmin: true, trashFolder: false, listSeen: true, listBlind: false,
        feedback: false, worship: true, projSeen: true, projBlind: false, rename: false, upload: true });
      assert.ok(api.indexOf('await mayTouchDrive(') > 0 && api.indexOf('await mayTouchDrive(') < api.indexOf('await fetch(url'), '스크립트를 부르기 전에 본다');
    });
  }

  // 모임 활동 보고서(0093)는 **그 소모임장도** — DB의 can_edit_meeting과 같은 경계(관리자가 올린 보고서를 소모임장이 고친다).
  // 되돌리기 검사: mayGrantEditors의 `leadsClubOf(…)` 갈래를 `false`로 바꾸면 첫 줄이 깨진다.
  const THIS_YEAR = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 4));
  const mdb = mockDb({
    profiles: { L: { approved: true }, C: { approved: true }, X: { approved: true } },
    files: [{ uploaded_by: 'ADMIN', preview_file_id: 'COPY_M', meeting_id: 'M1' }, { uploaded_by: 'A', preview_file_id: 'COPY_CARD', meeting_id: null }],
    tables: {
      group_meetings: [{ id: 'M1', group_id: 'G1' }],
      groups: [{ id: 'G1', leader_person_id: 'P_L' }, { id: 'G2', leader_person_id: 'P_X' }],
      people: [{ id: 'P_L', profile_id: 'L', removed_at: null }, { id: 'P_X', profile_id: 'X', removed_at: null },
        { id: 'P_T', profile_id: 'T', removed_at: null }, { id: 'P_O', profile_id: 'O', removed_at: null }],
      people_roles: [{ person_id: 'P_T', year: THIS_YEAR, role: 'treasurer' }, { person_id: 'P_O', year: THIS_YEAR - 1, role: 'treasurer' }],
    },
  });
  const mmay = async (id, fileId) => drive.mayGrantEditors(mdb, { id, email: `${id.toLowerCase()}@x.com` }, fileId);
  const mgrant = { leader: await mmay('L', 'COPY_M'), member: await mmay('C', 'COPY_M'), otherLeader: await mmay('X', 'COPY_M'), leaderOnCard: await mmay('L', 'COPY_CARD'),
    treasurer: await mmay('T', 'COPY_M'), oldTreasurer: await mmay('O', 'COPY_M'), treasurerOnCard: await mmay('T', 'COPY_CARD') };
  check('모임 보고서 사본은 그 소모임장도 편집자로 붙는다 — 다른 소모임장·구성원·업무 첨부는 아니다 (0093)', () => {
    assert.strictEqual(mgrant.leader, true, '그 소모임장');
    assert.strictEqual(mgrant.member, false, '구성원');
    assert.strictEqual(mgrant.otherLeader, false, '다른 소모임의 소모임장');
    assert.strictEqual(mgrant.leaderOnCard, false, '소모임장이라고 업무 첨부 사본까지 붙지는 않는다');
  });
  // 0122 — 올해 총무는 모든 소모임 보고서(사용자 결정 2026-10-22). 되돌리기 검사: isTreasurer 갈래를 빼면 첫 줄이 깨진다.
  check('모임 보고서 사본은 올해 총무도 편집자로 붙는다 — 지난해 총무·업무 첨부는 아니다 (0122)', () => {
    assert.strictEqual(mgrant.treasurer, true, '올해 총무');
    assert.strictEqual(mgrant.oldTreasurer, false, '지난해 총무');
    assert.strictEqual(mgrant.treasurerOnCard, false, '총무라고 업무 첨부 사본까지 붙지는 않는다');
  });

  check('uploadFromUrl은 우리 Storage의 attachments 서명 주소만 (isOurSignedUrl)', () => {
    const ok = `${OURS}/storage/v1/object/sign/attachments/p1/c1/k-file.pdf?token=abc`;
    assert.ok(drive.isOurSignedUrl(ok), '앱이 만드는 서명 주소가 막힌다');
    for (const bad of [
      'https://evil.example/storage/v1/object/sign/attachments/x',
      `${OURS.replace('https:', 'http:')}/storage/v1/object/sign/attachments/x`,
      `${OURS}/storage/v1/object/sign/content-images/x`,
      `${OURS}/storage/v1/object/public/attachments/x`,
      `${OURS}.evil.example/storage/v1/object/sign/attachments/x`,
      `${OURS}@evil.example/storage/v1/object/sign/attachments/x`,
      '/storage/v1/object/sign/attachments/x', '', null, 'not a url',
    ]) assert.ok(!drive.isOurSignedUrl(bad), `받으면 안 되는 주소를 받는다: ${bad}`);
  });

  check('스크립트로 넘기는 칸은 이름을 아는 것만 · 편집자는 서버가 (api/drive.js)', () => {
    assert.ok(!/\.\.\.body/.test(api), '몸통을 통째로 스크립트에 넘긴다');
    assert.match(api, /body: JSON\.stringify\(forward\)/, '화이트리스트를 거친 칸을 보내지 않는다');
    assert.match(api, /const forward = \{ action, token \};\s+for \(const k of FORWARD_KEYS\)/, '넘길 칸을 FORWARD_KEYS로 거르지 않는다');
    // 스크립트가 읽는 칸(body.*)은 전부 넘어가야 한다 — 빠지면 그 기능이 조용히 죽는다
    const scriptReads = new Set([...scriptmd.matchAll(/body\.([a-zA-Z0-9]+)/g)].map(m => m[1]));
    for (const k of ['token', 'action']) scriptReads.delete(k);
    for (const k of scriptReads) assert.ok(drive.FORWARD_KEYS.includes(k), `스크립트가 body.${k}를 읽는데 프록시가 안 넘긴다`);
    for (const k of drive.FORWARD_KEYS) assert.ok(scriptReads.has(k), `프록시가 넘기는 ${k}를 스크립트가 안 읽는다(죽은 칸)`);
    // 검사는 스크립트를 부르기 **전에**
    const call = api.indexOf('await fetch(url');
    assert.ok(api.indexOf("action === 'uploadFromUrl' && !isOurSignedUrl(") > 0 && api.indexOf("action === 'uploadFromUrl' && !isOurSignedUrl(") < call,
      'uploadFromUrl 주소 확인이 스크립트 호출보다 뒤다');
    const guard = api.search(/if \(EDITOR_ACTIONS\.has\(action\)\s*&& !\(await mayGrantEditors\(/);
    assert.ok(guard > 0 && guard < call, 'grantEditors·convert 자격 확인이 없거나 스크립트 호출보다 뒤다');
    assert.ok(grant.convOwn === true && grant.convOther === false, 'convert는 원본을 올린 사람·관리자만');
    // 502는 원문을 싣는다(사용자 결정 · PITFALLS §6-29-e) — 감사에서 기각된 항목이라 되돌리지 않는다
    assert.match(api, /\(\$\{e\.message \|\| e\}\)/, '닿지 못한 502에서 원문을 뺐다(§6-29-e)');
  });

  check('dev 서버가 api/_*를 라우트로 부르지 않는다 (vite.config.js)', () => {
    const vite = read('vite.config.js');
    assert.match(vite, /const NOT_A_ROUTE = \(name\) => name\.startsWith\('_'\);/, '`_` 이름을 가르는 판정이 없다');
    assert.match(vite, /if \(NOT_A_ROUTE\(name\)\) \{ res\.statusCode = 404;/, 'dev가 /api/_lib을 부르거나 소스를 돌려준다');
  });

  check('Apps Script v12가 워크스페이스 폴더 밖 id를 거절한다 (underRoot)', () => {
    assert.match(scriptmd, /function underRoot\(id\)/, 'underRoot가 없다');
    assert.match(scriptmd, /CacheService\.getScriptCache\(\)/, '확인한 폴더를 캐시하지 않는다 — 업로드마다 왕복이 붙는다');
    assert.match(scriptmd, /if \(cur === ROOT_FOLDER_ID \|\| cache\.get\('root:' \+ cur\) === '1'\)/, 'ROOT_FOLDER_ID까지 올라가 보지 않는다');
    const body = (name, until) => scriptmd.slice(scriptmd.indexOf(name), scriptmd.indexOf(until, scriptmd.indexOf(name) + 1));
    assert.match(body('function trash(body)', '\n}'), /mustBeUnderRoot\(body\.fileId/, 'trash가 트리 밖 id를 지운다');
    assert.match(body('function trash(body)', '\n}'), /=== ROOT_FOLDER_ID\) return \{ error/, 'trash가 워크스페이스 폴더 자체를 지울 수 있다');
    assert.match(body('function grantEditors(body)', '\n}'), /mustBeUnderRoot\(body\.fileId/, 'grantEditors가 트리 밖 문서에 편집자를 붙인다');
    assert.match(body('function convertExisting(body)', '\n}'), /mustBeUnderRoot\(body\.fileId/, 'convert가 트리 밖 문서를 베낀다');
    assert.match(body('function folderFor(body)', '\n}'), /mustBeUnderRoot\(body\.folderId/, '폴더 id를 받는 액션이 트리 밖 폴더를 쓴다');
    const list = body('function list(body)', '\n}');
    assert.match(list, /mustBeUnderRoot\(body\.folderId/, 'list가 트리 밖 폴더의 목록을 내준다');
    // 없는 폴더는 여전히 빈 목록 — drive_check의 판 확인이 그것을 본다. 트리 밖은 **오류**여야
    // drive_check --fix가 그 업무의 첨부를 유령으로 세어 지우지 않는다.
    assert.ok(list.indexOf('catch (err) { return { files: [] }; }') < list.indexOf('mustBeUnderRoot('),
      'list가 없는 폴더보다 트리 밖을 먼저 본다 — 판 확인(없는 폴더 = 빈 목록)이 깨진다');
  });
}

// ── 보안 헤더 (vercel.json · 보안 감사 2026-09-24) ──────────────────────────
// 강제하는 CSP는 `frame-ancestors 'none'` **하나뿐**이다 — 나머지를 강제하면 구글 문서·유튜브
// iframe·blob 워커·인라인 테마 스크립트 중 하나만 빠져도 화면이 조용히 깨진다. 전체 초안은
// Report-Only로 먼저 내고 콘솔 보고를 본 뒤에 올린다. 인라인 테마 스크립트(index.html)를 고치면
// 해시가 바뀐다 — 아래 단정이 그 어긋남을 잡는다.
const { createHash } = await import('node:crypto');
check('보안 헤더 — 강제는 frame-ancestors 하나 · 초안은 Report-Only · 테마 스크립트 해시가 맞다', () => {
  const all = (vercel.headers || []).find(h => h.source === '/(.*)');
  assert.ok(all, "vercel.json에 전역('/(.*)') 헤더가 없다");
  const h = Object.fromEntries(all.headers.map(x => [x.key, x.value]));
  assert.strictEqual(h['X-Content-Type-Options'], 'nosniff');
  assert.strictEqual(h['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.strictEqual(h['Permissions-Policy'], 'camera=(), microphone=(), geolocation=()');
  assert.strictEqual(h['Content-Security-Policy'], "frame-ancestors 'none'", '강제 CSP에 다른 지시어가 섞였다');
  const ro = h['Content-Security-Policy-Report-Only'] || '';
  for (const need of ['wss://*.supabase.co', 'https://docs.google.com', 'https://www.youtube.com',
    'https://view.officeapps.live.com', "worker-src 'self' blob:", 'https://lh3.googleusercontent.com', 'https://*.kakaocdn.net']) {
    assert.ok(ro.includes(need), `Report-Only 초안에 ${need}가 없다`);
  }
  const html = read('index.html');
  const inline = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  assert.ok(inline, 'index.html의 인라인 테마 스크립트를 못 찾았다');
  // 배포되는 파일은 git이 LF로 두는 것이다 — 윈도우 작업 사본(autocrlf)은 CRLF라 그대로 재면 다른 해시가 나온다
  const sha = createHash('sha256').update(inline.replace(/\r\n/g, '\n'), 'utf8').digest('base64');
  assert.ok(ro.includes(`'sha256-${sha}'`), `인라인 테마 스크립트 해시가 바뀌었다 — vercel.json에 'sha256-${sha}'`);
  assert.match(filesvc, /res\.setHeader\('X-Content-Type-Options', 'nosniff'\)/, '첨부 중계가 nosniff를 싣지 않는다');
  // /pdfjs/는 주소에 해시가 없다 — immutable로 두면 pdf.js를 올린 뒤 새 JS + 옛 wasm이 섞인다
  const pdfjsCache = (vercel.headers || []).find(x => x.source === '/pdfjs/(.*)')?.headers?.[0]?.value;
  assert.strictEqual(pdfjsCache, 'public, max-age=86400, stale-while-revalidate=604800', '/pdfjs/ 캐시가 /bible/과 다르다');
  assert.ok(vercel.functions?.['api/push.js']?.maxDuration >= 60, 'api/push.js 시간 제한을 명시하지 않았다(배치가 기본값에 잘린다)');
});

check('첨부 발췌도 미리보기와 같은 PDF 워커를 쓴다 (fileText · 2026-09-24)', () => {
  // fileText가 워커를 pdf.worker로 바로 가리키면 **전역 GlobalWorkerOptions.workerSrc를 폴리필 없는
  // 워커로 덮는다** — 첨부를 한 번 올린 뒤로는 PdfView도 그 워커를 써서 옛 iOS에서 미리보기가
  // 막혔다(위 '옛 브라우저에서도 PDF가 그려진다'의 다른 입구). 같은 껍데기·같은 폴리필이어야 한다.
  const ft = read('src/services/fileText.js');
  assert.match(ft, /pdfWorkerEntry\.js\?worker&url/, 'fileText가 워커 껍데기를 지나지 않는다');
  assert.ok(!/pdf\.worker\.min\.mjs/.test(ft), 'fileText가 폴리필 없는 워커를 가리킨다 — PdfView의 워커까지 덮는다');
  assert.match(ft, /^import '\.\/pdfPolyfill\.js';/m, 'fileText 쪽 폴리필이 없다');
  // 워커 주소를 넣는 곳이 두 군데여도 **같은 파일**이어야 한다(두 벌이면 마지막에 넣은 쪽이 이긴다)
  const workerSrcs = ['src/services/fileText.js', 'src/components/PdfView.jsx']
    .map(p => /import\('([^']*pdfWorkerEntry\.js\?worker&url)'\)/.exec(read(p))?.[1]?.replace(/^.*\//, ''));
  assert.deepStrictEqual(workerSrcs, ['pdfWorkerEntry.js?worker&url', 'pdfWorkerEntry.js?worker&url'],
    '발췌와 미리보기가 다른 워커를 가리킨다');
});

// ── 첨부 중계는 흘려보낸다 (2026-10-15 · PITFALLS 56-a) ─────────────────────────
// Vercel 함수는 한 번에 보낸(버퍼) 응답 몸통이 4.5MB를 넘으면 끊는다 — 7MB 첨부가 미리보기에 안 떴다.
// 소스 글자가 아니라 **핸들러를 노드에서 직접 돌려** 본다: 인증 머리만 가짜로 바꾸고, 가짜 드라이브가
// 6MB를 64KB씩 주면 응답이 여러 번 나뉘어 써지고 send(통째)는 한 번도 안 불려야 한다.
{
  const { Writable } = await import('node:stream');
  const { loadSource } = await import('./_load.mjs');
  const src = filesvc.replace(/^import \{ requireApprovedUser \} from '\.\/_lib\.js';\r?$/m,
    "const requireApprovedUser = async () => ({ id: 'u1' });");
  const { default: handler } = await loadSource('api/drive-file.js', { src });
  class FakeRes extends Writable {
    constructor() { super(); this.code = 0; this.h = {}; this.writes = 0; this.bytes = 0; this.sent = false; }
    _write(chunk, _e, cb) { this.writes++; this.bytes += chunk.length; cb(); }
    status(c) { this.code = c; return this; }
    setHeader(k, v) { this.h[k.toLowerCase()] = v; }
    get headersSent() { return this.writes > 0; }
    json() { this.end(); return this; }
    send(b) { this.sent = true; this.bytes += b.length; this.end(); return this; }
  }
  const fakeDrive = (total, headers = {}) => {
    let left = total;
    const body = new ReadableStream({ pull(c) { if (left <= 0) return c.close(); const n = Math.min(65536, left); left -= n; c.enqueue(new Uint8Array(n)); } });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="a.pdf"', ...headers } });
  };
  const run = async (resp) => {
    const realFetch = globalThis.fetch, realErr = console.error, realLog = console.log;
    globalThis.fetch = async () => resp; console.error = () => {}; console.log = () => {};
    const res = new FakeRes();
    try { await handler({ method: 'GET', query: { id: 'abcdefghijklmnop' }, headers: {} }, res); }
    finally { globalThis.fetch = realFetch; console.error = realErr; console.log = realLog; }
    return res;
  };
  const acheck = async (name, fn) => {
    try { await fn(); console.log(`PASS  ${name}`); }
    catch (e) { fails++; console.log(`FAIL  ${name}\n      ${e.message}`); }
  };
  const MB = 1024 * 1024;
  await acheck('첨부 중계가 4.5MB 넘는 파일을 통째로 보내지 않고 흘려보낸다 (56-a)', async () => {
    const res = await run(fakeDrive(6 * MB));
    assert.strictEqual(res.code, 200, `상태가 ${res.code}`);
    assert.ok(!res.sent, 'res.send(버퍼)로 보냈다 — Vercel이 4.5MB에서 끊는다');
    assert.strictEqual(res.bytes, 6 * MB, `보낸 바이트가 ${res.bytes}`);
    assert.ok(res.writes > 1, `한 번에 썼다(${res.writes}번)`);
    assert.strictEqual(res.h['x-content-type-options'], 'nosniff');
    assert.match(String(res.h['cache-control']), /private, max-age=2592000, immutable/);
  });
  await acheck('첨부 중계 상한 — 머리줄 길이가 넘으면 413 · 길이가 없으면 흘리다 끊는다 (56-a)', async () => {
    const a = await run(fakeDrive(1024, { 'content-length': String(26 * MB) }));
    assert.strictEqual(a.code, 413, `머리줄 26MB인데 ${a.code}`);
    const b = await run(fakeDrive(26 * MB));
    assert.ok(b.bytes <= 25 * MB, `상한을 넘겨 ${b.bytes}바이트를 보냈다`);
    assert.ok(b.destroyed, '넘친 응답을 끊지 않았다');
  });
  await acheck('첨부 중계 — 드라이브 경고 HTML은 여전히 502', async () => {
    const r = await run(new Response('<html>warn</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }));
    assert.strictEqual(r.code, 502);
  });
}

// ── 첨부 줄은 이름을 눌러도 열린다 · 창 어디에 놓아도 브라우저가 파일로 떠나지 않는다 (2026-10-15 · 56-b) ──
// 첨부는 클라우드 전용이라 게스트 화면으로는 못 본다 — 훅은 소스에서 떼어 가짜 window로 직접 돌린다.
{
  const acheck = async (name, fn) => {
    try { await fn(); console.log(`PASS  ${name}`); }
    catch (e) { fails++; console.log(`FAIL  ${name}\n      ${e.message}`); }
  };
  check('문서 첨부 줄 — 종류 칩 + 이름이 여는 버튼이다(같은 onOpen · 올리는 중인 엑셀은 아님)', () => {
    const row = att.slice(att.indexOf('const AttachmentRow ='), att.indexOf('const FailedRow ='));
    assert.match(row, /<button type="button" onClick=\{onOpen\}[^>]*data-att-open[\s\S]{0,120}\{label\}<\/button>/, '칩·이름이 버튼이 아니다');
    assert.match(row, /const label = \([\s\S]*kind\.chip[\s\S]*row\.name/, '버튼 안에 칩과 이름이 없다');
    assert.match(row, /sheetPending\s*\? <div/, '올리는 중인 엑셀까지 열린다');
    assert.ok(!/<p[\s>]/.test(row.slice(row.indexOf('const label'), row.indexOf('return ('))), '버튼 안에 p가 있다');
  });
  await acheck('창 어디에 놓아도 — 수정은 첨부로 · 보기는 이동만 막는다 · 편집기가 받은 사진은 건드리지 않는다', async () => {
    const m = /export function useWindowFileDrop[\s\S]*?\n\}\r?\n/.exec(att);
    assert.ok(m, 'useWindowFileDrop을 못 찾았다');
    const win = new EventTarget();
    const effects = [];
    const run = new Function('window', 'useRef', 'useEffect', 'setTimeout', 'clearTimeout',
      `${m[0].replace('export function', 'function')}; return useWindowFileDrop;`);
    const hook = run(win, (v) => ({ current: v }), (fn) => effects.push(fn), (f) => 1, () => {});
    const ev = (type, files = ['f']) => {
      const e = new Event(type, { cancelable: true });
      e.dataTransfer = { types: files ? ['Files'] : ['text/plain'], files, dropEffect: 'copy' };
      return e;
    };
    // 수정 화면
    const got = []; const overs = [];
    hook((f) => got.push(f), (v) => overs.push(v));
    const undo = effects.pop()();
    const o = ev('dragover'); win.dispatchEvent(o);
    assert.ok(o.defaultPrevented, '수정 화면 dragover를 안 받는다 — 점선 칸 밖에서는 놓을 수가 없다');
    assert.strictEqual(overs.at(-1), true, '끄는 동안 점선 칸이 안 켜진다');
    const d = ev('drop'); win.dispatchEvent(d);
    assert.ok(d.defaultPrevented, '놓기를 안 막는다 — 브라우저가 파일로 떠난다');
    assert.strictEqual(got.length, 1, '점선 칸 밖에 놓은 파일이 안 올라간다');
    assert.strictEqual(overs.at(-1), false, '놓은 뒤 점선 칸이 꺼지지 않는다');
    const taken = ev('drop'); taken.preventDefault(); win.dispatchEvent(taken);
    assert.strictEqual(got.length, 1, '편집기·점선 칸이 이미 받은 놓기를 또 올린다(두 번 올라간다)');
    const text = ev('drop', null); win.dispatchEvent(text);
    assert.ok(!text.defaultPrevented && got.length === 1, '파일이 아닌 끌기까지 가로챈다');
    undo();
    const after = ev('drop'); win.dispatchEvent(after);
    assert.ok(!after.defaultPrevented, '창이 닫힌 뒤에도 놓기를 잡고 있다');
    // 보기 화면
    hook(null, (v) => overs.push(v));
    const undo2 = effects.pop()();
    const vo = ev('dragover'); win.dispatchEvent(vo);
    assert.ok(vo.defaultPrevented && vo.dataTransfer.dropEffect === 'none', '보기 화면이 놓을 수 없음으로 안 선다');
    const vd = ev('drop'); win.dispatchEvent(vd);
    assert.ok(vd.defaultPrevented, '보기 화면에서 놓으면 브라우저가 파일로 떠난다');
    undo2();
  });
  check('두 첨부 칸이 창 놓기 훅을 쓴다 — 보기 화면은 빈 목록이어도(숨기기 전에 건다)', () => {
    const sec = att.slice(att.indexOf('export const AttachmentSection'));
    const hookAt = sec.indexOf('useWindowFileDrop(readOnly ? null : uploadFiles, setDragOver)');
    assert.ok(hookAt > 0, 'AttachmentSection이 훅을 안 쓴다');
    assert.ok(hookAt < sec.indexOf('return null'), '보기 화면에서 첨부가 없으면 훅이 안 걸린다');
    const pend = att.slice(att.indexOf('export const PendingAttachments'), att.indexOf('function PasswordGate'));
    assert.match(pend, /useWindowFileDrop\(add, setDragOver\)/, '새 업무 첨부 칸이 훅을 안 쓴다');
  });
}

// ── 사진 미리보기 — 확대하면 큰 그림 · 폰에서 밀어서 넘기기 (2026-10-15 · 56-c·56-d) ─────────────
{
  check('확대하면 큰 그림(=s2560)으로 바꿔 끼우되 층 크기는 첫 그림의 것 그대로다', () => {
    assert.match(preview, /const HI_RES_PX = 2560;/, '큰 그림 크기가 없다');
    const eff = preview.slice(preview.indexOf('const [hiSrc, setHiSrc]'), preview.indexOf('// 아직 올리는 중인 파일'));
    assert.match(eff, /zoom <= ZOOM_MIN/, '배율이 1을 넘을 때만 받는 조건이 없다');
    assert.match(eff, /driveImageFullUrl\(cur\.drive_file_id, HI_RES_PX\)/, '큰 그림 주소를 안 만든다');
    assert.match(eff, /hiAskedRef\.current === cur\.id/, '같은 사진에서 여러 번 받는다');
    assert.match(eff, /im\.onload = \(\) => \{ if \(curIdRef\.current === id\) setHiSrc/, '다 받은 뒤에만 바꾸지 않는다(또는 넘긴 뒤에도 앉힌다)');
    assert.ok(!/setNatural/.test(eff), '큰 그림이 층 크기(natural)를 바꾼다 — 자리가 튄다');
    const img = preview.slice(preview.indexOf('data-zoom-layer="" className="relative"'), preview.indexOf("if (kind === 'video')"));
    assert.match(img, /hiSrc\?\.id === cur\.id && fit > 0[\s\S]{0,80}<img src=\{hiSrc\.src\}/, '큰 그림을 같은 층에 겹치지 않는다');
    assert.match(img, /absolute inset-0 w-full h-full object-contain[^"]*pointer-events-none/, '큰 그림이 아래 그림과 같은 자리·같은 맞춤이 아니다');
  });
  check('폰에서 밀어서 넘기기 — 배율 1 · 한 손가락 · 옆으로 50px 넘게 · 옆이 위아래보다 클 때만', () => {
    const m = /const SWIPE_MIN_PX = (\d+);\r?\nexport const swipeStep = [\s\S]*?\n\};/.exec(preview);
    assert.ok(m, 'swipeStep을 못 찾았다');
    const swipeStep = new Function('ZOOM_MIN', `${m[0].replace('export const', 'const')}; return swipeStep;`)(1);
    assert.strictEqual(swipeStep({ dx: -80, dy: 10, scale: 1, multi: false }), 1, '왼쪽으로 밀면 다음');
    assert.strictEqual(swipeStep({ dx: 80, dy: -10, scale: 1, multi: false }), -1, '오른쪽으로 밀면 이전');
    assert.strictEqual(swipeStep({ dx: -80, dy: 10, scale: 1.5, multi: false }), 0, '확대돼 있는데 넘긴다 — 밀기를 가로챈다');
    assert.strictEqual(swipeStep({ dx: -80, dy: 10, scale: 1, multi: true }), 0, '오므리기 뒤에 넘긴다');
    assert.strictEqual(swipeStep({ dx: -40, dy: 0, scale: 1, multi: false }), 0, '살짝 미끄러진 것에 넘긴다');
    assert.strictEqual(swipeStep({ dx: -80, dy: 70, scale: 1, multi: false }), 0, '대각선·세로 밀기에 넘긴다');
    // 배선 — 마지막 손가락이 떨어질 때 지금 배율로 판정하고, 넘기기는 go를 지난다
    assert.match(preview, /e\.touches\.length === 0 && swipe && e\.type === 'touchend'/, '손을 뗄 때 판정하지 않는다');
    assert.match(preview, /scale: zoomRef\.current, multi: swipe\.multi \|\| gestureRef\.current/, '지금 배율·오므리기를 판정에 안 넘긴다');
    assert.match(preview, /else if \(swipe\) swipe\.multi = true;/, '두 번째 손가락을 안 센다');
    const sw = preview.slice(preview.indexOf('swipeRef.current = (d) =>'), preview.indexOf('const [hiSrc, setHiSrc]'));
    assert.match(sw, /go\(d\);/, '넘기기가 go를 안 지난다');
    assert.match(sw, /!prefersReducedMotion\(\)/, '움직임 줄이기에도 미끄러진다');
    assert.match(sw, /cubic-bezier\(\.16, 1, \.3, 1\)/, 'quint 곡선이 아니다');
  });
}

// ── UX 다듬기 2차 (2026-10-15 · PITFALLS 60-a~d) — 올리는 중 진행 · 멈춤 · 받는 진행 · 첨부 메타 · 첨부 칸 문구 ──────────────
// 첨부는 클라우드 전용이라 게스트 화면으로 못 본다 — 배선은 소스로 보고, 순수 부분(transfer · uploadQueue)은 logcheck-task가 노드에서 돌린다.
// 되돌리기: AttachmentRow의 `{pct !== null && <UploadTrack` 줄을 지우면 C2가, uploadAttachment에 ctl을 안 넘기면 C2·C3 배선이,
//           fetchDriveFileBlob이 `r.blob()`으로 돌아가면 C4가, `meta={fileMeta(row, nameOf)}`를 지우면 C5가 깨진다.
{
  const row = att.slice(att.indexOf('const AttachmentRow ='), att.indexOf('const FailedRow ='));
  // 두 구간 한 막대(사용자 결정 2026-10-22 — 서버까지는 1초도 안 걸려 막대가 바로 가득 찼다). 되돌리기: sendPct가 100을 쓰면 첫 줄이,
  // movePct의 95 상한을 빼면 '95에서 기다린다'가, 화면 셋 중 하나라도 `moving ? 100`으로 돌아가면 마지막 줄이 깨진다.
  const uq = await import('../src/modals/uploadQueue.js');
  check('C2-b 진행은 두 구간 — 서버까지 실제 바이트 0~30 · 드라이브는 크기로 어림해 95까지', () => {
    assert.deepStrictEqual([uq.sendPct(0, 100), uq.sendPct(50, 100), uq.sendPct(100, 100), uq.sendPct(5, 0)], [0, 15, 30, null], '앞 구간은 30까지');
    const ten = 10 * 1024 * 1024;
    assert.ok(uq.moveEstimateMs(ten) > 30000 && uq.moveEstimateMs(ten) < 40000, '10MB 어림은 35초 안팎(실측)');
    assert.deepStrictEqual([uq.movePct(0, ten), uq.movePct(uq.moveEstimateMs(ten) / 2, ten), uq.movePct(10 ** 9, ten)], [30, 62, 95], '30에서 시작해 95에서 기다린다');
    for (const f of ['src/modals/attachments.jsx', 'src/components/meetingReport.jsx', 'src/components/worshipParts.jsx'])
      assert.ok(!/moving ? 100/.test(read(f)), `${f}가 다 보낸 뒤 막대를 바로 채운다`);
  });
  check('C2 올리는 중 진행 — 퍼센트(메타 줄 끝) · 2px 막대(--p-track · accent · .42s quint) · 다 보내면 드라이브로 옮기는 중', () => {
    // 드라이브 구간에도 퍼센트(어림 · 사용자 요청 2026-10-22)
    assert.match(row, /\{pct !== null && <span className="ml-auto tabular-nums font-semibold shrink-0">\{pct\}%<\/span>\}/, '메타 줄 끝 퍼센트가 없다');
    assert.match(row, /\{pct !== null && <UploadTrack pct=\{pct\} \/>\}/, '막대가 없다');
    const track = /export const UploadTrack = [\s\S]*?\n\);/.exec(read('src/components/fileRow.jsx'))?.[0] || '';
    assert.ok(/height: 2/.test(track) && /background: 'var\(--p-track\)'/.test(track) && /bg-accent/.test(track) && /transition: 'width \.42s var\(--ease-out-quint\)'/.test(track), '막대 모양이 시안과 다르다');
    assert.match(row, /moving \? '드라이브로 옮기는 중' : '드라이브에 올리는 중'/, '다 보낸 뒤의 단계 글자가 없다');
    // 진행은 드라이브 길까지 이어진다 — 업무 첨부 · 모임 보고서 · 송폼·큐시트(2026-10-19 사용자 요청 — 첨부 밖에서도 진행·취소)
    assert.match(att, /send: async \(file, _ctx, ctl\) => \{[\s\S]{0,700}?\}, ctl\);/, '업무 첨부가 진행·멈춤(ctl)을 드라이브 길에 안 넘긴다');
    assert.match(cloud, /export async function uploadAttachment\([^)]*\}, net = null\)/, 'uploadAttachment가 net을 안 받는다');
    const fnBody = (name) => cloud.slice(cloud.indexOf(`export async function ${name}`), cloud.indexOf(`export async function ${name}`) + 900);
    assert.match(fnBody('uploadServiceFile'), /\}, net = null\) \{[\s\S]*?\}, net\);/, '송폼·큐시트 길이 net을 안 받거나 안 넘긴다');
    assert.match(fnBody('uploadMeetingFile'), /\}, net = null\) \{[\s\S]*?\}, net\);/, '모임 보고서 길이 net을 안 받거나 안 넘긴다');
    const gv = read('src/views/groupsView.jsx');
    assert.match(gv, /send: async \(file, _ctx, ctl\) => \{\s*const row = await uploadMeetingReport\([^)]*net: ctl \}\);\s*\/\/[^\n]*\n\s*if \(ctl\?\.isCancelled\(\)\) \{\s*removeMeetingReport\(row\)/, '모임 보고서가 ctl을 안 넘기거나 행이 선 뒤 멈춘 줄을 안 거둔다');
    assert.match(read('src/services/groups.js'), /awaitCopy,\s*\}, net\);/, 'uploadMeetingReport가 net을 안 넘긴다');
    const mr = read('src/components/meetingReport.jsx');
    assert.ok(/\{pct !== null && <UploadTrack pct=\{pct\} \/>\}/.test(mr) && /cancelUpload\(key, row\.id\)/.test(mr) && /pending\.filter\(row => !row\._cancel\)/.test(mr), '모임 보고서 줄에 막대·X·숨긴 줄이 없다');
    const wv = read('src/views/worshipView.jsx');
    assert.match(wv, /sendServiceFile\(ok\[i\], folderId, kind, \{ awaitCopy, net \}\)/, '송폼·큐시트가 net을 안 넘긴다');
    assert.match(wv, /if \(n\.isCancelled\(\)\) \{ removeServiceFile\(row\)/, '송폼·큐시트가 행이 선 뒤 멈춘 줄을 안 거둔다');
    assert.match(read('src/services/worship/files.js'), /awaitCopy,\s*\}, net\);/, 'worship uploadServiceFile이 net을 안 넘긴다');
    const wp = read('src/components/worshipParts.jsx');
    assert.ok(/\{pct !== null && <UploadTrack pct=\{pct\} \/>\}/.test(wp) && /\{pending && canDelete && row\._stop && \(/.test(wp), '송폼·큐시트 줄에 막대·X가 없다');
    // 작은 파일(함수로 base64)과 큰 파일(Storage 서명 올리기 주소) 둘 다 XHR — fetch는 올리는 진행을 안 준다
    assert.match(cloud, /if \(wantsXhr\(net\)\) \{[\s\S]{0,200}?r = await xhrSend\(\{\s*url: '\/api\/drive'/, '작은 파일 길이 XHR이 아니다');
    assert.match(cloud, /createSignedUploadUrl\(path\)[\s\S]{0,500}?xhrSend\(\{\s*url: signedUrl, method: 'PUT', body: form/, '큰 파일(Storage) 길이 XHR이 아니다');
    assert.match(cloud, /form\.append\('cacheControl', '2592000'\);\s*form\.append\('', file\);/, 'Storage 몸통이 storage-js uploadToSignedUrl과 다르다');
  });
  check('C3 올리기 멈춤 — X(삭제와 같은 모양 · 수정만) · 숨긴 줄 · 다 올라와 버리면 거둔다 · 멈춘 뒤엔 다시 보내지 않는다', () => {
    assert.match(row, /\{pending && onCancel && \([\s\S]{0,200}?title="올리기 취소"[\s\S]{0,40}?className="p-1\.5 rounded-md text-fg-faint hover:text-tag-red-fg hover:bg-surface-hover transition active:scale-95"><X size=\{14\} \/>/, 'X가 없거나 삭제 버튼과 모양이 다르다');
    assert.match(att, /onCancel=\{readOnly \? null : \(\) => cancelUpload\(task\.id, row\.id\)\}/, '보기 화면에도 X가 있거나 X가 큐에 안 닿는다');
    assert.match(att, /pending\.filter\(row => !row\._cancel\)/, '멈춘 줄(다 보낸 뒤)이 화면에 남는다');
    assert.match(att, /if \(ctl\?\.isCancelled\(\)\) \{\s*deleteAttachment\(row\)/, '행이 선 뒤 멈춘 줄을 거두지 않는다');
    assert.match(cloud, /if \(net\?\.isCancelled\?\.\(\)\) \{ await undoBody\(\); throw cancelledError\(\); \}/, '행을 세우기 전에 멈췄으면 실체를 되돌리지 않는다');
    assert.match(cloud, /if \(e\.cancelled \|\| e\.notConfigured \|\| !worthRetry\(e\)\) throw e;/, '끊은 올리기를 확인·재시도한다');
    assert.match(cloud, /if \(net\?\.isCancelled\?\.\(\)\) throw cancelledError\(\);\s*console\.warn\('\[drive\] 업로드가 정말 안 됐다/, '멈춘 뒤에도 다시 보낸다(시간 초과 → 확인 → 재시도 길)');
  });
  check('C4 미리보기 받는 중 — 응답 스트림 진행 · 준비 중 자리 아래 "다운로드 중 N%"(12px faint) · 길이 없으면 없음', () => {
    assert.match(cloud, /return readBody\(r, onProgress\);/, 'fetchDriveFileBlob이 진행을 안 센다');
    assert.ok((preview.match(/fetchDriveFileBlob\(cur\.drive_file_id, \{ onProgress: onDl \}\)/g) || []).length >= 3, 'PDF·문서·글이 받는 진행을 안 넘긴다');
    assert.match(preview, /\{pct !== null && <span data-dl-pct className="text-\[12px\] text-fg-faint tabular-nums">다운로드 중 \{pct\}%<\/span>\}/, '다운로드 줄이 시안과 다르다');
    assert.match(preview, /if \(!pdfSrc\) return <PreparingFrame pct=\{dlPct\} \/>;/, 'PDF 준비 중 자리에 진행이 없다');
    assert.match(preview, /const dlPct = dl\?\.id === cur\.id \? dl\.pct : null;/, '넘긴 뒤 앞 파일의 진행이 선다');
  });
  // 영상·소리도 같은 자리(UX 감사 2026-10-27 — 통째로 받는 동안 막대만 서 있어 멈춘 것처럼 보였다)
  // 되돌리기: 영상 갈래를 `<Skeleton className="w-full h-full" />`로 되돌리거나 영상 받기에서 `{ onProgress: onDl }`을 빼면 깨진다.
  check('C4-b 영상·소리 받는 중 — PDF·문서와 같은 준비 중 자리 + "다운로드 중 N%"', () => {
    assert.ok((preview.match(/fetchDriveFileBlob\(cur\.drive_file_id, \{ onProgress: onDl \}\)/g) || []).length >= 4, '영상·소리가 받는 진행을 안 넘긴다');
    assert.match(preview, /if \(kind === 'video'\) \{\s*const src = [^\n]+\n\s*if \(!src\) return <PreparingFrame pct=\{dlPct\} \/>;/, '영상 준비 중 자리에 진행이 없다');
    assert.match(preview, /if \(kind === 'audio'\) \{\s*const src = [^\n]+\n\s*if \(!src\) return <div className="w-full h-32"><PreparingFrame pct=\{dlPct\} \/><\/div>;/, '소리 준비 중 자리에 진행이 없다');
  });
  check('C5 첨부 메타 — 크기 · 올린 날 · 올린 사람(모든 줄)', () => {
    const fr = read('src/components/fileRow.jsx');
    assert.match(fr, /export const fileMeta = \(row, nameOf = \(\) => ''\) =>\s*\[formatBytes\(row\?\.size_bytes\), fileDay\(row\?\.created_at\), nameOf\(row\?\.uploaded_by\) \|\| ''\]\.filter\(Boolean\)\.join\(' · '\);/, '메타 차례가 크기·날·사람이 아니다');
    assert.match(fr, /toLocaleDateString\('sv-SE', \{ timeZone: 'Asia\/Seoul' \}\)[\s\S]{0,80}`\$\{\+m\}월 \$\{\+d\}일`/, "날짜가 'M월 D일'(한국 날짜)이 아니다");
    assert.match(att, /<AttachmentRow row=\{row\} meta=\{fileMeta\(row, nameOf\)\}/, '올라간 줄이 메타를 안 쓴다');
    assert.match(att, /const nameOf = \(uid\) => \(uid && members\.find\(m => m\.id === uid\)\?\.name\) \|\| '';/, '올린 사람 이름을 가입자 표시 이름으로 안 찾는다');
  });
  check("C14 첨부 칸 문구 — 폰은 한 줄 '눌러서 파일 선택 · 최대 25MB' · 용량 초과는 '참고 링크' · 데스크톱 그대로", () => {
    assert.match(att, /\{isMobile \? \([\s\S]{0,300}?눌러서 파일 선택 · 최대 \{MAX_UPLOAD_MB\}MB[\s\S]{0,200}?\) : \([\s\S]{0,300}?파일을 끌어다 놓거나 클릭해서 선택하세요/, '폰 한 줄 / 데스크톱 두 줄 갈래가 없다');
    assert.match(att, /용량을 줄이거나 참고 링크로 공유해 주세요\./, "'참고 링크'가 아니다");
    assert.ok(!/링크\(리소스\)/.test(att), "옛 '링크(리소스)'가 남았다");
  });
}

// 사본 id는 서버가 convert 성공 자리에서 적는다(2026-10-23 · 서부버튼 3월·7월 — 폰이 앱을 내리면 브라우저 쪽 적기가 빠졌다)
// 되돌리기: api/drive.js의 그 블록을 지우면 깨진다.
check('C15 convert 성공 → 서버가 files.preview_file_id를 적는다(drive_file_id로 · 비어 있을 때만)', () => {
  assert.match(api, /if \(action === 'convert' && out\.previewId && body\.fileId\) \{[\s\S]{0,200}?from\('files'\)\.update\(\{ preview_file_id: out\.previewId \}\)[\s\S]{0,80}?\.eq\('drive_file_id', String\(body\.fileId\)\)\.is\('preview_file_id', null\)/, '서버가 사본 id를 적지 않는다');
  assert.ok(api.indexOf("action === 'convert' && out.previewId") < api.indexOf('res.status(200).json(out)'), '응답보다 먼저 적어야 한다');
});

// 끊긴 업로드를 list로 찾았을 때 그 파일이 있는 폴더(foundIn)를 먼저 — folderHint.folderId는 업무 폴더 확보가 실패한 경우
// 프로젝트 폴더라, 그것이 업무 폴더 id로 적히면 그 업무를 지울 때 프로젝트 폴더째 휴지통으로 갔다(감사 2026-10-23)
// 되돌리기: cloud/drive.js의 `foundIn || folderHint.folderId`를 거꾸로 하면 깨진다.
check('C16 끊긴 업로드 확인은 파일이 실제로 있는 폴더 id를 돌려준다', () => {
  assert.ok(cloud.includes('folderId: foundIn || folderHint.folderId || undefined, existing: true }'), '프로젝트 폴더 id가 업무 폴더 자리로 갈 수 있다');
});

// M18(UI 다듬기 2차 · PITFALLS 76-b): 업무 첨부 썸네일은 받은 뒤 위에서 아래로 드러난다(SmartImage reveal · 움직임은 tests/worship이 잰다).
// 되돌리기: attachments.jsx 썸네일의 `reveal`을 지우면 깨진다.
check('M18 업무 첨부 썸네일은 SmartImage reveal로 그린다', () => {
  assert.ok(/<SmartImage\s+src=\{src\} alt=\{row\.name\} onClick=\{onOpen\} title="미리보기" reveal\b/.test(att), '첨부 썸네일에 reveal이 없다');
});

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exit(fails ? 1 : 0);
