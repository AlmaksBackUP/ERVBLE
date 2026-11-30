// Učitavanje istorije iz Wialona za period (ne pomera checkpoint živog rada).
//   node scripts/backfill.js --od 2026-01-01 --do 2026-03-31
//   node scripts/backfill.js --od 2026-05-01 --do 2026-05-31 --uredjaj 28977914
// Može da se ponavlja: upis je idempotentan.
process.env.AUTH_DISABLED ??= 'true';
const { Sesija } = require('../src/wialon/client');
const cfg = require('../src/config');
const { upit, pool } = require('../src/db');
const { obradiOpseg } = require('../src/ingest/ingest');
const { sinhronizujUredjaje, sinhronizujRadnike } = require('../src/ingest/sync');
const { lokalnoUUnix, dodajDane, jeDatum, sada } = require('../src/time');

const arg = (k) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

(async () => {
  const od = arg('od');
  const doo = arg('do') || od;
  if (!jeDatum(od) || !jeDatum(doo)) throw new Error('Upotreba: node scripts/backfill.js --od YYYY-MM-DD --do YYYY-MM-DD [--uredjaj ID]');

  const s = new Sesija(cfg.wialon.token, 'backfill');
  await s.prijava();
  await sinhronizujUredjaje(s);
  await sinhronizujRadnike(s);

  const uredjaji = arg('uredjaj')
    ? await upit('SELECT unit_id, naziv FROM uredjaji WHERE unit_id = ?', [+arg('uredjaj')])
    : await upit('SELECT unit_id, naziv FROM uredjaji WHERE aktivan = 1');
  if (!uredjaji.length) throw new Error('Nema uređaja (proveri tabelu uredjaji / --uredjaj)');

  const a = lokalnoUUnix(od);
  const b = Math.min(lokalnoUUnix(dodajDane(doo, 1)) - 1, sada());
  for (const u of uredjaji) {
    console.log(`== ${u.naziv} (${u.unit_id}) ${od} .. ${doo}`);
    const t = Date.now();
    const n = await obradiOpseg(s, u.unit_id, a, b, { log: (x) => console.log(x) });
    console.log(`== ukupno ${n} poruka za ${((Date.now() - t) / 1000).toFixed(0)} s`);
  }
  await s.odjava();
  await pool.end();
})().catch(async (e) => {
  console.error('GREŠKA:', e.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
