// Rules shared by the server and the pages. Nothing secret lives here.
export const GROUPS = { b: 'Brothers', s: 'Sisters' };
export const AGES = { k: '12 and under', t: '13 to 18', y: '19 to 25' };
export const RULES = {
  opens: 7 * 60,  // check-in opens at 7:00 AM
  before: 30,     // if Fajr gets earlier, it opens at least this many minutes before iqamah
  salah: 8,       // closed this long after iqamah, while everyone prays
  after: 10,      // then open again for this many minutes
  early: 11,      // points for being there before iqamah
  onTime: 10,     // points for checking in after salah
  friendCap: 5,   // most friend points one person can get in a day
  slotMs: 120000, // the TV code changes every 2 minutes
  graceMs: 30000, // the last code still works this long, for people halfway through typing
};
export const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1

const DAY = 86400000, pad = n => String(n).padStart(2, '0');
export const dayNum = d => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
export const addDays = (d, n) => new Date((dayNum(d) + n) * DAY).toISOString().slice(0, 10);
export const time12 = m => `${((Math.floor(m / 60) + 11) % 12) + 1}:${pad(m % 60)} ${m < 720 ? 'AM' : 'PM'}`;
export const time24 = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const parse12 = s => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP])M\s*$/i.exec(s || '');
  if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] > 59) return null;
  return (+m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0)) * 60 + +m[2];
};

// The masjid's own date and minute of the day.
export const clock = (ms, offsetMin) => {
  const d = new Date(ms + offsetMin * 60000);
  return { day: d.toISOString().slice(0, 10), ms: ms % 60000, min: d.getUTCHours() * 60 + d.getUTCMinutes(), left: d.getUTCSeconds() * 1000 + d.getUTCMilliseconds() };
};

/* What is happening right now. Only 'before' and 'after' ever have a code.
   soon | early | before | salah | after | done | off | over */
export function phaseAt({ ms, offset, start, end, iqamah, tomorrow }) {
  const c = clock(ms, offset), out = { day: c.day, iqamah: iqamah == null ? null : time12(iqamah) };
  if (c.day > end) return { ...out, phase: 'over' };
  if (c.day < start) return { ...out, phase: 'soon' };
  if (iqamah == null) return { ...out, phase: 'off' };
  const opening = iq => Math.min(RULES.opens, iq - RULES.before), open = opening(iqamah), again = iqamah + RULES.salah, close = again + RULES.after;
  const [phase, next] = c.min < open ? ['early', open] : c.min < iqamah ? ['before', iqamah] : c.min < again ? ['salah', again] : c.min < close ? ['after', close] : ['done', null];
  const nextOpen = phase === 'done' ? (c.day < end && tomorrow != null ? opening(tomorrow) : null) : open;
  return { ...out, phase, opens: time12(open), salah: time12(iqamah), reopens: time12(again), closes: time12(close),
    nextOpen: nextOpen == null ? null : time12(nextOpen), endsIn: next == null ? null : (next - c.min) * 60000 - c.left };
}
// Which codes are good at this moment: the one on the TV, and just after a change, the one before it.
export const goodSlots = ms => { const s = Math.floor(ms / RULES.slotMs); return ms % RULES.slotMs < RULES.graceMs ? [s, s - 1] : [s]; };
export const isOpen = phase => phase === 'before' || phase === 'after';

const NAME = /^\p{L}[\p{L}' -]{0,19}$/u;
export function cleanName(first, initial) {
  first = String(first ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  initial = String(initial ?? '').normalize('NFC').trim();
  if (!NAME.test(first)) return null;
  if (!/^\p{L}$/u.test(initial)) return null;
  return `${first} ${initial.toUpperCase()}.`;
}
export const cleanPhone = p => {
  let d = String(p ?? '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return /^[2-9]\d{9}$/.test(d) ? d : null;
};
export const weakPin = p => /^(\d)\1+$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p);

/* people: [{id, account, name, g, a, by, anon}]   checkins: [{person, day, early}] */
export function score({ people, checkins, day, start }) {
  const week = addDays(start, Math.max(0, Math.floor((dayNum(day) - dayNum(start)) / 7)) * 7);
  const P = new Map(people.map(p => [p.id, { ...p, pts: 0, fajrs: 0, wpts: 0, wfajrs: 0, today: false }]));
  const byDay = new Map();
  for (const c of checkins) {
    const p = P.get(c.person);
    if (!p || c.day < start) continue;
    if (!byDay.has(c.day)) byDay.set(c.day, new Set());
    byDay.get(c.day).add(c.person);
    const n = c.early ? RULES.early : RULES.onTime;
    p.pts += n; p.fajrs++;
    if (c.day >= week) { p.wpts += n; p.wfajrs++; }
    if (c.day === day) p.today = true;
  }
  for (const [d, here] of byDay) {
    const got = new Map();
    for (const id of here) {
      const p = P.get(id), host = p.by && P.get(p.by);
      if (!host || host.account === p.account || !here.has(host.id)) continue;
      const n = got.get(host.id) || 0;
      if (n >= RULES.friendCap) continue;
      got.set(host.id, n + 1);
      host.pts++; if (d >= week) host.wpts++;
    }
  }
  return [...P.values()].sort((x, y) => y.pts - x.pts || y.fajrs - x.fajrs || (x.id < y.id ? -1 : 1));
}
// What everyone else sees. Real names of anonymous people never leave the server, except to admins and themselves.
export const shown = r => r.anon ? 'Anonymous' : r.name;
// Same points, same place.
export const ranked = (rows, key = 'pts') => {
  const s = rows.filter(r => r[key] > 0).sort((x, y) => y[key] - x[key] || x.name.localeCompare(y.name));
  let rank = 0; return s.map((r, i) => ({ ...r, rank: i && s[i - 1][key] === r[key] ? rank : (rank = i + 1) }));
};
