import { useEffect, useState } from 'react';
import { api } from '../api';
import { usePrikaz } from '../prikaz';

const NOVA = { naziv: '', pocetak: '08:00', kraj: '16:00', zatvaranje: '', tolerancija_min: 5, radni_dani: '1,2,3,4,5', podrazumevana: 0 };
const hm = (v) => (v ? String(v).slice(0, 5) : '');
const uFormu = (s) => ({ ...s, pocetak: hm(s.pocetak), kraj: hm(s.kraj), zatvaranje: hm(s.zatvaranje) });
const POLJA = ['naziv', 'pocetak', 'kraj', 'zatvaranje', 'tolerancija_min', 'radni_dani', 'podrazumevana'];
const isto = (a, b) => POLJA.every((k) => String(a[k] ?? '') === String(b[k] ?? ''));

function SmenaRed({ s, onPromena }) {
  const { t, obavesti } = usePrikaz();
  const pocetno = uFormu(s);
  const [v, setV] = useState(pocetno);
  const [blic, setBlic] = useState(false);
  // posle čuvanja prikaži ono što je u bazi; nesačuvane izmene u drugim redovima ostaju
  const izBaze = POLJA.map((k) => pocetno[k] ?? '').join('|');
  useEffect(() => setV(uFormu(s)), [izBaze]); // eslint-disable-line react-hooks/exhaustive-deps
  const izmenjeno = !isto(v, pocetno);
  const dani = String(v.radni_dani || '').split(',').filter(Boolean).map(Number);
  const nazivDana = t('dani').split(',');
  const postavi = (k, val) => setV({ ...v, [k]: val });
  const toggleDan = (d) => postavi('radni_dani', (dani.includes(d) ? dani.filter((x) => x !== d) : [...dani, d]).sort().join(','));

  async function sacuvaj() {
    try {
      if (s.id) await api(`/smene/${s.id}`, { method: 'PUT', body: v });
      else await api('/smene', { method: 'POST', body: v });
      obavesti(`${t('sacuvano')}: ${v.naziv}`);
      if (s.id) {
        setBlic(true);
        setTimeout(() => setBlic(false), 1500);
      } else setV(uFormu(NOVA));
      onPromena();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  }
  async function obrisi() {
    if (!confirm(t('potvrda_brisanja', { v: s.naziv }))) return;
    try {
      await api(`/smene/${s.id}`, { method: 'DELETE' });
      onPromena();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  }

  const preko = v.kraj && v.pocetak && v.kraj <= v.pocetak;
  const rd = s.radni_dan;
  return (
    <tr className={`${izmenjeno ? 'izmenjen' : ''} ${blic ? 'sacuvan' : ''}`}>
      <td><input value={v.naziv} onChange={(e) => postavi('naziv', e.target.value)} placeholder={t('pod.naziv')} /></td>
      <td><input type="time" value={v.pocetak} onChange={(e) => postavi('pocetak', e.target.value)} /></td>
      <td>
        <input type="time" value={v.kraj} onChange={(e) => postavi('kraj', e.target.value)} />
        {preko && <span className="sitno"> {t('pod.sledeci_dan')}</span>}
      </td>
      <td><input type="time" value={v.zatvaranje} onChange={(e) => postavi('zatvaranje', e.target.value)} /></td>
      <td><input type="number" className="kratko" min={0} max={240} value={v.tolerancija_min} onChange={(e) => postavi('tolerancija_min', e.target.value)} /></td>
      <td className="sitno">{rd ? `${rd.pocinje}${rd.dan < 0 ? ` ${t('pod.dan_ranije')}` : ''} → +24h` : ''}</td>
      <td className="dani">
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <button key={d} type="button" className={dani.includes(d) ? 'aktivan' : ''} onClick={() => toggleDan(d)}>{nazivDana[d - 1]}</button>
        ))}
      </td>
      <td className="centar-celija"><input type="checkbox" checked={!!v.podrazumevana} onChange={(e) => postavi('podrazumevana', e.target.checked ? 1 : 0)} /></td>
      <td className="akcije">
        <button className={`dugme ${izmenjeno ? 'glavno' : ''}`} disabled={s.id ? !izmenjeno : !v.naziv.trim()} onClick={sacuvaj}>{s.id ? t('sacuvaj') : t('dodaj')}</button>{' '}
        {s.id && <button className="dugme tiho" onClick={obrisi}>{t('obrisi')}</button>}
      </td>
    </tr>
  );
}

function Praznici() {
  const { t, f, obavesti, danasFirma } = usePrikaz();
  const [godina, setGodina] = useState(+danasFirma.slice(0, 4));
  const [lista, setLista] = useState([]);
  const [neradni, setNeradni] = useState(true);
  const [novi, setNovi] = useState({ datum: '', naziv: '' });

  const ucitaj = () => api(`/praznici?godina=${godina}`).then(setLista).catch((e) => obavesti(e.message, 'greska'));
  useEffect(() => {
    ucitaj();
  }, [godina]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api('/podesavanja').then((p) => setNeradni(p.praznici_neradni !== '0')).catch(() => {});
  }, []);

  const izvrsi = async (fn) => {
    try {
      await fn();
      obavesti(t('sacuvano'));
      ucitaj();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  };
  const promeniNeradni = (v) =>
    izvrsi(async () => {
      await api('/podesavanja', { method: 'PUT', body: { praznici_neradni: v ? '1' : '0' } });
      setNeradni(v);
    });

  const godine = [];
  for (let y = +danasFirma.slice(0, 4) - 2; y <= +danasFirma.slice(0, 4) + 1; y++) godine.push(y);

  return (
    <div className="kartica">
      <h3>{t('pod.praznici')}</h3>
      <p className="sitno">{t('pod.praznici_info')}</p>
      <label className="cek blok">
        <input type="checkbox" checked={neradni} onChange={(e) => promeniNeradni(e.target.checked)} /> {t('pod.praznici_neradni')}
      </label>
      <div className="traka">
        <span>{t('pod.godina')}:</span>
        <select value={godina} onChange={(e) => setGodina(+e.target.value)}>
          {godine.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="dugme tiho" onClick={() => confirm(`${t('pod.obnovi')} (${godina})?`) && izvrsi(() => api('/praznici/obnovi', { method: 'POST', body: { godina } }))}>
          {t('pod.obnovi')}
        </button>
      </div>
      <table className="tabela uska">
        <tbody>
          {lista.map((p) => (
            <tr key={p.datum} className={p.aktivan ? '' : 'neaktivan'}>
              <td className="centar-celija">
                <input type="checkbox" checked={!!p.aktivan} onChange={(e) => izvrsi(() => api(`/praznici/${p.datum}`, { method: 'PUT', body: { aktivan: e.target.checked ? 1 : 0 } }))} />
              </td>
              <td>{f.datum(p.datum)}</td>
              <td><span className="kockica tirkizna" /> {p.naziv}</td>
              <td className="sitno">{p.izvor === 'auto' ? t('pod.izvor_auto') : t('pod.izvor_rucno')}</td>
              <td>
                {p.izvor === 'rucno' && (
                  <button className="dugme tiho" onClick={() => confirm(t('potvrda_brisanja', { v: p.naziv })) && izvrsi(() => api(`/praznici/${p.datum}`, { method: 'DELETE' }))}>
                    {t('obrisi')}
                  </button>
                )}
              </td>
            </tr>
          ))}
          <tr>
            <td />
            <td><input type="date" value={novi.datum} onChange={(e) => setNovi({ ...novi, datum: e.target.value })} /></td>
            <td><input value={novi.naziv} placeholder={t('pod.novi_naziv')} onChange={(e) => setNovi({ ...novi, naziv: e.target.value })} /></td>
            <td colSpan={2}>
              <button
                className="dugme"
                disabled={!novi.datum || !novi.naziv.trim()}
                onClick={() =>
                  izvrsi(async () => {
                    await api('/praznici', { method: 'POST', body: novi });
                    if (novi.datum.slice(0, 4) !== String(godina)) setGodina(+novi.datum.slice(0, 4));
                    setNovi({ datum: '', naziv: '' });
                  })
                }
              >
                {t('dodaj')}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function Podesavanja() {
  const { t, f, obavesti } = usePrikaz();
  const [smene, setSmene] = useState([]);
  const [grupe, setGrupe] = useState([]);
  const [uredjaji, setUredjaji] = useState([]);
  const [novaGrupa, setNovaGrupa] = useState('');

  const ucitaj = () => {
    api('/smene').then(setSmene).catch((e) => obavesti(e.message, 'greska'));
    api('/grupe').then(setGrupe).catch(() => {});
    api('/uredjaji').then(setUredjaji).catch(() => {});
  };
  useEffect(ucitaj, []); // eslint-disable-line react-hooks/exhaustive-deps

  const akcija = (fn, poruka) => async (...a) => {
    try {
      const r = await fn(...a);
      if (r !== false && poruka) obavesti(poruka);
      ucitaj();
    } catch (e) {
      obavesti(e.message, 'greska');
    }
  };
  const dodajGrupu = akcija(async () => {
    await api('/grupe', { method: 'POST', body: { naziv: novaGrupa } });
    setNovaGrupa('');
  }, t('sacuvano'));
  const promeniGrupu = akcija((g, smena_id) => api(`/grupe/${g.id}`, { method: 'PUT', body: { naziv: g.naziv, smena_id } }), t('sacuvano'));
  const obrisiGrupu = akcija((g) => confirm(t('potvrda_brisanja', { v: g.naziv })) && api(`/grupe/${g.id}`, { method: 'DELETE' }));
  const aktivanUredjaj = akcija((u, aktivan) => api(`/uredjaji/${u.unit_id}`, { method: 'PUT', body: { aktivan } }), t('sacuvano'));
  const syncUredjaja = akcija(() => api('/uredjaji/sync', { method: 'POST' }), t('sacuvano'));
  const pokreni = akcija(() => api('/ingest/pokreni', { method: 'POST' }), t('pod.pokrenuto'));

  return (
    <section className="podesavanja">
      <div className="kartica">
        <h3>{t('pod.smene')}</h3>
        <p className="sitno">{t('pod.smene_info')}</p>
        <table className="tabela">
          <thead>
            <tr>
              <th>{t('pod.naziv')}</th><th>{t('pod.pocetak')}</th><th>{t('pod.kraj')}</th><th>{t('pod.zatvaranje')}</th>
              <th>{t('pod.tolerancija')}</th><th>{t('pod.radni_dan')}</th><th>{t('pod.radni_dani')}</th><th>{t('pod.podrazumevana')}</th><th />
            </tr>
          </thead>
          <tbody>
            {smene.map((s) => <SmenaRed key={s.id} s={s} onPromena={ucitaj} />)}
            <SmenaRed s={NOVA} onPromena={ucitaj} />
          </tbody>
        </table>
      </div>

      <div className="kartica">
        <h3>{t('pod.grupe')}</h3>
        <p className="sitno">{t('pod.grupe_info')}</p>
        <table className="tabela uska">
          <tbody>
            {grupe.map((g) => (
              <tr key={g.id}>
                <td>{g.naziv}</td>
                <td>
                  <select value={g.smena_id || ''} onChange={(e) => promeniGrupu(g, e.target.value ? +e.target.value : null)}>
                    <option value="">{t('pod.podrazumevana_smena')}</option>
                    {smene.map((s) => <option key={s.id} value={s.id}>{s.naziv}</option>)}
                  </select>
                </td>
                <td><button className="dugme tiho" onClick={() => obrisiGrupu(g)}>{t('obrisi')}</button></td>
              </tr>
            ))}
            <tr>
              <td><input value={novaGrupa} placeholder={t('pod.nova_grupa')} onChange={(e) => setNovaGrupa(e.target.value)} /></td>
              <td colSpan={2}><button className="dugme" disabled={!novaGrupa.trim()} onClick={dodajGrupu}>{t('dodaj')}</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <Praznici />

      <div className="kartica">
        <h3>{t('pod.citaci')}</h3>
        <table className="tabela uska">
          <thead>
            <tr>
              <th>{t('pod.uredjaj')}</th><th>ID</th><th>{t('pod.cita_se')}</th><th>{t('pod.poslednja')}</th>
              <th>{t('pod.baterija')}</th><th>{t('pod.procitano_do')}</th>
            </tr>
          </thead>
          <tbody>
            {uredjaji.map((u) => (
              <tr key={u.unit_id}>
                <td>{u.naziv}</td>
                <td className="rfid">{u.unit_id}</td>
                <td className="centar-celija"><input type="checkbox" checked={!!u.aktivan} onChange={(e) => aktivanUredjaj(u, e.target.checked ? 1 : 0)} /></td>
                <td className={u.ne_radi ? 'lose' : ''}>
                  {u.poslednja_poruka ? f.datumVreme(u.poslednja_poruka) : '—'}
                  {u.ne_radi && ` (${t('pod.ne_radi')})`}
                </td>
                <td className={u.baterija_niska ? 'lose' : ''}>
                  {u.baterija_v != null ? (
                    <span className="baterija">
                      <span className="baterija-traka"><span style={{ width: `${u.baterija_procenat}%` }} /></span>
                      {u.baterija_v.toFixed(2)} V · ~{u.baterija_procenat}%
                    </span>
                  ) : '—'}
                </td>
                <td>{u.obradjeno_do ? f.datumVreme(u.obradjeno_do) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="traka">
          <button className="dugme" onClick={syncUredjaja}>{t('pod.osvezi')}</button>
          <button className="dugme" onClick={pokreni}>{t('pod.procitaj')}</button>
        </div>
      </div>
    </section>
  );
}
