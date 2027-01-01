// logcheck — 공용 순수 로직(utils 잔것 · 실패 문구 · 한 벌 모음 · 키보드·커서 · 한글 조합 · 내 달력 구독). 노드 스위트(브라우저·서버 없음 · tests/README.md).
// logcheck 묶음의 하나다 — `npm run verify -- logcheck`가 logcheck와 logcheck-* 전부를 돈다.
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { loadSource, readSplit, readSrc } from './_load.mjs';

// ── 멘션 꼬리 (utils.splitMention) — 뽑는 쪽과 그리는 쪽이 같은 규칙 ──
// "(@박지호)"의 닫는 괄호가 칩 안에 들어갔다(2026-09-08). RichText가 `@\S+`를 통째로
// 칩에 넣었기 때문이다 — 이제 splitMention 한 벌을 쓴다.
{
  const src = readSplit('src/utils.js');
  const { splitMention, extractMentions } = await loadSource('src/utils.js');
  assert.deepStrictEqual(splitMention('@박지호)'), { name: '박지호', tail: ')' });
  assert.deepStrictEqual(splitMention('@민수,'), { name: '민수', tail: ',' });
  assert.deepStrictEqual(splitMention('@시온'), { name: '시온', tail: '' });
  assert.deepStrictEqual(splitMention('@노준석)."'), { name: '노준석', tail: ')."' });
  assert.deepStrictEqual(splitMention('@)'), { name: '', tail: ')' }, '이름이 비면 칩을 만들지 않는다');
  assert.deepStrictEqual(extractMentions('웰컴팀 ( @박지호) · @시온.'), ['박지호', '시온'], '뽑는 쪽도 같은 꼬리 규칙');
  assert.deepStrictEqual(extractMentions('someone@example.com 으로 · @시온'), ['시온'], '메일 주소의 @는 멘션이 아니다');
  assert.ok(readFileSync(new URL('../src/components/MarkdownEditor.jsx', import.meta.url), 'utf8').includes("text: full.replace(/^mailto:/i, '')"), '링크 창에 메일 주소만 넣으면 글자에는 mailto:가 안 보인다');
  // 서식 안의 멘션(2026-09-25 · 라이브 카드 3장) — 굵게·형광펜·밑줄·취소선 기호도 꼬리다.
  // 되돌리기 검사: MENTION_TAIL에서 `*=_~` 를 빼면 이 줄이 깨진다.
  assert.deepStrictEqual(extractMentions('**@양민혁** 확인 · 담당(@박지호)** · ==@시온== · __@조해리__ · ~~@김윤주~~ · @노준석_서브'),
    ['양민혁', '박지호', '시온', '조해리', '김윤주', '노준석_서브'], '서식 기호는 이름이 아니다(가운데 _는 이름이다)');
  const rich = readFileSync(new URL('../src/components/RichText.jsx', import.meta.url), 'utf8');
  assert.ok(rich.includes('splitMention(p)'), 'RichText가 splitMention으로 칩과 꼬리를 가른다');
  assert.ok(!/\/\^@\\S\+\$\//.test(rich), 'RichText가 `@\\S+` 통째로 칩을 만들지 않는다');
  console.log('PASS  멘션 꼬리 8가지');
}

// ── 바렐로 쪼갠 utils.js도 tmp에 그대로 들인다 (_load.loadSource · 19차 B2) ──
// utils.js가 `export * from './utils/x.js'`를 가지면서 tmp에 utils.mjs 하나만 베끼면 조각을 못 찾는다.
// loadSource가 바렐 줄을 따라 조각을 같은 상대 자리에 같이 베낀다 — 26곳의 loadSource('src/utils.js')가 그대로 돈다.
// 되돌리기 검사: _load.mjs에서 `if (follow) copyParts(...)` 줄을 지우면 첫 단정이 깨진다.
{
  const U = await loadSource('src/utils.js');
  assert.strictEqual(typeof U.localDate, 'function', '조각(utils/peopleSeen.js)의 함수가 바렐로 나온다');
  assert.strictEqual(typeof U.forceStep, 'function', '조각(utils/graphLayout.js)의 함수도');
  assert.strictEqual(typeof U.splitMention, 'function', '본체에 남은 함수도 그대로');
  await assert.rejects(loadSource('src/utils.js', { follow: false }), /utils[\\/]authUrl\.js|Cannot find module/,
    'follow: false면 조각이 없어 들이지 못한다(따라 베끼기가 실제로 일을 한다)');
  const parts = [...readSrc('src/utils.js').matchAll(/^export \* from '\.\/(utils\/[^']+)';/gm)].map(m => m[1]);
  assert.ok(parts.length >= 5, 'utils.js는 조각을 바렐로 문다');
  for (const p of parts) assert.ok(!/^import /m.test(readSrc(`src/${p}`)), `${p}는 import 0개다(순환·노드 들이기 안전)`);
  console.log('PASS  바렐 따라 베끼기 6가지');
}

// ── 기호 보조 글꼴 (◡̈ — src/assets/fonts/symbols.css) ──
// SUIT에 없는 결합 부호·기하 도형은 한 글꼴에서 나와야 제자리에 붙는다(2026-09-08).
{
  const css = readFileSync(new URL('../src/assets/fonts/symbols.css', import.meta.url), 'utf8');
  const range = (css.match(/unicode-range:\s*([^;]+);/) || [])[1] || '';
  const covers = (cp) => range.split(',').some(part => {
    const m = /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
    if (!m) return false;
    const a = parseInt(m[1], 16), b = m[2] ? parseInt(m[2], 16) : a;
    return cp >= a && cp <= b;
  });
  assert.ok(covers(0x25E1) && covers(0x0308), '◡(U+25E1)와 결합 점(U+0308)이 보조 글꼴 범위에 있다');
  assert.ok(!covers(0xAC00) && !covers(0x41), '한글·라틴은 보조 글꼴이 맡지 않는다(SUIT 그대로)');
  const index = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const stack = (index.match(/--font-sans:\s*([^;]+);/) || [])[1] || '';
  assert.ok(stack.indexOf("'SUIT Variable'") >= 0 && stack.indexOf("'Daboot Symbols'") > stack.indexOf("'SUIT Variable'"),
    "보조 글꼴은 SUIT 바로 뒤에 선다");
  assert.ok(index.includes("@import './assets/fonts/symbols.css'"), 'index.css가 symbols.css를 import한다');
  const { statSync } = await import('node:fs');
  assert.ok(statSync(new URL('../src/assets/fonts/symbols.woff2', import.meta.url)).size > 1000, 'symbols.woff2가 있다');
  console.log('PASS  기호 보조 글꼴 5가지');
}

// ── 프로필 사진 주소 https 승격 (utils.httpsImage) ──
// 카카오 로그인이 http 주소를 준다. https 페이지에서 http 이미지는 브라우저가 혼합
// 콘텐츠로 막아 버려서, 카카오로 가입한 사람만 사진이 안 보였다(구글은 이미 https).
{
  const { httpsImage } = await loadSource('src/utils.js');
  assert.strictEqual(httpsImage('http://k.kakaocdn.net/dn/a/b.jpg'), 'https://k.kakaocdn.net/dn/a/b.jpg');
  assert.strictEqual(httpsImage('HTTP://img1.kakaocdn.net/x.png'), 'https://img1.kakaocdn.net/x.png', '대문자도');
  assert.strictEqual(httpsImage('https://lh3.googleusercontent.com/a/x'), 'https://lh3.googleusercontent.com/a/x', '이미 https면 그대로');
  assert.strictEqual(httpsImage(''), '', '빈 값은 빈 값 — 화면은 이름 첫 글자로 떨어진다');
  assert.strictEqual(httpsImage(null), '', 'null도 안전하다');
  assert.strictEqual(httpsImage(undefined), '', 'undefined도 안전하다');
  // 주소 한가운데의 http는 건드리지 않는다(?url=http://... 같은 경우)
  assert.strictEqual(httpsImage('https://x.com/i?u=http://y.com/a.png'), 'https://x.com/i?u=http://y.com/a.png');
  console.log('PASS  프로필 사진 https 승격 7가지');
}
// 카카오 썸네일은 C(가운데 정사각 자르기)다 — R은 비율을 무시하고 늘려 480×640 세로 사진이 찌그러졌다(2026-10-27 사용자 지적).
// 되돌리기: Avatar.jsx나 shareImage.js의 thumb/C를 thumb/R로 바꾸면 깨진다.
{
  for (const f of ['src/components/Avatar.jsx', 'src/services/shareImage.js']) {
    const s = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(/kakaocdn\.net\/thumb\/C\d+x\d+/.test(s) && !/kakaocdn\.net\/thumb\/R\d+x\d+/.test(s), `${f}: 카카오 썸네일은 C(자르기)`);
  }
  console.log('PASS  카카오 프로필 썸네일은 자르기(C) — 찌그러지지 않는다');
}

// ── 프로젝트 탭 순서 (selectors.selectProjectsList) ──
// 0021의 position이 1차 키, created_at이 2차 키다. position이 전부 0인 옛 데이터에서
// 만든 순이 유지되는지, 드래그로 바꾼 position이 이기는지를 본다.
{
  const { selectProjectsList } = await import(new URL('../src/store/selectors.js', import.meta.url));
  const mk = (byId) => ({ projects: { byId, allIds: Object.keys(byId) } });
  const s1 = mk({
    b: { id: 'b', title: 'B', position: 0, createdAt: '2026-02-01' },
    a: { id: 'a', title: 'A', position: 0, createdAt: '2026-01-01' },
  });
  assert.deepStrictEqual(selectProjectsList(s1).map(p => p.id), ['a', 'b'], 'position이 같으면 만든 순');
  const s2 = mk({
    a: { id: 'a', title: 'A', position: 2, createdAt: '2026-01-01' },
    b: { id: 'b', title: 'B', position: 1, createdAt: '2026-02-01' },
  });
  assert.deepStrictEqual(selectProjectsList(s2).map(p => p.id), ['b', 'a'], '드래그로 정한 position이 이긴다');
  const s3 = mk({
    old: { id: 'old', title: '옛 행' },                                 // position·createdAt 없음(게스트)
    neo: { id: 'neo', title: '새 행', position: 1, createdAt: '2026-03-01' },
  });
  assert.deepStrictEqual(selectProjectsList(s3).map(p => p.id), ['old', 'neo'], '값이 없어도 안전하다');
  console.log('PASS  프로젝트 탭 순서 3가지');
}

// ── 실패 문구 (services/errorText.js) ──
// 화면에 Postgres 원문이 새지 않는지 + 흔한 코드마다 사람이 할 일을 말하는지.
// 되돌리기 검사: errorReason의 23502 갈래를 지우면 첫 단정이 바로 깨진다.
{
  const { errorReason, failText, objectParticle } =
    await import(new URL('../src/services/errorText.js', import.meta.url).href);

  const notNull = { code: '23502', message: 'null value in column "title" of relation "cards" violates not-null constraint' };
  assert.strictEqual(errorReason(notNull), '제목을 먼저 적어주세요');
  assert.strictEqual(failText('업무를 저장하지 못했어요', notNull), '업무를 저장하지 못했어요\n제목을 먼저 적어주세요');
  assert.strictEqual(errorReason({ code: '23502', message: 'null value in column "zzz" of relation "cards"' }), '아직 채우지 않은 부분이 있어요');
  assert.strictEqual(errorReason({ code: '23503', message: 'violates foreign key constraint "files_card_id_fkey"' }), '연결된 항목이 이미 지워졌어요\n새로고침해주세요');
  assert.strictEqual(errorReason({ code: '42501' }), '권한이 있어야 할 수 있는 일이에요');
  assert.strictEqual(errorReason({ message: 'new row violates row-level security policy' }), '권한이 있어야 할 수 있는 일이에요');
  assert.strictEqual(errorReason({ message: 'Failed to fetch' }), '인터넷 연결을 확인하고 다시 시도해주세요');
  assert.strictEqual(errorReason({ status: 413, message: 'The object exceeded the maximum allowed size' }), '파일이 너무 커요');
  assert.strictEqual(errorReason(null), '잠시 후 다시 시도해주세요');
  // 아는 코드가 하나도 없으면 **원문이라도** 보여준다. 아무 단서도 없이
  // '잠시 후 다시 시도해주세요'만 남으면 쓰는 사람도 고치는 사람도 원인을 못 본다
  // (첨부가 안 올라가는데 이유를 못 찾아 두 번 헤맸다).
  assert.strictEqual(errorReason({ code: 'ZZZZZ', message: 'boom' }), 'boom');
  assert.strictEqual(errorReason({}), '잠시 후 다시 시도해주세요');
  assert.ok(errorReason({ message: 'x'.repeat(200) }).length <= 91, '길면 잘라서 한 줄을 넘기지 않는다');
  // 우리 서버가 한국어로 이유를 준 경우에는 그것을 그대로 쓴다 — 버리면 화면에
  // '잠시 후 다시 시도해주세요'만 남아서 무엇이 막혔는지 아무도 모른다
  assert.strictEqual(errorReason({ human: '승인된 사용자만 파일을 올릴 수 있습니다.' }), '승인된 사용자만 파일을 올릴 수 있습니다.');
  // failText는 짧으면 한 줄(`무엇 · 왜`), 길면 줄을 나눈다(2026-08-28) — 토스트가
  // 한눈에 읽혀야 하는데 두 마디를 언제나 가운뎃점으로 붙이면 줄이 흘러넘친다.
  // 줄을 나누는 규칙 자체는 tests/drivesync.mjs가 본다.
  assert.strictEqual(failText('저장 실패', { human: '다시 시도해주세요' }), '저장 실패\n다시 시도해주세요');
  assert.strictEqual(failText('파일을 올리지 못했어요', { human: '25MB를 넘는 파일은 올릴 수 없습니다.' }),
    '파일을 올리지 못했어요\n25MB를 넘는 파일은 올릴 수 없습니다.');

  // 원문이 한 글자도 섞이지 않아야 한다 — 이게 이번 요청의 핵심 단정이다
  const raw = ['null value', 'constraint', 'relation', 'violates', 'code 2'];
  for (const e of [notNull, { code: '23503', message: 'violates foreign key constraint "x"' }, { code: '23505', message: 'duplicate key value violates unique constraint' }]) {
    const line = failText('업무를 저장하지 못했어요', e);
    for (const r of raw) assert.ok(!line.includes(r), `원문이 화면에 샜다: ${line}`);
  }

  assert.strictEqual(objectParticle('제목'), '을');
  assert.strictEqual(objectParticle('프로젝트'), '를');
  assert.strictEqual(objectParticle('file.png'), '를', '한글이 아니면 를');
  console.log('PASS  실패 문구 19가지');
}

// ── 본문 링크로 연 업무에서 뒤로가기 (App.jsx 소스 단정) ──────────────────────
// 주소 쓰기는 기본이 replaceState라 history가 안 쌓이고, 본문 링크로 건너뛸 때만
// 한 번 pushState라 뒤로가기가 보던 자리로 돌아온다. popstate는 주소를 다시 읽는다.
// 되돌리기 검사: pushNextUrlRef를 안 올리면 첫 단정이, popstate 리스너를 지우면
// 마지막 단정이 깨진다. (실제 동작은 브라우저로 확인한다 — 여기서는 배선만 지킨다.)
{
  const src = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(/pushNextUrlRef\.current = true; setActiveMenu\(task\.projectId\); openTaskModal\(task\)/.test(src),
    '본문 링크로 업무를 열 때 다음 주소를 push로 남긴다');
  assert.ok(/window\.history\.pushState\(null, '', next\)[\s\S]{0,40}window\.history\.replaceState\(modalState\.isOpen \? window\.history\.state : null, '', next\)/.test(src),
    '주소 동기화는 push 한 번을 빼면 replaceState다(열린 업무 창 자리의 표시는 지킨다)');
  // 업무 창 자리(2026-10-14 · PITFALLS 47-c) — 앱 안에서 연 창만 한 자리를 push하고, 뒤로가기는 창만 닫고, 닫기 버튼은 그 자리를 뒤로 걷는다.
  // 되돌리기 검사: openTaskModal의 pushModalRef를 안 올리면 첫 단정이, 딥링크에 { history: false }를 빼면 둘째가, closeTaskModal의
  // history.back()을 지우면 넷째가 깨진다. (실제 동작은 tests/modalclose가 브라우저로 잰다)
  // 2026-10-15부터 새 업무 폼도 한 자리(PITFALLS 55-a) — 뒤로가기가 ✕와 같은 확인을 연다(브라우저 동작은 tests/modalclose ⑤)
  assert.ok(/if \(remember && !modalOpenRef\.current\) \{ pushModalRef\.current = true;/.test(src),
    '닫힌 창을 앱 안에서 열 때만(새 업무 폼 포함) 업무 창 자리를 남긴다');
  assert.ok(/if \(modalHistRef\.current && newFormRef\.current && !window\.history\.state\?\.taskModal\) \{\s*window\.history\.pushState\(\{ taskModal: 1 \}, '', lastUrlRef\.current\);/.test(src)
    && /\[data-task-modal\] button\[aria-label="닫기"\]/.test(src), '새 업무 폼에서 뒤로가기는 자리를 다시 세우고 ✕를 대신 누른다');
  assert.ok(/openTaskModal\(task, \{ history: false \}\)/.test(src),
    '딥링크·공유 주소로 들어온 창은 자리를 남기지 않는다');
  assert.ok(/window\.history\.pushState\(\{ taskModal: 1 \}, '', next\)/.test(src) && /if \(modalHistRef\.current && !q\.get\('t'\)\)/.test(src),
    '업무 창 자리는 표시를 달고 push · 뒤로가기로 t가 없어지면 창만 닫는다');
  assert.ok(/modalHistRef\.current && window\.history\.state\?\.taskModal\) \{\s*pendingBackRef\.current = true;\s*window\.history\.back\(\);/.test(src)
    && /onClose=\{closeTaskModal\}/.test(src),
    '닫기(✕·닫기·Esc)는 업무 창 자리를 뒤로 걷는다 — 걷지 않으면 다음 뒤로가기 한 번이 헛돈다');
  assert.ok(/addEventListener\('popstate'/.test(src) && /removeEventListener\('popstate'/.test(src),
    'popstate를 듣고 떼어낸다');
  // 업무 창이 열려 있으면 프로젝트는 그 업무의 것 — 내 업무·대시보드·검색에서 연
  // 사람은 isProjectScreen이 false라 projectId가 null로 나가서, 카드에는 얼굴이
  // 붙는데 프로젝트 탭 집계에서는 빠졌다(2026-08-30 — "업무는 3명인데 탭은 1명").
  assert.ok(/modalState\.isOpen && modalState\.task\?\.projectId\)\s*\|\|\s*\(isProjectScreen \? activeMenu : null\)/.test(src),
    '업무 창이 열려 있으면 그 업무의 프로젝트로 track한다(탭·카드 집계가 어긋나지 않게)');
  console.log('PASS  뒤로가기·트래킹 배선 8가지');
}

// ── 한 벌로 모은 것들 (2026-09-08 정리 회차) ───────────────────────────────
// 같은 규칙이 두 파일에 각각 적혀 있으면 반드시 한쪽만 고쳐진다. 이번에 셋을 모았고,
// 여기서는 **정말 한 벌인지**를 지킨다.
//
// 되돌리기 검사(실제로 해서 깨지는 것을 확인했다):
//   · cloud.js에 `const OPEN_EDITOR = {`를 되살리면 첫 묶음이 깨진다
//   · cloud.js에 `const sha256Hex =`를 되살리면 둘째 묶음이 깨진다
//   · App.jsx의 CHURCH_ORDER를 배열 리터럴로 되돌리면 셋째 묶음이 깨진다
{
  const cloudSrc = readSplit('src/services/cloud.js');
  const layoutSrc = readFileSync(new URL('../src/components/layout.jsx', import.meta.url), 'utf8');
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

  // ① 확장자 → 구글 편집기 표. 앱 안 미리보기(utils.driveSrc)와 새 탭에서 열기
  //    (cloud.getFileOpenUrl)가 같은 표를 봐야 "앱에서는 구글 화면인데 새 탭은 어두운
  //    파일 뷰어"인 파일이 안 생긴다.
  const { GOOGLE_EDITOR } = await loadSource('src/utils.js');
  assert.deepStrictEqual(
    Object.entries(GOOGLE_EDITOR).sort(),
    [['csv', 'spreadsheets'], ['doc', 'document'], ['docx', 'document'],
     ['ppt', 'presentation'], ['pptx', 'presentation'],
     ['xls', 'spreadsheets'], ['xlsx', 'spreadsheets']].sort(),
    '구글 편집기 표는 엑셀·워드·PPT 일곱 확장자');
  assert.ok(/import \{ GOOGLE_EDITOR \} from '(\.\.\/)+utils\.js'/.test(cloudSrc),
    'cloud.js가 그 표를 가져다 쓴다');
  assert.ok(!/const (OPEN_EDITOR|DRIVE_EDITOR) = \{/.test(cloudSrc),
    'cloud.js에 같은 표가 다시 적혀 있지 않다');

  // ② 화면 가림 비밀번호 계산은 services/viewPw.js 한 벌.
  //    cloud.js가 자기 sha256Hex를 들고 있으면 한쪽을 고쳤을 때 걸어 둔 비밀번호가
  //    다른 쪽에서 안 풀린다(첨부·참고 링크·큐시트가 같은 세 칸을 쓴다).
  const { makeViewPw, verifyViewPw, isLocked } = await import(new URL('../src/services/viewPw.js', import.meta.url).href);
  const locked = await makeViewPw('daboot');
  assert.ok(locked.view_pw && locked.view_pw_salt, '비밀번호를 걸면 해시와 소금이 생긴다');
  assert.strictEqual(await verifyViewPw(locked, 'daboot'), true, '같은 비밀번호는 열린다');
  assert.strictEqual(await verifyViewPw(locked, 'daboo'), false, '다른 비밀번호는 안 열린다');
  assert.deepStrictEqual(await makeViewPw(''), { view_pw: null, view_pw_salt: null },
    '빈 값이면 두 칸을 다 비운다(소금만 남기면 예전 비밀번호가 살아난다)');
  assert.strictEqual(isLocked({ view_pw: null }), false);
  assert.ok(!/const sha256Hex/.test(cloudSrc), 'cloud.js에 같은 해시 계산이 다시 적혀 있지 않다');
  assert.ok(/import \{ makeViewPw, verifyViewPw \} from '\.\.?\/viewPw\.js'/.test(cloudSrc),
    'cloud.js가 viewPw.js를 가져다 쓴다');
  assert.ok(/setViewPassword\('files'/.test(cloudSrc) && /setViewPassword\('resource_links'/.test(cloudSrc),
    '첨부와 참고 링크가 같은 쓰기 한 벌을 쓴다');
  // 방향은 한쪽뿐 — viewPw.js가 cloud.js를 물면 supabase가 딸려 와서 이 검사가 못 돈다
  const pwSrc = readFileSync(new URL('../src/services/viewPw.js', import.meta.url), 'utf8');
  assert.ok(!/from '\.\/cloud\.js'/.test(pwSrc), 'viewPw.js는 cloud.js를 import하지 않는다');

  // ③ 교회 축 화면 목록. 하단 바에 서는 순서 = 화면 전환 방향의 기준이라,
  //    두 벌이면 탭을 눌렀는데 반대쪽에서 들어오는 화면이 생긴다.
  assert.ok(/export const CHURCH_MENUS = \['home', 'worship', 'word', 'groups'\]/.test(layoutSrc),
    '교회 축 목록은 layout.jsx가 소유한다');
  assert.ok(/CHURCH_MENUS \} from '\.\/components\/layout\.jsx'/.test(appSrc)
    && /const CHURCH_ORDER = CHURCH_MENUS;/.test(appSrc),
    'App이 그 목록을 그대로 전환 방향의 차례로 쓴다');
  assert.ok(!/\['home', 'worship', 'word', 'groups'\]/.test(appSrc),
    'App에 같은 배열이 다시 적혀 있지 않다');
  assert.ok((layoutSrc.match(/\['home', 'worship', 'word', 'groups'\]/g) || []).length === 1,
    'layout에도 한 번만 적혀 있다');

  console.log('PASS  한 벌로 모은 규칙 셋 15가지');
}

// ── 키보드가 올라와도 쓰던 칸이 보이는지 (소스 단정) ─────────────────────────
// 폰에서 댓글 칸이 키보드에 가리고, 업무 수정에서는 손으로 다시 내려야 했다
// (사용자 신고 2026-09-22 · 실기기 두 대). 원인 둘:
//   ① 모바일 업무 창이 `fixed inset-0`이라 **레이아웃 뷰포트**에 붙어 있었다 —
//      키보드가 올라와 앱 뿌리(--app-vh)가 줄어도 그 창의 바닥은 키보드 밑에 남는다.
//   ② 모달 안 스크롤 상자에서는 브라우저가 focus된 칸을 알아서 끌어오지 못한다.
// 키보드는 헤드리스에서 못 띄우므로 소스로 지킨다(presence.js·§6-31과 같은 방식).
// 되돌리기 검사: 모달의 `h-[var(--app-vh,100dvh)]`를 `inset-0`으로 되돌리면 첫 단정이,
// App.jsx의 scrollIntoView를 지우면 셋째가 깨진다.
{
  const modals = readFileSync(new URL('../src/modals/modals.jsx', import.meta.url), 'utf8');
  const mobileOpen = modals.slice(modals.indexOf('if (isMobile) {'));
  // 위끝도 뿌리와 같이 `--vv-top`을 따라간다(2026-12-05 신고 — top-0이면 아이폰이 보이는 창을 옮겼을 때 창 아래로 뒤 화면이 비친다).
  // 되돌리기 검사: `top-[var(--vv-top,0px)]`를 `top-0`으로 되돌리면 이 단정이 깨진다.
  assert.ok(/fixed inset-x-0 top-\[var\(--vv-top,0px\)\] h-\[var\(--app-vh,100dvh\)\][^"]*z-50 bg-surface/.test(mobileOpen),
    '모바일 업무 창은 앱 뿌리와 같은 높이·같은 위끝을 쓴다(fixed inset-0이면 키보드 밑에 남고, top-0이면 뒤 화면이 비친다)');
  // 업무 본문은 읽기·쓰기 모두 줄을 끝까지 채운다(사용자 결정 2026-12-06 — 폰에서 줄 끝이 들쭉날쭉 비었다).
  // 되돌리기: 본문 통이나 editorClass에서 wrap-fill을 지우면, index.css의 `.wrap-fill`을 지우면 깨진다.
  assert.ok(/data-view-body="" className=\{`wrap-fill /.test(modals) && /const editorClass = 'wrap-fill /.test(modals)
    && readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').includes('.wrap-fill { word-break: normal; }'),
    '업무 본문(읽기·쓰기)은 wrap-fill — 한글은 글자 사이에서 접는다');
  assert.ok(!/className="fixed inset-0 z-50 bg-surface/.test(modals),
    'inset-0으로 되돌아간 자리가 없다');

  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const vv = app.slice(app.indexOf('const vv = window.visualViewport;'));
  assert.ok(/requestAnimationFrame\(keepCaretVisibleSettled\)/.test(vv),
    '창이 줄면 커서를 보이는 자리로 끌어온다(새 높이가 잡힌 다음 프레임에)');
  // 키보드가 올라오는 동안 **매 프레임 따라간다**(2026-09-22 실기기 — 시각마다 툭툭
  // 밀었더니 "뚜두둑" 끊겨 보였다). 비율로 좁히면 움직임이 이어지고, 목표가 계속
  // 바뀌어도 그때그때 다시 잰다. 되돌리기 검사: rAF 되풀이를 setTimeout 몇 개로
  // 바꾸면 첫 단정이, 2px 스냅을 빼면 셋째가 깨진다(비율로만 좁히면 영영 안 닿는다).
  assert.ok(/followId = requestAnimationFrame\(step\)/.test(app),
    '키보드가 올라오는 동안 프레임마다 따라간다');
  assert.ok(/dy \* ease/.test(app), '한 프레임에 남은 거리의 일부만 좁힌다');
  assert.ok(/Math\.abs\(dy\) < 2 \? dy :/.test(app), '2px 안쪽은 한 번에 붙인다');
  assert.ok(/cancelAnimationFrame\(followId\)/.test(app),
    '다시 부르면 앞의 따라가기를 멈춘다 — 둘이 겹치면 서로 민다');
  // 업무 창은 창 전체가 한 번, 그 안의 상세 칸이 또 한 번 구르는 겹 구조다.
  assert.ok(/left -= \(n\.scrollTop - was\)/.test(app),
    '한 상자로 모자라면 바깥 상자를 이어서 민다');
  assert.ok(!/behavior: 'smooth'/.test(app),
    '커서 맞추기는 바로 민다 — 부드럽게 하면 여러 번 부르는 것과 서로 싸운다');
  assert.ok(/const shrank = h < lastH - 80/.test(vv),
    '키보드와 주소창 여닫힘을 가른다 — 주소창은 이보다 적게 움직인다');
  assert.ok(/selectionchange/.test(vv) && /setTimeout\(keepCaretVisibleSettled, 120\)/.test(vv),
    '글을 쓰는 동안 커서가 내려가도 따라간다(글자마다 굴리지 않게 한 박자 묶고, 같은 곡선으로 · 2026-10-14)');
  // 2026-10-14 점검(PITFALLS 47-a): 칸이 든 스크롤 통의 바닥(댓글 목록 아래의 댓글 입력 칸)도 띠를 자르고, data-kb-keep 묶음까지 본다.
  // 되돌리기 검사: 통 자르기 고리를 지우면 첫 단정이, keepShift 대신 caretShift로 돌리면 둘째가 깨진다.
  assert.ok(/for \(let n = el\.parentElement; n && n !== document\.body; n = n\.parentElement\) \{\s*const oy = getComputedStyle\(n\)\.overflowY;\s*if \(oy !== 'auto' && oy !== 'scroll'\) continue;\s*const r = n\.getBoundingClientRect\(\);\s*if \(r\.bottom < bottom\) bottom = r\.bottom;/.test(app),
    '커서 띠는 칸이 든 스크롤 통의 보이는 칸으로도 잘린다');
  assert.ok(/el\.closest\('\[data-kb-keep\]'\)/.test(app) && /keepShift\(caretBox\(el\), box, \{ top, bottom \}\)/.test(app),
    'data-kb-keep 묶음(답글 칸 · 메모와 저장 줄)도 같이 보이게 잰다');
  assert.ok(/const ease = prefersReducedMotion\(\) \? 1 : FOLLOW_EASE/.test(app), '움직임 줄이기면 프레임마다 바로 붙는다');
  // 주석에는 그 이름이 남아 있다(왜 안 쓰는지를 적어 뒀다) — **부르는 자리**만 본다.
  assert.ok(!new RegExp('\\.scrollIntoView\\(').test(app.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')),
    'scrollIntoView로 돌아가지 않았다 — 그건 칸 전체를 가운데로 보내서 커서와 무관하다');
  assert.ok(/data-kb-bar/.test(app) && /data-kb-bar/.test(modals),
    '아래 도구 줄(저장·취소) 높이를 셈이 안다 — 그 줄이 커서를 가리던 자리다');
  assert.ok(/isContentEditable/.test(app),
    '본문 편집기(contenteditable)도 같이 본다 — 업무 수정이 그 자리다');
  console.log('PASS  키보드가 올라와도 커서가 보인다 17가지');
}

// ── 커서를 얼마나 굴려야 하나 (utils.caretShift) ────────────────────────────
// 위 소스 단정이 '배선'을 보는 것이라면, 이건 **셈 자체**를 본다. 순수 함수라 그냥 부른다.
// 되돌리기 검사: `caret.bottom > bottom` 갈래를 지우면 첫 단정이, 띠가 없을 때의
// 조기 반환을 지우면 마지막이 깨진다.
{
  const U = await import(new URL('../src/utils.js', import.meta.url).href);
  const view = { top: 0, bottom: 400 };   // 보이는 띠: 0~400 (그 아래는 저장·취소 바)
  assert.strictEqual(U.caretShift({ top: 380, bottom: 400 }, view), 12,
    '커서가 바에 닿으면 그만큼 굴린다(여백 12px)');
  assert.strictEqual(U.caretShift({ top: 100, bottom: 120 }, view), 0,
    '띠 안에 있으면 안 굴린다 — 글자마다 화면이 움직이면 멀미가 난다');
  assert.strictEqual(U.caretShift({ top: 0, bottom: 20 }, view), -12,
    '위로 숨었으면 음수 — 내려서 보여 준다');
  assert.strictEqual(U.caretShift({ top: 500, bottom: 520 }, view), 132,
    '한참 아래면 그만큼 크게 굴린다');
  assert.strictEqual(U.caretShift(null, view), 0, '커서를 못 재면 가만히 둔다');
  assert.strictEqual(U.caretShift({ top: 10, bottom: 30 }, { top: 0, bottom: 10 }), 0,
    '키보드가 띠를 다 먹었으면 굴리지 않는다(굴려 봐야 보일 자리가 없다)');
  console.log('PASS  커서를 얼마나 굴리나 6가지');

  // ── 커서와 그 칸의 묶음(utils.keepShift · 2026-10-14 점검 · PITFALLS 47-a) ──
  // 되돌리기 검사: ①의 통째 갈래를 지우면 둘째가(첫째는 ②가 받는다), ②의 '커서 줄부터 아래끝까지' 갈래를 지우면 셋째가, ③의 자리 검사를
  // 지우면(늘 아래끝까지 올리면) 넷째가 깨진다.
  const v = { top: 100, bottom: 400 };   // 띠 100~400(여백 12 → 112~388)
  assert.strictEqual(U.keepShift({ top: 300, bottom: 356 }, { top: 280, bottom: 420 }, v), 32,
    '① 묶음이 통째로 들어가면 아래끝(버튼)까지 올린다 — 커서는 이미 보여도');
  assert.strictEqual(U.keepShift({ top: 120, bottom: 170 }, { top: 90, bottom: 250 }, v), -22,
    '① 머리(이름에게 답글)가 위로 잘렸으면 통째로 보이게 내린다');
  assert.strictEqual(U.keepShift({ top: 300, bottom: 320 }, { top: 0, bottom: 560 }, v), 172,
    '② 통째로는 안 들어가도 커서 줄부터 저장 줄까지 들어가면 저장 줄까지');
  assert.strictEqual(U.keepShift({ top: 200, bottom: 220 }, { top: 0, bottom: 900 }, v), 0,
    '③ 저장 줄이 한참 아래면(긴 노트 가운데) 커서만 지킨다 — 화면을 끌지 않는다');
  assert.strictEqual(U.keepShift({ top: 380, bottom: 400 }, null, v), U.caretShift({ top: 380, bottom: 400 }, v),
    '묶음이 없으면 caretShift와 같다');
  assert.strictEqual(U.keepShift({ top: 10, bottom: 30 }, { top: 0, bottom: 60 }, { top: 0, bottom: 10 }), 0,
    '띠가 없으면 굴리지 않는다');
  console.log('PASS  커서와 그 칸의 묶음 6가지');
}

// ── 한글 조합 중의 Enter는 확정이 아니다 (utils.imeComposing · 2026-09-25 감사 S6) ──────
// 맥·아이폰은 조합 중인 마지막 글자를 끝내는 Enter를 칸에 그대로 보낸다 — 그 Enter로 등록이
// 한 번 돌고, 끝난 글자가 칸에 남았다. **Enter로 무언가를 하는 칸은 전부** 이 가드를 먼저 본다:
// 소스에서 `e.key === 'Enter'`가 나오는 핸들러마다 같은 핸들러 안에 imeComposing이 있어야 한다.
// 되돌리기 검사: 한 곳에서 `if (imeComposing(e)) return;`을 지우면 둘째 단정이 그 파일을 짚는다.
{
  const U = await import(new URL('../src/utils.js', import.meta.url).href);
  assert.strictEqual(U.imeComposing({ nativeEvent: { isComposing: true } }), true, 'React 이벤트의 조합');
  assert.strictEqual(U.imeComposing({ isComposing: true }), true, 'DOM 이벤트의 조합');
  assert.strictEqual(U.imeComposing({ keyCode: 229 }), true, '옛 브라우저(keyCode 229)');
  assert.strictEqual(U.imeComposing({ key: 'Enter', nativeEvent: { isComposing: false, keyCode: 13 }, keyCode: 13 }), false, '보통 Enter');
  const { readdirSync, readFileSync: rf, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = new URL('../src/', import.meta.url);
  const walk = (dir) => readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : (/\.(jsx?|mjs)$/.test(n) ? [p] : []);
  });
  const missing = [];
  let seen = 0;
  const { fileURLToPath } = await import('node:url');
  for (const file of walk(fileURLToPath(root))) {
    const lines = rf(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!/\b(e|event)\.key === 'Enter'/.test(line)) return;
      // 성경 절 고르기(wordBible)는 글 칸이 아니다 — Enter·Space로 누르는 줄이다
      if (/e\.key !== 'Enter'/.test(line)) return;
      seen++;
      // 같은 줄, 아니면 그 핸들러의 앞 8줄 안에 가드가 있어야 한다
      const near = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
      if (!/imeComposing\((e|event)\)/.test(near)) missing.push(`${file.split(/[\\/]src[\\/]/)[1]}:${i + 1}`);
    });
  }
  assert.ok(seen >= 20, `Enter 핸들러를 못 찾는다(${seen})`);
  assert.deepStrictEqual(missing, [], `조합 가드가 없는 Enter 핸들러: ${missing.join(', ')}`);
  console.log(`PASS  한글 조합 중 Enter 가드(핸들러 ${seen}곳) 6가지`);
}

// ── pdf.js 6.3이 옛 브라우저에서 모듈째 죽지 않는다 (services/pdfPolyfill.js) ──
// 6.3은 모듈 맨 위에서 `Iterator.prototype.join`을 본다 — `Iterator` 전역이 없으면(사파리 18.4 ·
// 크롬 122 미만) ReferenceError로 PDF가 통째로 안 열린다. 노드에는 다 있으므로 **새 전역 칸(vm)을
// 만들어 그 셋을 지운 뒤** 폴리필을 돌리고, 설치된 pdf.mjs의 그 첫 줄과 pdf.js가 실제로 쓰는
// 모양(`keys().filter().toArray()` 등)을 그대로 부른다.
// 되돌리기 검사: 폴리필의 `globalThis.Iterator` 세우기를 지우면 첫 단정이 ReferenceError로 깨진다.
{
  const vm = await import('node:vm');
  const poly = readFileSync(new URL('../src/services/pdfPolyfill.js', import.meta.url), 'utf8');
  const pdfSrc = readFileSync(new URL('../node_modules/pdfjs-dist/build/pdf.mjs', import.meta.url), 'utf8');
  const head = pdfSrc.slice(pdfSrc.indexOf('if (typeof Iterator.prototype.join'), pdfSrc.indexOf('\n}\n', pdfSrc.indexOf('if (typeof Iterator.prototype.join')) + 3);
  assert.ok(head.includes('Iterator.prototype.join = function'), '설치된 pdf.mjs에서 Iterator 첫 줄을 못 찾았다(판이 바뀌었나?)');
  const old = vm.createContext({});
  vm.runInContext(`
    const P = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
    for (const k of ['map', 'filter', 'some', 'every', 'find', 'forEach', 'toArray', 'reduce', 'take', 'drop', 'flatMap']) delete P[k];
    delete globalThis.Iterator; delete Promise.try; delete Math.sumPrecise;`, old);
  assert.strictEqual(vm.runInContext('typeof Iterator', old), 'undefined', '옛 브라우저 흉내가 안 됐다');
  vm.runInContext(poly, old);
  vm.runInContext(head, old);                     // pdf.js 6.3의 모듈 첫 줄 — 여기서 죽으면 PDF가 통째로 안 열린다
  const r = vm.runInContext(`({
    filt: new Set([3, 1, 2]).keys().filter(x => x > 1).toArray(),
    find: new Map([['a', 1], ['b', 2]]).keys().find(k => k === 'b'),
    some: new Map([['a', { n: 1 }]]).values().some(v => v.n === 1),
    join: new Map([['x', 'A'], ['y', 'B']]).values().join(''),
    map: [1, 2].values().map((v, i) => v * 10 + i).toArray(),
    each: (() => { let s = 0; [1, 2, 3].values().forEach(v => { s += v; }); return s; })(),
    every: [2, 4].values().every(v => v % 2 === 0),
    sum: Math.sumPrecise([0.5, 1.5, 2]),
    iterIsProto: Iterator.prototype === Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())),
  })`, old);
  assert.deepStrictEqual([...r.filt], [3, 2], 'Set.keys().filter().toArray() (pdf.js 텍스트 레이어)');
  assert.strictEqual(r.find, 'b', 'Map.keys().find() (pdf.js 범위 읽기)');
  assert.strictEqual(r.some, true, 'Map.values().some() (편집기 · 폼)');
  assert.strictEqual(r.join, 'AB', 'values().join() (XFA)');
  assert.deepStrictEqual([...r.map], [10, 21], 'map은 순번을 둘째 인자로 준다');
  assert.strictEqual(r.each, 6);
  assert.strictEqual(r.every, true);
  assert.strictEqual(r.sum, 4, 'Math.sumPrecise');
  assert.strictEqual(r.iterIsProto, true, 'Iterator.prototype이 내장 이터레이터들이 물려받는 그 객체가 아니다');
  const tried = await vm.runInContext(`Promise.try(() => { throw new Error('동기 오류'); }).then(() => 'ok', e => e.message)`, old);
  assert.strictEqual(tried, '동기 오류', 'Promise.try가 동기 오류를 거절로 바꾸지 않는다(워커 메시지 처리)');
  assert.strictEqual(await vm.runInContext(`Promise.try((a, b) => a + b, 2, 3)`, old), 5, 'Promise.try가 인자를 넘기지 않는다');

  // 이미 있는 브라우저(노드 그대로)에서는 아무것도 바꾸지 않는다 — 네이티브가 언제나 더 빠르다
  const now = vm.createContext({});
  const before = vm.runInContext('[Iterator, Iterator.prototype.map, Iterator.prototype.toArray, Promise.try, Math.sumPrecise]', now);
  vm.runInContext(poly, now);
  const after = vm.runInContext('[Iterator, Iterator.prototype.map, Iterator.prototype.toArray, Promise.try, Math.sumPrecise]', now);
  before.forEach((f, i) => { if (typeof f === 'function') assert.strictEqual(after[i], f, `네이티브를 덮었다(${i})`); });
  console.log('PASS  pdf.js 6.3 옛 브라우저 폴리필 15가지');
}

// ── 조건부로 뜨는 무거운 부품은 열 때만 받는다 (2026-09-24) ─────────────────────────────
// 미리보기 창(+PdfView) · 순모임 가이드 패널 · 선후관계 그래프 · 소모임 QR 창은 누르거나 자격이
// 있을 때만 뜨는데 첫 번들에 실려 있었다. **한 곳이라도 정적 import가 남으면 그 파일은 도로 첫
// 번들로 끌려 들어간다** — 그래서 모든 사용처를 본다. 가이드 패널은 React.lazy가 아니라 미리
// 받아 두고 딸린 섹션의 스켈레톤 한 덩이로 기다린다(Suspense 폴백이 두 번째 스켈레톤이 된다 —
// tests/groups '딸린 두 섹션의 스켈레톤은 하나다').
// 되돌리기 검사: attachments.jsx의 import를 정적으로 되돌리면 첫 단정이 깨진다.
{
  const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const all = ['modals/attachments.jsx', 'components/worshipDetail.jsx', 'components/groupsClub.jsx', 'components/clubDetail.jsx',
    'views/views.jsx', 'views/projectView.jsx', 'views/dashboardView.jsx', 'views/groupsView.jsx'];
  const lazyOf = { FilePreviewModal: 'FilePreviewModal.jsx', ClubQrModal: 'ClubQr.jsx', DepGraph: 'depgraph.jsx' };
  for (const p of all) {
    const s = src(p);
    for (const [name, file] of Object.entries(lazyOf)) {
      assert.ok(!new RegExp(`^import \\{[^}]*\\b${name}\\b[^}]*\\} from '[^']*${file.replace('.', '\\.')}';`, 'm').test(s),
        `${p}가 ${name}을 정적으로 import한다 — 첫 번들로 끌려 들어간다`);
    }
    assert.ok(!/^import [^;]*from '[^']*components\/sunGuide\.jsx';/m.test(s) && !/^import [^;]*from '\.\/sunGuide\.jsx';/m.test(s),
      `${p}가 가이드 패널을 정적으로 import한다`);
  }
  assert.ok(/const FilePreviewModal = lazy\(\(\) => import\('\.\.\/components\/FilePreviewModal\.jsx'\)/.test(src('modals/attachments.jsx')),
    '업무 첨부의 미리보기 창은 lazy');
  assert.ok(/const FilePreviewModal = lazy\(\(\) => import\('\.\/FilePreviewModal\.jsx'\)/.test(src('components/worshipDetail.jsx')),
    '송폼·큐시트의 미리보기 창은 lazy');
  assert.ok(/<Suspense fallback=\{null\}><ClubQrModal/.test(src('components/clubDetail.jsx')), 'QR 창은 lazy · 폴백 없음');
  assert.ok(/<Suspense fallback=\{null\}><DepGraph/.test(src('views/projectView.jsx')), '그래프는 lazy · 폴백 없음');
  const gv = src('views/groupsView.jsx');
  assert.ok(/import\('\.\.\/components\/sunGuide\.jsx'\)/.test(gv), '가이드 패널은 동적으로 받는다');
  assert.ok(/if \(!canViewGuide \|\| GuidePanel \|\| guideFailed\) return undefined;/.test(gv), '볼 자격이 있을 때만 받는다');
  assert.ok(/\{mineSettled && !guideWait \? \(/.test(gv), '받는 동안은 딸린 섹션 스켈레톤 한 덩이가 선다');
  console.log('PASS  무거운 부품은 열 때만 7가지');
}

// ── 주보 편집 줄의 열쇠 (utils.stableRowKeys · 2026-09-24) ─────────────────────────────
// 줄에 id가 없어 key={i}였다 — 옮기기·지우기에서 한 줄의 상태가 옆 줄로 넘어갔다. 열쇠는
// 저장하지 않는다(jsonb 모양 그대로). 되돌리기 검사: 함수가 자리 번호를 돌려주게 바꾸면
// 옮기기·지우기 단정이 깨지고, ②(같은 자리 이어 쓰기)를 빼면 고치기 단정이 깨진다.
{
  const U = await import(new URL('../src/utils.js', import.meta.url).href);
  let n = 0; const mint = () => `n${++n}`;
  const a = { role: '대표기도', name: '김' }, b = { role: '광고', name: '이' }, c = { role: '헌금', name: '박' };
  const k0 = U.stableRowKeys([], [], [a, b, c], mint);
  assert.deepStrictEqual(k0, ['n1', 'n2', 'n3'], '처음에는 줄마다 새 열쇠');
  assert.deepStrictEqual(U.stableRowKeys([a, b, c], k0, [b, a, c], mint), ['n2', 'n1', 'n3'], '옮기면 열쇠가 줄을 따라간다');
  assert.deepStrictEqual(U.stableRowKeys([a, b, c], k0, [a, c], mint), ['n1', 'n3'], '지우면 남은 줄의 열쇠가 그대로다');
  const b2 = { ...b, name: '이수' };
  assert.deepStrictEqual(U.stableRowKeys([a, b, c], k0, [a, b2, c], mint), ['n1', 'n2', 'n3'],
    '그 자리에서 고친 줄(새 객체)은 열쇠를 이어 쓴다 — 칠 때마다 칸이 새로 마운트되지 않게');
  const d = { role: '', name: '' };
  const kAdd = U.stableRowKeys([a, b, c], k0, [a, b, c, d], mint);
  assert.ok(kAdd.slice(0, 3).join() === 'n1,n2,n3' && !k0.includes(kAdd[3]), '더한 줄은 새 열쇠');
  const fresh = [{ ...a }, { ...b }, { ...c }];
  assert.deepStrictEqual(U.stableRowKeys([a, b, c], k0, fresh, mint), ['n1', 'n2', 'n3'], '통째로 다시 읽으면 자리대로 잇는다');
  const twice = U.stableRowKeys([a, b], ['x', 'y'], [a, a], mint);
  assert.ok(twice[0] === 'x' && twice[1] !== 'x' && new Set(twice).size === 2, '한 열쇠를 두 줄에 주지 않는다');
  console.log('PASS  주보 편집 줄 열쇠 7가지');
}

// ── 내 달력 구독 (0085 · services/calendarFeed.js · api/ics.js · 2026-09-28) ─────────────
// 프로젝트 달력에서 고른 업무 → 폰·구글 달력 구독 주소(`/cal/<feed>/<서명>.ics`). 화면과 서버가 같은 순수
// 모듈을 본다 — 설명 문장 · 날짜 글자 · 하루 종일 일정(끝은 다음 날) · 이스케이프·75옥텟 접기·CRLF ·
// 구글 cid 주소 · 기기 → 버튼 · 저장 줄 세우기(400ms 모음 · 하나씩 · 옛 응답 버림) · 서버 배선.
// 되돌리기 검사(2026-09-28): feedEvent의 `+ DAY`를 빼면 DTEND 단정이, api/ics.js의
// `onConflict: 'owner,project_id'`를 지우면 배선 단정이, createFeedSaver의 `if (busy) { again = true; return; }`를
// 걷으면 '보내는 중에는 하나만' 단정이 깨지는 것을 보고 되돌렸다.
{
  process.env.SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY || 'test-secret';
  const F = await import(new URL('../src/services/calendarFeed.js', import.meta.url).href);
  const { CONFIG } = await import(new URL('../src/config.js', import.meta.url).href);
  // 소속 한 줄 차례(사용자 결정 2026-10-19 · 목업 ⑤) — 대표 → 나머지 팀(TEAMS 차례) → 순 이름 순장/순원.
  // 되돌리기: teamLine의 rest 정렬이나 sunPart를 지우면 깨진다.
  const { teamLine } = await import(new URL('../src/config.js', import.meta.url).href);
  assert.deepStrictEqual(teamLine(['미디어팀', '순원', '웰컴팀'], { sun: '꼬순' }), ['미디어팀', '웰컴팀', '꼬순'], '명단: 대표 → 팀 → 그 해 순 자리');
  assert.deepStrictEqual(teamLine(['순원', '미디어팀', '웰컴팀', '찬양팀']), ['미디어팀', '웰컴팀', '찬양팀', '나무'], '대표가 없으면 첫 팀 · 나머지는 TEAMS 차례');
  assert.deepStrictEqual(teamLine(['웰컴팀', '찬양팀', '순장'], { primary: '찬양팀' }), ['찬양팀', '웰컴팀', '숲지기'], '계정 대표 팀이 앞');
  // 순 → 나무(2027 · 사용자 결정 2026-12-31) — 저장 값은 그대로, 찍을 때만 바뀐다. 되돌리기: sunWords.js teamName·sunText를 그대로 돌려주면 깨진다.
  assert.deepStrictEqual([teamLine(['순원', '찬양팀'], { sun: '수빈나무' }), teamLine(['순장'], { sun: '' })], [['찬양팀', '수빈나무'], []], '나무 이름 뒤에 나무를 겹쳐 쓰지 않는다');
  {
    const { sunText, teamName } = await import('../src/services/sunWords.js');
    assert.deepStrictEqual(['순장', '순원', '찬양팀'].map(teamName), ['숲지기', '나무', '찬양팀']);
    const olds = ['리더순장', '새 순의 순장', '순원 추가', '순을 만들지 못했어요', '2027년에 같은 이름의 순이 이미 있어요', '이미 그 순의 순원이에요', '순장으로', '먼저 이 순으로 순원 추가', '꼬순을 만들었어요', 'TT순의 자리', '선착순'];
    assert.deepStrictEqual(olds.map(s => sunText(s, 2027)), ['숲장', '새 나무의 숲지기', '구성원 추가', '나무를 만들지 못했어요', '2027년에 같은 이름의 나무가 이미 있어요', '이미 그 나무의 구성원이에요', '숲지기로', '먼저 이 나무로 구성원 추가', '꼬순을 만들었어요', 'TT순의 자리', '선착순']);
    assert.deepStrictEqual(olds.map(s => sunText(s, 2026)), olds, '2026년 기록은 옛 말 그대로');
  }
  assert.deepStrictEqual([teamLine(['순장'], { leadSun: true }), teamLine(['찬양팀', '순장'], { leadSun: false })], [['숲장'], ['찬양팀', '숲지기']], '올해 숲장은 숲지기가 아니라 숲장');
  assert.deepStrictEqual(teamLine([], { sun: '고구마순' }), ['고구마순'], '소속이 없어도 순 이름');

  // 설명 문장(목업 문구 그대로)
  assert.strictEqual(F.feedSentence([]), '내 달력에 넣을 업무를 골라 주세요.');
  assert.strictEqual(F.feedSentence(['임원 선출']), '임원 선출 업무가 내 달력에 일정으로 들어가요.');
  assert.strictEqual(F.feedSentence(['A', 'B']), 'A, B 업무가 내 달력에 일정으로 들어가요.');
  assert.strictEqual(F.feedSentence(['A', 'B', 'C']), 'A, B 업무 외 1건이 내 달력에 일정으로 들어가요.');
  assert.strictEqual(F.feedSentence(['A', 'B', 'C', 'D', 'E']), 'A, B 업무 외 3건이 내 달력에 일정으로 들어가요.');

  // 날짜 글자
  assert.strictEqual(F.feedDateLabel({ dueDate: '2026-10-11' }), '10월 11일');
  assert.strictEqual(F.feedDateLabel({ startDate: '2026-10-11', dueDate: '' }), '10월 11일', '시작일만 있으면 그 하루');
  assert.strictEqual(F.feedDateLabel({ startDate: '2026-10-04', dueDate: '2026-10-25' }), '10월 4일 ~ 25일');
  assert.strictEqual(F.feedDateLabel({ startDate: '2026-09-28', dueDate: '2026-10-03' }), '9월 28일 ~ 10월 3일', '달을 넘으면 달을 다시 적는다');
  assert.strictEqual(F.feedDateLabel({ startDate: '2026-10-25', dueDate: '2026-10-04' }), '10월 4일 ~ 25일', '거꾸로 적힌 기간은 뒤집는다(calendar spanOf)');
  assert.strictEqual(F.feedDateLabel({}), '');

  // 고를 수 있는 업무 · 처음 골라 둘 것
  const T = (id, title, status, startDate, dueDate, assignees = []) => ({ id, title, status, startDate, dueDate, assignees });
  const tasks = [T('c', '사역기획모임', '시작 전', '2026-10-04', '2026-10-25', ['노준석']), T('o', '순번표', '상시', '', '2026-12-31'),
    T('n', '마감 미정', '시작 전', '', ''), T('a', '임원진 선출', '보류 중', '', '2026-09-27'), T('b', '사역팀장 선출', '완료', '', '2026-10-11', ['노준석', '강꽃님'])];
  const pick = F.feedPickable(tasks);
  assert.deepStrictEqual(pick.map(t => t.id), ['a', 'c', 'b'], '상시·날짜 없는 업무는 빠지고 이른 날부터 · 완료는 남는다');
  assert.deepStrictEqual(F.feedDefaultPick(pick, '노준석'), ['c', 'b'], '처음에는 내가 담당자인 업무');
  assert.deepStrictEqual(F.feedDefaultPick(pick, '없는 사람'), [], '없으면 아무것도 고르지 않는다');

  // 상태 글자 — config.STATUS_DB를 뒤집은 것과 같다
  assert.deepStrictEqual(F.STATUS_KO, Object.fromEntries(Object.entries(CONFIG.STATUS_DB).map(([a, d]) => [d, a])));
  assert.ok(F.feedKeepRow({ status: 'done', due_date: '2026-10-11' }) && !F.feedKeepRow({ status: 'ongoing', due_date: '2026-10-11' })
    && !F.feedKeepRow({ status: 'todo', start_date: null, due_date: null }), '서버 거름: 상시·날짜 없음은 빠지고 완료는 남는다');

  // .ics
  const link = F.taskLink('https://church-workspace.vercel.app', 'p1', 'c1');
  assert.strictEqual(link, 'https://church-workspace.vercel.app/?p=p1&t=c1', '앱 딥링크(App.jsx ?p=&t=)');
  const long = '2027 더다붓 사역기획모임, 준비; 첫째\n둘째 — 아주 긴 제목이 이어져서 한 줄 칠십오 옥텟을 훌쩍 넘어가는 경우';
  const ev1 = F.feedEvent({ id: 'c1', title: long, status: '진행 중', startDate: '2026-10-04', dueDate: '2026-10-25', assignees: ['노준석', '강꽃님'] }, link);
  const ev2 = F.feedEvent({ id: 'c2', title: '임원 선출', status: '완료', startDate: '2026-10-11', dueDate: '', assignees: [] }, link);
  assert.strictEqual(ev1.end, '20261026', '끝은 다음 날(DTEND;VALUE=DATE는 그 날을 빼고 센다)');
  assert.strictEqual(ev2.start, '2026-10-11'); assert.strictEqual(ev2.end, '20261012', '시작일만 있으면 하루');
  assert.strictEqual(F.feedEvent({ id: 'x', title: 'x', status: '시작 전' }, link), null);
  const ics = F.buildFeedIcs({ calName: F.feedCalName('2027 사역기획'), events: [ev1, ev2], now: Date.UTC(2026, 8, 28, 3, 0) });
  assert.ok(ics.endsWith('\r\n') && !/[^\r]\n/.test(ics), '줄 끝은 모두 CRLF');
  for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, `75옥텟 이하: ${l}`);
  const lines = ics.replace(/\r\n /g, '').split('\r\n');   // 접은 줄을 편다
  assert.ok(lines.includes('X-WR-CALNAME:더다붓 · 2027 사역기획') && lines.includes('REFRESH-INTERVAL;VALUE=DURATION:PT1H')
    && lines.includes('X-PUBLISHED-TTL:PT1H'), '달력 이름 · 다시 읽는 간격');
  assert.deepStrictEqual(lines.filter(l => l.startsWith('UID:')), ['UID:card-c1@thedaboot', 'UID:card-c2@thedaboot'], 'UID는 업무 id — 고치면 같은 일정이 바뀐다');
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261004') && lines.includes('DTEND;VALUE=DATE:20261026')
    && lines.includes('DTSTART;VALUE=DATE:20261011') && lines.includes('DTEND;VALUE=DATE:20261012'), '하루 종일 일정');
  assert.ok(lines.includes('SUMMARY:2027 더다붓 사역기획모임\\, 준비\\; 첫째\\n둘째 — 아주 긴 제목이 이어져서 한 줄 칠십오 옥텟을 훌쩍 넘어가는 경우'), '쉼표·쌍반점·줄바꿈 이스케이프');
  const desc = lines.find(l => l.startsWith('DESCRIPTION:') && l.includes('임원 선출'));
  assert.strictEqual(desc, `DESCRIPTION:임원 선출 · 완료\\n더다붓 워크스페이스에서 열기\\n${link}`, '담당자가 없으면 그 줄을 뺀다');
  assert.ok(lines.some(l => l.startsWith('DESCRIPTION:') && l.includes('\\n담당자 노준석\\, 강꽃님\\n더다붓 워크스페이스에서 열기\\n')), '담당자 줄');
  assert.ok(lines.includes(`URL:${link}`) && lines.includes('DTSTAMP:20260928T030000Z'));

  // 주소 · 기기 → 버튼
  const urls = F.feedUrls('church-workspace.vercel.app', 'f1', 'S_ig-1');
  assert.deepStrictEqual(urls, { url: 'https://church-workspace.vercel.app/cal/f1/S_ig-1.ics', webcal: 'webcal://church-workspace.vercel.app/cal/f1/S_ig-1.ics' });
  assert.strictEqual(F.googleSubscribeUrl(urls.webcal), 'https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fchurch-workspace.vercel.app%2Fcal%2Ff1%2FS_ig-1.ics');
  const UA = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    android: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36',
    win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36',
  };
  const labels = (ua, touch = 0) => F.feedButtons(F.feedDevice(ua, touch)).map(b => b.label);
  assert.deepStrictEqual(labels(UA.iphone), ['아이폰 달력에 추가', '주소 복사']);
  assert.deepStrictEqual(labels(UA.ipad, 5), ['아이폰 달력에 추가', '주소 복사'], '아이패드는 Mac UA + 터치로 가른다');
  assert.deepStrictEqual(labels(UA.android), ['구글 캘린더에 추가', '주소 복사']);
  assert.deepStrictEqual(labels(UA.mac), ['구글 캘린더에 추가', 'Mac 캘린더에 추가', '주소 복사']);
  assert.deepStrictEqual(labels(UA.mac, 10), ['구글 캘린더에 추가', 'Mac 캘린더에 추가', '주소 복사'], 'Mac 크롬 UA는 터치 점이 있어도 Mac');
  assert.deepStrictEqual(labels(UA.win), ['구글 캘린더에 추가', '주소 복사']);
  assert.ok(F.feedButtons(F.feedDevice(UA.iphone))[0].primary && F.feedIsMobile(F.feedDevice(UA.android)) && !F.feedIsMobile(F.feedDevice(UA.mac)));
  assert.deepStrictEqual(F.feedHref('webcal', urls, false), { href: urls.webcal, how: 'location' });
  assert.deepStrictEqual(F.feedHref('google', urls, false), { href: F.googleSubscribeUrl(urls.webcal), how: 'window' });
  const kakao = F.feedDevice(`${UA.iphone} KAKAOTALK 10.8.0`);
  assert.ok(kakao.kakao && kakao.os === 'ios');
  assert.deepStrictEqual(F.feedHref('webcal', urls, true), { href: `kakaotalk://web/openExternal?url=${encodeURIComponent(urls.webcal)}`, how: 'location' }, '카카오 인앱은 기본 브라우저로 넘긴다');
  assert.strictEqual(F.feedHref('copy', urls), null); assert.strictEqual(F.feedHref('webcal', null), null);

  // 저장 줄 세우기 — 가짜 시계 · 손으로 끝내는 요청
  {
    let now = 0; const timers = [];
    const setTimer = (fn, ms) => { const t = { fn, at: now + ms, dead: false }; timers.push(t); return t; };
    const clearTimer = (t) => { if (t) t.dead = true; };
    const tick = async (ms) => { now += ms; for (const t of timers.filter(x => !x.dead && x.at <= now)) { t.dead = true; t.fn(); } await new Promise(r => setImmediate(r)); };
    const sent = []; const done = [];
    let release = [];
    const send = (cards) => { sent.push(cards); return new Promise(r => release.push(() => r({ url: `u${sent.length}`, cards }))); };
    const s = F.createFeedSaver(send, { delay: 400, setTimer, clearTimer, onDone: (out) => done.push(out.url) });
    s.set(['a']); await tick(100); s.set(['a', 'b']); await tick(100); s.set(['b']);
    await tick(399); assert.strictEqual(sent.length, 0, '400ms 안의 체크는 모은다');
    await tick(1); assert.deepStrictEqual(sent, [['b']], '마지막 것 하나만 보낸다');
    s.set(['b', 'c']); await tick(400); s.set(['c']); await tick(400);
    assert.strictEqual(sent.length, 1, '보내는 중에는 하나만 — 끝날 때까지 기다린다');
    assert.ok(s.pending);
    release.shift()(); await tick(0); await tick(0);
    assert.deepStrictEqual(sent, [['b'], ['c']], '끝나면 그사이 바뀐 것 중 마지막 것을 한 번 더');
    release.shift()(); await tick(0); await tick(0);
    assert.deepStrictEqual(done, ['u1', 'u2']); assert.ok(!s.pending);
    s.set(['d']); s.flush(); await tick(0);
    assert.deepStrictEqual(sent.at(-1), ['d'], 'flush는 기다리지 않고 보낸다(창 닫기·버튼)');
    release.shift()(); await tick(0);
    // 실패해도 다음 저장은 간다
    const s2 = F.createFeedSaver(() => Promise.reject(new Error('x')), { delay: 1, setTimer, clearTimer, onFail: () => done.push('fail') });
    s2.set(['z']); await tick(1); await tick(0);
    assert.strictEqual(done.at(-1), 'fail');
  }

  // 배선 — 재작성 · 크론 둘 · upsert 열쇠 · 승인 확인 · 서명 접두 · 광고 길 그대로
  const vj = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.ok(vj.rewrites.some(r => r.source === '/cal/:f/:file' && r.destination === '/api/ics?f=:f&sig=:file'), '/cal/ 재작성');
  assert.strictEqual(vj.crons.length, 2, '크론은 둘 그대로(Hobby)');
  assert.ok(!existsSync(new URL('../api/calendar.js', import.meta.url)) && !existsSync(new URL('../api/feed.js', import.meta.url)), '함수 파일을 늘리지 않는다');
  const icsSrc = readFileSync(new URL('../api/ics.js', import.meta.url), 'utf8');
  assert.ok(/\.upsert\(\{ owner, project_id: project, card_ids: kept[^}]*\}, \{ onConflict: 'owner,project_id' \}\)/.test(icsSrc), 'POST는 (owner, project_id) upsert');
  assert.ok(/const owner = await ownerOf\(supabase, user\.id\)/.test(icsSrc), '주인은 세션에서 정한다(몸통을 믿지 않는다)');
  assert.ok(/if \(!feed \|\| !\(await ownerApproved\(supabase, feed\.owner\)\)\) \{ gone\(res\); return; \}/.test(icsSrc)
    && /isApprovedProfile\(supabase, owner\)/.test(icsSrc) && /isAdminEmail\(supabase, data\?\.email\)/.test(icsSrc), 'GET은 매번 주인의 승인을 본다');
  assert.ok(/safeEqual\(sig, calSig\(f\)\)/.test(icsSrc) && /`cal:\$\{process\.env\.SUPABASE_SECRET_KEY/.test(icsSrc) && /`ics:\$\{process\.env\.SUPABASE_SECRET_KEY/.test(icsSrc),
    '구독 서명은 cal: 접두(광고 ics:와 다른 열쇠)');
  assert.ok(/'Cache-Control', 'private, max-age=300'/.test(icsSrc) && /picked\.has\(r\.id\) && !goneCard\(trashed, r\) && feedKeepRow\(r\)/.test(icsSrc), '캐시 5분 · 지금 남은 업무만(휴지통 것은 빠진다 · 0104)');
  assert.ok(/\.eq\('project_id', feed\.project_id\)/.test(icsSrc), '다른 프로젝트로 간 업무는 빠진다');
  assert.ok(/const a = argsOf\(body\);/.test(icsSrc) && /sign\(a\.s, a\.n, e\)/.test(icsSrc) && /\?s=\$\{a\.s\}&n=\$\{a\.n\}&e=\$\{e\}&sig=/.test(icsSrc), '광고 → 내 달력 길은 그대로');
  const { calSig } = await import(new URL('../api/ics.js', import.meta.url).href);
  const { createHmac } = await import('node:crypto');
  const id = '11111111-2222-3333-4444-555555555555';
  assert.strictEqual(calSig(id), calSig(id), '서명은 늘 같다(주소가 바뀌지 않는다)');
  assert.notStrictEqual(calSig(id), createHmac('sha256', `ics:${process.env.SUPABASE_SECRET_KEY}`).update(id).digest('base64url'));
  assert.ok(/^[A-Za-z0-9_-]+$/.test(calSig(id)), '서명은 주소에 그대로 싣는 글자');
  const mig = readFileSync(new URL('../supabase/migrations/0085_calendar_feeds.sql', import.meta.url), 'utf8');
  const migCode = mig.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.ok(/unique \(owner, project_id\)/.test(migCode) && /references public\.projects\(id\) on delete cascade/.test(migCode)
    && /for select using \(owner = public\.effective_uid\(\)\)/.test(migCode), '0085: 한 사람·한 프로젝트 한 줄 · 본인만 읽기');
  assert.ok(!/for (insert|update|delete|all)/.test(migCode) && !/publication/.test(migCode), '0085: 쓰기 정책 없음(서버만) · 실시간 밖');
  // 화면 — 프로젝트 달력에만 · 게스트에는 없다
  // 프로젝트 화면은 views/projectView.jsx · 전체 일정은 views/views.jsx(2026-10-07에 갈랐다)
  const viewsSrc = ['views', 'projectView'].map(n => readFileSync(new URL(`../src/views/${n}.jsx`, import.meta.url), 'utf8')).join('\n');
  assert.strictEqual((viewsSrc.match(/headerExtra=/g) || []).length, 1, '내 달력은 프로젝트 달력에만(전체 일정에는 없다)');
  assert.ok(/const feedButton = useMemo\(\(\) => \(cloudOn \? <MyCalendarButton/.test(viewsSrc), '게스트(cloudOn 아님)에는 세우지 않는다');
  const feedUi = readFileSync(new URL('../src/components/calendarFeed.jsx', import.meta.url), 'utf8');
  assert.ok(feedUi.includes('이 주소를 아는 사람도 동일하게 업무 제목과 마감일을 등록할 수 있어요.') && feedUi.includes('마감일을 바꾸면 내 달력에는 몇 시간 뒤에 반영돼요.')
    && feedUi.includes("failText('달력 주소를 만들지 못했어요', { human: '잠시 뒤 다시 눌러 주세요' })"), '고지 두 줄 · 실패 두 줄(목업 문구)');
  assert.ok(/transition-none dc-pop/.test(feedUi), '떠 있는 판은 transition-none(PITFALLS 17-b) · 등장은 .dc-pop(2026-10-15)');
  console.log('PASS  내 달력 구독(문장 · 날짜 · .ics · 기기별 버튼 · 저장 줄 세우기 · 서버 배선)');
}

// ── 행사 일정(시안 · mock/b2 · services/events.js) — 누가 추가하나 · 띠 자리 ──
// 되돌리기 검사: canEditEvents를 `() => true`로 바꾸면 첫 단정이, eventSpan의 뒤집기를 빼면 기간 단정이,
// eventCalItem의 dueDate를 s.start로 두면 대림절 띠 단정이 깨진다.
{
  const E = await import(new URL('../src/services/events.js', import.meta.url).href);
  assert.strictEqual(E.EVENT_EDITORS, 'leaders', '사용자 결정 2026-10-18 — 리더진 + 마스터');
  assert.strictEqual(E.canEditEvents({ isMaster: false, amLeader: false }), false, '순원은 추가·수정하지 못한다');
  assert.strictEqual(E.canEditEvents({ isMaster: false }), false, '리더 여부를 모르면(스토어 칸 없음) 닫힌 쪽');
  assert.strictEqual(E.canEditEvents({ isMaster: false, amLeader: true }), true, '리더');
  assert.strictEqual(E.canEditEvents({ isMaster: true, amLeader: false }), true, '마스터(게스트도 마스터)');
  assert.strictEqual(E.canEditEvents({ isMaster: false, amLeader: false }, 'everyone'), true, '규칙 한 줄로 모두에게 열린다');
  assert.deepStrictEqual(E.eventSpan({ start: '2026-12-30', end: '2026-12-28' }), { start: '2026-12-28', end: '2026-12-30' }, '거꾸로 적힌 기간은 뒤집는다');
  assert.deepStrictEqual(E.eventSpan({ start: '2026-11-07', end: '' }), { start: '2026-11-07', end: '2026-11-07' }, '종료일이 없으면 하루');
  assert.strictEqual(E.eventSpan({ start: '', end: '' }), null, '날짜가 없으면 달력에 얹지 않는다');
  assert.deepStrictEqual(E.EVENT_KINDS.map(k => k.label), ['예배', '행사', '수련회'], '종류는 예배 · 행사 · 수련회 차례(사용자 결정) — 절기는 없다');
  const list = [
    { id: 'a', title: '대림절', start: '2026-11-29', end: '2026-12-24', kind: 'event' },
    { id: 'b', title: '성탄 예배', start: '2026-12-25', end: '2026-12-25', kind: 'event' },
    { id: 'c', title: '날짜 없음', start: '', kind: 'event' },
  ];
  const items = E.eventCalItems(list);
  assert.deepStrictEqual(items.map(i => [i.id, i.startDate, i.dueDate]), [['a', '2026-11-29', '2026-12-24'], ['b', '2026-12-25', '2026-12-25']],
    '달력 띠는 업무 모양(startDate~dueDate)으로 — 여러 날 띠(대림절)가 시작일부터 종료일까지');
  assert.deepStrictEqual(E.eventsOn(list, '2026-12-10').map(e => e.id), ['a'], '기간 가운데 날에도 대림절이 선다');
  assert.deepStrictEqual(E.eventsOn(list, '2026-12-25').map(e => e.id), ['b'], '대림절은 24일까지');
  assert.strictEqual(E.eventRangeLabel(list[0]), '11월 29일 ~ 12월 24일');
  assert.strictEqual(E.normalizeEvent({ title: '  ', start: '2026-11-07' }), null, '제목이 비면 저장하지 않는다');
  const n = E.normalizeEvent({ title: ' 체육대회 ', start: '2026-11-07', end: '2026-11-01', kind: '없는 종류' });
  assert.ok(n.title === '체육대회' && n.end === '2026-11-07' && n.kind === 'event', '종료일이 앞이면 시작일로 · 모르는 종류는 행사');
  assert.strictEqual(E.normalizeEvent({ title: '대림절', start: '2026-11-29', kind: 'season' }).kind, 'event', '1차 시안의 절기는 행사로 읽힌다');
  assert.deepStrictEqual(E.normalizeEvent({ title: 'x', start: '2026-11-07', taskIds: ['t1', 't1', '', 't2'] }).taskIds, ['t1', 't2'], '관련 업무는 겹치지 않게');
  // 내 달력 — 보고 있는 달의 일정만 고르기 목록에 · 고른 것은 한 피드(다른 달 것도 남는다)
  assert.deepStrictEqual(E.monthEvents(list, 2026, 11).map(e => e.id), ['a', 'b'], '12월: 11월에 시작한 일정도 걸친다');
  assert.deepStrictEqual(E.monthEvents(list, 2026, 10).map(e => e.id), ['a'], '11월: 성탄 예배는 없다');
  assert.deepStrictEqual(E.monthEvents(list, 2027, 0), [], '1월: 비었다');
  assert.deepStrictEqual(E.togglePick(['a'], 'b'), ['a', 'b'], '고르면 더한다(다른 달 것은 그대로)');
  assert.deepStrictEqual(E.togglePick(['a', 'b'], 'a'), ['b'], '다시 누르면 푼다');
  assert.deepStrictEqual(E.livePicks(['a', 'gone', 'b'], list), ['a', 'b'], '지워진 일정은 피드에서 빠진다');
  assert.strictEqual(E.eventFeedSentence([]), '내 달력에 추가할 일정을 선택해 주세요.');
  assert.strictEqual(E.eventFeedSentence(['대림절 예배', '대림절 예배', '성탄 예배', '송구영신 예배']), '대림절 예배, 성탄 예배 외 1건이 내 달력에 추가돼요.', '같은 제목은 한 번만 부르고 나머지를 센다');
  assert.strictEqual(E.eventFeedSentence(['성탄 예배']), '성탄 예배 일정이 내 달력에 추가돼요.');
  // 시각(0116 · 목업 ① 2026-10-19) — 오전/오후 글자 · 시간 줄 · 다듬기(종료만 있음 · 같은 날 거꾸로) · 띠 앞 시각 · 내 달력 UTC 시각(KST −9)
  // 되돌리기: normalizeEvent의 endTime 거르기, eventCalItem의 barLabel, eventFeedEvent의 startAt을 지우면 깨진다.
  assert.deepStrictEqual(['11:00', '12:00', '00:30', '19:30'].map(E.koTime), ['오전 11:00', '오후 12:00', '오전 12:30', '오후 7:30']);
  assert.strictEqual(E.eventTimeLabel({ startTime: '11:00', endTime: '12:00' }), '오전 11:00~오후 12:00');
  assert.strictEqual(E.eventTimeLabel({ startTime: '', endTime: '12:00' }), '', '시작 시각이 없으면 하루 종일');
  const tn = E.normalizeEvent({ title: 'x', start: '2026-10-18', startTime: '11:00', endTime: '10:00' });
  assert.ok(tn.startTime === '11:00' && tn.endTime === '', '같은 날 거꾸로 된 종료 시각은 버린다');
  assert.strictEqual(E.normalizeEvent({ title: 'x', start: '2026-10-18', endTime: '10:00' }).endTime, '', '종료 시각만은 없다');
  assert.strictEqual(E.normalizeEvent({ title: 'x', start: '2026-10-18', end: '2026-10-19', startTime: '20:00', endTime: '09:00' }).endTime, '09:00', '이틀이면 종료가 앞 시각이어도 된다');
  assert.strictEqual(E.eventCalItem({ id: 'a', title: '리더 설거지', start: '2026-10-18', startTime: '11:00' }).barLabel, '11시 리더 설거지');
  assert.strictEqual(E.eventCalItem({ id: 'a', title: '저녁', start: '2026-10-18', startTime: '19:30' }).barLabel, '19시 30분 저녁');
  const fe = E.eventFeedEvent({ id: 'a', title: '리더 설거지', start: '2026-10-18', end: '2026-10-18', startTime: '11:00', endTime: '12:00' });
  assert.ok(fe.startAt === '20261018T020000Z' && fe.endAt === '20261018T030000Z', `KST → UTC: ${fe.startAt} ${fe.endAt}`);
  assert.strictEqual(E.eventFeedEvent({ id: 'a', title: 'x', start: '2026-10-18', startTime: '23:30' }).endAt, '20261018T153000Z', '종료 시각이 없으면 1시간');
  assert.ok(!('startAt' in E.eventFeedEvent({ id: 'a', title: 'x', start: '2026-10-18' })), '하루 종일은 그대로');
  {
    const CF = await import(new URL('../src/services/calendarFeed.js', import.meta.url).href);
    const ics = CF.buildFeedIcs({ calName: 'x', events: [fe] });
    assert.ok(ics.includes('DTSTART:20261018T020000Z') && ics.includes('DTEND:20261018T030000Z') && !ics.includes('VALUE=DATE'), '피드에 시각이 실린다');
  }
  // 화면 배선 — 추가 길(오른쪽 클릭·길게 누르기·+ 새 일정)은 canEdit일 때만
  const evUi = readFileSync(new URL('../src/components/events.jsx', import.meta.url), 'utf8');
  const viewsUi = readFileSync(new URL('../src/views/views.jsx', import.meta.url), 'utf8');
  assert.ok(evUi.includes('onDayAdd={canEdit ? openNew : null}') && /\{canEdit && \(\s*<button type="button" onClick=\{\(\) => openNew\(localDate/.test(evUi), '추가 길(날짜 · 새 일정)은 canEdit일 때만');
  assert.ok(/\{canEdit && \(\s*<button type="button" onClick=\{startEdit\}/.test(evUi) && /const startEdit = \(\) => \{ if \(canEdit/.test(evUi), '수정은 canEdit일 때만 · 아니면 읽기 상태뿐');
  assert.ok(!evUi.includes('data-event-add'), '고른 날 목록의 + 새 일정은 뺐다(2차)');
  assert.ok(viewsUi.includes('canEditEvents({ isMaster, amLeader })'), '전체 일정이 판정 한 곳을 쓴다');
  // 관련 업무 고르기(목업 ③ 2026-10-19) — 줄 목록 · 넷 넘으면 접기 · 찾기 판(네이티브 select 없음) · 판은 줄이 늘거나 찾기가 바뀌면 버튼에 다시 붙는다.
  // 되돌리기: FOLD_AT 접기나 place() 다시 붙이기를 지우거나 <select>로 돌리면 깨진다.
  const picker = evUi.slice(evUi.indexOf('function RelatedTasksPicker'), evUi.indexOf('// ── 내 달력 ──'));
  assert.ok(/value\.slice\(0, FOLD_AT\)/.test(picker) && /\+ \$\{value\.length - FOLD_AT\}개 더 보기/.test(picker), '관련 업무는 넷까지 · 나머지는 더 보기');
  assert.ok(!/<select/.test(picker) && /placeholder="업무 이름으로 찾기"/.test(picker) && /✓ 선택/.test(picker), '추가는 찾기 판(✓ 고름)');
  assert.ok(/place\(\); \}, \[value\.length, q\]\)/.test(picker), '판이 버튼을 따라 다시 선다');
  // 업무 창 '일정 추가' 줄(목업 ④ 3안 2026-10-19) — 채운 새 일정 · 이어지면 칩 · 고칠 수 없고 이어진 것도 없으면 없음 · 읽기 시각은 둘째 줄 통째로.
  // 되돌리기: TaskEventRow의 taskIds: [task.id]나 '!linked.length && !canEdit' 거르기, ViewWhen의 whitespace-nowrap을 지우면 깨진다.
  const row = evUi.slice(evUi.indexOf('export function TaskEventRow'), evUi.indexOf('// ── 일정 창: 읽기 상태'));
  assert.ok(/taskIds: \[task\.id\]/.test(row) && /if \(!linked\.length && !canEdit\) return null;/.test(row) && /'행사 일정' : '일정 추가'/.test(row), '일정 추가 줄 배선');
  assert.ok(/<TaskEventRow task=\{task\} \/>/.test(readFileSync(new URL('../src/modals/modals.jsx', import.meta.url), 'utf8')), '업무 창 보기 상태에 일정 추가 줄');
  assert.ok(/block whitespace-nowrap font-semibold" data-event-view-time/.test(evUi), '읽기 상태 시각은 한 줄 통째로');
  console.log('PASS  행사 일정 — 추가·수정 권한 · 종류 차례 · 기간 · 띠 자리 · 다듬기 · 관련 업무 · 내 달력 고르기 · 배선');
}

// ── 행사 일정 클라우드 저장 자리(services/eventStore.js · 0112) — 게스트 스위트가 못 타는 길 ──
// 먼저 그리고(새 행사는 uuid를 여기서 만든다) · 실패하면 그 행사만 되돌리고 onFail · 저장이 도는 동안 끝난 재조회가 먼저 그린 것을
// 덮지 않는다 · 내 달력 고른 것은 물어본 뒤에만 바뀌고 고른 것 전체를 보낸다 · 클라우드에서는 시연 생일이 없다.
// 되돌리기 검사: recompute에서 pending을 얹지 않으면 '재조회가 덮지 않는다'가, saveEvent catch의 pending.delete를 빼면
// '실패하면 새 행사가 빠진다'가, setEventPicks의 `if (!feed.picks) return;`을 빼면 '묻기 전에는 안 바뀐다'가 깨진다.
{
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { pathToFileURL, fileURLToPath } = await import('node:url');
  const real = (rel) => pathToFileURL(fileURLToPath(new URL(`../${rel}`, import.meta.url))).href;
  const src = readFileSync(new URL('../src/services/eventStore.js', import.meta.url), 'utf8')
    .replace("import { useEffect, useSyncExternalStore } from 'react';", 'const { useEffect, useSyncExternalStore } = globalThis.__ES.react;')
    .replace("import { supabase } from './supabaseClient.js';", 'const { supabase } = globalThis.__ES;')
    .replace("import { readCache, writeCache } from './cache.js';", 'const { readCache, writeCache } = globalThis.__ES.cache;')
    .replace("import { useLiveRefresh } from './liveV2.js';", 'const { useLiveRefresh } = globalThis.__ES.live;')
    .replace("import { listEvents, saveEventCloud, deleteEventCloud, eventCalendarFeed } from './cloud/events.js';",
      'const { listEvents, saveEventCloud, deleteEventCloud, eventCalendarFeed } = globalThis.__ES.cloud;')
    .replace("from './events.js'", `from '${real('src/services/events.js')}'`)
    .replace("from './calendarFeed.js'", `from '${real('src/services/calendarFeed.js')}'`);
  assert.ok(!/^import .* from '\.\//m.test(src), '가짜로 바꿔 끼울 import가 그대로다(eventStore의 import 줄이 바뀌었다)');
  const defer = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); return { p, res, rej }; };
  const calls = { save: [], del: [], feed: [] };
  let listRows = [];
  let saveNext = null, delNext = null, feedNext = null;
  let live = null;
  globalThis.__ES = {
    supabase: {},
    react: { useEffect: (fn) => { fn(); }, useSyncExternalStore: (sub, get) => get() },
    cache: { readCache: () => undefined, writeCache: () => {} },
    live: { useLiveRefresh: (kind, fn) => { live = { kind, fn }; } },
    cloud: {
      listEvents: async () => listRows.map(r => ({ ...r })),
      saveEventCloud: (ev) => { calls.save.push(ev); return saveNext.p; },
      deleteEventCloud: (id) => { calls.del.push(id); return delNext.p; },
      eventCalendarFeed: (ids) => { calls.feed.push(ids); return feedNext.p; },
    },
  };
  const dir = mkdtempSync(join(tmpdir(), 'lc-es-'));
  writeFileSync(join(dir, 'eventStore.mjs'), src);
  const S = await import(pathToFileURL(join(dir, 'eventStore.mjs')).href);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const quiet = console.error; console.error = () => {};   // 실패 길의 콘솔 기록은 일부러 낸 것
  const A = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: '가을 야유회', start: '2026-10-24', end: '2026-10-24', place: '', memo: '', kind: 'event', taskIds: [] };
  assert.strictEqual(S.guestBirthdays(), null, '클라우드에서는 시연 생일이 없다(명단을 읽는 동안 가짜 생일이 서지 않게)');
  listRows = [A];
  const fails = [];
  S.useEventsSync((e) => fails.push(['load', e]));
  await tick(); await tick();
  assert.deepStrictEqual(S.useEvents().map(e => e.title), ['가을 야유회'], '들어오면 한 번 읽는다');
  assert.strictEqual(live?.kind, 'events', "liveV2의 'events' 신호로 다시 읽는다");
  // ① 새 행사 — 먼저 그린다 · uuid · 저장 중 재조회가 덮지 않는다 · 실패하면 빠지고 onFail
  saveNext = defer();
  const made = S.saveEvent({ title: ' 체육대회 ', start: '2026-11-07', kind: 'event', taskIds: ['t1', 't1'] }, { onFail: (e) => fails.push(['save', e]) });
  assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(made.id), '새 행사의 id는 uuid(save_event가 그 id로 넣는다)');
  assert.deepStrictEqual(calls.save[0].taskIds, ['t1'], '다듬은 행을 보낸다');
  assert.deepStrictEqual(S.useEvents().map(e => e.title).sort(), ['가을 야유회', '체육대회'], '저장 전에 먼저 그린다');
  live.fn(); await tick(); await tick();
  assert.ok(S.useEvents().some(e => e.id === made.id), '저장이 도는 동안 끝난 재조회가 먼저 그린 것을 덮지 않는다');
  saveNext.rej(new Error('42501')); await tick(); await tick();
  assert.ok(!S.useEvents().some(e => e.id === made.id) && fails.some(f => f[0] === 'save'), '실패하면 새 행사가 빠지고 onFail');
  // ② 고치기 실패 — 이전 값으로
  saveNext = defer();
  S.saveEvent({ ...A, title: '봄 야유회' }, { onFail: () => {} });
  assert.strictEqual(S.useEvents().find(e => e.id === A.id).title, '봄 야유회', '고친 값을 먼저 그린다');
  saveNext.rej(new Error('x')); await tick(); await tick();
  assert.strictEqual(S.useEvents().find(e => e.id === A.id).title, '가을 야유회', '실패하면 이전 값으로');
  // ③ 고치기 성공 — 바탕에 들어간다
  saveNext = defer();
  S.saveEvent({ ...A, title: '봄 야유회' });
  saveNext.res({}); await tick(); await tick();
  assert.strictEqual(S.useEvents().find(e => e.id === A.id).title, '봄 야유회', '성공하면 그 값이 남는다');
  // ④ 지우기 — 먼저 빠지고 실패하면 돌아온다
  delNext = defer();
  S.deleteEvent(A.id, { onFail: (e) => fails.push(['del', e]) });
  assert.ok(!S.useEvents().some(e => e.id === A.id), '지우면 먼저 빠진다');
  delNext.rej(new Error('x')); await tick(); await tick();
  assert.ok(S.useEvents().some(e => e.id === A.id) && fails.some(f => f[0] === 'del'), '실패하면 돌아오고 onFail');
  // ⑤ 내 달력 — 묻기 전에는 체크가 안 바뀐다 · 물은 뒤 고른 것 전체를 보낸다
  assert.strictEqual(S.useEventPicks(), null, '아직 물어보지 않았다');
  S.setEventPicks([A.id]);
  assert.strictEqual(S.useEventPicks(), null, '묻기 전에는 안 바뀐다(체크가 막혀 있다)');
  assert.strictEqual(calls.feed.length, 0);
  feedNext = defer();
  const loading = S.loadEventFeed();
  assert.deepStrictEqual(calls.feed[0], undefined, '처음 묻기는 events 없이(저장된 것을 묻는다)');
  feedNext.res({ events: ['old-id'], url: 'https://x/cal/f/s.ics', webcal: 'webcal://x/cal/f/s.ics' }); await loading;
  assert.deepStrictEqual(S.useEventPicks(), ['old-id'], '저장된 것이 선다(다른 달에서 고른 것)');
  assert.strictEqual(S.useEventFeed().urls.url, 'https://x/cal/f/s.ics');
  feedNext = defer();
  S.setEventPicks(['old-id', A.id]);
  S.flushEventFeed(); await tick();
  assert.deepStrictEqual(calls.feed[1], ['old-id', A.id], '고른 것 전체를 보낸다(차이가 아니다)');
  feedNext.res({ events: ['old-id', A.id], url: 'https://x/cal/f/s.ics', webcal: 'webcal://x/cal/f/s.ics' }); await tick();
  delete globalThis.__ES;
  console.error = quiet;
  console.log('PASS  행사 일정 클라우드 저장 자리 — 먼저 그리기 · 실패하면 그 행사만 되돌림 · 재조회가 안 덮음 · 내 달력 묻고 전체 보내기 · 클라우드엔 시연 생일 없음');
}


// ── 내비 부품 한 벌(19차 묶음 D — layout.jsx를 navParts·mobileNav·searchBox·notificationBell로 갈랐다) ──
// 되돌리기 검사:
//   · searchBox.jsx SearchHint를 matchMedia 한 줄로 되돌리면 ①이 깨진다
//   · usePopover.js POP_MOTION에서 transition-none을 빼거나, 네 자리 중 하나를 손 껍데기(useDismiss)로 되돌리면 ②가 깨진다
//   · MarkdownEditor 멘션 목록의 transition-none을 빼면 ③(17-b 훑기)이 깨진다
//   · MobileTopBar를 자기 계산(applyTabOrder)으로 되돌리면 ④가 깨진다
{
  const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const NAV = ['components/layout.jsx', 'components/navParts.jsx', 'components/mobileNav.jsx', 'components/searchBox.jsx', 'components/notificationBell.jsx'];
  const nav = Object.fromEntries(NAV.map(p => [p.split('/')[1].replace('.jsx', ''), read(p)]));

  // ① 모션 최소화 판정 한 벌(hooks/useReducedMotion.js)
  const { prefersReducedMotion, REDUCED_MOTION_QUERY } = await import(new URL('../src/hooks/useReducedMotion.js', import.meta.url).href);
  const fakeWin = (on) => ({ matchMedia: (q) => ({ matches: on && q === '(prefers-reduced-motion: reduce)' }) });
  assert.strictEqual(REDUCED_MOTION_QUERY, '(prefers-reduced-motion: reduce)');
  assert.strictEqual(prefersReducedMotion(fakeWin(true)), true, '줄이라고 했으면 참');
  assert.strictEqual(prefersReducedMotion(fakeWin(false)), false, '아니면 거짓');
  assert.strictEqual(prefersReducedMotion({}), false, 'matchMedia가 없는 곳은 줄이라는 말이 없던 것으로 본다');
  assert.strictEqual(prefersReducedMotion(), false, '노드(window 없음)에서도 던지지 않는다');
  assert.ok(/const still = useReducedMotion\(\);/.test(nav.searchBox), '검색 안내 문구가 그 훅으로 멈춘다');
  for (const [k, s] of Object.entries({ ...nav, MarkdownEditor: read('components/MarkdownEditor.jsx') })) {
    assert.ok(!s.includes('prefers-reduced-motion'), `${k}에 matchMedia 판정이 다시 적혀 있지 않다`);
  }

  // ② 팝오버 껍데기 한 벌(hooks/usePopover.js) — 등장 모션은 훅이 붙인다(PITFALLS 17-b)
  const pop = read('hooks/usePopover.js');
  assert.ok(pop.includes("export const POP_MOTION = 'transition-none dc-pop';"), '훅의 모션에 transition-none이 있다 · 등장은 .dc-pop(2026-10-15)');
  // D9(2026-10-28)부터 브라우저 기본 팝오버(native)는 dc-pop-native를 붙인다 — 나머지는 그대로
  assert.ok(pop.includes("`${className} ${POP_MOTION}${leaving ? ' dc-out' : ''}`"), '판 클래스 끝에 그 모션을 붙인다(닫히는 동안 .dc-out)');
  assert.ok(/useDismiss\(open, \(\) => setOpen\(false\), \[rootRef, popRef\]\)/.test(pop), '포털로 나간 판도 바깥 누름의 안이다(17-d)');
  assert.ok(nav.layout.includes('usePopover(224, 200, { gap: 8, measure: true })') && nav.layout.includes('usePopover(224, 260)'), '프로필 메뉴 · 더보기');
  assert.ok(nav.navParts.includes('usePopover(footer ? 132 : 112, 40 + years.length * 34'), '연도 고르기(폰은 맨 아래 휴지통 줄만큼 넓고 길다 · 0104)');
  // 좁은 폰은 좌우 16px 거터 · 판의 실제 폭으로 가둔다(PITFALLS 49-f · 화면 잼은 tests/navsmoke)
  assert.ok(nav.notificationBell.includes('usePopover(320, 240, { portal: false, gap: 16, measure: true, native: true })'), '알림 종(앵커 곁에 그린다 · D9부터 브라우저 기본 팝오버)');
  for (const k of ['layout', 'navParts', 'notificationBell']) {
    assert.ok(!/useDismiss\(/.test(nav[k]), `${k}에 손으로 짠 팝오버 껍데기가 다시 생기지 않았다`);
  }

  // ③ 17-b 훑기 — 자리를 인라인 left/top(state)으로 잡는 fixed 판에 등장 모션(.dc-pop · 옛 animate-in)이 있으면 transition-none도 있어야 한다.
  //    내비 다섯 파일 + 본문 에디터(멘션 목록 · 링크 팝오버). fixed 다음에 오는 첫 className을 그 판의 것으로 본다.
  const scan = { ...nav, MarkdownEditor: read('components/MarkdownEditor.jsx') };
  let seen = 0;
  for (const [k, s] of Object.entries(scan)) {
    for (const m of s.matchAll(/position: 'fixed'/g)) {
      const cls = /className=(["`])([\s\S]*?)\1/.exec(s.slice(m.index, m.index + 600))?.[2] || '';
      if (!/animate-in|dc-pop/.test(cls)) continue;
      seen++;
      assert.ok(cls.includes('transition-none'), `${k}: 자리를 state로 잡는 떠 있는 판에 transition-none이 없다(PITFALLS 17-b) — ${cls.slice(0, 60)}`);
    }
  }
  // 3: 앞 칸 넛지 말풍선(navParts)이 내 탭 차례로 바뀌며 빠졌다(시안 2026-10-16)
  assert.ok(seen >= 3, `훑은 판이 너무 적다(${seen}) — 범위가 비었나`);

  // ④ 고른 해의 탭 계산 한 벌(navParts.useYearTabs) — 데스크톱·폰이 같은 것을 본다
  assert.ok(/export function useYearTabs\(activeMenu, \{ liftArchived = true \} = \{\}\)/.test(nav.navParts), 'useYearTabs가 있다');
  assert.ok(/\} = useYearTabs\(activeMenu\);/.test(nav.layout), '데스크톱 TopNav가 쓴다');
  assert.ok(/\} = useYearTabs\(activeMenu, \{ liftArchived: false \}\);/.test(nav.mobileNav), '폰 MobileTopBar가 쓴다(보관된 지금 프로젝트는 끌어올리지 않는다)');
  assert.strictEqual((nav.navParts.match(/applyTabOrder\(/g) || []).length, 2, '내 차례 세우기는 useYearTabs 한 자리(끌어올림 갈래 둘)');
  for (const k of ['layout', 'mobileNav']) {
    assert.ok(!/applyTabOrder\(|useTabYear\(/.test(nav[k]), `${k}에 탭 계산이 다시 적혀 있지 않다`);
  }
  // 옮긴 부품을 들이던 다른 화면의 import 줄은 그대로다(layout.jsx 재수출)
  assert.ok(/export \{ YearPicker \} from '\.\/navParts\.jsx';/.test(nav.layout) && /export \{ SearchHint \} from '\.\/searchBox\.jsx';/.test(nav.layout), '재수출');
  console.log('PASS  내비 부품 한 벌(모션 최소화 판정 · 팝오버 껍데기 · 17-b 훑기 · 고른 해의 탭)');
}

// ── UX 다듬기 β (2026-10-15) — 첫 페인트 로고 하나 ────────────────────────────────────────────
// 앱을 열면 빈 바탕 → 로고 → 앱으로 두 번 바뀌었다. 지금은 index.html의 #root 안에 CloudSplash와 같은 모양이 먼저 서고,
// 인증을 기다리는 동안도 CloudSplash다(App.jsx AuthGate). 바탕색·크기는 index.css·CloudSplash와 같은 값이어야 한다.
// 되돌리기: AuthGate의 `if (loading) return <CloudSplash />`를 빈 div로 돌리거나 index.html의 #root를 비우면 깨진다.
{
  const html = readSrc('index.html');
  const css = readSrc('src/index.css');
  const app = readSrc('src/App.jsx');
  const root = /<div id="root">([\s\S]*?)<\/div>\s*<script/.exec(html)?.[1] || '';
  assert.ok(/class="boot-splash"/.test(root), '#root 안에 첫 페인트 로고가 있다');
  // 2026-12-06: 그림 두 장 대신 **그려지는 로고**(벡터 한 장 · 글자색을 따라간다). 첫 화면 로고와 CloudSplash는 같은 글자여야 한다 —
  // 첫 화면 로고는 canvas다 — public/logo-draw.js가 그린다(번들 전에 떠야 해서 번들 밖 · 인라인 스크립트 없이).
  // 되돌리기: index.html의 canvas나 script 줄을 지우면, logo-draw.js의 되풀이(% T)·떼인 canvas 멈춤을 지우면, mask를 다시 넣으면 깨진다.
  {
    const draw = readSrc('public/logo-draw.js');
    assert.ok(/<div class="boot-splash"><canvas class="logo-draw"/.test(root) && html.includes('<script src="/logo-draw.js"></script>'), '첫 화면 로고 = canvas + /logo-draw.js');
    assert.ok(/T = 3200/.test(draw) && /\(now - start\) % T/.test(draw), '로딩 내내 되풀이한다(3.2초 한 바퀴 — 그리고 멈춰 있으면 안 된다)');
    assert.ok(/if \(!canvas\.isConnected\) return;/.test(draw) && /window\.__logoT0 = performance\.now\(\)/.test(draw), '떼인 canvas는 멈춘다 · 첫 화면이 시작 시각을 남긴다');
    assert.ok(/prefers-reduced-motion: reduce/.test(draw), '움직임을 줄인 기기에서는 그리지 않고 바로 선다');
    assert.ok(!/<mask|pathLength|stroke-dashoffset/.test(html) && !/<mask|pathLength/.test(app), '로딩 로고에 SVG mask·획 애니메이션을 쓰지 않는다(아이폰 사파리 — PITFALLS 55-g-a)');
  }
  const light = /:root\s*\{[\s\S]*?--app-canvas:\s*(#[0-9a-f]+)/i.exec(css)?.[1];
  const dark = /\[data-theme='dark'\]\s*\{[\s\S]*?--app-canvas:\s*(#[0-9a-f]+)/i.exec(css)?.[1];
  assert.ok(light && html.includes(`.boot-splash { height: 100vh; height: 100dvh; display: flex; align-items: center; justify-content: center; background: ${light}; }`), `라이트 바탕 = --app-canvas(${light})`);
  assert.ok(dark && html.includes(`[data-theme='dark'] .boot-splash { background: ${dark}; }`), `다크 바탕 = --app-canvas(${dark})`);
  const splash = /function CloudSplash\(\) \{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.ok(/h-dvh bg-canvas text-fg flex items-center justify-center/.test(splash) && /<canvas ref=\{ref\} className="logo-draw"/.test(splash),
    'CloudSplash는 h-dvh 가운데 · 같은 그려지는 로고(.logo-draw — 크기·모션은 index.html 한 곳)');
  assert.ok(html.includes('.logo-draw { display: block; height: 6rem; width: 6.862rem; }'), '첫 그림과 CloudSplash가 같은 크기(6rem)');
  const gate = /function AuthGate\(\) \{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.ok(/if \(loading\) return <CloudSplash \/>;/.test(gate), '인증을 기다리는 동안도 로고');
  assert.ok(!/<div className="h-dvh bg-canvas" \/>/.test(gate), 'AuthGate에 빈 바탕이 남지 않았다');
  // 되돌리기: CloudSplash의 window.__logoT0를 지우면 깨진다(화면이 바뀔 때마다 처음부터 다시 쓴다)
  assert.ok(/useEffect\(\(\) => window\.logoDraw\?\.\(ref\.current, window\.__logoT0\), \[\]\);/.test(splash), '다시 마운트돼도 지나온 만큼을 이어받는다 · 떠날 때 멈춘다');
  console.log('PASS  첫 페인트 로고 하나(index.html · AuthGate · 같은 바탕·크기·박자)');
}

// ── 참고 링크 이름 받기 (2026-10-15 · UX 다듬기 2차 C10 · PITFALLS 60-f) — services/linkTitle.js · api/link-title.js ─────────────
// ① 이름 짓기(못 받았을 때 '도메인 · 마지막 경로 한 토막' · 동작 토막·긴 id는 건너뜀) ② 페이지 제목(구글 꼬리 떼기 · 로그인 화면은 빈 값 · 엔티티)
// ③ SSRF 글자 판정(스킴·포트·계정·내부 이름·사설 IP 글자) ④ DNS 답 판정(사설·루프백·링크 로컬·메타데이터·IPv6·v4 매핑)
// ⑤ 핸들러를 노드에서 직접 — 승인만 가짜. localhost로 풀리는 이름·사설 IP 글자는 받으러 가지 않는다 · 유튜브는 oEmbed(가짜 fetch) 제목을 다듬어 준다
// 되돌리기: isPrivateAddress의 169.254 줄을 지우면 ④가, guardedLookup의 사설 IP 거르기를 지우면 ⑤의 '풀린 이름'이 깨진다.
{
  const L = await import(new URL('../src/services/linkTitle.js', import.meta.url).href);
  assert.strictEqual(L.domainOf('https://www.notion.site/abc'), 'notion.site');
  assert.strictEqual(L.fallbackTitle('https://ivp.kr'), 'ivp.kr', '경로가 없으면 도메인만');
  assert.strictEqual(L.fallbackTitle('https://example.org/files/%EC%A3%BC%EB%B3%B4-%EC%95%88%EB%82%B4.pdf'), 'example.org · 주보 안내.pdf', '마지막 토막(퍼센트 풀기 · - _ 는 띄어쓰기)');
  assert.strictEqual(L.fallbackTitle('https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd/edit'), 'docs.google.com · document', 'edit·긴 id·d는 건너뛴다');
  assert.strictEqual(L.fallbackTitle('https://docs.google.com/forms/d/e/1FAIpQLSdAbCdEfGhIjKlMnOpQrStUv/viewform'), 'docs.google.com · forms');
  assert.ok(L.isYoutube('https://youtu.be/sA-Qbfj2Zeg') && L.isYoutube('https://www.youtube.com/playlist?list=PL1') && !L.isYoutube('https://notyoutube.com/x'));
  assert.strictEqual(L.pageTitle('<html><head><title>대림절, 브레인스토밍 - Google Slides</title>', 'https://docs.google.com/presentation/d/x/edit'), '대림절, 브레인스토밍');
  assert.strictEqual(L.pageTitle('<title>2027 회장 추천 투표 - Google 설문지</title>', 'https://docs.google.com/forms/d/e/x/viewform'), '2027 회장 추천 투표');
  assert.strictEqual(L.pageTitle('<title>Google Docs: Sign-in</title>', 'https://docs.google.com/document/d/x/edit'), '', '로그인 화면 제목은 이름이 아니다');
  // 링크 카드 재료(목업 ⑦ 2026-10-19) — og 꼬리표 · 상대 그림 주소 풀기 · http(s) 그림만 · 구글 로그인 화면은 통째로 빈 값.
  // 되돌리기: pageMeta의 new URL(image, url)이나 로그인 화면 거르기를 지우면 깨진다.
  const pm = L.pageMeta('<title>마음이발소 대화카드</title><meta property="og:description" content="질문 카드"><meta content="/img/a.jpg" property="og:image"><meta property="og:site_name" content="폴앤마크">', 'https://paulnmark.com/24/?idx=46');
  assert.deepStrictEqual(pm, { title: '마음이발소 대화카드', description: '질문 카드', image: 'https://paulnmark.com/img/a.jpg', site: '폴앤마크' });
  assert.strictEqual(L.pageMeta('<title>x</title><meta property="og:image" content="javascript:alert(1)">', 'https://a.com/').image, '', 'http(s) 그림만');
  assert.deepStrictEqual(L.pageMeta('<title>Google Docs: Sign-in</title><meta name="description" content="로그인">', 'https://docs.google.com/document/d/x/edit'), { title: '', description: '', image: '', site: '' });
  {
    const rt = readFileSync(new URL('../src/components/RichText.jsx', import.meta.url), 'utf8');
    const api = readFileSync(new URL('../api/link-title.js', import.meta.url), 'utf8');
    assert.ok(/<LinkCards text=\{text\} \/><\/>/.test(rt) && /ytCards \? <LineCards text=\{value\} \/>/.test(rt) && /ytCards && linkCardTakesLine\(value\) \? null : renderInline/.test(rt), '주소만 있는 줄은 링크 카드가 그 줄을 대신한다');
    assert.ok(/if \(!BARE_URL\.test\(url\) \|\| youtubeVideoId\(url\)\) return false;/.test(rt), '글 속 주소 · 유튜브는 링크 카드가 아니다');
    assert.ok(/authedPost\('\/api\/link-title', \{ url, meta: true \}/.test(rt) && /if \(meta && !isYoutube\(url\)\)/.test(api), '카드 재료는 link-title meta 갈래(같은 SSRF 길)');
  }
  assert.strictEqual(L.pageTitle('<title>\n  A &amp; B &#8211; &#xD55C;  </title>', 'https://a.com/'), 'A & B – 한');
  assert.strictEqual(L.pageTitle('<meta property="og:title" content="오지 제목">', 'https://a.com/'), '오지 제목', '<title>이 없으면 og:title');
  const bad = ['file:///etc/passwd', 'ftp://a.com/x', 'http://user:pw@a.com/', 'http://a.com:8080/', 'http://localhost/', 'http://foo.localhost/', 'http://intranet/',
    'http://db.internal/', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data', 'http://192.168.0.1/', 'http://[::1]/', 'http://[fd00::1]/', 'http://0.0.0.0/'];
  for (const u of bad) assert.ok(L.linkUrlProblem(u), `받으러 가면 안 되는 주소: ${u}`);
  for (const u of ['https://www.youtube.com/watch?v=x', 'http://ivp.kr', 'https://8.8.8.8/', 'https://docs.google.com/document/d/x/edit']) assert.strictEqual(L.linkUrlProblem(u), null, u);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::a9fe:a9fe', 'not-an-ip']) {
    assert.ok(L.isPrivateAddress(ip), `안쪽 주소: ${ip}`);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2001:4860:4860::8888', '::ffff:8.8.8.8']) assert.ok(!L.isPrivateAddress(ip), `바깥 주소: ${ip}`);

  const src = readSrc('api/link-title.js').replace(/^import \{ readJson, requireApprovedUser \} from '\.\/_lib\.js';\r?$/m,
    "const requireApprovedUser = async () => ({ id: 'u1' }); const readJson = async (req) => req.body;");
  const dir = (await import('node:fs')).mkdtempSync((await import('node:path')).join((await import('node:os')).tmpdir(), 'lt-'));
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(`${dir}/api`); mkdirSync(`${dir}/src/services`, { recursive: true });
  writeFileSync(`${dir}/src/services/titleText.js`, readSrc('src/services/titleText.js'));
  writeFileSync(`${dir}/src/services/linkTitle.js`, readSrc('src/services/linkTitle.js'));
  const { default: handler, guardedLookup } = await loadSource('api/link-title.js', { src, dir: `${dir}/api`, as: 'link-title.mjs' });
  const call = async (url) => {
    const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    const ow = console.warn; console.warn = () => {};
    try { await handler({ method: 'POST', headers: {}, body: { url } }, res); } finally { console.warn = ow; }
    return res;
  };
  const r1 = await call('http://127.0.0.1/admin');
  assert.ok(r1.code === 400 && r1.body.title === '', '사설 IP 글자는 받으러 가지 않는다');
  const r2 = await call('http://localtest.me/');   // 공개 이름이지만 127.0.0.1로 풀린다
  assert.ok(r2.code === 200 && r2.body.title === '', `풀린 IP가 루프백이면 연결하지 않는다 ${JSON.stringify(r2)}`);
  const blocked = await new Promise((resolve) => guardedLookup('localhost', {}, (err) => resolve(err?.code)));
  assert.strictEqual(blocked, 'EBLOCKED', 'lookup이 루프백을 막는다');
  const realFetch = globalThis.fetch; let asked = '';
  globalThis.fetch = async (u) => { asked = String(u); return new Response(JSON.stringify({ title: '𝗪𝗼𝗿𝘀𝗵𝗶𝗽  찬양 콘티​' }), { status: 200 }); };
  try {
    const r3 = await call('https://www.youtube.com/playlist?list=PLabc');
    assert.ok(r3.code === 200 && r3.body.title === 'Worship 찬양 콘티', `유튜브 제목(다듬기) ${JSON.stringify(r3.body)}`);
    assert.ok(asked.startsWith('https://www.youtube.com/oembed?format=json&url=') && asked.includes(encodeURIComponent('list=PLabc')), '유튜브는 oEmbed로');
  } finally { globalThis.fetch = realFetch; }
  console.log('PASS  참고 링크 이름 — 이름 짓기 · 페이지 제목 · SSRF(글자·DNS) · 핸들러 46가지');
}
