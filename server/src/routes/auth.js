// Prijava preko Wialona, kao stara aplikacija:
// Wialon login.html -> redirect na APP_URL sa ?access_token=...&user_name=...
// (ili ?sid=...&user=... / ?authHash=... kad se otvori iz Wialon "Apps" menija).
// Server proveri korisnika kod Wialona i vrati potpisan token koji klijent šalje u
// Authorization zaglavlju (radi i kad je aplikacija u iframe-u unutar Wialona).
const crypto = require('crypto');
const express = require('express');
const cfg = require('../config');
const { poziv, servis } = require('../wialon/client');

const router = express.Router();

function potpisi(obj) {
  const data = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const sig = crypto.createHmac('sha256', cfg.auth.secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function proveri(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const ocekivano = crypto.createHmac('sha256', cfg.auth.secret).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(ocekivano);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const obj = JSON.parse(Buffer.from(data, 'base64url').toString());
    return obj.exp > Date.now() / 1000 ? obj : null;
  } catch {
    return null;
  }
}

/** admin = sme da menja; pregled = samo gleda i izvozi. ADMINI prazno -> svi su admin. */
function ulogaZa(korisnik) {
  if (cfg.auth.disabled || !cfg.auth.admini.length) return 'admin';
  return cfg.auth.admini.includes(korisnik) ? 'admin' : 'pregled';
}

function samoAdmin(req, res, next) {
  if (req.korisnik?.uloga === 'admin') return next();
  res.status(403).json({ error: 'Samo pregled: nemate pravo izmene' });
}

function zahtevajPrijavu(req, res, next) {
  if (cfg.auth.disabled) {
    req.korisnik = { korisnik: 'lokalno', uloga: 'admin' };
    return next();
  }
  const h = req.headers.authorization || '';
  const k = proveri(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!k) return res.status(401).json({ error: 'Niste prijavljeni' });
  req.korisnik = { ...k, uloga: ulogaZa(k.korisnik) };
  next();
}

router.get('/auth/config', (req, res) => {
  const q = new URLSearchParams({
    client_id: cfg.wialon.clientId,
    access_type: '0x100',
    activation_time: '0',
    duration: '3600',
    flags: '1',
    redirect_uri: cfg.auth.appUrl,
  });
  res.json({ authDisabled: cfg.auth.disabled, tz: cfg.tz, loginUrl: `${cfg.wialon.loginUrl}?${q}` });
});

router.post('/auth/wialon', async (req, res) => {
  if (cfg.auth.disabled) return res.json({ token: null, korisnik: 'lokalno' });
  const { access_token, sid, authHash, user } = req.body || {};
  try {
    let r;
    const operateAs = user ? { operateAs: user } : {};
    if (access_token) r = await poziv('token/login', { token: access_token }); // user_name je isti korisnik, operateAs ne treba
    else if (authHash) r = await poziv('core/use_auth_hash', { authHash, ...operateAs });
    else if (sid) r = await poziv('core/duplicate', { ...operateAs, continueCurrentSession: true }, sid);
    else return res.status(400).json({ error: 'Nedostaje access_token, sid ili authHash' });

    const korisnik = r.au || r.user?.nm;
    const bact = r.user?.bact;
    poziv('core/logout', {}, r.eid).catch(() => {});

    // ko sme: lista iz .env, a ako je nema - korisnici istog Wialon naloga kao servisni token
    let dozvoljen;
    if (cfg.auth.dozvoljeni.length) dozvoljen = cfg.auth.dozvoljeni.includes(korisnik);
    else {
      await servis.osiguraj();
      dozvoljen = bact && bact === servis.bact;
    }
    if (!dozvoljen) {
      console.warn(`[auth] odbijen ${korisnik} (bact ${bact}, servis ${servis.bact})`);
      return res.status(403).json({ error: `Korisnik ${korisnik} nema pristup` });
    }

    const exp = Math.floor(Date.now() / 1000) + cfg.auth.trajanjeH * 3600;
    res.json({ token: potpisi({ korisnik, bact, exp }), korisnik });
  } catch (e) {
    console.warn(`[auth] Wialon prijava nije uspela: ${e.message}`);
    res.status(401).json({ error: `Wialon prijava nije uspela: ${e.message}` });
  }
});

router.get('/me', zahtevajPrijavu, (req, res) => res.json({ korisnik: req.korisnik.korisnik, uloga: req.korisnik.uloga }));

module.exports = { router, zahtevajPrijavu, samoAdmin };
