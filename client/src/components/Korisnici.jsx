import { useEffect, useState } from 'react';
import '../ERV.css';

export default function Korisnici() {
  const [drivers, setDrivers] = useState([]);

  useEffect(() => {
    fetch('http://localhost:3001/api/driver-status')
      .then((res) => res.json())
      .then((json) => setDrivers(json))
      .catch((err) => {
        alert('Greška pri učitavanju podataka o vozačima: ' + err.message);
        return setDrivers([]);
      });
  }, []);

  return (
    <div className="korisnici-page">
      <h1 className="erv-title">Status dolaska vozača za danas</h1>
      <table className="erv-table">
        <thead>
          <tr>
            <th>Vozač</th>
            <th>Status</th>
            <th>Vreme dolaska</th>
          </tr>
        </thead>
        <tbody>
          {drivers.map((drv) => (
            <tr key={drv.rfid}>
              <td>{drv.ime_vozaca}</td>
              <td>
                <span
                  style={{
                    display: 'inline-block',
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background:
                      drv.status === 'green'
                        ? '#4caf50'
                        : drv.status === 'yellow'
                        ? '#ffeb3b'
                        : '#f44336',
                    border: '1px solid #888',
                  }}
                  title={
                    drv.status === 'green'
                      ? 'Stigao na vreme'
                      : drv.status === 'yellow'
                      ? 'Kasnio'
                      : 'Nije stigao'
                  }
                ></span>
              </td>
              <td>{drv.arrival || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
