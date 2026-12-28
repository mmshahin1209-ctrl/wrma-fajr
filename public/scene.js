// The picture: Fajr over Semiahmoo Bay. Each gold star is someone who is here today.
export const STAR = 'M0-10 2.9-7.1 7.1-7.1 7.1-2.9 10 0 7.1 2.9 7.1 7.1 2.9 7.1 0 10-2.9 7.1-7.1 7.1-7.1 2.9-10 0-7.1-2.9-7.1-7.1-2.9-7.1Z';
let n = 0;
export function scene() {
  const k = 'sc' + n++, u = i => `url(#${k}${i})`;
  const g = (i, a) => `<linearGradient id="${k}${i}" x1="0" y1="0" x2="0" y2="1">${a.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const posts = Array.from({ length: 13 }, (_, i) => `<path d="M${640 + i * 34} 604v${30 - i}"/>`).join('');
  const minaret = (x, w, top) => `<rect x="${x}" y="${top}" width="${w}" height="${610 - top}"/><rect x="${x - 5}" y="${top + 34}" width="${w + 10}" height="7"/><path d="M${x - 2} ${top}q${w / 2 + 2}-46 ${w + 4} 0Z"/><path d="M${x + w / 2} ${top - 22}v-16" stroke="#1b2611" stroke-width="3"/>`;
  return `<svg class="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMinYMid slice" aria-hidden="true"><defs>
${g('n', [[0, '#121a0c'], [.62, '#2c3b1e'], [1, '#5d6a3c']])}${g('d', [[0, '#33451f'], [.5, '#8d8a52'], [.82, '#efbd6c'], [1, '#f8dcab']])}${g('w', [[0, '#3b4b28'], [.35, '#25321a'], [1, '#131b0d']])}${g('v', [[0, '#c9a262'], [.3, '#5d6538'], [1, '#1b2611']])}</defs>
<rect width="1600" height="580" fill="${u('n')}"/><rect class="dawn" width="1600" height="580" fill="${u('d')}"/>
<g class="faint" fill="#ECE3D4">${[[60, 300], [180, 90], [330, 250], [470, 60], [560, 200], [610, 330], [820, 70], [880, 250], [990, 160], [1090, 60], [1180, 230], [1300, 110], [1420, 260], [1520, 80]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.8 : 2.8}"/>`).join('')}</g>
<g class="stars"></g>
<path class="moon" d="M742 96a46 46 0 1 0 34 76 38 38 0 1 1-34-76Z" fill="#F0B860"/>
<path class="far" d="M380 580C470 530 540 520 600 462c44-42 70-92 112-112 26-12 40 2 58 22 44 48 92 84 150 124 60 40 130 60 210 84Z" fill="#6f7a52"/>
<path class="snow" d="M600 462c44-42 70-92 112-112 26-12 40 2 58 22 34 38 70 68 112 98-30 2-44-22-70-18-22 4-26 26-50 18-20-8-22-34-44-28-24 6-26 34-52 30-20-4-40-14-66-10Z" fill="#d9d2bd"/>
<path class="near" d="M0 560c120-34 210-10 330-22s210 8 330 22 260-26 420-18 340 12 520-14v60H0Z" fill="#32421f"/>
<rect y="578" width="1600" height="322" fill="${u('w')}"/><rect class="dawn" y="578" width="1600" height="322" fill="${u('v')}"/>
<g class="glint" fill="#F0B860"><rect x="668" y="632" width="150" height="4" rx="2"/><rect x="704" y="650" width="92" height="4" rx="2"/><rect x="684" y="668" width="124" height="4" rx="2"/></g>
<g stroke="#141c0c" stroke-width="5" fill="none"><path d="M628 602h450" stroke-width="8"/>${posts}</g><path d="M1040 598v-26l18-14 18 14v26Z" fill="#141c0c"/><rect x="1053" y="576" width="9" height="12" fill="#F0B860"/>
<path d="M0 616c70-26 150-22 260-18s230-4 330 20c36 10 30 26-20 34-160 24-370 20-570 16Z" fill="#151e0e"/>
<g fill="#1b2611">${minaret(96, 24, 388)}${minaret(394, 24, 388)}<rect x="116" y="500" width="284" height="112"/><rect x="170" y="470" width="176" height="36"/><path d="M178 472c-14-66 34-100 80-128 46 28 94 62 80 128Z"/><path d="M258 346v-26" stroke="#1b2611" stroke-width="4"/></g>
<path d="M262 296a13 13 0 1 0 9 21 11 11 0 1 1-9-21Z" fill="#F0B860"/><path d="M178 472c-14-66 34-100 80-128-36 34-60 70-58 128Z" fill="#364824"/>
<g fill="#F0B860"><path d="M236 612v-50q22-34 44 0v50Z"/><path d="M146 578v-26q12-18 24 0v26ZM188 578v-26q12-18 24 0v26ZM304 578v-26q12-18 24 0v26ZM346 578v-26q12-18 24 0v26Z"/><rect x="103" y="446" width="10" height="20" rx="5"/><rect x="401" y="446" width="10" height="20" rx="5"/></g>
<path d="M470 626c-8-40 14-74 52-84 40-10 78 8 92 42 8 20 6 34-2 44-40 10-100 10-142-2Z" fill="#ECE3D4"/><path d="M470 626c-8-40 14-74 52-84-18 26-24 50-12 90-14 0-28-2-40-6Z" fill="#b9b19c"/><path d="M536 560c12 8 14 22 30 28" stroke="#b9b19c" stroke-width="4" fill="none"/></svg>`;
}
export function setStars(svg, count) { // steady places, so stars never jump around
  const el = svg.querySelector('.stars'), now = el.childElementCount;
  count = Math.min(count, 60);
  if (count < now) while (el.childElementCount > count) el.lastChild.remove();
  const clearOfMoon = ([x, y]) => Math.hypot(x - 745, y - 145) > 90 && Math.hypot(x - 555, y - 211) > 80; // the moon sits lower on phones
  const spots = Array.from({ length: 160 }, (_, i) => [560 + ((i * .618034) % 1) * 440, 34 + ((i * .754877 + .31) % 1) * 250]).filter(clearOfMoon);
  for (let i = now; i < count; i++) {
    const [x, y] = spots[i], p = document.createElementNS('http://www.w3.org/2000/svg', 'g'), s = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('transform', `translate(${Math.round(x)} ${Math.round(y)}) scale(${(.75 + ((i * 7) % 5) * .14).toFixed(2)})`);
    s.setAttribute('d', STAR); s.setAttribute('class', 'here'); p.append(s); el.append(p);
  }
}
