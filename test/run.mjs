// Starts nothing by itself: run `npm run dev` in one window, then `npm test` in another.
import assert from 'node:assert/strict';
import { phaseAt, score, parse12, time12, cleanName } from '../public/core.js';
import { readFeed } from '../src/worker.js';
const B = process.env.BASE || 'http://localhost:8787', OFF = -420;
const at = (day, hh, mm, ss = 0) => Date.parse(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}Z`) - OFF * 60000;
const D = '2027-01-19', T = { early: at(D, 6, 40), before: at(D, 7, 46, 10), salah: at(D, 7, 52), after: at(D, 8, 0), done: at(D, 9, 0), dhuhr: at(D, 13, 36), asr: at(D, 15, 46), maghrib: at(D, 17, 55), isha: at(D, 19, 31) };
class Client {
  jar = {};
  async go(method, path, body, { now = T.before, headers = {}, raw } = {}) {
    const h = { 'x-test-now': String(now), cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(method === 'POST' ? { origin: B, 'x-fajr': '1', 'content-type': 'application/json' } : {}), ...headers };
    for (const k in h) if (h[k] == null) delete h[k];
    const r = await fetch(B + path, { method, headers: h, body: method === 'POST' ? raw ?? JSON.stringify(body || {}) : undefined });
    this.set = r.headers.getSetCookie(); for (const c of this.set) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); this.jar[k] = v; }
    let data; try { data = await r.json(); } catch {} return { s: r.status, d: data, h: r.headers };
  }
  get(p, o) { return this.go('GET', p, null, o); } post(p, b, o) { return this.go('POST', p, b, o); }
}
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('  ok  ' + name); };
const rnd = () => '604' + (2000000 + Math.floor(Math.random() * 7999999)); const kid = (o = {}) => ({ phone: rnd(), pin: '4826', first: 'Yusuf', initial: 'a', g: 'b', a: 't', ...o });

console.log('Rules');
await ok('phases follow iqamah to the second', () => {
  const p = (h, m, s, iq = 470) => phaseAt({ ms: at(D, h, m, s), offset: OFF, start: '2027-01-08', end: '2027-02-07', iqamah: iq, tomorrow: 465 });
  assert.deepEqual([p(6, 59, 59), p(7, 0, 0), p(7, 49, 59), p(7, 50, 0), p(7, 57, 59), p(7, 58, 0), p(8, 7, 59), p(8, 8, 0)].map(x => x.phase), ['early', 'before', 'before', 'salah', 'salah', 'after', 'after', 'done']);
  assert.equal(p(7, 0, 0).endsIn, 3000000); assert.equal(p(9, 0, 0).nextOpen, '7:00 AM');
  assert.equal(p(5, 44, 59, 375).phase, 'early'); assert.equal(p(5, 45, 0, 375).phase, 'before'); // an earlier Fajr opens earlier
  assert.equal(p(6, 11, 0, 375).phase, 'before'); assert.equal(p(7, 46, 0, null).phase, 'off');
  assert.equal(phaseAt({ ms: at('2027-02-08', 7, 46), offset: OFF, start: '2027-01-08', end: '2027-02-07', iqamah: 470 }).phase, 'over');
});
await ok('no other minute of the day is ever open', () => { let open = 0; for (let m = 0; m < 1440; m++) if (/before|after/.test(phaseAt({ ms: at(D, 0, 0) + m * 60000, offset: OFF, start: '2027-01-08', end: '2027-02-07', iqamah: 470 }).phase)) open++; assert.equal(open, 60); });
await ok('points: 10, 11 early, friend point only when both come, never for family', () => {
  const people = [{ id: 'x', account: '1', name: 'X', by: null }, { id: 'y', account: '2', name: 'Y', by: 'x' }, { id: 'z', account: '1', name: 'Z', by: 'x' }];
  const r = score({ people, day: '2027-01-09', start: '2027-01-08', checkins: [{ person: 'x', day: '2027-01-08', early: 1 }, { person: 'y', day: '2027-01-08', early: 0 }, { person: 'z', day: '2027-01-08', early: 0 }, { person: 'y', day: '2027-01-09', early: 0 }] });
  const g = i => r.find(p => p.id === i); assert.deepEqual([g('x').pts, g('y').pts, g('z').pts], [12, 20, 10]);
});
await ok('friend points stop at 5 a day', () => { const people = [{ id: 'h', account: 'h', name: 'H' }], checkins = [{ person: 'h', day: D, early: 0 }]; for (let i = 0; i < 20; i++) { people.push({ id: 'f' + i, account: 'f' + i, name: 'F', by: 'h' }); checkins.push({ person: 'f' + i, day: D, early: 0 }); } assert.equal(score({ people, checkins, day: D, start: '2027-01-08' })[0].pts, 15); });
await ok('prayer-time feed: reads WRMA’s format, rejects anything outside Fajr', () => {
  const f = (iq, d = 'Friday, Jan 8, 2027') => readFeed({ data: { salah: [{ date: 'Friday, Jan 8, 2027', fajr: '7:27AM', sunrise: '9:04AM' }], iqamah: [{ date: d, fajr: iq }] } });
  assert.deepEqual(f('7:50AM').good, [{ day: '2027-01-08', iqamah: 470 }]);
  for (const x of ['1:35PM', '9:04AM', '7:00AM', '', null, '99:99AM', '<b>']) assert.equal(f(x).good.length, 0); assert.equal(f('7:50AM', 'Saturday, Jan 9, 2027').good.length, 0); assert.equal(readFeed(null).good.length, 0);
});
await ok('names', () => { assert.equal(cleanName(' Abd  al-Rahman ', 'm'), 'Abd al-Rahman M.'); assert.equal(cleanName('يوسف', 'ع'), 'يوسف ع.'); for (const x of ['<script>', '', 'a'.repeat(30), '123', 'A"B']) assert.equal(cleanName(x, 'a'), null); assert.equal(cleanName('Ali', 'ab'), null); assert.equal(parse12('12:05 AM'), 5); assert.equal(time12(815), '1:35 PM'); });

console.log('Admin and TVs');
const admin = new Client(), tv = new Client(), out = new Client();
await ok('admin pages and actions are locked', async () => { for (const p of ['tv', 'tv/remove', 'today', 'remove', 'phone', 'time', 'sync', 'wifi', 'erase']) assert.equal((await out.post('/api/admin/' + p, {})).s, 401); assert.equal((await out.get('/api/admin')).s, 401); });
await ok('admin signs in; cookie is hidden from scripts and same-site only', async () => { assert.equal((await admin.post('/api/admin/login', { password: 'local-testing-only' })).s, 200); assert.match(admin.set[0], /HttpOnly; Secure; SameSite=Strict/); });
await ok('admin sets Fajr, and can’t set it to Dhuhr', async () => { assert.equal((await admin.post('/api/admin/time', { day: D, time: '07:50' })).s, 200); assert.equal((await admin.post('/api/admin/time', { day: D, time: '13:35' })).s, 400); });
await ok('a new TV shows nothing until an admin connects it', async () => {
  assert.equal((await out.get('/api/tv')).s, 401);
  const { d } = await tv.post('/api/tv/start'); assert.match(d.pair, /^[A-Z2-9]{6}$/);
  const w = await tv.get('/api/tv'); assert.equal(w.d.paired, false); assert.equal(w.d.code, undefined);
  assert.equal((await admin.post('/api/admin/tv', { pair: 'AAAAAA', name: 'x' })).s, 400);
  assert.equal((await admin.post('/api/admin/tv', { pair: d.pair, name: 'Brothers hall', shows: 'b' })).s, 200);
  assert.match((await tv.get('/api/tv')).d.code, /^[A-Z2-9]{6}$/);
});
await ok('the TV has a code only before and after Fajr, never at Dhuhr, Asr, Maghrib or Isha', async () => { for (const k in T) { const { d } = await tv.get('/api/tv', { now: T[k] }); assert.equal(!!d.code, k === 'before' || k === 'after', k); } });
await ok('the code moves when the iqamah moves', async () => { await admin.post('/api/admin/time', { day: D, time: '06:15' }); assert.equal((await tv.get('/api/tv')).d.code, undefined); assert.ok((await tv.get('/api/tv', { now: at(D, 6, 11) })).d.code); await admin.post('/api/admin/time', { day: D, time: '07:50' }); });

console.log('Signing up and checking in');
const a = new Client(), pa = kid(), b = new Client();
await ok('sign up, and the state page never leaks a code', async () => { assert.equal((await a.post('/api/signup', pa)).s, 200); assert.equal(JSON.stringify((await a.get('/api/state')).d).includes('"code"'), false); });
const meA = (await a.get('/api/me')).d.people[0];
await ok('bad sign-ups are refused', async () => { for (const o of [{ phone: '123' }, { pin: '1234' }, { pin: '7777' }, { pin: '12' }, { first: '<img onerror=x>' }, { g: 'x' }, { g: '__proto__' }, { a: 'constructor' }, { a: 'k' }, { friend: 'ZZZZZ' }]) assert.equal((await new Client().post('/api/signup', kid(o))).s, 400, JSON.stringify(o)); assert.equal((await new Client().post('/api/signup', { ...pa })).s, 409); });
await ok('right code works once; doing it again adds nothing', async () => {
  const { code } = (await tv.get('/api/tv')).d; assert.equal((await a.post('/api/checkin', { code: code.toLowerCase(), people: [meA.id] })).d.points, 11);
  await a.post('/api/checkin', { code, people: [meA.id] }); await a.post('/api/checkin', { code: (await tv.get('/api/tv', { now: T.after })).d.code, people: [meA.id] }, { now: T.after });
  const m = (await a.get('/api/me')).d.people[0]; assert.equal(m.pts, 11); assert.equal(m.fajrs, 1); assert.equal(m.rank, 1);
});
await ok('six check-ins at the same instant still count once', async () => { const c = new Client(); await c.post('/api/signup', kid()); const id = (await c.get('/api/me')).d.people[0].id, { code } = (await tv.get('/api/tv')).d; await Promise.all(Array.from({ length: 6 }, () => c.post('/api/checkin', { code, people: [id] }))); assert.equal((await c.get('/api/me')).d.people[0].pts, 11); });
await ok('friend code gives the inviter a point', async () => { await b.post('/api/signup', kid({ first: 'Bilal', friend: meA.code })); const id = (await b.get('/api/me')).d.people[0].id; await b.post('/api/checkin', { code: (await tv.get('/api/tv', { now: T.after })).d.code, people: [id] }, { now: T.after }); assert.equal((await b.get('/api/me')).d.people[0].pts, 10); assert.equal((await a.get('/api/me')).d.people[0].pts, 12); });
await ok('one phone can hold a family', async () => { assert.equal((await a.post('/api/person', { first: 'Maryam', initial: 'A', g: 's', a: 'k' })).s, 400); assert.equal((await a.post('/api/person', { first: 'Maryam', initial: 'A', g: 's', a: 'k', consent: true })).s, 200); assert.equal((await a.get('/api/me')).d.people.length, 2); });

console.log('Trying to cheat or break in');
const x = new Client(); await x.post('/api/signup', kid({ first: 'Mallory' })); const idX = (await x.get('/api/me')).d.people[0].id;
await ok('the right code is refused at Dhuhr, during salah, and after closing', async () => { const { code } = (await tv.get('/api/tv')).d; for (const k of ['early', 'salah', 'done', 'dhuhr', 'asr', 'isha']) assert.equal((await x.post('/api/checkin', { code, people: [idX] }, { now: T[k] })).s, 409); });
await ok('only the code on the TV works: made-up, short, long, empty and yesterday’s are refused', async () => {
  const c = new Client(); await c.post('/api/signup', kid()); const id = (await c.get('/api/me')).d.people[0].id, { code } = (await tv.get('/api/tv')).d;
  const Y = '2027-01-18'; await admin.post('/api/admin/time', { day: Y, time: '07:50' }); const old = (await tv.get('/api/tv', { now: at(Y, 7, 46, 10) })).d.code; assert.ok(old && old !== code);
  for (const bad of ['', 'AAAAAA', code.slice(0, 5), code + 'A', old]) assert.equal((await c.post('/api/checkin', { code: bad, people: [id] })).s, 400, bad);
  assert.equal((await c.get('/api/me')).d.people[0].pts, 0); assert.equal((await c.post('/api/checkin', { code, people: [id] })).s, 200);
});
await ok('a code lasts 2 minutes plus 30 seconds of grace, then dies', async () => {
  const c = new Client(); await c.post('/api/signup', kid()); const id = (await c.get('/api/me')).d.people[0].id, first = (await tv.get('/api/tv', { now: at(D, 7, 46, 0) })).d.code;
  assert.equal((await tv.get('/api/tv', { now: at(D, 7, 47, 59) })).d.code, first); assert.notEqual((await tv.get('/api/tv', { now: at(D, 7, 48, 0) })).d.code, first);
  assert.equal((await c.post('/api/checkin', { code: first, people: [id] }, { now: at(D, 7, 48, 31) })).s, 400); assert.equal((await c.post('/api/checkin', { code: first, people: [id] }, { now: at(D, 7, 48, 29) })).s, 200);
});
await ok('the wifi rule is off until an admin turns it on', async () => { const home = { headers: { 'x-test-ip': '203.0.113.9' } }; assert.equal((await admin.get('/api/admin')).d.wifi, false); assert.equal((await x.get('/api/me', home)).d.away, false); await admin.post('/api/admin/wifi', { on: true }); await tv.get('/api/tv'); });
await ok('with the wifi rule on, even the right code is refused from home', async () => {
  const { code } = (await tv.get('/api/tv')).d, home = { headers: { 'x-test-ip': '203.0.113.9' } };
  const r = await x.post('/api/checkin', { code, people: [idX] }, home); assert.equal(r.s, 403); assert.match(r.d.error, /wifi/);
  assert.equal((await x.get('/api/me', home)).d.away, true); assert.equal((await x.get('/api/me')).d.away, false); assert.equal((await x.get('/api/me')).d.people[0].pts, 0);
});
await ok('wifi match works on newer internet addresses too', async () => {
  const v6 = { headers: { 'x-test-ip': '2001:db8:1:2::5' } }; await tv.get('/api/tv', v6);
  for (const [ip, away] of [['2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd', false], ['2001:db8:1:3::5', true], ['2001:db8::5', true]]) assert.equal((await x.get('/api/me', { headers: { 'x-test-ip': ip } })).d.away, away, ip);
});
await ok('a TV nobody connected can’t open the door from home', async () => { const t = new Client(), home = { headers: { 'x-test-ip': '203.0.113.9' } }; await t.post('/api/tv/start', {}, home); await t.get('/api/tv', home); assert.equal((await x.get('/api/me', home)).d.away, true); });
await ok('admin can switch the wifi rule off and on', async () => { const home = { headers: { 'x-test-ip': '203.0.113.9' } }; assert.equal((await admin.post('/api/admin/wifi', { on: 'yes' })).s, 400); await admin.post('/api/admin/wifi', { on: false }); assert.equal((await x.get('/api/me', home)).d.away, false); await admin.post('/api/admin/wifi', { on: true }); assert.equal((await x.get('/api/me', home)).d.away, true); await admin.post('/api/admin/wifi', { on: false }); });
await ok('can’t check in somebody else', async () => { const { code } = (await tv.get('/api/tv')).d; assert.equal((await x.post('/api/checkin', { code, people: [meA.id] })).s, 400); });
await ok('guessing codes locks you out, even with the right one', async () => { const g = new Client(); await g.post('/api/signup', kid()); const id = (await g.get('/api/me')).d.people[0].id; for (let i = 0; i < 6; i++) await g.post('/api/checkin', { code: 'AAAAA' + 'BCDEFG'[i], people: [id] }); assert.equal((await g.post('/api/checkin', { code: (await tv.get('/api/tv')).d.code, people: [id] })).s, 429); });
await ok('guessing a PIN locks that number', async () => { const g = new Client(), p = kid(); await new Client().post('/api/signup', p); for (let i = 0; i < 5; i++) assert.equal((await g.post('/api/signin', { phone: p.phone, pin: '900' + i })).s, 401); assert.equal((await g.post('/api/signin', { phone: p.phone, pin: p.pin })).s, 429); });
await ok('sign-in gives the same answer for unknown numbers', async () => { const p = kid(); await new Client().post('/api/signup', p); const u = await out.post('/api/signin', { phone: rnd(), pin: '1111' }), w = await out.post('/api/signin', { phone: p.phone, pin: '1111' }); assert.deepEqual([u.s, u.d], [w.s, w.d]); });
await ok('right PIN signs you back in; signing out really ends it', async () => { const c = new Client(); assert.equal((await c.post('/api/signin', { phone: '+1 ' + pa.phone, pin: pa.pin })).s, 200); const old = { ...c.jar }; await c.post('/api/signout'); c.jar = old; assert.equal((await c.get('/api/me')).s, 401); });
await ok('leaderboard needs sign-in and never carries phones, ids or codes', async () => { assert.equal((await out.get('/api/board')).s, 401); const s = JSON.stringify((await a.get('/api/board')).d); for (const k of ['phone', 'account', '"id"', '"code"', pa.phone, meA.id]) assert.equal(s.includes(k), false, k); });
await ok('anonymous people’s names stay hidden from the board, other phones and the TV', async () => {
  const c = new Client(), p = kid({ first: 'Secretname', initial: 'q', anon: true }); await c.post('/api/signup', p); const id = (await c.get('/api/me')).d.people[0].id, { code } = (await tv.get('/api/tv')).d;
  await c.post('/api/checkin', { code, people: [id] }); assert.equal((await c.get('/api/me')).d.people[0].name, 'Secretname Q.');
  for (const [w, u] of [[a, '/api/board'], [c, '/api/board'], [tv, '/api/tv']]) { const s = JSON.stringify((await w.get(u)).d); assert.ok(!/Secretname/.test(s), u); assert.ok(/Anonymous/.test(s), u); }
  const row = (await admin.get('/api/admin')).d.people.find(r => r.id === id); assert.equal(row.name, 'Secretname Q.'); assert.equal(row.anon, true); assert.equal((await admin.post('/api/admin/phone', { id })).d.phone, p.phone);
});
await ok('you can switch anonymous on and off, but only for yourself', async () => {
  const c = new Client(); await c.post('/api/signup', kid({ first: 'Switcher' })); const id = (await c.get('/api/me')).d.people[0].id, seen = async () => /Switcher/.test(JSON.stringify((await a.get('/api/board')).d));
  assert.equal(await seen(), true); assert.equal((await a.post('/api/hide', { id, anon: true })).s, 404); assert.equal(await seen(), true); await c.post('/api/hide', { id, anon: true }); assert.equal(await seen(), false); await c.post('/api/hide', { id, anon: false }); assert.equal(await seen(), true); assert.equal((await out.post('/api/hide', { id, anon: false })).s, 401);
});
await ok('a stranger who signs up from home can’t see anyone’s name', async () => {
  const c = new Client(), home = { headers: { 'x-test-ip': '198.51.100.7' } }; assert.equal((await c.post('/api/signup', kid({ first: 'Stranger' }), home)).s, 200); const { d } = await c.get('/api/board', home);
  assert.equal(d.locked, true); assert.deepEqual(d.rows.map(r => r.name), ['Stranger A.']); assert.ok((await a.get('/api/board')).d.rows.length > 3);
});
await ok('other websites can’t send requests for you', async () => { for (const h of [{ origin: 'https://evil.example' }, { origin: null }, { 'x-fajr': null }, { 'content-type': 'text/plain' }]) assert.equal((await a.post('/api/leave', { sure: true }, { headers: h })).s, 403); assert.equal((await a.get('/api/me')).s, 200); });
await ok('database injection and junk input do nothing', async () => { for (const q of [`' OR 1=1 --`, `"; DROP TABLE people; --`, { $ne: 1 }, ['a'], null, 1e99]) { assert.ok((await out.post('/api/signin', { phone: q, pin: q })).s >= 400); assert.equal((await x.post('/api/person', { first: q, initial: q, g: q, a: q })).s, 400); assert.equal((await admin.post('/api/admin/today', { id: q, here: true })).s, 404); } for (const raw of ['[]', 'null', '{', '"x"']) assert.equal((await out.post('/api/signin', null, { raw })).s, 400); assert.equal((await out.post('/api/signin', null, { raw: 'x'.repeat(3000) })).s, 413); assert.equal((await a.get('/api/me')).s, 200); });
await ok('a member or TV cookie doesn’t work as admin', async () => { const c = new Client(); c.jar = { '__Host-admin': a.jar['__Host-member'] }; assert.equal((await c.get('/api/admin')).s, 401); c.jar = { '__Host-admin': tv.jar['__Host-tv'] }; assert.equal((await c.get('/api/admin')).s, 401); c.jar = { '__Host-admin': 'f'.repeat(64) }; assert.equal((await c.get('/api/admin')).s, 401); });
await ok('odd addresses give nothing away', async () => { for (const p of ['/api/', '/api/constructor', '/api/admin/x', '/api/__proto__']) assert.equal((await out.get(p)).s, 404); for (const p of ['/schema.sql', '/wrangler.toml', '/.dev.vars', '/src/worker.js']) { const r = await fetch(B + p); assert.ok(!/PEPPER|CREATE TABLE/.test(await r.text()), p); } });
await ok('disconnecting a TV cuts its codes off', async () => { const t2 = new Client(), { d } = await t2.post('/api/tv/start'); await admin.post('/api/admin/tv', { pair: d.pair, name: 'Lobby' }); assert.ok((await t2.get('/api/tv')).d.code); const id = (await admin.get('/api/admin')).d.tvs.at(-1).id; await admin.post('/api/admin/tv/remove', { id }); assert.equal((await t2.get('/api/tv')).s, 401); });
await ok('admin can add a missed check-in, take it back, look up a phone, and remove someone', async () => { await admin.post('/api/admin/today', { id: idX, here: true }, { now: T.dhuhr }); assert.equal((await x.get('/api/me')).d.people[0].pts, 10); await admin.post('/api/admin/today', { id: idX, here: false }); assert.equal((await x.get('/api/me')).d.people[0].pts, 0); assert.equal((await admin.post('/api/admin/phone', { id: meA.id })).d.phone, pa.phone); await admin.post('/api/admin/remove', { id: idX }); assert.equal((await x.get('/api/me')).s, 401); });
await ok('leaving deletes everything about you', async () => { assert.equal((await b.post('/api/leave', { sure: true })).s, 200); assert.equal((await b.get('/api/me')).s, 401); assert.equal((await a.get('/api/me')).d.people[0].pts, 11); });
await ok('erase: not during the competition, not without the password, and afterwards nothing is left', async () => {
  const over = { now: at('2027-02-09', 9, 0) }, count = async () => (await admin.get('/api/admin')).d.people.length;
  const before = await count(); assert.ok(before > 3);
  assert.equal((await admin.post('/api/admin/erase', { password: 'local-testing-only' })).s, 409); assert.equal((await admin.post('/api/admin/erase', { password: 'wrong' }, over)).s, 401); assert.equal(await count(), before);
  assert.equal((await admin.post('/api/admin/erase', { password: 'local-testing-only' }, over)).s, 200);
  assert.equal(await count(), 0); assert.equal((await a.get('/api/me')).s, 401); assert.equal((await new Client().post('/api/signin', pa)).s, 401);
});
await ok('five wrong admin passwords lock the door', async () => { const g = new Client(); for (let i = 0; i < 5; i++) assert.equal((await g.post('/api/admin/login', { password: 'wrong-password-' + i })).s, 401); assert.equal((await g.post('/api/admin/login', { password: 'local-testing-only' })).s, 429); });
console.log(`\n${n} checks passed`);
