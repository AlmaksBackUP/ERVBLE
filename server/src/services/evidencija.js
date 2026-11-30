// Učitavanje radnika, smena i javljanja iz baze + poziv obračuna.
const { upit } = require('../db');
const { lokalnoUUnix, dodajDane, opsegDatuma, sada } = require('../time');
const cfg = require('../config');
const { izracunaj, radniDanZa } = require('./obracun');
const { ucitajPraznike } = require('./praznici');

const PODRAZUMEVANA = {
  id: 0,
  naziv: 'Podrazumevana (08-16)',
  pocetak: '08:00:00',
  kraj: '16:00:00',
  zatvaranje: null,
  tolerancija_min: 5,
  radni_dani: '1,2,3,4,5',
};

async function ucitajSmene() {
  const smene = await upit('SELECT * FROM smene ORDER BY id');
  const grupe = await upit('SELECT * FROM grupe');
  const poId = new Map(smene.map((s) => [s.id, s]));
  const podr = smene.find((s) => s.podrazumevana) || PODRAZUMEVANA;
  const grupaSmena = new Map(grupe.map((g) => [g.id, g.smena_id]));
  // pojedinačna smena radnika > smena grupe > podrazumevana
  const zaRadnika = (r) =>
    poId.get(r.smena_id) || poId.get(grupaSmena.get(r.grupa_id)) || podr;
  return { smene, grupe, zaRadnika };
}

async function ucitajRadnike({ rfid, samoAktivni = true } = {}) {
  let sql = `SELECT r.*, g.naziv AS grupa FROM radnici r LEFT JOIN grupe g ON g.id = r.grupa_id WHERE 1=1`;
  const p = [];
  if (samoAktivni) sql += ' AND r.aktivan = 1';
  if (rfid?.length) {
    sql += ' AND r.rfid IN (?)';
    p.push(rfid);
  }
  return upit(sql + ' ORDER BY r.ime IS NULL, r.ime, CAST(r.rfid AS UNSIGNED), r.rfid', p);
}

/** Segmenti prisustva koji se preklapaju sa [od, do): Map rfid -> [[pocetak, kraj, unit_id]] */
async function ucitajSegmente(od, doo, { rfid, uredjaji } = {}) {
  let sql = 'SELECT rfid, pocetak, kraj, unit_id FROM segmenti WHERE kraj >= ? AND pocetak < ?';
  const p = [od, doo];
  if (rfid?.length) {
    sql += ' AND rfid IN (?)';
    p.push(rfid);
  }
  if (uredjaji?.length) {
    sql += ' AND unit_id IN (?)';
    p.push(uredjaji);
  }
  const mapa = new Map();
  for (const r of await upit(sql + ' ORDER BY rfid, pocetak', p)) {
    if (!mapa.has(r.rfid)) mapa.set(r.rfid, []);
    mapa.get(r.rfid).push([Number(r.pocetak), Number(r.kraj), r.unit_id ? Number(r.unit_id) : null]);
  }
  return mapa;
}

async function podesavanje(kljuc, podrazumevano) {
  const [r] = await upit('SELECT vrednost FROM podesavanja WHERE kljuc = ?', [kljuc]);
  return r ? r.vrednost : podrazumevano;
}

/** Odsustva za [od, do]: (rfid, datum) -> { id, vrsta, napomena } */
async function ucitajOdsustva(od, doo) {
  const redovi = await upit(
    `SELECT id, rfid, vrsta, napomena, DATE_FORMAT(datum_od, '%Y-%m-%d') AS od, DATE_FORMAT(datum_do, '%Y-%m-%d') AS do_
     FROM odsustva WHERE datum_do >= ? AND datum_od <= ?`,
    [od, doo]
  );
  const mapa = new Map();
  for (const r of redovi) {
    for (const d of opsegDatuma(r.od > od ? r.od : od, r.do_ < doo ? r.do_ : doo)) {
      mapa.set(`${r.rfid}|${d}`, { id: r.id, vrsta: r.vrsta, napomena: r.napomena || null });
    }
  }
  return mapa;
}

/** Dopuni stavke praznikom i odsustvom pa izračunaj. */
async function obracunaj(stavke, dogadjaji, t) {
  if (!stavke.length) return [];
  const datumi = stavke.map((s) => s.datum).sort();
  const od = datumi[0];
  const doo = datumi[datumi.length - 1];
  const [praznici, odsustva, neradni] = await Promise.all([
    ucitajPraznike(od, doo),
    ucitajOdsustva(od, doo),
    podesavanje('praznici_neradni', '1'),
  ]);
  for (const s of stavke) {
    s.praznik = praznici.get(s.datum) || null;
    s.odsustvo = odsustva.get(`${s.radnik.rfid}|${s.datum}`) || null;
  }
  return izracunaj(stavke, dogadjaji, t, { ...cfg.prisustvo, praznikNeradan: neradni === '1' });
}

/** Pregled za opseg datuma. */
async function pregled({ od, doo, rfid, uredjaji, samoAktivni = true }) {
  const { zaRadnika } = await ucitajSmene();
  const radnici = await ucitajRadnike({ rfid, samoAktivni });
  const datumi = opsegDatuma(od, doo);
  const dogadjaji = await ucitajSegmente(lokalnoUUnix(dodajDane(od, -1)), lokalnoUUnix(dodajDane(doo, 2)), {
    rfid,
    uredjaji,
  });
  const stavke = [];
  for (const r of radnici) {
    const smena = zaRadnika(r);
    for (const datum of datumi) stavke.push({ radnik: r, smena, datum });
  }
  const redovi = await obracunaj(stavke, dogadjaji, sada());
  const grupe = new Map(radnici.map((r) => [r.rfid, r.grupa]));
  for (const red of redovi) red.grupa = grupe.get(red.rfid) || null;
  return redovi;
}

/** Danas/juče: svaki radnik u svom tekućem radnom danu (noćna smena počinje dan ranije). */
async function dnevni(pomak = 0) {
  const { zaRadnika } = await ucitajSmene();
  const radnici = await ucitajRadnike();
  const t = sada();
  const stavke = radnici.map((r) => {
    const smena = zaRadnika(r);
    return { radnik: r, smena, datum: dodajDane(radniDanZa(t, smena), pomak) };
  });
  if (!stavke.length) return [];
  const datumi = stavke.map((s) => s.datum).sort();
  const dogadjaji = await ucitajSegmente(
    lokalnoUUnix(dodajDane(datumi[0], -1)),
    lokalnoUUnix(dodajDane(datumi[datumi.length - 1], 2))
  );
  const redovi = await obracunaj(stavke, dogadjaji, t);
  const grupe = new Map(radnici.map((r) => [r.rfid, r.grupa]));
  for (const red of redovi) red.grupa = grupe.get(red.rfid) || null;
  return redovi;
}

module.exports = { pregled, dnevni, ucitajSmene, podesavanje, PODRAZUMEVANA };
