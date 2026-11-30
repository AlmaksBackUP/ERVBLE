import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Th, useSortiranje } from '../components/Sortiranje';
import { usePrikaz } from '../prikaz';

const POLJA = ['ime', 'smena_id', 'grupa_id', 'aktivan'];
const isto = (a, b) => POLJA.every((k) => (a[k] ?? '') === (b[k] ?? ''));

function Red({ r, smene, grupe, onSacuvano }) {
  const { t, f, obavesti } = usePrikaz();
  const [v, setV] = useState(r);
  const [cuva, setCuva] = useState(false);
  const [blic, setBlic] = useState(false);
  // posle čuvanja prikaži ono što je u bazi; nesačuvane izmene u drugim redovima ostaju
  const izBaze = POLJA.map((k) => r[k] ?? '').join('|');
  useEffect(() => setV(r), [izBaze]); // eslint-disable-line react-hooks/exhaustive-deps
  const izmenjeno = !isto(v, r);
  const postavi = (k, val) => setV({ ...v, [k]: val });

  async function sacuvaj() {
    setCuva(true);
    try {
      await api(`/radnici/${encodeURIComponent(r.rfid)}`, { method: 'PUT', body: v });
      obavesti(`${t('sacuvano')}: ${v.ime || r.rfid}`);
      setBlic(true);
      setTimeout(() => setBlic(false), 1500);
      await onSacuvano();
    } catch (e) {
      obavesti(e.message, 'greska');
    } finally {
      setCuva(false);
    }
  }

  return (
    <tr className={`${v.aktivan ? '' : 'neaktivan'} ${izmenjeno ? 'izmenjen' : ''} ${blic ? 'sacuvan' : ''}`}>
      <td className="rfid">{r.rfid}</td>
      <td>
        <input value={v.ime || ''} placeholder={t('k.ime')} onChange={(e) => postavi('ime', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && izmenjeno && sacuvaj()} />
      </td>
      <td className="sitno">{t(`izvor.${r.izvor}`)}</td>
      <td>
        <select value={v.grupa_id || ''} onChange={(e) => postavi('grupa_id', e.target.value ? +e.target.value : null)}>
          <option value="">—</option>
          {grupe.map((g) => <option key={g.id} value={g.id}>{g.naziv}</option>)}
        </select>
      </td>
      <td>
        <select value={v.smena_id || ''} onChange={(e) => postavi('smena_id', e.target.value ? +e.target.value : null)}>
          <option value="">{t('rad.po_grupi')}</option>
          {smene.map((s) => <option key={s.id} value={s.id}>{s.naziv}</option>)}
        </select>
      </td>
      <td className="centar-celija">
        <input type="checkbox" checked={!!v.aktivan} onChange={(e) => postavi('aktivan', e.target.checked ? 1 : 0)} />
      </td>
      <td className="sitno">{r.poslednje ? f.datumVreme(r.poslednje) : '—'}</td>
      <td className="akcije">
        <button className={`dugme ${izmenjeno ? 'glavno' : ''}`} disabled={!izmenjeno || cuva} onClick={sacuvaj}>{t('sacuvaj')}</button>
        {izmenjeno && <span className="sitno upozorenje"> {t('izmenjeno')}</span>}
      </td>
    </tr>
  );
}

export default function Radnici() {
  const { t, obavesti } = usePrikaz();
  const [radnici, setRadnici] = useState([]);
  const [smene, setSmene] = useState([]);
  const [grupe, setGrupe] = useState([]);
  const [trazi, setTrazi] = useState('');
  const [samoBezImena, setSamoBezImena] = useState(false);

  const ucitaj = () => api('/radnici').then(setRadnici).catch((e) => obavesti(e.message, 'greska'));
  useEffect(() => {
    ucitaj();
    api('/smene').then(setSmene).catch(() => {});
    api('/grupe').then(setGrupe).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function sync() {
    try {
      const r = await api('/radnici/sync', { method: 'POST' });
      obavesti(t('rad.sync_ok', { n: r.broj }));
      ucitaj();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  }

  const filtrirano = useMemo(() => {
    const q = trazi.toLowerCase();
    return radnici
      .filter((r) => !samoBezImena || !r.ime)
      .filter((r) => !q || (r.ime || '').toLowerCase().includes(q) || r.rfid.includes(q));
  }, [radnici, trazi, samoBezImena]);

  const nazivSmene = (id) => smene.find((s) => s.id === id)?.naziv;
  const nazivGrupe = (id) => grupe.find((g) => g.id === id)?.naziv;
  const kljucevi = useMemo(
    () => ({
      rfid: (r) => r.rfid,
      ime: (r) => r.ime,
      izvor: (r) => r.izvor,
      grupa: (r) => nazivGrupe(r.grupa_id),
      smena: (r) => nazivSmene(r.smena_id),
      aktivan: (r) => r.aktivan,
      poslednje: (r) => r.poslednje,
    }),
    [smene, grupe] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const { sortirano, sort, klik } = useSortiranje(filtrirano, kljucevi);
  const sp = { sort, klik };

  return (
    <section>
      <div className="traka">
        <input className="pretraga" placeholder={t('rad.pretraga')} value={trazi} onChange={(e) => setTrazi(e.target.value)} />
        <label className="cek"><input type="checkbox" checked={samoBezImena} onChange={(e) => setSamoBezImena(e.target.checked)} /> {t('rad.bez_imena')}</label>
        <button className="dugme" onClick={sync}>{t('rad.sync')}</button>
      </div>
      <p className="sitno">{t('rad.info')}</p>
      <table className="tabela">
        <thead>
          <tr>
            <Th k="rfid" {...sp}>{t('k.rfid')}</Th>
            <Th k="ime" {...sp}>{t('k.ime')}</Th>
            <Th k="izvor" {...sp}>{t('k.izvor')}</Th>
            <Th k="grupa" {...sp}>{t('k.grupa')}</Th>
            <Th k="smena" {...sp}>{t('k.smena')}</Th>
            <Th k="aktivan" {...sp}>{t('k.aktivan')}</Th>
            <Th k="poslednje" {...sp}>{t('k.poslednje')}</Th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sortirano.map((r) => (
            <Red key={r.rfid} r={r} smene={smene} grupe={grupe} onSacuvano={ucitaj} />
          ))}
        </tbody>
      </table>
    </section>
  );
}
