// Državni praznici u Srbiji (neradni dani za sve), računaju se sami za svaku godinu:
//   Nova godina 1-2.1, Božić 7.1, Sretenje 15-16.2, Vaskrs (Veliki petak - Vaskršnji ponedeljak),
//   Praznik rada 1-2.5, Dan primirja 11.11.
// Ako državni praznik (Nova godina, Sretenje, Praznik rada, Dan primirja) padne u nedelju,
// ne radi se prvi sledeći radni dan (npr. 2027: Praznik rada 2.5. = Vaskrs -> slobodan je 4.5.).
// Verski praznici drugih zajednica (neradni samo za vernike) se ne dodaju automatski -
// mogu ručno u podešavanjima, kao i firmini neradni dani.
const { upit } = require('../db');
const { dodajDane, danUNedelji, opsegDatuma } = require('../time');

const pad = (n) => String(n).padStart(2, '0');

/** Pravoslavni Vaskrs (julijanski računar + 13 dana, važi 1900-2099) -> 'YYYY-MM-DD' */
function pravoslavniVaskrs(y) {
  const a = y % 4;
  const b = y % 7;
  const c = y % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const mesec = Math.floor((d + e + 114) / 31);
  const dan = ((d + e + 114) % 31) + 1;
  return dodajDane(`${y}-${pad(mesec)}-${pad(dan)}`, 13);
}

/** [{ datum, naziv }] za godinu, sortirano */
function drzavniPraznici(y) {
  const v = pravoslavniVaskrs(y);
  const dani = new Map();
  const dodaj = (datum, naziv) => {
    if (!dani.has(datum)) dani.set(datum, naziv);
  };
  const drzavni = [
    [`${y}-01-01`, 'Nova godina'],
    [`${y}-01-02`, 'Nova godina'],
    [`${y}-02-15`, 'Sretenje – Dan državnosti'],
    [`${y}-02-16`, 'Sretenje – Dan državnosti'],
    [`${y}-05-01`, 'Praznik rada'],
    [`${y}-05-02`, 'Praznik rada'],
    [`${y}-11-11`, 'Dan primirja'],
  ];
  for (const [d, n] of drzavni) dodaj(d, n);
  dodaj(`${y}-01-07`, 'Božić');
  dodaj(dodajDane(v, -2), 'Veliki petak');
  dodaj(dodajDane(v, -1), 'Velika subota');
  dodaj(v, 'Vaskrs');
  dodaj(dodajDane(v, 1), 'Vaskršnji ponedeljak');

  // pomeranje sa nedelje na prvi sledeći radni dan
  for (const [d, n] of drzavni) {
    if (danUNedelji(d) !== 7) continue;
    let x = dodajDane(d, 1);
    while (danUNedelji(x) >= 6 || dani.has(x)) x = dodajDane(x, 1);
    dani.set(x, `${n} (prenet sa nedelje)`);
  }
  return [...dani].map(([datum, naziv]) => ({ datum, naziv })).sort((a, b) => a.datum.localeCompare(b.datum));
}

/** Upiše automatske praznike za godine koje još nisu u bazi (ručne izmene ostaju). */
async function osigurajGodine(godine) {
  for (const y of [...new Set(godine)]) {
    const [{ n }] = await upit("SELECT COUNT(*) AS n FROM praznici WHERE izvor = 'auto' AND YEAR(datum) = ?", [y]);
    if (Number(n) > 0) continue;
    const redovi = drzavniPraznici(y).map((p) => [p.datum, p.naziv, 'auto']);
    await upit('INSERT IGNORE INTO praznici (datum, naziv, izvor) VALUES ?', [redovi]);
  }
}

/** Map 'YYYY-MM-DD' -> naziv, samo aktivni, za [od, do] */
async function ucitajPraznike(od, doo) {
  const godine = opsegDatuma(`${od.slice(0, 4)}-01-01`, `${doo.slice(0, 4)}-01-01`)
    .filter((d) => d.endsWith('-01-01'))
    .map((d) => +d.slice(0, 4));
  await osigurajGodine(godine);
  const redovi = await upit(
    "SELECT DATE_FORMAT(datum, '%Y-%m-%d') AS datum, naziv FROM praznici WHERE aktivan = 1 AND datum BETWEEN ? AND ?",
    [od, doo]
  );
  return new Map(redovi.map((r) => [r.datum, r.naziv]));
}

module.exports = { pravoslavniVaskrs, drzavniPraznici, osigurajGodine, ucitajPraznike };
