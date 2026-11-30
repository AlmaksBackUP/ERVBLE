import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Kasnjenje, Legenda, Odlazak, REDOSLED_STATUSA, Status } from '../components/Oznake';
import { Th, useSortiranje } from '../components/Sortiranje';
import { usePrikaz, useZapamceno } from '../prikaz';
import { trajanje } from '../vreme';

export default function Danas() {
  const { t, f } = usePrikaz();
  const [dan, setDan] = useState('danas');
  const [redovi, setRedovi] = useState([]);
  const [greska, setGreska] = useState(null);
  const [trazi, setTrazi] = useState('');
  const [neimenovani, setNeimenovani] = useState(false);
  const [sakrijTag, setSakrijTag] = useZapamceno('sakrij_tag', false);
  const [osvezeno, setOsvezeno] = useState(null);

  const ucitaj = useCallback(() => {
    api(`/danas?dan=${dan}`)
      .then((r) => {
        setRedovi(r);
        setGreska(null);
        setOsvezeno(Math.floor(Date.now() / 1000));
      })
      .catch((e) => setGreska(e.message));
  }, [dan]);

  useEffect(() => {
    ucitaj();
    const id = setInterval(ucitaj, 60000);
    return () => clearInterval(id);
  }, [ucitaj]);

  const filtrirano = useMemo(() => {
    const q = trazi.toLowerCase();
    return redovi
      .filter((r) => neimenovani || r.ime || r.dolazak)
      .filter((r) => !q || (r.ime || '').toLowerCase().includes(q) || r.rfid.includes(q))
      .sort((a, b) => REDOSLED_STATUSA[a.status] - REDOSLED_STATUSA[b.status] || (a.ime || a.rfid).localeCompare(b.ime || b.rfid, 'sr'));
  }, [redovi, trazi, neimenovani]);
  const prikaz = useMemo(() => (sakrijTag ? filtrirano.filter((r) => r.status !== 'tag_ostao') : filtrirano), [filtrirano, sakrijTag]);

  const kljucevi = useMemo(
    () => ({
      radnik: (r) => r.ime || `~${r.rfid}`,
      smena: (r) => `${r.smena} ${f.minutUDanu(r.plan_pocetak)}`,
      status: (r) => REDOSLED_STATUSA[r.status],
      dolazak: (r) => r.dolazak,
      kasnjenje: (r) => r.kasnjenje,
      odlazak: (r) => (r.odlazak_tip === 'prisutan' ? Infinity : r.odlazak),
      ukupno: (r) => r.ukupno,
    }),
    [f]
  );
  const { sortirano, sort, klik } = useSortiranje(prikaz, kljucevi);
  const sp = { sort, klik };

  const broj = (s) => filtrirano.filter((r) => r.status === s).length;
  const prisutni = filtrirano.filter((r) => r.odlazak_tip === 'prisutan').length;

  return (
    <section>
      <div className="traka">
        <div className="tabovi">
          <button className={dan === 'danas' ? 'aktivan' : ''} onClick={() => setDan('danas')}>{t('danas.danas')}</button>
          <button className={dan === 'juce' ? 'aktivan' : ''} onClick={() => setDan('juce')}>{t('danas.juce')}</button>
        </div>
        <input className="pretraga" placeholder={t('danas.pretraga')} value={trazi} onChange={(e) => setTrazi(e.target.value)} />
        <label className="cek">
          <input type="checkbox" checked={neimenovani} onChange={(e) => setNeimenovani(e.target.checked)} /> {t('danas.neimenovani')}
        </label>
        <label className="cek">
          <input type="checkbox" checked={sakrijTag} onChange={(e) => setSakrijTag(e.target.checked)} /> {t('f.sakrij_tag')}
        </label>
        <span className="desno sitno">{osvezeno && t('danas.osvezeno', { v: f.vreme(osvezeno) })}</span>
      </div>

      <div className="brojaci">
        <div className="brojac zelena"><b>{broj('na_vreme')}</b> {t('danas.br_na_vreme')}</div>
        <div className="brojac zuta"><b>{broj('kasni')}</b> {t('danas.br_kasni')}</div>
        <div className="brojac crvena"><b>{broj('izostanak')}</b> {t('danas.br_izostanak')}</div>
        <div className={`brojac ljubicasta klikabilno ${sakrijTag ? 'iskljucen' : ''}`} onClick={() => setSakrijTag(!sakrijTag)} title={t('f.sakrij_tag')}>
          <b>{broj('tag_ostao')}</b> {t('danas.br_tag')}
        </div>
        <div className="brojac plava"><b>{prisutni}</b> {t('danas.br_prisutno')}</div>
        <div className="brojac narandzasta"><b>{broj('sluzbeni_put') + broj('bolovanje')}</b> {t('danas.br_odsutni')}</div>
      </div>
      <Legenda />

      {greska && <p className="greska">{greska}</p>}

      <table className="tabela">
        <thead>
          <tr>
            <Th k="radnik" {...sp}>{t('k.radnik')}</Th>
            <Th k="smena" {...sp}>{t('k.smena')}</Th>
            <Th k="status" {...sp}>{t('k.status')}</Th>
            <Th k="dolazak" {...sp}>{t('k.dolazak')}</Th>
            <Th k="kasnjenje" {...sp}>{t('k.kasnjenje')}</Th>
            <Th k="odlazak" {...sp}>{t('k.odlazak')}</Th>
            <Th k="ukupno" {...sp}>{t('k.ukupno')}</Th>
          </tr>
        </thead>
        <tbody>
          {sortirano.map((r) => (
            <tr key={r.rfid} className={`red-${r.status}`}>
              <td>
                {r.ime || <i className="sivo">{t('bez_imena')}</i>} <span className="rfid">{r.rfid}</span>
              </td>
              <td title={f.datum(r.datum)}>
                {r.smena} <span className="sitno">{f.vreme(r.plan_pocetak)}–{f.vreme(r.plan_kraj)}</span>
              </td>
              <td>
                <Status status={r.status} />
                {(r.odsustvo?.napomena || (r.praznik && r.status !== 'praznik')) && (
                  <div className="sitno napomena" title={r.odsustvo?.napomena || r.praznik}>
                    {r.odsustvo?.napomena || `${t('st.praznik')}: ${r.praznik}`}
                  </div>
                )}
              </td>
              <td>{f.vreme(r.dolazak, r.datum)}</td>
              <Kasnjenje sec={r.kasnjenje} tolerancija={r.tolerancija} />
              <Odlazak r={r} />
              <td className="broj">{trajanje(r.ukupno)}</td>
            </tr>
          ))}
          {!sortirano.length && (
            <tr><td colSpan={7} className="prazno">{t('danas.nema')}</td></tr>
          )}
        </tbody>
      </table>
      <p className="sitno">{t('danas.fusnota')}</p>
    </section>
  );
}
