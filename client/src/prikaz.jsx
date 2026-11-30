// Podešavanja prikaza (jezik, vremenska zona) + kratka obaveštenja ("Sačuvano").
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { LOKAL, prevodilac } from './i18n';
import { formateri } from './vreme';

const Ctx = createContext(null);

function procitaj(k, d) {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
}
function zapamti(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* nedostupno */
  }
}

export function PrikazProvider({ zonaFirme, children }) {
  const [jezik, setJezikS] = useState(() => procitaj('erv_jezik', 'sr'));
  const [tz, setTzS] = useState(() => procitaj('erv_tz', zonaFirme));
  const [poruke, setPoruke] = useState([]);

  const setJezik = (j) => {
    setJezikS(j);
    zapamti('erv_jezik', j);
  };
  const setTz = (z) => {
    setTzS(z);
    zapamti('erv_tz', z);
  };

  const obavesti = useCallback((tekst, tip = 'ok') => {
    const id = Math.random();
    setPoruke((p) => [...p, { id, tekst, tip }]);
    setTimeout(() => setPoruke((p) => p.filter((x) => x.id !== id)), tip === 'greska' ? 6000 : 2500);
  }, []);

  const vrednost = useMemo(() => {
    let f;
    try {
      f = formateri(tz, LOKAL[jezik]);
    } catch {
      f = formateri(zonaFirme, LOKAL[jezik]); // nepoznata zona
    }
    return {
      jezik, setJezik, tz, setTz, zonaFirme,
      t: prevodilac(jezik),
      f,
      danasFirma: formateri(zonaFirme, 'en-GB').danas(),
      obavesti,
    };
  }, [jezik, tz, zonaFirme, obavesti]);

  return (
    <Ctx.Provider value={vrednost}>
      {children}
      <div className="obavestenja">
        {poruke.map((p) => (
          <div key={p.id} className={`obavestenje ${p.tip}`}>{p.tekst}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const usePrikaz = () => useContext(Ctx);

/** useState koji pamti vrednost u browseru (npr. filteri) */
export function useZapamceno(kljuc, pocetno) {
  const [v, setV] = useState(() => {
    const s = procitaj(`erv_${kljuc}`, null);
    return s === null ? pocetno : JSON.parse(s);
  });
  const postavi = (n) => {
    setV(n);
    zapamti(`erv_${kljuc}`, JSON.stringify(n));
  };
  return [v, postavi];
}
