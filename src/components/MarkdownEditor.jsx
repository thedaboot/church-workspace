import { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import { Placeholder } from '@tiptap/extension-placeholder';
// 노드·마크(StarterKit·형광펜·체크리스트·이미지)는 한 벌이다 — 같이 쓰기가 마크다운에서
// 문서를 심을 때 같은 스키마를 써야 해서 거기로 옮겼다(services/editorSchema.js 머리말)
import { bodyExtensions } from '../services/editorSchema.js';
import {
  Bold, Italic, Underline, Strikethrough, Highlighter,
  Heading1, Heading2, Heading3, Heading4, List, ListOrdered, ListTodo, Link2, Unlink, Loader2, Minus,
} from 'lucide-react';
import { mdToDoc, docToMd } from '../services/markdown.js';
import { uploadContentImage } from '../services/cloud.js';
import { showToast } from './Toast.jsx';
import { failText } from '../services/errorText.js';
import { useAnchoredPos, popMotion } from './ConfirmPopover.jsx';
import { isMobileViewport, keepVisible, imeComposing } from '../utils.js';
import { downscaleImage, BODY_MAX_DIM } from '../services/image.js';
import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { createRoot } from 'react-dom/client';
import { LineCards } from './RichText.jsx';
import { Slice, Fragment } from '@tiptap/pm/model';
import { BTN } from './buttons.js';

// 제목에서 Enter를 치면 **본문으로 떨어진다.** 기본 동작은 같은 제목이 이어지는데,
// 제목을 연달아 쓰는 일은 거의 없고 대개 그 아래에 내용을 적는다(사용자 지적
// 2026-08-30 — H1~H4 전부). 불릿·번호·체크는 그대로 이어진다: 그건 같은 종류가
// 연달아 오는 것이 정상이고, 빈 항목에서 Enter를 치면 TipTap이 알아서 빠져나온다.
// **어디서 치든 다음 줄은 본문이다**(사용자 결정 2026-08-30 — 처음에는 줄 끝에서만
// 그렇게 했는데 가운데서도 같기를 원했다). 제목을 연달아 쓰는 일은 거의 없다.
// splitBlock({ keepMarks: true })라야 형광펜·굵기 같은 서식이 따라온다 —
// 그냥 splitBlock이면 뒤쪽이 맨 글자가 된다.
// setNode는 **가른 뒤**에 부른다: 먼저 부르면 앞쪽 제목까지 본문이 된다.
const exitHeading = (editor) => editor.chain()
  .splitBlock({ keepMarks: true })
  // **줄 끝에서는 splitBlock이 이미 문단을 만들어 놓는다.** 그때 setNode를 또 부르면
  // "바꿀 것이 없다"며 false가 나오고, 그 false가 이 단축키의 반환값이 되어
  // ProseMirror가 **기본 Enter를 한 번 더 돌린다** → 빈 문단이 하나 더 생겼다
  // (사용자 지적 2026-08-30 — "줄바꿈이 두 번 된다"). 가운데서 가른 경우에는
  // 뒤쪽이 제목 그대로라 setNode가 실제로 일을 한다 — 그때만 부른다.
  .command(({ state, commands }) =>
    state.selection.$from.parent.type.name === 'paragraph' || commands.setNode('paragraph'))
  .run();

const HeadingExit = Extension.create({
  name: 'headingExit',
  addKeyboardShortcuts() {
    return {
      Enter: () => (this.editor.isActive('heading') ? exitHeading(this.editor) : false),
    };
  },
});

// 저장 형식(한 줄 = 한 블록)이 담지 못하는 모양을 **쓰는 자리에서 만들지 않는다**(2026-09-25 감사).
//  · 제목·목록·체크 안 Shift+Enter(줄 안 줄바꿈): 저장하면 둘째 줄이 그 블록 밖 문단으로
//    떨어졌다. 그 자리에서는 Enter와 같게 한다 — 제목은 아래 본문으로, 목록·체크는 새 항목.
//    (저장 쪽도 그 자리의 줄바꿈을 공백으로 적는다 · markdown.js serializeInlineContent)
//  · 목록 안 Tab(들여 중첩): 읽는 쪽이 들여쓰기를 보지 않아 다시 열면 평평했다. 들이지 않는다.
// 문단 안 Shift+Enter는 그대로다 — 줄바꿈 N개는 저장에서도 N줄이다.
// 멘션 목록이 떠 있을 때의 Tab은 editorProps.handleKeyDown이 먼저 가져간다(키맵보다 앞선다).
const BlockBreaks = Extension.create({
  name: 'blockBreaks',
  priority: 1000,   // HardBreak(Shift-Enter)·ListItem(Tab)보다 먼저
  addKeyboardShortcuts() {
    const lineBreak = () => {
      const { editor } = this;
      if (editor.isActive('heading')) return exitHeading(editor);
      if (editor.isActive('taskItem')) return editor.commands.splitListItem('taskItem');
      if (editor.isActive('listItem')) return editor.commands.splitListItem('listItem');
      return false;
    };
    return {
      'Shift-Enter': lineBreak,
      'Mod-Enter': lineBreak,
      Tab: () => this.editor.isActive('listItem'),
    };
  },
});

// 정해진 중제목은 **편집기 안에서 지워지지 않는다** (사용자 결정 2026-09-10 —
// "아예 수정 창에서부터 그 중제목은 고정해달라는거야"). 저장할 때 되살리는 길
// (services/noteTemplate.js ensureNoteSections)은 저장된 글만 지키므로, 쓰는 동안에는
// 제목이 사라져 보였다.
//
// **막는 방식**: 트랜잭션이 끝난 문서에서 정해진 제목이 하나라도 없어지면 그 트랜잭션을
// 물린다(filterTransaction). 그러면 백스페이스·전체 선택 후 입력·제목 글자 고치기가
// 전부 아무 일도 하지 않는다 — 그것이 '고정'이다. 본문(제목 아래 글)은 그대로 자유롭다.
//
// **딸린 함정 하나**: 바깥에서 value가 바뀌어 문서를 통째로 교체할 때도(setContent)
// 트랜잭션이 돈다. 옛 노트에는 그 제목이 없을 수 있어서 그때 물리면 **편집기가 새 글을
// 못 받는다**. 그래서 교체하는 동안에는 `bypass()`로 통과시킨다(아래 replacingRef).
const LockedHeadings = Extension.create({
  name: 'lockedHeadings',
  addOptions() { return { titles: [], bypass: () => false }; },
  addProseMirrorPlugins() {
    const { titles, bypass } = this.options;
    if (!titles || !titles.length) return [];
    const found = (doc) => {
      const set = new Set();
      doc.descendants((node) => {
        if (node.type.name !== 'heading') return true;
        const t = node.textContent.trim();
        if (titles.includes(t)) set.add(t);
        return false;      // 제목 안으로는 더 안 들어간다
      });
      return set;
    };
    // **도막마다 쓸 줄이 하나는 있어야 한다**(2026-09-25 감사 1). `나의 결단` 아래 빈 줄에서
    // 백스페이스를 치면 그 문단이 지워지고 커서가 잠긴 제목 끝으로 올라갔다 — 거기서 친 글은
    // 제목을 바꾸는 일이라 위 filterTransaction이 **조용히 버렸다**(쓰는데 아무것도 안 써진다).
    // 두 겹으로 막는다: ① 그 자리의 백스페이스·Delete는 아무 일도 하지 않는다(커서가 줄에 남는다)
    // ② 그래도 다른 길(범위 지우기·잘라내기)로 잠긴 제목 바로 뒤가 제목이나 문서 끝이 되면
    // 빈 문단 하나를 도로 끼운다. mdToDoc이 '제목으로 끝나면 빈 문단'을 붙이는 것과 같은 규칙을
    // 쓰는 동안에도 지키는 것이다.
    const isLocked = (node) => node?.type.name === 'heading' && titles.includes(node.textContent.trim());
    const loneLine = (state) => {
      const { selection, doc } = state;
      const { $from } = selection;
      if (!selection.empty || $from.depth !== 1) return false;
      const para = $from.parent;
      if (para.type.name !== 'paragraph' || para.content.size) return false;
      const i = $from.index(0);
      const next = i + 1 < doc.childCount ? doc.child(i + 1) : null;
      return i > 0 && isLocked(doc.child(i - 1)) && (!next || next.type.name === 'heading');
    };
    return [new Plugin({
      filterTransaction: (tr, state) => {
        if (!tr.docChanged || bypass()) return true;
        const before = found(state.doc);
        // 아직 하나도 없으면 막지 않는다 — 빈 편집기·옛 노트에 제목을 심는 길이 필요하다
        if (!before.size) return true;
        const after = found(tr.doc);
        for (const t of before) if (!after.has(t)) return false;
        return true;
      },
      props: {
        handleKeyDown: (view, event) => {
          if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
          return loneLine(view.state);
        },
      },
      appendTransaction: (trs, _old, state) => {
        if (!trs.some(t => t.docChanged)) return null;
        const at = [];
        state.doc.forEach((node, offset, index) => {
          if (!isLocked(node)) return;
          const next = index + 1 < state.doc.childCount ? state.doc.child(index + 1) : null;
          if (!next || next.type.name === 'heading') at.push(offset + node.nodeSize);
        });
        if (!at.length) return null;
        const tr = state.tr;
        for (const pos of at.reverse()) tr.insert(pos, state.schema.nodes.paragraph.create());
        return tr;
      },
    })];
  },
});

// 수정 화면에도 보기 화면과 같은 줄 아래 카드(업무 · 유튜브 · 링크 — RichText LineCards)를 세운다(사용자 요청 2026-11-02).
// 주소가 든 글줄마다 그 블록 **뒤**에 위젯 하나 — 글 안이 아니라서 커서·저장(docToMd)에 끼지 않는다.
// 줄 글자는 저장 모양처럼 링크를 `[글](주소)`로 적는다 — 보기가 받는 줄과 같아야 같은 카드가 선다.
const lineMd = (node) => {
  let s = '';
  node.forEach((c) => {
    if (!c.isText) return;
    const link = c.marks.find(m => m.type.name === 'link');
    s += link ? `[${c.text}](${link.attrs.href})` : c.text;
  });
  return s.trim();
};
const cardWidget = (text) => () => {
  const dom = document.createElement('div');
  dom.className = 'editor-line-cards';
  dom.contentEditable = 'false';
  const root = createRoot(dom);
  // 편집기는 MarkdownEditor가 그리는 도중에 서므로 그 자리에서 다른 뿌리를 그리면 React가 막는다 — 한 박자 뒤에
  queueMicrotask(() => root.render(<LineCards text={text} />));
  dom.cardRoot = root;
  return dom;
};
const LineCardWidgets = Extension.create({
  name: 'lineCardWidgets',
  addProseMirrorPlugins() {
    const build = (doc) => {
      const out = [];
      doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;
        const text = lineMd(node);
        if (/https?:\/\//.test(text)) {
          out.push(Decoration.widget(pos + node.nodeSize, cardWidget(text), {
            key: `cards:${text}`, side: 1, ignoreSelection: true, stopEvent: () => true,
            // 그리는 도중 unmount하면 React가 경고한다 — 한 박자 뒤에
            destroy: (dom) => { const r = dom.cardRoot; if (r) setTimeout(() => r.unmount()); },
          }));
        }
        return false;
      });
      return DecorationSet.create(doc, out);
    };
    return [new Plugin({
      state: { init: (_c, state) => build(state.doc), apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old) },
      props: { decorations(state) { return this.getState(state); } },
    })];
  },
});

// ============================================================================
// 노션식 WYSIWYG 상세 내용 에디터 (TipTap)
// ----------------------------------------------------------------------------
// - 쓰는 자리에서 굵게는 굵게로, 이미지는 이미지로 보인다(별도 미리보기 없음)
// - 저장 형식은 여전히 우리 마크다운 서브셋 문자열: 로드 시 md→doc,
//   변경 시 doc→md로 직렬화해 onChange(md)로 올린다 (services/markdown.js)
// - @멘션은 텍스트 기반 유지(뷰어 RichText가 렌더) — 제안 팝오버만 에디터용으로 이식
// - 우리 서브셋에 없는 기능(인용·코드블록·구분선)은 아예 비활성화해
//   "쓸 수 있는 것 = 저장할 수 있는 것"을 일치시킨다
// ============================================================================
// 본문 이미지 줄이기는 services/image.js가 한다(첨부와 같은 코드를 쓴다).

// 서식 바가 멈추는 자리 = **스크롤 통 안에서 위에 붙어 있는 것들의 높이**.
// 업무 창은 머리줄이 `sticky top-0`이라, 0으로 두면 바가 머리줄 **위로 올라가 겹친다**
// (2026-08-30에 실제로 그렇게 나갔다 — 사용자 지적 "아예 헤더로 가면 어떻게 해").
// 높이를 재서 그만큼 내려 세운다: 머리줄 높이는 글자 크기·창 폭에 따라 달라져서
// 상수로 박으면 어느 폭에선가 반드시 어긋난다.
// z는 머리줄(z-10)보다 낮게 둔다 — 혹시 겹치더라도 머리줄이 이긴다.
//
// **통을 찾는 규칙은 브라우저의 규칙과 같아야 한다**(2026-09-07). 예전에는 `auto|scroll`만
// 보고 지나쳤는데, sticky가 실제로 멈추는 자리는 **가장 가까운 스크롤 컨테이너**이고 거기에는
// `hidden`도 들어간다(스크롤 막대만 없을 뿐 스크롤 상자다 — `clip`만 아니다). 그 상자를
// 지나쳐 더 위의 통을 재면 **브라우저가 붙이는 자리와 우리가 계산한 자리가 서로 다른 상자
// 기준**이 되어, 바가 엉뚱한 높이에서 멈추거나 아예 안 붙은 것처럼 보인다.
// 업무 창은 `overflow-hidden` 껍데기가 스크롤 통보다 **바깥**이라 답이 예전과 같다.
//
// **찾은 통을 같이 돌려준다**(2026-09-11) — 바가 붙었는지 보는 관찰자가 같은 통을 봐야
// 하기 때문이다(붙었는지는 바와 센티넬의 거리로 재고, 그 스크롤은 document capture로 듣는다 —
// 아래 stuck 효과). 통은 `bg`(붙었을 때 바탕색)와 `top`을 정하는 데 쓴다.
//
// **통은 셋뿐이다** — 이 에디터가 서는 자리가 셋이기 때문이다(2026-09-11):
//  · **업무 창**(데스크톱 모달 안 `overflow-y-auto` 본문): 통 = 그 본문. 안에 `sticky top-0`
//    머리줄이 있어 `top`은 그 높이(≈53), `bg`는 본문의 `bg-surface`, `root`는 그 본문이다.
//  · **페이지**(예배 노트·묵상 노트 — App의 `main`): 통 = main. 안에 머리줄이 없어 `top`은
//    `-paddingTop`(위 패딩만큼 올려 창 머리줄에 붙인다), `bg`는 카드/바탕색, `root`는 main이다.
//    처음에는 관찰자(IntersectionObserver)로 판정했는데 여기서 어긋났다 — 지금은 거리 판정이다(아래).
//    **모바일도 같은 길이다**(2026-09-11 결정) — `MobileTopBar`는 `main` **밖**의 형제라
//    `-paddingTop`으로 올려 세우면 그 바로 밑이 곧 붙는 자리다.
//  · **모바일 풀스크린 업무 창**(창이 화면을 다 덮는 판): 통은 그 창의 본문이고 머리줄이
//    통 **밖**(`shrink-0`)이라 여기서도 머리줄 높이가 0으로 잡힌다 — `-paddingTop`(`p-5`)만큼
//    올리면 통의 테두리 상자 위, 즉 창 머리줄 바로 밑이다. 데스크톱과 같은 계산 하나다.
function useStickyTop(ref) {
  const [pos, setPos] = useState({ top: 0, bg: '', box: null });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // 이 에디터를 품은 스크롤 통을 찾는다(업무 창 본문 · 페이지 안 편집기는 App의 main)
    let box = el.parentElement;
    while (box && box !== document.body) {
      const oy = getComputedStyle(box).overflowY;
      if (oy !== 'visible' && oy !== 'clip') break;
      box = box.parentElement;
    }
    // 붙었을 때 깔 **바탕색** — 바가 놓인 통의 색이다(사용자 결정 2026-09-11: 붙으면
    // 상자가 아니라 줄). 업무 창 본문은 `bg-surface`, 페이지 노트는 그 카드/바탕이라
    // 상수로 박을 수 없다 — 색이 있는 첫 조상까지 올라가 그 색을 그대로 쓴다.
    // 투명 판정은 알파만 본다(`rgb(255,255,0)`처럼 끝이 `,0)`인 불투명 색이 있다).
    const clear = (c) => {
      if (!c || c === 'transparent') return true;
      const open = c.indexOf('(');
      if (open < 0) return false;
      const inside = c.slice(open + 1, c.lastIndexOf(')'));
      const slash = inside.indexOf('/');
      const parts = inside.split(',');
      const raw = slash >= 0 ? inside.slice(slash + 1) : (parts.length === 4 ? parts[3] : '1');
      const n = parseFloat(raw);
      return Number.isFinite(n) && n === 0;
    };
    const bgOf = () => {
      for (let n = el.parentElement; n; n = n.parentElement) {
        const c = getComputedStyle(n).backgroundColor;
        if (!clear(c)) return c;
      }
      return '';
    };
    // 값이 그대로면 **같은 객체를 돌려준다** — 매번 새 객체를 담으면 ResizeObserver가
    // 도는 족족 리렌더가 돈다(예전에 숫자 하나였을 때는 저절로 막혔다).
    const put = (top, bg) => setPos(p => (p.top === top && p.bg === bg && p.box === box ? p : { top, bg, box }));
    const calc = () => {
      const bg = bgOf();
      if (!box || box === document.body) { put(0, bg); return; }
      // 통 안에서 **위(top:0)에 붙는** 것들 중 에디터보다 앞에 있는 것의 높이.
      // 직계 자식만 보면 안 된다 — 모달 구조가 폭에 따라 달라져서 머리줄이 한 겹
      // 더 안쪽에 있는 경우가 있다(모바일에서 그래서 0이 나왔다).
      // **에디터 안쪽은 세면 안 된다.** 서식 바 자신이 처음에는 top:0이라 이 그물에
      // 걸렸고, 자기 키(37px)만큼 자기를 내려 세웠다 — 데스크톱은 머리줄(53px)이 더 커서
      // 가려졌고 머리줄이 없는 모바일에서만 본문 한가운데에 떴다(사용자 지적 2026-08-30).
      // `compareDocumentPosition`으로 **완전히 앞에 있는 것**만 고른다:
      // FOLLOWING이면서 CONTAINED_BY가 아니어야 서로 품지 않는 앞선 형제다.
      const AHEAD = Node.DOCUMENT_POSITION_FOLLOWING;
      const INSIDE = Node.DOCUMENT_POSITION_CONTAINED_BY;
      let h = 0;
      for (const node of box.querySelectorAll('*')) {
        const rel = node.compareDocumentPosition(el);
        if (!(rel & AHEAD) || (rel & INSIDE)) continue;
        const cs = getComputedStyle(node);
        if (cs.position !== 'sticky' || parseFloat(cs.top || '0') !== 0) continue;
        h = Math.max(h, node.getBoundingClientRect().height);
      }
      // sticky의 `top`은 통의 **콘텐츠 상자** 위에서 잰다 — 통에 위쪽 패딩이 있으면
      // 0으로 둬도 그 패딩만큼 내려 서고, 그 틈으로 본문 글자가 지나가 보인다
      // (모바일 업무 창은 본문 통이 `p-5`다). 머리줄이 없으면 패딩만큼 **올려** 세워
      // 창 머리줄에 딱 붙인다. 머리줄이 있으면 그 머리줄도 같은 기준으로 서므로
      // 높이를 그대로 쓰면 된다(데스크톱은 예전과 같은 값이다).
      const pad = parseFloat(getComputedStyle(box).paddingTop || '0') || 0;
      put(Math.round(h > 0 ? h : -pad), bg);
    };
    calc();
    // **한 번 재고 끝내면 안 된다.** 통이 커지는 것 말고도 다시 재야 하는 일이 있다:
    //  · 편집기가 늦게 마운트되거나(lazy) 읽기 모드에서 `display:none`으로 숨어 있다가
    //    '수정'으로 드러난다 — 그때 첫 calc은 폭 0짜리 상자에서 돌았다(QT 묵상이 그렇다).
    //  · 창 폭이 바뀌면 머리줄 높이와 통의 padding(`pt-2.5` → `md:pt-3.5`)이 같이 바뀐다.
    // 그래서 통과 **편집기 자신**을 둘 다 보고, 창 크기 변화도 듣는다. min-height만 바뀌는
    // 계산이 아니라 값 하나를 setState하는 것뿐이라 되풀이(재기 → 커짐 → 다시 재기)가 없다.
    const ro = new ResizeObserver(calc);
    if (box && box !== document.body) ro.observe(box);
    ro.observe(el);
    window.addEventListener('resize', calc);
    return () => { ro.disconnect(); window.removeEventListener('resize', calc); };
  }, [ref]);
  return pos;
}

// `lockedHeadings` — 지워지지 않는 중제목 목록(노트의 도막 이름). **편집기를 만들 때
// 한 번 읽는다** — 화면마다 고정이라 바뀌지 않는다(예배 노트 넷 · QT 셋).
//
// `tools` — 서식 바에 무엇을 두는지. 기본 `'all'`(업무 상세)은 전부이고, `'note'`(예배
// 노트·묵상 노트)는 **제목(H1~H4)·구분선·링크를 뺀다** — 제목은 2026-09-10, 구분선·링크는
// 2026-09-11의 사용자 결정이다("불렛과 번호, 체크박스는 남겨두고 구분선이랑 링크 서식은
// 제거"). 도막 제목이 고정이라 제목을 새로 만들 일이 없고(단계를 바꾸면 그 도막이 종이에서
// 라벨로 안 올라가는 것처럼 보인다), 종이에는 선을 긋지 않으며 링크도 쓰지 않는다.
//
// `collab` — 업무 본문 같이 쓰기(0084 · services/coedit/index.js `openCoedit`이 주는 `co.collab`).
// **없으면 예전과 한 글자도 다르지 않다**(예배 노트·말씀 화면은 안 넘긴다). 있으면
// StarterKit의 되돌리기를 끄고 Collaboration + CollaborationCaret을 끼우며, `value`는 처음에도
// 나중에도 보지 않는다. 확장은 부르는 쪽이 만들어 넘긴다 — 그래야 yjs가 이 부품의 조각에
// 실리지 않고 같이 쓰기를 여는 순간에만 받아진다. 편집기를 만들 때 한 번 읽는다(바꾸려면 다시 마운트).
//
// `frame` — 편집 칸을 감싸는 틀. 받으면 `frame(<EditorContent/>)`로 그 안에 넣는다.
// 노트가 이것으로 **종이 안에서 쓰기**를 만든다(components/paper.jsx `NotePaper`).
// 서식 바는 틀 **밖·위**에 그대로 남는다 — sticky로 따라 내려오는 것이 그 자리다.
export function MarkdownEditor({
  value, onChange, members = [], cloudMode = false, placeholder, className = '',
  lockedHeadings = [], tools = 'all', frame = null, collab = null, cards = false,
}) {
  const lastEmitted = useRef(value ?? '');
  // 문서를 통째로 교체하는 중인가 — 그때는 중제목 고정을 통과시킨다(LockedHeadings 머리말)
  const replacingRef = useRef(false);
  const editorRef = useRef(null);
  const cloudModeRef = useRef(cloudMode);
  const [uploading, setUploading] = useState(false);

  // 서식 바는 **모든 폭에서 같은 방식**이다 — 통 안에서 위에 붙는 sticky 하나(사용자 결정
  // 2026-09-11: "그냥 데스크톱처럼 똑같은 방식으로 모바일·태블릿에서도 되게"). 그래서
  // 이 부품에 폭 분기가 없다 — 자리는 useStickyTop 하나가 잰다.
  const wrapRef = useRef(null);

  // 멘션 상태 — editorProps 핸들러는 1회 생성 클로저라 ref로 읽는다
  const [mention, setMention] = useState(null); // { query, from, to, left, top }
  const [activeIdx, setActiveIdx] = useState(0);
  const mentionRef = useRef(null);
  const activeIdxRef = useRef(0);
  const suggestionsRef = useRef([]);
  const pickRef = useRef(() => {});

  useEffect(() => { cloudModeRef.current = cloudMode; }, [cloudMode]);
  useEffect(() => { mentionRef.current = mention; }, [mention]);
  useEffect(() => { activeIdxRef.current = activeIdx; }, [activeIdx]);

  const closeMention = useCallback(() => { setMention(null); setActiveIdx(0); }, []);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.toLowerCase();
    // 정확 일치 > 접두 일치 > 포함 순 — 동명 유사 이름("노준석"/"노준석_서브")에서 오선택 방지
    const rank = (n) => { const l = n.toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : 2; };
    // 목록은 max-h-48 안에서 스크롤된다 — 6명에서 자르면 뒷순번 사람이
    // 아예 없는 것처럼 보였다(담당자 선택기와 같은 판단).
    return [...new Set(members.filter(Boolean))].filter(n => n.toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ko'));
  }, [mention, members]);
  useEffect(() => { suggestionsRef.current = suggestions; }, [suggestions]);

  // 멘션 목록의 자리 — 댓글 칸 멘션(MentionInput)과 같은 `useAnchoredPos`다(2026-10-14 점검 · PITFALLS 47-b).
  // 예전에는 늘 커서 **아래**(top: 커서 + 4)라 키보드가 떠 있으면 목록이 키보드 밑으로 들어갔다. 이제 보이는 창
  // (visualViewport)에 남은 자리로 위/아래를 고르고 화면 안에 가둔다. 앵커는 커서 자리를 **그때그때** 잰다 —
  // 목록이 떠 있는 동안 키보드가 올라오거나 통이 굴러도 따라온다(useAnchoredPos의 rAF 고리가 이 상자를 매 프레임 본다).
  const mentionPopRef = useRef(null);
  // 렌더에서 바로 든다 — mentionRef는 효과에서 옮겨져서, 목록이 처음 서는 레이아웃 효과에서는 아직 앞 값(null)이다
  const mentionNow = useRef(null);
  mentionNow.current = mention;
  const mentionAnchor = useRef({
    getBoundingClientRect: () => {
      const m = mentionNow.current;
      const view = editorRef.current?.view;
      let c = null;
      try { c = m && view ? view.coordsAtPos(m.to) : null; } catch { c = null; }
      if (!c) return { left: m?.left || 0, right: m?.left || 0, top: m?.top || 0, bottom: m?.top || 0, width: 0, height: 0 };
      return { left: c.left, right: c.right, top: c.top, bottom: c.bottom, width: c.right - c.left, height: c.bottom - c.top };
    },
  });
  const mentionOpen = !!mention && suggestions.length > 0;
  const [mentionPos, placeMention] = useAnchoredPos(mentionAnchor, mentionOpen, 176, 192, 8, mentionPopRef, { align: 'start' });
  // 글자를 칠수록 줄 수가 바뀐다 — 위로 선 목록은 높이가 바뀌면 커서에서 떨어져 뜨므로 다시 잰다(MentionInput과 같다)
  useLayoutEffect(() => { if (mentionOpen) placeMention(); }, [mentionOpen, suggestions.length, placeMention]);

  // 커서 앞 '@단어'를 감지해 제안 팝오버 위치를 잡는다
  const detectMention = useCallback((editor) => {
    const { state, view } = editor;
    const sel = state.selection;
    if (!sel.empty) { closeMention(); return; }
    const pos = sel.from;
    const text = state.doc.textBetween(sel.$from.start(), pos, '\n', '￼');
    const m = text.match(/(?:^|\s)@([^\s@]*)$/);
    if (!m) { closeMention(); return; }
    const query = m[1];
    let coords;
    try { coords = view.coordsAtPos(pos); } catch { closeMention(); return; }
    setMention({ query, from: pos - query.length - 1, to: pos, left: coords.left, top: coords.bottom });
    setActiveIdx(0);
  }, [closeMention]);

  // 게스트는 서버가 없다 — 같은 1600px 줄이기 뒤 blob 주소로 넣는다(v5 2묶음 · 이 탭에서만 보인다 · markdown IMAGE_LINE_RE)
  const uploadImage = useCallback(async (file) => {
    setUploading(true);
    try {
      const small = await downscaleImage(file, BODY_MAX_DIM);
      const url = cloudModeRef.current ? await uploadContentImage(small) : URL.createObjectURL(small);
      editorRef.current?.chain().focus().setImage({ src: url }).run();
    } catch (e) {
      console.error('[cloud] 본문 이미지 업로드 실패:', e);
      showToast(failText('이미지를 올리지 못했어요', e));
    } finally {
      setUploading(false);
    }
  }, []);

  const editor = useEditor({
    extensions: [
      // 같이 쓰기면 되돌리기를 Collaboration이 가져간다(위 collab 머리말)
      ...bodyExtensions({ undoRedo: !collab }),
      ...(collab ? collab.extensions : []),
      // dataAttribute 기본값은 'placeholder' — CSS content: attr(data-placeholder)와
      // 맞추기 위해 명시한다(index.css의 .tiptap 규칙과 한 쌍)
      Placeholder.configure({ placeholder: placeholder || '내용을 입력하세요...', dataAttribute: 'data-placeholder' }),
      HeadingExit,
      BlockBreaks,
      // 문서를 통째로 교체하는 중에는 통과시킨다(위 머리말의 함정)
      LockedHeadings.configure({ titles: lockedHeadings, bypass: () => replacingRef.current }),
      // 업무 본문만(보기가 ytCards로 카드를 그리는 자리) — 위 LineCardWidgets
      ...(cards ? [LineCardWidgets] : []),
    ],
    // 같이 쓰기면 문서는 Yjs가 채운다 — 여기서 또 넣으면 두 벌이 된다
    content: collab ? undefined : mdToDoc(value),
    autofocus: false, // 모바일에서 키보드가 즉시 올라오는 것 방지
    editorProps: {
      attributes: { class: 'tiptap outline-none' },
      handleKeyDown: (_view, event) => {
        const list = suggestionsRef.current;
        if (!mentionRef.current || !list.length) return false;
        // 한글 조합을 끝내는 Enter로 멘션을 고르지 않는다(utils.imeComposing)
        if (imeComposing(event)) return false;
        if (event.key === 'ArrowDown') { setActiveIdx(i => (i + 1) % list.length); return true; }
        if (event.key === 'ArrowUp') { setActiveIdx(i => (i - 1 + list.length) % list.length); return true; }
        if (event.key === 'Enter' || event.key === 'Tab') { pickRef.current(list[activeIdxRef.current]); return true; }
        if (event.key === 'Escape') { closeMention(); return true; }
        return false;
      },
      handlePaste: (view, event) => {
        const img = Array.from(event.clipboardData?.files || []).find(f => (f.type || '').startsWith('image/'));
        if (img) {
          event.preventDefault();
          uploadImage(img);
          return true;
        }
        // **글을 고른 채 주소를 붙여넣으면 그 글이 링크가 된다.** 가장 흔한 링크 넣기인데
        // 예전에는 고른 글이 주소로 갈아치워졌다(사용자 요청 2026-08-30 — "링크 넣는
        // 방식을 쉽게"). 고른 것이 없을 때는 손대지 않는다 — 생 URL은 평문으로 두는 것이
        // 이 에디터의 규칙이고(autolink: false) RichText가 알아서 링크로 그린다.
        const text = (event.clipboardData?.getData('text/plain') || '').trim();
        if (!text || view.state.selection.empty) return false;
        if (!/^https?:\/\/\S+$/i.test(text)) return false;
        event.preventDefault();
        editorRef.current?.chain().focus().setLink({ href: text }).run();
        return true;
      },
      // **평문 붙여넣기는 줄마다 문단, 빈 줄은 빈 문단이다**(2026-09-25 감사 7). 기본 파서는
      // 줄바꿈 여러 개를 한 번의 문단 가름으로 읽어서, 카카오톡·메모에서 붙인 글의 빈 줄이
      // 사라졌다. 줄 앞의 `#`·`-`·`1.`은 그냥 글자로 들어오고, 저장할 때 markdown.js가 막아
      // 두므로 다시 열어도 제목·목록이 되지 않는다(노트에서는 도막이 생기거나 옮겨지지 않는다).
      // 서식이 있는 붙여넣기(text/html)는 이 길을 타지 않는다 — 그쪽은 원래대로다.
      clipboardTextParser: (text, _$context, _plain, view) => {
        const { schema } = view.state;
        const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
        const nodes = lines.map(l => schema.nodes.paragraph.create(null, l ? schema.text(l) : null));
        return new Slice(Fragment.from(nodes), 1, 1);
      },
      handleDrop: (_view, event) => {
        const img = Array.from(event.dataTransfer?.files || []).find(f => (f.type || '').startsWith('image/'));
        if (!img) return false;
        event.preventDefault();
        uploadImage(img);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const md = docToMd(ed.getJSON());
      lastEmitted.current = md;
      onChange(md);
      detectMention(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => detectMention(ed),
    onBlur: () => { setTimeout(closeMention, 120); },
  });

  useEffect(() => { editorRef.current = editor; }, [editor]);

  // 서식 바가 통 위에 붙었나 — 붙으면 **상자가 아니라 줄**이 된다(사용자 결정
  // 2026-09-11 · 아래 Toolbar 머리말). 폭과 상관없이 모든 화면에서 같다.
  const [stuck, setStuck] = useState(false);
  const sentinelRef = useRef(null);
  const { top: stickyTop, bg: stuckBg, box: scrollBox } = useStickyTop(wrapRef);
  useEffect(() => {
    const el = sentinelRef.current;
    // 바는 **잴 때마다** 찾는다 — 편집기(useEditor)가 첫 렌더에서는 null이라 Toolbar가 아직
    // 없고, 그때 한 번 잡아 두면 영영 null이다(Puppeteer 390에서 stuck이 0에 굳어 있던 원인).
    const findBar = () => wrapRef.current?.querySelector('[data-editor-bar]');
    if (!el) { setStuck(false); return undefined; }
    // **붙었는지는 바와 센티넬의 거리로 잰다** — 관찰자(IntersectionObserver)가 아니다
    // (2026-09-12 · §6-9-aa). 관찰자는 `root`·`rootMargin`·통의 padding을 전부 맞춰야
    // 하고, 그래도 페이지 통(main)에서는 판정이 뒤집힌 채 굳는 일이 있었다(모바일 390에서
    // 붙었는데 상자 모양, 안 붙었는데 줄 모양 — Puppeteer 확인). 거리는 단순하다:
    // 센티넬은 바 바로 위 1px 줄이라 **안 붙었을 때 둘의 top 차이는 1px**이고, 붙으면 바가
    // 멈춘 채 센티넬만 위로 지나가 그 차이가 벌어진다. 어느 통이든, 어느 폭이든 같다.
    // 스크롤은 **document에서 capture로** 받는다 — scroll 이벤트는 버블링하지 않지만 capture
    // 단계는 어느 요소의 스크롤이든 지나간다. 통을 찾아 거기 리스너를 거는 길은 통이 늦게
    // 잡히면(첫 렌더) 창(window)에 걸려 main 스크롤을 못 듣는다(Puppeteer 390에서 실제로 그랬다).
    let raf = 0;
    const measure = () => {
      raf = 0;
      const bar = findBar();
      if (!bar) { setStuck(false); return; }
      const gap = bar.getBoundingClientRect().top - el.getBoundingClientRect().top;
      setStuck(gap > 2);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    onScroll();
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
    };
    // editor가 생기면(첫 렌더 뒤) 다시 걸어 바를 잡는다
  }, [stickyTop, scrollBox, editor]);

  const pick = useCallback((name) => {
    const m = mentionRef.current;
    if (!m || !editorRef.current || !name) return;
    editorRef.current.chain().focus().insertContentAt({ from: m.from, to: m.to }, `@${name} `).run();
    closeMention();
  }, [closeMention]);
  useEffect(() => { pickRef.current = pick; }, [pick]);

  // 외부에서 value가 바뀐 경우(AI 다듬기, 다른 업무 열기)만 문서를 교체
  // 같이 쓰기에서는 value를 보지 않는다 — 원본은 Yjs 문서이고, 바깥 값으로 통째로 갈면
  // 남이 쓰던 글까지 지운 것으로 퍼진다.
  useEffect(() => {
    if (!editor || collab) return;
    const incoming = value ?? '';
    if (incoming === lastEmitted.current) return;
    if (incoming === docToMd(editor.getJSON())) return;
    lastEmitted.current = incoming;
    // 교체하는 동안에는 중제목 고정을 통과시킨다 — 옛 노트에 그 제목이 없으면
    // 그 트랜잭션이 물려서 새 글이 들어오지 못한다(LockedHeadings 머리말)
    replacingRef.current = true;
    try { editor.commands.setContent(mdToDoc(incoming), { emitUpdate: false }); }
    finally { replacingRef.current = false; }
  }, [value, editor, collab]);

  // 툴바 활성 상태 — 필요한 불리언만 구독해 타이핑마다 전체 리렌더되지 않게
  const active = useEditorState({
    editor,
    selector: ({ editor: ed }) => ed ? {
      bold: ed.isActive('bold'), italic: ed.isActive('italic'), underline: ed.isActive('underline'),
      strike: ed.isActive('strike'), highlight: ed.isActive('highlight'), link: ed.isActive('link'),
      h1: ed.isActive('heading', { level: 1 }), h2: ed.isActive('heading', { level: 2 }),
      h3: ed.isActive('heading', { level: 3 }), h4: ed.isActive('heading', { level: 4 }),
      bullet: ed.isActive('bulletList'), ordered: ed.isActive('orderedList'),
      todo: ed.isActive('taskList'),
    } : {},
  }) || {};

  // 빈 공간을 눌러도 글이 써진다 — 예전에는 글자가 있는 자리를 정확히 눌러야 커서가
  // 잡혀서, 아래 여백을 누르면 아무 일도 안 일어났다(사용자 지적 2026-08-30).
  // .tiptap이 아닌 곳(감싸개의 패딩·남는 높이)을 누른 경우에만 문서 끝으로 보낸다 —
  // 안 그러면 글 가운데를 눌러 커서를 옮기는 정상 동작을 뺏는다.
  //
  // **틀 안의 입력 칸은 건드리지 않는다**(2026-09-11 · §6-32-y). 틀(frame)이 들어오면서
  // 이 감싸개 안에 편집기 말고 **누를 것**이 생겼다 — 묵상 노트의 제목 칸이 그렇다
  // (paper.jsx PaperNoteHead). 그것까지 여기서 preventDefault로 막고 포커스를 편집기
  // 끝으로 보내 버려서, 실기기에서 제목 칸을 눌러도 커서가 안 잡혔다(사용자 지적
  // 2026-09-11 — "제목 미정 글자만 있고 못 고친다"). 스스로 포커스를 받는 것들은 그대로 둔다.
  const SELF_FOCUS = 'input, textarea, button, a, [contenteditable], select, label';
  const focusEnd = (e) => {
    if (!editor || e.target.closest('.tiptap') || e.target.closest(SELF_FOCUS)) return;
    e.preventDefault();                       // 눌린 자리에서 선택이 시작되지 않게
    editor.chain().focus('end').run();
  };

  return (
    <div ref={wrapRef} className="relative">
      {/* 센티넬 — 서식 바가 '붙었는지'를 이걸로 잰다(Injoy 글쓰기와 같은 방식).
          붙으면 바는 멈추고 이 줄만 위로 지나가므로 둘의 거리가 곧 '붙었나'다(위 stuck 효과). */}
      <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      {/* 바는 **제자리에 그대로 둔다** — sticky는 문서 흐름 안에 있어야 붙는다.
          모바일에서 body로 빼 화면 아래에 고정하던 길은 2026-09-11에 걷었다(§6-9-aa-4). */}
      <Toolbar
        editor={editor} active={active} uploading={uploading} tools={tools}
        stuck={stuck} top={stickyTop} stuckBg={stuckBg} />
      {/* onMouseDown이라야 한다 — click은 선택이 이미 끝난 뒤라 커서가 안 옮겨진다.
          틀(frame)이 있으면 편집 칸이 그 안에 든다 — 종이 여백을 눌러도 focusEnd가
          도는 것은 그대로다(`.tiptap` 밖이면 문서 끝으로 보낸다). */}
      <div className={className} onMouseDown={focusEnd}>
        {frame ? frame(<EditorContent editor={editor} />) : <EditorContent editor={editor} />}
      </div>
      {/* 자리를 커서가 정한다(인라인 left/top) — transition-none이 없으면 duration-150이 top/left까지
          전이시켜 목록이 커서를 150ms 늦게 미끄러져 따라온다(PITFALLS 17-b) */}
      {mentionOpen && (
        <div
          ref={mentionPopRef}
          style={{ position: 'fixed', left: mentionPos.left, top: mentionPos.top, ...popMotion(mentionPos) }}
          className="z-[80] w-max min-w-[9rem] max-w-[min(16rem,calc(100vw-2rem))] max-h-48 overflow-y-auto bg-surface border border-line rounded-lg shadow-elevated p-1 transition-none dc-pop"
        >
          {suggestions.map((name, i) => (
            <button
              key={name} type="button"
              // 방향키로 목록 밖까지 내려가도 활성 항목이 보이게
              ref={i === activeIdx ? keepVisible : null}
              onMouseDown={(e) => { e.preventDefault(); pick(name); }}
              // text-[13px]: 담당자 선택기·더보기 메뉴와 같은 크기(14px는 본문 옆에서 커 보였다)
              className={`w-full flex items-center gap-2 px-2 py-2 rounded-md text-left text-[13px] transition-colors ${i === activeIdx ? 'bg-surface-hover text-fg' : 'text-fg-muted hover:bg-surface-hover'}`}
            >
              <span className="text-accent-text font-semibold shrink-0">@</span>
              <span className="truncate">{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 툴바 ────────────────────────────────────────────────────────────────────

function Toolbar({
  editor, active, uploading, tools = 'all',
  stuck = false, top = 0, stuckBg = '',
}) {
  // 노트 한 벌 — 제목·구분선·링크가 빠지고 글자 서식과 목록 셋만 남는다(머리말의 `tools`)
  const note = tools === 'note';
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState('');
  // 단축키가 부르는 자리 — 훅은 early return보다 위에 있어야 하고 openLink는 아래에 있다
  const openLinkRef = useRef(null);
  const linkBtnRef = useRef(null);
  const linkRootRef = useRef(null);
  const [linkPos, placeLink] = useAnchoredPos(linkBtnRef, linkOpen, 256, 110);

  useEffect(() => {
    if (!linkOpen) return;
    const onDown = (e) => { if (linkRootRef.current && !linkRootRef.current.contains(e.target)) setLinkOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setLinkOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [linkOpen]);

  // Ctrl/⌘+K — 글을 고른 채 누르면 바로 주소 칸이 열린다(어느 편집기나 이 자리다).
  // 에디터 DOM에 건다 — window에 걸면 업무 창 밖에서도 잡힌다.
  useEffect(() => {
    if (!editor || note) return undefined;
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      openLinkRef.current?.();
    };
    // **`editor.view`는 뷰가 붙기 전에는 게터가 던진다** — 옵셔널 체이닝으로 못 막는다.
    // 처음 렌더에서 실제로 터져서 업무 수정 창이 통째로 오류 화면이 됐다(2026-08-30).
    // 붙었을 때 한 번 더 붙여 본다('create'는 뷰가 생긴 뒤에 온다).
    let dom = null;
    const attach = () => {
      if (dom) return;
      try { dom = editor.view.dom; } catch { dom = null; return; }
      dom.addEventListener('keydown', onKey);
    };
    attach();
    editor.on('create', attach);
    return () => { editor.off('create', attach); dom?.removeEventListener('keydown', onKey); };
  }, [editor, note]);

  if (!editor) return null;
  const chain = () => editor.chain().focus();

  // 고른 글자 — 팝오버에 "무엇에 링크를 거는지" 그대로 보여준다.
  // 예전에는 주소 칸만 있어서, 고른 것이 없을 때 무엇이 생기는지 눌러 봐야 알았다.
  const { from, to, empty } = editor.state.selection;
  const picked = empty ? '' : editor.state.doc.textBetween(from, to, ' ').trim();

  const openLink = () => {
    // 이미 링크가 걸린 자리면 그 주소를 채워 둔다 — 고치는 것이 흔한 일인데
    // 빈 칸이 뜨면 주소를 다시 찾아 와야 했다
    setHref(editor.getAttributes('link')?.href || '');
    placeLink();
    setLinkOpen(o => !o);
  };
  openLinkRef.current = openLink;

  const applyLink = () => {
    const url = href.trim();
    if (!url) return;
    // 사람은 `naver.com`이라고 적는다 — https를 알아서 붙인다.
    // 메일 주소는 mailto:로(그것도 링크다).
    const full = /^(https?:\/\/|mailto:)/i.test(url)
      ? url
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
    if (editor.state.selection.empty) {
      // 고른 것이 없으면 주소를 글자로 넣고 그 글자에 링크를 건다
      // 글자에는 `mailto:`를 빼고 메일 주소만 보인다(링크 주소에만 붙는다)
      chain().insertContent({ type: 'text', text: full.replace(/^mailto:/i, ''), marks: [{ type: 'link', attrs: { href: full } }] }).run();
    } else {
      chain().setLink({ href: full }).run();
    }
    setHref(''); setLinkOpen(false);
  };

  // 이름은 title이 아니라 data-tip + aria-label — 툴팁은 components/Tip.jsx 한 벌(UI 다듬기 2차 M6 · 옆 버튼으로 옮기면 바로 뜬다 · PITFALLS 74-a).
  // title을 같이 두면 브라우저 기본 툴팁이 겹쳐 뜬다. 검사(word · worship)는 `button[data-tip]`으로 버튼을 센다.
  const TB = ({ on, onClick, title, children }) => (
    <button
      type="button" data-tip={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={onClick}
      className={`h-7 w-7 flex items-center justify-center rounded-md transition active:scale-95 shrink-0 ${on ? 'bg-surface-hover text-fg' : 'hover:bg-surface-hover text-fg-muted'}`}
    >{children}</button>
  );

  // **붙으면 상자가 아니라 줄이 된다**(사용자 결정 2026-09-11 — 글 위에 상자가 얹혀 떠
  // 있는 것처럼 보였고, 노트 종이에서는 인디고 마스트가 그 밑으로 지나갔다).
  // 붙은 상태에서는 둥근 모서리·양옆·위 선을 걷고 **아래 가는 선 하나 + 연한 그림자**만
  // 남기며, 배경은 그 통의 바탕색(useStickyTop이 재 온다)이라 평평하게 눕는다.
  // 2026-08-30의 "그림자도 없이"는 여기서 갱신됐다 — 상자를 지우는 대신 글과 바를 가르는
  // 표시가 하나는 있어야 한다. 배경은 두 상태 모두 **완전 불투명**이다(블러 금지 · §6-9-aa):
  // 반투명이면 밑으로 지나가는 글이 비쳐 바가 글자 위에 얹힌 것처럼 보인다.
  //
  // **모든 폭에서 이 한 벌이다**(사용자 결정 2026-09-11 — "그냥 데스크톱처럼 똑같은 방식으로
  // 모바일·태블릿에서도"). 모바일만 화면 아래(키보드 위)에 fixed로 세우던 갈래는 실기기
  // 아이폰에서 `visualViewport` 계산이 키보드 위에 서지 않아 걷었다(§6-9-aa-4).
  // overflow-x-auto: 좁은 화면에서 버튼이 줄바꿈으로 두 줄이 되면 바가 본문을 가린다 —
  // 같은 종류가 이어지는 줄이라 가로 스크롤이 §8에 걸리지 않는다(프로젝트 탭과 같은 결).
  const EASE = 'var(--ease-out-quint)';
  return (
    <div
      data-editor-bar="sticky"
      data-stuck={stuck ? '1' : '0'}
      style={{
        top,
        transition: `background-color .15s ${EASE}, border-color .15s ${EASE}, border-radius .15s ${EASE}, box-shadow .15s ${EASE}`,
        ...(stuck && stuckBg ? { background: stuckBg } : null),
      }}
      className={`flex items-center gap-0.5 overflow-x-auto scrollbar-hide x-scroll-lock bg-surface-2 sticky z-[5] px-1.5 py-1 border border-line ${
        stuck ? 'rounded-none border-x-0 border-t-0 shadow-soft' : 'rounded-t-md border-b-0'
      }`}
    >
      <TB on={active.bold} onClick={() => chain().toggleBold().run()} title="굵게"><Bold size={14} /></TB>
      <TB on={active.italic} onClick={() => chain().toggleItalic().run()} title="기울임"><Italic size={14} /></TB>
      <TB on={active.underline} onClick={() => chain().toggleUnderline().run()} title="밑줄"><Underline size={14} /></TB>
      <TB on={active.strike} onClick={() => chain().toggleStrike().run()} title="취소선"><Strikethrough size={14} /></TB>
      <TB on={active.highlight} onClick={() => chain().toggleHighlight().run()} title="형광펜"><Highlighter size={14} /></TB>
      {/* 제목 묶음 — **노트에서는 빠진다**(`tools="note"` · 사용자 결정 2026-09-10).
          도막 제목이 고정이라 제목을 만들 일이 없고, 그 앞의 구분선도 이 묶음의 것이라
          같이 걷는다. `tests/word`가 노트 바에 `data-tip="제목 1"`이 **없어야 한다**로
          단정한다(업무 본문·업무 창은 그대로 넷 다 있다 — `tests/handoff`). */}
      {!note && (
        <>
          <span className="w-px h-4 bg-line mx-1 shrink-0" />
          <TB on={active.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()} title="제목 1"><Heading1 size={15} /></TB>
          <TB on={active.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()} title="제목 2"><Heading2 size={15} /></TB>
          {/* 저장 형식(#~####)과 뷰어는 4단계까지 이미 지원하고 있었다 — 버튼만 없었다 */}
          <TB on={active.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()} title="제목 3"><Heading3 size={15} /></TB>
          <TB on={active.h4} onClick={() => chain().toggleHeading({ level: 4 }).run()} title="제목 4"><Heading4 size={15} /></TB>
        </>
      )}
      <TB on={active.bullet} onClick={() => chain().toggleBulletList().run()} title="불릿 목록"><List size={15} /></TB>
      <TB on={active.ordered} onClick={() => chain().toggleOrderedList().run()} title="번호 목록"><ListOrdered size={15} /></TB>
      <TB on={active.todo} onClick={() => chain().toggleTaskList().run()} title="체크리스트"><ListTodo size={15} /></TB>
      {/* 구분선·링크 — **노트에서는 뺀다**(`tools="note"` · 사용자 결정 2026-09-11:
          "불렛과 번호, 체크박스는 남겨두고 구분선이랑 링크 서식은 제거"). 업무 상세에는
          그대로 둔다. 구분선은 본문에 `---`를 쳐도 되지만 버튼도 두는 이유는 §8이다:
          치는 법을 아는 사람만 쓸 수 있는 기능은 숨긴 것과 같다. */}
      {!note && (<>
        <TB onClick={() => chain().setHorizontalRule().run()} title="구분선"><Minus size={15} /></TB>
        <span className="w-px h-4 bg-line mx-1 shrink-0" />
        <span ref={linkRootRef} className="inline-flex">
          <span ref={linkBtnRef} className="inline-flex">
            <TB on={active.link} onClick={openLink} title={picked ? `'${picked.slice(0, 12)}'에 링크를 걸어요` : '링크 (Ctrl/⌘+K)'}><Link2 size={14} /></TB>
          </span>
          {linkOpen && (
            <div
              style={{ position: 'fixed', left: linkPos.left, top: linkPos.top, width: 256, ...popMotion(linkPos) }}
              className="z-[90] bg-surface border border-line rounded-lg shadow-elevated p-2.5 transition-none dc-pop"
            >
              {/* 무엇에 링크가 걸리는지 먼저 말한다 — 고른 것이 없으면 주소가 그대로 글자가
                  된다는 것도 알려 준다(예전에는 눌러 봐야 알았다) */}
              <p className="text-[10.5px] text-fg-muted mb-1.5 truncate">
                {picked ? <>‘<span className="text-fg-muted font-semibold">{picked}</span>’에 링크를 걸어요.</> : '주소가 그대로 글자가 돼요.'}
              </p>
              <input
                autoFocus={!isMobileViewport()} value={href} onChange={e => setHref(e.target.value)}
                onKeyDown={e => { if (imeComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }}
                placeholder="https://..." aria-label="주소"
                className="w-full text-xs px-2 py-1.5 bg-surface border border-line rounded-xs outline-none focus:border-accent text-fg placeholder:text-fg-faint"
              />
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" onClick={() => setLinkOpen(false)} className="text-xs px-2.5 py-1 text-fg-muted hover:bg-surface-hover rounded-md transition active:scale-95">취소</button>
                <button type="button" onClick={applyLink} disabled={!href.trim()} className={BTN}>적용</button>
              </div>
            </div>
          )}
        </span>
        {active.link && (
          <TB onClick={() => chain().unsetLink().run()} title="링크 제거"><Unlink size={14} /></TB>
        )}
      </>)}
      {uploading && (
        <span className="ml-auto flex items-center gap-1 text-[10px] text-fg-muted pr-1">
          <Loader2 size={11} className="animate-spin" /> 이미지 업로드 중...
        </span>
      )}
    </div>
  );
}
