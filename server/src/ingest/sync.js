// Sinhronizacija uređaja (avl_unit) i vozača/radnika (drvrs iz resursa) iz Wialona.
const cfg = require('../config');
const { upit } = require('../db');
const { normalizuj } = require('./rfid');

async function sinhronizujUredjaje(s) {
  const r = await s.poziv('core/search_items', {
    spec: { itemsType: 'avl_unit', propName: 'sys_name', propValueMask: cfg.wialon.unitMask, sortType: 'sys_name' },
    force: 1,
    flags: 1,
    from: 0,
    to: 0,
  });
  const items = r.items || [];
  if (items.length) {
    await upit(
      `INSERT INTO uredjaji (unit_id, naziv, aktivan) VALUES ?
       ON DUPLICATE KEY UPDATE naziv = VALUES(naziv)`,
      [items.map((u) => [u.id, u.nm, cfg.ingest.noviUredjajiAktivni ? 1 : 0])]
    );
  }
  return items.length;
}

/** Poslednja poruka i baterija svakog čitača (iz lmsg, bez učitavanja poruka). */
async function osveziStanjeUredjaja(s) {
  const r = await s.poziv('core/search_items', {
    spec: { itemsType: 'avl_unit', propName: 'sys_name', propValueMask: cfg.wialon.unitMask, sortType: 'sys_name' },
    force: 1,
    flags: 0x1 | 0x400, // osnovno + poslednja poruka
    from: 0,
    to: 0,
  });
  for (const u of r.items || []) {
    const lm = u.lmsg;
    if (!lm?.t) continue;
    const v = Number(lm.p?.[cfg.uredjaji.baterijaParam]);
    await upit('UPDATE uredjaji SET poslednja_poruka = ?, baterija = ? WHERE unit_id = ?', [
      lm.t,
      Number.isFinite(v) && v > 0 ? v : null,
      u.id,
    ]);
  }
}

/** Za prikaz: radi li čitač i koliko ima baterije. */
function stanjeUredjaja(u, sadaT = Math.floor(Date.now() / 1000)) {
  const c = cfg.uredjaji;
  const v = u.baterija == null ? null : Number(u.baterija);
  const procenat =
    v == null ? null : Math.round(Math.min(100, Math.max(0, ((v - c.baterijaPraznaV) / (c.baterijaPunaV - c.baterijaPraznaV)) * 100)));
  return {
    ne_radi: !!u.aktivan && (!u.poslednja_poruka || sadaT - u.poslednja_poruka > c.tisinaMin * 60),
    baterija_v: v,
    baterija_procenat: procenat,
    baterija_niska: v != null && v < c.baterijaUpozorenjeV,
  };
}

async function sinhronizujRadnike(s) {
  const r = await s.poziv('core/search_items', {
    spec: { itemsType: 'avl_resource', propName: 'sys_name', propValueMask: '*', sortType: 'sys_name' },
    force: 1,
    flags: 0x1 | 0x100, // osnovno + vozači
    from: 0,
    to: 0,
  });
  const redovi = new Map();
  for (const item of r.items || []) {
    for (const drv of Object.values(item.drvrs || {})) {
      const rfid = normalizuj(drv.c);
      if (rfid && drv.n) redovi.set(rfid, [rfid, drv.n, 'wialon']);
    }
  }
  if (redovi.size) {
    // ručno uneta imena se ne prepisuju
    await upit(
      `INSERT INTO radnici (rfid, ime, izvor) VALUES ?
       ON DUPLICATE KEY UPDATE
         ime = IF(izvor = 'rucno', ime, VALUES(ime)),
         izvor = IF(izvor = 'rucno', 'rucno', 'wialon')`,
      [[...redovi.values()]]
    );
  }
  return redovi.size;
}

module.exports = { sinhronizujUredjaje, sinhronizujRadnike, osveziStanjeUredjaja, stanjeUredjaja };
