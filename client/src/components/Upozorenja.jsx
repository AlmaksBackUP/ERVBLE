import { useEffect, useState } from 'react';
import { api } from '../api';
import { usePrikaz } from '../prikaz';

/** Traka ispod zaglavlja kad čitač ne šalje poruke ili mu je baterija pri kraju. */
export default function Upozorenja() {
  const { t, f } = usePrikaz();
  const [lista, setLista] = useState([]);

  useEffect(() => {
    const ucitaj = () => api('/status').then((s) => setLista(s.upozorenja || [])).catch(() => {});
    ucitaj();
    const id = setInterval(ucitaj, 60000);
    return () => clearInterval(id);
  }, []);

  if (!lista.length) return null;
  return (
    <div className="upozorenja">
      {lista.map((u) => (
        <div key={u.unit_id}>
          {u.ne_radi && (
            <div className="upozorenje-red crveno">
              ⚠ {u.poslednja_poruka ? t('upoz.ne_radi', { u: u.naziv, v: f.datumVreme(u.poslednja_poruka) }) : t('upoz.nikad', { u: u.naziv })}
            </div>
          )}
          {u.baterija_niska && (
            <div className="upozorenje-red zuto">
              🔋 {t('upoz.baterija', { u: u.naziv, v: u.baterija_v?.toFixed(2), p: u.baterija_procenat })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
