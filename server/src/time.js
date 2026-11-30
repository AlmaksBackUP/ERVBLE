// Wialon radi u UTC (unix sekunde). Granice dana i smene su po zoni firme (APP_TZ, Europe/Belgrade),
// a Intl sam vodi računa o letnjem (+2) i zimskom (+1) vremenu.
const TZ = require('./config').tz;

const dtf = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const pad = (n) => String(n).padStart(2, '0');

function delovi(unix) {
  const p = {};
  for (const x of dtf.formatToParts(new Date(unix * 1000))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

function offsetSec(unix) {
  const p = delovi(unix);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) / 1000 - unix;
}

/** 'YYYY-MM-DD' + 'HH:MM[:SS]' po beogradskom vremenu -> unix */
function lokalnoUUnix(datum, vreme = '00:00:00') {
  const [y, m, d] = datum.split('-').map(Number);
  const [h, mi, s = 0] = String(vreme).split(':').map(Number);
  const zid = Date.UTC(y, m - 1, d, h, mi, s) / 1000;
  let t = zid - offsetSec(zid);
  t = zid - offsetSec(t);
  return t;
}

/** unix -> 'YYYY-MM-DD' po beogradskom vremenu */
function unixUDatum(unix) {
  const p = delovi(unix);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

function dodajDane(datum, n) {
  const [y, m, d] = datum.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 1 = ponedeljak ... 7 = nedelja */
function danUNedelji(datum) {
  const [y, m, d] = datum.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

function vremeUSek(vreme) {
  const [h, mi, s = 0] = String(vreme).split(':').map(Number);
  return h * 3600 + mi * 60 + s;
}

function sada() {
  return Math.floor(Date.now() / 1000);
}

function opsegDatuma(od, doo) {
  const out = [];
  for (let d = od; d <= doo; d = dodajDane(d, 1)) out.push(d);
  return out;
}

const jeDatum = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

module.exports = {
  TZ,
  lokalnoUUnix,
  unixUDatum,
  dodajDane,
  danUNedelji,
  vremeUSek,
  sada,
  opsegDatuma,
  jeDatum,
};
