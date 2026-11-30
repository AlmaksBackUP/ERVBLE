// Izvlačenje RFID/BLE oznaka iz parametara Wialon poruke (m.p).
const cfg = require('../config');

function uRegex(obrazac) {
  const esc = obrazac.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${esc}$`, 'i');
}
const obrasci = cfg.rfid.params.map(uRegex);

/** Svodi oznaku na jedan oblik, isti za poruke i za šifre vozača iz Wialona. */
function normalizuj(v, format = cfg.rfid.format) {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s) return null;
  if (format === 'hex') {
    if (!/^[0-9a-f]+$/i.test(s)) return null;
    s = BigInt('0x' + s).toString();
  } else if (format === 'auto' && /^\d+$/.test(s)) {
    s = s.replace(/^0+(?=\d)/, '');
  }
  if (s === '0' || s.length > 64) return null;
  return s;
}

/** Vraća listu oznaka iz jedne poruke (jedna poruka može nositi više BLE oznaka). */
function izPoruke(m) {
  const p = m && m.p;
  if (!p) return [];
  const out = new Set();
  for (const [k, v] of Object.entries(p)) {
    if (!obrasci.some((r) => r.test(k))) continue;
    for (const deo of String(v).split(/[,;\s]+/)) {
      const r = normalizuj(deo);
      if (r) out.add(r);
    }
  }
  return [...out];
}

module.exports = { izPoruke, normalizuj };
