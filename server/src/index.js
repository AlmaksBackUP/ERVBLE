// ERV BLE server: API + periodično čitanje poruka iz Wialona + (u produkciji) klijent iz client/dist
const path = require('path');
const fs = require('fs');
const https = require('https');
const express = require('express');
const cfg = require('./config');
const { router: authRouter, zahtevajPrijavu } = require('./routes/auth');
const apiRouter = require('./routes/api');
const { servis } = require('./wialon/client');
const { upit } = require('./db');
const ingest = require('./ingest/ingest');
const { sinhronizujUredjaje, sinhronizujRadnike, osveziStanjeUredjaja } = require('./ingest/sync');

const app = express();
app.use(express.json());
app.use('/api', authRouter);
app.use('/api', zahtevajPrijavu, apiRouter);
app.use('/api', (req, res) => res.status(404).json({ error: 'Nepoznata ruta' }));

// produkcija: posle `npm run build` u client/, server servira i klijenta
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

if (cfg.https.cert && cfg.https.key) {
  // sertifikat se čita ponovo svakih 12h (acme.sh ga obnavlja), bez restarta
  const tls = () => ({ cert: fs.readFileSync(cfg.https.cert), key: fs.readFileSync(cfg.https.key) });
  const srv = https.createServer(tls(), app).listen(cfg.port, cfg.host, () =>
    console.log(`ERV na https://${cfg.host}:${cfg.port}`)
  );
  setInterval(() => {
    try {
      srv.setSecureContext(tls());
    } catch (e) {
      console.error('[https] sertifikat:', e.message);
    }
  }, 12 * 3600 * 1000).unref();
} else {
  app.listen(cfg.port, cfg.host, () => console.log(`ERV na http://${cfg.host}:${cfg.port}`));
}

async function sinhronizacija() {
  try {
    if (cfg.prisustvo.retencijaDana > 0) {
      const r = await upit('DELETE FROM segmenti WHERE kraj < UNIX_TIMESTAMP() - ? * 86400', [cfg.prisustvo.retencijaDana]);
      if (r.affectedRows) console.log(`[retencija] obrisano ${r.affectedRows} segmenata starijih od ${cfg.prisustvo.retencijaDana} dana`);
    }
    const u = await servis.ekskluzivno(() => sinhronizujUredjaje(servis));
    const r = await servis.ekskluzivno(() => sinhronizujRadnike(servis));
    console.log(`[sync] uređaja: ${u}, radnika iz Wialona: ${r}`);
  } catch (e) {
    console.error('[sync]', e.message);
  }
}

(async () => {
  if (!cfg.ingest.enabled) {
    console.log('[ingest] isključen (INGEST_ENABLED=false)');
    return;
  }
  const krug = async () => {
    await servis.ekskluzivno(() => osveziStanjeUredjaja(servis)).catch((e) => console.error('[stanje]', e.message));
    await ingest.ciklus(servis);
  };
  await sinhronizacija();
  await krug();
  setInterval(krug, cfg.ingest.intervalMin * 60 * 1000);
  setInterval(sinhronizacija, 6 * 3600 * 1000);
})();
