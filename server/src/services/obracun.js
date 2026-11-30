// Obračun radnog dana: prvi dolazak i poslednji odlazak po radniku, po smeni.
//
// RADNI DAN (u kom periodu se traži dolazak i odlazak za datum D):
// - smena koja ne prelazi ponoć (08-16, 14-22): kalendarski dan D 00:00 - 23:59:59
// - smena preko ponoći (22-10): od sredine pauze pre smene do sredine pauze posle nje.
//   22-10 traje 12h, pauza 12h -> radni dan D = D 16:00 .. D+1 16:00
//   (tako noćna smena ostaje jedan red, a ne cepa se u ponoć)
//
// ZATVARANJE: ako postoji samo dolazak (boravak < MIN_BORAVAK_SEC), odlazak se upisuje
// u vreme zatvaranja smene; prazno = kraj radnog dana (23:59:59 za dnevne smene).
//
// TAG OSTAO: ako je tag prisutan na samom početku ili kraju radnog dana (npr. u ponoć),
// znači da je ostavljen u firmi -> status 'tag_ostao' (dolazak/odlazak tada nisu pouzdani).
//
// PRAZNIK / ODSUSTVO: bez dolaska -> status 'praznik' (ako su praznici neradni), 'sluzbeni_put'
// ili 'bolovanje' umesto 'izostanak'. Ako je radnik ipak došao, status je normalan, a praznik
// i odsustvo se samo navode u napomeni.
//
// Kašnjenje, odstupanje i ukupno računaju se na cele minute (kao što se i prikazuju).
const cfg = require('../config');
const { lokalnoUUnix, unixUDatum, dodajDane, danUNedelji, vremeUSek } = require('../time');

const DAN = 86400;
const naMinut = (t) => Math.floor(t / 60) * 60;

/** Koliko sekundi pre početka smene počinje radni dan. */
function pomakDana(smena) {
  const p = vremeUSek(smena.pocetak);
  const k = vremeUSek(smena.kraj);
  if (k > p) return p; // ne prelazi ponoć -> od 00:00
  const trajanje = k + DAN - p;
  return Math.floor((DAN - trajanje) / 2);
}

/** Za prikaz u podešavanjima: kada počinje radni dan ('HH:MM', 0 = isti dan, -1 = dan ranije). */
function opisRadnogDana(smena) {
  const od = vremeUSek(smena.pocetak) - pomakDana(smena);
  const s = ((od % DAN) + DAN) % DAN;
  const hhmm = `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  return { pocinje: hhmm, dan: od < 0 ? -1 : 0 };
}

function prozor(datum, smena) {
  const sutra = dodajDane(datum, 1);
  const pocS = vremeUSek(smena.pocetak);
  const preko = vremeUSek(smena.kraj) <= pocS;
  const planPocetak = lokalnoUUnix(datum, smena.pocetak);
  const planKraj = lokalnoUUnix(preko ? sutra : datum, smena.kraj);
  const pomak = pomakDana(smena);
  const start = planPocetak - pomak;
  const kraj = lokalnoUUnix(sutra, smena.pocetak) - pomak; // ekskluzivno
  let zatvaranje = kraj - 1;
  if (smena.zatvaranje) {
    const z = smena.zatvaranje;
    zatvaranje = lokalnoUUnix(vremeUSek(z) > pocS ? datum : sutra, z);
    if (zatvaranje >= kraj) zatvaranje = kraj - 1;
  }
  return { start, kraj, planPocetak, planKraj, zatvaranje };
}

/** Kom radnom danu (datumu) pripada trenutak t za datu smenu. */
function radniDanZa(t, smena) {
  let d = unixUDatum(t);
  if (t < prozor(d, smena).start) d = dodajDane(d, -1);
  else if (t >= prozor(d, smena).kraj) d = dodajDane(d, 1);
  return d;
}

function radniDani(smena) {
  return String(smena.radni_dani || '1,2,3,4,5')
    .split(',')
    .map(Number)
    .filter(Boolean);
}

/** Priprema segmente rfid-a: sortirani po početku + najveći kraj do svakog indeksa. */
function pripremi(segmenti) {
  const s = [...segmenti].sort((a, b) => a[0] - b[0]);
  const maxKraj = [];
  let m = -Infinity;
  for (const x of s) maxKraj.push((m = Math.max(m, x[1])));
  return { s, maxKraj };
}

function prviPocetakOd(s, t) {
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (s[m][0] < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * @param stavke    [{ radnik, smena, datum, praznik?: naziv, odsustvo?: { id, vrsta, napomena } }]
 * @param segmenti  Map rfid -> [[pocetak, kraj, unit_id], ...]
 */
function izracunaj(stavke, segmenti, sadaT, opcije = cfg.prisustvo) {
  const pripremljeno = new Map();
  const za = (rfid) => {
    if (!pripremljeno.has(rfid)) pripremljeno.set(rfid, pripremi(segmenti.get(rfid) || []));
    return pripremljeno.get(rfid);
  };
  const granica = opcije.tagGranicaSec ?? 300;
  const out = [];

  const praznikNeradan = opcije.praznikNeradan ?? true;
  for (const { radnik, smena, datum, praznik = null, odsustvo = null } of stavke) {
    const p = prozor(datum, smena);
    const { s, maxKraj } = za(radnik.rfid);
    // segmenti koji se preklapaju sa [start, kraj)
    let i = prviPocetakOd(s, p.start);
    while (i > 0 && maxKraj[i - 1] >= p.start) i--;
    let dolazak = null;
    let zadnji = null;
    const uredjaji = new Set();
    for (; i < s.length && s[i][0] < p.kraj; i++) {
      if (s[i][1] < p.start) continue;
      const a = Math.max(s[i][0], p.start);
      const b = Math.min(s[i][1], p.kraj - 1);
      if (dolazak === null || a < dolazak) dolazak = a;
      if (zadnji === null || b > zadnji) zadnji = b;
      if (s[i][2]) uredjaji.add(s[i][2]);
    }

    const poSmeni = radniDani(smena).includes(danUNedelji(datum));
    const radni = poSmeni && !(praznik && praznikNeradan);
    const tol = (smena.tolerancija_min ?? 5) * 60;
    const red = {
      datum,
      rfid: radnik.rfid,
      ime: radnik.ime || null,
      smena_id: smena.id,
      smena: smena.naziv,
      radni_dan: radni,
      dan_od: p.start,
      dan_do: p.kraj,
      plan_pocetak: p.planPocetak,
      plan_kraj: p.planKraj,
      tolerancija: tol,
      dolazak,
      odlazak: null,
      odlazak_tip: null, // senzor | auto | prisutan | nepotpuno
      kasnjenje: null, // + kasni, - ranije stigao (sekunde, celi minuti)
      odstupanje_odlaska: null, // + prekovremeno, - raniji odlazak
      ukupno: null,
      tag_ostao: false,
      praznik,
      odsustvo,
      uredjaji: [...uredjaji],
      status: null, // na_vreme | kasni | izostanak | slobodan | ceka | tag_ostao
    };

    if (dolazak === null) {
      if (odsustvo) red.status = odsustvo.vrsta;
      else if (poSmeni && praznik && praznikNeradan) red.status = 'praznik';
      else red.status = !radni ? 'slobodan' : sadaT < p.planPocetak ? 'ceka' : 'izostanak';
      out.push(red);
      continue;
    }

    const dolM = naMinut(dolazak);
    red.kasnjenje = dolM - p.planPocetak;
    red.status = dolM > p.planPocetak + tol ? 'kasni' : 'na_vreme';

    const danGotov = sadaT >= p.kraj;
    if (!danGotov && sadaT - zadnji <= opcije.prisutanSec) {
      red.odlazak_tip = 'prisutan';
      red.ukupno = naMinut(sadaT) - dolM;
    } else if (zadnji - dolazak < opcije.minBoravakSec) {
      if (sadaT >= p.zatvaranje) {
        red.odlazak = p.zatvaranje;
        red.odlazak_tip = 'auto';
      } else {
        red.odlazak_tip = 'nepotpuno';
      }
    } else {
      red.odlazak = zadnji;
      red.odlazak_tip = 'senzor';
    }
    if (red.odlazak !== null) {
      const odlM = naMinut(red.odlazak);
      red.odstupanje_odlaska = odlM - naMinut(p.planKraj);
      red.ukupno = odlM - dolM;
    }

    // prisutan u ponoć / na granici radnog dana -> tag ostavljen u firmi
    const naPocetku = dolazak - p.start <= granica;
    const naKraju = danGotov && p.kraj - 1 - zadnji <= granica;
    if (naPocetku || naKraju) {
      red.tag_ostao = true;
      red.status = 'tag_ostao';
    }
    out.push(red);
  }
  return out;
}

module.exports = { prozor, radniDanZa, izracunaj, opisRadnogDana, pomakDana };
