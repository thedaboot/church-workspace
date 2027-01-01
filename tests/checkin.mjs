// checkin — 스티커·QR로 찍는 주일 출석 화면(checkin.html · src/checkinMain.jsx). 브라우저 스위트(게스트 서버).
// 서버(/api/checkin)는 가짜 fetch로 바꾼다 — 실DB에 쓰지 않는다. 서버 판정은 logcheck-checkin이 본다.
// 되돌리기 검사: ① takeVia가 주소의 ?tag=1을 지우지 않으면 '주소에서 지운다'가, ② 기억한 사람 자동 출석을 빼면 '찍기만 하면'이,
// ③ confirmNew 화면의 '최근에 왔어요'가 confirmNew를 안 보내면 '새가족 등록'이 깨진다.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const URL_BASE = process.argv[2] || 'http://localhost:4598';
const PORT = 9531;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prof = mkdtempSync(join(tmpdir(), 'cck-'));
const chrome = spawn((process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'), ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
async function tg() { for (let i = 0; i < 40; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(x => x.type === 'page'); if (p?.webSocketDebuggerUrl) return p; } catch {} await sleep(250); } throw new Error('fail'); }
const page = await tg(); const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const evs = []; const logs = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails?.exception?.description || 'exception');
  else if (m.method) evs.push(m); });
const send = (m, p = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const wait = async (m, to = 20000) => { const s = Date.now(); while (Date.now() - s < to) { const i = evs.findIndex(e => e.method === m); if (i >= 0) return evs.splice(i, 1)[0]; await sleep(50); } throw new Error(m); };
const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const results = []; const check = (n, p, d = '') => results.push(`${p ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`);

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
// 가짜 서버 — 받은 POST 몸통을 window.__posts에 쌓고, 시나리오(localStorage 'ck_test')대로 답한다
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__posts = [];
  const real = window.fetch;
  window.fetch = async (url, init = {}) => {
    if (!String(url).startsWith('/api/checkin')) return real(url, init);
    const sc = JSON.parse(localStorage.getItem('ck_test') || '{}');
    const reply = (j) => new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if ((init.method || 'GET') === 'GET') return reply({ state: sc.boot || 'open', date: '2026-11-29' });
    const body = JSON.parse(init.body); window.__posts.push(body);
    const done = { state: 'done', personId: body.personId || 'p-new', name: body.name || '노준석', date: '2026-11-29', at: '10:42', url: '#bulletin' };
    if (sc.flow === 'choose' && !body.personId) return reply({ state: 'choose', name: body.name, choices: [{ id: 'p-k1', sun: '콩순' }, { id: 'p-k2', sun: '선착순' }] });
    if (sc.flow === 'new' && !body.confirmNew) return reply({ state: 'confirmNew', name: body.name });
    if (sc.flow === 'already') return reply({ state: 'already', name: '노준석', url: '#bulletin' });
    return reply(done);
  };` });

const open = async (q, sc, mem) => {
  await send('Page.navigate', { url: URL_BASE + '/checkin.html' }); await wait('Page.loadEventFired');
  await ev(`localStorage.clear(); localStorage.setItem('ck_test', ${JSON.stringify(JSON.stringify(sc))}); ${mem ? `localStorage.setItem('daboot_checkin_v1', ${JSON.stringify(JSON.stringify(mem))});` : ''}`);
  await send('Page.navigate', { url: URL_BASE + '/checkin.html' + q }); await wait('Page.loadEventFired'); await sleep(900);
};
const text = () => ev(`document.querySelector('main')?.innerText || ''`);

// ① 스티커로 들어오고 폰이 사람을 기억하면 — 이름 입력 없이 바로 출석 · 주소의 ?tag=1은 지운다 · 들어온 길 tag
await open('?tag=1', {}, { device: 'device-test-0001', personId: 'p-nj', name: '노준석' });
{
  const t = await text(); const posts = await ev('window.__posts');
  check('찍기만 하면 바로 출석(기억한 사람)', t.includes('노준석 님, 출석했어요') && t.includes('11월 29일 주일 · 오전 10:42') && t.includes('잠시 뒤에 주보로 넘어가요'), t.slice(0, 120));
  check('들어온 길 tag · 기억한 사람 · 폰 표시', posts.length === 1 && posts[0].via === 'tag' && posts[0].personId === 'p-nj' && posts[0].device === 'device-test-0001', JSON.stringify(posts));
  check('주소에서 ?tag=1을 지운다', !(await ev('location.search')).includes('tag'), await ev('location.href'));
}

// ② 처음 — 이름 입력 → 동명이인 순 고르기 → 출석 · 들어온 길 qr · 기억한다
await open('?qr=1', { flow: 'choose' });
{
  const t0 = await text();
  check('첫 화면: 날짜 · 출석 · 이름 · 문구', t0.includes('11월 29일 주일 예배') && t0.includes('출석하기') && t0.includes('다음 주부터는 찍기만 하면 출석 완료 :)'), t0.slice(0, 160));
  await ev(`(() => { const i = document.querySelector('#checkin-name'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '김민준'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await ev(`document.querySelector('form[data-checkin] button[type=submit]').click()`); await sleep(400);
  const t1 = await text();
  check('같은 이름 둘이면 순으로 고른다', t1.includes('김민준 님, 어느 나무신가요?') && t1.includes('콩순') && t1.includes('선착순'), t1.slice(0, 120));
  await ev(`[...document.querySelectorAll('[data-checkin=choose] button')].find(b => b.textContent === '선착순').click()`); await sleep(400);
  const posts = await ev('window.__posts'); const mem = JSON.parse(await ev(`localStorage.getItem('daboot_checkin_v1')`));
  check('고른 사람으로 출석 · qr · 폰이 기억', posts.at(-1).personId === 'p-k2' && posts.at(-1).via === 'qr' && mem.personId === 'p-k2', JSON.stringify({ posts, mem }));
}

// ③ 명단에 없는 이름 — '최근에 오셨나요?' → '최근에 왔어요'가 confirmNew로 다시 보낸다
await open('', { flow: 'new' });
{
  await ev(`(() => { const i = document.querySelector('#checkin-name'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '홍길동'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await ev(`document.querySelector('form[data-checkin] button[type=submit]').click()`); await sleep(400);
  const t = await text();
  check('명단에 없으면 먼저 묻는다', t.includes('홍길동 님, 최근에 오셨나요?') && t.includes('최근에 오셨으면 새가족으로 등록하고 출석할게요.'), t.slice(0, 160));
  await ev(`[...document.querySelectorAll('[data-checkin=confirmNew] button')].find(b => b.textContent === '최근에 왔어요').click()`); await sleep(400);
  const posts = await ev('window.__posts');
  check('새가족 등록은 confirmNew로', posts.length === 2 && !posts[0].confirmNew && posts[1].confirmNew === true && posts[1].via === 'link', JSON.stringify(posts));
}

// ④ 시간 밖 · ⑤ 이 폰은 오늘 다른 사람이 출석
await open('?tag=1', { boot: 'closed' });
{ const t = await text(); check('시간 밖', t.includes('지금은 출석 시간이 아니에요') && t.includes('주일 예배 전에 출석할 수 있어요.') && (await ev('window.__posts')).length === 0, t.slice(0, 100)); }
await open('?tag=1', { flow: 'already' }, { device: 'device-test-0002', personId: 'p-k1', name: '김민준' });
{ const t = await text(); check('한 폰 한 사람', t.includes('노준석 님은 오늘 출석했어요') && t.includes('본인은 한 번만 출석할 수 있어요.') && t.includes('오늘 주보 확인'), t.slice(0, 120)); }

// 맨 아래 로고(글자 '더다붓'이 아니라 그림) — 되돌리기: 로고 img를 글자로 되돌리면 깨진다
{
  const logo = await ev(`(() => { const imgs = [...document.querySelectorAll('[data-checkin-logo] img')]; const shown = imgs.find(i => getComputedStyle(i).display !== 'none');
    return { n: imgs.length, alt: shown?.alt, ok: !!shown && shown.complete && shown.naturalWidth > 0 }; })()`);
  check('맨 아래는 로고 그림', logo.n === 2 && logo.alt === '더다붓' && logo.ok, JSON.stringify(logo));
}
check('콘솔 예외 없음', logs.length === 0, logs.join(' | ').slice(0, 300));
console.log(results.join('\n'));
chrome.kill();
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
