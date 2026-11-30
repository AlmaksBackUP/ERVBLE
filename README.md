# ERV BLE — evidencija radnog vremena (BLE RFID čitači preko Wialona)

Server čita **poruke** BLE čitača iz Wialona (`messages/load_interval`), izvlači RFID i vreme,
upisuje u bazu bez duplikata i računa prvi dolazak i poslednji odlazak po radniku, po smeni.
Klijent (React/Vite) prikazuje današnje dolaske, pregled za period, radnike i podešavanja.

```
ERVBLE/
├─ server/
│  ├─ src/
│  │  ├─ index.js              start: API + periodično čitanje poruka + servira client/dist
│  │  ├─ config.js             sva podešavanja iz .env
│  │  ├─ db.js                 mysql2 pool
│  │  ├─ time.js               UTC <-> Europe/Belgrade (letnje/zimsko automatski)
│  │  ├─ wialon/client.js      sesija, keepalive (avl_evts), ponovni login, provera roka tokena
│  │  ├─ ingest/ingest.js      čitanje poruka u komadima + checkpoint
│  │  ├─ ingest/rfid.js        izvlačenje RFID-a iz parametara poruke (user_2u_1)
│  │  ├─ ingest/segmenti.js    spajanje javljanja u segmente prisustva
│  │  ├─ ingest/sync.js        uređaji i imena vozača iz Wialona
│  │  ├─ services/obracun.js   pravila radnog dana / smene / auto zatvaranja (čiste funkcije)
│  │  ├─ services/evidencija.js učitavanje iz baze + obračun
│  │  ├─ services/praznici.js  državni praznici RS (računaju se sami)
│  │  └─ routes/               auth.js (Wialon prijava), api.js
│  ├─ scripts/                 db-init, backfill, probe
│  ├─ sql/                     001_schema.sql
│  ├─ test/                    npm test
│  └─ .env                     (ne ide u git) — primer u .env.example
└─ client/
   └─ src/
      ├─ main.jsx, App.jsx     prijava + meni
      ├─ api.js, vreme.js, i18n.js (sr/en), prikaz.jsx (jezik, zona, obaveštenja)
      ├─ pages/                Danas, Pregled, Odsustva, Radnici, Podesavanja
      ├─ components/
      └─ styles/app.css        jedini CSS
```

## Pokretanje lokalno

```bash
cd server
npm install
npm run db:init          # tabele u almaks_erv_bla
npm run db:reset -- --da # ILI: obriši sve tabele (i stare rfid_*) i napravi iznova
npm run backfill -- --od 2026-03-01 --do 2026-09-30
npm test                 # testovi obračuna
npm run dev              # API na :3001

cd ../client
npm install
npm run dev              # http://localhost:5173  (/api ide na :3001)
```

Lokalno je `AUTH_DISABLED=true` (bez prijave).

## RFID u porukama

BLE čitač (FLEX3.0) šalje oko jedne poruke u sekundi; šifra taga je u `user_2u_1`
(0 = nijedan tag u toj poruci). To je podrazumevano (`RFID_PARAMS=user_2u_1`).
Provera parametara uređaja:

```bash
npm run probe                                             # lista uređaja i poslednja poruka
npm run probe -- --uredjaj 28977914 --od "2026-05-04 08:00" --sati 1
```

## Istorija (backfill)

```bash
npm run backfill -- --od 2026-01-01 --do 2026-06-30
npm run backfill -- --od 2026-05-01 --do 2026-05-31 --uredjaj 28977914
```

Može da se ponavlja — upis je idempotentan. Živi rad (svakih `INGEST_INTERVAL_MIN`) nastavlja od
checkpointa u `ingest_stanje`; kad checkpointa nema, kreće od `INGEST_START` ili od danas.

## Kako radi čitanje (limit poruka)

1. Za svaki aktivan uređaj uzima se opseg od checkpointa do sada (minus 2 min).
2. Komad (do 24h) se učita sa `loadCount: 0` — Wialon vrati samo broj poruka.
3. Ako je poruka više od `INGEST_MAX_PORUKA` (20.000), komad se deli na pola (24h → 12h → 6h → 3h…),
   do najmanje `INGEST_MIN_OPSEG_MIN`. Isto i kad Wialon vrati grešku za veliki komad.
4. Poruke se čitaju po 5.000 (`get_messages`), pa `unload`.
5. Posle svakog komada checkpoint se pomera — prekid ne gubi podatke.
6. Upis: javljanja istog RFID-a na razmaku do `SEGMENT_PAUZA_SEC` (10 min) spajaju se u jedan
   **segment** (od–do). Radnik koji je ceo dan na poslu = 1–3 reda dnevno.
   Stari `rfid_log` (1,9 mil. redova za 2 meseca) bi bio ~6.300 segmenata.
   Ponovno čitanje istog perioda spaja se sa postojećim segmentima — nema duplikata.

Pošto je baza mala, brisanje starih podataka nije potrebno; ako zatreba, `RETENCIJA_DANA`.
Obrisani period se posle ne može videti u pregledu (osim ponovnim backfill-om dok ga Wialon čuva).

## Pravila obračuna

- **Radni dan** je period u kome se traže dolazak i odlazak za jedan datum; računa se sam:
  - smena koja ne prelazi ponoć (08–16, 14–22) → ceo kalendarski dan 00:00–23:59:59
  - smena preko ponoći (22–10) → od sredine pauze pre smene: 16:00 → 16:00 sledećeg dana,
    pa noćna smena ostaje u jednom redu
- **Dolazak** = prvo javljanje u radnom danu, **odlazak** = poslednje.
- **Samo dolazak** (boravak < `MIN_BORAVAK_SEC`) → odlazak = **zatvaranje** smene
  (prazno = kraj radnog dana, 23:59:59), označeno kao automatsko (*).
- **Tag ostao u firmi** = tag prisutan u ponoć / na granici radnog dana → ljubičasta oznaka,
  vremena tog dana se ne računaju u zbirove.
- **Prisutan** = poslednje javljanje mlađe od `PRISUTAN_SEC` (15 min).
- **Kasni** = dolazak posle početka + tolerancije. Bez javljanja u radni dan = „nije došao”.
- Kašnjenje, odstupanje i ukupno su u celim minutima (sekunde se odbacuju).
- Smena radnika: pojedinačna > smena grupe > podrazumevana. Radnici koji rade subotom
  dobijaju smenu (ili grupu) sa označenom subotom.
- U bazi je sve UTC. Smene se računaju po `APP_TZ` (Europe/Belgrade, +1/+2 automatski);
  prikaz vremena može da se prebaci na drugu zonu u zaglavlju aplikacije, kao i jezik (sr/en).

## Odsustva, praznici, čitači, uloge

- **Odsustva** (strana Odsustva): službeni put i bolovanje za radnika od–do, sa napomenom
  (gde, prevoz…). Ti dani su „Službeni put” / „Bolovanje” umesto „Nije došao”; ako je radnik ipak
  došao, dan se računa normalno, a odsustvo piše u napomeni. Godišnji odmor (Excel od HR-a) — kasnije.
- **Državni praznici** se računaju sami za svaku godinu (Vaskrs, pomeranje sa nedelje na prvi radni
  dan, npr. 2027: 4.5.). U Podešavanjima: dodavanje firminih neradnih dana, isključivanje praznika i
  opcija „praznici su neradni dani” — isključi je ako firma radi praznicima (praznik je tada samo
  u napomeni).
- **Čitači**: čitač šalje poruku ~1/s i kada nema tagova, pa „nema poruka” znači da čitač ne radi
  (a ne da ljudi nisu tu). Upozorenje (traka na vrhu) posle `UREDJAJ_TISINA_MIN`; baterija iz
  `pwr_int` (V → ~%), upozorenje ispod `BATERIJA_UPOZORENJE_V`.
- **Uloge**: `ADMINI=korisnik1,korisnik2` (Wialon korisnici) mogu da menjaju; ostali korisnici
  istog Wialon naloga samo gledaju i izvoze (CSV / štampa-PDF). Prazno = svi menjaju.
  Kolegi koji treba samo da gleda napravi se Wialon pod-korisnik; ko nema Wialon nalog dobija CSV/PDF.

`npm run db:init` dodaje nove tabele i kolone bez brisanja postojećih podataka.

## Prijava i Wialon „Apps”

Kao stara aplikacija: korisnik ide na
`https://hosting.wialon.com/login.html?client_id=ervble&...&redirect_uri=<APP_URL>`,
Wialon vrati `?access_token=...&user_name=...`, server proveri token kod Wialona i pusti samo
korisnike istog naloga kao servisni token (ili `DOZVOLJENI_KORISNICI`). Podržani su i `sid`/`authHash`
parametri kad se aplikacija otvori iz Wialon Apps menija.

U Wialonu se aplikacija registruje kao link (Apps → URL aplikacije). Wialon ne hostuje kod —
Node aplikacija radi na našem serveru (npr. VPS gde je apps.almaks.rs), iza nginx/Apache proxy-ja.

## Produkcija

Detaljno uputstvo (domen ervbl.almaks.rs, VPS, nginx, Wialon, ažuriranje): dokument
„ERVBLE – postavljanje na server”. Fajlovi: `deploy/` (pm2, nginx, `deploy.sh`, `backup.sh`).
Ažuriranje na serveru: `bash deploy/deploy.sh`.

```bash
cd client && npm run build        # pravi client/dist; server ga sam servira
cd ../server && npm start         # ili pm2 start src/index.js --name ervble
```

U `.env` na serveru: `AUTH_DISABLED=false`, novi `SESSION_SECRET`, `APP_URL=https://<adresa>/`,
servisni token bez roka trajanja. Ako ide na podputanju (npr. `/ervble/`), build sa `VITE_BASE=/ervble/`.

## Token

- `sid` ističe posle 5 min neaktivnosti → server na 60 s šalje `avl_evts` i sam se ponovo
  prijavljuje tokenom kad dobije grešku 1.
- Sam token ima rok trajanja. Pri startu se proverava (`token/list`) i u logu i u zaglavlju aplikacije
  (tačka) se upozorava 7 dana pre isteka. Najbolje je napraviti servisni token bez roka.
