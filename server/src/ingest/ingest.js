// Čitanje poruka sa BLE čitača preko messages/load_interval.
// Komad se prvo pokuša u celini (do INGEST_MAX_OPSEG_H); ako ima više od INGEST_MAX_PORUKA
// poruka ili Wialon vrati grešku, komad se deli na pola dok ne postane dovoljno mali.
// Svaki obrađen komad pomera checkpoint (ingest_stanje), pa prekid ne gubi podatke.
// Javljanja se spajaju u segmente prisustva (vidi segmenti.js); upis je idempotentan.
const cfg = require('../config');
const { upit } = require('../db');
const { izPoruke } = require('./rfid');
const { Skupljac, upisi } = require('./segmenti');
const { lokalnoUUnix, unixUDatum, sada } = require('../time');
const danas = () => unixUDatum(sada());

const PORUKE_PODACI = { flags: 0x0000, flagsMask: 0xff00 }; // sve poruke sa podacima, i bez GPS pozicije

async function unload(s) {
  await s.poziv('messages/unload', {}).catch(() => {});
}

/**
 * Obradi [a, b] (unix, uključivo). Vraća broj poruka.
 * onGotovo(b) se zove posle svakog uspešno obrađenog komada, hronološki.
 */
async function obradiDeo(s, unitId, a, b, onGotovo, log, ctx = {}) {
  const minOpseg = cfg.ingest.minOpsegMin * 60;
  const podeli = async (razlog) => {
    const m = Math.floor((a + b) / 2);
    log?.(`  ${razlog} -> delim ${fmt(a)}..${fmt(b)}`);
    const x = await obradiDeo(s, unitId, a, m, onGotovo, log, ctx);
    const y = await obradiDeo(s, unitId, m + 1, b, onGotovo, log, ctx);
    return x + y;
  };

  let ukupno;
  try {
    const r = await s.poziv('messages/load_interval', {
      itemId: unitId,
      timeFrom: a,
      timeTo: b,
      ...PORUKE_PODACI,
      loadCount: 0,
    });
    ukupno = r.totalCount ?? r.count ?? 0;
  } catch (e) {
    await unload(s);
    if (e.code !== 1 && e.code !== 7 && b - a > minOpseg) return podeli(`greška (${e.message})`);
    throw e;
  }

  if (ukupno > cfg.ingest.maxPoruka && b - a > minOpseg) {
    await unload(s);
    return podeli(`${ukupno} poruka`);
  }

  const skupljac = new Skupljac();
  try {
    for (let i = 0; i < ukupno; i += cfg.ingest.stranica) {
      const odg = await s.poziv('messages/get_messages', {
        indexFrom: i,
        indexTo: Math.min(ukupno, i + cfg.ingest.stranica) - 1,
      });
      const poruke = Array.isArray(odg) ? odg : odg.messages || [];
      for (const m of poruke) {
        if (!m.t) continue;
        for (const rfid of izPoruke(m)) skupljac.dodaj(rfid, m.t);
      }
    }
  } finally {
    await unload(s);
  }
  const segmenata = await upisi(unitId, skupljac);
  if (ukupno) log?.(`  ${fmt(a)}..${fmt(b)}: ${ukupno} poruka, ${skupljac.mapa.size} RFID, ${segmenata} segmenata`);
  ctx.velicina = Math.min(ctx.velicina ?? Infinity, b - a + 1); // zapamti veličinu koja je prošla
  ctx.najvise = Math.max(ctx.najvise ?? 0, ukupno);
  await onGotovo?.(b);
  return ukupno;
}

/** Obradi ceo opseg po komadima od najviše INGEST_MAX_OPSEG_H. */
async function obradiOpseg(s, unitId, od, doo, { pomeriCheckpoint = false, log } = {}) {
  const maxOpseg = cfg.ingest.maxOpsegH * 3600;
  const onGotovo = pomeriCheckpoint
    ? (b) =>
        upit(
          `INSERT INTO ingest_stanje (unit_id, obradjeno_do) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE obradjeno_do = GREATEST(obradjeno_do, VALUES(obradjeno_do))`,
          [unitId, b + 1]
        )
    : null;
  const minOpseg = cfg.ingest.minOpsegMin * 60;
  let korak = maxOpseg; // prilagođava se: posle deljenja sledeći komad kreće od veličine koja je prošla
  let ukupno = 0;
  for (let a = od; a <= doo; ) {
    const b = Math.min(doo, a + korak - 1);
    const ctx = {};
    // jedan ponovni pokušaj komada (npr. sesija pukla usred čitanja)
    try {
      ukupno += await obradiDeo(s, unitId, a, b, onGotovo, log, ctx);
    } catch (e) {
      log?.(`  ponovni pokušaj ${fmt(a)}..${fmt(b)}: ${e.message}`);
      ukupno += await obradiDeo(s, unitId, a, b, onGotovo, log, ctx);
    }
    const sledeci = (ctx.velicina ?? korak) * (ctx.najvise < cfg.ingest.maxPoruka / 2 ? 2 : 1);
    korak = Math.max(minOpseg, Math.min(maxOpseg, sledeci));
    a = b + 1;
  }
  return ukupno;
}

// ---------- periodični rad ----------
const status = {
  radi: false,
  poslednjiStart: null,
  poslednjiKraj: null,
  greska: null,
  uredjaji: {}, // unit_id -> { obradjeno_do, poruka, greska }
};

function pocetakBezCheckpointa() {
  return lokalnoUUnix(cfg.ingest.start || danas());
}

async function ciklus(s) {
  if (status.radi) return;
  status.radi = true;
  status.poslednjiStart = sada();
  status.greska = null;
  try {
    await s.ekskluzivno(async () => {
      const uredjaji = await upit(
        `SELECT u.unit_id, u.naziv, u.poslednja_poruka, st.obradjeno_do FROM uredjaji u
         LEFT JOIN ingest_stanje st ON st.unit_id = u.unit_id WHERE u.aktivan = 1`
      );
      for (const u of uredjaji) {
        const od = u.obradjeno_do ?? pocetakBezCheckpointa();
        // Checkpoint ne ide dalje od poslednje poruke čitača: kad čitač ne radi (npr. prazna baterija)
        // pa se vrati i pošalje zaostale poruke iz memorije, one se pokupe, ne preskoče.
        const doo = Math.min(sada() - cfg.ingest.lagSec, u.poslednja_poruka ?? Infinity);
        const st = (status.uredjaji[u.unit_id] = { naziv: u.naziv, obradjeno_do: od, poruka: 0, greska: null });
        if (doo - od < 30) continue;
        try {
          st.poruka = await obradiOpseg(s, u.unit_id, od, doo, {
            pomeriCheckpoint: true,
            log: (x) => console.log(`[ingest ${u.naziv}]${x}`),
          });
          st.obradjeno_do = doo + 1;
        } catch (e) {
          st.greska = e.message;
          console.error(`[ingest ${u.naziv}] ${e.message}`);
        }
      }
    });
  } catch (e) {
    status.greska = e.message;
    console.error('[ingest]', e.message);
  } finally {
    status.radi = false;
    status.poslednjiKraj = sada();
  }
}

function fmt(u) {
  return new Date(u * 1000).toLocaleString('sr-RS', { timeZone: cfg.tz });
}

module.exports = { obradiOpseg, ciklus, status };
