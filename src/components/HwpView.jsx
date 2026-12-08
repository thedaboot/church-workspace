// ============================================================================
// 한글 파일(.hwp·.hwpx) 미리보기 — 우리가 그린다(사용자 결정 2026-12-08)
// ----------------------------------------------------------------------------
// 예전에는 드라이브 미리보기 틀로 띄웠는데, 구글이 한글의 탭·빈칸 채우기 같은 숨은 조판 부호를
// 글자(`Ā` `ₐ` …)로 찍어 줄 맞춤이 무너졌다(사무총회 '2027 청년부 계획.hwp').
// @rhwp/core(Rust→wasm · MIT)가 쪽마다 SVG를 그린다. **0.8.7로 묶어 둔다** — 0.9는 PDF 가져오기가
// 붙어 wasm이 29MB(압축 7.6MB)이고, 0.8.7은 11.8MB(압축 3.1MB)다. 0.7.19는 더 가볍지만 빈 줄 간격을
// 빼고 제목과 표를 다른 쪽으로 갈랐다(실물 두 장으로 비교).
// - 이 파일은 FilePreviewModal이 **한글 파일을 열 때만** 불러온다(lazy) — wasm도 그때 받는다.
//   주소에 해시가 붙어(?url) 기기마다 한 번만 받는다.
// - 쪽은 <img>(blob SVG)로 싣는다 — 파일에서 나온 SVG를 문서에 직접 넣지 않는다(링크·스크립트가 돌 자리가 없다).
// - 그리기에 실패하면 onError → 부르는 쪽이 예전 길(드라이브 미리보기)로 돌린다.
// ============================================================================
import { useEffect, useState } from 'react';
import wasmUrl from '@rhwp/core/rhwp_bg.wasm?url';

let booting = null;
const boot = () => (booting ||= (async () => {
  const m = await import('@rhwp/core');
  // 글자 폭은 렌더러가 브라우저에 묻는다(필수 — 없으면 줄바꿈 자리를 못 잰다)
  if (!globalThis.measureTextWidth) {
    let ctx = null;
    globalThis.measureTextWidth = (font, text) => {
      ctx ||= document.createElement('canvas').getContext('2d');
      ctx.font = font;
      return ctx.measureText(text).width;
    };
  }
  await m.default({ module_or_path: wasmUrl });
  return m;
})().catch((e) => { booting = null; throw e; }));

export function HwpView({ blob, onError, fallback = null }) {
  const [pages, setPages] = useState(null);
  useEffect(() => {
    let alive = true;
    const urls = [];
    setPages(null);
    (async () => {
      try {
        const m = await boot();
        const doc = new m.HwpDocument(new Uint8Array(await blob.arrayBuffer()));
        const n = doc.pageCount();
        for (let i = 0; i < n; i++) urls.push(URL.createObjectURL(new Blob([doc.renderPageSvg(i)], { type: 'image/svg+xml' })));
        doc.free?.();
        if (alive) setPages(urls); else urls.forEach(u => URL.revokeObjectURL(u));
      } catch (e) {
        console.warn('[preview] 한글 파일 그리기 실패:', e);
        if (alive) onError?.(e);
      }
    })();
    return () => { alive = false; urls.forEach(u => URL.revokeObjectURL(u)); };
    // onError는 부르는 쪽에서 매번 새로 만들어진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  if (!pages) return fallback;
  return (
    <div data-hwp-view="" className="w-full h-full overflow-auto overscroll-contain rounded-md border border-line bg-[#e8e8e8] p-2 md:p-4">
      {pages.map((u, i) => (
        <img key={u} src={u} alt={`${i + 1}쪽`} draggable={false}
          className="block mx-auto mb-2 md:mb-4 w-full max-w-[52rem] h-auto bg-white shadow-sm" />
      ))}
    </div>
  );
}
