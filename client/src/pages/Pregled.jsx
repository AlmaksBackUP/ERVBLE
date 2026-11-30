import { Fragment, memo, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import VisestrukiIzbor from '../components/VisestrukiIzbor';
import { Kasnjenje, Legenda, Napomena, Odlazak, Odstupanje, REDOSLED_STATUSA, napomena } from '../components/Oznake';
import { Th, useSortiranje } from '../components/Sortiranje';
import { usePrikaz, useZapamceno } from '../prikaz';
import { PERIODI, brojNedelje, dodajDane, opsegPerioda, trajanje } from '../vreme';

function zbir(redovi) {
  const z = { dolazaka: 0, izostanaka: 0, ukupno: 0, kasnjenje: 0, prekovremeno: 0, raniji: 0, auto: 0, tag: 0, put: 0, bolovanje: 0, praznik: 0 };
  for (const r of redovi) {
    if (r.status === 'sluzbeni_put') z.put++;
    if (r.status === 'bolovanje') z.bolovanje++;
    if (r.status === 'praznik') z.praznik++;
    if (r.dolazak) z.dolazaka++;
    if (r.status === 'izostanak') z.izostanaka++;
    if (r.status === 'tag_ostao') {
      z.tag++;
      continue; // vreme nije pouzdano, ne ulazi u zbirove
    }
    if (r.ukupno) z.ukupno += r.ukupno;
    if (r.status === 'kasni') z.kasnjenje += r.kasnjenje;
    if (r.odlazak_tip === 'auto') z.auto++;
    else if (r.odstupanje_odlaska > 0) z.prekovremeno += r.odstupanje_odlaska;
    else if (r.odstupanje_odlaska < 0) z.raniji += -r.odstupanje_odlaska;
  }
  return z;
}

function preuzmiCsv(redovi, t, f) {
  const zag = ['k.datum', 'k.rfid', 'k.radnik', 'k.grupa', 'k.smena', 'k.status', 'k.dolazak', 'k.kasnjenje', 'k.odlazak', 'k.odstupanje', 'k.ukupno', 'k.napomena'].map((k) => t(k));
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linije = redovi.map((r) =>
    [
      r.datum, r.rfid, r.ime, r.grupa, r.smena, t(`st.${r.status}`),
      f.vreme(r.dolazak, r.datum), r.dolazak ? trajanje(r.kasnjenje, true) : '',
      r.odlazak_tip === 'prisutan' ? t('odl.prisutan_kratko') : f.vreme(r.odlazak, r.datum),
      r.odlazak_tip === 'senzor' ? trajanje(r.odstupanje_odlaska, true) : '',
      trajanje(r.ukupno), napomena(r, t),
    ].map(esc).join(';')
  );
  const blob = new Blob(['﻿' + [zag.map(esc).join(';'), ...linije].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ERV_${redovi[0]?.datum || ''}_${redovi[redovi.length - 1]?.datum || ''}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Naslov nedelje: "40. nedelja · 29.09. – 05.10. · septembar / oktobar 2025" */
function NedeljaRed({ datum, kolona }) {
  const { t, f } = usePrikaz();
  const [y, m, d] = datum.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
  const pon = dodajDane(datum, 1 - dow);
  const ned = dodajDane(pon, 6);
  const m1 = f.mesec(pon);
  const m2 = f.mesec(ned);
  const meseci = m1 === m2 ? m1 : `${m1.replace(/\s\d{4}$/, '')} / ${m2}`;
  return (
    <tr className="nedelja">
      <td colSpan={kolona}>
        <b>{t('pr.nedelja', { n: brojNedelje(datum) })}</b> · {f.kratko(pon)} – {f.kratko(ned)} · <span className="mesec">{meseci}</span>
      </td>
    </tr>
  );
}

function Zbir({ z, kolona }) {
  const { t } = usePrikaz();
  return (
    <tfoot>
      <tr>
        <td colSpan={kolona}>
          <div className="zbir">
            <span>{t('pr.z_dolazaka', { n: z.dolazaka })}{z.izostanaka ? `, ${t('pr.z_izostanaka', { n: z.izostanaka })}` : ''}</span>
            <span className={z.kasnjenje ? 'lose' : ''}>{t('pr.z_kasnjenje', { v: trajanje(z.kasnjenje) })}</span>
            <span className="dobro">{t('pr.z_prekovremeno', { v: trajanje(z.prekovremeno) })}</span>
            <span className={z.raniji ? 'lose' : ''}>{t('pr.z_raniji', { v: trajanje(z.raniji) })}</span>
            <span>{t('k.ukupno')}: <b>{trajanje(z.ukupno)}</b></span>
            {!!z.auto && <span className="sitno">{t('pr.z_auto', { n: z.auto })}</span>}
            {!!z.tag && <span className="ljubicasta-tekst">{t('pr.z_tag', { n: z.tag })}</span>}
            {!!z.put && <span className="plava-tekst">{t('pr.z_put', { n: z.put })}</span>}
            {!!z.bolovanje && <span className="narandzasta-tekst">{t('pr.z_bolovanje', { n: z.bolovanje })}</span>}
            {!!z.praznik && <span className="tirkizna-tekst">{t('pr.z_praznik', { n: z.praznik })}</span>}
          </div>
        </td>
      </tr>
    </tfoot>
  );
}

function useKljucevi() {
  const { f } = usePrikaz();
  return useMemo(
    () => ({
      datum: (r) => r.datum,
      radnik: (r) => r.ime || `~${r.rfid}`,
      smena: (r) => `${r.smena} ${f.minutUDanu(r.plan_pocetak)}`,
      dolazak: (r) => f.minutUDanu(r.dolazak),
      kasnjenje: (r) => r.kasnjenje,
      odlazak: (r) => (r.odlazak == null ? null : f.minutUDanu(r.odlazak) + (f.isoDatum(r.odlazak) > r.datum ? 1440 : 0)),
      odstupanje: (r) => (r.odlazak_tip === 'senzor' ? r.odstupanje_odlaska : null),
      ukupno: (r) => r.ukupno,
      status: (r) => REDOSLED_STATUSA[r.status],
    }),
    [f]
  );
}

function Red({ r, saRadnikom }) {
  const { t, f } = usePrikaz();
  return (
    <tr className={`red-${r.status}${r.radni_dan ? '' : ' neradni'}`}>
      <td>{f.datum(r.datum)}</td>
      {saRadnikom && (
        <>
          <td>{r.ime || <i className="sivo">{t('bez_imena')}</i>} <span className="rfid">{r.rfid}</span></td>
          <td>{r.smena}</td>
        </>
      )}
      <td className={r.status === 'tag_ostao' ? 'ljubicasta-tekst' : ''}>{f.vreme(r.dolazak, r.datum)}</td>
      <Kasnjenje sec={r.status === 'tag_ostao' ? null : r.kasnjenje} tolerancija={r.tolerancija} />
      <Odlazak r={r} />
      <Odstupanje sec={r.status === 'tag_ostao' ? null : r.odstupanje_odlaska} tip={r.odlazak_tip} />
      <td className="broj">{trajanje(r.ukupno)}</td>
      <Napomena r={r} />
    </tr>
  );
}

function Zaglavlje({ sp, saRadnikom }) {
  const { t } = usePrikaz();
  return (
    <thead>
      <tr>
        <Th k="datum" {...sp}>{t('k.datum')}</Th>
        {saRadnikom && (
          <>
            <Th k="radnik" {...sp}>{t('k.radnik')}</Th>
            <Th k="smena" {...sp}>{t('k.smena')}</Th>
          </>
        )}
        <Th k="dolazak" {...sp}>{t('k.dolazak')}</Th>
        <Th k="kasnjenje" {...sp}>{t('k.kasnjenje')}</Th>
        <Th k="odlazak" {...sp}>{t('k.odlazak')}</Th>
        <Th k="odstupanje" {...sp}>{t('k.odstupanje')}</Th>
        <Th k="ukupno" {...sp}>{t('k.ukupno')}</Th>
        <Th k="status" {...sp}>{t('k.napomena')}</Th>
      </tr>
    </thead>
  );
}

function Telo({ redovi, sort, saRadnikom }) {
  const kolona = saRadnikom ? 9 : 7;
  const poDatumu = !sort || sort.k === 'datum';
  let nedelja = null;
  return (
    <tbody>
      {redovi.map((r) => {
        const n = brojNedelje(r.datum);
        const nova = poDatumu && n !== nedelja;
        nedelja = n;
        return (
          <Fragment key={`${r.rfid}-${r.datum}`}>
            {nova && <NedeljaRed datum={r.datum} kolona={kolona} />}
            <Red r={r} saRadnikom={saRadnikom} />
          </Fragment>
        );
      })}
    </tbody>
  );
}

// memo: klik u filterima (radnici, lokacije) ne iscrtava ponovo prikazanu tabelu
const BlokRadnika = memo(function BlokRadnika({ redovi, sort, klik }) {
  const { t } = usePrikaz();
  const kljucevi = useKljucevi();
  const sortirano = useMemo(() => {
    if (!sort) return redovi;
    const fn = kljucevi[sort.k];
    return [...redovi].sort((a, b) => {
      const va = fn(a);
      const vb = fn(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * sort.smer;
    });
  }, [redovi, sort, kljucevi]);
  const prvi = redovi[0];
  return (
    <div className="kartica radnik-blok">
      <div className="radnik-zaglavlje">
        <b>{prvi.ime || `RFID ${prvi.rfid}`}</b>
        <span className="rfid">{prvi.rfid}</span>
        {prvi.grupa && <span className="sitno">{t('pr.grupa', { v: prvi.grupa })}</span>}
        <span className="sitno">{t('pr.smena', { v: prvi.smena })}</span>
      </div>
      <table className="tabela">
        <Zaglavlje sp={{ sort, klik }} />
        <Telo redovi={sortirano} sort={sort} />
        <Zbir z={zbir(redovi)} kolona={7} />
      </table>
    </div>
  );
});

const RavnaTabela = memo(function RavnaTabela({ redovi, svi, sort, klik }) {
  return (
    <div className="kartica radnik-blok">
      <table className="tabela">
        <Zaglavlje sp={{ sort, klik }} saRadnikom />
        <Telo redovi={redovi} sort={sort} saRadnikom />
        <Zbir z={zbir(svi)} kolona={9} />
      </table>
    </div>
  );
});

export default function Pregled() {
  const { t, f, danasFirma } = usePrikaz();
  const pocetak = opsegPerioda('prosli_mesec', danasFirma);
  const [period, setPeriod] = useState('prosli_mesec');
  const [od, setOd] = useState(pocetak[0]);
  const [doo, setDo] = useState(pocetak[1]);
  const [radnici, setRadnici] = useState([]);
  const [uredjaji, setUredjaji] = useState([]);
  const [izabraniRadnici, setIzabraniRadnici] = useState([]);
  const [izabraniUredjaji, setIzabraniUredjaji] = useState([]);
  const [slobodni, setSlobodni] = useState(false);
  const [samoSaPodacima, setSamoSaPodacima] = useState(true);
  const [sakrijTag, setSakrijTag] = useZapamceno('sakrij_tag', false);
  const [rezim, setRezim] = useState('radnik'); // radnik | tabela
  const [redovi, setRedovi] = useState(null);
  const [ucitava, setUcitava] = useState(false);
  const [greska, setGreska] = useState(null);
  const [sortBlok, setSortBlok] = useState(null);

  useEffect(() => {
    api('/radnici').then(setRadnici).catch(() => {});
    api('/uredjaji').then(setUredjaji).catch(() => {});
  }, []);

  function izaberiPeriod(p) {
    setPeriod(p);
    const o = opsegPerioda(p, danasFirma);
    if (o) {
      setOd(o[0]);
      setDo(o[1]);
    }
  }

  async function prikazi() {
    setUcitava(true);
    setGreska(null);
    try {
      const q = new URLSearchParams({ od, do: doo });
      if (izabraniRadnici.length) q.set('rfid', izabraniRadnici.join(','));
      if (izabraniUredjaji.length) q.set('uredjaji', izabraniUredjaji.join(','));
      setRedovi(await api(`/pregled?${q}`));
    } catch (e) {
      setGreska(e.message);
    } finally {
      setUcitava(false);
    }
  }

  const grupe = useMemo(() => {
    if (!redovi) return [];
    const m = new Map();
    for (const r of redovi) {
      if (!slobodni && r.status === 'slobodan') continue;
      if (sakrijTag && r.status === 'tag_ostao') continue;
      if (!m.has(r.rfid)) m.set(r.rfid, []);
      m.get(r.rfid).push(r);
    }
    return [...m.values()].filter((g) => !samoSaPodacima || g.some((r) => r.dolazak));
  }, [redovi, slobodni, samoSaPodacima, sakrijTag]);

  const sviRedovi = useMemo(() => grupe.flat(), [grupe]);
  const kljucevi = useKljucevi();
  const ravno = useSortiranje(sviRedovi, kljucevi, { k: 'datum', smer: 1 });
  const klikBlok = useCallback((k) => setSortBlok((s) => (s?.k === k ? { k, smer: -s.smer } : { k, smer: 1 })), []);

  return (
    <section>
      <div className="traka filteri ne-stampaj">
        <select value={period} onChange={(e) => izaberiPeriod(e.target.value)}>
          {PERIODI.map((k) => <option key={k} value={k}>{t(`per.${k}`)}</option>)}
        </select>
        <input type="date" value={od} onChange={(e) => { setOd(e.target.value); setPeriod('proizvoljno'); }} />
        <span>–</span>
        <input type="date" value={doo} onChange={(e) => { setDo(e.target.value); setPeriod('proizvoljno'); }} />
        <VisestrukiIzbor
          oznaka={t('pr.lokacije')}
          opcije={uredjaji.map((u) => ({ id: u.unit_id, naziv: u.naziv || String(u.unit_id) }))}
          izabrano={izabraniUredjaji}
          onChange={setIzabraniUredjaji}
        />
        <VisestrukiIzbor
          oznaka={t('pr.radnici')}
          opcije={radnici.filter((r) => r.aktivan).map((r) => ({ id: r.rfid, naziv: r.ime ? `${r.ime} (${r.rfid})` : `RFID ${r.rfid}` }))}
          izabrano={izabraniRadnici}
          onChange={setIzabraniRadnici}
        />
        <label className="cek"><input type="checkbox" checked={slobodni} onChange={(e) => setSlobodni(e.target.checked)} /> {t('pr.slobodni')}</label>
        <label className="cek"><input type="checkbox" checked={samoSaPodacima} onChange={(e) => setSamoSaPodacima(e.target.checked)} /> {t('pr.sa_javljanjima')}</label>
        <label className="cek"><input type="checkbox" checked={sakrijTag} onChange={(e) => setSakrijTag(e.target.checked)} /> {t('f.sakrij_tag')}</label>
      </div>
      <div className="traka akcije-pregleda ne-stampaj">
        <div className="tabovi">
          <button className={rezim === 'radnik' ? 'aktivan' : ''} onClick={() => setRezim('radnik')}>{t('pr.po_radniku')}</button>
          <button className={rezim === 'tabela' ? 'aktivan' : ''} onClick={() => setRezim('tabela')}>{t('pr.jedna_tabela')}</button>
        </div>
        <button className="dugme glavno" onClick={prikazi} disabled={ucitava}>{ucitava ? t('app.ucitavanje') : t('pr.prikazi')}</button>
        {!!sviRedovi.length && (
          <>
            <button className="dugme" onClick={() => preuzmiCsv(rezim === 'tabela' ? ravno.sortirano : sviRedovi, t, f)}>{t('pr.csv')}</button>
            <button className="dugme" onClick={() => window.print()}>{t('pr.stampa')}</button>
          </>
        )}
      </div>

      {greska && <p className="greska">{greska}</p>}
      {redovi && <Legenda />}
      {redovi && <h2 className="naslov-stampe">{t('pr.naslov', { od: f.datum(od), do: f.datum(doo) })}</h2>}
      {redovi && !grupe.length && <p className="prazno">{t('pr.nema')}</p>}

      {rezim === 'radnik' &&
        grupe.map((g) => <BlokRadnika key={g[0].rfid} redovi={g} sort={sortBlok} klik={klikBlok} />)}

      {rezim === 'tabela' && !!sviRedovi.length && (
        <RavnaTabela redovi={ravno.sortirano} svi={sviRedovi} sort={ravno.sort} klik={ravno.klik} />
      )}
    </section>
  );
}
