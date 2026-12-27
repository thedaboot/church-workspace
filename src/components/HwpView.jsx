// ============================================================================
// 한글 파일(.hwp·.hwpx) 미리보기 — 우리가 그린다(사용자 결정 2026-12-08)
// ----------------------------------------------------------------------------
// 예전에는 드라이브 미리보기 틀로 띄웠는데, 구글이 한글의 탭·빈칸 채우기 같은 숨은 조판 부호를
// 글자(`Ā` `ₐ` …)로 찍어 줄 맞춤이 무너졌다(사무총회 '2027 청년부 계획.hwp').
// @rhwp/core(Rust→wasm · MIT)가 쪽마다 SVG를 그린다. **0.8.7로 묶어 둔다** — 0.9는 PDF 가져오기가
// 붙어 wasm이 29MB(압축 7.6MB)이고, 0.8.7은 11.8MB(압축 3.1MB)다. 0.7.19는 더 가볍지만 빈 줄 간격을
// 빼고 제목과 표를 다른 쪽으로 갈랐다(실물 두 장으로 비교).
// - 이 파일은 FilePreviewModal이 **한글 파일을 열 때만** 불러온다(lazy) — wasm도 그때 받는다.
//   주소에 해시가 붙어(?url) 기기마다 한 번만 받는다. 첨부 목록에 한글 파일이 보이면 미리 받아 둔다(prefetchHwp).
// - 쪽은 <img>(blob SVG)로 싣는다 — 파일에서 나온 SVG를 문서에 직접 넣지 않는다(링크·스크립트가 돌 자리가 없다).
// - 그리기에 실패하면 onError → 부르는 쪽이 예전 길(드라이브 미리보기)로 돌린다.
//
// 확대(2026-12-08) — 사진·PDF와 **같은 손짓 기계**(FilePreviewModal의 liveBegin…)를 쓴다. 그쪽이 바라는 것은 둘:
// ① 스크롤 통을 onBox로 넘긴다 ② 그 안의 `data-zoom-layer` 크기가 배율에 정비례한다(쪽 폭·틈·여백 모두 × zoom).
// 손짓 동안은 층에 transform만 걸리고, 손을 떼면 쪽 폭이 그 배율의 px로 바뀐다 — SVG라 그 폭으로 **다시 그려져**
// 키워도 글자가 선명하다(PDF의 다시 그리기와 같은 효과를 브라우저가 공짜로 해 준다).
// ============================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import wasmUrl from '@rhwp/core/rhwp_bg.wasm?url';
import { usePanDrag } from './media.jsx';

const PAGE_MAX = 832;   // 넓은 화면에서 쪽 폭 상한(배율 1) — A4가 읽기 좋은 크기
const GAP = 12;         // 쪽 사이·가장자리 여백(배율 1) — 배율을 따라 같이 커진다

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
// 첨부 목록이 부른다 — 한가할 때 렌더러를 미리 받아 둔다(실패는 조용히: 열 때 다시 시도한다)
export const prefetchHwp = () => { boot().catch(() => {}); };

// SVG 머리의 width·height — 쪽 자리를 미리 잡아(높이 비율) 그림이 뜰 때 아래가 밀리지 않게
const svgRatio = (svg) => {
  const head = svg.slice(0, 600);
  const w = parseFloat(/\bwidth="([\d.]+)/.exec(head)?.[1]);
  const h = parseFloat(/\bheight="([\d.]+)/.exec(head)?.[1]);
  return w > 0 && h > 0 ? h / w : 1.414;
};

export function HwpView({ blob, onError, fallback = null, zoom = 1, onBox = null, onToggleZoom = null }) {
  const [pages, setPages] = useState(null);   // [{ url, ratio }]
  useEffect(() => {
    let alive = true;
    const urls = [];
    setPages(null);
    (async () => {
      try {
        const m = await boot();
        const doc = new m.HwpDocument(new Uint8Array(await blob.arrayBuffer()));
        const n = doc.pageCount();
        const out = [];
        for (let i = 0; i < n; i++) {
          const svg = doc.renderPageSvg(i);
          const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
          urls.push(url);
          out.push({ url, ratio: svgRatio(svg) });
        }
        doc.free?.();
        if (alive) setPages(out); else urls.forEach(u => URL.revokeObjectURL(u));
      } catch (e) {
        console.warn('[preview] 한글 파일 그리기 실패:', e);
        if (alive) onError?.(e);
      }
    })();
    return () => { alive = false; urls.forEach(u => URL.revokeObjectURL(u)); };
    // onError는 부르는 쪽에서 매번 새로 만들어진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  // 칸 폭 — 배율 1의 쪽 폭을 정한다. offsetWidth가 아니라 clientWidth(스크롤바 뺀 폭)
  const [boxW, setBoxW] = useState(0);
  const roRef = useRef(null);
  const onBoxRef = useRef(onBox);
  onBoxRef.current = onBox;
  const setHost = useCallback((el) => {
    roRef.current?.disconnect();
    onBoxRef.current?.(el);
    if (!el) return;
    const read = () => setBoxW(el.clientWidth);
    read();
    roRef.current = new ResizeObserver(read);
    roRef.current.observe(el);
  }, []);
  useEffect(() => () => roRef.current?.disconnect(), []);
  const { panning, panProps } = usePanDrag();

  if (!pages) return fallback;
  const fit = boxW ? Math.min(PAGE_MAX, boxW - GAP * 2) : 0;
  const w = fit * zoom;
  const gap = GAP * zoom;
  return (
    <div
      ref={setHost} data-hwp-view=""
      {...(zoom > 1 ? panProps : {})}
      // 두 손가락은 미리보기 창이 받아 우리 배율로 돌린다(PdfView와 같은 이유) — 한 손가락 밀기만 브라우저에
      style={{ touchAction: 'pan-x pan-y' }}
      onDoubleClick={onToggleZoom ? (e) => onToggleZoom(e.clientX, e.clientY) : undefined}
      className={`w-full h-full overflow-y-auto overscroll-contain rounded-md border border-line bg-[#e8e8e8] [scrollbar-gutter:stable] ${zoom > 1 ? `overflow-x-auto select-none ${panning ? 'cursor-grabbing' : 'cursor-grab'}` : 'overflow-x-hidden'}`}
    >
      {/* 층의 폭 = 쪽 폭 + 양옆 여백 — 배율에 정비례해야 손짓 계산(liveBegin의 sw·sh)이 맞는다.
          칸보다 좁으면 가운데(margin auto) · 넓으면 CSS가 왼쪽 0으로 둔다 — 손짓 계산(liveScale의 pl)과 같은 규칙이다. */}
      <div data-zoom-layer="" style={{ width: w + gap * 2, paddingTop: gap, margin: '0 auto' }}>
        {fit > 0 && pages.map((p, i) => (
          <img key={p.url} src={p.url} alt={`${i + 1}쪽`} draggable={false}
            style={{ width: w, height: Math.round(w * p.ratio), margin: `0 ${gap}px ${gap}px` }}
            className="block max-w-none bg-white shadow-sm" />
        ))}
      </div>
    </div>
  );
}
