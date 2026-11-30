// Formatiranje vremena za izabranu vremensku zonu i jezik.
// Server šalje unix (UTC) i datume radnog dana ('YYYY-MM-DD') po zoni firme.

const kes = new Map();
function fmt(lokal, opcije) {
  const k = lokal + JSON.stringify(opcije);
  if (!kes.has(k)) kes.set(k, new Intl.DateTimeFormat(lokal, opcije));
  return kes.get(k);
}

export function dodajDane(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function danUNedelji(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function brojNedelje(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 4 - (dt.getUTCDay() || 7));
  const pocetak = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt - pocetak) / 86400000 + 1) / 7);
}

/** sekunde -> [+-]H:MM (sekunde se odbacuju) */
export function trajanje(sec, saZnakom = false) {
  if (sec == null) return '';
  const znak = sec < 0 ? '-' : saZnakom && sec > 0 ? '+' : '';
  const m = Math.floor(Math.abs(sec) / 60);
  return `${znak}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Skup funkcija za zonu tz i jezik (lokal npr. 'sr-Latn-RS'). */
export function formateri(tz, lokal) {
  const fVreme = fmt('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fIso = fmt('en-CA', { timeZone: tz });
  const fDatumVreme = fmt(lokal, {
    timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const fDan = fmt(lokal, { weekday: 'short', timeZone: 'UTC' });
  const fMesec = fmt(lokal, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const fKratko = fmt(lokal, { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  const izIso = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  };

  const isoDatum = (unix) => fIso.format(unix * 1000);

  return {
    tz,
    isoDatum,
    /** HH:MM; ako pada na drugi kalendarski dan od datuma radnog dana dodaje (+1)/(-1) */
    vreme(unix, datum) {
      if (unix == null) return '';
      const s = fVreme.format(unix * 1000);
      if (!datum) return s;
      const d = isoDatum(unix);
      if (d === datum) return s;
      return `${s} (${d > datum ? '+1' : '-1'})`;
    },
    /** minuti od ponoći u izabranoj zoni (za sortiranje po vremenu dolaska) */
    minutUDanu(unix) {
      if (unix == null) return null;
      const [h, m] = fVreme.format(unix * 1000).split(':').map(Number);
      return h * 60 + m;
    },
    datumVreme: (unix) => (unix == null ? '' : fDatumVreme.format(unix * 1000)),
    datum(iso) {
      const [y, m, d] = iso.split('-');
      return `${fDan.format(izIso(iso))} ${d}.${m}.${y}`;
    },
    kratko: (iso) => fKratko.format(izIso(iso)),
    mesec: (iso) => fMesec.format(izIso(iso)),
    danas: () => fIso.format(new Date()),
  };
}

export const PERIODI = ['danas', 'juce', 'ova_nedelja', 'prosla_nedelja', 'ovaj_mesec', 'prosli_mesec', 'ova_godina', 'proizvoljno'];

/** danas = 'YYYY-MM-DD' u zoni firme */
export function opsegPerioda(p, danas) {
  const d = danas;
  const [y, m] = d.split('-');
  const pon = dodajDane(d, 1 - danUNedelji(d));
  switch (p) {
    case 'danas': return [d, d];
    case 'juce': return [dodajDane(d, -1), dodajDane(d, -1)];
    case 'ova_nedelja': return [pon, d];
    case 'prosla_nedelja': return [dodajDane(pon, -7), dodajDane(pon, -1)];
    case 'ovaj_mesec': return [`${y}-${m}-01`, d];
    case 'prosli_mesec': {
      const kraj = dodajDane(`${y}-${m}-01`, -1);
      return [kraj.slice(0, 8) + '01', kraj];
    }
    case 'ova_godina': return [`${y}-01-01`, d];
    default: return null;
  }
}

/** Lista zona za izbor: najčešće prve, pa sve ostale koje browser zna. */
export function listaZona(zonaFirme) {
  const cesto = [zonaFirme, 'Europe/Belgrade', 'UTC', 'Europe/London', 'Europe/Berlin', 'Europe/Moscow', 'Europe/Istanbul', 'Asia/Dubai', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'];
  let sve = [];
  try {
    sve = Intl.supportedValuesOf('timeZone');
  } catch {
    /* stariji browser */
  }
  return [...new Set([...cesto, ...sve])];
}
