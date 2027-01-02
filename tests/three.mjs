// 1) 프로젝트명 수정  2) 모바일 가로줄이 세로로 안 흔들림  3) 모바일 컬럼 구분
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const URL_BASE = process.argv[2] || 'http://localhost:4174';
const OUT = import.meta.dirname;
const PORT = 9471;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results=[]; const check=(n,p,d='')=>results.push(`${p?'PASS':'FAIL'}  ${n}${d?' — '+d:''}`);

// ── 0) 구글 문서 임베드 · 화면 가림 비밀번호 (순수 — 브라우저 없이) ──────────
// 두 모듈 다 import가 없는 순수 ESM이라 노드가 그대로 읽는다(word.mjs 앞부분과 같은 방식).
// 여기서 만든 해시를 아래 브라우저 검사의 시드로 그대로 쓴다 — 검사가 앱과 같은 규칙으로
// 잠갔다는 뜻이라, 규칙이 어긋나면 '비밀번호가 맞지 않아요'로 드러난다.
const { docEmbedKind, docEmbedSrc, docEmbedId, docThumbUrl } = await import(new URL('../src/services/docEmbed.js', import.meta.url).href);
const { makeViewPw, verifyViewPw, isLocked } = await import(new URL('../src/services/viewPw.js', import.meta.url).href);

check('구글 문서·시트·슬라이드를 갈라 본다',
  docEmbedKind('https://docs.google.com/document/d/ABC/edit') === 'doc'
  && docEmbedKind('https://docs.google.com/spreadsheets/d/ABC/edit#gid=7') === 'sheet'
  && docEmbedKind('https://docs.google.com/presentation/d/ABC/edit') === 'slide');
check('그 밖의 주소는 null',
  docEmbedKind('https://example.com/quote') === null
  && docEmbedKind('https://drive.google.com/file/d/ABC/view') === null
  // 호스트 뒤에 바로 /가 와야 한다 — 남의 도메인이 앞부분만 흉내 내는 것을 막는다
  && docEmbedKind('https://docs.google.com.evil.example/document/d/ABC/edit') === null
  && docEmbedKind('') === null && docEmbedKind(null) === null);
check('http로 온 링크도 알아보고 https로 실어 보낸다',
  docEmbedKind('http://docs.google.com/document/d/ABC/edit') === 'doc'
  && docEmbedSrc('http://docs.google.com/document/d/ABC/edit').startsWith('https://'),
  docEmbedSrc('http://docs.google.com/document/d/ABC/edit'));
check('끝이 /edit이 되고 rm=minimal이 붙는다',
  docEmbedSrc('https://docs.google.com/document/d/ABC') === 'https://docs.google.com/document/d/ABC/edit?rm=minimal'
  && docEmbedSrc('https://docs.google.com/document/d/ABC/view') === 'https://docs.google.com/document/d/ABC/edit?rm=minimal',
  docEmbedSrc('https://docs.google.com/document/d/ABC/view'));
// #gid=를 잃으면 링크로 가리킨 탭이 아니라 첫 탭이 열린다. usp=도 그대로 둔다.
check('#gid=·usp=는 그대로 남는다',
  docEmbedSrc('https://docs.google.com/spreadsheets/d/ABC/edit?usp=sharing#gid=42')
    === 'https://docs.google.com/spreadsheets/d/ABC/edit?usp=sharing&rm=minimal#gid=42',
  docEmbedSrc('https://docs.google.com/spreadsheets/d/ABC/edit?usp=sharing#gid=42'));
// 웹에 게시한 사본(/d/e/…)은 편집할 수 있는 문서가 아니다 — 경로를 건드리면 없는 주소가 된다
check('게시된 사본(/d/e/)은 경로를 건드리지 않는다',
  docEmbedSrc('https://docs.google.com/spreadsheets/d/e/2PACX-1vLONG/pubhtml')
    === 'https://docs.google.com/spreadsheets/d/e/2PACX-1vLONG/pubhtml?rm=minimal',
  docEmbedSrc('https://docs.google.com/spreadsheets/d/e/2PACX-1vLONG/pubhtml'));
check('구글 문서가 아니면 주소를 그대로 돌려준다',
  docEmbedSrc('https://example.com/a?b=1') === 'https://example.com/a?b=1');

// ── 폰에서는 **보기 주소**다 (사용자 신고 2026-09-20 · §6-34-h-3) ──────────────
// 본문에 건 구글 링크를 폰에서 열면 첨부와 똑같이 '액세스 권한 필요'가 떴다 — 아이폰이
// iframe 안 구글 쿠키를 분할해서 계정 목록만 오고 문서를 열 자격은 오지 않는다. 같은
// 문서를 로그인 없이 받으면 `/preview`도 `/edit`도 200이다(실측) — 주소·공유 설정은
// 멀쩡하다. 보기 주소는 로그인을 아예 쓰지 않아 링크가 공유돼 있으면 그냥 뜬다.
// **되돌리기**(§3-5): docEmbed.js의 `if (mobile) { … }` 덩어리를 지우면 아래 셋이 깨진다.
check('폰에서 문서는 /preview로 연다',
  docEmbedSrc('https://docs.google.com/document/d/ABC/edit', { mobile: true })
    === 'https://docs.google.com/document/d/ABC/preview',
  docEmbedSrc('https://docs.google.com/document/d/ABC/edit', { mobile: true }));
const mobSheet = docEmbedSrc('https://docs.google.com/spreadsheets/d/ABC/edit?usp=sharing#gid=42', { mobile: true });
check('폰 시트도 /preview(widget·rm)이고 #gid=는 그대로 남는다',
  mobSheet.includes('/spreadsheets/d/ABC/preview') && /widget=true/.test(mobSheet)
  && /rm=minimal/.test(mobSheet) && mobSheet.endsWith('#gid=42'), mobSheet);
// authuser=가 폰에서는 거꾸로 막았다 — 그 계정으로 열 자격이 iframe 안까지 오지 않는다
check('폰에는 authuser를 붙이지 않는다(데스크톱에는 붙는다)',
  !/authuser/.test(docEmbedSrc('https://docs.google.com/document/d/ABC/edit', { email: 'a@b.com', mobile: true }))
  && /authuser=a%40b\.com/.test(docEmbedSrc('https://docs.google.com/document/d/ABC/edit', { email: 'a@b.com' })),
  docEmbedSrc('https://docs.google.com/document/d/ABC/edit', { email: 'a@b.com', mobile: true }));
// 폰 슬라이드는 iframe이 아니라 첫 장 그림 한 장이다 — 그 그림의 주소를 만드는 두 함수
check('파일 id를 뽑는다(게시본·남의 주소는 null)',
  docEmbedId('https://docs.google.com/presentation/d/ABC/edit?usp=sharing') === 'ABC'
  && docEmbedId('https://docs.google.com/document/d/e/2PACX-1vLONG/pubhtml') === null
  && docEmbedId('https://naver.com') === null,
  String(docEmbedId('https://docs.google.com/presentation/d/ABC/edit?usp=sharing')));
check('첫 장 그림은 로그인 없이 오는 lh3 주소다',
  docThumbUrl('https://docs.google.com/presentation/d/ABC/edit') === 'https://lh3.googleusercontent.com/d/ABC=w1200'
  && docThumbUrl('https://docs.google.com/document/d/e/2PACX-1vLONG/pubhtml') === null
  && docThumbUrl('https://naver.com') === null,
  String(docThumbUrl('https://docs.google.com/presentation/d/ABC/edit')));

const mk = await makeViewPw('1234');
check('비밀번호를 걸면 해시와 소금이 나온다',
  !!mk.view_pw && !!mk.view_pw_salt && mk.view_pw !== '1234' && mk.view_pw.length === 64, JSON.stringify(mk));
check('맞는 비밀번호만 통과한다',
  (await verifyViewPw(mk, '1234')) === true && (await verifyViewPw(mk, '12345')) === false
  && (await verifyViewPw(mk, '')) === false);
// 소금이 매번 다르다 — 같은 비밀번호끼리 해시가 같으면 하나가 새면 전부 새는 것과 같다
check('소금은 값마다 새로 만든다', (await makeViewPw('1234')).view_pw !== mk.view_pw);
const cleared = await makeViewPw('');
check('빈 비밀번호는 두 칸을 다 비운다(소금만 남기지 않는다)',
  cleared.view_pw === null && cleared.view_pw_salt === null, JSON.stringify(cleared));
check('잠기지 않은 것은 언제나 통과한다',
  isLocked(cleared) === false && isLocked(null) === false && isLocked(mk) === true
  && (await verifyViewPw(cleared, '아무거나')) === true);

// ── 구글 iframe은 어디서 열리든 같은 준비 화면을 쓴다 (2026-09-09 · 소스 단정) ──
// 갈래가 넷이다: 미리보기 창의 'sheet'·'gdoc'·'drive'·'office'와 첨부 목록의 '펼쳐보기'.
// 0055에서 'gdoc'만 스켈레톤을 받았고 나머지는 **빈 흰 칸**이 먼저 보였다 — 같은 구글
// 화면이 파일 종류에 따라 다르게 뜨는 셈이라 화면이 갈렸다. 브라우저로는 재현할 수
// 없어서(게스트에는 드라이브 첨부가 없다) 소스로 못 박는다.
// 되돌리기 검사: 'sheet' 가지의 PreparingFrame 줄을 지우면 아래 단정이 깨진다.
{
  const { readFileSync } = await import('node:fs');
  const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const preview = src('src/components/FilePreviewModal.jsx');
  const att = src('src/modals/attachments.jsx');
  // 가지 하나만 잘라 본다 — 넉넉히 자르면 옆 가지의 줄이 대신 잡혀서 단정이 헐거워진다
  const branch = (name) => {
    const start = preview.indexOf(`if (kind === '${name}')`);
    if (start < 0) return '';
    const next = preview.indexOf('if (kind ===', start + 10);
    return preview.slice(start, next > 0 ? next : preview.length);
  };
  const framed = ['sheet', 'gdoc', 'drive'].filter(k => {
    const b = branch(k) || (k === 'drive' ? preview.slice(preview.indexOf("if (kind === 'office' || kind === 'drive')")) : '');
    // 2026-09-13부터 그 준비 화면은 **시간이 지나면 나가는 길을 준다**(stalled·onOpen).
    // 셋이 같은 모양이어야 하는 것은 그대로다 — 인자까지 같은지를 본다.
    return /!frameReady && <PreparingFrame absolute stalled=\{timedOut\} onOpen=\{openExternal\} \/>/.test(b)
      && /FRAME_SETTLE/.test(b);
  });
  check('미리보기 창의 구글·오피스 iframe 셋 다 준비 화면이 있다',
    framed.length === 3, JSON.stringify(framed));
  // 걷을 때는 페이드다(§4.2) — 전환 없이 opacity만 갈아 끼우는 갈래가 하나라도 남으면
  // 그것만 툭 나타난다. 개수로 못 박지 않는다(가지가 늘 수 있다) — **옛 모양이 없는지**를 본다.
  const faded = preview.split('<iframe').filter(s => /frameReady \? 'opacity-100' : 'opacity-0'/.test(s.slice(0, 700))).length;
  check('준비 화면을 걷을 때는 페이드다',
    faded >= 3 && !/frameReady \? '' : 'opacity-0'/.test(preview), `페이드 ${faded}개`);
  // 첨부 목록의 '펼쳐보기'도 같은 값·같은 처리다(값이 갈리면 같은 표가 다른 속도로 뜬다)
  check("첨부 '펼쳐보기'도 같은 준비 화면을 쓴다",
    /const SHEET_SETTLE = 260;/.test(att) && /미리보기를 준비하고 있어요/.test(att)
    && /FRAME_SETTLE = 260;/.test(preview),
    `att ${/SHEET_SETTLE/.test(att)} / preview ${/FRAME_SETTLE = 260/.test(preview)}`);
  // 확장자 표는 한 벌이다 — 첨부가 목록을 따로 들면 새 확장자에서 한쪽만 고쳐진다
  check('첨부의 엑셀 판정이 previewKind의 표를 쓴다',
    /SHEET_EXT\.includes\(extOf\(name\)\)/.test(att) && !/\['xls', 'xlsx', 'csv'\]/.test(att),
    String(/SHEET_EXT\.includes/.test(att)));

  // ── 본문·참고 링크·큐시트가 함께 쓰는 창도 폰에서 갈린다 (2026-09-20 · §6-34-h-3) ──
  // 첨부(FilePreviewModal)만 고쳤더니 같은 함정이 이쪽에 남아 있었다 — 부품이 다르다.
  // 인증만 고치면 덱이 **실제로 그려지기 시작해** 폰 앱 웹뷰가 죽는다(§6-29-y-2) —
  // 그래서 폰 슬라이드는 iframe을 아예 만들지 않는다. 브라우저로는 못 본다(게스트에
  // 구글 링크가 없고 아이폰 쿠키 분할은 헤드리스에 없다) — 소스로 못 박는다.
  // **되돌리기**(§3-5): `mobile: isMobile`을 지우거나 폰 갈래를 iframe으로 되돌리면 깨진다.
  const embed = src('src/components/DocEmbed.jsx');
  const s0 = embed.indexOf('{slideCard ? (');
  const s1 = embed.indexOf(') : (', s0);
  const slideBranch = (s0 >= 0 && s1 > s0) ? embed.slice(s0, s1) : '';
  check('본문 링크 창도 폰에서는 보기 주소를 싣는다',
    /docEmbedSrc\(url, \{ email: useMyEmail\(\), mobile: isMobile \}\)/.test(embed),
    String(/mobile: isMobile/.test(embed)));
  check('폰 슬라이드 갈래에는 iframe이 없다(있으면 앱이 나간다)',
    !!slideBranch && !/<iframe/.test(slideBranch)
    && /docThumbUrl\(url\)/.test(embed) && /새 탭에서 열기/.test(slideBranch),
    `가지 ${slideBranch.length}자`);
}

const prof = mkdtempSync(join(tmpdir(), 'c3-'));
const chrome = spawn((process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'), ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
async function tg(){for(let i=0;i<40;i++){try{const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(x=>x.type==='page');if(p?.webSocketDebuggerUrl)return p;}catch{}await sleep(250);}throw new Error('fail');}
const page = await tg();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
ws.send(JSON.stringify({ id: 0, method: 'Browser.setDownloadBehavior', params: { behavior: 'deny' } }));   // 누른 내려받기(.ics·공유 이미지)가 사용자 다운로드 폴더에 쌓이지 않게(2026-10-22)
let id=0; const pend=new Map(); const evs=[]; const logs=[];
ws.addEventListener('message', e=>{const m=JSON.parse(e.data);
  if(m.id&&pend.has(m.id)){const{res,rej}=pend.get(m.id);pend.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result);}
  else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')logs.push(m.params.args.map(a=>a.value||a.description).join(' '));
  else if(m.method==='Runtime.exceptionThrown')logs.push('THROWN '+(m.params.exceptionDetails.exception?.description||''));
  else if(m.method)evs.push(m);});
const send=(m,p={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{res,rej});ws.send(JSON.stringify({id:i,method:m,params:p}));});
const wait=async(m,to=20000)=>{const s=Date.now();while(Date.now()-s<to){const i=evs.findIndex(e=>e.method===m);if(i>=0)return evs.splice(i,1)[0];await sleep(50);}throw new Error(m);};
const ev=async(e,a=false)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:a,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description);return r.result.value;};
const shot=async n=>{const{data}=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(OUT,n+'.png'),Buffer.from(data,'base64'));};

const task = (i, status) => ({ id:'t'+i, projectId:'p1', title:'업무 '+i, content:'', status,
  assignees:['노준석'], teams:['찬양팀'], startDate:'', dueDate:'2026-08-0'+(i+1), position:i, author:'노준석',
  createdAt:'2026-07-01T00:00:00Z', updatedAt:'2026-07-01T00:00:00Z', comments:[], activityLog:[], attachments:[] });
// 시작 전 2개, 진행 중 1개, 보류 중 0개(빈 컬럼 확인), 완료 1개
const st = {
  currentUser:{name:'노준석',team:'찬양팀'},
  projects:{byId:{
    p1:{id:'p1',title:'2026 하계 수련회',pinnedLinks:[]},
    p2:{id:'p2',title:'새신자 초청 주일',pinnedLinks:[]},
    p3:{id:'p3',title:'가을 전도 축제',pinnedLinks:[]},
    p4:{id:'p4',title:'성탄 칸타타',pinnedLinks:[]},
    p5:{id:'p5',title:'전교인 체육대회',pinnedLinks:[]},
  },allIds:['p1','p2','p3','p4','p5']},
  // 시작 전은 카드 목록이 세로로 스크롤될 만큼 넉넉히, 보류 중은 0개(빈 컬럼 확인용)
  tasks:(() => {
    const byId={}, allIds=[];
    for (let i=0;i<10;i++){ const t=task(i,'시작 전'); byId[t.id]=t; allIds.push(t.id); }
    [['t20','진행 중'],['t21','완료']].forEach(([id,s],k)=>{ const t=task(20+k,s); t.id=id; byId[id]=t; allIds.push(id); });
    return { byId, allIds };
  })(),
};
const START_COUNT = 10;

const MOB={width:390,height:844,deviceScaleFactor:2,mobile:true};
const DESK={width:1440,height:900,deviceScaleFactor:1,mobile:false};
await send('Page.enable'); await send('Runtime.enable');
const load = async (metrics, path='/?p=p1') => {
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await send('Emulation.setTouchEmulationEnabled',{enabled:!!metrics.mobile,maxTouchPoints:5});
  await send('Page.navigate',{url:URL_BASE}); await wait('Page.loadEventFired');
  await ev(`localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify(st))}); localStorage.setItem('theme','light')`);
  await send('Page.navigate',{url:URL_BASE+path}); await wait('Page.loadEventFired'); await sleep(1400);
};

// ── 1) 프로젝트명 수정 (데스크톱: 제목 클릭) ──
await load(DESK);
await ev(`document.querySelector('button[title="프로젝트 이름 수정"]').click()`);
await sleep(400);
const modal = await ev(`(() => {
  const h3=[...document.querySelectorAll('h3')].find(e=>/이름 수정/.test(e.textContent));
  const inp=document.querySelector('input[placeholder*="하계 수련회"]');
  return { open: !!h3, prefilled: inp?.value || null };
})()`);
check('데스크톱: 제목을 누르면 이름 수정 창', modal.open === true, JSON.stringify(modal));
check('현재 이름이 미리 채워져 있다', modal.prefilled === '2026 하계 수련회', String(modal.prefilled));
await ev(`(() => {
  const inp=document.querySelector('input[placeholder*="하계 수련회"]');
  const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  set.call(inp,'2026 여름 수련회'); inp.dispatchEvent(new Event('input',{bubbles:true}));
})()`);
await sleep(250);
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='저장').click()`);
await sleep(700);
const renamed = await ev(`(() => {
  const t=document.querySelector('button[title="프로젝트 이름 수정"] span')?.textContent.trim();
  const tab=[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='2026 여름 수련회');
  const st=JSON.parse(localStorage.getItem('church_app_v4')||'{}');
  return { title:t, inTab:tab, saved: st.projects?.byId?.p1?.title };
})()`);
check('제목이 바뀐다', renamed.title === '2026 여름 수련회', String(renamed.title));
check('상단 프로젝트 탭에도 반영', renamed.inTab === true);
check('저장소에도 반영(게스트=localStorage / 클라우드=projects.name)', renamed.saved === '2026 여름 수련회', String(renamed.saved));
const other = await ev(`(() => { const s=JSON.parse(localStorage.getItem('church_app_v4')||'{}');
  return { p2: s.projects?.byId?.p2?.title, taskCount: s.tasks?.allIds?.length, t0: s.tasks?.byId?.t0?.title }; })()`);
check('다른 프로젝트·업무는 그대로', other.p2 === '새신자 초청 주일' && other.taskCount === START_COUNT + 2 && other.t0 === '업무 0', JSON.stringify(other));

// ── 1-b) 참고 링크 추가 ──
// 팝오버가 createPortal로 body에 나가 있는데 바깥 클릭 판정이 앵커 span만 봐서,
// 팝오버 안을 누르는 것이 '바깥'으로 잡혔다. mousedown에서 팝오버가 닫히니 그 뒤의
// click은 사라진 '추가' 버튼에 닿지 않았다 → 링크가 한 건도 저장되지 않았다.
// **실제 마우스 이벤트로 눌러야 재현된다** — el.click()은 mousedown을 안 내보낸다.
const mouse = async (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
const clickAt = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await sleep(200); };
const center = (sel) => ev(`(() => {
  const e = document.querySelector(${JSON.stringify(sel)});
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})()`);
const linkPopOpen = () => ev(`!!document.querySelector('input[placeholder="https://..."]')`);
// 셀렉터를 못 찾으면 던지지 않고 false를 돌려준다 — 여기서 예외로 죽으면 러너가
// CRASH로만 찍고 어느 단정에서 어긋났는지 안 보인다(§4)
const typeInto = async (sel, text) => {
  const c = await center(sel);
  if (!c) return false;
  await clickAt(c.x, c.y);
  await send('Input.insertText', { text });
  await sleep(150);
  return true;
};

await load(DESK);
// 링크가 하나 붙으면 칩이 앞에 끼어들어 '+ 참고 링크' 버튼이 오른쪽으로 밀린다.
// 옛 좌표를 다시 누르면 방금 만든 외부 링크를 클릭해 버린다 → 매번 다시 찾는다.
const addBtnPos = () => ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '+ 참고 링크');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
})()`);
const openLinkPop = async () => { const p = await addBtnPos(); if (!p) return false; await clickAt(p.x, p.y); return true; };

check('프로젝트 화면에 + 참고 링크 버튼이 있다', !!(await addBtnPos()));
await openLinkPop();
check('누르면 링크 입력 팝오버가 열린다', (await linkPopOpen()) === true);

// 주소 칸이 먼저고 열자마자 커서가 간다(2026-10-15 시안 C10) · 이름은 뒤 '이름 (선택)'.
// 이름 칸은 눌러서 옮겨가야 한다 — 예전(이름이 먼저일 때)에는 이 클릭에서 팝오버가 닫혔다.
// 되돌리기: LinkAddPopover의 두 칸 순서를 바꾸면 첫 단정이 깨진다.
const order = await ev(`(() => { const ins = [...document.querySelectorAll('.dc-pop input')];
  return { labels: ins.map(i => i.getAttribute('aria-label')).join(','), ph: ins.map(i => i.placeholder), focus: document.activeElement?.getAttribute('aria-label') || null }; })()`);
check("참고 링크 칸: 주소가 먼저 · 열자마자 주소에 커서 · 이름은 '이름 (선택)'",
  order.labels === '주소,이름' && order.focus === '주소' && order.ph[1] === '이름 (선택)', JSON.stringify(order));
await send('Input.insertText', { text: 'example.com/quote' });
const typedUrl = await typeInto('input[aria-label="이름"]', '전세버스 견적서');
check('팝오버 안을 눌러도 닫히지 않는다', typedUrl === true && (await linkPopOpen()) === true, typedUrl ? '' : '이름 칸이 사라졌다');

const addLinkBtn = await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '추가');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), disabled: b.disabled };
})()`);
check("'추가' 버튼이 눌릴 수 있는 상태", !!addLinkBtn && addLinkBtn.disabled === false, JSON.stringify(addLinkBtn));
if (addLinkBtn) await clickAt(addLinkBtn.x, addLinkBtn.y);
await sleep(500);
const saved = await ev(`(() => {
  const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === '전세버스 견적서');
  const s = JSON.parse(localStorage.getItem('church_app_v4') || '{}');
  const stored = (s.projects?.byId?.p1?.pinnedLinks || []);
  return { onScreen: !!a, href: a?.getAttribute('href') || null, stored: stored.length, storedUrl: stored[0]?.url || null };
})()`);
check('참고 링크가 헤더에 나온다', saved.onScreen === true, JSON.stringify(saved));
check('http가 없으면 https://를 붙인다', saved.href === 'https://example.com/quote', String(saved.href));
check('저장소에도 들어간다(게스트=localStorage / 클라우드=resource_links)', saved.stored === 1, JSON.stringify(saved));

// Escape는 그대로 닫아야 한다
await openLinkPop();
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await sleep(300);
check('Escape로 닫힌다', (await linkPopOpen()) === false);

// 진짜 바깥을 누르면 닫혀야 한다. 제목 버튼은 이름 수정 창을 열어 버리므로
// 아무 것도 열지 않는 자리(메타 글자)를 고른다.
await openLinkPop();
const outside = await ev(`(() => {
  const s = [...document.querySelectorAll('span')].find(x => /건 · 완료/.test(x.textContent) && x.children.length === 0);
  if (!s) return null;
  const r = s.getBoundingClientRect();
  return { x: Math.round(r.left + 4), y: Math.round(r.top + r.height / 2) };
})()`);
if (outside) await clickAt(outside.x, outside.y);
check('팝오버 바깥을 누르면 닫힌다', !!outside && (await linkPopOpen()) === false, outside ? '' : '메타 글자를 못 찾았다');

// 아는 서비스면 이름 앞에 글자만 한 표시가 붙는다(linkIcons.jsx). 모르는 주소에는 안 붙는다.
await openLinkPop();
await send('Input.insertText', { text: 'https://www.youtube.com/watch?v=abc' });
await typeInto('input[aria-label="이름"]', '수련회 찬양 영상');
const addBtn2 = await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='추가');
  if(!b) return null; const r=b.getBoundingClientRect(); return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)}; })()`);
if (addBtn2) await clickAt(addBtn2.x, addBtn2.y);
await sleep(400);
const icons = await ev(`(() => {
  const pick = (t) => [...document.querySelectorAll('a')].find(a => a.textContent.trim() === t);
  const yt = pick('수련회 찬양 영상'), plain = pick('전세버스 견적서');
  if (!yt || !plain) return null;
  const svg = yt.querySelector('svg');
  return { ytHasIcon: !!svg,
           iconPx: svg ? Math.round(svg.getBoundingClientRect().width) : null,
           // 색을 쓰지 않는다 — 글자와 같은 색으로 흐른다
           iconFill: svg ? getComputedStyle(svg).fill : null,
           linkColor: getComputedStyle(yt).color,
           plainHasIcon: !!plain.querySelector('svg') };
})()`);
check('유튜브 링크에는 서비스 표시가 붙는다', icons?.ytHasIcon === true, JSON.stringify(icons));
check('표시 크기가 글자만 하다(9~14px)', icons?.iconPx >= 9 && icons?.iconPx <= 14, String(icons?.iconPx));
check('표시가 링크 글자색을 따른다(브랜드 색을 쓰지 않는다)', icons?.iconFill === icons?.linkColor, `${icons?.iconFill} vs ${icons?.linkColor}`);
check('모르는 주소에는 표시를 붙이지 않는다', icons?.plainHasIcon === false, JSON.stringify(icons));

// 공유·삭제는 링크가 미는 칸 **밖**에 있어야 한다. 예전에는 같은 칸 안에 있어서
// 링크가 늘 때마다 삭제가 화면 밖으로 밀려났다(밀어야 나오는 삭제 = §7 위반).
for (const w of [375, 414, 768]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 812, deviceScaleFactor: 1, mobile: w < 768 });
  await sleep(450);
  const acts = await ev(`(() => {
    const del = document.querySelector('button[title="프로젝트 삭제"]');
    if (!del) return null;
    const r = del.getBoundingClientRect();
    // 링크가 들어 있는 가로 스크롤 칸
    const scroller = [...document.querySelectorAll('div')]
      .find(d => typeof d.className === 'string' && /x-scroll-lock/.test(d.className) && d.querySelector('a'));
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '새 업무');
    const glyph = del.querySelector('svg');
    const head = del.closest('div[style*="border-bottom"]');
    const addBtn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '+ 참고 링크');
    const link1 = scroller ? scroller.querySelector('a') : null;
    // 실선은 아이콘과 한 덩이로 움직여야 하므로 테두리가 아니라 안쪽 요소다.
    // ConfirmPopover가 래퍼를 하나 더 만들어서 del에서 거슬러 올라가면 엉뚱한 span을 잡는다 —
    // 헤더에 하나뿐인 aria-hidden(실선)에서 시작해 그 부모를 묶음으로 본다.
    const div = head.querySelector('span[aria-hidden]');
    const acts = div ? div.parentElement : del.parentElement;
    const B = e => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, cy: (b.top + b.bottom) / 2 }; };
    // 아이콘은 여백까지가 버튼이고 lucide는 16px 박스 안에서 좌우 2px을 더 비운다.
    // 눈에 보이는 선은 **자획**이라 getBBox()로 잉크 상자를 재서 화면 좌표로 환산한다
    // (svg의 rect로 재면 어긋난 채로도 맞다고 나온다).
    const inkR = (() => {
      const box = glyph.getBoundingClientRect(), bb = glyph.getBBox();  // bb는 viewBox(24) 좌표
      return box.left + (bb.x + bb.width) * (box.width / 24);
    })();
    return {
      onScreen: r.right <= window.innerWidth + 1 && r.left >= 0 && r.width > 0,
      insideScroller: scroller ? scroller.contains(del) : null,
      addInsideScroller: scroller && addBtn ? scroller.contains(addBtn) : null,
      right: Math.round(r.right), vw: window.innerWidth,
      // 눈에 보이는 묶음 = 실선 왼쪽 ~ 휴지통 자획 오른쪽
      groupCx: div ? Math.round(((div.getBoundingClientRect().left + inkR) / 2) * 10) / 10 : null,
      inkRight: Math.round(inkR * 10) / 10,
      dividerLeft: div ? Math.round(div.getBoundingClientRect().left * 10) / 10 : null,
      shareGap: div ? Math.round((acts.querySelectorAll('button')[0].getBoundingClientRect().left
        - div.getBoundingClientRect().right) * 10) / 10 : null,
      btn: btn ? { l: btn.getBoundingClientRect().left, r: btn.getBoundingClientRect().right,
                   cx: Math.round(((btn.getBoundingClientRect().left + btn.getBoundingClientRect().right) / 2) * 10) / 10 } : null,
      // 헤더 아래 실선의 양 끝 — 위 요소들이 이 안에 있어야 한다
      lineLeft: head ? Math.round(head.getBoundingClientRect().left) : null,
      lineRight: head ? Math.round(head.getBoundingClientRect().right) : null,
      // 세로: 링크 글자와 아이콘의 가운데선이 같아야 한다(높이가 17px vs 24px로 다르다)
      linkCy: link1 ? Math.round(B(link1).cy * 10) / 10 : null,
      delCy: Math.round(B(del).cy * 10) / 10,
      metaLeft: Math.round(head.querySelector('span.tabular-nums').getBoundingClientRect().left),
      addLeft: addBtn ? Math.round(addBtn.getBoundingClientRect().left) : null,
    };
  })()`);
  check(`${w}px: 삭제가 화면 안에 있다`, acts?.onScreen === true, JSON.stringify(acts));
  check(`${w}px: 삭제가 링크 스크롤 칸 밖에 있다`, acts?.insideScroller === false, JSON.stringify(acts));
  // 모바일 아래 줄: 실선·공유·삭제는 **한 덩이**로 '새 업무' 버튼 칸의 가운데에 선다.
  // 아이콘 묶음이 버튼보다 좁아서 한쪽 선에 붙이면 반대쪽에 구멍이 생기고, 실선을 칸의
  // 테두리로 두면 실선만 왼쪽에 남아 아이콘과 떨어져 보인다(둘 다 지적받았다).
  if (w < 768) {
    check(`${w}px: 실선·공유·삭제 묶음이 '새 업무' 버튼 가운데에 선다`,
      acts && Math.abs(acts.groupCx - acts.btn.cx) <= 1, JSON.stringify(acts));
    check(`${w}px: 실선이 공유 아이콘에 붙어 있다`,
      acts && acts.shareGap > 0 && acts.shareGap <= 10, JSON.stringify(acts));
    check(`${w}px: 묶음이 '새 업무' 칸을 벗어나지 않는다`,
      acts && acts.dividerLeft >= acts.btn.l - 1 && acts.inkRight <= acts.btn.r + 1, JSON.stringify(acts));
    // 헤더 아래 실선 밖으로 삐져나오는 것이 없어야 한다(자획 기준)
    check(`${w}px: 헤더 실선 안에 정렬돼 있다`,
      acts && acts.inkRight <= acts.lineRight + 1 && acts.metaLeft === acts.lineLeft
        && acts.addLeft >= acts.lineLeft, JSON.stringify(acts));
    // 링크 글자(17px)와 아이콘 버튼(24px)은 높이가 달라서 칸을 위로 붙이면 가운데선이 어긋난다
    check(`${w}px: 링크 줄과 아이콘의 가운데선이 같다`,
      acts && acts.linkCy !== null && Math.abs(acts.linkCy - acts.delCy) <= 1, JSON.stringify(acts));
    // '+ 참고 링크'는 미는 칸 **밖**이라 링크가 늘어도 잘리지 않는다(잘린 점선은 깨진 것처럼
    // 보이고, 밀어야 나오는 버튼은 §8을 어긴다)
    check(`${w}px: '+ 참고 링크'가 미는 칸 밖에 있다`, acts?.addInsideScroller === false, JSON.stringify(acts));
  }
}

// ── 이름을 비우고 추가하면 이름을 지어 준다(2026-10-15 시안 C10 · PITFALLS 60-f) ──
// 클라우드는 /api/link-title이 제목을 받아 오고, 못 받으면(게스트는 늘) '도메인 · 마지막 경로 한 토막'. 받는 동안은 그 자리에
// 도메인이 옅게(faint) 한 칸 선다. 줄에는 종류 표시 + 이름만 — 주소 글자는 어디에도 안 선다. 지은 이름이 저장된다(다시 받지 않는다).
// 게스트는 받으러 가지 않아 옅은 칸이 한 프레임도 안 설 수 있다(같은 틱에 칩으로 바뀐다) — 섰다면 그 모양을 보고, 칸 모양은 소스로도 본다.
// 되돌리기: LinkAddPopover save의 `title || fallback` 갈래를 지우고 예전처럼 이름이 없으면 막으면(ready에 이름) 둘째 단정이 깨진다.
{
  const linksSrc = (await import('node:fs')).readFileSync(new URL('../src/components/links.jsx', import.meta.url), 'utf8');
  check('이름을 받는 동안의 칸 — data-link-naming · 500 muted(11px라 faint가 아니다 · D9) · 도메인(domainOf)만',
    /data-link-naming aria-busy="true"[\s\S]{0,120}font-medium text-fg-muted[\s\S]{0,200}\{domainOf\(n\.url\)\}/.test(linksSrc));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await ev(`(() => { window.__naming = []; window.__namingMo?.disconnect();
    window.__namingMo = new MutationObserver(() => { const g = document.querySelector('[data-link-naming]');
      if (g) window.__naming.push({ text: g.textContent.trim(), faint: g.classList.contains('text-fg-muted') }); });
    window.__namingMo.observe(document.body, { subtree: true, childList: true }); return true; })()`);
  await openLinkPop();
  await send('Input.insertText', { text: 'example.org/files/주보-안내.pdf' });
  const ready = await ev(`[...document.querySelectorAll('.dc-pop button')].find(b => b.textContent.trim() === '추가')?.disabled === false`);
  await ev(`[...document.querySelectorAll('.dc-pop button')].find(b => b.textContent.trim() === '추가')?.click()`);
  await sleep(600);
  const named = await ev(`(() => {
    const s = JSON.parse(localStorage.getItem('church_app_v4') || '{}');
    const links = s.projects?.byId?.p1?.pinnedLinks || [];
    const l = links.find(x => x.url === 'https://example.org/files/주보-안내.pdf');
    const a = [...document.querySelectorAll('a')].find(x => x.getAttribute('href') === 'https://example.org/files/주보-안내.pdf');
    const chips = [...document.querySelectorAll('[class*="group/link"] a')].map(x => x.textContent.trim());
    return { stored: l?.title || null, chip: a?.textContent.trim() || null, rawUrlShown: chips.some(t => t.includes('http') || t.includes('example.org/')), ghost: window.__naming, left: !!document.querySelector('[data-link-naming]') };
  })()`);
  await ev('window.__namingMo?.disconnect()');
  check('이름 칸은 비워도 추가할 수 있다', ready === true, String(ready));
  check("이름을 비우면 '도메인 · 마지막 경로 한 토막'으로 짓고 그 이름을 저장한다 · 받는 동안 도메인이 옅게 · 주소 글자는 안 선다",
    named.stored === 'example.org · 주보 안내.pdf' && named.chip === named.stored && !named.rawUrlShown
      && !named.left && (!named.ghost.length || (named.ghost[0].text === 'example.org' && named.ghost[0].faint)), JSON.stringify(named));
}

// 값 줄이 비어 보이지 않게 진척 바를 둔다(대시보드와 같은 부품)
const headBar = await ev(`(() => {
  const meta = [...document.querySelectorAll('span')].find(s => /건 · 완료/.test(s.textContent) && s.children.length === 0);
  if (!meta) return null;
  const row = meta.parentElement;
  const fill = row.querySelector('.dc-bar-fill');
  if (!fill) return { hasBar: false };
  const w = Math.round(fill.parentElement.getBoundingClientRect().width);
  return { hasBar: true, width: w, transform: getComputedStyle(fill).transform };
})()`);
check('값 줄에 진척 바가 있다', headBar?.hasBar === true && headBar.width > 20, JSON.stringify(headBar));

// 값 줄에서 양보할 수 있는 것은 글자뿐이다. 메타에 nowrap만 걸려 있으면 flex 항목의 최소 폭이
// 글자 폭으로 굳어서, 좁은 화면에 담당자 얼굴까지 서면 얼굴이 '새 업무' 버튼 밑으로 파고든다.
// 가장 긴 메타('103일 지남')를 밀어 넣고 그 줄이 넘치지 않는지 본다 — truncate를 지우면 실패한다.
await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 812, deviceScaleFactor: 1, mobile: true });
await sleep(450);
const squeeze = await ev(`(() => {
  const meta = [...document.querySelectorAll('span')].find(s => /건 · 완료/.test(s.textContent) && s.children.length === 0);
  if (!meta) return null;
  meta.textContent = '18건 · 완료 4건 · 103일 지남';
  const row = meta.parentElement;
  return { over: Math.round(row.scrollWidth - row.clientWidth), clip: getComputedStyle(meta).overflow };
})()`);
check('320px: 값 줄이 가장 긴 메타에도 넘치지 않는다(글자가 양보한다)',
  squeeze?.over === 0, JSON.stringify(squeeze));
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 812, deviceScaleFactor: 1, mobile: false });
await sleep(400);

// 이 프로젝트에 누가 붙어 있는지 — 값 줄 오른쪽 끝의 담당자 얼굴. 진척 바 **뒤**여야 한다
// (`완료 N건`과 바는 같은 사실이라 그 사이를 가르지 않는다). 세는 함수는 대시보드
// '청년별 남은 업무'와 같은 personLoad라서, 여기서는 자리와 개수만 본다.
const faces = await ev(`(() => {
  const meta = [...document.querySelectorAll('span')].find(s => /건 · 완료/.test(s.textContent) && s.children.length === 0);
  if (!meta) return null;
  const row = meta.parentElement;
  const fill = row.querySelector('.dc-bar-fill');
  // 아바타 = 값 줄 안의 원형 + 글자 한 자
  const av = [...row.querySelectorAll('span')].filter(s => /rounded-full/.test(s.className||'') && s.children.length === 0 && s.textContent.trim().length === 1);
  if (!av.length) return { count: 0 };
  const first = av[0].getBoundingClientRect();
  return {
    count: av.length, initials: av.map(s => s.textContent.trim()).join(''),
    afterBar: fill ? first.left >= fill.getBoundingClientRect().right : null,
    size: Math.round(first.width),
  };
})()`);
// 시드는 모든 업무를 '노준석'이 맡는다 → 얼굴 하나
check('값 줄에 담당자 얼굴이 있다', faces?.count === 1 && faces.initials === '노', JSON.stringify(faces));
check('담당자 얼굴이 진척 바 뒤에 온다', faces?.afterBar === true, JSON.stringify(faces));

// 링크가 붙은 뒤에도 '새 업무'가 메타 줄과 같은 줄에 남아야 한다.
// 예전에는 헤더에 flex-wrap이 걸려 있어서 링크 하나에 버튼이 아래로 떨어지고 혼자 한 줄을
// 차지했다(모바일에서 특히 어색했다 — 제목은 상단바에 있어 왼쪽에 메타 줄만 남는다).
// 리로드하지 않고 폭만 좁힌다 — 방금 넣은 링크를 그대로 두고 보려면 이 방법뿐이다
// (load()는 localStorage를 seed로 되돌린다). 앱은 matchMedia로 다시 그린다.
for (const w of [1440, 375]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 812, deviceScaleFactor: 1, mobile: w < 768 });
  await sleep(500);
  const row = await ev(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '새 업무');
    const meta = [...document.querySelectorAll('span')].find(s => /건 · 완료/.test(s.textContent) && s.children.length === 0);
    if (!btn || !meta) return null;
    const b = btn.getBoundingClientRect(), m = meta.getBoundingClientRect();
    return { sameRow: b.top < m.bottom && b.bottom > m.top, rightOfMeta: b.left >= m.left,
             btnTop: Math.round(b.top), metaTop: Math.round(m.top), onScreen: b.right <= window.innerWidth + 1 };
  })()`);
  check(`${w}px: 참고 링크가 있어도 '새 업무'가 메타 줄과 같은 줄에 있다`,
    row?.sameRow === true && row?.onScreen === true, JSON.stringify(row));
}

// ── 2) 모바일: 제목 눌러 수정 + 가로줄 스크롤 잠금 ──
await load(MOB);
const barBtn = await ev(`!!document.querySelector('button[title="프로젝트 이름 수정"]')`);
check('모바일: 상단바 제목이 수정 버튼', barBtn === true);
const lock = await ev(`(() => {
  const rows = [...document.querySelectorAll('div')].filter(d => /x-scroll-lock/.test(d.className||''));
  return rows.map(d => {
    const s = getComputedStyle(d);
    return { cls: (d.className.match(/(overflow-x-auto|scrollbar-hide)/g)||[]).join('+'),
             touch: s.touchAction, overscrollX: s.overscrollBehaviorX, scrollable: d.scrollWidth > d.clientWidth };
  });
})()`);
// 리디자인 후 모바일 팀 필터는 칩 줄이 아니라 한 줄 버튼이다. 가로 줄은 3개 —
// 프로젝트 탭 · 프로젝트 헤더의 메타 줄(참고 링크가 늘어나는 자리) · 상태 칩.
check('가로 전용 줄이 3개 있다(프로젝트 탭·메타 줄·상태 칩)', lock.length === 3, JSON.stringify(lock.length));
check('전부 touch-action: pan-x', lock.every(r => r.touch === 'pan-x'), JSON.stringify(lock.map(r=>r.touch)));
check('전부 overscroll-behavior-x: contain', lock.every(r => r.overscrollX === 'contain'), JSON.stringify(lock.map(r=>r.overscrollX)));
const boardScroller = await ev(`(() => {
  const el = [...document.querySelectorAll('div')].find(d => /overscroll-behavior-x:/.test(d.className||''));
  if (!el) return null;
  const s = getComputedStyle(el);
  const inner = el.querySelector('[class*=overflow-y-auto]');
  return { touch: s.touchAction, overscrollX: s.overscrollBehaviorX,
           innerTouch: inner ? getComputedStyle(inner).touchAction : null };
})()`);
// none = 부모로 넘김도, 자기 고무줄도 없음 ('완료' 오른쪽으로 밀리지 않게)
check('보드 가로 스크롤러는 overscroll만 잠근다', boardScroller?.overscrollX === 'none', JSON.stringify(boardScroller));
check('컬럼 안 카드 목록의 세로 스크롤은 살아 있다', boardScroller?.innerTouch === 'auto', JSON.stringify(boardScroller));

// 실제로 세로가 안 밀리는지: 세로 스크롤되는 카드 목록을 먼저 조금 내려두고,
// 프로젝트 탭 줄을 비스듬히(가로 위주로) 스와이프한 뒤 그 scrollTop이 그대로인지 본다
const prep = await ev(`(() => {
  const list = [...document.querySelectorAll('div')].find(d => /overflow-y-auto/.test(d.className||'') && d.scrollHeight > d.clientHeight + 20);
  if (!list) return { none: true };
  list.dataset.probe = 'cardlist';
  list.scrollTop = 40;
  const row = [...document.querySelectorAll('div')].find(d => /x-scroll-lock/.test(d.className||''));
  const b = row.getBoundingClientRect();
  row.dataset.probe = 'row';
  return { top: list.scrollTop, canScroll: true,
           x: Math.round(b.left + b.width/2), y: Math.round(b.top + b.height/2), scrollLeft: row.scrollLeft };
})()`);
check('세로 스크롤되는 카드 목록에서 검사한다', prep.canScroll === true && prep.top > 0, JSON.stringify(prep));
const pt = (x,y) => [{ x, y, radiusX: 12, radiusY: 12, force: 1, id: 1 }];
await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(prep.x,prep.y)});
for (let i=1;i<=12;i++) { await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(prep.x-i*16,prep.y-i*5)}); await sleep(16); }
await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await sleep(600);
const swiped = await ev(`(() => {
  const list = document.querySelector('[data-probe=cardlist]');
  const row = document.querySelector('[data-probe=row]');
  return { listTop: list?.scrollTop, rowLeft: Math.round(row?.scrollLeft || 0) };
})()`);
check('가로 스와이프가 카드 목록을 위아래로 밀지 않는다', swiped.listTop === prep.top, `${prep.top} → ${swiped.listTop}`);
check('그 대신 줄이 가로로 밀린다', swiped.rowLeft > prep.scrollLeft, `scrollLeft ${prep.scrollLeft} → ${swiped.rowLeft}`);

// ── 3) 모바일 컬럼 구분 ──
const cols = await ev(`(() => {
  const heads = [...document.querySelectorAll('h3')].filter(h => /^(시작 전|진행 중|보류 중|완료)/.test(h.textContent.trim()));
  const emptyMsg = [...document.querySelectorAll('p')].filter(p => /아직 업무가 없어요/.test(p.textContent)).length;
  const firstCol = heads[0]?.closest('[class*=snap-start]');
  const secondCol = heads[1]?.closest('[class*=snap-start]');
  return {
    headers: heads.map(h => h.textContent.replace(/\\s+/g,' ').trim()),
    emptyMsg,
    colGap: firstCol?.parentElement ? getComputedStyle(firstCol.parentElement).columnGap : null,
    colMinWidth: firstCol ? getComputedStyle(firstCol).minWidth : null,
    headerRow: heads[0]?.parentElement?.textContent?.trim() || null,
    headerFontSize: heads[0] ? getComputedStyle(heads[0]).fontSize : null,
  };
})()`);
check('모바일에도 컬럼 제목 4개가 보인다', cols.headers.length === 4, JSON.stringify(cols.headers));
// span이 붙어 있어 textContent에는 공백이 없다(화면에서는 gap으로 벌어짐)
// 리디자인 후 건수는 제목(h3) 밖의 형제 span이다 → 헤더 줄 전체에서 확인한다
check('제목 줄에 상태·건수가 함께 나온다', (cols.headerRow || '').replace(/\s+/g, '') === `시작 전${START_COUNT}`.replace(/\s+/g, ''), String(cols.headerRow));
check('빈 컬럼에 안내 문구', cols.emptyMsg === 1, `${cols.emptyMsg}개`);
check('컬럼 사이가 14px 간격(핸드오프 모바일 gap)', cols.colGap === '14px', String(cols.colGap));
check('컬럼 최소 폭이 82vw', parseFloat(cols.colMinWidth) > 300, String(cols.colMinWidth));
await shot('three-mob-board');

// 보류 중(빈 컬럼)으로 넘겨서 백지가 아닌지
await ev(`(() => { const c=[...document.querySelectorAll('button')].find(b=>/보류 중/.test(b.textContent)); c && c.click(); })()`);
await sleep(900);
await shot('three-mob-empty-col');
const visibleEmpty = await ev(`(() => {
  const p=[...document.querySelectorAll('p')].find(e=>/아직 업무가 없어요/.test(e.textContent));
  if(!p) return null; const r=p.getBoundingClientRect();
  return { onScreen: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 };
})()`);
check('빈 컬럼으로 넘기면 안내 문구가 화면에 보인다', visibleEmpty?.onScreen === true, JSON.stringify(visibleEmpty));

// ── 그래프 보기(0020) — 선후관계 ──
// t1이 t0에 걸리게 시드를 고쳐 넣고, 세 번째 보기에서 노드·선이 그려지는지 본다.
{
  const st2 = JSON.parse(JSON.stringify(st));
  st2.tasks.byId.t1.dependsOn = ['t0'];
  await send('Emulation.setDeviceMetricsOverride', DESK);
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
  await ev(`localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify(st2))})`);
  await send('Page.navigate', { url: URL_BASE + '/?p=p1' }); await wait('Page.loadEventFired'); await sleep(1400);
  await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='그래프')?.click()`);
  await sleep(800);
  const g = await ev(`(() => {
    const m=document.querySelector('main');
    const nodes=[...m.querySelectorAll('button')].filter(b=>/^업무 [0-9]+/.test((b.textContent||'').trim()));
    // t1(선행 t0 미완료)로 들어오는 회색 선이 있어야 한다
    const paths=m.querySelectorAll('svg path').length;
    const cols=new Set(nodes.map(b=>Math.round(b.getBoundingClientRect().left))).size;
    return { nodes:nodes.length, paths, cols };
  })()`);
  check('그래프 보기에 업무 노드가 전부 나온다', g.nodes === START_COUNT + 2, JSON.stringify(g));
  check('선행 업무 선이 그려진다', g.paths >= 1, `path ${g.paths}개`);
  check('선행이 있는 업무는 오른쪽 열로 밀린다', g.cols >= 2, `${g.cols}열`);
  // 수정 화면에 '선행 업무' 칸이 있다(2026-09-29 — 보기가 기본이고 '수정'으로 들어간다)
  await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='보드')?.click()`);
  await sleep(600);
  await ev(`document.querySelector('.board-card')?.click()`);
  await sleep(800);
  await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='수정')?.click()`);
  await sleep(700);
  const dep = await ev(`(() => {
    // PropertyRow의 라벨은 아이콘+글자가 든 div다 — 태그를 가리지 않고 찾는다
    const label=[...document.querySelectorAll('div,span,label')].find(e=>e.textContent.trim()==='선행 업무');
    const sel=[...document.querySelectorAll('select')].find(s=>/먼저 끝나야|더 추가/.test(s.textContent));
    return { label: !!label, select: !!sel, options: sel ? sel.options.length : 0 };
  })()`);
  check('수정 화면에 선행 업무 칸이 있다', dep.label === true && dep.select === true, JSON.stringify(dep));
  check('선행 업무 후보에 같은 프로젝트 업무가 나온다', dep.options > 1, `${dep.options}개`);
}

// ── 폰: 상시 줄과 참고 링크는 한 줄로 서고 옆으로 민다 · 두 칩은 같은 모양 (사용자 요청 2027-01-02) ──
// 되돌리기: OngoingRow의 미는 칸을 flex-wrap으로 돌리면 '한 줄'이, PinnedLinkChip의 테두리·글자 크기를 빼면 '같은 모양'이 깨진다.
{
  const s1 = JSON.parse(JSON.stringify(st));
  const base = Object.values(s1.tasks.byId)[0];
  ['청년부 예배 순서 및 봉사자 관리표', '청년부에게 필요한 것 목록', '청년부 교적부'].forEach((title, i) => {
    s1.tasks.byId['og' + i] = { ...base, id: 'og' + i, title, projectId: 'p1', status: '상시', dueDate: '', startDate: '' }; s1.tasks.allIds.push('og' + i); });
  s1.projects.byId.p1.pinnedLinks = ['사역 계획안', '수련회 예산', '회의 영상'].map((title, i) => ({ id: 'pl' + i, title, url: 'https://example.com/' + i }));
  const look = async (metrics) => {
    await send('Emulation.setDeviceMetricsOverride', metrics);
    await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
    await ev(`localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify(s1))})`);
    await send('Page.navigate', { url: URL_BASE + '/?p=p1' }); await wait('Page.loadEventFired'); await sleep(1400);
    return ev(`(() => {
      const og = [...document.querySelectorAll('.ongoing-chip')], ln = [...document.querySelectorAll('[data-link-chip]')];
      const tops = (a) => new Set(a.map(e => Math.round(e.getBoundingClientRect().top))).size;
      const slide = (e) => { const r = e.closest('.x-scroll-lock'); if (!r) return false; const over = r.scrollWidth > r.clientWidth + 1; r.scrollLeft = 9999; const moved = r.scrollLeft > 0; r.scrollLeft = 0; return over && moved; };
      const shape = (e, txt) => { const s = getComputedStyle(e), f = getComputedStyle(txt); return [s.borderTopWidth, s.borderTopColor, s.backgroundColor, Math.round(e.getBoundingClientRect().height), f.fontSize, f.fontWeight, f.color].join(); };
      const pill = document.querySelector('[data-ongoing-row]').firstElementChild;
      return { n: [og.length, ln.length], rows: [tops(og), tops(ln)], slide: [slide(og[0]), slide(ln[0])], pillFixed: !pill.closest('.x-scroll-lock'),
        same: shape(og[0], og[0].querySelector('span')) === shape(ln[0], ln[0].querySelector('a')), over: document.documentElement.scrollWidth - innerWidth };
    })()`);
  };
  const ph = await look({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  check('폰: 상시·참고 링크가 각각 한 줄이고 옆으로 밀린다 · `상시 N`은 제자리 · 화면은 안 넘친다',
    ph.n[0] >= 3 && ph.n[1] === 3 && ph.rows.join() === '1,1' && ph.slide.join() === 'true,true' && ph.pillFixed && ph.over <= 0, JSON.stringify(ph));
  check('참고 링크 칩은 상시 칩과 같은 모양이다(테두리·바탕·높이·글자)', ph.same, JSON.stringify(ph));
  const wide = await look(DESK);
  check('데스크톱: 미는 칸 없이 그대로 펼친다', !wide.slide[0] && !wide.slide[1] && wide.over <= 0, JSON.stringify(wide));
}

// ── 참고 링크: 구글 문서는 앱 안에서 연다 · 잠긴 링크는 먼저 묻는다 (0053) ──
// 게스트 모드에서 참고 링크는 localStorage에 있으므로 해시를 시드에 그대로 심는다
// (위 순수 검사에서 만든 mk — 앱이 같은 규칙으로 풀어야 통과한다).
{
  const st3 = JSON.parse(JSON.stringify(st));
  st3.projects.byId.p1.pinnedLinks = [
    { id: 'l1', title: '수련회 큐시트', url: 'https://docs.google.com/document/d/CUE123/edit' },
    { id: 'l2', title: '참가자 명단', url: 'https://docs.google.com/spreadsheets/d/ROSTER9/edit#gid=3',
      view_pw: mk.view_pw, view_pw_salt: mk.view_pw_salt },
    { id: 'l3', title: '전세버스 견적서', url: 'https://example.com/quote' },
  ];
  await send('Emulation.setDeviceMetricsOverride', DESK);
  await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
  await ev(`localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify(st3))}); localStorage.setItem('theme','light')`);
  await send('Page.navigate', { url: URL_BASE + '/?p=p1' }); await wait('Page.loadEventFired'); await sleep(1400);

  const clickLink = (title) => ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === ${JSON.stringify(title)});
    if (!a) return false; a.click(); return true;
  })()`);
  const embed = () => ev(`(() => {
    const box = document.querySelector('[data-doc-embed]');
    if (!box) return null;
    const f = box.querySelector('iframe');
    const out = [...box.querySelectorAll('a')].find(a => a.getAttribute('target') === '_blank');
    return { kind: box.getAttribute('data-doc-embed'), src: f ? f.getAttribute('src') : null,
             sandbox: f ? f.getAttribute('sandbox') : null, newTab: out ? out.getAttribute('href') : null };
  })()`);
  const asking = () => ev(`!!document.querySelector('form[data-pw-prompt]')`);
  const typePw = (text) => ev(`(() => {
    const i = document.querySelector('form[data-pw-prompt] input[data-secret]');
    if (!i) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  const submitPw = () => ev(`(() => {
    const b = [...document.querySelectorAll('form[data-pw-prompt] button')].find(x => x.textContent.trim() === '열기');
    if (!b) return false; b.click(); return true;
  })()`);

  const chips = await ev(`(() => {
    const pick = (t) => [...document.querySelectorAll('a')].find(a => a.textContent.trim() === t);
    const cue = pick('수련회 큐시트'), roster = pick('참가자 명단'), plain = pick('전세버스 견적서');
    if (!cue || !roster || !plain) return null;
    const lockOf = (a) => !!a.parentElement.querySelector('svg[aria-label="비밀번호가 걸린 링크"]');
    return { cueIcon: !!cue.querySelector('svg'), plainIcon: !!plain.querySelector('svg'),
             cueIconPx: cue.querySelector('svg') ? Math.round(cue.querySelector('svg').getBoundingClientRect().width) : null,
             cueLock: lockOf(cue), rosterLock: lockOf(roster) };
  })()`);
  check('구글 문서 링크에는 종류 표시가 붙는다', chips?.cueIcon === true && chips?.cueIconPx >= 9 && chips?.cueIconPx <= 14, JSON.stringify(chips));
  check('모르는 주소에는 여전히 표시가 없다', chips?.plainIcon === false, JSON.stringify(chips));
  check('잠긴 링크에만 자물쇠가 붙는다', chips?.cueLock === false && chips?.rosterLock === true, JSON.stringify(chips));

  check('구글 문서 링크를 누르면 앱 안 창이 열린다', (await clickLink('수련회 큐시트')) === true);
  await sleep(500);
  const opened = await embed();
  check('창이 떴다', !!opened && opened.kind === 'doc', JSON.stringify(opened));
  check('임베드 주소가 /edit + rm=minimal이다',
    opened?.src === 'https://docs.google.com/document/d/CUE123/edit?rm=minimal', String(opened?.src));
  // sandbox를 주면 구글 편집기가 자기 쿠키·팝업을 못 써서 편집이 안 된다(DocEmbed.jsx 머리말)
  check('iframe에 sandbox를 걸지 않는다', opened?.sandbox === null, String(opened?.sandbox));
  // 임베드가 막히는 환경(사파리 ITP·카카오 인앱)에서 나갈 길 — 언제나 있어야 한다
  check("'새 탭에서 열기'는 원 주소로 간다",
    opened?.newTab === 'https://docs.google.com/document/d/CUE123/edit', String(opened?.newTab));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(350);
  check('Escape로 창이 닫힌다', (await embed()) === null);

  check('잠긴 링크를 눌렀다', (await clickLink('참가자 명단')) === true);
  await sleep(400);
  check('비밀번호를 먼저 묻는다(창은 아직 안 열린다)', (await asking()) === true && (await embed()) === null);
  // 브라우저 비밀번호 제안·저장이 안 뜨게 type=text + CSS 점(PITFALLS 64) — 빈 칸은 안 가린다(placeholder가 점이 되지 않게)
  const field = () => ev(`(() => { const i = document.querySelector('form[data-pw-prompt] input[data-secret]');
    return i ? { type: i.type, sec: getComputedStyle(i).webkitTextSecurity, ac: i.getAttribute('autocomplete'), op: i.hasAttribute('data-1p-ignore'),
      name: i.name || i.id || '', css: CSS.supports('-webkit-text-security', 'disc') } : null; })()`);
  const empty = await field();
  await typePw('0000');
  const typed = await field();
  check('비밀번호 칸: type=text · 친 글자는 점(-webkit-text-security: disc) · 빈 칸은 안 가림 · autocomplete=off · 관리자 무시 · name 없음',
    typed?.css === true && typed.type === 'text' && typed.sec === 'disc' && empty?.sec === 'none' && typed.ac === 'off' && typed.op && typed.name === '',
    JSON.stringify({ empty, typed }));
  await submitPw(); await sleep(400);
  const wrong = await ev(`(() => {
    const f = document.querySelector('form[data-pw-prompt]');
    return { msg: f ? /비밀번호가 맞지 않아요/.test(f.textContent) : null, open: !!document.querySelector('[data-doc-embed]') };
  })()`);
  check('틀리면 알려 주고 열지 않는다', wrong.msg === true && wrong.open === false, JSON.stringify(wrong));
  await typePw('1234'); await submitPw(); await sleep(600);
  const unlocked = await embed();
  check('맞으면 창이 열린다', !!unlocked && unlocked.kind === 'sheet', JSON.stringify(unlocked));
  check('시트의 #gid=가 그대로 실린다',
    unlocked?.src === 'https://docs.google.com/spreadsheets/d/ROSTER9/edit?rm=minimal#gid=3', String(unlocked?.src));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(350);
  // 한 번 맞춘 링크는 이 화면이 사는 동안 다시 묻지 않는다(첨부 목록의 unlocked와 같은 판단)
  await clickLink('참가자 명단'); await sleep(450);
  const again = await embed();
  check('한 번 맞추면 다시 묻지 않는다', !!again && (await asking()) === false, JSON.stringify(again));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);

  // 구글 문서가 아닌 링크는 예전 그대로 새 탭이다 — 가로채면 안 된다
  const plainHref = await ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === '전세버스 견적서');
    return a ? { target: a.getAttribute('target'), href: a.getAttribute('href') } : null;
  })()`);
  check('그 밖의 링크는 그대로 새 탭', plainHref?.target === '_blank' && plainHref?.href === 'https://example.com/quote', JSON.stringify(plainHref));

  // 비밀번호를 걸고 푸는 자리 — 게스트는 관리자로 보므로 자물쇠 버튼이 보인다
  const lockBtn = () => ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === '수련회 큐시트');
    if (!a) return null;
    const b = [...a.parentElement.querySelectorAll('button')].find(x => /비밀번호/.test(x.getAttribute('title') || ''));
    return b ? b.getAttribute('title') : null;
  })()`);
  check('구글 문서 링크에는 비밀번호 자리가 있다', (await lockBtn()) === '비밀번호 설정', String(await lockBtn()));
  const plainLockBtn = await ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === '전세버스 견적서');
    return a ? [...a.parentElement.querySelectorAll('button')].some(x => /비밀번호/.test(x.getAttribute('title') || '')) : null;
  })()`);
  // 새 탭으로 나가는 링크에 비밀번호를 걸면 아무것도 막지 못하면서 막은 것처럼 보인다
  check('새 탭으로 나가는 링크에는 비밀번호 자리를 두지 않는다', plainLockBtn === false, String(plainLockBtn));
  await ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => x.textContent.trim() === '수련회 큐시트');
    const b = [...a.parentElement.querySelectorAll('button')].find(x => /비밀번호/.test(x.getAttribute('title') || ''));
    b.click();
  })()`);
  await sleep(350);
  await ev(`(() => {
    const i = [...document.querySelectorAll('input')].find(x => x.placeholder === '비밀번호를 정해주세요');
    if (!i) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(i, 'cue!'); i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(150);
  await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '설정')?.click()`);
  await sleep(600);
  const stored = await ev(`(() => {
    const s = JSON.parse(localStorage.getItem('church_app_v4') || '{}');
    const l = (s.projects?.byId?.p1?.pinnedLinks || []).find(x => x.id === 'l1');
    // 검사가 곧바로 verifyViewPw에 넘기므로 **행 모양 그대로** 돌려준다
    return { view_pw: l?.view_pw || null, view_pw_salt: l?.view_pw_salt || null, plain: l?.view_pw === 'cue!' };
  })()`);
  check('건 비밀번호가 저장소에 해시로 남는다',
    !!stored.view_pw && !!stored.view_pw_salt && stored.view_pw.length === 64 && stored.plain === false, JSON.stringify(stored));
  check('저장된 해시는 앱과 같은 규칙이다(노드에서 풀린다)',
    (await verifyViewPw(stored, 'cue!')) === true && (await verifyViewPw(stored, 'cue')) === false);
}

// ── 리더만 보는 프로젝트(0092 · 2026-10-12 시안) — 자물쇠 → `보는 사람` 판(모두 · 리더만 · 직접 선택 — 0105 · v5 B) → 제목 옆·업무 창 머리 칩 · 폰 상단바 제목 앞 자물쇠 ──
// 게스트에는 리더 판정이 없어 자물쇠가 언제나 서고 값은 localStorage에 남는다(services/visibility.js canSetVisibility).
// 실제 경계(리더가 아니면 행이 안 온다)는 DB라 여기서는 못 본다 — 0092 리허설(psql)이 그 몫이다.
// **되돌리기**(§3-5): projectView에서 LeaderLockButton 줄을 지우면 '자물쇠' 셋이, LeaderChip을 지우면 '칩'이,
// modals.jsx 머리의 LeaderChip을 지우면 '업무 창 머리', mobileNav의 LeaderTitleLock을 지우면 '폰 상단바'가 깨진다.
{
  await load(DESK);
  const head = () => ev(`(() => {
    const lock = document.querySelector('button[data-leader-lock]');
    const share = document.querySelector('button[title*="프로젝트 공유"]');
    const titleBtn = document.querySelector('button[title="프로젝트 이름 수정"]');
    const chip = titleBtn?.parentElement?.querySelector('[data-leader-chip]');
    const pk = document.querySelector('[data-viewers-picker]');
    const pop = pk?.parentElement;
    const sel = pk?.querySelector('[data-visibility-pick][aria-pressed="true"]');
    const s = JSON.parse(localStorage.getItem('church_app_v4') || '{}');
    return { lock: !!lock, pressed: lock?.getAttribute('aria-pressed'),
             lockBeforeShare: !!(lock && share && (lock.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING)),
             chip: chip ? chip.textContent.trim() : null,
             chipPx: chip ? parseFloat(getComputedStyle(chip).fontSize) : null,
             chipBg: chip ? getComputedStyle(chip).backgroundColor : null,
             pick: sel ? sel.getAttribute('data-visibility-pick') : null, label: pk ? pk.firstElementChild?.firstElementChild?.textContent.trim() : null,
             popW: pop ? Math.round(pop.getBoundingClientRect().width) : null,
             items: pk ? [...pk.querySelectorAll('[data-visibility-pick]')].map(b => b.textContent.trim()).join('·') : null,
             saved: s.projects?.byId?.p1?.visibility || null };
  })()`);
  const before = await head();
  check('리더만: 자물쇠가 공유·삭제 묶음 앞에 선다(게스트는 언제나)', before.lock === true && before.lockBeforeShare === true, JSON.stringify(before));
  check('리더만: 기본은 꺼짐 — 칩이 없다', before.chip === null && before.pressed === 'false', JSON.stringify(before));
  await ev(`document.querySelector('button[data-leader-lock]').click()`);
  await sleep(400);
  const open = await head();
  check("보는 사람: 팝오버는 '보는 사람' + 세 칸(모두 · 리더만 · 직접 선택) · 지금은 모두", open.label === '보는 사람' && open.items === '모두·리더만·직접 선택' && open.pick === 'all', JSON.stringify(open));
  check('보는 사람: 판 폭 312px', open.popW === 312, JSON.stringify(open));
  await ev(`document.querySelector('[data-visibility-pick="leaders"]').click()`);
  await sleep(500);
  const on = await head();
  check("리더만: 고르면 제목 옆에 '리더만' 칩 · 칸·자물쇠가 켜짐으로", on.chip === '리더만' && on.pick === 'leaders' && on.pressed === 'true', JSON.stringify(on));
  check('리더만: 값이 저장소에 남는다(게스트=localStorage)', on.saved === 'leaders', JSON.stringify(on));
  // 누가·언제 바꿨나(0099 · 20차 ⑨) — 화면 문구 없이 저장에만(클라우드는 DB 트리거가 visibility_by·visibility_at을 적는다).
  // **되돌리기**: leaderOnly.useSetVisibility에서 visibilityBy·visibilityAt을 빼면 깨진다.
  const by = await ev(`(() => { const p = JSON.parse(localStorage.getItem('church_app_v4')).projects.byId.p1;
    return { by: p.visibilityBy || null, at: p.visibilityAt || null, fresh: !!p.visibilityAt && Date.now() - Date.parse(p.visibilityAt) < 60000,
             shown: document.body.innerText.includes(p.visibilityBy + ' ') && /바꿨|변경/.test(document.body.innerText.split(p.visibilityBy || '@@')[1]?.slice(0, 20) || '') }; })()`);
  check('리더만: 누가·언제 바꿨는지가 저장된다(문구 없음)', by.by === '노준석' && by.fresh && !by.shown, JSON.stringify(by));
  check('리더만: 칩 글자 11px · accent-weak 바탕', on.chipPx === 11 && /rgb\(232, 238, 250\)/.test(on.chipBg || ''), JSON.stringify(on));
  // 탭 줄 자물쇠(20차 ⑥ · 시안 '프로젝트 탭줄(리더에게)') — 리더 프로젝트 탭 이름 앞 10px · 색은 탭 글자를 따른다.
  // **되돌리기**: layout.jsx 탭의 <TabLock>을 지우면 여기가, mobileNav의 것을 지우면 아래 '폰 탭'이 깨진다.
  const tabLock = await ev(`(() => {
    const tabs = [...document.querySelectorAll('button')].filter(b => b.querySelector(':scope > span.truncate') && /하계 수련회|새신자 초청/.test(b.textContent));
    const t1 = tabs.find(b => b.textContent.includes('하계 수련회')); const t2 = tabs.find(b => b.textContent.includes('새신자 초청'));
    const lock = t1?.querySelector('[data-tab-lock]');
    const r = lock?.getBoundingClientRect();
    return { lock: !!lock, w: r ? Math.round(r.width) : null, sameColor: !!lock && getComputedStyle(lock).color === getComputedStyle(t1).color,
             beforeTitle: !!lock && lock.nextSibling?.textContent === '2026 하계 수련회', other: !!t2?.querySelector('[data-tab-lock]'),
             measured: !!document.querySelector('div.invisible[aria-hidden] [data-tab-lock]') };
  })()`);
  check('리더만: 탭 줄 — 그 프로젝트 탭 이름 앞에만 10px 자물쇠 · 탭 글자색 · 폭 재기 줄에도', tabLock.lock && tabLock.w === 10 && tabLock.sameColor && tabLock.beforeTitle && !tabLock.other && tabLock.measured, JSON.stringify(tabLock));
  // 업무 창 머리 — 프로젝트의 칩을 물려받는다
  await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(250);
  await ev(`[...document.querySelectorAll('h4,h3,span,div,p')].find(e => e.children.length === 0 && e.textContent.trim() === '업무 0')?.click()`);
  await sleep(900);
  const modalChip = await ev(`(() => {
    const label = [...document.querySelectorAll('span')].find(s => s.textContent.trim() === '업무 세부 정보');
    const chip = label?.parentElement?.querySelector('[data-leader-chip]');
    return { open: !!label, chip: chip ? chip.textContent.trim() : null, px: chip ? parseFloat(getComputedStyle(chip).fontSize) : null };
  })()`);
  check("리더만: 업무 창 머리에도 같은 칩(10.5px)", modalChip.open === true && modalChip.chip === '리더만' && modalChip.px === 10.5, JSON.stringify(modalChip));
  // 폰 상단바 — 칩 대신 제목 **앞** 자물쇠 하나(시안 승인 2026-10-14 · PITFALLS 51-b) · 연필은 그대로 · 제목이 칩 몫을 돌려받는다
  // **되돌리기**: mobileNav의 <LeaderTitleLock>을 지우거나 옛 칩(<LeaderChip small>)을 제목 버튼에 되살리면 깨진다.
  await load(MOB);
  await ev(`(() => { const s = JSON.parse(localStorage.getItem('church_app_v4')); s.projects.byId.p1.visibility = 'leaders';
    localStorage.setItem('church_app_v4', JSON.stringify(s)); })()`);
  await send('Page.navigate', { url: URL_BASE + '/?p=p1' }); await wait('Page.loadEventFired'); await sleep(1400);
  const mob = await ev(`(() => {
    const t = document.querySelector('button[title="프로젝트 이름 수정"]');
    const title = t?.querySelector('span');
    const tl = document.querySelector('button[data-title-lock]');
    const svg = tl?.querySelector('svg')?.getBoundingClientRect();
    const tr = title?.getBoundingClientRect();
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--app-accent-text').trim();
    return { chip: !!t?.parentElement?.querySelector('[data-leader-chip]'), titleLock: !!tl, svgW: svg ? Math.round(svg.width) : null,
             before: !!(svg && tr && svg.right <= tr.left), full: !!title && title.scrollWidth <= title.clientWidth,
             pencil: !!t?.querySelector(':scope > svg'), color: tl ? getComputedStyle(tl).color : null,
             lock: !!document.querySelector('button[data-leader-lock][aria-pressed="true"]') };
  })()`);
  check('리더만: 폰 상단바는 칩 없이 제목 앞 15px 자물쇠 · 제목이 다 보이고 연필 그대로 · 머리 자물쇠는 켜짐',
    !mob.chip && mob.titleLock && mob.svgW === 15 && mob.before && mob.full && mob.pencil && mob.lock, JSON.stringify(mob));
  const mobTab = await ev(`(() => {
    const tabs = [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.closest('.overflow-x-auto') && /하계 수련회|새신자 초청/.test(b.textContent));
    const t1 = tabs.find(b => b.textContent.includes('하계 수련회')); const t2 = tabs.find(b => b.textContent.includes('새신자 초청'));
    return { lock: !!t1?.querySelector('[data-tab-lock]'), other: !!t2?.querySelector('[data-tab-lock]') };
  })()`);
  check('리더만: 폰 탭 줄에도 그 탭에만 자물쇠', mobTab.lock === true && mobTab.other === false, JSON.stringify(mobTab));
  // 제목 자물쇠를 누르면 같은 '보는 사람' 판이 아래 시트로(화면 안) — 거기서 모두를 고르면 칩·자물쇠가 걷히고 공개로 저장
  await ev(`document.querySelector('button[data-title-lock]')?.click()`);
  await sleep(600);
  const tpop = await ev(`(() => { const sh = document.querySelector('[data-viewers-sheet]'); const r = sh?.getBoundingClientRect();
    const sel = sh?.querySelector('[data-visibility-pick][aria-pressed="true"]');
    return { sheet: !!sh, on: sel?.getAttribute('data-visibility-pick') || null, inside: !!r && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1 }; })()`);
  check("리더만: 폰 제목 자물쇠 → '보는 사람' 아래 시트(리더만 · 화면 안)", tpop.sheet && tpop.on === 'leaders' && tpop.inside, JSON.stringify(tpop));
  await ev(`document.querySelector('[data-viewers-sheet] [data-visibility-pick="all"]')?.click()`);
  await sleep(500);
  const off = await ev(`(() => { const s = JSON.parse(localStorage.getItem('church_app_v4') || '{}');
    return { chips: document.querySelectorAll('[data-leader-chip]').length, titleLock: !!document.querySelector('[data-title-lock]'), saved: s.projects?.byId?.p1?.visibility }; })()`);
  check('리더만: 끄면 칩·제목 자물쇠가 걷히고 공개로 저장', off.chips === 0 && !off.titleLock && off.saved === 'all', JSON.stringify(off));
}

// ── 보는 사람 직접 선택(0105 · v5 B · 시안 승인 2026-10-17) — 팀 칩 · 고를 때마다 저장 · 칩 'N명' · 구르는 칸 하나 · 판이 안 뛴다 · 표준 칸 · 폰 시트는 보이는 창 안 ──
// 게스트 스토어에는 가입한 사람(members)이 없어 여기서 심는다(앱은 스토어의 members를 쓴다 — 시연 씨앗 사람은 없다).
// **되돌리기**: leaderOnly의 팝오버 높이 고정(panel 셋째 인자)을 빼면 '판이 안 뛴다'가, 시트 바깥을 `fixed inset-0`으로 되돌리면
// '보이는 창 안'이, 이름 칸을 손으로 그린 클래스로 되돌리면 '표준 칸'이, toggleViewerTeam을 끄면 '팀 칩'이 깨진다.
{
  const { readFileSync } = await import('node:fs');
  const FIELD = readFileSync(new URL('../src/components/groupsParts.jsx', import.meta.url), 'utf8').match(/export const FIELD = '([^']+)'/)[1];
  const T = (name, teams) => ({ id: name, name, teams });
  const members = [T('노준석', ['미디어팀']), T('김은지', ['웰컴팀', '임원진']), T('이수빈', ['웰컴팀']), T('최다은', ['웰컴팀']), T('정하늘', ['웰컴팀']),
    T('박서연', ['워십팀']), T('윤가람', ['워십팀']), T('강민준', ['찬양팀']), T('오예린', ['찬양팀']), T('한지우', ['찬양팀']), T('문채원', ['미디어팀']),
    T('배현우', ['미디어팀']), T('임성빈', ['임원진']), T('박지훈', ['임원진']), T('조은혜', ['교역자'])];
  const seeded = { ...st, members };
  const seed = async (metrics, state = seeded) => {
    await send('Emulation.setDeviceMetricsOverride', metrics);
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!metrics.mobile, maxTouchPoints: 5 });
    await send('Page.navigate', { url: URL_BASE }); await wait('Page.loadEventFired');
    await ev(`localStorage.setItem('church_app_v4', ${JSON.stringify(JSON.stringify(state))}); localStorage.setItem('theme','light')`);
    await send('Page.navigate', { url: URL_BASE + '/?p=p1' }); await wait('Page.loadEventFired'); await sleep(1400);
  };
  const saved = () => ev(`(() => { const p = JSON.parse(localStorage.getItem('church_app_v4') || '{}').projects?.byId?.p1 || {};
    return { v: p.visibility || null, viewers: p.viewers || [], teams: p.viewerTeams || [] }; })()`);
  const box = (host) => ev(`(() => { const h = ${host}; if (!h) return null; const r = h.getBoundingClientRect();
    const rolls = [...h.querySelectorAll('*')].filter(n => /auto|scroll/.test(getComputedStyle(n).overflowY));
    const foot = h.querySelector('[data-viewer-count]')?.getBoundingClientRect();
    return { top: Math.round(r.top), h: Math.round(r.height), bottom: Math.round(r.bottom), rolls: rolls.length,
      contain: rolls[0] ? getComputedStyle(rolls[0]).overscrollBehaviorY : null, footIn: !!foot && foot.bottom <= r.bottom + 0.5 && foot.top >= r.top }; })()`);
  const chipTap = (t) => ev(`document.querySelector('[data-viewer-team-chip="${t}"]')?.click()`);
  // 데스크톱 — 직접 선택을 고르면 나 하나로 저장 · 팀 칩을 켜면 그 팀 사람이 다 들어간다 · 사람을 빼면 곧바로 저장
  await seed(DESK);
  await ev(`document.querySelector('button[data-leader-lock]').click()`); await sleep(500);
  await ev(`document.querySelector('[data-visibility-pick="custom"]').click()`); await sleep(400);
  const c0 = await saved();
  check('직접 선택: 고르는 순간 나 하나로 저장(custom)', c0.v === 'custom' && JSON.stringify(c0.viewers) === '["노준석"]', JSON.stringify(c0));
  await chipTap('웰컴팀'); await sleep(300);
  const c1 = await saved();
  check('직접 선택: 팀 칩을 켜면 그 팀 사람이 다 들어가고 칩이 남는다', c1.viewers.length === 5 && ['김은지', '이수빈', '최다은', '정하늘'].every(n => c1.viewers.includes(n)) && c1.teams.join() === '웰컴팀', JSON.stringify(c1));
  await ev(`document.querySelector('[data-viewer-row="정하늘"] input')?.click()`); await sleep(300);
  const c2 = await saved();
  const meRow = await ev(`!!document.querySelector('[data-viewer-row="노준석"] input')?.disabled`);
  check('직접 선택: 사람을 빼면 곧바로 저장 · 나는 뺄 수 없다', !c2.viewers.includes('정하늘') && c2.viewers.length === 4 && meRow, JSON.stringify(c2));
  const chip = await ev(`(() => { const c = document.querySelector('[data-viewers-chip]'); return c ? { text: c.textContent.trim(), faces: c.querySelectorAll('[class*="ring-"]').length } : null; })()`);
  check("직접 선택: 제목 옆 칩은 자물쇠 + 얼굴 셋 + 'N명'", !!chip && chip.text.endsWith('4명') && chip.faces === 3, JSON.stringify(chip));
  const count = await ev(`document.querySelector('[data-viewer-count]')?.textContent.trim()`);
  check("직접 선택: 바닥 줄 'N명이 볼 수 있어요'", count === '4명이 볼 수 있어요', String(count));
  // 판이 안 뛴다 — 칩을 더 켜도 판 자리·높이 그대로 · 구르는 칸 하나
  const POP = `document.querySelector('[data-viewers-picker]')?.parentElement`;
  const p0 = await box(POP);
  for (const t of ['찬양팀', '미디어팀', '임원진', '워십팀']) { await chipTap(t); await sleep(150); }
  const p1 = await box(POP);
  check('직접 선택: 데스크톱 판 — 구르는 칸 하나(overscroll contain) · 바닥 줄이 판 안 · 사람이 늘어도 판 자리·높이 그대로',
    !!p0 && !!p1 && p1.rolls === 1 && p1.contain === 'contain' && p1.footIn && p0.top === p1.top && p0.h === p1.h, JSON.stringify({ p0, p1 }));
  const field = await ev(`(() => { const i = document.querySelector('[data-viewer-search]'); const ref = document.createElement('input'); ref.className = ${JSON.stringify(FIELD)};
    document.body.appendChild(ref); const pick = (el) => { const c = getComputedStyle(el); return [c.fontSize, c.paddingTop, c.paddingLeft, c.borderTopWidth, c.borderTopColor, c.borderRadius, c.backgroundColor, c.color].join(' '); };
    const out = { mine: i ? pick(i) : null, std: pick(ref) }; ref.remove(); return out; })()`);
  check('직접 선택: 이름 칸은 앱의 표준 칸(groupsParts FIELD)과 같은 글자·여백·테두리·바탕', !!field.mine && field.mine === field.std, JSON.stringify(field));
  // 폰 시트 — 키보드가 올라온 셈(--app-vh를 줄인다 · App이 하는 일) · 시트 바닥과 이름 칸이 그 안
  const custom = { ...seeded, projects: { ...seeded.projects, byId: { ...seeded.projects.byId,
    p1: { ...seeded.projects.byId.p1, visibility: 'custom', viewers: ['노준석'], viewerTeams: [] } } } };
  await seed(MOB, custom);
  await ev(`document.querySelector('button[data-title-lock]')?.click()`); await sleep(600);
  const SHEET = `document.querySelector('[data-viewers-sheet]')`;
  const s0 = await box(SHEET);
  for (const t of ['웰컴팀', '찬양팀', '미디어팀']) { await chipTap(t); await sleep(150); }
  const s1 = await box(SHEET);
  check('직접 선택: 폰 시트 — 구르는 칸 하나 · 바닥 줄이 시트 안 · 사람이 늘어도 시트 머리가 그대로', !!s0 && !!s1 && s1.rolls === 1 && s1.footIn && s0.top === s1.top && s0.h === s1.h,
    JSON.stringify({ s0, s1 }));
  await ev(`document.documentElement.style.setProperty('--app-vh', '480px')`); await sleep(300);
  const kb = await ev(`(() => { const s = ${SHEET}?.getBoundingClientRect(); const i = document.querySelector('[data-viewer-search]')?.getBoundingClientRect();
    return s && i ? { sheetBottom: Math.round(s.bottom), inputBottom: Math.round(i.bottom), inputTop: Math.round(i.top), pageY: Math.round(scrollY) } : null; })()`);
  check('직접 선택: 폰 — 보이는 창이 줄면(키보드) 시트 바닥이 그 위 · 이름 칸이 보이는 자리 · 문서는 안 굴렀다',
    !!kb && kb.sheetBottom <= 480 && kb.inputBottom <= 480 && kb.inputTop >= 0 && kb.pageY === 0, JSON.stringify(kb));
  await ev(`document.documentElement.style.removeProperty('--app-vh')`);
  // 이름으로 추가하기 — 다른 팀 사람을 찾아 넣으면 '별도로 추가한 사람'
  await ev(`(() => { const i = document.querySelector('[data-viewer-search]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(i, '조은'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
  await ev(`document.querySelector('[data-viewer-add="조은혜"]')?.click()`); await sleep(400);
  const extra = await ev(`(() => { const x = document.querySelector('[data-viewer-extra]'); return x ? x.textContent : null; })()`);
  const c3 = await saved();
  check("직접 선택: 이름으로 추가하면 저장되고 '별도로 추가한 사람'에 선다", c3.viewers.includes('조은혜') && !!extra && extra.includes('별도로 추가한 사람') && extra.includes('조은혜'), JSON.stringify({ c3, extra }));
}

console.log(results.join('\n'));
console.log(logs.length ? '\n콘솔 오류:\n'+logs.slice(0,5).join('\n') : '\n콘솔 오류 없음');
ws.close(); chrome.kill(); process.exit(results.some(r=>r.startsWith('FAIL'))?1:0);
