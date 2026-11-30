import { useEffect, useState } from 'react';
import '../ERV.css';

export default function ERV() {
  const [data, setData] = useState([]);
  const [period, setPeriod] = useState('today');
  const [showPopup, setShowPopup] = useState(false);
  const [unitList, setUnitList] = useState([]);
  const [popupStep, setPopupStep] = useState(1);
  const [userList, setUserList] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [selectedUnit, setSelectedUnit] = useState('');
  const [search, setSearch] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [intervalStep, setIntervalStep] = useState('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  useEffect(() => {
    fetch(
      `http://localhost:3001/api/erv?period=${period}${
        selectedUnit ? `&unit_id=${selectedUnit}` : ''
      }`
    )
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch((err) => console.error('Greška:', err));
  }, [period, selectedUnit]);

  // Učitaj listu lokacija (unit_id) iz baze kada se popup otvori
  useEffect(() => {
    if (showPopup) {
      fetch('http://localhost:3001/api/units')
        .then((res) => res.json())
        .then((json) => setUnitList(json))
        .catch((err) => console.error('Greška:', err));
    }
  }, [showPopup]);

  function getIntervalLabel() {
    const today = new Date();
    let from, to;

    if (intervalStep === 'today') {
      from = to = today;
    } else if (intervalStep === 'yesterday') {
      const yest = new Date(today);
      yest.setDate(today.getDate() - 1);
      from = to = yest;
    } else if (intervalStep === 'week') {
      // Prethodna nedelja (ponedeljak-nedelja)
      // Pronađi ponedeljak ove nedelje
      const dayOfWeek = today.getDay() === 0 ? 7 : today.getDay(); // nedelja je 0, pa stavi 7
      const lastMonday = new Date(today);
      lastMonday.setDate(today.getDate() - dayOfWeek - 6);
      lastMonday.setHours(0, 0, 0, 0);
      const lastSunday = new Date(today);
      lastSunday.setDate(today.getDate() - dayOfWeek);
      lastSunday.setHours(23, 59, 59, 999);
      from = lastMonday;
      to = lastSunday;
    } else if (intervalStep === 'month') {
      // Ceo prethodni mesec
      const prevMonth = today.getMonth() === 0 ? 11 : today.getMonth() - 1;
      const prevYear =
        today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
      from = new Date(prevYear, prevMonth, 1);
      to = new Date(prevYear, prevMonth + 1, 0); // poslednji dan prethodnog meseca
    } else if (intervalStep === 'custom' && customFrom && customTo) {
      from = new Date(customFrom);
      to = new Date(customTo);
    } else {
      return '';
    }

    const format = (d) =>
      `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1)
        .toString()
        .padStart(2, '0')}.${d.getFullYear()}`;

    return `Od ${format(from)} do ${format(to)}`;
  }

  return (
    <div className="erv-container">
      {/* NAVBAR */}
      <nav className="navbar">
        <div className="navbar-left">
          <a href="#" onClick={() => window.location.reload()}>
            <img
              src="/logo.png"
              alt="Almaks logo"
              title="Almaks"
              className="navbar-logo"
            />
          </a>
          <button className="btn-primary" onClick={() => setShowPopup(true)}>
            Nov izveštaj
          </button>
        </div>

        <div className="navbar-right">
          <div className="dropdown">
            <button className="btn-primary">Podešavanja ▼</button>
            <div className="dropdown-content">
              <p>
                <i>Eksport izveštaja</i>
              </p>
              <div style={{ display: 'flex', gap: '10px' }}>
                <div
                  style={{
                    backgroundImage: "url('/excel.png')",
                    backgroundSize: 'contain',
                    backgroundRepeat: 'no-repeat',
                    width: 24,
                    height: 24,
                    cursor: 'pointer',
                  }}
                  title="Izvezi u xls"
                  onClick={() => alert('Export XLS')}
                />
                <div
                  style={{
                    backgroundImage: "url('/pdf.png')",
                    backgroundSize: 'contain',
                    backgroundRepeat: 'no-repeat',
                    width: 24,
                    height: 24,
                    cursor: 'pointer',
                  }}
                  title="Izvezi u PDF"
                  onClick={() => alert('Export PDF')}
                />
              </div>
              <hr />
              <p>
                <i>Smene</i>{' '}
                <span
                  style={{ float: 'right', cursor: 'pointer' }}
                  onClick={() => alert('Dodaj smenu')}
                >
                  ➕
                </span>
              </p>
              <table style={{ width: '100%' }}>
                <tbody>
                  <tr>
                    <td>Prva smena</td>
                    <td>08:00</td>
                    <td>16:00</td>
                    <td>✏️</td>
                    <td>🗑️</td>
                  </tr>
                </tbody>
              </table>
              <div style={{ textAlign: 'center', marginTop: 10 }}>
                <button
                  className="btn-primary"
                  onClick={() => alert('Dodeli smenu')}
                >
                  Dodeli smenu korisniku
                </button>
              </div>
            </div>
          </div>

          <button className="btn-danger" onClick={() => alert('Logout')}>
            Logout
          </button>
        </div>
      </nav>

      {/* POPUP za filtraciju */}
      {showPopup && popupStep === 1 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <h2>Izaberi lokacije</h2>
            <input
              type="text"
              placeholder="Pretraži lokaciju..."
              value={unitSearch}
              onChange={(e) => setUnitSearch(e.target.value)}
              style={{ padding: 6, width: '100%', marginBottom: 10 }}
            />
            <div
              style={{ maxHeight: 200, overflowY: 'auto', marginBottom: 20 }}
            >
              {unitList
                .filter(
                  (unit) =>
                    unit.unit_name &&
                    unit.unit_name
                      .toLowerCase()
                      .includes(unitSearch.toLowerCase())
                )
                .map((unit) => (
                  <label
                    key={unit.unit_id + '-' + unit.unit_name}
                    style={{ display: 'block', marginBottom: 5 }}
                  >
                    <input
                      type="checkbox"
                      value={unit.unit_id}
                      checked={selectedUnit.includes(unit.unit_id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedUnit([...selectedUnit, unit.unit_id]);
                        } else {
                          setSelectedUnit(
                            selectedUnit.filter((id) => id !== unit.unit_id)
                          );
                        }
                      }}
                    />{' '}
                    {unit.unit_name}
                  </label>
                ))}
            </div>
            <div style={{ textAlign: 'right' }}>
              <button
                className="btn-primary"
                onClick={async () => {
                  // Fetch korisnike za izabrane lokacije
                  const res = await fetch(
                    `http://localhost:3001/api/rfid-users?unit_id=${selectedUnit.join(
                      ','
                    )}`
                  );
                  const users = await res.json();
                  setUserList(users);
                  setPopupStep(2);
                }}
                disabled={selectedUnit.length === 0}
              >
                Dalje
              </button>
              <button
                className="btn-danger"
                onClick={() => {
                  setShowPopup(false);
                  setSelectedUnit([]);
                  setPopupStep(1);
                }}
              >
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}

      {showPopup && popupStep === 2 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <h2>Izaberi korisnike</h2>
            <input
              type="text"
              placeholder="Pretraži korisnika..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              style={{ padding: 6, width: '100%', marginBottom: 10 }}
            />
            <label style={{ display: 'block', marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={selectedUsers.length === 0}
                onChange={() => setSelectedUsers([])}
              />{' '}
              Svi korisnici
            </label>
            <div
              style={{ maxHeight: 200, overflowY: 'auto', marginBottom: 20 }}
            >
              {userList
                .filter(
                  (user) =>
                    user.ime_vozaca &&
                    user.ime_vozaca
                      .toLowerCase()
                      .includes(userSearch.toLowerCase())
                )
                .map((user) => (
                  <label
                    key={user.rfid + '-' + user.ime_vozaca}
                    style={{ display: 'block', marginBottom: 5 }}
                  >
                    <input
                      type="checkbox"
                      value={user.rfid}
                      checked={selectedUsers.includes(user.rfid)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedUsers([...selectedUsers, user.rfid]);
                        } else {
                          setSelectedUsers(
                            selectedUsers.filter((rfid) => rfid !== user.rfid)
                          );
                        }
                      }}
                      //disabled={selectedUsers.length === 0}
                    />{' '}
                    {user.ime_vozaca} ({user.rfid})
                  </label>
                ))}
            </div>
            <div style={{ textAlign: 'right' }}>
              <button className="btn-primary" onClick={() => setPopupStep(3)}>
                Dalje
              </button>
              <button
                className="btn-danger"
                onClick={() => {
                  setShowPopup(false);
                  setSelectedUnit([]);
                  setSelectedUsers([]);
                  setPopupStep(1);
                }}
              >
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}

      {showPopup && popupStep === 3 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <h2>Izaberi vremenski interval</h2>
            <div
              style={{ marginBottom: 10, fontWeight: 'bold', color: '#444' }}
            >
              {getIntervalLabel()}
            </div>
            <div style={{ marginBottom: 20 }}>
              <button
                className={intervalStep === 'today' ? 'btn-primary' : ''}
                onClick={() => setIntervalStep('today')}
              >
                Danas
              </button>{' '}
              <button
                className={intervalStep === 'yesterday' ? 'btn-primary' : ''}
                onClick={() => setIntervalStep('yesterday')}
              >
                Juče
              </button>{' '}
              <button
                className={intervalStep === 'week' ? 'btn-primary' : ''}
                onClick={() => setIntervalStep('week')}
              >
                Nedelja
              </button>{' '}
              <button
                className={intervalStep === 'month' ? 'btn-primary' : ''}
                onClick={() => setIntervalStep('month')}
              >
                Mesec
              </button>{' '}
              <button
                className={intervalStep === 'custom' ? 'btn-primary' : ''}
                onClick={() => setIntervalStep('custom')}
              >
                Ručno
              </button>
            </div>
            {intervalStep === 'custom' && (
              <div style={{ marginBottom: 20 }}>
                <label>
                  Od:{' '}
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </label>
                <label style={{ marginLeft: 10 }}>
                  Do:{' '}
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </label>
              </div>
            )}
            <div style={{ textAlign: 'right' }}>
              <button
                className="btn-primary"
                onClick={() => {
                  setShowPopup(false);
                  setPopupStep(1);
                  // Izračunaj period za fetch
                  let period = intervalStep;
                  let from = '';
                  let to = '';
                  if (intervalStep === 'custom') {
                    from = customFrom;
                    to = customTo;
                  }
                  fetch(
                    `http://localhost:3001/api/erv?period=${period}` +
                      (from ? `&from=${from}` : '') +
                      (to ? `&to=${to}` : '') +
                      (selectedUnit.length > 0
                        ? `&unit_id=${selectedUnit.join(',')}`
                        : '') +
                      (selectedUsers.length > 0
                        ? `&rfid=${selectedUsers.join(',')}`
                        : '')
                  )
                    .then((res) => res.json())
                    .then((json) => setData(json))
                    .catch((err) => console.error('Greška:', err));
                }}
              >
                Prikaži izveštaj
              </button>
              <button
                className="btn-danger"
                onClick={() => {
                  setShowPopup(false);
                  setSelectedUnit([]);
                  setSelectedUsers([]);
                  setPopupStep(1);
                }}
              >
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ...ostatak komponente (filteri, tabela)... */}
      {/* Naslov */}
      <h1 className="h-bordered">Evidencija Radnog Vremena</h1>
      <div style={{ textAlign: 'center', margin: '20px 0' }}>
        <input
          type="text"
          placeholder="Pretraži vozača..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ padding: 8, width: 250, fontSize: 16 }}
        />
      </div>
      {/* Dugmad filteri */}
      <div className="center-group">
        <button onClick={() => setPeriod('today')} className="button-large">
          Danas
        </button>
        <button onClick={() => setPeriod('yesterday')} className="button-large">
          Juče
        </button>
        <button onClick={() => setPeriod('month')} className="button-large">
          Ovaj mesec
        </button>
        <button onClick={() => setPeriod('year')} className="button-large">
          Ova godina
        </button>
      </div>

      {/* Tabela */}
      <div
        style={{
          margin: '20px 0',
          textAlign: 'center',
          fontWeight: 'bold',
          color: '#444',
        }}
      >
        {selectedUnit.length > 0 && (
          <span>
            Lokacije:{' '}
            {unitList
              .filter((u) => selectedUnit.includes(u.unit_id))
              .map((u) => u.unit_name)
              .join(', ')}{' '}
            |{' '}
          </span>
        )}
        {selectedUsers.length > 0 ? (
          <span>
            Korisnici:{' '}
            {userList
              .filter((u) => selectedUsers.includes(u.rfid))
              .map((u) => u.ime_vozaca)
              .join(', ')}{' '}
            |{' '}
          </span>
        ) : (
          <span>Svi korisnici | </span>
        )}
        <span>{getIntervalLabel()}</span>
      </div>
      <section>
        <div className="tbl-header">
          <table>
            <thead>
              <tr>
                <th>Vozač</th>
                <th>Dolazak</th>
                <th>Odlazak</th>
                <th>Trajanje</th>
              </tr>
            </thead>
          </table>
        </div>
        <div className="tbl-content">
          <table>
            <tbody>
              {data.length > 0 ? (
                data
                  .filter(
                    (row) =>
                      row.vozac &&
                      row.vozac.toLowerCase().includes(search.toLowerCase())
                  )
                  .map((row, i) => (
                    <tr key={i}>
                      <td>{row.vozac}</td>
                      <td>{row.dolazak}</td>
                      <td>{row.odlazak}</td>
                      <td>{row.trajanje}</td>
                    </tr>
                  ))
              ) : (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center' }}>
                    Nema podataka za izabrani period
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
