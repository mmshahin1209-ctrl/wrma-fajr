import { GROUPS, AGES, RULES, LETTERS, phaseAt, isOpen, goodSlots, clock, addDays, parse12, time12, cleanName, cleanPhone, weakPin, score, ranked, shown } from '../public/core.js';
import TABLES from './schema.js';

class Oops extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array(s.match(/../g).map(x => parseInt(x, 16)));
const token = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const secs = () => Math.floor(Date.now() / 1000);

/* ---------- keys: everything is tied to the PEPPER secret, which is not in the database ---------- */
async function mac(env, label, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(label + '\u0000' + data));
}
const macHex = async (...a) => hex(await mac(...a));
const same = (a, b) => { // takes the same time whether or not they match
  const x = enc.encode(String(a)), y = enc.encode(String(b)); let d = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) d |= (x[i] ?? 0) ^ y[i];
  return d === 0;
};
const boxKey = async env => crypto.subtle.importKey('raw', await mac(env, 'phone-key', ''), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return hex(iv) + ':' + hex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await boxKey(env), enc.encode(text)));
}
async function unseal(env, s) {
  const [iv, body] = s.split(':');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(iv) }, await boxKey(env), unhex(body)));
}
function letters(buf, n) { // even spread over LETTERS
  let v = BigInt('0x' + hex(buf).slice(0, 48)), s = '';
  for (let i = 0; i < n; i++) { s += LETTERS[Number(v % BigInt(LETTERS.length))]; v /= BigInt(LETTERS.length); }
  return s;
}
const randomCode = n => letters(crypto.getRandomValues(new Uint8Array(24)), n);
const tvCode = async (env, day, slot) => letters(await mac(env, 'tv-code', day + '|' + slot), 6);

/* ---------- limits, cookies, sessions ---------- */
async function hit(env, key, max, window) { // counts first, so many tries at once can't slip through
  const now = secs();
  const r = await env.DB.prepare(`INSERT INTO limits(k,n,reset) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET
    n=CASE WHEN reset<?3 THEN 1 ELSE n+1 END, reset=CASE WHEN reset<?3 THEN ?2 ELSE reset END RETURNING n`).bind(key, now + window, now).first();
  if (r.n > max) throw new Oops(429, 'Too many tries. Wait a few minutes, then try again.');
}
const clear = (env, key) => env.DB.prepare('DELETE FROM limits WHERE k=?').bind(key).run();
const cookie = (name, value, age) => `__Host-${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const readCookie = (req, name) => (new RegExp(`(?:^|;\\s*)__Host-${name}=([0-9a-f]{64})(?:;|$)`).exec(req.headers.get('cookie') || '') || [])[1];
async function openSession(env, kind, ref, age) {
  const t = token();
  await env.DB.prepare('INSERT INTO sessions(mac,kind,ref,expires) VALUES(?,?,?,?)').bind(await macHex(env, 'session', t), kind, ref, secs() + age).run();
  return cookie(kind, t, age);
}
async function who(req, env, kind) {
  const t = readCookie(req, kind); if (!t) return null;
  const r = await env.DB.prepare('SELECT ref FROM sessions WHERE mac=? AND kind=? AND expires>?').bind(await macHex(env, 'session', t), kind, secs()).first();
  return r && r.ref;
}
async function need(req, env, kind) { const r = await who(req, env, kind); if (!r) throw new Oops(401, 'Please sign in.'); return r; }
const endSession = async (req, env, kind) => { const t = readCookie(req, kind); if (t) await env.DB.prepare('DELETE FROM sessions WHERE mac=?').bind(await macHex(env, 'session', t)).run(); };
const log = (env, what) => env.DB.prepare('INSERT INTO audit(at,what) VALUES(?,?)').bind(secs(), what).run();

/* ---------- time ---------- */
// Test mode needs DEV=1 and localhost, so it can't be switched on for the real site by mistake.
const local = req => ['localhost', '127.0.0.1'].includes(new URL(req.url).hostname);
const testing = (req, env) => env.DEV === '1' && !!req && local(req);
const nowMs = (req, env) => testing(req, env) && Number(req.headers.get('x-test-now')) || Date.now();
const offset = env => Number(env.UTC_OFFSET_MINUTES);
async function moment(req, env) {
  const ms = nowMs(req, env), day = clock(ms, offset(env)).day;
  const { results } = await env.DB.prepare('SELECT day,iqamah FROM times WHERE day IN(?,?)').bind(day, addDays(day, 1)).all();
  const at = d => results.find(r => r.day === d)?.iqamah;
  return { ms, ...phaseAt({ ms, offset: offset(env), start: env.SEASON_START, end: env.SEASON_END, iqamah: at(day), tomorrow: at(addDays(day, 1)) }) };
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export function readFeed(feed) { // only believe a time that sits between the start of Fajr and sunrise
  const day = s => { const m = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(s || ''); return m && MONTHS.includes(m[1]) ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
  const sun = new Map((feed?.data?.salah || []).map(r => [day(r.date), r])), good = [], bad = [];
  for (const r of feed?.data?.iqamah || []) {
    const d = day(r.date), s = sun.get(d), iq = parse12(r.fajr), from = parse12(s?.fajr), to = parse12(s?.sunrise);
    (d && iq != null && from != null && to != null && iq >= from && iq < to ? good : bad).push({ day: d, iqamah: iq });
  }
  return { good, bad };
}
async function syncTimes(env, ms = Date.now()) {
  const from = clock(ms, offset(env)).day;
  const r = await fetch(`https://masjidal.com/api/v1/time/range?masjid_id=${encodeURIComponent(env.MASJIDAL_ID)}&from_date=${from}&to_date=${addDays(from, 14)}`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error('feed ' + r.status);
  const { good, bad } = readFeed(await r.json());
  if (good.length) await env.DB.batch(good.map(t => env.DB.prepare(`INSERT INTO times(day,iqamah,source) VALUES(?,?,'feed') ON CONFLICT(day) DO UPDATE SET iqamah=excluded.iqamah WHERE source='feed'`).bind(t.day, t.iqamah)));
  if (bad.length) await log(env, `Skipped ${bad.length} prayer times that looked wrong`);
  return good.length;
}

/* ---------- leaderboard (worked out once after each change, then reused) ---------- */
async function board(env, day) {
  const key = 'board:' + day, hitRow = await env.DB.prepare('SELECT v FROM cache WHERE k=?').bind(key).first();
  if (hitRow) return JSON.parse(hitRow.v);
  const [p, c] = await env.DB.batch([env.DB.prepare('SELECT id,account,name,g,a,by,anon FROM people'), env.DB.prepare('SELECT person,day,early FROM checkins WHERE day>=? AND day<=?').bind(env.SEASON_START, env.SEASON_END)]);
  const rows = score({ people: p.results, checkins: c.results, day, start: env.SEASON_START });
  await env.DB.batch([env.DB.prepare('DELETE FROM cache'), env.DB.prepare('INSERT OR REPLACE INTO cache(k,v) VALUES(?,?)').bind(key, JSON.stringify(rows))]);
  return rows;
}
const changed = env => env.DB.prepare('DELETE FROM cache').run();

/* ---------- people ---------- */
async function newPerson(env, account, b) {
  const name = cleanName(b.first, b.initial);
  if (!name) throw new Oops(400, 'Enter a first name and one letter for the last name.');
  if (!Object.hasOwn(GROUPS, b.g)) throw new Oops(400, 'Choose brothers or sisters.');
  if (!Object.hasOwn(AGES, b.a)) throw new Oops(400, 'Choose an age group.');
  if (b.a === 'k' && b.consent !== true) throw new Oops(400, 'A parent needs to say yes for anyone 12 and under.');
  let by = null;
  if (b.friend) {
    const f = await env.DB.prepare('SELECT id,account FROM people WHERE code=?').bind(String(b.friend).toUpperCase().trim()).first();
    if (!f) throw new Oops(400, 'That friend code isn’t right. Check it, or leave it empty.');
    if (f.account !== account) by = f.id;
  }
  return env.DB.prepare('INSERT INTO people(id,account,name,g,a,code,by,anon,consent,created) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(token(12), account, name, b.g, b.a, randomCode(5), by, b.anon === true ? 1 : 0, b.a === 'k' ? secs() : null, secs());
}
async function removePeople(env, ids, account) {
  const q = [];
  for (const id of ids) q.push(env.DB.prepare('DELETE FROM checkins WHERE person=?').bind(id), env.DB.prepare('UPDATE people SET by=NULL WHERE by=?').bind(id), env.DB.prepare('DELETE FROM people WHERE id=?').bind(id));
  q.push(env.DB.prepare('DELETE FROM sessions WHERE ref=?1 AND NOT EXISTS(SELECT 1 FROM people WHERE account=?1)').bind(account),
    env.DB.prepare('DELETE FROM accounts WHERE id=?1 AND NOT EXISTS(SELECT 1 FROM people WHERE account=?1)').bind(account), env.DB.prepare('DELETE FROM cache'));
  await env.DB.batch(q);
}
/* ---------- the masjid's wifi (optional) ----------
   Phones have to be on the same internet connection as a connected TV. Only a scrambled form of the address is kept. */
const WIFI_FRESH = 900;
const network = (req, env) => { // a whole IPv4 address, or the first half of an IPv6 one
  const ip = (testing(req, env) && req.headers.get('x-test-ip')) || req.headers.get('cf-connecting-ip') || 'local';
  if (!ip.includes(':')) return macHex(env, 'net', ip);
  const [a, b] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const full = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return macHex(env, 'net', full.slice(0, 4).map(x => parseInt(x || '0', 16).toString(16)).join(':'));
};
const wifiOn = async env => (await env.DB.prepare(`SELECT v FROM settings WHERE k='wifi'`).first())?.v === 'on'; // off until an admin turns it on
const atMasjid = async (req, env) => !!(await env.DB.prepare('SELECT 1 x FROM nets WHERE net=? AND seen>?').bind(await network(req, env), secs() - WIFI_FRESH).first());
const publicState = (env, m) => ({ phase: m.phase, day: m.day, iqamah: m.iqamah, opens: m.opens, reopens: m.reopens, closes: m.closes, nextOpen: m.nextOpen, endsIn: m.endsIn, start: env.SEASON_START, end: env.SEASON_END });

/* ---------- routes ---------- */
const SEASON_AGE = 60 * 60 * 24 * 60;
const routes = {
  'GET /api/state': async (req, env) => json(publicState(env, await moment(req, env))),

  'POST /api/signup': async (req, env, b, ip) => {
    await hit(env, 'signup:' + ip, 60, 3600); // the whole masjid shares one wifi, so this stays roomy
    const phone = cleanPhone(b.phone), pin = String(b.pin ?? '');
    if (!phone) throw new Oops(400, 'Enter a 10-digit phone number.');
    if (!/^\d{4}$/.test(pin)) throw new Oops(400, 'Choose a 4-digit PIN.');
    if (weakPin(pin)) throw new Oops(400, 'That PIN is too easy to guess. Choose another.');
    const id = token(12), salt = token(16), person = await newPerson(env, id, b);
    try {
      await env.DB.batch([env.DB.prepare('INSERT INTO accounts(id,phone_mac,phone_enc,salt,pin_mac,created) VALUES(?,?,?,?,?,?)')
        .bind(id, await macHex(env, 'phone', phone), await seal(env, phone), salt, await macHex(env, 'pin', salt + pin), secs()), person, env.DB.prepare('DELETE FROM cache')]);
    } catch (e) { if (/UNIQUE/.test(e.message)) throw new Oops(409, 'We couldn’t sign up that number. If you’ve signed up before, sign in instead.'); throw e; }
    return json({ ok: true }, 200, { 'set-cookie': await openSession(env, 'member', id, SEASON_AGE) });
  },
  'POST /api/signin': async (req, env, b, ip) => {
    await hit(env, 'signin:' + ip, 80, 900);
    const phoneMac = await macHex(env, 'phone', cleanPhone(b.phone) || 'none'), key = 'pin:' + phoneMac;
    await hit(env, key, 5, 900);
    await hit(env, 'day:' + key, 15, 86400); // so a PIN can't be worn down over weeks
    const a = await env.DB.prepare('SELECT id,salt,pin_mac FROM accounts WHERE phone_mac=?').bind(phoneMac).first();
    const ok = same(await macHex(env, 'pin', (a?.salt || 'none') + String(b.pin ?? '')), a?.pin_mac || 'x'.repeat(64));
    if (!a || !ok) throw new Oops(401, 'That phone number and PIN don’t match.');
    await clear(env, key);
    return json({ ok: true }, 200, { 'set-cookie': await openSession(env, 'member', a.id, SEASON_AGE) });
  },
  'POST /api/signout': async (req, env) => { await endSession(req, env, 'member'); return json({ ok: true }, 200, { 'set-cookie': cookie('member', '', 0) }); },

  'GET /api/me': async (req, env) => {
    const acc = await need(req, env, 'member'), m = await moment(req, env), rows = await board(env, m.day);
    const { results: mine } = await env.DB.prepare('SELECT id,code FROM people WHERE account=? ORDER BY created').bind(acc).all();
    const { results: days } = await env.DB.prepare('SELECT person,day,early FROM checkins WHERE person IN(SELECT id FROM people WHERE account=?)').bind(acc).all();
    const away = isOpen(m.phase) && await wifiOn(env) && !await atMasjid(req, env);
    return json({ ...publicState(env, m), away, people: mine.map(({ id, code }) => {
      const r = rows.find(x => x.id === id); if (!r) return null;
      const peers = ranked(rows.filter(x => x.g === r.g && x.a === r.a));
      return { id, code, name: r.name, anon: !!r.anon, g: r.g, a: r.a, pts: r.pts, fajrs: r.fajrs, today: r.today, rank: peers.find(x => x.id === id)?.rank ?? null, friends: rows.filter(x => x.by === id).length, days: Object.fromEntries(days.filter(d => d.person === id).map(d => [d.day, d.early])) };
    }).filter(Boolean) });
  },
  'POST /api/person': async (req, env, b) => {
    const acc = await need(req, env, 'member');
    const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM people WHERE account=?').bind(acc).first();
    if (n >= 6) throw new Oops(400, 'One phone can hold 6 people.');
    await env.DB.batch([await newPerson(env, acc, b), env.DB.prepare('DELETE FROM cache')]);
    return json({ ok: true });
  },
  'POST /api/hide': async (req, env, b) => { // go anonymous, or come back
    const acc = await need(req, env, 'member'); if (typeof b.anon !== 'boolean') throw new Oops(400, 'Choose yes or no.');
    const r = await env.DB.prepare('UPDATE people SET anon=? WHERE id=? AND account=?').bind(b.anon ? 1 : 0, String(b.id), acc).run();
    if (!r.meta.changes) throw new Oops(404, 'That person isn’t on this phone.');
    await changed(env); return json({ ok: true });
  },
  'POST /api/checkin': async (req, env, b) => {
    const acc = await need(req, env, 'member'), m = await moment(req, env);
    if (!isOpen(m.phase)) throw new Oops(409, 'Check-in is closed right now.');
    if (await wifiOn(env) && !await atMasjid(req, env)) throw new Oops(403, 'You need to be on the masjid’s wifi. Join it, turn off any VPN, then try again.');
    await hit(env, 'code:' + acc, 6, 600);
    const typed = String(b.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let good = false; for (const slot of goodSlots(m.ms)) good = same(typed, await tvCode(env, m.day, slot)) || good;
    if (!good) throw new Oops(400, 'That code isn’t right. Look at the TV and try the newest one.');
    const { results } = await env.DB.prepare('SELECT id FROM people WHERE account=?').bind(acc).all();
    const want = Array.isArray(b.people) ? b.people.slice(0, 6).map(String) : [], ids = results.map(r => r.id).filter(id => want.includes(id));
    if (!ids.length) throw new Oops(400, 'Choose who is here.');
    await env.DB.batch([...ids.map(id => env.DB.prepare(`INSERT OR IGNORE INTO checkins(person,day,early,via,at) VALUES(?,?,?,'code',?)`).bind(id, m.day, m.phase === 'before' ? 1 : 0, secs())), env.DB.prepare('DELETE FROM cache')]);
    await clear(env, 'code:' + acc);
    return json({ ok: true, points: m.phase === 'before' ? RULES.early : RULES.onTime });
  },
  'POST /api/leave': async (req, env, b) => {
    const acc = await need(req, env, 'member');
    if (b.sure !== true) throw new Oops(400, 'Please confirm.');
    const { results } = await env.DB.prepare('SELECT id FROM people WHERE account=?').bind(acc).all();
    await removePeople(env, results.map(r => r.id), acc);
    return json({ ok: true }, 200, { 'set-cookie': cookie('member', '', 0) });
  },
  'GET /api/board': async (req, env) => { // names are for people taking part and the masjid TVs, not the open web
    const acc = await need(req, env, 'member'), m = await moment(req, env);
    // Anyone can sign up from anywhere, so nobody sees other people's names until they've checked in at the masjid once.
    const been = await env.DB.prepare('SELECT 1 x FROM checkins WHERE person IN(SELECT id FROM people WHERE account=?) LIMIT 1').bind(acc).first();
    return json({ locked: !been, rows: (await board(env, m.day)).filter(r => been || r.account === acc).map(r => ({ name: shown(r), g: r.g, a: r.a, pts: r.pts, fajrs: r.fajrs, wpts: r.wpts, wfajrs: r.wfajrs, today: r.today, mine: r.account === acc })) });
  },

  'POST /api/tv/start': async (req, env, b, ip) => {
    await hit(env, 'tv:' + ip, 30, 3600);
    const t = token(), pair = randomCode(6);
    await env.DB.prepare('INSERT INTO tvs(id,mac,pair,created) VALUES(?,?,?,?)').bind(token(8), await macHex(env, 'tv', t), pair, secs()).run();
    return json({ paired: false, pair }, 200, { 'set-cookie': cookie('tv', t, SEASON_AGE * 2) });
  },
  'GET /api/tv': async (req, env) => {
    const t = readCookie(req, 'tv'), tv = t && await env.DB.prepare('SELECT * FROM tvs WHERE mac=?').bind(await macHex(env, 'tv', t)).first();
    if (!tv || (!tv.ok && tv.created < secs() - 900)) throw new Oops(401, 'This TV isn’t connected.');
    if (!tv.ok) return json({ paired: false, pair: tv.pair });
    if (await wifiOn(env)) await env.DB.prepare(`INSERT INTO nets(net,tv,seen) VALUES(?1,?2,?3) ON CONFLICT(net,tv) DO UPDATE SET seen=?3 WHERE seen<?3-240`).bind(await network(req, env), tv.id, secs()).run();
    const m = await moment(req, env), rows = await board(env, m.day), out = { paired: true, shows: tv.shows, ...publicState(env, m), here: { b: 0, s: 0 }, boards: [] };
    for (const r of rows) if (r.today) out.here[r.g]++;
    for (const g in GROUPS) if (tv.shows === 'all' || tv.shows === g) for (const a in AGES) {
      const top = ranked(rows.filter(r => r.g === g && r.a === a).map(r => ({ ...r, name: shown(r) }))).slice(0, 5).map(({ rank, name, pts, fajrs, today }) => ({ rank, name, pts, fajrs, today }));
      if (top.length) out.boards.push({ g, a, rows: top });
    }
    if (isOpen(m.phase)) { const s = Math.floor(m.ms / RULES.slotMs); out.code = await tvCode(env, m.day, s); out.codeEndsIn = (s + 1) * RULES.slotMs - m.ms; }
    return json(out);
  },

  'POST /api/admin/login': async (req, env, b, ip) => {
    await hit(env, 'admin:' + ip, 5, 900);
    if (!same(await macHex(env, 'admin', String(b.password ?? '')), await macHex(env, 'admin', env.ADMIN_PASSWORD))) { await log(env, 'Someone typed a wrong admin password'); throw new Oops(401, 'That password isn’t right.'); }
    await clear(env, 'admin:' + ip); await log(env, 'Admin signed in');
    return json({ ok: true }, 200, { 'set-cookie': await openSession(env, 'admin', 'admin', 60 * 60 * 12) });
  },
  'POST /api/admin/logout': async (req, env) => { await endSession(req, env, 'admin'); return json({ ok: true }, 200, { 'set-cookie': cookie('admin', '', 0) }); },
  'GET /api/admin': async (req, env) => {
    await need(req, env, 'admin');
    const m = await moment(req, env), rows = await board(env, m.day);
    const [t, tvs, audit] = await env.DB.batch([env.DB.prepare('SELECT day,iqamah,source FROM times WHERE day>=? ORDER BY day LIMIT 8').bind(m.day), env.DB.prepare('SELECT id,name,shows FROM tvs WHERE ok=1 ORDER BY created'), env.DB.prepare('SELECT at,what FROM audit ORDER BY id DESC LIMIT 12')]);
    return json({ ...publicState(env, m), wifi: await wifiOn(env), times: t.results.map(x => ({ ...x, label: time12(x.iqamah) })), tvs: tvs.results, audit: audit.results, people: rows.map(({ id, name, anon, g, a, pts, fajrs, today }) => ({ id, name, anon: !!anon, g, a, pts, fajrs, today })) });
  },
  'POST /api/admin/tv': async (req, env, b) => {
    await need(req, env, 'admin');
    const name = String(b.name ?? '').trim().slice(0, 30) || 'TV', shows = ['all', 'b', 's'].includes(b.shows) ? b.shows : 'all';
    const r = await env.DB.prepare('UPDATE tvs SET ok=1,name=?,shows=? WHERE pair=? AND ok=0 AND created>?').bind(name, shows, String(b.pair ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''), secs() - 900).run();
    if (!r.meta.changes) throw new Oops(400, 'No TV is waiting with that code. Check the TV and try again.');
    await log(env, 'Connected a TV: ' + name); return json({ ok: true });
  },
  'POST /api/admin/tv/remove': async (req, env, b) => { await need(req, env, 'admin'); await env.DB.batch([env.DB.prepare('DELETE FROM tvs WHERE id=?').bind(String(b.id)), env.DB.prepare('DELETE FROM nets WHERE tv=?').bind(String(b.id))]); await log(env, 'Disconnected a TV'); return json({ ok: true }); },
  'POST /api/admin/wifi': async (req, env, b) => {
    await need(req, env, 'admin'); if (typeof b.on !== 'boolean') throw new Oops(400, 'Choose on or off.');
    await env.DB.prepare(`INSERT OR REPLACE INTO settings(k,v) VALUES('wifi',?)`).bind(b.on ? 'on' : 'off').run();
    await log(env, b.on ? 'Check-in needs the masjid’s wifi' : 'Check-in works on any internet'); return json({ ok: true });
  },
  'POST /api/admin/today': async (req, env, b) => {
    await need(req, env, 'admin'); const m = await moment(req, env);
    if (m.phase === 'soon' || m.phase === 'over') throw new Oops(409, 'The competition isn’t running today.');
    const p = await env.DB.prepare('SELECT name FROM people WHERE id=?').bind(String(b.id)).first(); if (!p) throw new Oops(404, 'That person isn’t signed up.');
    if (b.here === true) await env.DB.prepare(`INSERT OR IGNORE INTO checkins(person,day,early,via,at) VALUES(?,?,0,'admin',?)`).bind(String(b.id), m.day, secs()).run();
    else await env.DB.prepare('DELETE FROM checkins WHERE person=? AND day=?').bind(String(b.id), m.day).run();
    await changed(env); await log(env, `${b.here === true ? 'Checked in' : 'Took back today’s check-in for'} ${p.name}`); return json({ ok: true });
  },
  'POST /api/admin/remove': async (req, env, b) => {
    await need(req, env, 'admin'); const p = await env.DB.prepare('SELECT id,account,name FROM people WHERE id=?').bind(String(b.id)).first(); if (!p) throw new Oops(404, 'That person isn’t signed up.');
    await removePeople(env, [p.id], p.account); await log(env, 'Removed ' + p.name); return json({ ok: true });
  },
  'POST /api/admin/phone': async (req, env, b) => {
    await need(req, env, 'admin'); const p = await env.DB.prepare('SELECT p.name,a.phone_enc FROM people p JOIN accounts a ON a.id=p.account WHERE p.id=?').bind(String(b.id)).first(); if (!p) throw new Oops(404, 'That person isn’t signed up.');
    await log(env, 'Looked up the phone number for ' + p.name); return json({ phone: await unseal(env, p.phone_enc) });
  },
  'POST /api/admin/erase': async (req, env, b, ip) => {
    await need(req, env, 'admin'); const m = await moment(req, env);
    if (m.phase !== 'soon' && m.phase !== 'over') throw new Oops(409, 'You can erase everyone once the competition is over.');
    await hit(env, 'admin:' + ip, 5, 900);
    if (!same(await macHex(env, 'admin', String(b.password ?? '')), await macHex(env, 'admin', env.ADMIN_PASSWORD))) throw new Oops(401, 'That password isn’t right.');
    await clear(env, 'admin:' + ip);
    await env.DB.batch(['checkins', 'people', 'accounts', 'cache', 'audit'].map(t => env.DB.prepare('DELETE FROM ' + t)).concat(env.DB.prepare(`DELETE FROM sessions WHERE kind='member'`)));
    await log(env, 'Erased everyone’s details'); return json({ ok: true });
  },
  'POST /api/admin/time': async (req, env, b) => {
    await need(req, env, 'admin'); const m = /^(\d{2}):(\d{2})$/.exec(String(b.time ?? '')), min = m ? +m[1] * 60 + +m[2] : -1, day = String(b.day ?? '');
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Oops(400, 'Choose a day.');
    if (min < 180 || min > 540) throw new Oops(400, 'Fajr has to be between 3:00 and 9:00 in the morning.');
    await env.DB.prepare(`INSERT INTO times(day,iqamah,source) VALUES(?,?,'admin') ON CONFLICT(day) DO UPDATE SET iqamah=excluded.iqamah,source='admin'`).bind(day, min).run();
    await log(env, `Set Fajr iqamah on ${day} to ${time12(min)}`); return json({ ok: true });
  },
  'POST /api/admin/sync': async (req, env) => {
    await need(req, env, 'admin'); await env.DB.prepare(`DELETE FROM times WHERE source='admin'`).run();
    let n; try { n = await syncTimes(env, nowMs(req, env)); } catch { throw new Oops(502, 'WRMA’s prayer times didn’t load. Try again in a minute, or type the time in.'); }
    await log(env, 'Loaded WRMA’s prayer times'); return json({ ok: true, days: n });
  },
};

let made; // once for each running copy of the server
const tables = env => made ??= env.DB.batch(TABLES.map(t => env.DB.prepare(t))).catch(e => { made = null; throw e; });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if ((env.PEPPER || '').length < 32 || (env.ADMIN_PASSWORD || '').length < 14) throw new Oops(503, 'Setup isn’t finished yet.');
      if (!local(req) && /local-testing-only/.test(env.PEPPER + env.ADMIN_PASSWORD)) throw new Oops(503, 'Setup isn’t finished yet.'); // the example values are public
      await tables(env);
      const route = Object.hasOwn(routes, `${req.method} ${url.pathname}`) && routes[`${req.method} ${url.pathname}`];
      if (!route) throw new Oops(404, 'Not found.');
      let body = {};
      if (req.method === 'POST') { // only our own pages may send changes
        if (req.headers.get('origin') !== url.origin || req.headers.get('x-fajr') !== '1' || !(req.headers.get('content-type') || '').startsWith('application/json')) throw new Oops(403, 'Not allowed.');
        const text = await req.text(); if (text.length > 2000) throw new Oops(413, 'Too much.');
        try { body = JSON.parse(text || '{}'); } catch { throw new Oops(400, 'That didn’t come through. Try again.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Oops(400, 'That didn’t come through. Try again.');
      }
      const ip = (await macHex(env, 'ip', req.headers.get('cf-connecting-ip') || 'local')).slice(0, 24);
      return await route(req, env, body, ip);
    } catch (e) {
      if (e instanceof Oops) return json({ error: e.message }, e.status);
      console.error(e?.message); return json({ error: 'Something went wrong. Try again.' }, 500);
    }
  },
  async scheduled(_, env, ctx) {
    ctx.waitUntil((async () => {
      const now = secs();
      await tables(env);
      await env.DB.batch([env.DB.prepare('DELETE FROM nets WHERE seen<?').bind(now - 86400), env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(now), env.DB.prepare('DELETE FROM limits WHERE reset<?').bind(now), env.DB.prepare('DELETE FROM tvs WHERE ok=0 AND created<?').bind(now - 3600), env.DB.prepare('DELETE FROM audit WHERE at<?').bind(now - 7776000)]);
      await syncTimes(env);
    })());
  },
};
