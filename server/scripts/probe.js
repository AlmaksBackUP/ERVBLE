// Pokazuje koji parametri postoje u porukama uređaja, da se odredi RFID_PARAMS.
//   node scripts/probe.js                                   -> lista uređaja
//   node scripts/probe.js --uredjaj 28977914 --od "2025-10-01 08:00" --sati 1
process.env.AUTH_DISABLED ??= 'true';
const cfg = require('../src/config');
const { Sesija } = require('../src/wialon/client');
const { lokalnoUUnix } = require('../src/time');
const { izPoruke } = require('../src/ingest/rfid');

const arg = (k) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

(async () => {
  const s = new Sesija(cfg.wialon.token, 'probe');
  await s.prijava();
  const unit = arg('uredjaj');
  if (!unit) {
    const r = await s.poziv('core/search_items', {
      spec: { itemsType: 'avl_unit', propName: 'sys_name', propValueMask: '*', sortType: 'sys_name' },
      force: 1, flags: 1 | 0x400, from: 0, to: 0,
    });
    for (const u of r.items || []) {
      const lm = u.lmsg?.t ? new Date(u.lmsg.t * 1000).toLocaleString('sr-RS', { timeZone: cfg.tz }) : '-';
      console.log(`${u.id}\t${u.nm}\tposlednja poruka: ${lm}`);
    }
    return s.odjava();
  }
  const [d, v = '08:00'] = (arg('od') || '').split(' ');
  if (!d) throw new Error('Navedi --od "YYYY-MM-DD HH:MM"');
  const od = lokalnoUUnix(d, v);
  const doo = od + Number(arg('sati') || 1) * 3600;
  const r = await s.poziv('messages/load_interval', {
    itemId: +unit, timeFrom: od, timeTo: doo, flags: 0, flagsMask: 0xff00, loadCount: 0,
  });
  const ukupno = r.totalCount ?? r.count ?? 0;
  console.log(`Poruka u intervalu: ${ukupno}`);
  if (!ukupno) return s.odjava();
  const poruke = await s.poziv('messages/get_messages', { indexFrom: 0, indexTo: Math.min(ukupno, 300) - 1 });
  await s.poziv('messages/unload', {});

  const kljucevi = new Map();
  for (const m of poruke) {
    for (const [k, val] of Object.entries(m.p || {})) {
      const e = kljucevi.get(k) || { broj: 0, primeri: new Set() };
      e.broj++;
      if (e.primeri.size < 6) e.primeri.add(String(val));
      kljucevi.set(k, e);
    }
  }
  console.log('\nParametri (naziv: broj poruka | primeri vrednosti):');
  for (const [k, e] of [...kljucevi].sort((a, b) => b[1].broj - a[1].broj)) {
    console.log(`  ${k}: ${e.broj} | ${[...e.primeri].join(', ')}`);
  }
  console.log(`\nSa RFID_PARAMS=${cfg.rfid.params.join(',')} prepoznato:`,
    [...new Set(poruke.flatMap(izPoruke))].slice(0, 30).join(', ') || '(ništa)');
  console.log('\nPrve 3 poruke:\n' + JSON.stringify(poruke.slice(0, 3), null, 2));
  await s.odjava();
})().catch((e) => {
  console.error('GREŠKA:', e.message);
  process.exit(1);
});
