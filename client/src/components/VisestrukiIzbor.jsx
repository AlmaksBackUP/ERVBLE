import { useEffect, useRef, useState } from 'react';
import { usePrikaz } from '../prikaz';

/** Padajuća lista sa pretragom i čekiranjem više stavki. opcije: [{ id, naziv }] */
export default function VisestrukiIzbor({ oznaka, opcije, izabrano, onChange }) {
  const { t } = usePrikaz();
  const [otvoreno, setOtvoreno] = useState(false);
  const [trazi, setTrazi] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    const zatvori = (e) => ref.current && !ref.current.contains(e.target) && setOtvoreno(false);
    document.addEventListener('mousedown', zatvori);
    return () => document.removeEventListener('mousedown', zatvori);
  }, []);

  const filtrirano = opcije.filter((o) => o.naziv.toLowerCase().includes(trazi.toLowerCase()));
  const toggle = (id) => onChange(izabrano.includes(id) ? izabrano.filter((x) => x !== id) : [...izabrano, id]);

  return (
    <div className="vise-izbor" ref={ref}>
      <button type="button" className="dugme" onClick={() => setOtvoreno(!otvoreno)}>
        {oznaka}: {izabrano.length ? t('pr.izabrano', { n: izabrano.length }) : t('pr.svi')} ▾
      </button>
      {otvoreno && (
        <div className="vise-izbor-lista">
          <input type="search" className="vise-izbor-trazi" placeholder={t('pr.pretraga')} value={trazi} onChange={(e) => setTrazi(e.target.value)} autoFocus />
          <div className="vise-izbor-akcije">
            <button type="button" onClick={() => onChange(filtrirano.map((o) => o.id))}>{t('pr.oznaci_sve')}</button>
            <span className="razdelnik" />
            <button type="button" onClick={() => onChange([])}>{t('pr.ponisti')}</button>
            <span className="sitno broj-izabranih">{izabrano.length}/{opcije.length}</span>
          </div>
          <div className="vise-izbor-stavke">
            {filtrirano.map((o) => (
              <label key={o.id} className="vise-izbor-stavka">
                <input type="checkbox" checked={izabrano.includes(o.id)} onChange={() => toggle(o.id)} />
                <span>{o.naziv}</span>
              </label>
            ))}
            {!filtrirano.length && <div className="prazno">{t('pr.nema_rez')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
