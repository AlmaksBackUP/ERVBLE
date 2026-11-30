import { useEffect, useState } from 'react';
import { api } from '../api';
import { usePrikaz } from '../prikaz';

/** Tačka u zaglavlju: da li server čita poruke iz Wialona i dokle je stigao. */
export default function StatusVeze() {
  const { t, f } = usePrikaz();
  const [s, setS] = useState(null);

  useEffect(() => {
    const ucitaj = () => api('/status').then(setS).catch(() => setS(null));
    ucitaj();
    const id = setInterval(ucitaj, 60000);
    return () => clearInterval(id);
  }, []);

  if (!s) return <span className="tacka siva" title={t('status.nema_veze')} />;
  const uredjaji = Object.values(s.ingest.uredjaji || {});
  const greska = s.ingest.greska || uredjaji.find((u) => u.greska)?.greska;
  const ok = s.wialon.prijavljen && !greska;
  const istice = s.wialon.tokenIstice;
  const title = [
    s.wialon.prijavljen ? t('status.wialon', { v: s.wialon.korisnik }) : t('status.nije_prijavljen'),
    ...uredjaji.map((u) => t('status.procitano', { u: u.naziv, v: f.datumVreme(u.obradjeno_do) })),
    istice ? t('status.token', { v: f.datumVreme(istice) }) : null,
    greska ? t('status.greska', { v: greska }) : null,
  ]
    .filter(Boolean)
    .join('\n');
  const uskoro = istice && istice - Date.now() / 1000 < 7 * 86400;
  return <span className={`tacka ${ok ? (uskoro ? 'zuta' : 'zelena') : 'crvena'}`} title={title} />;
}
