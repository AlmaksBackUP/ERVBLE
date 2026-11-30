// Sva podešavanja na jednom mestu. Vrednosti dolaze iz server/.env
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const str = (k, d = '') => {
  const v = process.env[k];
  return v === undefined || v === '' ? d : String(v).replace(/^['"]|['"]$/g, '');
};
const num = (k, d) => {
  const v = str(k, '');
  return v === '' ? d : Number(v);
};
const bool = (k, d) => {
  const v = str(k, '');
  return v === '' ? d : /^(1|true|da|yes)$/i.test(v);
};
const lista = (k, d = '') =>
  str(k, d)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const config = {
  port: num('PORT', 3001),
  host: str('HOST', '0.0.0.0'),
  // HTTPS direktno u Node-u (kad ispred nema nginx-a): putanje do PEM fajlova
  https: { cert: str('HTTPS_CERT'), key: str('HTTPS_KEY') },
  // vremenska zona firme: u njoj se računaju smene i granice dana (prikaz može biti u drugoj)
  tz: str('APP_TZ', 'Europe/Belgrade'),

  db: {
    host: str('DB_HOST', 'localhost'),
    port: num('DB_PORT', 3306),
    user: str('DB_USER', 'root'),
    password: str('DB_PASSWORD', ''),
    database: str('DB_NAME', 'almaks_erv_bla'),
  },

  wialon: {
    host: str('WIALON_HOST', 'https://hst-api.wialon.com'),
    // servisni token (dugotrajan) kojim server čita poruke; TOKEN je stari naziv
    token: str('WIALON_TOKEN', str('TOKEN')),
    loginUrl: str('WIALON_LOGIN_URL', 'https://hosting.wialon.com/login.html'),
    clientId: str('WIALON_CLIENT_ID', 'ervble'),
    unitMask: str('WIALON_UNIT_MASK', '*'),
  },

  ingest: {
    enabled: bool('INGEST_ENABLED', true),
    intervalMin: num('INGEST_INTERVAL_MIN', 5),
    start: str('INGEST_START', ''), // 'YYYY-MM-DD' ako nema checkpointa; prazno = danas
    maxPoruka: num('INGEST_MAX_PORUKA', 20000), // više od ovoga u jednom komadu -> deli na pola
    maxOpsegH: num('INGEST_MAX_OPSEG_H', 24), // najveći komad koji se pokušava odjednom
    minOpsegMin: num('INGEST_MIN_OPSEG_MIN', 5), // ispod ovoga se više ne deli
    lagSec: num('INGEST_LAG_SEC', 120), // ne čitaj poslednja 2 min (poruke kasne)
    stranica: num('INGEST_STRANICA', 5000),
    noviUredjajiAktivni: bool('NOVI_UREDJAJI_AKTIVNI', true),
  },

  rfid: {
    // nazivi parametara poruke u kojima je RFID/BLE ID; podržan * (npr. ble_id_*)
    params: lista('RFID_PARAMS', 'user_2u_1'),
    format: str('RFID_FORMAT', 'auto'), // auto | hex | raw
  },

  prisustvo: {
    // javljanja sa razmakom manjim od ovoga spajaju se u jedan segment (prisutan bez prekida)
    pauzaSec: num('SEGMENT_PAUZA_SEC', 600),
    prisutanSec: num('PRISUTAN_SEC', 900), // poslednje javljanje mlađe od ovoga = "prisutan"
    minBoravakSec: num('MIN_BORAVAK_SEC', 300), // kraće od ovoga = samo dolazak -> auto zatvaranje
    // prisustvo ovoliko blizu početka/kraja radnog dana (npr. ponoći) = tag ostavljen u firmi
    tagGranicaSec: num('TAG_GRANICA_SEC', 300),
    retencijaDana: num('RETENCIJA_DANA', 0), // 0 = ništa se ne briše
  },

  uredjaji: {
    // čitač koji ne pošalje nijednu poruku ovoliko minuta = ne radi (čitač šalje i kad nema tagova)
    tisinaMin: num('UREDJAJ_TISINA_MIN', 30),
    baterijaParam: str('BATERIJA_PARAM', 'pwr_int'),
    baterijaUpozorenjeV: num('BATERIJA_UPOZORENJE_V', 3.6),
    baterijaPunaV: num('BATERIJA_PUNA_V', 4.2),
    baterijaPraznaV: num('BATERIJA_PRAZNA_V', 3.4),
  },

  auth: {
    disabled: bool('AUTH_DISABLED', false),
    secret: str('SESSION_SECRET', ''),
    appUrl: str('APP_URL', 'http://localhost:5173/'),
    dozvoljeni: lista('DOZVOLJENI_KORISNICI'),
    // Wialon korisnici koji smeju da menjaju (smene, radnike, odsustva...); prazno = svi
    admini: lista('ADMINI'),
    trajanjeH: num('SESIJA_TRAJANJE_H', 12),
  },
};

if (!config.auth.disabled && !config.auth.secret) {
  throw new Error('SESSION_SECRET nije podešen u server/.env (ili postavi AUTH_DISABLED=true za lokalni rad)');
}

module.exports = config;
