// 주일 출석 스티커·포스터 QR 그리기 (docs/checkin/*.svg)
// 돌리기: node scripts/checkin-qr.mjs    주소를 바꿨으면 다시 돌려 SVG를 덮는다.
// 인쇄용 PNG(1280x1424)는 크롬으로 굽는다 — SVG가 정본이고 PNG는 노드 없이 바로 쓰라고 같이 둔 것이다:
//   chrome --headless=new --force-device-scale-factor=4 --window-size=320,356 //     --screenshot=docs/checkin/qr-sticker-tag.png docs/checkin/qr-sticker-tag.svg
//
// **종이는 언제나 희고 모듈은 언제나 진하다.** 어두운 종이에 밝은 모듈로 그리면 반전 코드가
// 되어 못 읽는 리더가 많다 — components/ClubQr.jsx 머리말과 같은 판단이라 색도 거기서 가져왔다.
// 모듈 색 #213183(--app-night)은 라이트·다크가 같은 값이라 테마와 무관하게 이 값으로 못 박는다.
//
// 오류 정정은 'M'(15%)이다. 인쇄해 벽에 붙이는 코드라 더 올리고 싶지만, H로 올리면 33 → 41모듈로
// 촘촘해져 작게 찍었을 때 오히려 불리하다(실측: L 29 · M 33 · Q 37 · H 41). 찢기거나 긁히면
// 다시 인쇄하는 편이 싸다.
import qrcode from 'qrcode-generator';
import { writeFileSync } from 'node:fs';

const PAPER = '#ffffff';        // 라이트 토큰 그대로(index.css :root)
const MODULE = '#213183';       // --app-night
const INK = '#1a1815';          // --app-ink
const MUTED = '#6c665c';        // --app-ink-muted
const LINE = '#dcd8d0';         // --app-line
const ACCENT = '#3f6fc4';       // --app-accent
// 구운 그림에는 우리 폰트(SUIT)가 따라오지 않는다 — 시스템 한글 폰트까지 적는다.
const FONT = "'SUIT Variable', -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
const QUIET = 4;                // 여백 모듈 — QR 규격 최소값. 좁히면 못 읽는 리더가 있다.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// 모듈 하나가 사각형 하나다. rect 수백 개 대신 path 하나로 모은다(ClubQr와 같은 방식).
function modulePath(url, box) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const cell = box / (n + QUIET * 2);
  const at = (i) => ((QUIET + i) * cell).toFixed(2);
  const s = cell.toFixed(2);
  let d = '';
  for (let r = 0; r < n; r += 1)
    for (let c = 0; c < n; c += 1)
      if (qr.isDark(r, c)) d += `M${at(c)} ${at(r)}h${s}v${s}h-${s}z`;
  return { d, n };
}

function card({ url, title, hint, W, QR, titleSize, hintSize }) {
  const { d, n } = modulePath(url, QR);
  const pad = (W - QR) / 2;
  const top = titleSize + (hint ? hintSize + 14 : 0) + 34;   // 글자줄이 차지하는 높이
  const H = top + QR + 20;
  const hintLine = hint
    ? `<text x="${W / 2}" y="${titleSize + 26 + hintSize}" text-anchor="middle" font-family="${FONT}" font-size="${hintSize}" fill="${MUTED}">${esc(hint)}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" rx="20" fill="${PAPER}"/>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="19.5" fill="none" stroke="${LINE}"/>
  <text x="${W / 2}" y="${titleSize + 14}" text-anchor="middle" font-family="${FONT}" font-size="${titleSize}" font-weight="700" fill="${INK}">${esc(title)}</text>
  ${hintLine}
  <g transform="translate(${pad} ${top})"><path d="${d}" fill="${MODULE}"/></g>
</svg>
`.replace(/\n\s*\n/g, '\n') + `<!-- ${n}모듈 · ${url} -->\n`;
}

const BASE = 'https://church-workspace.vercel.app/checkin';

// 스티커 옆 — NFC가 없거나 꺼진 폰이 찍는다. 작게 붙으므로 글자를 줄이고 QR을 키운다.
writeFileSync('docs/checkin/qr-sticker-tag.svg', card({
  url: `${BASE}?tag=1`,
  title: '4부 예배 출석', hint: '아이폰이 아니라면 아래 QR을 찍어주세요',
  W: 320, QR: 252, titleSize: 22, hintSize: 14,
}));


console.log('docs/checkin/qr-sticker-tag.svg 다시 그렸다');
