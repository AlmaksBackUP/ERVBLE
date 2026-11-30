import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { BOJA_STATUSA } from '../components/Oznake';
import { Th, useSortiranje } from '../components/Sortiranje';
import { usePrikaz } from '../prikaz';
import { PERIODI, dodajDane, opsegPerioda } from '../vreme';

const VRSTE = ['sluzbeni_put', 'bolovanje'];

function brojDana(od, doo) {
  const [a, b] = [od, doo].map((d) => Date.UTC(...d.split('-').map((x, i) => (i === 1 ? x - 1 : +x))));
  return Math.round((b - a) / 86400000) + 1;
}

function Forma({ radnici, pocetno, onGotovo, onOtkazi }) {
  const { t, obavesti, danasFirma } = usePrikaz();
  const [v, setV] = useState(pocetno || { rfid: '', vrsta: 'sluzbeni_put', od: danasFirma, do: danasFirma, napomena: '' });
  const postavi = (k, x) => setV((s) => ({ ...s, [k]: x, ...(k === 'od' && s.do < x ? { do: x } : {}) }));

  async function sacuvaj(e) {
    e.preventDefault();
    try {
      if (v.id) await api(`/odsustva/${v.id}`, { method: 'PUT', body: v });
      else await api('/odsustva', { method: 'POST', body: v });
      obavesti(t('sacuvano'));
      onGotovo();
    } catch (err) {
      obavesti(err.message, 'greska');
    }
  }

  return (
    <form className="kartica forma-odsustva" onSubmit={sacuvaj}>
      <h3>{v.id ? t('ods.izmena') : t('ods.novo')}</h3>
      <div className="forma-red">
        <label>
          {t('k.radnik')}
          <select value={v.rfid} onChange={(e) => postavi('rfid', e.target.value)} required>
            <option value="">{t('ods.izaberi')}</option>
            {radnici.map((r) => (
              <option key={r.rfid} value={r.rfid}>{r.ime ? `${r.ime} (${r.rfid})` : `RFID ${r.rfid}`}</option>
            ))}
          </select>
        </label>
        <label>
          {t('ods.vrsta')}
          <select value={v.vrsta} onChange={(e) => postavi('vrsta', e.target.value)}>
            {VRSTE.map((x) => <option key={x} value={x}>{t(`st.${x}`)}</option>)}
          </select>
        </label>
        <label>
          {t('ods.od')}
          <input type="date" value={v.od} onChange={(e) => postavi('od', e.target.value)} required />
        </label>
        <label>
          {t('ods.do')}
          <input type="date" value={v.do} min={v.od} onChange={(e) => postavi('do', e.target.value)} required />
        </label>
        <span className="sitno">{v.od && v.do && v.do >= v.od ? `${brojDana(v.od, v.do)} ${t('ods.dana').toLowerCase()}` : ''}</span>
      </div>
      <label className="puna-sirina">
        {t('ods.napomena')}
        <textarea rows={3} maxLength={2000} value={v.napomena || ''} placeholder={t('ods.napomena_ph')} onChange={(e) => postavi('napomena', e.target.value)} />
      </label>
      <div className="traka">
        <button type="submit" className="dugme glavno">{v.id ? t('sacuvaj') : t('dodaj')}</button>
        {onOtkazi && <button type="button" className="dugme tiho" onClick={onOtkazi}>{t('ods.otkazi')}</button>}
      </div>
    </form>
  );
}

export default function Odsustva({ admin }) {
  const { t, f, obavesti, danasFirma } = usePrikaz();
  const [period, setPeriod] = useState('ova_godina');
  const [od, setOd] = useState(opsegPerioda('ova_godina', danasFirma)[0]);
  const [doo, setDo] = useState(dodajDane(danasFirma, 365));
  const [lista, setLista] = useState([]);
  const [radnici, setRadnici] = useState([]);
  const [izmena, setIzmena] = useState(null);
  const [kljucForme, setKljucForme] = useState(0);
  const [trazi, setTrazi] = useState('');

  const ucitaj = () => api(`/odsustva?od=${od}&do=${doo}`).then(setLista).catch((e) => obavesti(e.message, 'greska'));
  useEffect(() => {
    ucitaj();
  }, [od, doo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api('/radnici').then((r) => setRadnici(r.filter((x) => x.aktivan))).catch(() => {});
  }, []);

  function izaberiPeriod(p) {
    setPeriod(p);
    const o = opsegPerioda(p, danasFirma);
    if (o) {
      setOd(o[0]);
      setDo(p === 'ova_godina' ? dodajDane(danasFirma, 365) : o[1]);
    }
  }

  async function obrisi(o) {
    if (!confirm(t('potvrda_brisanja', { v: `${o.ime || o.rfid} – ${t(`st.${o.vrsta}`)}` }))) return;
    try {
      await api(`/odsustva/${o.id}`, { method: 'DELETE' });
      obavesti(t('sacuvano'));
      ucitaj();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  }

  const filtrirano = useMemo(() => {
    const q = trazi.toLowerCase();
    return lista.filter((o) => !q || (o.ime || '').toLowerCase().includes(q) || o.rfid.includes(q) || (o.napomena || '').toLowerCase().includes(q));
  }, [lista, trazi]);
  const kljucevi = useMemo(
    () => ({
      radnik: (o) => o.ime || `~${o.rfid}`,
      vrsta: (o) => o.vrsta,
      od: (o) => o.od,
      do: (o) => o.do,
      dana: (o) => brojDana(o.od, o.do),
      napomena: (o) => o.napomena,
      uneo: (o) => o.uneo,
    }),
    []
  );
  const { sortirano, sort, klik } = useSortiranje(filtrirano, kljucevi, { k: 'od', smer: -1 });
  const sp = { sort, klik };

  return (
    <section>
      <h2>{t('ods.naslov')}</h2>
      <p className="sitno">{t('ods.info')}</p>

      {admin && (
        <Forma
          key={izmena ? `i${izmena.id}` : `n${kljucForme}`}
          radnici={radnici}
          pocetno={izmena}
          onGotovo={() => {
            setIzmena(null);
            setKljucForme((k) => k + 1);
            ucitaj();
          }}
          onOtkazi={izmena ? () => setIzmena(null) : null}
        />
      )}

      <div className="traka">
        <span>{t('ods.period')}:</span>
        <select value={period} onChange={(e) => izaberiPeriod(e.target.value)}>
          {PERIODI.map((k) => <option key={k} value={k}>{t(`per.${k}`)}</option>)}
        </select>
        <input type="date" value={od} onChange={(e) => { setOd(e.target.value); setPeriod('proizvoljno'); }} />
        <span>–</span>
        <input type="date" value={doo} onChange={(e) => { setDo(e.target.value); setPeriod('proizvoljno'); }} />
        <input className="pretraga" placeholder={t('rad.pretraga')} value={trazi} onChange={(e) => setTrazi(e.target.value)} />
      </div>

      <table className="tabela">
        <thead>
          <tr>
            <Th k="radnik" {...sp}>{t('k.radnik')}</Th>
            <Th k="vrsta" {...sp}>{t('ods.vrsta')}</Th>
            <Th k="od" {...sp}>{t('ods.od')}</Th>
            <Th k="do" {...sp}>{t('ods.do')}</Th>
            <Th k="dana" {...sp}>{t('ods.dana')}</Th>
            <Th k="napomena" {...sp}>{t('ods.napomena')}</Th>
            <Th k="uneo" {...sp}>{t('ods.uneo')}</Th>
            {admin && <th />}
          </tr>
        </thead>
        <tbody>
          {sortirano.map((o) => (
            <tr key={o.id} className={izmena?.id === o.id ? 'izmenjen' : ''}>
              <td>{o.ime || <i className="sivo">{t('bez_imena')}</i>} <span className="rfid">{o.rfid}</span></td>
              <td>
                <span className={`status ${BOJA_STATUSA[o.vrsta]}`}><span className={`tacka ${BOJA_STATUSA[o.vrsta]}`} /> {t(`st.${o.vrsta}`)}</span>
              </td>
              <td>{f.datum(o.od)}</td>
              <td>{f.datum(o.do)}</td>
              <td className="broj">{brojDana(o.od, o.do)}</td>
              <td className="napomena-puna">{o.napomena}</td>
              <td className="sitno">{o.uneo}</td>
              {admin && (
                <td className="akcije">
                  <button className="dugme" onClick={() => { setIzmena(o); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('ods.izmeni')}</button>{' '}
                  <button className="dugme tiho" onClick={() => obrisi(o)}>{t('obrisi')}</button>
                </td>
              )}
            </tr>
          ))}
          {!sortirano.length && (
            <tr><td colSpan={admin ? 8 : 7} className="prazno">{t('ods.nema')}</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
