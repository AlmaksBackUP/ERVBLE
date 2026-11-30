process.env.AUTH_DISABLED = 'true';
process.env.RFID_PARAMS = 'user_2u_1,ble_id_*';
const test = require('node:test');
const assert = require('node:assert');
const { lokalnoUUnix, unixUDatum, danUNedelji } = require('../src/time');
const { prozor, radniDanZa, izracunaj, opisRadnogDana } = require('../src/services/obracun');
const { izPoruke, normalizuj } = require('../src/ingest/rfid');
const { spoji, Skupljac } = require('../src/ingest/segmenti');

const prva = { id: 1, naziv: 'Prva', pocetak: '08:00:00', kraj: '16:00:00', zatvaranje: null, tolerancija_min: 5, radni_dani: '1,2,3,4,5' };
const treca = { id: 3, naziv: 'Treća', pocetak: '22:00:00', kraj: '10:00:00', zatvaranje: '12:00:00', tolerancija_min: 5, radni_dani: '1,2,3,4,5,6,7' };
const L = lokalnoUUnix;
const OPC = { pauzaSec: 600, prisutanSec: 900, minBoravakSec: 300, tagGranicaSec: 300 };

test('letnje/zimsko vreme', () => {
  assert.strictEqual(L('2025-07-01', '08:00'), Date.UTC(2025, 6, 1, 6, 0) / 1000); // +2
  assert.strictEqual(L('2025-12-01', '08:00'), Date.UTC(2025, 11, 1, 7, 0) / 1000); // +1
  assert.strictEqual(unixUDatum(Date.UTC(2025, 6, 1, 22, 30) / 1000), '2025-07-02');
  assert.strictEqual(danUNedelji('2026-11-23'), 1);
});

test('radni dan: dnevna smena = kalendarski dan, noćna od sredine pauze', () => {
  const p = prozor('2026-03-10', prva);
  assert.strictEqual(p.start, L('2026-03-10', '00:00'));
  assert.strictEqual(p.kraj, L('2026-03-11', '00:00'));
  assert.strictEqual(p.zatvaranje, L('2026-03-10', '23:59:59'));
  const n = prozor('2026-03-10', treca);
  assert.strictEqual(n.start, L('2026-03-10', '16:00'));
  assert.strictEqual(n.kraj, L('2026-03-11', '16:00'));
  assert.strictEqual(n.zatvaranje, L('2026-03-11', '12:00'));
  assert.deepStrictEqual(opisRadnogDana(prva), { pocinje: '00:00', dan: 0 });
  assert.deepStrictEqual(opisRadnogDana(treca), { pocinje: '16:00', dan: 0 });
  assert.strictEqual(radniDanZa(L('2026-03-11', '09:00'), treca), '2026-03-10');
  assert.strictEqual(radniDanZa(L('2026-03-11', '17:00'), treca), '2026-03-11');
  assert.strictEqual(radniDanZa(L('2026-03-11', '02:00'), prva), '2026-03-11');
});

const red = (smena, datum, seg, sada) =>
  izracunaj([{ radnik: { rfid: '7', ime: 'X' }, smena, datum }], new Map([['7', seg]]), sada, OPC)[0];

test('kašnjenje i prekovremeno na cele minute (bez "+0:01" zbog sekundi)', () => {
  const r = red(prva, '2026-03-10', [[L('2026-03-10', '08:00:40'), L('2026-03-10', '16:00:50')]], L('2026-03-12', '00:00'));
  assert.strictEqual(r.status, 'na_vreme');
  assert.strictEqual(r.kasnjenje, 0);
  assert.strictEqual(r.odstupanje_odlaska, 0);
  assert.strictEqual(r.ukupno, 8 * 3600);
  const k = red(prva, '2026-03-10', [[L('2026-03-10', '08:12'), L('2026-03-10', '16:31')]], L('2026-03-12', '00:00'));
  assert.strictEqual(k.status, 'kasni');
  assert.strictEqual(k.kasnjenje, 12 * 60);
  assert.strictEqual(k.odstupanje_odlaska, 31 * 60);
});

test('samo dolazak -> zatvaranje u 23:59:59', () => {
  const s = [[L('2026-03-10', '07:55'), L('2026-03-10', '07:56')]];
  const r = red(prva, '2026-03-10', s, L('2026-03-11', '01:00'));
  assert.strictEqual(r.odlazak_tip, 'auto');
  assert.strictEqual(r.odlazak, L('2026-03-10', '23:59:59'));
  assert.strictEqual(red(prva, '2026-03-10', s, L('2026-03-10', '12:00')).odlazak_tip, 'nepotpuno');
});

test('treća smena preko ponoći je jedan red', () => {
  const s = [[L('2026-03-10', '21:50'), L('2026-03-11', '10:05')]];
  const r = red(treca, '2026-03-10', s, L('2026-03-12', '00:00'));
  assert.strictEqual(r.dolazak, L('2026-03-10', '21:50'));
  assert.strictEqual(r.odlazak, L('2026-03-11', '10:05'));
  assert.strictEqual(r.tag_ostao, false);
});

test('tag ostao u firmi (prisutan u ponoć)', () => {
  const s = [[L('2026-03-09', '07:58'), L('2026-03-11', '09:00')]];
  const r = red(prva, '2026-03-10', s, L('2026-03-12', '00:00'));
  assert.strictEqual(r.status, 'tag_ostao');
  assert.strictEqual(r.dolazak, L('2026-03-10', '00:00'));
  const juce = red(prva, '2026-03-09', s, L('2026-03-12', '00:00'));
  assert.strictEqual(juce.status, 'tag_ostao'); // došao 7:58 ali nije otišao do ponoći
  assert.strictEqual(juce.dolazak, L('2026-03-09', '07:58'));
});

test('prisutan, izostanak, slobodan, čeka', () => {
  const s = [[L('2026-03-10', '07:50'), L('2026-03-10', '11:55')]];
  assert.strictEqual(red(prva, '2026-03-10', s, L('2026-03-10', '12:00')).odlazak_tip, 'prisutan');
  assert.strictEqual(red(prva, '2026-03-10', [], L('2026-03-10', '12:00')).status, 'izostanak');
  assert.strictEqual(red(prva, '2026-03-14', [], L('2026-03-15', '12:00')).status, 'slobodan');
  assert.strictEqual(red(prva, '2026-03-10', [], L('2026-03-10', '07:00')).status, 'ceka');
});

test('segmenti: spajanje i skupljač', () => {
  assert.deepStrictEqual(spoji([[100, 200], [700, 800], [2000, 2100], [150, 180]], 600), [[100, 800], [2000, 2100]]);
  const sk = new Skupljac(600);
  for (const t of [0, 30, 60, 700, 2000, 2010]) sk.dodaj('5', t);
  assert.deepStrictEqual(sk.mapa.get('5'), [[0, 60], [700, 700], [2000, 2010]]);
});

test('RFID iz poruke (user_2u_1, 0 = nema taga)', () => {
  assert.deepStrictEqual(izPoruke({ t: 1, p: { user_2u_1: 37, user_4u_1: 61928395 } }), ['37']);
  assert.deepStrictEqual(izPoruke({ t: 1, p: { user_2u_1: 0 } }), []);
  assert.deepStrictEqual(izPoruke({ t: 1, p: { ble_id_1: '12', ble_id_2: '13' } }).sort(), ['12', '13']);
  assert.strictEqual(normalizuj('1B', 'hex'), '27');
});

const { drzavniPraznici, pravoslavniVaskrs } = require('../src/services/praznici');

test('državni praznici (paragraf.rs 2027: Praznik rada 2.5. = Vaskrs -> slobodan 4.5.)', () => {
  assert.strictEqual(pravoslavniVaskrs(2026), '2026-04-12');
  assert.strictEqual(pravoslavniVaskrs(2027), '2027-05-02');
  const d27 = drzavniPraznici(2027).map((p) => p.datum);
  for (const d of ['2027-01-01', '2027-01-02', '2027-01-07', '2027-02-15', '2027-02-16', '2027-04-30', '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-11-11']) {
    assert.ok(d27.includes(d), d);
  }
  assert.ok(drzavniPraznici(2026).map((p) => p.datum).includes('2026-02-17')); // Sretenje 15.2. nedelja
});

test('praznik i odsustvo u obračunu', () => {
  const st = (datum, extra) => ({ radnik: { rfid: '7' }, smena: prva, datum, ...extra });
  const sada = L('2026-05-10', '00:00');
  const o = { ...OPC, praznikNeradan: true };
  const [pr, put, bol, dosao] = izracunaj(
    [
      st('2026-05-01', { praznik: 'Praznik rada' }),
      st('2026-05-04', { odsustvo: { id: 1, vrsta: 'sluzbeni_put', napomena: 'Niš, službeni auto' } }),
      st('2026-05-05', { odsustvo: { id: 2, vrsta: 'bolovanje', napomena: null } }),
      st('2026-05-06', { odsustvo: { id: 1, vrsta: 'sluzbeni_put', napomena: null } }),
    ],
    new Map([['7', [[L('2026-05-06', '08:00'), L('2026-05-06', '16:00')]]]]),
    sada,
    o
  );
  assert.strictEqual(pr.status, 'praznik');
  assert.strictEqual(pr.radni_dan, false);
  assert.strictEqual(put.status, 'sluzbeni_put');
  assert.strictEqual(put.odsustvo.napomena, 'Niš, službeni auto');
  assert.strictEqual(bol.status, 'bolovanje');
  assert.strictEqual(dosao.status, 'na_vreme'); // došao iako je upisan put -> normalno, put u napomeni
  const radi = izracunaj([st('2026-05-01', { praznik: 'Praznik rada' })], new Map(), sada, { ...OPC, praznikNeradan: false })[0];
  assert.strictEqual(radi.status, 'izostanak'); // firma radi praznikom
  assert.strictEqual(radi.praznik, 'Praznik rada');
});
