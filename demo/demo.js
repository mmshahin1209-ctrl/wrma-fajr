// Practice version: the real pages, talking to a pretend server.
import { GROUPS, AGES, RULES, LETTERS, phaseAt, isOpen, goodSlots, clock, addDays, time12, cleanName, cleanPhone, weakPin, score, ranked, shown } from './core.js';
import { mountPhone, mountTv, mountAdmin } from './app.js';

const OFF = -420, DAY = '2027-01-19', START = '2027-01-08', END = '2027-02-07';
// Auto plays a whole Fajr in about ten minutes, over and over. Every screen works it out from the clock, so they all agree.
const T = (h, m, sec = 0) => ((h * 60 + m) * 60 + sec) * 1000, MIDNIGHT = Date.parse(DAY + 'T00:00:00Z') - OFF * 60000;
const LOOP = [[T(7, 45, 40), 260000], [T(7, 57, 15), 45000], [T(8, 4), 240000], [T(8, 8), 35000]], CYCLE = LOOP.reduce((n, x) => n + x[1], 0);
const STAGES = { auto: 0, before: T(7, 45, 40), salah: T(7, 52), after: T(7, 58, 20), dhuhr: T(13, 35) };
let stage = 'auto', since = 0, iqamah = { [DAY]: 470, '2027-01-20': 470, '2027-01-21': 470 }, typed = {}, wifi = false, shows = 'all', account = null, db = null;
const now = () => {
  if (stage !== 'auto') return MIDNIGHT + STAGES[stage] + Date.now() - since;
  let x = Date.now() % CYCLE; for (const [from, len] of LOOP) { if (x < len) return MIDNIGHT + from + x; x -= len; }
};
const round = () => stage === 'auto' ? Math.floor(Date.now() / CYCLE) : since;
const moment = () => ({ ms: now(), ...phaseAt({ ms: now(), offset: OFF, start: START, end: END, iqamah: iqamah[DAY], tomorrow: iqamah['2027-01-20'] }) });
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const code = slot => Array.from({ length: 6 }, (_, i) => LETTERS[hash(round() + '/' + slot + '/' + i + '/practice') % LETTERS.length]).join('');
const slotNow = () => Math.floor(now() / RULES.slotMs);

const NAMES = { b: 'Yusuf A,Bilal K,Hamza S,Zayd M,Ibrahim H,Omar T,Musa R,Idris N,Khalid B,Anas F,Suleiman D,Tariq W,Haris J,Ismail C,Ayman L,Rayan G,Zakariya P,Nuh E', s: 'Maryam A,Aisha K,Khadija S,Safiya M,Hafsa H,Sumayyah T,Zaynab R,Ruqayyah N,Noor B,Fatimah F,Amina D,Layla W,Asma J,Halima C,Yasmin L,Salma G,Iman P,Huda E' };
let samples, people = [], checkins = [], audit = [{ at: Date.now() / 1000, what: 'Loaded WRMA’s prayer times' }], tvs = [{ id: '1', name: 'Brothers hall', shows: 'b' }, { id: '2', name: 'Sisters upstairs', shows: 's' }, { id: '3', name: 'Entrance', shows: 'all' }], n = 0;
for (const g in NAMES) NAMES[g].split(',').forEach((name, i) => {
  const id = g + i, p = { id, account: id, name: name + '.', anon: i === 7 || (g === 's' && i === 1) ? 1 : 0, g, a: 'kty'[i % 3], by: i > 2 && i % 4 === 0 ? g + (i % 3) : null, code: Array.from({ length: 5 }, (_, j) => LETTERS[hash(id + j) % LETTERS.length]).join('') };
  people.push(p); const keen = 94 - Math.floor(i / 3) * 11;
  for (let d = 0; d < 11; d++) if (hash(id + 'd' + d) % 100 < keen) checkins.push({ person: id, day: addDays(START, d), early: hash(id + 'e' + d) % 100 < keen - 25 ? 1 : 0 });
  if (hash(id + 'now') % 100 < keen - 40) checkins.push({ person: id, day: DAY, early: 1 });
});
samples = { people: [...people], checkins: [...checkins] };

/* Live between your own screens: only what changes is shared, one small record each. Phone numbers and PINs never leave this tab. */
const share = (id, data) => db?.doc('practice/' + id).set(data).catch(() => {});
let mineN = Date.now().toString(36);
function apply(docs) {
  people = [...samples.people]; checkins = [...samples.checkins]; let st = null, tm = null, wf = null; const gone = new Set();
  for (const { id, d } of docs) {
    if (id === 'stage') st = d; else if (id === 'times') tm = d; else if (id === 'wifi') wf = d;
    else if (id.startsWith('p-')) people.push({ id: String(d.id), account: String(d.account), name: String(d.name).slice(0, 30), g: d.g === 's' ? 's' : 'b', a: AGES[d.a] ? d.a : 't', anon: d.anon ? 1 : 0, by: d.by ?? null, code: String(d.code).slice(0, 5) });
    else if (id.startsWith('x-')) gone.add(String(d.id));
  }
  for (const { id, d } of docs) if (id.startsWith('h-')) { checkins = checkins.filter(c => !(c.person === d.id && c.day === DAY)); if (d.here) checkins.push({ person: String(d.id), day: DAY, early: d.early ? 1 : 0 }); }
  people = people.filter(p => !gone.has(p.id)); checkins = checkins.filter(c => !gone.has(c.person));
  stage = st && Object.hasOwn(STAGES, st.stage) ? st.stage : 'auto'; since = Number(st?.since) || 0; wifi = wf?.on === true;
  if (tm?.iqamah) { iqamah = { ...iqamah, ...tm.iqamah }; typed = tm.typed || {}; }
  if (account && !people.some(p => p.account === account)) account = null;
}
const here = (id, on, early = 0) => { checkins = checkins.filter(c => !(c.person === id && c.day === DAY)); if (on) checkins.push({ person: id, day: DAY, early }); share('h-' + id, { id, here: on, early }); };
const no = (status, m) => { throw Object.assign(new Error(m), { status }); };
const rows = () => score({ people, checkins, day: DAY, start: START });
const state = m => ({ phase: m.phase, day: m.day, iqamah: m.iqamah, opens: m.opens, reopens: m.reopens, closes: m.closes, nextOpen: m.nextOpen, endsIn: m.endsIn, start: START, end: END });
const note = what => audit.unshift({ at: Date.now() / 1000, what });
function add(b, acc) {
  const name = cleanName(b.first, b.initial); if (!name) no(400, 'Enter a first name and one letter for the last name.');
  if (!GROUPS[b.g]) no(400, 'Choose brothers or sisters.'); if (!AGES[b.a]) no(400, 'Choose an age group.');
  if (b.a === 'k' && !b.consent) no(400, 'A parent needs to say yes for anyone 12 and under.');
  const f = b.friend && people.find(p => p.code === b.friend.toUpperCase()); if (b.friend && !f) no(400, 'That friend code isn’t right. Check it, or leave it empty.');
  const id = 'me' + mineN + n++, p = { id, account: acc, name, anon: b.anon ? 1 : 0, g: b.g, a: b.a, by: f && f.account !== acc ? f.id : null, code: Array.from({ length: 5 }, (_, j) => LETTERS[hash(id + name + j) % LETTERS.length]).join('') };
  people.push(p); share('p-' + id, p); return p;
}
const logins = new Map();
async function api(path, b) {
  const m = moment(), member = () => account || no(401, 'Please sign in.');
  switch (path) {
    case 'state': return state(m);
    case 'signup': { const ph = cleanPhone(b.phone); if (!ph) no(400, 'Enter a 10-digit phone number.'); if (!/^\d{4}$/.test(b.pin)) no(400, 'Choose a 4-digit PIN.'); if (weakPin(b.pin)) no(400, 'That PIN is too easy to guess. Choose another.'); if (logins.has(ph)) no(409, 'We couldn’t sign up that number. If you’ve signed up before, sign in instead.'); const acc = 'a' + mineN + n++; add(b, acc); logins.set(ph, { pin: b.pin, acc }); account = acc; return {}; }
    case 'signin': { const ph = cleanPhone(b.phone); if (!ph || logins.get(ph)?.pin !== b.pin) no(401, 'That phone number and PIN don’t match.'); account = logins.get(ph).acc; return {}; }
    case 'signout': account = null; return {};
    case 'leave': { const ids = people.filter(p => p.account === account).map(p => p.id); people = people.filter(p => !ids.includes(p.id)); checkins = checkins.filter(c => !ids.includes(c.person)); for (const id of ids) share('x-' + id, { id }); for (const [k, v] of logins) if (v.acc === account) logins.delete(k); account = null; return {}; }
    case 'person': add(b, member()); return {};
    case 'me': { member(); const all = rows(); return { ...state(m), people: people.filter(p => p.account === account).map(p => { const r = all.find(x => x.id === p.id); return { ...r, anon: !!p.anon, code: p.code, rank: ranked(all.filter(x => x.g === p.g && x.a === p.a)).find(x => x.id === p.id)?.rank ?? null, friends: people.filter(x => x.by === p.id).length, days: Object.fromEntries(checkins.filter(c => c.person === p.id).map(c => [c.day, c.early])) }; }) }; }
    case 'board': { member(); const ids = people.filter(p => p.account === account).map(p => p.id), been = checkins.some(c => ids.includes(c.person)); return { locked: !been, rows: rows().filter(r => been || r.account === account).map(r => ({ ...r, name: shown(r), mine: r.account === account })) }; }
    case 'hide': { member(); const p = people.find(x => x.id === b.id && x.account === account); if (!p) no(404, 'That person isn’t on this phone.'); p.anon = b.anon ? 1 : 0; share('p-' + p.id, p); return {}; }
    case 'checkin': {
      member(); if (!isOpen(m.phase)) no(409, 'Check-in is closed right now.');
      if (!goodSlots(now()).map(code).includes(b.code.toUpperCase().trim())) no(400, 'That code isn’t right. Look at the TV and try the newest one.');
      if (!b.people.length) no(400, 'Choose who is here.');
      for (const id of b.people) if (!checkins.some(c => c.person === id && c.day === DAY)) here(id, true, m.phase === 'before' ? 1 : 0);
      return { points: m.phase === 'before' ? RULES.early : RULES.onTime };
    }
    case 'tv': {
      const all = rows(), count = { b: 0, s: 0 }, boards = []; for (const r of all) if (r.today) count[r.g]++;
      for (const g in GROUPS) if (shows === 'all' || shows === g) for (const a in AGES) { const top = ranked(all.filter(r => r.g === g && r.a === a).map(r => ({ ...r, name: shown(r) }))).slice(0, 5); if (top.length) boards.push({ g, a, rows: top }); }
      return { paired: true, shows, ...state(m), here: count, boards, ...(isOpen(m.phase) ? { code: code(slotNow()), codeEndsIn: (slotNow() + 1) * RULES.slotMs - now() } : {}) };
    }
    case 'admin': return { ...state(m), wifi, times: Object.keys(iqamah).map(d => ({ day: d, iqamah: iqamah[d], label: time12(iqamah[d]), source: typed[d] ? 'admin' : 'feed' })), tvs, audit: audit.slice(0, 8), people: rows() };
    case 'admin/today': { const p = people.find(x => x.id === b.id); here(b.id, b.here); note(`${b.here ? 'Checked in' : 'Took back today’s check-in for'} ${p.name}`); return {}; }
    case 'admin/remove': { const p = people.find(x => x.id === b.id); people = people.filter(x => x !== p); checkins = checkins.filter(c => c.person !== b.id); share('x-' + b.id, { id: b.id }); note('Removed ' + p.name); if (!people.some(x => x.account === account)) account = null; return {}; }
    case 'admin/phone': note('Looked up a phone number'); return { phone: '60455501' + String(10 + hash(b.id) % 89) };
    case 'admin/time': { const [h, mi] = b.time.split(':').map(Number), t = h * 60 + mi; if (!(t >= 180 && t <= 540)) no(400, 'Fajr has to be between 3:00 and 9:00 in the morning.'); if (!b.day) no(400, 'Choose a day.'); iqamah[b.day] = t; typed[b.day] = 1; share('times', { iqamah, typed }); note(`Set Fajr iqamah on ${b.day} to ${time12(t)}`); return {}; }
    case 'admin/sync': iqamah = { [DAY]: 470, '2027-01-20': 470, '2027-01-21': 470 }; typed = {}; share('times', { iqamah, typed }); note('Loaded WRMA’s prayer times'); return {};
    case 'admin/wifi': wifi = b.on; share('wifi', { on: b.on }); note(b.on ? 'Check-in needs the masjid’s wifi' : 'Check-in works on any internet'); return {};
    case 'admin/tv': tvs.push({ id: 't' + n++, name: b.name || 'TV', shows: b.shows }); note('Connected a TV: ' + (b.name || 'TV')); return {};
    case 'admin/tv/remove': tvs = tvs.filter(t => t.id !== b.id); note('Disconnected a TV'); return {};
    case 'admin/login': case 'admin/logout': return {};
  }
  no(404, 'Not found.');
}

const $ = s => document.querySelector(s), views = { phone: mountPhone($('#phone-app'), api), tv: mountTv($('#tv-app'), api, document.body.dataset.link || location.href.split('#')[0]), admin: mountAdmin($('#admin-app'), api) };
let view = 'phone', quiet;
const all = () => { for (const k in views) views[k].refresh(); bar(); };
function show(v) {
  if (/^tv-(brothers|sisters)$/.test(v)) { shows = v[3]; v = 'tv'; }
  view = views[v] ? v : 'phone'; for (const k in views) { $('#' + k + '-view').hidden = k !== view; $(`[data-view="${k}"]`).setAttribute('aria-pressed', k === view); }
  document.body.classList.toggle('ontv', view === 'tv'); views[view].refresh(); bar(); size(); wake(); scrollTo(0, 0);
}
function bar() {
  document.querySelectorAll('[data-stage]').forEach(b => b.setAttribute('aria-pressed', b.dataset.stage === stage));
  document.querySelectorAll('[data-shows]').forEach(b => b.setAttribute('aria-pressed', b.dataset.shows === shows));
}
function wake() { document.body.classList.remove('quiet'); clearTimeout(quiet); if (view === 'tv' && innerWidth > innerHeight) quiet = setTimeout(() => document.body.classList.add('quiet'), 4000); } // on a TV, the buttons fade away
for (const k of ['pointermove', 'pointerdown', 'keydown']) addEventListener(k, wake);
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.view) { history.replaceState(null, '', '#' + b.dataset.view); show(b.dataset.view); }
  if (b.dataset.stage) { stage = b.dataset.stage; since = Date.now(); share('stage', { stage, since }); all(); }
  if (b.dataset.shows) { shows = b.dataset.shows; history.replaceState(null, '', '#tv' + { all: '', b: '-brothers', s: '-sisters' }[shows]); views.tv.refresh(); bar(); }
  if (b.id === 'full') { const el = document.documentElement, fake = () => { document.body.classList.add('full'); size(); }; document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen ? el.requestFullscreen().then(size, fake) : fake(); }
  if (b.id === 'reset') { b.disabled = true; try { if (db) for (const d of (await db.collection('practice').get()).docs) await db.doc('practice/' + d.id).delete(); } catch { /* offline: this screen still resets */ } logins.clear(); account = null; apply([]); all(); b.disabled = false; }
});
function size() { // the TV picture always fits the screen; on a phone held upright, full screen turns it sideways
  const el = $('#tv-app'), full = document.body.classList.contains('full'), turn = full && innerHeight > innerWidth, w = turn ? innerHeight : innerWidth, h = turn ? innerWidth : innerHeight;
  el.style.width = Math.min(w, h * 16 / 9) + 'px'; el.classList.toggle('turn', turn);
}
$('#tv-box').addEventListener('click', () => { if (document.body.classList.contains('full')) { document.body.classList.remove('full'); size(); } });
addEventListener('resize', () => { size(); wake(); }); document.addEventListener('fullscreenchange', size);
addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1) || 'phone');
const awake = () => navigator.wakeLock?.request('screen').catch(() => {}); awake(); document.addEventListener('visibilitychange', awake);

(async () => { // join up your screens
  try {
    const got = await window.claude?.use?.('db'); if (!got) return;
    let first = true;
    got.collection('practice').onSnapshot(s => {
      if (s.metadata.fromCache && first) return; first = false; db = got;
      const before = JSON.stringify([stage, since]); apply(s.docs.map(x => ({ id: x.id, d: x.data() }))); $('#live').hidden = false;
      if (JSON.stringify([stage, since]) !== before) all(); else { views.tv.refresh(); if (view === 'admin') views.admin.refresh(); if (view === 'phone' && account) views.phone.refresh(); bar(); }
    }, () => { db = null; $('#live').hidden = true; });
  } catch { /* works on this screen only */ }
})();
