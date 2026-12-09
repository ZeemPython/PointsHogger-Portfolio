/* Our own small flags, drawn from a few shapes: Windows shows flag emoji as two letters. Simplified on purpose, for a picture 22 wide.
   A flag is: the stripes (h: flat, v: upright), then what sits on them, each part after a “;”.
   r x y w h colour: a box. c x y r colour: a dot. p points colour: a shape. n colour: a northern cross. x colour: a plus. d width colour: a path. */
const D = globalThis.PointsHoggerData;

const R = '#d0202e', W = '#fff', B = '#1c3f94', G = '#12854a', Y = '#f7c600', K = '#111', O = '#f28c28', S = '#4aa3df';
const star = (x, y, s, f) => `p ${x},${y - s} ${x + s * 0.6},${y + s * 0.8} ${x - s},${y - s * 0.3} ${x + s},${y - s * 0.3} ${x - s * 0.6},${y + s * 0.8} ${f}`;

const FLAGS = {
  US: `h ${R} ${W} ${R} ${W} ${R} ${W} ${R};r 0 0 10 8 ${B}`,
  CA: `v ${R} ${W} ${W} ${R};p 11,3 12,5 14,4 13,8 15,9 12,10 12,12 10,12 10,10 7,9 9,8 8,4 10,5 ${R}`,
  GB: `h #012169;d 3 ${W} M0 0 22 15M22 0 0 15;d 1 ${R} M0 0 22 15M22 0 0 15;d 5 ${W} M11 0V15M0 7.5H22;d 3 ${R} M11 0V15M0 7.5H22`,
  FR: `v ${B} ${W} ${R}`, IT: `v ${G} ${W} ${R}`, IE: `v ${G} ${W} ${O}`, BE: `v ${K} ${Y} ${R}`, RO: `v ${B} ${Y} ${R}`,
  NL: `h ${R} ${W} ${B}`, DE: `h ${K} ${R} ${Y}`, AT: `h ${R} ${W} ${R}`, HU: `h ${R} ${W} ${G}`, BG: `h ${W} ${G} ${R}`, LU: `h ${R} ${W} ${S}`,
  ES: `h ${R} ${Y} ${Y} ${R}`, PL: `h ${W} ${R}`, ID: `h ${R} ${W}`, HR: `h ${R} ${W} ${B};r 8 3 6 6 ${R}`, RS: `h ${R} ${B} ${W}`,
  CH: `h ${R};x ${W}`, PT: `v ${G} ${G} ${R} ${R} ${R};c 9 7.5 3 ${Y}`, GR: `h ${B} ${W} ${B} ${W} ${B} ${W} ${B};r 0 0 9 8 ${B};d 2 ${W} M4.5 0V8M0 4H9`,
  TR: `h ${R};c 8 7.5 4 ${W};c 9.2 7.5 3.2 ${R};${star(14, 7.5, 2, W)}`,
  DK: `h ${R};n ${W}`, SE: `h ${B};n ${Y}`, FI: `h ${W};n ${B}`, NO: `h ${R};n ${W};d 2 ${B} M8 0V15M0 7.5H22`, IS: `h ${B};n ${W};d 2 ${R} M8 0V15M0 7.5H22`,
  CZ: `h ${W} ${R};p 0,0 11,7.5 0,15 ${B}`,
  AE: `h ${G} ${W} ${K};r 0 0 6 15 ${R}`, QA: `h #8a1538;p 0,0 6,0 9,1.5 6,3 9,4.5 6,6 9,7.5 6,9 9,10.5 6,12 9,13.5 6,15 0,15 ${W}`,
  SA: `h ${G};d 1.5 ${W} M5 6H17M5 10H17`, BH: `h ${R};p 0,0 7,0 11,2.5 7,5 11,7.5 7,10 11,12.5 7,15 0,15 ${W}`, KW: `h ${G} ${W} ${R};p 0,0 6,5 6,10 0,15 ${K}`, OM: `h ${W} ${R} ${G};r 0 0 6 15 ${R}`,
  IN: `h ${O} ${W} ${G};c 11 7.5 1.8 ${B}`, MY: `h ${R} ${W} ${R} ${W} ${R} ${W} ${R};r 0 0 11 8.5 ${B};c 4.5 4.2 2.5 ${Y};c 5.6 4.2 2 ${B};${star(8, 4.2, 1.6, Y)}`,
  AU: `h #012169;d 1.6 ${W} M0 0 10 7M10 0 0 7M5 0V7M0 3.5H10;${star(5, 11, 2, W)};${star(16, 4, 1.3, W)};${star(16, 11, 1.3, W)};${star(19, 7, 1.1, W)}`,
  NZ: `h #012169;d 1.6 ${W} M0 0 10 7M10 0 0 7M5 0V7M0 3.5H10;${star(16, 4, 1.4, R)};${star(16, 11, 1.4, R)};${star(19, 7, 1.2, R)}`,
  ZM: `h ${G};r 13 6 3 9 ${R};r 16 6 3 9 ${K};r 19 6 3 9 ${O};c 17.5 3 1.6 ${O}`,
  JP: `h ${W};c 11 7.5 4.3 #bc002d`, KR: `h ${W};c 11 7.5 4 ${R};p 7,7.5 15,7.5 14,10.5 11,11.5 8,10.5 ${B}`, TW: `h ${R};r 0 0 11 8 ${B};c 5.5 4 2 ${W}`,
  HK: `h ${R};c 11 7.5 3.5 ${W};c 11 7.5 1.2 ${R}`, CN: `h ${R};${star(5, 4.5, 3, Y)};c 10 2 .8 ${Y};c 11.5 4.5 .8 ${Y};c 10 7 .8 ${Y}`,
  SG: `h ${R} ${W};c 5 3.7 2.5 ${W};c 6.2 3.7 2.2 ${R}`, TH: `h ${R} ${W} ${B} ${B} ${W} ${R}`, VN: `h ${R};${star(11, 7.5, 4, Y)}`,
  PH: `h ${B} ${R};p 0,0 11,7.5 0,15 ${W};c 3.5 7.5 1.6 ${Y}`, LK: `h #8d1b3d;r 2 2 3 11 ${G};r 5 2 3 11 ${O};r 10 2 10 11 ${Y}`, MV: `h ${R};r 4 3 14 9 ${G};c 11 7.5 2.5 ${W};c 12.2 7.5 2.3 ${G}`,
  PK: `h #115740;r 0 0 5.5 15 ${W};c 13.5 7.5 4 ${W};c 15 6.5 3.5 #115740`, BD: `h #006a4e;c 10 7.5 4.3 ${R}`, NP: `h ${W};p 3,0 18,8 9,8 18,15 3,15 #dc143c;c 7 5 1.2 ${W};c 7 11 1.5 ${W}`,
  JO: `h ${K} ${W} ${G};p 0,0 10,7.5 0,15 ${R}`, IL: `h ${W};r 0 1.5 22 2 ${B};r 0 11.5 22 2 ${B};d 1 ${B} M11 5 14 10H8ZM11 10.5 8 6H14Z`, EG: `h ${R} ${W} ${K};c 11 7.5 1.8 ${Y}`,
  MA: `h #c1272d;d 1 #006233 M11 4 13.5 11 7.5 6.8H14.5L8.5 11Z`, ET: `h ${G} ${Y} ${R};c 11 7.5 3.5 ${B}`, KE: `h ${K} ${K} ${W} ${R} ${R} ${W} ${G} ${G};c 11 7.5 2.8 ${R}`,
  ZA: `h #e03c31 #001489;d 6 ${W} M0 0 9 7.5 0 15M9 7.5H22;d 3.6 #007749 M0 0 9 7.5 0 15M9 7.5H22;p 0,3 5.4,7.5 0,12 ${K}`,
  TZ: `h ${G};p 22,0 22,15 0,15 ${S};d 5 ${Y} M0 15 22 0;d 3 ${K} M0 15 22 0`, ZW: `h ${G} ${Y} ${R} ${K} ${R} ${Y} ${G};p 0,0 10,7.5 0,15 ${W}`,
  NG: `v ${G} ${W} ${G}`, GH: `h ${R} ${Y} ${G};${star(11, 7.5, 2.6, K)}`, MX: `v #006847 ${W} #ce1126;c 11 7.5 2 #8c6239`,
  JM: `h ${G};p 0,0 11,7.5 0,15 ${K};p 22,0 11,7.5 22,15 ${K};d 2.4 ${Y} M0 0 22 15M22 0 0 15`, DO: `h ${B} ${R};r 11 0 11 7.5 ${R};r 11 7.5 11 7.5 ${B};x ${W}`,
  BS: `h #00778b ${Y} #00778b;p 0,0 10,7.5 0,15 ${K}`, AW: `h ${S};r 0 9.5 22 1.2 ${Y};r 0 12 22 1.2 ${Y};${star(5, 4.5, 2.5, R)}`, SX: `h ${R} ${B};p 0,0 10,7.5 0,15 ${W}`,
  CR: `h ${B} ${W} ${R} ${R} ${W} ${B}`, PA: `h ${W};r 11 0 11 7.5 ${R};r 0 7.5 11 7.5 ${B};${star(5.5, 4, 2, B)};${star(16.5, 11, 2, R)}`,
  CO: `h ${Y} ${Y} ${B} ${R}`, PE: `v #d91023 ${W} #d91023`, CL: `h ${W} #d52b1e;r 0 0 7.5 7.5 ${B};${star(3.7, 3.8, 2, W)}`, AR: `h #74acdf ${W} #74acdf;c 11 7.5 1.8 ${Y}`,
  BR: `h #009739;p 11,2 20,7.5 11,13 2,7.5 ${Y};c 11 7.5 3 ${B}`, FJ: `h #68bfe5;r 0 0 10 7 #012169;d 1.5 ${W} M5 0V7M0 3.5H10;c 16 9 2.5 ${W}`, PF: `h ${R} ${W} ${W} ${R};c 11 7.5 3 ${O}`,
};

/* which country a city is in: whole areas first, then city by city */
const AREA = { us: 'US', ca: 'CA', in: 'IN', my: 'MY', zm: 'ZM' };
const CITIES = {
  GB: 'London|Edinburgh|Manchester|Birmingham|Glasgow', FR: 'Paris|Nice|Lyon', DE: 'Frankfurt|Munich|Berlin|Dusseldorf|Hamburg', CH: 'Zurich|Geneva', NL: 'Amsterdam',
  ES: 'Madrid|Barcelona|Malaga|Palma|Seville', PT: 'Lisbon|Porto', IT: 'Rome|Milan|Venice|Naples|Bologna|Florence', GR: 'Athens|Santorini', TR: 'Istanbul', IE: 'Dublin', DK: 'Copenhagen', SE: 'Stockholm', NO: 'Oslo', FI: 'Helsinki',
  IS: 'Reykjavik', BE: 'Brussels', AT: 'Vienna', CZ: 'Prague', HU: 'Budapest', PL: 'Warsaw', HR: 'Split|Dubrovnik|Zagreb', RS: 'Belgrade', RO: 'Bucharest', BG: 'Sofia', LU: 'Luxembourg',
  AE: 'Dubai|Abu Dhabi', QA: 'Doha', SA: 'Riyadh|Jeddah|Medina|Dammam', BH: 'Bahrain', KW: 'Kuwait City', OM: 'Muscat',
  AU: 'Sydney|Melbourne|Brisbane|Perth|Adelaide|Cairns|Gold Coast|Hobart', NZ: 'Auckland|Christchurch|Queenstown|Wellington',
  JP: 'Tokyo|Osaka', KR: 'Seoul', TW: 'Taipei', HK: 'Hong Kong', CN: 'Shanghai|Beijing', SG: 'Singapore', TH: 'Bangkok|Phuket', VN: 'Ho Chi Minh City|Hanoi', PH: 'Manila', ID: 'Jakarta|Bali', LK: 'Colombo', MV: 'Maldives',
  PK: 'Karachi|Lahore|Islamabad', BD: 'Dhaka', NP: 'Kathmandu', JO: 'Amman', IL: 'Tel Aviv', EG: 'Cairo', MA: 'Casablanca', ET: 'Addis Ababa', KE: 'Nairobi', ZA: 'Johannesburg|Cape Town', TZ: 'Dar es Salaam|Zanzibar', ZW: 'Harare', NG: 'Lagos', GH: 'Accra',
  MX: 'Mexico City|Cancun|Los Cabos|Puerto Vallarta|Guadalajara', JM: 'Montego Bay', DO: 'Punta Cana', BS: 'Nassau', AW: 'Aruba', SX: 'St. Maarten', CR: 'San Jose, Costa Rica|Liberia, Costa Rica', PA: 'Panama City', CO: 'Bogota', PE: 'Lima', CL: 'Santiago', AR: 'Buenos Aires', BR: 'Sao Paulo|Rio de Janeiro', FJ: 'Fiji', PF: 'Tahiti',
};
const OF = {};
for (const k in CITIES) for (const c of CITIES[k].split('|')) OF[c] = k;
export const countryOf = (city) => OF[city] || AREA[D.CITY[city]?.area] || '';

function part(s) {
  const [kind, ...a] = s.split(' '), fill = a[a.length - 1];
  if (kind === 'r') return `<path fill="${fill}" d="M${a[0]} ${a[1]}h${a[2]}v${a[3]}h-${a[2]}z"/>`;
  if (kind === 'c') return `<circle fill="${fill}" cx="${a[0]}" cy="${a[1]}" r="${a[2]}"/>`;
  if (kind === 'p') return `<polygon fill="${fill}" points="${a.slice(0, -1).join(' ')}"/>`;
  if (kind === 'd') return `<path fill="none" stroke="${a[1]}" stroke-width="${a[0]}" d="${a.slice(2).join(' ')}"/>`;
  if (kind === 'n') return `<path stroke="${fill}" stroke-width="4" d="M8 0V15M0 7.5H22"/>`;
  return `<path stroke="${fill}" stroke-width="3" d="M11 3V12M6.5 7.5H15.5"/>`;
}
const MADE = {};
function draw(code) {
  const [base, ...parts] = FLAGS[code].split(';'), [way, ...c] = base.split(' ');
  const stripes = c.map((f, i) => (way === 'h' ? `<path fill="${f}" d="M0 ${(15 / c.length) * i}H22V15H0z"/>` : `<path fill="${f}" d="M${(22 / c.length) * i} 0H22V15H${(22 / c.length) * i}z"/>`));
  return `<svg class="flag" viewBox="0 0 22 15" aria-hidden="true">${stripes.join('')}${parts.map(part).join('')}</svg>`;
}
/* the picture for a city, or nothing: the city's name is always there in words */
export function flag(city) {
  const code = countryOf(city);
  return FLAGS[code] ? (MADE[code] ||= draw(code)) : '';
}
export { FLAGS };
