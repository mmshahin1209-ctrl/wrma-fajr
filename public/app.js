import { GROUPS, AGES, RULES, dayNum, addDays, ranked } from './core.js';
import { scene, setStars, STAR } from './scene.js';
import qrcode from './qrcode.js';

const TITLE = 'Ahl Al Fajr', ARABIC = 'أهل الفجر'; // "the people of Fajr", for brothers and sisters
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const star = `<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="${STAR}"/></svg>`;
const num = (n, c = '') => `<span class="num ${c}">${star}<span>${esc(n)}</span></span>`;
const fajrs = n => `${n} Fajr${n === 1 ? '' : 's'}`;
const place = n => n == null ? '–' : n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const when = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }).replace('.', '');
const LOGO = 'logo.webp';
const lead = (rows, key, sub, empty) => rows.length ? rows.map(r => `<li class="${r.mine ? 'mine' : ''}">${num(r.rank, 'r' + r.rank)}<div><b>${esc(r.name)}</b><small>${sub(r)}</small></div><div class="pt"><b>${+r[key]}</b><small>points</small></div></li>`).join('') : `<li><span></span><span class="hint">${empty}</span></li>`;
const segs = (name, map, on) => Object.entries(map).map(([k, v]) => `<button type="button" data-set="${name}:${k}" aria-pressed="${k === on}">${v}</button>`).join('');

// How everything talks to the server. The demo swaps this for a pretend one.
export async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json', 'x-fajr': '1' }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('No connection. Check your wifi and try again.'), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { status: r.status });
  return d;
}

/* ================= phone ================= */
const personFields = p => `<div class="two"><label class="f">First name<input id="${p}first" name="first" autocomplete="off" maxlength="20" required></label><label class="f">Last initial<input id="${p}initial" name="initial" autocomplete="off" maxlength="1" required></label></div>
<p class="hint gap-s">This is all that shows on the board, like “Yusuf A.”</p>
<label class="check"><input type="checkbox" name="anon" id="${p}anon"><span><b>Keep me anonymous</b><br><span class="hint">The board will say “Anonymous”. WRMA’s admins can still see your name and number.</span></span></label>
<fieldset class="seg"><legend>Praying with</legend>${Object.entries(GROUPS).map(([k, v]) => `<label><input type="radio" name="g" id="${p}g${k}" value="${k}" required>${v}</label>`).join('')}</fieldset>
<fieldset class="seg"><legend>Age</legend>${Object.entries(AGES).map(([k, v]) => `<label><input type="radio" name="a" id="${p}a${k}" value="${k}" required>${v}</label>`).join('')}</fieldset>
<label class="check" data-consent hidden><input type="checkbox" name="consent" id="${p}consent"><span>I’m the parent and they can take part.</span></label>
<label class="f">Friend code <span class="hint">if someone invited you</span><input id="${p}friend" name="friend" autocomplete="off" maxlength="5" autocapitalize="characters"></label>`;

export function mountPhone(root, api) {
  let st = {}, me = null, rows = [], locked = false, tab = 'up', pick = { g: 'b', a: 't', w: 'week' }, last = null, timer, dead = false;
  root.className = 'phone';
  root.innerHTML = `<div class="hero">${scene()}<div class="top"><a class="logo" href="https://whiterockmuslims.com/"><img src="${LOGO}" alt="White Rock Muslim Association" width="108" height="38"></a><span class="pill" data-pill>Loading</span></div>
<div class="name"><h1>${TITLE}</h1><span class="ar" lang="ar" dir="rtl">${ARABIC}</span></div></div>
<main><div class="col"><section class="card" data-me></section><section class="card" data-mine hidden></section></div>
<div class="col"><section class="card" data-board hidden></section>
<section class="card"><h2>How it works</h2><ol class="steps">
<li>${num(1)}<div><b>Come to Fajr at WRMA</b><span class="hint">The code is only on the masjid TV.</span></div></li>
<li>${num(2)}<div><b>Type the 6 characters</b><span class="hint">They change every 2 minutes, and only show around Fajr.</span></div></li>
<li>${num(3)}<div><b>Bring a friend</b><span class="hint">Get 1 extra point each day you both check in.</span></div></li></ol>
<h3 data-timehead>Check-in times today</h3><ul class="times" data-times></ul><p class="hint gap-s" data-iq></p></section></div></main>
<p class="foot">White Rock Muslim Association, 15515 24 Ave #61, Surrey</p>`;
  const $ = s => root.querySelector(s), box = $('[data-me]');

  function status() {
    const open = st.phase === 'before' || st.phase === 'after', p = $('[data-pill]');
    p.textContent = { before: 'Check-in open', after: 'Check-in open', salah: 'Salah is on', soon: 'Starts ' + when(st.start || '2027-01-08'), over: 'Finished' }[st.phase] || 'Closed'; p.classList.toggle('on', open);
    root.classList.toggle('light', st.phase === 'after' || st.phase === 'done');
    codeField(); const known = !!st.iqamah; $('[data-timehead]').hidden = !known;
    $('[data-times]').innerHTML = known ? `<li><div><b>Before salah</b><span class="hint">${esc(st.opens)} to ${esc(st.iqamah)}</span></div><em>${RULES.early} points</em></li><li><div><b>After salah</b><span class="hint">${esc(st.reopens)} to ${esc(st.closes)}</span></div><em>${RULES.onTime} points</em></li>` : '';
    $('[data-iq]').textContent = known ? `Fajr iqamah is ${st.iqamah}. These times follow WRMA’s prayer times and move by themselves.` : `The competition runs ${when(st.start || '2027-01-08')} to ${when(st.end || '2027-02-07')}, right up to Ramadan.`;
  }
  const closedText = () => ({ salah: ['Salah is on now', `Check-in opens again at ${st.reopens}.`], early: ['Not open yet', `Check-in opens at ${st.opens}.`], done: ['Check-in is closed', st.nextOpen ? `Come back tomorrow. It opens at ${st.nextOpen}.` : 'That was the last Fajr. Ramadan Mubarak!'], soon: [`Starts ${when(st.start)}`, 'You’re signed up. See you at Fajr, inshaAllah.'], over: ['The competition has finished', 'JazakAllah khair for coming. Ramadan Mubarak!'], off: ['Check-in isn’t open', 'Today’s Fajr time hasn’t loaded yet.'] }[st.phase] || ['Check-in is closed', '']);

  const isNow = () => st.phase === 'before' || st.phase === 'after';
  const codeField = () => { const el = box.querySelector('[data-now]'); if (el) el.hidden = !isNow(); };
  function signedOut() {
    box.innerHTML = `<div class="seg"><button type="button" data-tab="up" aria-pressed="${tab === 'up'}">Sign up</button><button type="button" data-tab="in" aria-pressed="${tab === 'in'}">I’ve signed up</button></div>
<form data-form="${tab === 'up' ? 'signup' : 'signin'}" novalidate><label class="f">Phone number<input id="su-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(604) 555-0142" required></label>
<label class="f">${tab === 'up' ? 'Choose a 4-digit PIN' : 'Your 4-digit PIN'}<input id="su-pin" name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="4" required></label>${tab === 'up' ? '<p class="hint gap-s">So nobody else can check in as you. Your number is never shown.</p>' + personFields('su-') + '<label class="f" data-now hidden>Today’s code <span class="hint">if you’re at the masjid now</span><input id="su-code" class="codebox" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="••••••"><span class="hint">It’s on the TV. This signs you up and checks you in together.</span></label>' : ''}
<p class="err" role="alert"></p><button class="go gap">${tab === 'up' ? 'Sign me up' : 'Sign in'}</button></form>`;
    codeField();
  }
  function today() {
    const open = st.phase === 'before' || st.phase === 'after', left = me.filter(p => !p.today), here = me.filter(p => p.today);
    const key = JSON.stringify([open, st.away, st.phase, left.map(p => p.id), here.map(p => p.id), me.length]); if (box.dataset.key === key) return; box.dataset.key = key;
    const [h, t] = closedText();
    box.innerHTML = `<h2>Salaam, ${esc(me[0].name.replace(/ \S+$/, ''))}</h2>
${here.length ? `<div class="done">${star}<div><b>${me.length > 1 ? esc(here.map(p => p.name.replace(/ \S+$/, '')).join(', ')) + (here.length > 1 ? ' are' : ' is') + ' checked in' : 'You’re checked in'}</b>${last && open ? `${last} points for today. ` : ''}May Allah accept it.</div></div>` : ''}
${left.length && open && st.away ? `<div class="shut"><b>Join the masjid’s wifi</b>You can only check in from inside WRMA. If you’re on the wifi already, turn off your VPN.</div><button type="button" class="go gap" data-act="again">I’m on the wifi</button><p class="err" role="alert"></p>` : ''}
${left.length && open && !st.away ? `<form data-form="checkin" novalidate><label class="f">Code on the TV<input id="ci-code" class="codebox" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="••••••" required></label>
${me.length > 1 ? `<h3>Who is here?</h3>${left.map(p => `<label class="check"><input type="checkbox" name="who" value="${esc(p.id)}" id="ci-${esc(p.id)}" checked><span>${esc(p.name)}</span></label>`).join('')}` : ''}<p class="err" role="alert"></p><button class="go gap">Check in</button></form>` : ''}
${left.length && !open ? `<div class="shut"><b>${esc(h)}</b>${esc(t)}</div>` : ''}`;
  }
  function mine() {
    const el = $('[data-mine]'); el.hidden = false;
    const first = st.start, off = (dayNum(first) + 4) % 7; // Sunday first
    el.innerHTML = me.map((p, i) => `${me.length > 1 ? `<h2${i ? ' class="gap"' : ''}>${esc(p.name)}</h2>` : '<h2>My Fajrs</h2>'}
<div class="nums"><div><b>${+p.pts}</b><span>points</span></div><div><b>${place(p.rank)}</b><span>${esc(AGES[p.a])}</span></div><div><b>${+p.fajrs}</b><span>${p.fajrs === 1 ? 'Fajr' : 'Fajrs'}</span></div></div>
<div class="cal" role="img" aria-label="${esc(p.name)} has prayed ${fajrs(p.fajrs)} at the masjid">${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => `<i>${d}</i>`).join('')}${'<span class="out"></span>'.repeat(off)}${Array.from({ length: dayNum(st.end) - dayNum(first) + 1 }, (_, n) => { const d = addDays(first, n), e = p.days[d]; return `<span class="${e != null ? 'got' : ''}${e ? ' first' : ''}${d === st.day ? ' now' : ''}">${star}<b>${+d.slice(8)}</b></span>`; }).join('')}</div>
<div class="share"><span>Friend code<br><b>${esc(p.code)}</b></span><button type="button" data-copy="${esc(p.code)}">Copy</button></div><p class="hint gap-s">${p.friends ? `${p.friends} friend${p.friends > 1 ? 's' : ''} joined with this code.` : 'Friends type this when they sign up.'}</p>
<div class="share"><span>On the board you’re<br><b class="as">${p.anon ? 'Anonymous' : esc(p.name)}</b></span><button type="button" data-hide="${esc(p.id)}" data-to="${p.anon ? '' : 1}">${p.anon ? 'Show my name' : 'Go anonymous'}</button></div>`).join('') + `
<div class="key"></div><div data-add></div><p class="err" role="alert" data-minerr></p><div class="acts"><button type="button" class="link" data-act="add">Add a family member</button><button type="button" class="link" data-act="out">Sign out</button><button type="button" class="link" data-act="leave">Delete my account</button></div>`;
    el.querySelector('.key').innerHTML = `<span><svg viewBox="-10 -10 20 20"><path d="${STAR}" fill="#F0B860" stroke="#5b6350"/></svg>Before salah</span><span><svg viewBox="-10 -10 20 20"><path d="${STAR}" fill="#ECE3D4" stroke="#5b6350"/></svg>After salah</span>`;
  }
  function boardView() {
    const el = $('[data-board]'); el.hidden = false;
    if (locked) { el.innerHTML = '<h2>Leaderboard</h2><p class="gap-s">Check in at the masjid once and you’ll see everyone here. Until then, names stay private.</p>'; return; }
    const wk = pick.w === 'week', key = wk ? 'wpts' : 'pts';
    const list = ranked(rows.filter(r => r.g === pick.g && r.a === pick.a), key), top = list.slice(0, 10), own = list.filter(r => r.mine && !top.includes(r));
    el.innerHTML = `<h2>Leaderboard</h2><div class="seg gap">${segs('w', { week: 'This week', all: 'Until Ramadan' }, pick.w)}</div><div class="seg gap-s">${segs('g', GROUPS, pick.g)}</div><div class="seg gap-s">${segs('a', AGES, pick.a)}</div>
<ul class="rows gap-s">${lead([...top, ...own].map(r => r.mine && r.name === 'Anonymous' ? { ...r, name: 'Anonymous (you)' } : r), key, r => (r.today ? 'Here today, ' : '') + fajrs(wk ? r.wfajrs : r.fajrs), 'Nobody yet. Be the first.')}</ul>`;
  }
  async function load() {
    try { me = (st = await api('me')).people; ({ rows, locked } = await api('board')); }
    catch (e) { if (e.status !== 401) throw e; me = null; st = await api('state'); }
    if (dead) return; status(); setStars($('.scene'), rows.filter(r => r.today).length);
    if (me?.length) { today(); mine(); boardView(); } else if (!box.querySelector('[data-form^=sign]')) { delete box.dataset.key; $('[data-mine]').hidden = $('[data-board]').hidden = true; signedOut(); }
  }
  async function tick() { // look for changes without touching what someone is typing
    try { const s = await api('state'), moved = s.phase !== st.phase || s.day !== st.day; st = { ...st, ...s }; status(); if (me && moved) await load(); } catch { /* try again next time */ }
    if (!dead) timer = setTimeout(tick, Math.min(30000, st.endsIn ? st.endsIn + 400 : 30000));
  }
  const run = async (btn, err, f) => { err.textContent = ''; if (btn) btn.disabled = true; try { await f(); } catch (e) { err.textContent = e.message; } finally { if (btn) btn.disabled = false; } };

  root.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, d = new FormData(f), kind = f.dataset.form, err = f.querySelector('.err'), v = k => String(d.get(k) ?? '');
    const person = { first: v('first'), initial: v('initial'), g: v('g'), a: v('a'), friend: v('friend').trim(), consent: d.get('consent') === 'on', anon: d.get('anon') === 'on' };
    run(f.querySelector('.go'), err, async () => {
      if (kind === 'signup') { await api('signup', { phone: v('phone'), pin: v('pin'), ...person }); pick.g = person.g; pick.a = person.a; last = null; box.innerHTML = ''; }
      if (kind === 'signin') { await api('signin', { phone: v('phone'), pin: v('pin') }); box.innerHTML = ''; }
      if (kind === 'checkin') last = (await api('checkin', { code: v('code'), people: me.length > 1 ? d.getAll('who') : [me[0].id] })).points;
      if (kind === 'person') await api('person', person);
      await load();
      if (kind === 'signup' && v('code').trim() && me && isNow()) { // signed up at the masjid: check in with the same tap
        try { last = (await api('checkin', { code: v('code'), people: [me[0].id] })).points; await load(); }
        catch (x) { const i = $('#ci-code'), m = box.querySelector('.err'); if (i) i.value = v('code'); if (m) m.textContent = 'You’re signed up. ' + x.message; }
      }
      if (kind === 'signin' && me) { pick.g = me[0].g; pick.a = me[0].a; boardView(); }
      if (kind !== 'person') scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  root.addEventListener('change', e => { if (e.target.name === 'a') { const c = e.target.form.querySelector('[data-consent]'); if (c) c.hidden = e.target.value !== 'k'; } });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.tab) { tab = x.tab; signedOut(); }
    if (x.set) { const [k, v] = x.set.split(':'); pick[k] = v; boardView(); root.querySelector(`[data-set="${x.set}"]`).focus(); }
    if (x.copy) { try { await navigator.clipboard.writeText(x.copy); b.textContent = 'Copied'; } catch { b.textContent = 'Hold to copy'; } setTimeout(() => b.textContent = 'Copy', 1500); }
    const err = $('[data-minerr]');
    if (x.hide) run(b, err, async () => { await api('hide', { id: x.hide, anon: !!x.to }); await load(); });
    if (x.act === 'again') run(b, box.querySelector('.err'), async () => { await load(); if (st.away) throw new Error('Not yet. This phone isn’t on the masjid’s wifi.'); });
    if (x.act === 'add') { const a = $('[data-add]'); a.innerHTML = a.innerHTML ? '' : `<form data-form="person" novalidate>${personFields('ad-')}<p class="err" role="alert"></p><button class="go gap">Add them</button></form>`; }
    if (x.act === 'out') run(b, err, async () => { await api('signout', {}); me = null; rows = []; tab = 'in'; box.innerHTML = ''; await load(); });
    if (x.act === 'leave') { if (!x.sure) { x.sure = 1; b.textContent = 'Tap again to delete everything'; } else run(b, err, async () => { await api('leave', { sure: true }); me = null; rows = []; tab = 'up'; box.innerHTML = ''; await load(); }); }
  });
  const start = () => load().catch(e => { box.innerHTML = `<h2>We can’t reach the server</h2><p class="gap-s">${esc(e.message)}</p>`; }).then(() => { if (!dead) tick(); });
  start();
  return { refresh: () => { clearTimeout(timer); delete box.dataset.key; return start(); }, stop: () => { dead = true; clearTimeout(timer); } };
}

/* ================= tv ================= */
export function mountTv(root, api, link) {
  let d = null, got = 0, turn = 0, timer, dead = false, fails = 0;
  root.className = 'tv';
  const q = qrcode(0, 'M'); q.addData(link); q.make();
  const n = q.getModuleCount(); let path = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  root.innerHTML = `${scene()}<div class="left"><div><h1>${TITLE}</h1><div class="ar" lang="ar"><bdi>${ARABIC}</bdi></div></div><div data-say></div></div>
<div class="panel"><div class="ptop"><img src="${LOGO}" alt="White Rock Muslim Association"><div><b data-here>0</b>here today</div></div><div class="bd" data-bd></div>
<div class="scan"><svg viewBox="-1 -1 ${n + 2} ${n + 2}" role="img" aria-label="Scan to check in" shape-rendering="crispEdges"><path d="${path}" fill="#1b2611"/></svg><div><b>Scan to check in</b><span>Top 3 on every board win a prize, inshaAllah</span></div></div></div><div class="pair" data-pair hidden></div>`;
  const $ = s => root.querySelector(s), set = (s, html) => { const el = $(s); if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; } };
  const fit = () => root.style.setProperty('--u', root.clientWidth / 100 + 'px'); fit();
  const ro = 'ResizeObserver' in self ? new ResizeObserver(fit) : null; ro ? ro.observe(root) : addEventListener('resize', fit);

  function draw() {
    if (!d) return; const past = Date.now() - got, pair = $('[data-pair]');
    pair.hidden = !!d.paired; if (!d.paired) { set('[data-pair]', `<p>Connect this TV from the admin page</p><div class="code">${[...d.pair].map(c => `<span>${esc(c)}</span>`).join('')}</div>`); return; }
    const live = d.code && past < d.codeEndsIn + 3000, left = d.endsIn == null ? null : d.endsIn - past; // an old code never stays up, even if the wifi drops
    root.classList.toggle('light', d.phase === 'after' || d.phase === 'done');
    const say = { salah: ['Salah is on now', `Check-in opens again at ${esc(d.reopens)}`], early: ['Fajr is at ' + esc(d.iqamah), `Check-in opens at ${esc(d.opens)}`], done: ['Check-in is closed', d.nextOpen ? `Come back tomorrow. It opens at ${esc(d.nextOpen)}` : 'That was the last Fajr. Ramadan Mubarak!'], soon: ['Starts ' + when(d.start || ''), 'Scan to sign up now'], over: ['Ramadan Mubarak!', 'JazakAllah khair to everyone who came'], off: ['Check-in is closed', 'Waiting for today’s Fajr time'] }[d.phase];
    if (say) set('[data-say]', `<div class="big">${say[0]}</div><p>${say[1]}</p>`);
    else if (!live) set('[data-say]', '<div class="big">One moment</div><p>Getting the next code</p>');
    else { set('[data-say]', `<p class="say">Type this on your phone to check in. It changes every 2 minutes.</p><div class="line"><div class="code">${[...d.code].map(c => `<span>${esc(c)}</span>`).join('')}</div><div class="count"><span>${d.phase === 'before' ? 'Iqamah in' : 'Closes in'}</span><b data-left></b></div></div>`); $('[data-left]').textContent = mmss(left); }
    const here = d.shows === 'all' ? d.here.b + d.here.s : d.here[d.shows]; $('[data-here]').textContent = here; setStars($('.scene'), here);
    const b = d.boards[turn % (d.boards.length || 1)];
    set('[data-bd]', b ? `<h2>${GROUPS[b.g]} <span>${AGES[b.a]}</span></h2><ul class="rows">${lead(b.rows, 'pts', r => r.today ? '<span class="in">Here today</span>' : fajrs(r.fajrs), '')}</ul>` : '<h2>The board is empty</h2><p>Be the first name on it.</p>');
  }
  async function pull() {
    clearTimeout(timer); let wait = 30000;
    try { d = await api('tv'); got = Date.now(); fails = 0; if (!d.paired) wait = 3000; else if (d.code) wait = Math.min(5000, d.codeEndsIn + 150, d.endsIn + 150); else if (d.endsIn != null) wait = Math.min(30000, d.endsIn + 150); }
    catch (e) { if (e.status === 401) { try { d = await api('tv/start', {}); got = Date.now(); wait = 3000; } catch { wait = 15000; } } else wait = Math.min(30000, 2000 * ++fails); }
    if (dead) return; draw(); timer = setTimeout(pull, wait);
  }
  const clockT = setInterval(draw, 500), turnT = setInterval(() => { turn++; draw(); }, 8000); pull();
  return { refresh: pull, stop: () => { dead = true; clearTimeout(timer); clearInterval(clockT); clearInterval(turnT); ro?.disconnect(); } };
}

/* ================= admin ================= */
export function mountAdmin(root, api) {
  let d = null, find = '', dead = false, timer;
  root.className = 'admin';
  const login = msg => { d = null; root.innerHTML = `<section class="card"><h1>WRMA admin</h1><form data-form="login"><label class="f">Password<input id="ad-pass" name="password" type="password" autocomplete="current-password" required></label><p class="err" role="alert">${esc(msg || '')}</p><button class="go gap">Sign in</button></form></section>`; };
  const $ = s => root.querySelector(s);
  const label = p => `${GROUPS[p.g]}, ${AGES[p.a]}`;
  function shell() {
    root.innerHTML = `<div class="ahead"><h1>WRMA admin</h1><button type="button" data-act="logout">Sign out</button></div>
<div class="pair2"><section class="card today" data-today></section><section class="card"><h2>Fajr time</h2><div data-time></div><form data-form="time" class="gap"><div class="row"><label class="f">Day<input type="date" id="tm-day" name="day" required></label><label class="f">Iqamah<input type="time" id="tm-time" name="time" min="03:00" max="09:00" required></label></div><p class="err" role="alert"></p><div class="acts"><button>Change this day</button><button type="button" class="link" data-act="sync">Use WRMA’s times</button></div></form></section></div>
<section class="card"><h2>People</h2><label class="f">Search<input id="pp-find" type="search" autocomplete="off" placeholder="Name"></label><p class="err" role="alert" data-perr></p><ul class="list" data-people></ul></section>
<section class="card"><h2>Winning right now</h2><div class="win" data-win></div></section>
<div class="pair2"><section class="card"><h2>TVs</h2><ul class="list" data-tvs></ul><ul class="list"><li><div><b>Masjid wifi only</b><small>Leave this off unless WRMA has wifi for everyone. When it’s on, phones must be on the same wifi as the TVs.</small></div><button type="button" data-act="wifi"></button></li></ul><h3>Connect a TV</h3><p class="hint">Open this site’s /tv page on the TV, then type the code it shows.</p><form data-form="tv"><label class="f">Code on the TV<input id="tv-pair" name="pair" maxlength="6" autocomplete="off" autocapitalize="characters" required></label><div class="row"><label class="f">Name<input id="tv-name" name="name" maxlength="30" autocomplete="off" placeholder="Brothers hall"></label><label class="f">Shows<select id="tv-shows" name="shows"><option value="all">Both boards</option><option value="b">Brothers</option><option value="s">Sisters</option></select></label></div><p class="err" role="alert"></p><button class="go gap">Connect</button></form></section>
<section class="card"><h2>Recent activity</h2><ul class="list" data-log></ul></section></div>
<section class="card" data-erase hidden><h2>Erase everyone</h2><p class="gap-s">Deletes every name, phone number and check-in for good. Write down the winners first.</p><form data-form="erase"><label class="f">Type the admin password again<input id="er-pass" name="password" type="password" autocomplete="off" required></label><p class="err" role="alert"></p><button class="gap">Erase everyone’s details</button></form></section>`;
    $('#pp-find').addEventListener('input', e => { find = e.target.value.toLowerCase(); people(); });
  }
  function people() {
    const list = d.people.filter(p => p.name.toLowerCase().includes(find)).sort((a, b) => a.name.localeCompare(b.name)), show = list.slice(0, find ? 60 : 12);
    $('[data-people]').innerHTML = (show.map(p => `<li><div><b>${esc(p.name)}</b><small>${p.anon ? 'Anonymous on the board. ' : ''}${label(p)}. ${+p.pts} points, ${fajrs(+p.fajrs)}</small></div><div class="btns"><button type="button" data-here="${esc(p.id)}" aria-pressed="${!!p.today}">${p.today ? 'Here today' : 'Mark here'}</button><button type="button" data-phone="${esc(p.id)}">Show number</button><button type="button" data-remove="${esc(p.id)}">Remove</button></div></li>`).join('') || '<li class="hint">Nobody found.</li>') + (list.length > show.length ? `<li class="hint">${list.length - show.length} more. Search for a name to find them.</li>` : '');
  }
  function draw() {
    const here = d.people.filter(p => p.today), names = { early: 'Opens at ' + d.opens, before: 'Open now, before salah', salah: 'Closed for salah', after: 'Open now, after salah', done: 'Closed for today', soon: 'Starts ' + when(d.start), over: 'Finished', off: 'No Fajr time loaded' };
    $('[data-today]').innerHTML = `<h2>${esc(names[d.phase])}</h2><p class="hint gap-s">${d.iqamah ? `Open ${esc(d.opens)} to ${esc(d.iqamah)}, then ${esc(d.reopens)} to ${esc(d.closes)}` : 'Use WRMA’s times, or type one in.'}</p><div class="nums"><div><b>${here.length}</b><span>here today</span></div><div><b>${here.filter(p => p.g === 'b').length}</b><span>brothers</span></div><div><b>${here.filter(p => p.g === 's').length}</b><span>sisters</span></div></div><p class="hint gap">${d.people.length} signed up</p>`;
    $('[data-time]').innerHTML = `<ul class="list">${d.times.slice(0, 3).map(t => `<li><div><b>${esc(t.label)}</b><small>${when(t.day)}, ${t.source === 'admin' ? 'typed in by an admin' : 'from WRMA’s prayer times'}</small></div></li>`).join('') || '<li class="hint">Nothing loaded yet.</li>'}</ul>`;
    if (!$('#tm-day').value) $('#tm-day').value = d.day;
    $('[data-win]').innerHTML = Object.keys(GROUPS).flatMap(g => Object.keys(AGES).map(a => `<div><h3>${label({ g, a })}</h3><ul>${ranked(d.people.filter(p => p.g === g && p.a === a)).filter(p => p.rank <= 3).map(p => `<li><span>${p.rank}. ${esc(p.name)}${p.anon ? ' <small>(anonymous)</small>' : ''}</span><b>${+p.pts}</b></li>`).join('') || '<li class="hint">Nobody yet</li>'}</ul></div>`)).join('');
    $('[data-tvs]').innerHTML = d.tvs.map(t => `<li><div><b>${esc(t.name)}</b><small>${t.shows === 'all' ? 'Both boards' : GROUPS[t.shows]}</small></div><button type="button" data-tvoff="${esc(t.id)}">Disconnect</button></li>`).join('') || '<li class="hint">No TVs connected yet.</li>';
    $('[data-erase]').hidden = d.phase !== 'soon' && d.phase !== 'over';
    const w = $('[data-act=wifi]'); w.textContent = d.wifi ? 'On' : 'Off'; w.setAttribute('aria-pressed', !!d.wifi);
    $('[data-log]').innerHTML = d.audit.map(a => `<li><div>${esc(a.what)}<br><small>${new Date(a.at * 1000).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div></li>`).join('') || '<li class="hint">Nothing yet.</li>';
    people();
  }
  async function load() { clearTimeout(timer); try { const x = await api('admin'); if (dead) return; const first = !d; d = x; if (first) shell(); draw(); } catch (e) { if (e.status === 401) return login(); if (!d) login(e.message); } if (!dead) timer = setTimeout(load, 20000); }
  root.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, b = Object.fromEntries(new FormData(f)), err = f.querySelector('.err'); err.textContent = '';
    try { await api('admin/' + f.dataset.form, b); if (f.dataset.form === 'tv' || f.dataset.form === 'erase') f.reset(); await load(); } catch (x) { err.textContent = x.message; }
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.form && !b.dataset.act) return; const x = b.dataset, err = $('[data-perr]');
    try {
      if (x.act === 'logout') { await api('admin/logout', {}); return login(); }
      if (x.act === 'wifi') await api('admin/wifi', { on: !d.wifi });
      if (x.act === 'sync') { b.closest('form').querySelector('.err').textContent = ''; try { await api('admin/sync', {}); } catch (z) { b.closest('form').querySelector('.err').textContent = z.message; } }
      if (x.here) await api('admin/today', { id: x.here, here: b.getAttribute('aria-pressed') !== 'true' });
      if (x.phone) { b.textContent = (await api('admin/phone', { id: x.phone })).phone.replace(/(\d{3})(\d{3})/, '($1) $2-'); return; }
      if (x.tvoff) await api('admin/tv/remove', { id: x.tvoff });
      if (x.remove) { if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Tap again to remove'; return; } await api('admin/remove', { id: x.remove }); }
      if (err) err.textContent = ''; await load();
    } catch (z) { if (err) err.textContent = z.message; }
  });
  load();
  return { refresh: load, stop: () => { dead = true; clearTimeout(timer); } };
}
