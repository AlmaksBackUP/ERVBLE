import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, setToken } from './api';
import { JEZICI } from './i18n';
import { PrikazProvider, usePrikaz } from './prikaz';
import { listaZona } from './vreme';
import Danas from './pages/Danas';
import Pregled from './pages/Pregled';
import Radnici from './pages/Radnici';
import Podesavanja from './pages/Podesavanja';
import Odsustva from './pages/Odsustva';
import StatusVeze from './components/StatusVeze';
import Upozorenja from './components/Upozorenja';

// parametri koje Wialon dodaje pri povratku sa login.html ili iz "Apps" menija
const WIALON_PARAMS = ['access_token', 'user_name', 'svc_error', 'success_uri', 'wialon_sdk_url', 'sid', 'user', 'authHash', 'baseUrl', 'hostUrl', 'lang', 'b'];

async function prijavaIzUrl() {
  const q = new URLSearchParams(window.location.search);
  const telo = {
    access_token: q.get('access_token') || undefined,
    sid: q.get('sid') || undefined,
    authHash: q.get('authHash') || undefined,
    user: q.get('user_name') || q.get('user') || undefined,
  };
  if (!telo.access_token && !telo.sid && !telo.authHash) return false;
  WIALON_PARAMS.forEach((k) => q.delete(k));
  const ostatak = q.toString();
  window.history.replaceState(null, '', window.location.pathname + (ostatak ? `?${ostatak}` : ''));
  const r = await api('/auth/wialon', { method: 'POST', body: telo });
  setToken(r.token);
  return true;
}

export default function App() {
  const [konfig, setKonfig] = useState(null);

  useEffect(() => {
    api('/auth/config')
      .then(setKonfig)
      .catch(() => setKonfig({ tz: 'Europe/Belgrade', loginUrl: null }));
  }, []);

  if (!konfig) return <div className="centar">…</div>;
  return (
    <PrikazProvider zonaFirme={konfig.tz || 'Europe/Belgrade'}>
      <Aplikacija loginUrl={konfig.loginUrl} />
    </PrikazProvider>
  );
}

function IzborPrikaza() {
  const { t, jezik, setJezik, tz, setTz, zonaFirme } = usePrikaz();
  return (
    <>
      <select value={jezik} onChange={(e) => setJezik(e.target.value)} title={t('app.jezik')}>
        {Object.entries(JEZICI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </select>
      <select className="izbor-zone" value={tz} onChange={(e) => setTz(e.target.value)} title={t('app.zona_info', { tz: zonaFirme })}>
        {listaZona(zonaFirme).map((z) => <option key={z} value={z}>{z}</option>)}
      </select>
    </>
  );
}

function Aplikacija({ loginUrl }) {
  const { t } = usePrikaz();
  const [korisnik, setKorisnik] = useState(null);
  const [uloga, setUloga] = useState('pregled');
  const [greska, setGreska] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const svc = new URLSearchParams(window.location.search).get('svc_error');
        if (svc && svc !== '0') throw new Error(`Wialon: ${svc}`); // 0 = uspeh
        try {
          await prijavaIzUrl();
        } catch (e) {
          // greška pri prijavi mora da se vidi (i kad je 401), inače izgleda kao petlja
          setGreska(e.message);
          setKorisnik(false);
          return;
        }
        const me = await api('/me');
        setKorisnik(me.korisnik);
        setUloga(me.uloga || 'admin');
      } catch (e) {
        if (e.status !== 401) setGreska(e.message);
        setKorisnik(false);
      }
    })();
  }, []);

  function odjava() {
    setToken(null);
    setKorisnik(false);
  }

  const admin = uloga === 'admin';
  if (korisnik === null) return <div className="centar">{t('app.ucitavanje')}</div>;

  if (korisnik === false) {
    return (
      <div className="centar">
        <div className="kartica prijava">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Almaks" />
          <h1>{t('app.naslov')}</h1>
          {greska && <p className="greska">{greska}</p>}
          <a className="dugme glavno" href={loginUrl || '#'}>{t('app.prijava')}</a>
          <div className="prijava-izbor"><IzborPrikaza /></div>
        </div>
      </div>
    );
  }

  return (
    <>
      <header className="zaglavlje">
        <img className="logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="Almaks" />
        <nav>
          <NavLink to="/danas">{t('nav.danas')}</NavLink>
          <NavLink to="/pregled">{t('nav.pregled')}</NavLink>
          <NavLink to="/odsustva">{t('nav.odsustva')}</NavLink>
          {admin && <NavLink to="/radnici">{t('nav.radnici')}</NavLink>}
          {admin && <NavLink to="/podesavanja">{t('nav.podesavanja')}</NavLink>}
        </nav>
        <div className="desno">
          <IzborPrikaza />
          <StatusVeze />
          <span className="korisnik">
            {korisnik}
            {!admin && <span className="sitno"> ({t('uloga.pregled')})</span>}
          </span>
          {korisnik !== 'lokalno' && <button className="dugme tiho" onClick={odjava}>{t('app.odjava')}</button>}
        </div>
      </header>
      <Upozorenja />
      <main>
        <Routes>
          <Route path="/danas" element={<Danas />} />
          <Route path="/pregled" element={<Pregled />} />
          <Route path="/odsustva" element={<Odsustva admin={admin} />} />
          {admin && <Route path="/radnici" element={<Radnici />} />}
          {admin && <Route path="/podesavanja" element={<Podesavanja />} />}
          <Route path="*" element={<Navigate to="/danas" replace />} />
        </Routes>
      </main>
    </>
  );
}
