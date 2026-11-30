// Zajedničke oznake statusa, legenda boja i ćelije sa bojom za kašnjenje/odstupanje.
import { usePrikaz } from '../prikaz';
import { trajanje } from '../vreme';

export const BOJA_STATUSA = {
  na_vreme: 'zelena',
  kasni: 'zuta',
  izostanak: 'crvena',
  tag_ostao: 'ljubicasta',
  sluzbeni_put: 'plava',
  bolovanje: 'narandzasta',
  praznik: 'tirkizna',
  ceka: 'siva',
  slobodan: 'siva',
};

export const REDOSLED_STATUSA = {
  izostanak: 0, tag_ostao: 1, kasni: 2, na_vreme: 3, sluzbeni_put: 4, bolovanje: 5, praznik: 6, ceka: 7, slobodan: 8,
};

export function Status({ status }) {
  const { t } = usePrikaz();
  const boja = BOJA_STATUSA[status] || 'siva';
  return (
    <span className={`status ${boja}`} title={status === 'tag_ostao' ? t('odl.tag_ostao') : undefined}>
      <span className={`tacka ${boja}`} /> {t(`st.${status}`)}
    </span>
  );
}

/** Legenda boja na vrhu tabele */
export function Legenda({ statusi = Object.keys(BOJA_STATUSA).filter((s) => s !== 'ceka') }) {
  const { t } = usePrikaz();
  return (
    <div className="legenda">
      <span className="sitno">{t('leg.naslov')}</span>
      {statusi.map((s) => (
        <span key={s} className="legenda-stavka" title={s === 'tag_ostao' ? t('odl.tag_ostao') : undefined}>
          <span className={`kockica ${BOJA_STATUSA[s]}`} /> {t(`st.${s}`)}
        </span>
      ))}
      <span className="legenda-stavka"><span className="kockica lose-k" /> {t('leg.lose')}</span>
      <span className="legenda-stavka"><span className="kockica dobro-k" /> {t('leg.dobro')}</span>
      <span className="legenda-stavka sitno">{t('leg.auto')}</span>
    </div>
  );
}

/** kašnjenje: + je loše (crveno), - je dobro (zeleno) */
export function Kasnjenje({ sec, tolerancija = 0 }) {
  if (sec == null) return <td />;
  const klasa = sec > tolerancija ? 'lose' : sec < 0 ? 'dobro' : '';
  return <td className={`broj ${klasa}`}>{trajanje(sec, true)}</td>;
}

/** odstupanje odlaska: - raniji odlazak (crveno), + prekovremeno (zeleno) */
export function Odstupanje({ sec, tip }) {
  if (sec == null || tip === 'auto') return <td />;
  const klasa = sec < 0 ? 'lose' : sec > 0 ? 'dobro' : '';
  return <td className={`broj ${klasa}`}>{trajanje(sec, true)}</td>;
}

/** Ćelija odlaska: "prisutan", vreme, * za automatsko zatvaranje */
export function Odlazak({ r }) {
  const { t, f } = usePrikaz();
  const naslov = r.odlazak_tip && r.odlazak_tip !== 'senzor' ? t(`odl.${r.odlazak_tip}`) : '';
  return (
    <td className={r.odlazak_tip ? `odlazak-${r.odlazak_tip}` : ''} title={naslov}>
      {r.odlazak_tip === 'prisutan' ? t('odl.prisutan_kratko') : f.vreme(r.odlazak, r.datum)}
      {r.odlazak_tip === 'auto' && ' *'}
    </td>
  );
}

/** Tekst napomene za red: status, odsustvo sa napomenom, praznik (i kad je neko radio) */
export function napomena(r, t) {
  const delovi = [];
  if (r.status === 'tag_ostao') delovi.push(t('st.tag_ostao'));
  else if (r.status === 'izostanak') delovi.push(t('pr.nije_dosao'));
  else if (r.odlazak_tip && r.odlazak_tip !== 'senzor') delovi.push(t(`odl.${r.odlazak_tip}`));
  if (r.odsustvo) delovi.push(t(`st.${r.odsustvo.vrsta}`) + (r.odsustvo.napomena ? ` – ${r.odsustvo.napomena}` : ''));
  if (r.praznik) delovi.push(`${t('st.praznik')}: ${r.praznik}`);
  if (!delovi.length && !r.radni_dan) delovi.push(t('pr.neradni'));
  return delovi.join(' · ');
}

/** Ćelija napomene sa skraćenim tekstom i punim u tooltip-u; praznik/odsustvo suptilno obojeni */
export function Napomena({ r }) {
  const { t } = usePrikaz();
  const tekst = napomena(r, t);
  const boja = r.status === 'tag_ostao' ? 'ljubicasta-tekst' : r.odsustvo ? 'plava-tekst' : r.praznik ? 'tirkizna-tekst' : '';
  return (
    <td className={`sitno napomena ${boja}`} title={tekst}>
      {tekst}
    </td>
  );
}
