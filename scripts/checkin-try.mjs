// 주일 출석 화면을 손으로 눌러 보는 자리 — **실DB에 쓰지 않는다.**
// 돌리기: ① npx vite --mode guest --port 4598 --strictPort   ② node scripts/checkin-try.mjs
//         ③ 폰에서 http://<이 컴퓨터 IP>:4599  (같은 와이파이)
//
// 게스트 서버(--mode guest)에는 api/*.js가 안 붙는다(vite.config.js). 그래서 이 스크립트가
// 게스트 서버 앞에 서서 /api/checkin만 가로채 가짜로 답하고, 나머지는 그대로 넘긴다.
// 답하는 규칙은 tests/checkin.mjs의 가짜 서버와 같은 것을 손으로 고를 수 있게 한 것뿐이다.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';

// vite는 때에 따라 IPv6(::1)에만 붙는다 — 127.0.0.1로 못 박으면 502가 난다(2026-11-28 실측).
// 그래서 둘을 차례로 해 본다.
const GUESTS = ['http://localhost:4598', 'http://127.0.0.1:4598', 'http://[::1]:4598'];
const PORT = 4599;
const DATE = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

// 주보 출석 화면(로그인이 필요한 앱 쪽)을 보려면 가짜 명단이 있어야 한다.
// 명단을 여기에 또 적지 않고 **브라우저 검사가 쓰는 그 시드를 그대로 읽는다** — 한쪽만 고쳐져 어긋나지 않게.
// 그 시드에 '확인 전'(pending_via) 사람이 하나 심겨 있다(tests/worship.mjs).
function worshipSeed() {
  const L = readFileSync('tests/worship.mjs', 'utf8').split(/\r?\n/);
  const a = L.findIndex(l => l.startsWith('const pad = n =>'));
  const c = L.findIndex(l => l.startsWith('const seed = {'));
  const b = L.findIndex((l, i) => i > c && l.trim() === '};');
  if (a < 0 || c < 0 || b < 0) return null;
  // eslint-disable-next-line no-eval
  return eval(L.slice(a, b + 1).join('\u000a') + '; seed');
}

// 지금 고른 상황. 혼자 눌러 보는 자리라 서버에 하나만 둔다.
let sc = { boot: 'open', flow: 'done' };

const CASES = [
  ['open.done',      '보통 — 이름 치면 출석'],
  ['open.choose',    '동명이인 — 순을 고른다'],
  ['open.new',       '명단에 없는 이름 — 새가족으로 등록'],
  ['open.already',   '한 폰 한 사람 — 오늘 이미 찍었다'],
  ['closed.done',    '시간 밖 — 주일 12:30~17:30이 아니다'],
  ['noService.done', '그날 발행된 주일 주보가 없다'],
];

// 폰이 사람을 기억하면(localStorage) 스티커로 들어올 때 이름 입력을 건너뛴다.
// 첫 사람처럼 다시 해 보려면 그 기억을 지워야 한다 — 출석 화면과 같은 자리(origin)에서 지운다.
const forget = () => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>폰 기억 지우기</title><style>body{font:16px/1.6 system-ui,'Apple SD Gothic Neo',sans-serif;margin:0;padding:24px;background:#f6f5f2;color:#1a1815}
a{display:inline-block;margin-top:16px;color:#213183;font-weight:600}</style>
<script>try{localStorage.removeItem('daboot_checkin_v1')}catch(e){}</script>
<p><b>폰 기억을 지웠다.</b> 이제 처음 오는 사람처럼 이름부터 묻는다.</p><a href="/">상황 고르러 가기</a>`;

const menu = () => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>출석 화면 눌러 보기</title>
<style>body{font:16px/1.6 system-ui,'Apple SD Gothic Neo',sans-serif;margin:0;padding:24px;background:#f6f5f2;color:#1a1815}
h1{font-size:20px;margin:0 0 4px}p{color:#6c665c;font-size:14px;margin:0 0 20px}
a{display:block;padding:14px 16px;margin:8px 0;background:#fffdfc;border:1px solid #dcd8d0;border-radius:12px;text-decoration:none;color:#213183;font-weight:600}
a small{display:block;color:#6c665c;font-weight:400;font-size:13px}b{color:#3f6fc4}</style>
<h1>출석 화면 눌러 보기</h1><p>실제 출석부에는 아무것도 쓰지 않는다. 지금 고른 상황: <b>${sc.boot}.${sc.flow}</b></p>
${CASES.map(([k, t]) => `<a href="/__try/${k}">${t}<small>${k}</small></a>`).join('')}
<a href="/__worship" style="background:#e8eefa;border-color:#b2cbf1">주보 출석 화면 보기<small>'확인 전' 칩 — 예배 → 지난 주보 → 출석 체크</small></a>
<a href="/__forget" style="background:#e8eefa;border-color:#b2cbf1">폰 기억 지우기<small>이름부터 다시 묻게 한다</small></a>
<p style="margin-top:20px">이름은 아무거나 쳐도 된다. <b>김민준</b>은 동명이인, <b>노준석</b>은 이미 출석한 사람으로 답한다.</p>`;

const json = (res, obj) => { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;

  // 주보 출석 화면 — 가짜 명단을 심고 앱으로 보낸다(같은 자리라 localStorage가 이어진다)
  if (path === '/__worship') {
    const seed = worshipSeed();
    if (!seed) { res.writeHead(500, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<meta charset=utf-8>tests/worship.mjs에서 시드를 못 읽었다.'); }
    const me = { id: 'u2', name: '노준석', role: 'master' };
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><meta charset=utf-8><title>주보 출석 화면</title>
<script>
localStorage.setItem('church_worship_v1', JSON.stringify(Object.assign(${JSON.stringify(seed)}, { me: ${JSON.stringify(me)} })));
location.replace('/index.html');
</script>예배 화면으로 갑니다…`);
  }

  if (path === '/__forget') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(forget()); }

  if (path === '/' || path === '/__try') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(menu()); }

  // 상황 고르기 → 출석 화면으로 보낸다
  if (path.startsWith('/__try/')) {
    const [boot, flow] = path.slice(7).split('.');
    sc = { boot: boot || 'open', flow: flow || 'done' };
    res.writeHead(302, { location: '/checkin.html?tag=1' });
    return res.end();
  }

  if (path === '/api/checkin') {
    if (req.method !== 'POST') return json(res, { state: sc.boot, date: DATE });
    const raw = await new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
    const body = JSON.parse(raw || '{}');
    console.log('[가짜] POST', body);
    if (sc.boot !== 'open') return json(res, { state: sc.boot });
    const done = { state: 'done', personId: body.personId || 'p1', name: body.name || '노준석', date: DATE, at: '14:42', url: '/' };
    if (sc.flow === 'already') return json(res, { state: 'already', name: '노준석', url: '/' });
    if (sc.flow === 'choose' && !body.personId) return json(res, { state: 'choose', name: body.name, choices: [{ id: 'k1', sun: '콩순' }, { id: 'k2', sun: '선착순' }] });
    if (sc.flow === 'new' && !body.confirmNew) return json(res, { state: 'confirmNew', name: body.name });
    return json(res, done);
  }

  // 나머지는 게스트 서버 그대로 — 그 서버가 죽어 있으면 그렇게 말한다(빈 화면이 뜨면 뭐가 문제인지 모른다)
  try {
    let up = null;
    for (const base of GUESTS) {
      try { up = await fetch(base + req.url, { headers: { ...req.headers, host: 'localhost:4598' } }); break; } catch { /* 다음 주소 */ }
    }
    if (!up) throw new Error('게스트 서버 없음');
    const buf = Buffer.from(await up.arrayBuffer());
    const h = {};
    up.headers.forEach((v, k) => { if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(k)) h[k] = v; });
    res.writeHead(up.status, h);
    res.end(buf);
  } catch {
    res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<meta charset=utf-8>게스트 서버(4598)가 안 떠 있다 — <code>npx vite --mode guest --port 4598 --strictPort</code>를 먼저 돌리세요.');
  }
}).listen(PORT, '0.0.0.0', () => {
  // 가상 랜카드(WSL·Hyper-V·VPN)가 먼저 잡히는 일이 있어 전부 적는다 — 폰과 같은 와이파이인 것을 고른다.
  const ips = Object.entries(networkInterfaces())
    .flatMap(([name, addrs]) => (addrs || []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => [name, a.address]));
  console.log(`눌러 보기: http://localhost:${PORT}`);
  for (const [name, ip] of ips) console.log(`  폰에서는 http://${ip}:${PORT}   (${name})`);
});
