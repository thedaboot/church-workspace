import { MAX_UPLOAD_BYTES } from '../config.js';

// ============================================================================
// 첨부 미리보기 종류 판정 — 순수 함수(브라우저 없이 검사한다 — tests/logcheck.mjs).
// ----------------------------------------------------------------------------
// 그리는 쪽은 components/FilePreviewModal.jsx다. 종류마다 바이트를 어느 길로 받는지
// (로컬 파일 · /api/drive-file 중계 · 서명 URL)는 그쪽 주석에 있다.
// 예전에는 이 판정이 그 파일 안에 있어서 노드에서 import가 안 됐고(JSX·React),
// 검사가 소스 문자열 단정(tests/drivesync.mjs)으로만 남아 있었다.
// ============================================================================
const OFFICE_VIEWER = true; // false = 오피스 파일도 미리보기 없이 '열기'만

export const extOf = (name = '') => (String(name).split('.').pop() || '').toLowerCase();
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'];
// html·htm은 여기 없다 — 글자가 아니라 **문서**로 그린다(아래 HTML_EXT).
export const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'xml', 'yml', 'yaml', 'css', 'js', 'jsx', 'ts', 'tsx', 'py', 'sql', 'sh'];
// HTML 첨부는 sandbox iframe으로 그린다(2026-09-05). 허용은 allow-scripts 하나뿐이고
// allow-same-origin은 함께 주지 않는다 — 왜 그렇게 갈랐는지는 FilePreviewModal의
// kind === 'html' 자리에 적어 두었다. 예전에는 TEXT_EXT에 들어 있어서 소스가 <pre>로 떴다.
const HTML_EXT = ['html', 'htm'];
export const HWP_EXT = ['hwp', 'hwpx'];
export const OFFICE_EXT = ['doc', 'docx', 'ppt', 'pptx'];   // 앱이 못 그려서 구글 편집기 미리보기로 남는 것
// 우리 표로 직접 그리는 것. csv는 파싱이 몇 줄이라 같이 본다.
// **xlsm(매크로 엑셀)도 여기다**(첨부 실측 2026-10-02). 아래 COPY_TARGET과 스크립트(COPY_AS)는 xlsm에 시트 사본을
// 만드는데 이 목록에만 빠져 있어서, 사본을 만들어 놓고 미리보기는 드라이브 파일 뷰어로 떨어지고
// '펼쳐보기'·비밀번호도 안 섰다 — 아래 머리말이 경고하는 "사본은 있는데 안 열리는 파일" 그대로였다.
export const SHEET_EXT = ['xlsx', 'xlsm', 'xls', 'csv'];
// 스프레드시트도 **우리가 받아 주는 크기면 우리가 그린다.** 예전에는 8MB에서 갈랐는데,
// 파서가 시트를 끝까지 읽고 나서 500줄로 자르던 시절의 값이다 — 그때는 6.4MB짜리가
// 3.3초 동안 탭을 멎게 했다. 지금은 500줄을 채우면 거기서 멈춘다(xlsx.js) — 같은 파일이
// 0.36초다(실측 2026-08-28, 같은 실행에서 세 번씩). 그래서 상한을 첨부 상한에 묶는다.
// 예전에는 여기 15MB가 박혀 있어서, 25MB까지 받아 놓고 19MB PDF는 드라이브의 어두운
// 파일 뷰어로 떨어뜨렸다(사용자 신고 2026-08-28 — "드라이브에 올라갔는데 왜 이쁜 뷰로
// 안 보이지"). 상한을 첨부 상한(config.MAX_UPLOAD_BYTES)에 묶어 두면 그 어긋남이 다시 안 생긴다.
export const MAX_SHEET_BYTES = MAX_UPLOAD_BYTES;

const isHtml = (mime, ext) => mime === 'text/html' || HTML_EXT.includes(ext);

// ── 구글 변환 사본 (files.preview_file_id) ──────────────────────────────────
// 확장자 → 만들 사본의 종류. **표는 한 벌이다** — 만드는 쪽(services/cloud.js가 스크립트에
// 넘기는 값)과 여는 쪽(아래 주소)이 각자 목록을 들면, 새 확장자를 붙일 때 한쪽만
// 고쳐져서 "사본은 있는데 안 열리는 파일"이 생긴다. 낱말은 Apps Script가 쓰는 것과 같다.
const COPY_TARGET = {
  xlsx: 'spreadsheet', xlsm: 'spreadsheet', xls: 'spreadsheet', csv: 'spreadsheet',
  docx: 'document', doc: 'document',
  pptx: 'presentation', ppt: 'presentation',
};
export const previewCopyOf = (name) => COPY_TARGET[extOf(name)] || null;
// 편집 버튼 글자 — 사본의 종류 이름으로(사용자 요청 2026-10-02 · 시트는 시트, 문서는 문서). 모르면 문서.
const EDIT_LABEL = { spreadsheet: '구글 시트에서 편집', document: '구글 문서에서 편집', presentation: '구글 슬라이드에서 편집' };
export const copyEditLabel = (name) => EDIT_LABEL[previewCopyOf(name)] || EDIT_LABEL.document;

// 종류 → [주소의 종류 칸, 그 뒤]. 사본은 그 종류의 **네이티브 구글 파일**이므로 주소도
// 종류를 맞춰야 한다 — 문서 사본을 `spreadsheets/d/…`로 열면 아무것도 안 뜬다.
//  · 표: `preview?widget=true&rm=minimal` — widget=true가 **시트 탭**을 남긴다.
//        없으면 시트가 여럿인 파일에서 첫 장밖에 못 본다(utils.sheetPreviewUrl과 같은 주소).
//  · 문서: `preview?rm=minimal` — 종이 그대로, 구글 머리줄만 걷는다. 폭은 구글이 알아서 맞춘다.
//  · 슬라이드: **`embed`이고 `rm=minimal`이 없다.** `preview`는 드라이브식 머리줄을 남기고
//        슬라이드를 가운데에 작게 두는데, `embed`(구글이 '웹에 게시 → 퍼가기'로 내주는
//        그 주소)는 슬라이드가 틀을 꽉 채운다. 여기만 `rm=minimal`을 빼는 이유는
//        **화살표 때문**이다(사용자 요청 2026-09-09 — "ppt 미리보기는 화살표로 다음·이전
//        장표 갈 수 있게"): 구글이 아래에 그려 주는 `◀ 1 ▶` 줄이 `rm=minimal`에 같이
//        걷혔다. 빼고 나면 그 줄이 살아나 장표를 넘길 수 있다(변환 사본으로 실물 확인).
//        표·문서에는 넘길 것이 없어 그대로 `rm=minimal`이다.
//        `start=false`·`delayms=60000`은 열자마자 저 혼자 넘어가지 않게 막는 것이다
//        (기본값은 자동 재생이다 — 미리보기 창에서 슬라이드가 움직이면 읽을 수가 없다).
const COPY_VIEW = {
  spreadsheet: ['spreadsheets', 'preview?widget=true&rm=minimal'],
  document: ['document', 'preview?rm=minimal'],
  presentation: ['presentation', 'embed?start=false&loop=false&delayms=60000'],
};
// **표는 한 벌이다 — 폰이라고 다른 주소를 주지 않는다**(2026-09-18). 한때 폰에만
// `/preview`를 주는 두 번째 표(`COPY_VIEW_PHONE`)가 있었는데, 폰에서 죽는 것이
// `/embed`(발표 플레이어)만이 아니라 **구글 슬라이드 iframe 전부**였다 — `/preview`도
// 홈 화면 앱 웹뷰를 똑같이 죽였다(사용자 실기기). 그래서 갈래를 주소에서 걷고
// **화면 종류**에서 가른다(아래 previewKind의 'slide-card' · slideThumbUrl).

// 변환 사본을 **구글이 그린 화면**으로 볼 주소. 사본이 없으면 null이고, 부르는 쪽은
// 예전 길(우리 렌더러)로 떨어진다 — 옛 첨부·변환 실패·스크립트가 v8 미만인 경우다.
// **편집 주소(/edit)를 만들지 마세요** — 첨부는 '링크를 아는 사람은 보기'이고,
// 편집으로 열어 주는 것은 사용자가 판단해서 뺀 것이다(HANDOFF §7 마지막 줄).
export const previewCopyUrl = (row) => {
  const view = COPY_VIEW[COPY_TARGET[extOf(row?.name)]];
  return (row?.preview_file_id && view)
    ? `https://docs.google.com/${view[0]}/d/${row.preview_file_id}/${view[1]}`
    : null;
};

// 슬라이드 사본의 **첫 장 그림**. 구글이 드라이브 파일의 섬네일을 이미지 CDN(lh3)으로
// 로그인 없이 내준다(실측: 200 · image/png · 800×450). 폰에서 iframe 없이 한 장만
// 세우는 'slide-card' 갈래가 쓴다.
// services/cloud.js의 `driveImageUrl`·`driveImageFullUrl`과 **같은 결의 주소**인데
// 여기 따로 두는 이유는 이 파일이 **순수 모듈**이기 때문이다 — 노드 검사(logcheck ·
// drivesync)가 그대로 import하는데, cloud.js를 물면 supabaseClient가 딸려 와서 죽는다.
export const slideThumbUrl = (row, w = 1200) =>
  (row?.preview_file_id ? `https://lh3.googleusercontent.com/d/${row.preview_file_id}=w${w}` : null);

// 사본을 **고치는** 주소. `previewCopyUrl`(보기)과 일부러 나눠 둔다 — 첨부는 '링크를
// 아는 사람은 보기'이고 편집 주소를 그 함수가 만들어서는 안 된다(§7 · tests/drivesync가
// 단정한다). 이 함수는 **큐시트 한 갈래**만 쓴다(사용자 결정 2026-09-09 — 교역자·마스터).
//
// 주소만 /edit이어도 아무나 고치지는 못한다: 그 사본의 편집자는 드라이브에 등록된 구글
// 계정 둘뿐이고(Apps Script v10 `CUE_EDITORS`), 나머지는 이 주소로 열어도 구글이 읽기
// 화면을 준다. 즉 경계는 드라이브에 있고 이 함수는 자격자에게 편집 화면을 열어 주는 일만 한다.
//
// **`email`을 주면 `authuser=`가 붙는다**(사용자 결정 2026-09-10 · §6-34-h). 자격자인데도
// 읽기 화면이 뜨던 두 갈래 중 하나가 이것이었다 — 브라우저에 구글 계정이 여럿 로그인돼
// 있으면 구글은 **기본 계정**으로 문서를 열고, 그 계정이 편집자가 아니면 읽기 화면이다.
// `authuser=<이메일>`이 어느 계정으로 열지를 정한다(구글이 문서 주소에서 받는 인자다).
// 넘기는 값은 **앱에 로그인한 supabase 세션의 user.email**이다(components가 useAuth로 받는다).
// 나머지 한 갈래(iframe 안에서 서드파티 쿠키가 막혀 로그아웃 상태가 되는 것)는 이 인자로
// 못 고친다 — 그래서 화면이 '구글 문서에서 편집'(새 탭)을 언제나 함께 둔다.
//
// `minimal`은 구글 편집기의 도구 줄을 줄이는 `rm=minimal`이다. 앱 안 iframe은 폭이 좁아
// 켠 채로 두고, **새 탭에서는 끈다** — 거기서는 온전한 편집기가 맞다.
export const copyEditUrl = (row, { email = '', minimal = true } = {}) => {
  const target = COPY_TARGET[extOf(row?.name)];
  const seg = target === 'spreadsheet' ? 'spreadsheets' : target;
  if (!(row?.preview_file_id && seg)) return null;
  const q = [minimal ? 'rm=minimal' : '', email ? `authuser=${encodeURIComponent(email)}` : ''].filter(Boolean).join('&');
  return `https://docs.google.com/${seg}/d/${row.preview_file_id}/edit${q ? `?${q}` : ''}`;
};

// `mobile`은 화면 폭 갈래다(hooks/useIsMobile). 안 주면 지금까지와 같은 판정이다 —
// 슬라이드 사본 한 갈래만 달라진다('slide-card' · 아래 주석).
export function previewKind(row, { mobile = false } = {}) {
  const mime = row?.mime_type || '';
  const ext = extOf(row?.name);
  // 이미지는 드라이브 파일이어도 <img>로 직접 그린다 — 구글 이미지 CDN(lh3) 주소가
  // 고정이라 브라우저가 캐싱하고(서명 URL과 달리 두 번째부터는 요청이 안 나간다),
  // iframe 뷰어와 달리 사진 넘기기(이전/다음)가 된다.
  if (mime.startsWith('image/') || IMAGE_EXT.includes(ext)) return 'image';
  // 한글 파일은 어디에 있든 우리가 그린다(components/HwpView · 2026-12-08). 드라이브 미리보기는
  // 숨은 조판 부호를 글자로 찍었다. 그리기에 실패하면 FilePreviewModal이 예전 길로 돌린다.
  if (HWP_EXT.includes(ext)) return 'hwp';
  // 엑셀·csv는 **구글이 그린 화면**을 iframe으로 띄운다(2026-08-29). 예전에는 우리가
  // 직접 표를 그렸는데, 구글이 .xlsx를 사람이 열 때 게을리 변환하는 것이 문제였고
  // 지금은 올릴 때 변환 사본을 만들어 두므로 기다릴 것이 없다(files.preview_file_id).
  if (SHEET_EXT.includes(ext) && (row?.size_bytes ?? 0) <= MAX_SHEET_BYTES) return 'sheet';
  // 워드·PPT도 **변환 사본이 있으면 구글이 그린 화면**으로 띄운다(2026-09-08 사용자 요청 —
  // "이 pptx 뷰어나 docs도 그냥 실제 뷰로 볼 수 있게, 엑셀 미리보기 하는 것처럼").
  // 우리가 직접 그리기로 했던 이유(§6-29-y)는 구글이 **갓 올린 파일**에 오류를 내던 것
  // 하나뿐이었는데, 엑셀과 같은 방법으로 그 이유가 없어졌다 — 올릴 때 스크립트가
  // 네이티브 사본을 만들어 두므로 기다릴 것도, 우리 렌더러가 글자를 자를 일도 없다.
  // 사본이 없는 파일은 아래 그대로 우리 렌더러로 간다(옛 첨부·변환 실패·스크립트 v8 미만).
  //
  // **폰에서 슬라이드 사본만 iframe을 쓰지 않는다**(사용자 결정 2026-09-18 · §6-29-y-2).
  // 구글 슬라이드를 iframe으로 실으면 홈 화면 앱(PWA) 웹뷰가 **통째로 죽는다** —
  // `/embed`(발표 플레이어)도, 드라이브식 `/preview`도 마찬가지였다(사용자 실기기 3회).
  // 가른 방법: 같은 길로 가는 워드(`/preview`)·엑셀 iframe은 폰에서 멀쩡하고, 같은
  // 슬라이드 주소를 **앱 밖 사파리**에서 열면 멀쩡하다 — 구글 iframe 전체가 아니라
  // 슬라이드 하나다. 우리 렌더러(services/pptx.js)로 떨어뜨리는 길은 사용자가 거부했다
  // ("구글 화면으로" · 글자만 뽑아 그려 폰트가 깨진다 — HANDOFF §7).
  // 그래서 폰에서는 iframe 없이 **첫 장 그림(slideThumbUrl) + 새 탭**만 세운다.
  if (mobile && row?.preview_file_id && previewCopyOf(row?.name) === 'presentation') return 'slide-card';
  if (OFFICE_EXT.includes(ext) && row?.preview_file_id) return 'gdoc';
  if (row?.source === 'drive') {
    // 드라이브 파일도 형식별로 **가장 나은 뷰어**로 간다(사용자 요청) —
    //  · 오피스류(엑셀·워드·PPT·csv): 구글 전용 편집기 미리보기(driveSrc가 시간 게이트)
    //  · PDF·텍스트·HTML·영상·소리: 앱이 직접 그린다. 바이트는 /api/drive-file이 중계한다
    //    (브라우저→drive.google.com 은 CORS가 막는다). 첨부 상한이 25MB이고 중계도
    //    같은 값이라 통째로 받아도 된다 — 실측 19MB PDF가 드라이브에서 8-12초다.
    // 옛 형식(.doc·.ppt)만 구글 편집기 미리보기로 남는다 — 그건 OOXML(zip+XML)이
    // 아니라 옛 바이너리라 우리 파서가 읽을 수 없다. 스프레드시트가 어쩌다 여기로
    // 떨어지더라도 아래 'drive'(어두운 파일 뷰어) 대신 편집기 미리보기로 간다.
    if (ext === 'docx') return 'doc';
    if (ext === 'pptx') return 'slide';
    if (OFFICE_EXT.includes(ext) || SHEET_EXT.includes(ext)) return 'drive';
    if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
    // html은 text/* 보다 먼저 — 아니면 mime 'text/html'이 text로 떨어져 소스가 그대로 뜬다
    if (isHtml(mime, ext)) return 'html';
    if (mime.startsWith('text/') || TEXT_EXT.includes(ext)) return 'text';
    if (mime.startsWith('video/') || ['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
    if (mime.startsWith('audio/') || ['mp3', 'm4a', 'wav', 'ogg'].includes(ext)) return 'audio';
    return 'drive';
  }
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (isHtml(mime, ext)) return 'html';
  if (mime.startsWith('text/') || TEXT_EXT.includes(ext)) return 'text';
  // 올리는 중이어도 우리 파서는 고른 파일 그대로 읽는다 — 엑셀과 같다.
  if (ext === 'docx') return 'doc';
  if (ext === 'pptx') return 'slide';
  // 옛 형식은 오피스 뷰어뿐인데, 그건 **공개로 닿는 주소**를 넘겨야 그린다. 아직
  // 올리는 중인 파일은 주소가 없어 빈 iframe이 뜬다 — 정보와 내려받기가 정직하다.
  if (OFFICE_EXT.includes(ext) || SHEET_EXT.includes(ext)) return (OFFICE_VIEWER && row?.source !== 'local') ? 'office' : 'none';
  return 'none';
}
