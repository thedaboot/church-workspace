// logcheck-checkin — 스티커·QR로 찍는 주일 출석(api/checkin.js · 0128). 노드 스위트(브라우저·서버 없음).
// logcheck 묶음의 하나다 — `npm run verify -- logcheck`가 logcheck와 logcheck-* 전부를 돈다.
// 가짜 supabase(메모리 표)로 checkIn을 그대로 부른다. 실DB 경로(서비스 키 · 0128 정책)는 사람이 본다 — docs/CHECKIN_SWITCH.md.
// 되돌리기 검사: ① isOpen의 시간 창을 지우면 '시간 밖'이, ② normName 대신 그대로 견주면 '띄어쓰기'가, ③ 동명이인에서 choose를
// 건너뛰면 '순 고르기'가, ④ confirmNew 확인을 빼면 '바로 등록하지 않는다'가, ⑤ checkin_devices 확인을 빼면 '한 폰 한 사람'이 깨진다.
import assert from 'node:assert';

process.env.SUPABASE_SECRET_KEY ||= 'test-secret';
const { checkIn, kstNow, isOpen } = await import(new URL('../api/checkin.js', import.meta.url).href);

// ── 가짜 supabase: from(t).select().eq().is().in().maybeSingle()/single() · insert().select().single() · upsert() ──
function fakeDb(tables) {
  let seq = 0;
  const from = (t) => {
    const rows = (tables[t] ||= []);
    const f = []; let op = 'select', payload = null, opts = {};
    const q = {
      select() { return q; },
      eq(k, v) { f.push(r => r[k] === v); return q; },
      is(k, v) { f.push(r => (r[k] ?? null) === v); return q; },
      in(k, vs) { f.push(r => vs.includes(r[k])); return q; },
      insert(p) { op = 'insert'; payload = p; return q; },
      upsert(p, o) { op = 'upsert'; payload = p; opts = o || {}; return q; },
      run() {
        if (op === 'insert') {
          const row = { id: `new-${++seq}`, created_at: '2026-11-29T05:42:00Z', ...payload };
          if (t === 'checkin_devices' && rows.some(r => r.service_id === row.service_id && r.device === row.device)) return { data: null, error: { code: '23505' } };
          rows.push(row); return { data: [row], error: null };
        }
        if (op === 'upsert') {
          const keys = opts.onConflict.split(',');
          if (!rows.some(r => keys.every(k => r[k] === payload[k]))) rows.push({ created_at: '2026-11-29T05:42:00Z', ...payload });
          return { data: null, error: null };
        }
        return { data: rows.filter(r => f.every(fn => fn(r))), error: null };
      },
      maybeSingle() { const { data, error } = q.run(); return Promise.resolve({ data: data?.[0] ?? null, error }); },
      single() { const { data, error } = q.run(); return Promise.resolve({ data: data?.[0] ?? null, error }); },
      then(res, rej) { return Promise.resolve(q.run()).then(res, rej); },
    };
    return q;
  };
  return { from, tables };
}

const SUN_OPEN = new Date('2026-11-29T05:42:00Z');    // 주일 14:42 KST
const SUN_LATE = new Date('2026-11-29T08:30:00Z');    // 주일 17:30 KST — 닫힘
const SAT = new Date('2026-11-28T03:00:00Z');         // 토요일 12:00 KST
const base = () => fakeDb({
  services: [{ id: 'svc', service_date: '2026-11-29', kind: 'sunday', status: 'published' }],
  people: [
    { id: '00000000-0000-4000-8000-0000000000a1', name: '노준석', removed_at: null },
    { id: '00000000-0000-4000-8000-0000000000b1', name: '김민준', removed_at: null }, { id: '00000000-0000-4000-8000-0000000000b2', name: '김민준', removed_at: null },
    { id: '00000000-0000-4000-8000-0000000000c1', name: '떠난사람', removed_at: '2026-01-01' },
  ],
  groups: [{ id: 'g1', name: '콩순', type: 'sun', year: 2026 }, { id: 'g2', name: '선착순', type: 'sun', year: 2026 }],
  group_members: [{ group_id: 'g1', person_id: '00000000-0000-4000-8000-0000000000b1' }, { group_id: 'g2', person_id: '00000000-0000-4000-8000-0000000000b2' }],
  attendance: [], checkin_devices: [],
});
const DEV = 'device-aaaa-1111', DEV2 = 'device-bbbb-2222';

// 시간 창 — 주일 12:30 ≤ t < 17:30 (사용자 결정 2026-11-28)
assert.strictEqual(isOpen(kstNow(SUN_OPEN), false), true, '주일 14:42는 열림');
assert.strictEqual(isOpen(kstNow(new Date('2026-11-29T03:29:00Z')), false), false, '주일 12:29는 닫힘');
assert.strictEqual(isOpen(kstNow(new Date('2026-11-29T03:30:00Z')), false), true, '주일 12:30은 열림');
assert.strictEqual(isOpen(kstNow(SUN_LATE), false), false, '주일 17:30은 닫힘');
assert.strictEqual(isOpen(kstNow(SAT), false), false, '토요일은 닫힘');
{
  const db = base();
  assert.deepStrictEqual(await checkIn({ supabase: db, body: { name: '노준석', device: DEV }, now: SAT, anytime: false }), { state: 'closed' }, '시간 밖');
  assert.strictEqual(db.tables.attendance.length, 0);
}

// 주보가 없으면 출석하지 않는다
{
  const db = base(); db.tables.services[0].status = 'draft';
  const out = await checkIn({ supabase: db, body: { name: '노준석', device: DEV }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(out.state, 'noService', '발행 전 주보');
}

// 이름이 맞으면 출석 + 주보 주소 · 띄어쓰기는 보지 않는다 · 같은 폰 두 번은 다시 done
{
  const db = base();
  const out = await checkIn({ supabase: db, body: { name: ' 노 준석 ', device: DEV, via: 'tag' }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(out.state, 'done', `띄어쓰기 섞인 이름도 출석 (${out.state})`);
  assert.strictEqual(out.personId, '00000000-0000-4000-8000-0000000000a1');
  assert.match(out.url, /^\/w\/svc\/[\w-]{22}$/, '그날 주보 공개 주소');
  assert.strictEqual(out.at, '14:42');
  assert.deepStrictEqual(db.tables.attendance.map(a => [a.service_id, a.person_id]), [['svc', '00000000-0000-4000-8000-0000000000a1']]);
  const again = await checkIn({ supabase: db, body: { personId: '00000000-0000-4000-8000-0000000000a1', device: DEV, via: 'tag' }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(again.state, 'done', '기억한 사람으로 다시 찍어도 done');
  assert.strictEqual(db.tables.attendance.length, 1, '출석은 한 줄');
  // 한 폰은 그 주일에 한 사람 — 같은 폰으로 다른 이름을 넣으면 막힌다
  const other = await checkIn({ supabase: db, body: { name: '김민준', device: DEV }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(other.state === 'choose' ? 'choose' : other.state, 'choose', '동명이인은 먼저 고른다');
  const blocked = await checkIn({ supabase: db, body: { personId: '00000000-0000-4000-8000-0000000000b1', name: '김민준', device: DEV }, now: SUN_OPEN, anytime: false });
  assert.deepStrictEqual([blocked.state, blocked.name], ['already', '노준석'], '한 폰 한 사람');
  assert.strictEqual(db.tables.attendance.length, 1, '막힌 출석은 저장하지 않는다');
}

// 동명이인 — 순 이름으로 고르기(다른 사람 이름은 내보내지 않는다)
{
  const db = base();
  const out = await checkIn({ supabase: db, body: { name: '김민준', device: DEV2 }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(out.state, 'choose', '같은 이름 둘');
  assert.deepStrictEqual(out.choices.map(c => c.sun).sort(), ['선착순', '콩순']);
  assert.ok(!JSON.stringify(out).includes('노준석'), '다른 사람 이름 없음');
  const pick = await checkIn({ supabase: db, body: { personId: '00000000-0000-4000-8000-0000000000b2', name: '김민준', device: DEV2 }, now: SUN_OPEN, anytime: false });
  assert.deepStrictEqual([pick.state, pick.personId], ['done', '00000000-0000-4000-8000-0000000000b2']);
}

// 명단에 없는 이름 — 먼저 묻고, '최근에 왔어요'면 새신자 + 확인 전으로 등록 · 환송한 사람 이름은 명단에 없는 것으로 본다
{
  const db = base();
  const ask = await checkIn({ supabase: db, body: { name: '홍길동', device: DEV2, via: 'qr' }, now: SUN_OPEN, anytime: false });
  assert.deepStrictEqual(ask, { state: 'confirmNew', name: '홍길동' }, '바로 등록하지 않는다');
  assert.strictEqual(db.tables.people.length, 4);
  const made = await checkIn({ supabase: db, body: { name: '홍길동', device: DEV2, via: 'qr', confirmNew: true }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(made.state, 'done');
  const row = db.tables.people.find(p => p.name === '홍길동');
  assert.deepStrictEqual([row.newcomer_at, row.pending_via], ['2026-11-29', 'qr'], '새신자 날짜 · 확인 전(들어온 길)');
  assert.strictEqual(db.tables.attendance.at(-1).person_id, row.id);
  const gone = await checkIn({ supabase: db, body: { name: '떠난사람', device: 'device-cccc-3333' }, now: SUN_OPEN, anytime: false });
  assert.strictEqual(gone.state, 'confirmNew', '환송한 사람은 맞추지 않는다');
}

// 기억한 사람이 사라졌으면 이름부터 다시 · 폰 표시가 없으면 거절
{
  const db = base();
  assert.strictEqual((await checkIn({ supabase: db, body: { personId: '00000000-0000-4000-8000-000000000000', device: DEV }, now: SUN_OPEN, anytime: false })).state, 'ask');
  assert.ok((await checkIn({ supabase: db, body: { name: '노준석', device: 'x' }, now: SUN_OPEN, anytime: false })).error, '폰 표시 없음');
}

console.log('PASS  주일 출석 — 시간 창 · 주보 · 이름 맞추기 · 순 고르기 · 새신자 확인 전 · 한 폰 한 사람');
