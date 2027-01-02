// ============================================================================
// 조각(늦게 싣는 JS·CSS)을 못 받았을 때 되살리기 (사용자 신고 2027-01-02 · PITFALLS 55-c)
// ----------------------------------------------------------------------------
// 배포 서버는 `/assets/*`의 404에도 `immutable`(1년)을 붙인다. 배포 뒤 옛 탭이 사라진 조각을 부르면 그 404가
// 브라우저 캐시에 남고, 나중 배포에서 같은 이름이 돌아와도 서버에 다시 묻지 않는다 — 예배 탭이 계속 '화면을 그리지 못했어요'였다.
// 그래서 새로 고치기 **전에** 캐시에 남은 실패를 `cache: 'reload'`로 다시 받아 덮는다(healChunks).
//   · 미리 받기(viewChunks.prefetchView)의 실패는 캐시만 고치고 새로 고치지 않는다 — 홈을 보던 사람에게 로딩이 한 번 더 떴다
//   · 탭을 정말 열 때의 실패는 고친 뒤 **그 탭으로** 한 번 새로 고친다(App lazyView)
//   · 그 밖의 늦게 싣는 것(편집기·미리보기)은 vite:preloadError가 잡아 같은 길로 온다
// 오프라인이면 새로 고치지 않는다 — 브라우저 '오프라인' 페이지에 떨어진다. 연결이 돌아올 때(online) 한 번 새로 부른다.
// ============================================================================
const KEY = 'chunk-reload-at';
const GAP_MS = 10e3;      // 이 안에 또 나면 그대로 둔다(계속 새로 고치는 고리를 막는다)
const HEAL_MS = 5000;     // 다시 받기를 기다리는 상한

const claimed = new WeakSet();
// 부른 쪽이 직접 다루는 실패 — vite:preloadError가 새로 고치지 않는다
export const claimChunkError = (err) => { if (err && typeof err === 'object') claimed.add(err); };

// Vite가 조각을 부르기 전에 head에 세워 둔 줄(그 조각이 물고 있는 것까지) + 오류 글에 적힌 주소
function chunkUrls(err) {
  const urls = [...document.querySelectorAll('link[rel="modulepreload"], link[rel="stylesheet"], script[src]')].map(el => el.href || el.src);
  urls.push(/https?:\/\/\S+?\.(?:js|css)/.exec(String(err?.message || ''))?.[0]);
  return [...new Set(urls)].filter(u => u && new URL(u).origin === location.origin && u.includes('/assets/'));
}

// 캐시가 내주는 것이 실패면 서버에서 새로 받아 캐시를 덮는다. 멀쩡한 조각은 캐시에서 읽고 끝난다.
export async function healChunks(err) {
  const signal = AbortSignal.timeout(HEAL_MS);
  await Promise.allSettled(chunkUrls(err).map(async (u) => {
    const hit = await fetch(u, { signal }).catch(() => null);
    if (!hit?.ok) await fetch(u, { cache: 'reload', signal });
  }));
}

let going = null;
let waitingOnline = false;
// 새로 고치는 중이면 true(곧 화면이 떠난다), 새로 고치지 않기로 했으면 false. menu를 주면 그 탭으로 돌아온다.
export function recoverChunk(err, menu = '') {
  if (navigator.onLine === false) {
    if (!waitingOnline) { waitingOnline = true; window.addEventListener('online', () => location.reload(), { once: true }); }
    return Promise.resolve(false);
  }
  if (going) return going;
  let last = 0;
  try { last = Number(sessionStorage.getItem(KEY)) || 0; } catch { /* 저장소가 막힌 브라우저 */ }
  if (Date.now() - last < GAP_MS) return Promise.resolve(false);
  going = healChunks(err).then(() => {
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* 위와 같다 */ }
    if (menu && new URLSearchParams(location.search).get('p') !== menu) history.replaceState(null, '', `/?p=${menu}`);
    location.reload();
    return true;
  });
  return going;
}

export function installChunkRecovery() {
  // 부른 쪽의 catch가 먼저 돌게 한 박자 늦춘다(claimChunkError)
  window.addEventListener('vite:preloadError', (e) => {
    setTimeout(() => { if (!claimed.has(e.payload)) void recoverChunk(e.payload); }, 0);
  });
}
