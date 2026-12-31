import React, { useState, useRef, useMemo, useLayoutEffect } from 'react';
import { Check, Hash, Archive, Copy, ListTree, FileText } from 'lucide-react';
import { CONFIG, teamColor } from '../config.js';
import { useStore } from '../store/workspaceStore.js';
import { selectCurrentUser, selectTasksList } from '../store/selectors.js';
import { useAuth } from '../services/auth.jsx';
import { supabase } from '../services/supabaseClient.js';
import * as cloud from '../services/cloud.js';
import { Avatar } from '../components/Avatar.jsx';
import { showToast } from '../components/Toast.jsx';
import { failText, linkErrorReason } from '../services/errorText.js';
import { imeComposing } from '../utils.js';
import { BTN_CONFIRM, BTN_CONFIRM_QUIET } from '../components/buttons.js';
import { useLeave } from '../hooks/useExit.js';
import { Segmented } from '../components/segmented.jsx';
import { retitleForYear, copyOrder, droppedOf, keptOf } from '../services/projectCopy.js';
import { blockedSeats } from '../services/handover.js';
import { teamName } from '../services/sunWords.js';

// ============================================================================
// 설정 창 — 내 정보(사진·이름·소속·연결된 계정) / 프로젝트 만들기·이름 수정·복제(시안 2026-10-16)
// ============================================================================

// 폰 사진을 그대로 올리면 5MB짜리가 18px 동그라미에 들어간다. 목록마다 수십 개가 뜨는
// 이미지라 가운데를 정사각으로 잘라 256px jpeg로 줄여서 올린다.
// 자르기 UI는 두지 않는다 — 얼굴은 대개 가운데에 있고, 원형으로 보여줄 거라 미세한
// 위치는 티가 안 난다. 필요해지면 그때 붙이면 된다.
const AVATAR_PX = 256;
// 계정 연결 실패 토스트의 앞도막('구글 계정을 연결하지 못했어요') — 아래 ACCOUNTS의 label과 같은 말
const LINK_LABEL = { google: '구글', kakao: '카카오' };
async function squareThumb(file) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = AVATAR_PX;
  canvas.getContext('2d').drawImage(
    bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
  bmp.close?.();
  const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('이미지를 바꾸지 못했어요');
  return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
}


// 바깥을 눌러 닫기 — 업무 창과 **같은 방식**이다(사용자 요청 2026-08-30).
// 누름(mousedown)이 딤에서 시작했을 때만 닫는다: 입력 칸에서 글자를 끌어 고르다가
// 손가락이 딤 위에서 떨어지면, 그것만으로 창이 닫히면 쓰던 글이 날아간다.
// Esc도 같이 받는다 — 창을 닫는 두 관행이다.
function useDismissModal(onClose, enabled = true) {
  const overlayRef = React.useRef(null);
  const downOnOverlay = React.useRef(false);
  React.useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled, onClose]);
  return {
    ref: overlayRef,
    onMouseDown: (e) => { downOnOverlay.current = e.target === overlayRef.current; },
    onClick: (e) => { if (enabled && e.target === overlayRef.current && downOnOverlay.current) onClose(); },
  };
}

export function ProfileModal({ onClose, onSave }) {
  const user = useStore(selectCurrentUser);
  const { enabled, session } = useAuth();
  const cloudMode = enabled && !!session;
  const [name, setName] = useState(user.name);
  // teams[0]이 대표 팀. 기존 단일 team만 있던 계정은 그걸 첫 원소로 올려 시작한다.
  const [teams, setTeams] = useState(() => (user.teams?.length ? user.teams : [user.team]).filter(Boolean));
  // 겹치는 자리는 명단 수정과 같은 판정으로 막는다(순장 ↔ 순원 · 올해 이끄는 팀 — handover.blockedSeats · 안내 줄 없음 · 0111)
  const blocked = blockedSeats(teams, user.ledTeam || null);
  const toggleTeam = (t) => setTeams(prev => prev.includes(t) ? prev.filter(x => x !== t) : (blocked.has(t) ? prev : [...prev, t]));
  const [linking, setLinking] = useState(null); // 연결 중인 provider
  // 사진: 고르는 즉시 올려서 미리 보여주고, 실제 적용은 '저장'에서 한다.
  // undefined = 안 건드림 / '' = 지움(다시 이름 첫 글자 원)
  const [avatarUrl, setAvatarUrl] = useState(undefined);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const shownAvatar = avatarUrl !== undefined ? avatarUrl : (user.avatarUrl || '');

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';                       // 같은 파일을 다시 골라도 change가 나게
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('이미지 파일만 올릴 수 있어요.'); return; }
    setUploading(true);
    try {
      const url = await cloud.uploadContentImage(await squareThumb(file));
      setAvatarUrl(url);
    } catch (err) {
      showToast(failText('사진을 올리지 못했어요', err));
    } finally {
      setUploading(false);
    }
  };

  const linkedProviders = (session?.user?.identities || []).map(i => i.provider);
  const linkProvider = async (provider) => {
    if (!supabase || linking) return;
    setLinking(provider);
    // 실패 문구는 두 줄(§8) — 원문은 콘솔에만. 뒷도막은 errorText.linkErrorReason.
    const fail = (err) => {
      console.error('[auth] 계정 연결 실패:', err);
      showToast(`${LINK_LABEL[provider] || ''} 계정을 연결하지 못했어요\n${linkErrorReason(err)}`.trim());
    };
    try {
      const { error } = await supabase.auth.linkIdentity({ provider });
      if (error) fail(error);
    } catch (e) {
      fail(e);
    } finally {
      setLinking(null);
    }
  };
  const ACCOUNTS = [
    { provider: 'google', label: '구글', icon: <svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.07.56 4.21 1.64l3.16-3.16A11 11 0 0 0 2.18 7.06L5.84 9.9c.87-2.6 3.3-4.52 6.16-4.52z"/></svg> },
    // 카카오는 노란 칸(#FEE500) 위 검은 말풍선 — 말풍선만 두면 다크에서 판 색에 묻혔다(2026-10-14 점검 · PITFALLS 49-g · 두 테마 같은 모양)
    { provider: 'kakao', label: '카카오', icon: <svg width="16" height="16" viewBox="0 0 24 24" data-brand="kakao"><rect width="24" height="24" rx="6" fill="#FEE500"/><path fill="#191919" transform="translate(4.8 4.4) scale(.6)" d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.26 4.66 6.65l-1.19 4.4c-.1.39.34.7.68.47l5.23-3.47c.2.01.41.02.62.02 5.52 0 10-3.54 10-7.9S17.52 3 12 3z"/></svg> },
  ];
  // 첫 설정이 안 끝난 상태(이름이 없거나 소속이 없음) = 온보딩.
  // 안내 문구를 바꾸고, 이름·소속을 채우기 전에는 닫지 못하게 한다.
  // 한 번 채우고 나면 이 조건이 거짓이 되어 다시 뜨지 않는다.
  const onboarding = !user.name || !(user.teams?.length || user.team);
  const canSave = name.trim().length > 0 && teams.length > 0;
  // 온보딩 중에는 바깥을 눌러도 안 닫힌다 — 취소 버튼도 그때는 없다(위 주석)
  // 닫기는 걷히는 것(.dc-out · EXIT_MS)을 그린 뒤 부른다 — 취소·바깥·Esc·저장 모두(hooks/useExit.js)
  const [leaving, leave] = useLeave();
  const close = React.useCallback(() => leave(onClose), [leave, onClose]);
  const dismiss = useDismissModal(close, !onboarding);
  const out = leaving ? ' dc-out' : '';

  return (
    <div {...dismiss} className={`fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 dc-scrim${out}`}>
      <div className={`bg-surface p-5 md:p-6 rounded-lg shadow-elevated border border-line w-full max-w-sm max-h-[90dvh] overflow-y-auto dc-dialog${out}`}>
        <h3 className="font-bold text-fg mb-1 tracking-[-0.25px]">{onboarding ? '반가워요! 먼저 알려주세요' : '내 정보'}</h3>
        <p className="text-xs text-fg-muted mb-4 leading-relaxed">
          {onboarding
            ? <>워크스페이스에 표시될 이름을 적고 소속을 골라주세요.<br />소속은 여러 개 고를 수 있어요.</>
            : <>워크스페이스에 표시될 이름(닉네임)과 소속이에요.<br />언제든 여기서 바꿀 수 있어요.</>}
        </p>

        {/* 사진은 클라우드에서만 — 게스트 모드에는 올릴 곳이 없다.
            가입할 때 구글·카카오 사진이 이미 들어와 있어서, 대부분은 여기서 아무것도
            안 해도 얼굴이 보인다. 이 자리는 "그걸 내 것으로 바꾸는" 곳이다. */}
        {cloudMode && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-fg-muted mb-1.5">사진</label>
            <div className="flex items-center gap-3">
              <Avatar name={name || user.name || ''} url={shownAvatar} className="flex w-14 h-14 text-lg" />
              {/* 안내 줄("가운데를 정사각형으로 잘라서 올려요")은 뺐다(사용자 요청
                  2026-08-29) — 자르는 방식은 올려 보면 바로 보이는 것이라 글이 필요
                  없다. 줄이 빠진 만큼 버튼을 아바타 세로 중앙에 맞춘다. */}
              <div className="min-w-0 flex gap-1.5 items-center">
                <button
                  type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="text-accent-text hover:bg-accent-weak rounded-md px-2 py-1 text-xs transition active:scale-95 disabled:opacity-50"
                >{uploading ? '올리는 중...' : '사진 변경'}</button>
                {shownAvatar && (
                  <button
                    type="button" onClick={() => setAvatarUrl('')} disabled={uploading}
                    className="text-fg-muted hover:bg-surface-hover rounded-md px-2 py-1 text-xs transition active:scale-95 disabled:opacity-50"
                  >기본으로</button>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" onChange={pickPhoto} className="hidden" />
            </div>
          </div>
        )}

        {/* 쓰는 칸은 바탕(surface-hover) · 고르는 칸은 테두리(S11 · PITFALLS 73-c) */}
        <label className="block text-xs font-semibold text-fg-muted mb-1.5">이름</label>
        {/* text-[13px]: 업무 창의 입력칸들(하위 업무·링크 13px)과 같은 크기 —
            text-sm(14px)은 12px 라벨 옆에서 입력만 커 보였다(실제 지적) */}
        <input
          type="text" value={name} onChange={e => setName(e.target.value)} aria-label="이름"
          className="w-full border border-transparent rounded-xs p-2 mb-4 text-[13px] bg-surface-hover text-fg focus:ring-2 focus:ring-accent outline-none"
        />

        {/* 한 사람이 두 팀 이상에 속하는 일이 흔하다(예: 찬양팀 + 임원진) → 다중 선택.
            맨 앞 팀이 대표 팀이 되어 아바타 색과 기본 팀 보드에 쓰인다. */}
        <label className="block text-xs font-semibold text-fg-muted mb-1.5">
          소속 <span className="font-normal text-fg-faint">여러 개 고를 수 있어요</span>
        </label>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {Object.entries(CONFIG.TEAMS).map(([t, colorClass]) => {
            const on = teams.includes(t);
            const off = !on && blocked.has(t);
            return (
              <button
                key={t} type="button" onClick={() => toggleTeam(t)} disabled={off}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xs text-[11px] font-semibold border transition active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${on ? colorClass + ' border-transparent' : 'bg-surface text-fg-muted border-line hover:bg-surface-hover'}`}
              >
                {on && <Check size={11} className="shrink-0" />}{teamName(t)}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-fg-muted mb-4">
          {teams.length > 1 ? <>대표 소속은 <span className="font-semibold text-fg-muted">{teams[0]}</span>이에요 (아바타 색·기본 팀 보드에 쓰여요)</> : ' '}
        </p>

        {cloudMode && (
          <div className="mb-6">
            <label className="block text-xs font-semibold text-fg-muted mb-1.5">연결된 계정</label>
            <div className="border border-line rounded-md divide-y divide-line/60">
              {ACCOUNTS.map(({ provider, label, icon }) => {
                const linked = linkedProviders.includes(provider);
                return (
                  <div key={provider} className="flex items-center gap-2.5 px-3 py-2">
                    <span className="shrink-0">{icon}</span>
                    <span className="flex-1 text-sm text-fg">{label}</span>
                    {linked
                      ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tag-green text-tag-green-fg text-[10.5px] font-bold"><Check size={11} /> 연결됨</span>
                      : <button type="button" onClick={() => linkProvider(provider)} disabled={linking === provider} className="text-accent-text hover:bg-accent-weak rounded-md px-2 py-1 text-xs transition active:scale-95 disabled:opacity-50">{linking === provider ? '연결 중...' : '연결하기'}</button>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex gap-2">
          {/* 첫 로그인에는 취소가 없다 — 이름·팀 없이 들어가면 멘션·팀 보드가 빈다 */}
          {!onboarding && <button onClick={close} className={`flex-1 ${BTN_CONFIRM_QUIET}`}>취소</button>}
          <button
            onClick={() => {
              if (!canSave) return;
              // 사진을 안 건드렸으면 키 자체를 빼야 한다 — UPDATE_USER가 payload를 그대로
              // 펼치므로 avatarUrl: undefined를 넘기면 지금 사진이 사라진다
              const payload = { name: name.trim(), team: teams[0], teams };
              if (avatarUrl !== undefined) payload.avatarUrl = avatarUrl;
              onSave(payload);
              close();
            }}
            disabled={!canSave || uploading}
            className={`flex-1 ${BTN_CONFIRM}`}
          >
            {onboarding ? '시작하기' : '저장'}
          </button>
        </div>
        {!canSave && <p className="text-[11px] text-tag-red-fg mt-2 text-center">이름과 팀을 하나 이상 정해주세요</p>}
      </div>
    </div>
  );
}

// project를 넘기면 이름 수정, 없으면 새로 만들기 (창 하나로 둘 다)
// 보관은 이름 수정일 때만 — 만들면서 보관할 일은 없다. 삭제(관리자 전용)와 달리
// 되돌릴 수 있으므로 확인 팝오버를 두지 않는다.
// 이름 앞의 네 자리 연도를 뽑는다(2000~2100). 이름 규칙이 이미 '2026 하계 수련회'라
// 대부분 저절로 맞고, 아니면 올해로 둔다. 0025의 백필과 같은 규칙이다.
const yearFromTitle = (title) => {
  const m = /^\s*(\d{4})/.exec(String(title || ''));
  const y = m ? Number(m[1]) : NaN;
  return y >= 2000 && y <= 2100 ? y : null;
};

export function ProjectModal({ onClose, onSave, onArchive, onDuplicate, project = null }) {
  const renaming = !!project;
  // 'edit'(이름 수정) ⇄ 'copy'(복제 — 아래 DuplicateStep). **같은 창 안에서** 바뀐다(창을 겹치지 않는다 · 뒤판·창이 다시 뜨지 않는다).
  // 넘어갈 때 내용은 화면 전환과 같은 한 벌(.dc-nav-fwd/back 7px + 안쪽 .dc-screen 페이드 · index.css)로 들어오고,
  // 창의 높이·폭은 끊기지 않고 따라간다(useStepSize · .dc-step-size). 처음 뜰 때는 .dc-dialog 하나만 — 내용 등장을 겹치지 않는다.
  // 복제의 '취소'는 이름 수정으로 돌아온다(뒤로 · back 방향) · 바깥·Esc는 창째 닫는다.
  const [step, setStep] = useState('edit');
  const [dir, setDir] = useState(null);     // null = 아직 안 넘어감(첫 등장)
  const goStep = (next) => { setDir(next === 'copy' ? 'fwd' : 'back'); setStep(next); };
  const [sizeRef, sizeStyle] = useStepSize();
  const [title, setTitle] = useState(project?.title || '');
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(() => project?.year || yearFromTitle(project?.title) || thisYear);
  // 만들 때는 이름을 치는 동안 연도를 따라가게 둔다 — '2027 …'을 치면 2027로.
  // 이미 있는 프로젝트는 사람이 정한 값이므로 이름을 고쳐도 건드리지 않는다.
  const onTitleChange = (v) => {
    setTitle(v);
    if (!renaming) { const y = yearFromTitle(v); if (y) setYear(y); }
  };
  const clean = title.trim();
  const unchanged = renaming && clean === (project.title || '').trim()
    && year === (project.year || yearFromTitle(project.title) || thisYear);
  const submit = () => { if (clean && !unchanged) onSave(clean, year); };
  const archived = !!project?.archived;
  // 올해부터 2년 뒤까지만(사용자 결정 2026-08-26). 지난 해는 목록에서 뺀다 —
  // 프로젝트를 과거로 만들 일이 없고, 선택지가 길면 고르는 일이 번거로워진다.
  // 다만 **이미 그 해로 정해진 프로젝트를 고칠 때는 그 해도 남긴다** — 안 그러면
  // 이름만 고치려고 열었다가 연도가 조용히 올해로 바뀐다.
  const YEARS = [...new Set([thisYear, thisYear + 1, thisYear + 2, year])].sort((a, b) => a - b);
  const [leaving, leave] = useLeave();
  const close = React.useCallback(() => leave(onClose), [leave, onClose]);
  const dismiss = useDismissModal(close);
  const out = leaving ? ' dc-out' : '';

  const copying = step === 'copy' && renaming;
  return (
    <div {...dismiss} className={`fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 dc-scrim${out}`}>
      <div data-project-copy={copying ? '' : undefined} style={sizeStyle}
        className={`bg-surface rounded-lg shadow-elevated border border-line w-full ${copying ? 'max-w-lg' : 'max-w-sm'} overflow-hidden dc-step-size dc-dialog${out}`}>
      <div ref={sizeRef} className="p-5 md:p-6 max-h-[90dvh] overflow-y-auto overscroll-contain">
      <div key={step} className={dir ? `dc-nav dc-nav-${dir}` : undefined}>
      <div className={dir ? 'dc-screen' : undefined}>
      {copying ? (
        <DuplicateStep project={project} thisYear={thisYear} onCancel={() => goStep('edit')}
          onConfirm={(t, y) => { onDuplicate?.(project.id, t, y); close(); }} />
      ) : (<>
        <h3 className="font-bold text-fg mb-4 flex items-center gap-2"><Hash size={18} className="text-accent"/> {renaming ? '프로젝트 이름 수정' : '새 프로젝트 생성'}</h3>
        <label className="block text-xs font-semibold text-fg-muted mb-1.5">프로젝트 이름</label>
        <input
          type="text" value={title} onChange={e => onTitleChange(e.target.value)} aria-label="프로젝트 이름"
          placeholder="예: 2027 하계 수련회"
          className="w-full border border-transparent p-2.5 rounded-xs mb-4 text-[13px] bg-surface-hover text-fg placeholder:text-fg-faint focus:ring-2 focus:ring-accent outline-none"
          autoFocus
          onKeyDown={e => { if (imeComposing(e)) return; if (e.key === 'Enter') submit(); }}
        />
        {/* 연도는 **만든 날짜에서 뽑지 않는다.** 해가 바뀌기 전에 미리 만드는
            프로젝트('2027 동계 수련회'를 2026년 8월에 만드는 일)가 실제로 있었고,
            그때 엉뚱한 해에 들어갔다(사용자 지적 → 0025). 이름 앞 네 자리를 따라가되
            사람이 고칠 수 있게 둔다. */}
        <label className="block text-xs font-semibold text-fg-muted mb-1.5">연도</label>
        {/* 값이 서넛뿐이라 복제 창과 같은 세그먼트로 고른다 — 네이티브 select는 화살표가 칸 끝에 붙어 어긋나 보였다(사용자 지적 2026-10-27) */}
        <div className="flex mb-6" aria-label="연도">
          <Segmented className="flex p-[3px] rounded-md" items={YEARS.map(y => [y, `${y}년`])} value={year} onPick={setYear}
            btnClassName="px-3 py-[5px] rounded-sm text-[12.5px] font-semibold tabular-nums transition-colors" />
        </div>
        {/* 보관은 눌러야 보이는 기능이라 회색 글자 한 줄로 두면 아무도 못 찾는다.
            테두리와 아이콘 칩을 줘서 '누를 수 있는 것'으로 읽히게 한다. 다만 이 창의
            주 행동은 '저장'이므로 구조색(accent)은 쓰지 않는다 — 노란 칩은 '잠시
            치워둔다'는 뜻이고 빨강처럼 위험해 보이지 않는다.
            설명은 짧은 두 줄로 끊는다. 한 문장으로 길게 쓰면 좁은 창에서
            '검색과 보관함에서 / 찾을 수 있어요'처럼 구절 중간이 잘렸다. */}
        {renaming && onArchive && (
          <div className="-mt-3 mb-5 pb-5 border-b border-line">
            <button
              onClick={() => { onArchive(project.id, !archived); close(); }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-md border border-line bg-surface hover:bg-surface-hover transition-colors text-left active:scale-[0.99]"
            >
              <span className="w-7 h-7 rounded-md bg-tag-yellow text-tag-yellow-fg flex items-center justify-center shrink-0">
                <Archive size={14} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-semibold text-fg">{archived ? '보관 해제' : '보관하기'}</span>
                {(archived
                  ? ['다시 상단 탭과 대시보드에 나와요']
                  : ['상단 탭과 대시보드에서 빠져요', '업무는 그대로 남고, 보관함에서 찾을 수 있어요']
                ).map(line => (
                  <span key={line} className="block text-[11px] text-fg-muted mt-px text-pretty">{line}</span>
                ))}
              </span>
            </button>
            {/* 복제(시안 2026-10-16) — 보관과 같은 '프로젝트 자체를 다루는' 자리라 바로 아래에 같은 모양으로 둔다.
                폰(상단바 제목)과 데스크톱(머리 제목)이 같은 창으로 들어온다. 구조색은 쓰지 않는다(이 창의 주 행동은 '저장'). */}
            {onDuplicate && (
              <button data-project-copy-open="" onClick={() => goStep('copy')}
                className="mt-2 w-full flex items-center gap-3 px-3 py-3 rounded-md border border-line bg-surface hover:bg-surface-hover transition-colors text-left active:scale-[0.99]">
                <span className="w-7 h-7 rounded-md bg-tag-blue text-tag-blue-fg flex items-center justify-center shrink-0">
                  <Copy size={14} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-semibold text-fg">복제</span>
                  <span className="block text-[11px] text-fg-muted mt-px text-pretty">다른 연도에 같은 업무 구조로 새로 만들어요</span>
                </span>
              </button>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <button onClick={close} className={`flex-1 ${BTN_CONFIRM_QUIET}`}>취소</button>
          <button onClick={submit} disabled={!clean || unchanged} className={`flex-1 ${BTN_CONFIRM}`}>{renaming ? '저장' : '생성하기'}</button>
        </div>
      </>)}
      </div>
      </div>
      </div>
      </div>
    </div>
  );
}

// 창 크기가 단계 사이에서 끊기지 않게 — 안쪽 내용의 실제 높이를 재서 겉 창의 height로 준다(.dc-step-size가 그 값을
// quint로 따라간다 · 폭은 max-width가 같은 전이로). 처음 잰 값은 지금 높이와 같아서 아무것도 움직이지 않고, 그 뒤
// 내용이 바뀌면(단계 · 폭이 바뀌어 줄이 다시 감김) px → px로 옮겨 간다(auto에서는 전이가 안 된다). 움직임 줄이기는 CSS가 끈다.
// 겉 창은 border-box라 테두리 두께(위아래 1px씩)를 더한다 — 빼면 안쪽 바닥 2px이 잘린다.
function useStepSize() {
  const ref = useRef(null);
  const [h, setH] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const box = el.parentElement;
    const read = () => setH(el.offsetHeight + (box.offsetHeight - box.clientHeight));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, h == null ? undefined : { height: h }];
}

// ── 복제 단계(시안 2026-10-16 · 규칙은 services/projectCopy.js) ────────────────────────────────
// 해를 고르고(올해~2년 뒤 · 원본 다음 해가 기본) 이름(앞 네 자리 연도를 따라 바꾼다 — 사람이 고치면 그대로)을 정한 뒤
// 옮겨 갈 업무를 한 줄씩 본다: 남는 것(팀 · 하위 업무 수 · 상세 내용)은 보통 글자, **비워지는 것(담당자 · 날짜 · 댓글 ·
// 첨부)은 그 업무에 있을 때만 지운 글자**로 — 안내 줄 대신 미리보기 자체가 말한다(CLAUDE.md '안내 문구 금지').
// 만들면 새 프로젝트로 간다(App — 탭 줄의 해도 따라간다 · navParts.useTabYear).
const mdShort = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${Number(m[2])}월 ${Number(m[3])}일` : ''; };
function DuplicateStep({ project, thisYear, onCancel, onConfirm }) {
  const tasks = useStore(selectTasksList);
  const list = useMemo(() => copyOrder(tasks.filter(t => t.projectId === project.id)), [tasks, project.id]);
  const srcYear = Number(project.year || yearFromTitle(project.title) || thisYear);
  const YEARS = [thisYear, thisYear + 1, thisYear + 2];
  const [year, setYear] = useState(() => (YEARS.includes(srcYear + 1) ? srcYear + 1 : thisYear + 1));
  const [title, setTitle] = useState(() => retitleForYear(project.title, year));
  const [touched, setTouched] = useState(false);
  const pickYear = (y) => { setYear(y); if (!touched) setTitle(retitleForYear(project.title, y)); };
  const clean = title.trim();
  const gone = 'line-through decoration-1 text-fg-muted opacity-80';
  return (
    <>
      <h3 className="font-bold text-fg mb-4 flex items-center gap-2"><Copy size={17} className="text-accent" /> 프로젝트 복제</h3>
      <label className="block text-xs font-semibold text-fg-muted mb-1.5">연도</label>
      <div className="flex mb-4">
        <Segmented className="flex p-[3px] rounded-md" items={YEARS.map(y => [y, `${y}년`])} value={year} onPick={pickYear}
          btnClassName="px-3 py-[5px] rounded-sm text-[12.5px] font-semibold tabular-nums transition-colors" />
      </div>
      <label className="block text-xs font-semibold text-fg-muted mb-1.5">프로젝트 이름</label>
      <input type="text" value={title} aria-label="프로젝트 이름"
        onChange={e => { setTitle(e.target.value); setTouched(true); }}
        onKeyDown={e => { if (imeComposing(e)) return; if (e.key === 'Enter' && clean) onConfirm(clean, year); }}
        className="w-full border border-transparent p-2.5 rounded-xs mb-4 text-[13px] bg-surface-hover text-fg focus:ring-2 focus:ring-accent outline-none" />
      <p className="text-xs font-semibold text-fg-muted mb-1.5">옮겨질 업무 <span className="font-normal tabular-nums">{list.length}건</span></p>
      <ul data-copy-preview="" className="max-h-[min(340px,42dvh)] overflow-y-auto overscroll-contain border border-line rounded-md divide-y divide-line/70 mb-5">
        {list.map(t => {
          const d = droppedOf(t);
          const kept = keptOf(t);   // 잠긴 업무는 본문·하위 업무를 옮기지 않는다(projectCopy 머리말)
          const subs = kept.subtasks.length;
          return (
            <li key={t.id} className="px-3 py-2.5">
              <p className="text-[13px] font-semibold text-fg truncate">{t.title || '제목 없음'}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-fg-muted">
                {(t.teams || []).map(n => (
                  <span key={n} className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ background: teamColor(n) }} />{teamName(n)}</span>
                ))}
                {subs > 0 && <span className="inline-flex items-center gap-1"><ListTree size={11} />하위 업무 {subs}</span>}
                {String(kept.content).trim() && <span className="inline-flex items-center gap-1"><FileText size={11} />상세 내용</span>}
                {d.assignees > 0 && <span data-gone="" className={gone}>담당자 {d.assignees}명</span>}
                {d.due && <span data-gone="" className={gone}>{mdShort(d.due)}</span>}
                {d.comments > 0 && <span data-gone="" className={gone}>댓글 {d.comments}</span>}
                {d.attachments > 0 && <span data-gone="" className={gone}>첨부 {d.attachments}</span>}
              </p>
            </li>
          );
        })}
        {!list.length && <li className="px-3 py-6 text-center text-[12px] text-fg-muted">업무 미등록</li>}
      </ul>
      <div className="flex gap-2">
        <button onClick={onCancel} className={`flex-1 ${BTN_CONFIRM_QUIET}`}>취소</button>
        <button onClick={() => clean && onConfirm(clean, year)} disabled={!clean} className={`flex-1 ${BTN_CONFIRM}`}>복제하기</button>
      </div>
    </>
  );
}
