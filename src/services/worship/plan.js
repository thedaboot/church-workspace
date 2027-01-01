// ============================================================================
// 예배 — 예배 순서표(구글 시트)에서 대표기도 · 헌금봉헌 · 본문 읽기 (사용자 요청 2027-01-01)
// ----------------------------------------------------------------------------
// 시트 주소는 코드에 적지 않는다(공개 레포 · 명단이 든 시트다) — 승인된 사람만 읽는 업무 카드 본문의 링크를 쓴다.
// 시트가 '링크가 있는 모든 사용자'로 열려 있어야 읽힌다. 못 읽으면 빈 목록이고 주보는 예전처럼 만들어진다.
// ============================================================================
import { supabase } from '../supabaseClient.js';
import { guestStore } from '../people.js';
import { unwrap } from '../cloud/core.js';
import { parsePlan } from './pure.js';

// 해마다 순서표가 붙은 업무 카드
const PLAN_CARDS = { 2027: '2059746d-8414-4873-a417-5c6655a0c61b' };
const { all: guestAll } = guestStore('church_worship_v1');

export async function fetchServicePlan(year) {
  if (!supabase) return parsePlan(guestAll().planCsv || '');
  const id = PLAN_CARDS[year];
  if (!id) return [];
  try {
    const card = unwrap(await supabase.from('cards').select('description').eq('id', id).maybeSingle());
    const sheet = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(card?.description || '')?.[1];
    if (!sheet) throw new Error('순서표 링크가 업무 본문에 없다');
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheet}/export?format=csv&gid=0`,
      { credentials: 'omit', signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`순서표 ${res.status}`);
    return parsePlan(await res.text());
  } catch (e) {
    console.warn('[worship] 예배 순서표를 읽지 못했다:', e);
    return [];
  }
}
