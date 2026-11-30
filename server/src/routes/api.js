const express = require('express');
const { upit } = require('../db');
const { pregled, dnevni } = require('../services/evidencija');
const { jeDatum, opsegDatuma } = require('../time');
const { opisRadnogDana } = require('../services/obracun');
const { servis } = require('../wialon/client');
const { sinhronizujRadnike, sinhronizujUredjaje, osveziStanjeUredjaja, stanjeUredjaja } = require('../ingest/sync');
const { drzavniPraznici, osigurajGodine } = require('../services/praznici');
const { samoAdmin } = require('./auth');
const ingest = require('../ingest/ingest');

const router = express.Router();

const greska = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    console.error(`[api] ${req.method} ${req.path}:`, e.message);
    res.status(e.status || 500).json({ error: e.message });
  }
};
const lista = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);
const losZahtev = (msg) => Object.assign(new Error(msg), { status: 400 });

// sve izmene (POST/PUT/DELETE) samo za admin; GET (pregled, izvoz) za sve prijavljene
router.use((req, res, next) => (req.method === 'GET' ? next() : samoAdmin(req, res, next)));

// ---------- evidencija ----------
router.get('/danas', greska(async (req, res) => {
  res.json(await dnevni(req.query.dan === 'juce' ? -1 : 0));
}));

router.get('/pregled', greska(async (req, res) => {
  const { od, do: doo } = req.query;
  if (!jeDatum(od) || !jeDatum(doo) || od > doo) throw losZahtev('Neispravan period (od/do = YYYY-MM-DD)');
  if (opsegDatuma(od, doo).length > 370) throw losZahtev('Period može biti najviše godinu dana');
  res.json(
    await pregled({
      od,
      doo,
      rfid: lista(req.query.rfid),
      uredjaji: lista(req.query.uredjaji).map(Number),
      samoAktivni: req.query.svi !== '1',
    })
  );
}));

// ---------- radnici ----------
router.get('/radnici', greska(async (req, res) => {
  res.json(
    await upit(`
      SELECT r.rfid, r.ime, r.izvor, r.smena_id, r.grupa_id, r.aktivan,
             (SELECT MAX(p.kraj) FROM segmenti p WHERE p.rfid = r.rfid) AS poslednje
      FROM radnici r
      ORDER BY r.ime IS NULL, r.ime, CAST(r.rfid AS UNSIGNED), r.rfid`)
  );
}));

router.put('/radnici/:rfid', greska(async (req, res) => {
  const { ime, smena_id, grupa_id, aktivan } = req.body || {};
  const r = await upit(
    // izvor pre ime: MariaDB izvršava dodele s leva na desno
    `UPDATE radnici SET izvor = IF(? <=> ime, izvor, 'rucno'), ime = ?,
       smena_id = ?, grupa_id = ?, aktivan = ? WHERE rfid = ?`,
    [ime || null, ime || null, smena_id || null, grupa_id || null, aktivan ? 1 : 0, req.params.rfid]
  );
  if (!r.affectedRows) throw Object.assign(new Error('Nema tog RFID-a'), { status: 404 });
  res.json({ ok: true });
}));

router.post('/radnici/sync', greska(async (req, res) => {
  const n = await sinhronizujRadnike(servis);
  res.json({ ok: true, broj: n });
}));

// ---------- smene i grupe ----------
const POLJA_SMENE = ['naziv', 'pocetak', 'kraj', 'zatvaranje', 'tolerancija_min', 'radni_dani', 'podrazumevana'];
const vreme = (v) => (v && /^\d{1,2}:\d{2}(:\d{2})?$/.test(v) ? (v.length === 5 ? v + ':00' : v) : null);

function smenaIzTela(b = {}) {
  const s = {
    naziv: String(b.naziv || '').trim(),
    pocetak: vreme(b.pocetak),
    kraj: vreme(b.kraj),
    zatvaranje: vreme(b.zatvaranje),
    tolerancija_min: Number.isFinite(+b.tolerancija_min) ? +b.tolerancija_min : 5,
    radni_dani: String(b.radni_dani || '1,2,3,4,5').replace(/[^1-7,]/g, ''),
    podrazumevana: b.podrazumevana ? 1 : 0,
  };
  if (!s.naziv || !s.pocetak || !s.kraj) throw losZahtev('Naziv, početak i kraj smene su obavezni');
  if (s.tolerancija_min < 0 || s.tolerancija_min > 240) throw losZahtev('Tolerancija: 0-240 min');
  return s;
}

router.get('/smene', greska(async (req, res) => {
  const smene = await upit('SELECT * FROM smene ORDER BY id');
  res.json(smene.map((s) => ({ ...s, radni_dan: opisRadnogDana(s) })));
}));

router.post('/smene', greska(async (req, res) => {
  const s = smenaIzTela(req.body);
  if (s.podrazumevana) await upit('UPDATE smene SET podrazumevana = 0');
  const r = await upit(`INSERT INTO smene (${POLJA_SMENE.join(',')}) VALUES (?)`, [POLJA_SMENE.map((k) => s[k])]);
  res.json({ id: r.insertId });
}));

router.put('/smene/:id', greska(async (req, res) => {
  const s = smenaIzTela(req.body);
  if (s.podrazumevana) await upit('UPDATE smene SET podrazumevana = 0');
  await upit(`UPDATE smene SET ${POLJA_SMENE.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...POLJA_SMENE.map((k) => s[k]),
    +req.params.id,
  ]);
  res.json({ ok: true });
}));

router.delete('/smene/:id', greska(async (req, res) => {
  await upit('DELETE FROM smene WHERE id = ?', [+req.params.id]);
  res.json({ ok: true });
}));

router.get('/grupe', greska(async (req, res) => res.json(await upit('SELECT * FROM grupe ORDER BY naziv'))));

router.post('/grupe', greska(async (req, res) => {
  const naziv = String(req.body?.naziv || '').trim();
  if (!naziv) throw losZahtev('Naziv grupe je obavezan');
  const r = await upit('INSERT INTO grupe (naziv, smena_id) VALUES (?, ?)', [naziv, req.body.smena_id || null]);
  res.json({ id: r.insertId });
}));

router.put('/grupe/:id', greska(async (req, res) => {
  const naziv = String(req.body?.naziv || '').trim();
  if (!naziv) throw losZahtev('Naziv grupe je obavezan');
  await upit('UPDATE grupe SET naziv = ?, smena_id = ? WHERE id = ?', [naziv, req.body.smena_id || null, +req.params.id]);
  res.json({ ok: true });
}));

router.delete('/grupe/:id', greska(async (req, res) => {
  await upit('DELETE FROM grupe WHERE id = ?', [+req.params.id]);
  res.json({ ok: true });
}));

// ---------- uređaji i stanje ----------
const SQL_UREDJAJI = `SELECT u.unit_id, u.naziv, u.aktivan, u.poslednja_poruka, u.baterija, st.obradjeno_do
  FROM uredjaji u LEFT JOIN ingest_stanje st ON st.unit_id = u.unit_id ORDER BY u.naziv`;

router.get('/uredjaji', greska(async (req, res) => {
  const t = Math.floor(Date.now() / 1000);
  res.json((await upit(SQL_UREDJAJI)).map((u) => ({ ...u, ...stanjeUredjaja(u, t) })));
}));

router.put('/uredjaji/:id', greska(async (req, res) => {
  await upit('UPDATE uredjaji SET aktivan = ? WHERE unit_id = ?', [req.body?.aktivan ? 1 : 0, +req.params.id]);
  res.json({ ok: true });
}));

router.post('/uredjaji/sync', greska(async (req, res) => {
  const broj = await servis.ekskluzivno(() => sinhronizujUredjaje(servis));
  await servis.ekskluzivno(() => osveziStanjeUredjaja(servis));
  res.json({ ok: true, broj });
}));

router.get('/status', greska(async (req, res) => {
  const t = Math.floor(Date.now() / 1000);
  const upozorenja = (await upit(SQL_UREDJAJI))
    .filter((u) => u.aktivan)
    .map((u) => ({ unit_id: u.unit_id, naziv: u.naziv, poslednja_poruka: u.poslednja_poruka, ...stanjeUredjaja(u, t) }))
    .filter((u) => u.ne_radi || u.baterija_niska);
  res.json({
    wialon: { prijavljen: !!servis.sid, korisnik: servis.korisnik, tokenIstice: servis.tokenIstice },
    ingest: ingest.status,
    upozorenja,
  });
}));

// ---------- odsustva (službeni put, bolovanje) ----------
const VRSTE = ['sluzbeni_put', 'bolovanje'];

router.get('/odsustva', greska(async (req, res) => {
  const { od, do: doo, rfid } = req.query;
  let sql = `SELECT o.id, o.rfid, r.ime, o.vrsta, DATE_FORMAT(o.datum_od, '%Y-%m-%d') AS od,
               DATE_FORMAT(o.datum_do, '%Y-%m-%d') AS do_, o.napomena, o.uneo, o.azurirano
             FROM odsustva o LEFT JOIN radnici r ON r.rfid = o.rfid WHERE 1=1`;
  const p = [];
  if (jeDatum(od)) {
    sql += ' AND o.datum_do >= ?';
    p.push(od);
  }
  if (jeDatum(doo)) {
    sql += ' AND o.datum_od <= ?';
    p.push(doo);
  }
  if (rfid) {
    sql += ' AND o.rfid IN (?)';
    p.push(lista(rfid));
  }
  const redovi = await upit(sql + ' ORDER BY o.datum_od DESC, r.ime', p);
  res.json(redovi.map(({ do_, ...r }) => ({ ...r, do: do_ })));
}));

function odsustvoIzTela(b = {}) {
  const o = { rfid: String(b.rfid || ''), vrsta: b.vrsta, od: b.od, do: b.do, napomena: String(b.napomena || '').trim() || null };
  if (!o.rfid) throw losZahtev('Izaberi radnika');
  if (!VRSTE.includes(o.vrsta)) throw losZahtev('Nepoznata vrsta odsustva');
  if (!jeDatum(o.od) || !jeDatum(o.do) || o.od > o.do) throw losZahtev('Neispravan period (od/do)');
  if (o.napomena && o.napomena.length > 2000) throw losZahtev('Napomena je predugačka (max 2000 znakova)');
  return o;
}

router.post('/odsustva', greska(async (req, res) => {
  const o = odsustvoIzTela(req.body);
  const r = await upit('INSERT INTO odsustva (rfid, vrsta, datum_od, datum_do, napomena, uneo) VALUES (?, ?, ?, ?, ?, ?)', [
    o.rfid, o.vrsta, o.od, o.do, o.napomena, req.korisnik.korisnik,
  ]);
  res.json({ id: r.insertId });
}));

router.put('/odsustva/:id', greska(async (req, res) => {
  const o = odsustvoIzTela(req.body);
  await upit('UPDATE odsustva SET rfid = ?, vrsta = ?, datum_od = ?, datum_do = ?, napomena = ?, uneo = ? WHERE id = ?', [
    o.rfid, o.vrsta, o.od, o.do, o.napomena, req.korisnik.korisnik, +req.params.id,
  ]);
  res.json({ ok: true });
}));

router.delete('/odsustva/:id', greska(async (req, res) => {
  await upit('DELETE FROM odsustva WHERE id = ?', [+req.params.id]);
  res.json({ ok: true });
}));

// ---------- praznici i podešavanja ----------
router.get('/praznici', greska(async (req, res) => {
  const y = +req.query.godina || new Date().getFullYear();
  await osigurajGodine([y]);
  res.json(
    await upit(
      `SELECT DATE_FORMAT(datum, '%Y-%m-%d') AS datum, naziv, izvor, aktivan FROM praznici
       WHERE YEAR(datum) = ? ORDER BY datum`,
      [y]
    )
  );
}));

router.post('/praznici', greska(async (req, res) => {
  const { datum, naziv } = req.body || {};
  if (!jeDatum(datum) || !String(naziv || '').trim()) throw losZahtev('Datum i naziv su obavezni');
  await upit(
    `INSERT INTO praznici (datum, naziv, izvor, aktivan) VALUES (?, ?, 'rucno', 1)
     ON DUPLICATE KEY UPDATE naziv = VALUES(naziv), aktivan = 1`,
    [datum, String(naziv).trim()]
  );
  res.json({ ok: true });
}));

router.put('/praznici/:datum', greska(async (req, res) => {
  await upit('UPDATE praznici SET aktivan = ? WHERE datum = ?', [req.body?.aktivan ? 1 : 0, req.params.datum]);
  res.json({ ok: true });
}));

router.delete('/praznici/:datum', greska(async (req, res) => {
  await upit("DELETE FROM praznici WHERE datum = ? AND izvor = 'rucno'", [req.params.datum]);
  res.json({ ok: true });
}));

/** Vrati državne praznike godine na izračunate vrednosti (ručno dodati ostaju). */
router.post('/praznici/obnovi', greska(async (req, res) => {
  const y = +req.body?.godina;
  if (!y) throw losZahtev('Nedostaje godina');
  await upit("DELETE FROM praznici WHERE izvor = 'auto' AND YEAR(datum) = ?", [y]);
  await upit('INSERT IGNORE INTO praznici (datum, naziv, izvor) VALUES ?', [drzavniPraznici(y).map((p) => [p.datum, p.naziv, 'auto'])]);
  res.json({ ok: true });
}));

const PODESAVANJA = { praznici_neradni: ['0', '1'] };

router.get('/podesavanja', greska(async (req, res) => {
  const redovi = await upit('SELECT kljuc, vrednost FROM podesavanja');
  res.json(Object.fromEntries(redovi.map((r) => [r.kljuc, r.vrednost])));
}));

router.put('/podesavanja', greska(async (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) {
    if (!PODESAVANJA[k]?.includes(String(v))) throw losZahtev(`Neispravno podešavanje ${k}`);
    await upit('INSERT INTO podesavanja (kljuc, vrednost) VALUES (?, ?) ON DUPLICATE KEY UPDATE vrednost = VALUES(vrednost)', [k, String(v)]);
  }
  res.json({ ok: true });
}));

router.post('/ingest/pokreni', greska(async (req, res) => {
  ingest.ciklus(servis); // ne čeka se
  res.json({ ok: true });
}));

module.exports = router;
