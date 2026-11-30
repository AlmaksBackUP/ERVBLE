// Sortiranje tabele klikom na zaglavlje (klik = rastuće, drugi klik = opadajuće).
import { useCallback, useMemo, useState } from 'react';

const uporedi = (a, b) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1; // prazno uvek na kraj
  if (b == null) return -1;
  if (typeof a === 'string' || typeof b === 'string') return String(a).localeCompare(String(b), 'sr', { numeric: true });
  return a - b;
};

/** kljucevi: { naziv: (red) => vrednost } */
export function useSortiranje(redovi, kljucevi, pocetno = null) {
  const [sort, setSort] = useState(pocetno); // { k, smer: 1 | -1 }
  const sortirano = useMemo(() => {
    if (!sort || !kljucevi[sort.k]) return redovi;
    const fn = kljucevi[sort.k];
    return [...redovi].sort((a, b) => {
      const va = fn(a);
      const vb = fn(b);
      if (va == null || vb == null) return uporedi(va, vb); // prazno na kraj i kod opadajućeg
      return uporedi(va, vb) * sort.smer;
    });
  }, [redovi, sort, kljucevi]);
  const klik = useCallback((k) => setSort((s) => (s?.k === k ? { k, smer: -s.smer } : { k, smer: 1 })), []);
  return { sortirano, sort, klik };
}

export function Th({ k, sort, klik, children, ...ostalo }) {
  const aktivan = sort?.k === k;
  return (
    <th {...ostalo} className={`sortabilno ${aktivan ? 'aktivno' : ''}`} onClick={() => klik(k)}>
      {children}
      <span className="strelica">{aktivan ? (sort.smer === 1 ? '▲' : '▼') : '↕'}</span>
    </th>
  );
}
