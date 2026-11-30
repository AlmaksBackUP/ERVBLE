// Segment = neprekidno prisustvo jednog RFID-a kod jednog čitača: [pocetak, kraj].
// Javljanja sa razmakom <= SEGMENT_PAUZA_SEC spajaju se u isti segment.
// Radnik koji je ceo dan na poslu = 1-3 reda dnevno umesto desetina hiljada poruka.
const cfg = require('../config');
const { transakcija } = require('../db');

/** Spaja intervale [[a,b],...] kojima je razmak <= pauza. Vraća novi, sortiran niz. */
function spoji(intervali, pauza = cfg.prisustvo.pauzaSec) {
  const s = intervali.map((x) => [x[0], x[1]]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of s) {
    const z = out[out.length - 1];
    if (z && a - z[1] <= pauza) z[1] = Math.max(z[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Skuplja javljanja tokom čitanja jednog komada: rfid -> [[a,b],...] */
class Skupljac {
  constructor(pauza = cfg.prisustvo.pauzaSec) {
    this.pauza = pauza;
    this.mapa = new Map();
  }
  dodaj(rfid, t) {
    let l = this.mapa.get(rfid);
    if (!l) this.mapa.set(rfid, (l = []));
    const z = l[l.length - 1];
    if (z && t >= z[0] && t - z[1] <= this.pauza) {
      if (t > z[1]) z[1] = t;
    } else l.push([t, t]);
  }
  get prazan() {
    return this.mapa.size === 0;
  }
}

/**
 * Upis u bazu sa spajanjem sa postojećim segmentima (idempotentno: ponovno čitanje
 * istog perioda daje iste segmente). Jedna transakcija po komadu.
 */
async function upisi(unitId, skupljac) {
  if (skupljac.prazan) return 0;
  const pauza = skupljac.pauza;
  let min = Infinity;
  let max = -Infinity;
  for (const l of skupljac.mapa.values()) {
    for (const [a, b] of l) {
      if (a < min) min = a;
      if (b > max) max = b;
    }
  }
  const rfidovi = [...skupljac.mapa.keys()];
  return transakcija(async (q) => {
    const postojeci = await q(
      `SELECT id, rfid, pocetak, kraj FROM segmenti
       WHERE unit_id = ? AND rfid IN (?) AND kraj >= ? AND pocetak <= ? FOR UPDATE`,
      [unitId, rfidovi, min - pauza, max + pauza]
    );
    const poRfid = new Map();
    for (const r of postojeci) {
      if (!poRfid.has(r.rfid)) poRfid.set(r.rfid, []);
      poRfid.get(r.rfid).push(r);
    }
    const brisi = [];
    const novi = [];
    for (const [rfid, l] of skupljac.mapa) {
      const stari = poRfid.get(rfid) || [];
      const spojeni = spoji([...l, ...stari.map((r) => [r.pocetak, r.kraj])], pauza);
      // ako se ništa nije promenilo, ne diraj
      const isto =
        stari.length === spojeni.length &&
        stari
          .map((r) => [r.pocetak, r.kraj])
          .sort((x, y) => x[0] - y[0])
          .every((x, i) => x[0] === spojeni[i][0] && x[1] === spojeni[i][1]);
      if (isto) continue;
      brisi.push(...stari.map((r) => r.id));
      for (const [a, b] of spojeni) novi.push([rfid, unitId, a, b]);
    }
    if (brisi.length) await q('DELETE FROM segmenti WHERE id IN (?)', [brisi]);
    if (novi.length) await q('INSERT INTO segmenti (rfid, unit_id, pocetak, kraj) VALUES ?', [novi]);
    await q('INSERT IGNORE INTO radnici (rfid) VALUES ?', [rfidovi.map((r) => [r])]);
    return novi.length;
  });
}

module.exports = { spoji, Skupljac, upisi };
