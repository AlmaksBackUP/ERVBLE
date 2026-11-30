import { useEffect, useState } from 'react';
import '../ERV.css';

/**
 * ERV.jsx
 * Kompletna komponenta sa:
 * - navbar (logo, novi izveštaj, podešavanja, logout)
 * - popup wizard (1: lokacije, 2: korisnici, 3: interval)
 * - tabela i filtracija
 *
 * Ostavio sam sve tvoje originalne API pozive i logiku skoro netaknutom.
 * Ako su rute na serveru različite, prilagodi URL-ove (http://localhost:3001/api/...)
 */

export default function ERV() {
  const [data, setData] = useState([]);
  //const [period] = useState('month');

  const [showPopup, setShowPopup] = useState(false);
  const [unitList, setUnitList] = useState([]);
  const [popupStep, setPopupStep] = useState(1);
  const [userList, setUserList] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [selectedUnit, setSelectedUnit] = useState([]); // must be array
  const [search, setSearch] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [intervalStep, setIntervalStep] = useState('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // load main data (period + optional unit filter)
  // useEffect(() => {
  //   const unitParam =
  //     selectedUnit && selectedUnit.length > 0
  //       ? `&unit_id=${selectedUnit.join(',')}`
  //       : '';
  //   fetch(`http://localhost:3001/api/erv?period=${period}${unitParam}`)
  //     .then((res) => res.json())
  //     .then((json) => setData(json))
  //     .catch((err) => console.error('Greška:', err));
  // }, [period, selectedUnit]);

  useEffect(() => {
    fetch('http://localhost:3001/api/erv-today')
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch((err) => console.error('Greška:', err));
  }, []);

  // load units when popup opens
  useEffect(() => {
    if (showPopup) {
      fetch('http://localhost:3001/api/units')
        .then((res) => res.json())
        .then((json) => setUnitList(json))
        .catch((err) => {
          console.error('Greška pri učitavanju lokacija:', err);
          setUnitList([]);
        });
    }
  }, [showPopup]);

  // helper: interval label
  function getIntervalLabel() {
    const today = new Date();
    let from, to;

    if (intervalStep === 'today') {
      from = to = today;
    } else if (intervalStep === 'yesterday') {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      from = to = y;
    } else if (intervalStep === 'week') {
      // previous week (Mon-Sun)
      const dow = today.getDay() === 0 ? 7 : today.getDay();
      const lastMonday = new Date(today);
      lastMonday.setDate(today.getDate() - dow - 6);
      lastMonday.setHours(0, 0, 0, 0);
      const lastSunday = new Date(today);
      lastSunday.setDate(today.getDate() - dow);
      lastSunday.setHours(23, 59, 59, 999);
      from = lastMonday;
      to = lastSunday;
    } else if (intervalStep === 'month') {
      // previous month
      const prevMonth = today.getMonth() === 0 ? 11 : today.getMonth() - 1;
      const prevYear =
        today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
      from = new Date(prevYear, prevMonth, 1);
      to = new Date(prevYear, prevMonth + 1, 0);
    } else if (intervalStep === 'custom' && customFrom && customTo) {
      from = new Date(customFrom);
      to = new Date(customTo);
      to.setHours(23, 59, 59);
    } else {
      return '';
    }

    const format = (d) =>
      `${d.getDate().toString().padStart(2, '0')}.${(d.getMonth() + 1)
        .toString()
        .padStart(2, '0')}.${d.getFullYear()}`;
    return `Od ${format(from)} do ${format(to)}`;
  }

  // helper to fetch users for selected unit(s)
  async function fetchUsersForUnits(unitsArray) {
    try {
      const unitParam =
        unitsArray && unitsArray.length > 0
          ? `?unit_id=${unitsArray.join(',')}`
          : '';
      const res = await fetch(
        `http://localhost:3001/api/rfid-users${unitParam}`
      );
      const json = await res.json();
      return json;
    } catch (err) {
      console.error('Greška pri učitavanju korisnika:', err);
      return [];
    }
  }

  // handler: show popup and reset wizard
  function openNewReportPopup() {
    setSelectedUnit([]);
    setSelectedUsers([]);
    setPopupStep(1);
    setUnitSearch('');
    setUserSearch('');
    setShowPopup(true);
  }

  // handler: close and reset popup
  function closePopupReset() {
    setShowPopup(false);
    setPopupStep(1);
    setSelectedUnit([]);
    setSelectedUsers([]);
    setUnitSearch('');
    setUserSearch('');
  }

  // submit wizard: build query and fetch
  async function executeReportFromPopup() {
    // determine period
    let periodToSend = intervalStep;
    let from = '';
    let to = '';
    if (intervalStep === 'custom') {
      from = customFrom;
      to = customTo;
    }

    const params = new URLSearchParams();
    params.append('period', periodToSend);
    if (from) params.append('from', from);
    if (to) params.append('to', to);
    if (selectedUnit && selectedUnit.length > 0)
      params.append('unit_id', selectedUnit.join(','));
    if (selectedUsers && selectedUsers.length > 0)
      params.append('rfid', selectedUsers.join(','));

    const url = `http://localhost:3001/api/erv?${params.toString()}`;
    try {
      const res = await fetch(url);
      const json = await res.json();
      setData(json);
      setShowPopup(false);
      setPopupStep(1);
    } catch (err) {
      console.error('Greška pri izvršavanju izveštaja:', err);
      alert('Greška pri preuzimanju izveštaja. Pogledaj konzolu.');
    }
  }

  // small helper to toggle unit selection
  function toggleUnit(unitId) {
    if (!unitId && unitId !== 0) return;
    setSelectedUnit((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : [...prev, unitId]
    );
  }

  // small helper to toggle user selection
  function toggleUser(rfid) {
    if (!rfid) return;
    setSelectedUsers((prev) =>
      prev.includes(rfid) ? prev.filter((r) => r !== rfid) : [...prev, rfid]
    );
  }

  return (
    <div className="erv-page">
      {/* NAVBAR (top centered, modern) */}
      <nav className="navbar">
        <div className="navbar-left">
          <a href="#" onClick={() => window.location.reload()}>
            <img
              src="/logo.png"
              alt="Logo"
              title="Almaks"
              className="navbar-logo"
            />
          </a>
        </div>

        <div className="navbar-right">
          <button className="btn-primary" onClick={openNewReportPopup}>
            Novi izveštaj
          </button>

          <div className="dropdown">
            <button className="btn-primary">Podešavanja ▾</button>
            <div className="dropdown-content">
              <p style={{ margin: 0, fontStyle: 'italic' }}>
                Eksport izveštaja
              </p>
              <div className="export-icons">
                <div
                  className="icon excel"
                  onClick={() => alert('Export XLS')}
                  title="Izvezi u XLS"
                />
                <div
                  className="icon pdf"
                  onClick={() => alert('Export PDF')}
                  title="Izvezi u PDF"
                />
              </div>

              <hr />

              <p style={{ margin: 0 }}>
                Smene{' '}
                <span
                  className="add-shift"
                  onClick={() => alert('Kreiraj smenu')}
                >
                  ➕
                </span>
              </p>

              <table className="shift-table">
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

              <div className="assign-btn">
                <button
                  className="btn-primary"
                  onClick={() => alert('Dodeli smenu korisniku')}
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

      {/* MAIN container (glass card) */}
      <div className="erv-container">
        <h1 className="erv-title">Evidencija radnog vremena</h1>

        {/* info area: selected filters */}
        <div className="info-row">
          <div>
            {selectedUnit && selectedUnit.length > 0 ? (
              <span>
                Lokacije:&nbsp;
                {unitList
                  .filter((u) => selectedUnit.includes(u.unit_id))
                  .map((u) => u.unit_name)
                  .join(', ')}
                &nbsp;|&nbsp;
              </span>
            ) : null}
            {selectedUsers && selectedUsers.length > 0 ? (
              <span>
                Korisnici:&nbsp;
                {userList
                  .filter((u) => selectedUsers.includes(u.rfid))
                  .map((u) => u.ime_vozaca)
                  .join(', ')}
                &nbsp;|&nbsp;
              </span>
            ) : (
              <span>Svi korisnici &nbsp;|&nbsp; </span>
            )}
            <span>{getIntervalLabel()}</span>
          </div>

          <div style={{ marginLeft: 'auto' }}>
            <input
              type="text"
              placeholder="Pretraga vozača..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="search-input"
            />
          </div>
        </div>

        <section className="erv-table-section">
          <div className="erv-table-wrapper">
            <table className="erv-table">
              <thead>
                <tr>
                  <th>Vozač</th>
                  <th>Vozilo</th>
                  <th>Dolazak</th>
                  <th>Odlazak</th>
                  <th>Trajanje</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r, i) => (
                  <tr key={i}>
                    <td>{r.vozac}</td>
                    <td>{r.vozilo}</td>
                    <td>{r.dolazak}</td>
                    <td>{r.odlazak}</td>
                    <td>{r.trajanje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* POPUP WIZARD */}
      {showPopup && popupStep === 1 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <button className="popup-close" onClick={closePopupReset}>
              ×
            </button>
            <h2>1. Izaberite lokaciju (uređaj)</h2>

            <input
              type="text"
              className="popup-search"
              placeholder="Pretraži lokaciju..."
              value={unitSearch}
              onChange={(e) => setUnitSearch(e.target.value)}
            />

            <div className="popup-list">
              {unitList
                .filter(
                  (unit) =>
                    unit.unit_name &&
                    unit.unit_name
                      .toLowerCase()
                      .includes(unitSearch.toLowerCase())
                )
                .map((unit) => (
                  <label key={unit.unit_id} className="popup-list-item">
                    <input
                      type="checkbox"
                      value={unit.unit_id}
                      checked={selectedUnit.includes(unit.unit_id)}
                      onChange={() => toggleUnit(unit.unit_id)}
                    />
                    <span className="popup-list-item-text">
                      {unit.unit_name}
                    </span>
                  </label>
                ))}
            </div>

            <div className="popup-actions">
              <button
                className="btn-primary"
                onClick={async () => {
                  // load users for selected units
                  const users = await fetchUsersForUnits(selectedUnit);
                  setUserList(users);
                  setPopupStep(2);
                }}
                disabled={selectedUnit.length === 0}
              >
                Dalje
              </button>
              <button className="btn-danger" onClick={closePopupReset}>
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}

      {showPopup && popupStep === 2 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <button className="popup-close" onClick={closePopupReset}>
              ×
            </button>
            <h2>2. Izaberite korisnike (RFID)</h2>

            <input
              type="text"
              className="popup-search"
              placeholder="Pretraži korisnika..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />

            <div className="popup-controls">
              <label>
                <input
                  type="checkbox"
                  checked={selectedUsers.length === 0}
                  onChange={() => setSelectedUsers([])}
                />{' '}
                Svi korisnici
              </label>
            </div>

            <div className="popup-list">
              {userList
                .filter(
                  (user) =>
                    user.ime_vozaca &&
                    user.ime_vozaca
                      .toLowerCase()
                      .includes(userSearch.toLowerCase())
                )
                .map((user) => (
                  <label key={user.rfid} className="popup-list-item">
                    <input
                      type="checkbox"
                      value={user.rfid}
                      checked={selectedUsers.includes(user.rfid)}
                      onChange={() => toggleUser(user.rfid)}
                    />
                    <img
                      src={user.avatar || '/avatar-placeholder.png'}
                      alt="avatar"
                      className="avatar-small"
                    />
                    <div className="popup-list-item-main">
                      <div className="popup-list-item-title">
                        {user.ime_vozaca}
                      </div>
                      <div className="popup-list-item-sub">{user.rfid}</div>
                    </div>
                  </label>
                ))}
            </div>

            <div className="popup-actions">
              <button className="btn-primary" onClick={() => setPopupStep(3)}>
                Dalje
              </button>
              <button className="btn-danger" onClick={closePopupReset}>
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}

      {showPopup && popupStep === 3 && (
        <div className="popup-overlay">
          <div className="popup-content">
            <button className="popup-close" onClick={closePopupReset}>
              ×
            </button>
            <h2>3. Izaberite vremenski interval</h2>

            <div className="interval-buttons">
              <button
                className={intervalStep === 'today' ? 'btn-primary active' : ''}
                onClick={() => setIntervalStep('today')}
              >
                Danas
              </button>
              <button
                className={
                  intervalStep === 'yesterday' ? 'btn-primary active' : ''
                }
                onClick={() => setIntervalStep('yesterday')}
              >
                Juče
              </button>
              <button
                className={intervalStep === 'week' ? 'btn-primary active' : ''}
                onClick={() => setIntervalStep('week')}
              >
                Nedelja
              </button>
              <button
                className={intervalStep === 'month' ? 'btn-primary active' : ''}
                onClick={() => setIntervalStep('month')}
              >
                Mesec
              </button>
              <button
                className={
                  intervalStep === 'custom' ? 'btn-primary active' : ''
                }
                onClick={() => setIntervalStep('custom')}
              >
                Ručno
              </button>
            </div>

            {intervalStep === 'custom' && (
              <div className="custom-date-row">
                <label>
                  Od:{' '}
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </label>
                <label>
                  Do:{' '}
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </label>
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <strong>{getIntervalLabel()}</strong>
            </div>

            <div className="popup-actions">
              <button className="btn-primary" onClick={executeReportFromPopup}>
                Prikaži izveštaj
              </button>
              <button className="btn-danger" onClick={closePopupReset}>
                Otkaži
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
