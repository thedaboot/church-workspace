import { adminClient, readJson, UUID_RE } from './_lib.js';
import { viewPath } from './service-view.js';

// ============================================================================
// /api/checkin — 스티커·QR로 찍는 주일 출석 (사용자 결정 2026-11-28 · 0128 · 화면은 checkin.html)
// ----------------------------------------------------------------------------
// 구글 시트 출석체크(Netlify + Apps Script)를 은퇴시키고 옮겼다. **로그인이 없다** — 본인이 이름을 넣으면
// 그 주일 주보(services kind='sunday' · 발행본)의 attendance에 들어간다. 쓰기는 전부 여기서 서비스 키로 한다
// (attendance·people·checkin_devices의 RLS는 로그인한 사람용이다).
//   GET              → { state: 'open'|'closed'|'noService', date }        (첫 화면 날짜 줄)
//   POST { name | personId, device, via, confirmNew } → 아래 state 중 하나
//     closed    — 주일 12:30~17:30(KST) 밖(사용자 결정 2026-11-28 · 09:00~16:30에서 옮김)
//     noService — 오늘 발행된 주일 주보가 없다(출석은 주보에 매달린다)
//     choose    — 같은 이름이 둘 이상 → 순 이름으로 고른다(다른 사람 이름은 내보내지 않는다)
//     confirmNew— 명단에 없는 이름 → '최근에 왔어요'를 누르면 confirmNew로 다시 온다
//     already   — 이 폰으로 오늘 **다른 사람**이 이미 출석했다(한 폰은 한 사람 · checkin_devices)
//     done      — 출석(이미 출석해 있었어도 done) + 그날 주보 공개 주소
// 명단에 없는 이름은 people에 새신자(newcomer_at = 오늘)로 넣고 pending_via를 단다('확인 전' — 마스터가 확인).
// ponytail: 로그인이 없어 남의 이름으로도 찍힌다(옛 시트와 같다) — 시간 창 · 한 폰 한 사람까지만 막는다.
// ============================================================================

export const OPEN_MIN = 12 * 60 + 30, CLOSE_MIN = 17 * 60 + 30;   // 주일 12:30 ≤ t < 17:30 (KST · 사용자 결정 2026-11-28)
const VIA = new Set(['tag', 'qr', 'link']);

// KST 날짜·요일·분
export function kstNow(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600e3);
  return { date: k.toISOString().slice(0, 10), dow: k.getUTCDay(), min: k.getUTCHours() * 60 + k.getUTCMinutes(), hm: k.toISOString().slice(11, 16) };
}
export const isOpen = (k, anytime = process.env.CHECKIN_ANYTIME === '1') => anytime || (k.dow === 0 && k.min >= OPEN_MIN && k.min < CLOSE_MIN);
// 이름 견주기 — 사이 띄어쓰기는 보지 않는다('노 준석' = '노준석')
export const normName = (s) => String(s || '').replace(/\s+/g, '');
export const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim();

async function todayService(supabase, date) {
  const { data, error } = await supabase.from('services').select('id, service_date, status')
    .eq('service_date', date).eq('kind', 'sunday').eq('status', 'published').maybeSingle();
  if (error) throw error;
  return data || null;
}

// 그 해 순 이름(동명이인 고르기) — 순이 없으면 '순 미정'
async function sunOf(supabase, ids, year) {
  const { data: groups, error } = await supabase.from('groups').select('id, name').eq('type', 'sun').eq('year', year);
  if (error) throw error;
  const gname = new Map((groups || []).map(g => [g.id, g.name]));
  const out = new Map(ids.map(id => [id, []]));
  if (gname.size) {
    const { data: mem, error: me } = await supabase.from('group_members').select('group_id, person_id').in('person_id', ids).in('group_id', [...gname.keys()]);
    if (me) throw me;
    for (const m of mem || []) out.get(m.person_id)?.push(gname.get(m.group_id));
  }
  return ids.map(id => ({ id, sun: out.get(id).join(', ') || '나무 미정' }));
}

// 한 번의 출석 시도 — 테스트가 가짜 supabase로 그대로 부른다(logcheck-checkin)
export async function checkIn({ supabase, body = {}, now = new Date(), anytime }) {
  const k = kstNow(now);
  if (!isOpen(k, anytime)) return { state: 'closed' };
  const svc = await todayService(supabase, k.date);
  if (!svc) return { state: 'noService' };
  const device = String(body.device || '');
  if (device.length < 8 || device.length > 64) return { error: '이 폰을 알아보지 못했어요. 새로고침해 주세요.' };
  const via = VIA.has(body.via) ? body.via : 'link';

  let person = null;
  if (body.personId) {
    if (!UUID_RE.test(String(body.personId))) return { error: '다시 시도해 주세요.' };
    const { data, error } = await supabase.from('people').select('id, name').eq('id', body.personId).is('removed_at', null).maybeSingle();
    if (error) throw error;
    person = data;
    if (!person && !body.name) return { state: 'ask' };   // 기억한 사람이 사라졌다 — 이름부터 다시
  }
  const name = cleanName(body.name);
  if (!person) {
    if (!name || name.length > 20) return { error: '이름을 확인해 주세요.' };
    const { data: all, error } = await supabase.from('people').select('id, name').is('removed_at', null);
    if (error) throw error;
    const hits = (all || []).filter(p => normName(p.name) === normName(name));
    if (hits.length > 1) return { state: 'choose', name, choices: await sunOf(supabase, hits.map(p => p.id), Number(k.date.slice(0, 4))) };
    if (hits.length === 1) person = hits[0];
    else if (!body.confirmNew) return { state: 'confirmNew', name };
  }

  // 한 폰은 그 주일에 한 사람 — 이 폰으로 다른 사람이 이미 찍었으면 막는다
  const { data: used, error: ue } = await supabase.from('checkin_devices').select('person_id').eq('service_id', svc.id).eq('device', device).maybeSingle();
  if (ue) throw ue;
  if (used && (!person || used.person_id !== person.id)) {
    const { data: who } = await supabase.from('people').select('name').eq('id', used.person_id).maybeSingle();
    return { state: 'already', name: who?.name || '', url: viewPath(svc.id) };
  }

  if (!person) {
    const { data, error } = await supabase.from('people').insert({ name, newcomer_at: k.date, pending_via: via }).select('id, name').single();
    if (error) throw error;
    person = data;
  }
  if (!used) {
    const { error } = await supabase.from('checkin_devices').insert({ service_id: svc.id, device, person_id: person.id, via });
    if (error && error.code !== '23505') throw error;
  }
  const { error: ae } = await supabase.from('attendance').upsert({ service_id: svc.id, person_id: person.id, checked_by: null },
    { onConflict: 'service_id,person_id', ignoreDuplicates: true });
  if (ae) throw ae;
  const { data: row } = await supabase.from('attendance').select('created_at').eq('service_id', svc.id).eq('person_id', person.id).maybeSingle();
  return { state: 'done', personId: person.id, name: person.name, date: k.date,
    at: row?.created_at ? kstNow(new Date(row.created_at)).hm : k.hm, url: viewPath(svc.id) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const supabase = adminClient();
    if (req.method === 'GET') {
      const k = kstNow();
      if (!isOpen(k)) { res.status(200).json({ state: 'closed', date: k.date }); return; }
      const svc = await todayService(supabase, k.date);
      res.status(200).json({ state: svc ? 'open' : 'noService', date: k.date });
      return;
    }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method' }); return; }
    const out = await checkIn({ supabase, body: (await readJson(req)) || {} });
    res.status(out.error ? 400 : 200).json(out);
  } catch (e) {
    console.error('[checkin] 실패:', e);
    res.status(500).json({ error: '출석을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
  }
}
