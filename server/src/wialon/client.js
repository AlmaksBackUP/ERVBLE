// Wialon Remote API klijent.
// - sid ističe posle 5 min neaktivnosti -> keepalive preko /avl_evts na 60 s
// - greška 1 (nevažeća sesija) -> automatski ponovni login tokenom
// - messages sloj je vezan za sesiju, pa se ingest izvršava "ekskluzivno" (jedan po jedan)
const cfg = require('../config');

const OPIS_GRESKE = {
  1: 'nevažeća sesija',
  2: 'nevažeći servis',
  3: 'nevažeći rezultat',
  4: 'nevažeći ulaz',
  5: 'greška pri izvršavanju',
  6: 'nepoznata greška',
  7: 'pristup odbijen',
  8: 'nevažeći korisnik ili token (istekao?)',
  1003: 'samo jedan zahtev odjednom',
  1011: 'IP adresa nije dozvoljena',
};

class WialonGreska extends Error {
  constructor(svc, code, reason) {
    super(`Wialon ${svc}: greška ${code} (${OPIS_GRESKE[code] || 'nepoznato'})${reason ? ' ' + reason : ''}`);
    this.code = code;
    this.svc = svc;
  }
}

async function poziv(svc, params = {}, sid = null, timeoutMs = 180000) {
  const body = new URLSearchParams({ svc, params: JSON.stringify(params) });
  if (sid) body.set('sid', sid);
  const res = await fetch(`${cfg.wialon.host}/wialon/ajax.html`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Wialon ${svc}: HTTP ${res.status}`);
  const json = await res.json();
  if (json && !Array.isArray(json) && typeof json === 'object' && json.error) {
    throw new WialonGreska(svc, json.error, json.reason);
  }
  return json;
}

class Sesija {
  constructor(token, naziv = 'servis') {
    this.token = token;
    this.naziv = naziv;
    this.sid = null;
    this.korisnik = null;
    this.userId = null;
    this.bact = null;
    this.tokenIstice = null; // unix, 0 = neograničen, null = nepoznato
    this._red = Promise.resolve();
    this._keepalive = null;
    this._prijavaU_toku = null;
  }

  async prijava() {
    if (!this.token) throw new Error('WIALON_TOKEN nije podešen u server/.env');
    if (this._prijavaU_toku) return this._prijavaU_toku;
    this._prijavaU_toku = (async () => {
      const r = await poziv('token/login', { token: this.token });
      this.sid = r.eid;
      this.korisnik = r.au;
      this.userId = r.user?.id ?? null;
      this.bact = r.user?.bact ?? null;
      console.log(`[wialon:${this.naziv}] prijavljen kao ${this.korisnik}`);
      this._pokreniKeepalive();
      this.proveriToken().catch((e) => console.warn(`[wialon:${this.naziv}] provera tokena: ${e.message}`));
      return r;
    })();
    try {
      return await this._prijavaU_toku;
    } finally {
      this._prijavaU_toku = null;
    }
  }

  async osiguraj() {
    if (!this.sid) await this.prijava();
    return this;
  }

  _pokreniKeepalive() {
    clearInterval(this._keepalive);
    this._keepalive = setInterval(async () => {
      if (!this.sid) return;
      try {
        const r = await fetch(`${cfg.wialon.host}/avl_evts?sid=${this.sid}`, {
          signal: AbortSignal.timeout(30000),
        });
        const j = await r.json();
        if (j && j.error === 1) {
          console.warn(`[wialon:${this.naziv}] sesija istekla, ponovni login pri sledećem pozivu`);
          this.sid = null;
        }
      } catch (e) {
        console.warn(`[wialon:${this.naziv}] keepalive: ${e.message}`);
      }
    }, 60000);
    this._keepalive.unref?.();
  }

  /** Poziv sa automatskim ponovnim loginom kad sesija istekne. */
  async poziv(svc, params) {
    await this.osiguraj();
    try {
      return await poziv(svc, params, this.sid);
    } catch (e) {
      if (e.code === 1) {
        this.sid = null;
        await this.prijava();
        return poziv(svc, params, this.sid);
      }
      throw e;
    }
  }

  /** Izvrši fn bez preklapanja sa drugim ekskluzivnim poslovima na ovoj sesiji. */
  ekskluzivno(fn) {
    const p = this._red.then(() => fn());
    this._red = p.catch(() => {});
    return p;
  }

  /** Kada servisni token ističe (token/list). Upozorava 7 dana ranije. */
  async proveriToken() {
    if (!this.userId) return;
    const lista = await poziv('token/list', { userId: this.userId }, this.sid);
    const t = (Array.isArray(lista) ? lista : []).find(
      (x) => x.h && (x.h === this.token || this.token.startsWith(x.h))
    );
    if (!t) return;
    this.tokenIstice = t.dur > 0 ? t.at + t.dur : 0;
    if (this.tokenIstice) {
      const dana = (this.tokenIstice - Date.now() / 1000) / 86400;
      const kad = new Date(this.tokenIstice * 1000).toLocaleString('sr-RS', { timeZone: cfg.tz });
      if (dana < 7) console.warn(`[wialon:${this.naziv}] TOKEN ISTIČE ${kad} (za ${dana.toFixed(1)} dana)!`);
      else console.log(`[wialon:${this.naziv}] token važi do ${kad}`);
    } else {
      console.log(`[wialon:${this.naziv}] token je bez roka trajanja`);
    }
  }

  async odjava() {
    clearInterval(this._keepalive);
    if (this.sid) await poziv('core/logout', {}, this.sid).catch(() => {});
    this.sid = null;
  }
}

// jedna servisna sesija za ceo server
const servis = new Sesija(cfg.wialon.token, 'servis');

module.exports = { poziv, Sesija, servis, WialonGreska };
