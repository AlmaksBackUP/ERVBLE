// ervbla.js
const db = require('./db')();
const express = require('express');
const app = express();
const ervRoutes = require('./erv'); // novi router
const cors = require('cors');
app.use(cors());
const {
  Login,
  AllVehicles,
  AllDrivers,
  MainReport,
  Report,
  getReportInfo,
} = require('./wialon');

app.use(express.json());
app.use(ervRoutes);
let vehicleNameMap = {};

async function refreshSessionAndFetch() {
  try {
    console.log('=== START ELT TEST ===');
    //const vehiclesID = 28977914; // 1 test BLE (hardkodovano razi brzeg responsa)
    const templateID = 3; // Evodencija radnog vremena (hardkodovano razi brzeg responsa)
    // 1. Login
    const { username, resId, eid } = await Login(process.env.TOKEN);
    //console.log('Ulogovan:', username, 'EID:', eid, 'Resource:', resId);

    // 2.1 Svi dostupni vozaci
    //const drivers = await AllDrivers(eid);
    // 2. Svi dostupni automobili
    const vehicles = await AllVehicles(eid);
    const vehiclesID = vehicles[0].id;
    vehicleNameMap = {}; // Resetuj mapu
    vehicles.forEach((v) => {
      vehicleNameMap[v.id] = v.name;
    });
    // 3. Nađi template "Isplativost vozila"
    // const reportTemplateId = await MainReport(eid);
    // console.log('Template ID:', reportTemplateId);

    // 3. Pokreni report za vozilo
    const testVremeOd = Math.floor(Date.now() / 1000) - 60 * 30; // poslednjih 24h
    const testVremeDo = Math.floor(Date.now() / 1000);

    const reportData = await Report(
      eid,
      resId,
      templateID,
      vehiclesID,
      testVremeOd,
      testVremeDo
    );

    if (reportData) {
      const Info = await getReportInfo(
        eid,
        reportData.indexStart,
        reportData.indexEnd
      );
      if (Info && Array.isArray(Info)) {
        await upisiRFIDuBazu(Info);
        console.log('Upisan report!');
      }
      if (Info && Array.isArray(Info)) {
        await upisiRFIDOverwrite(Info); // <-- koristi ovu funkciju
        console.log('Upisan report!');
      }
    }
  } catch (err) {
    console.error('Greška u periodičnom ELT:', err);
  }
}

async function saveDriversToDb(drivers) {
  for (const drv of drivers) {
    await new Promise((resolve, reject) => {
      db.query(
        `INSERT INTO rfid_drivers (rfid, ime_vozaca, unit_id)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           ime_vozaca = VALUES(ime_vozaca),
           unit_id = VALUES(unit_id)`,
        [drv.rfd, drv.name, drv.unit_id],
        (err) => {
          if (err) return reject(err);
          resolve();
        }
      );
    });
  }
  console.log('Vozači su upisani/azurirani u rfid_drivers!');
}

async function upisiRFIDuBazu(reportRows) {
  for (const row of reportRows) {
    const vreme_str = row.c[0];
    const vreme_unix = row.c[2].v;
    const unit_id = row.c[2].u;
    const unit_name = vehicleNameMap[unit_id] || '';
    const rfidRaw = row.c[3];
    const rfid = rfidRaw.split(' ')[0];

    const ime = await new Promise((resolve, reject) => {
      db.query(
        'SELECT ime_vozaca FROM rfid_drivers WHERE rfid = ?',
        [rfid],
        (err, results) => {
          if (err) return reject(err);
          resolve(results[0] ? results[0].ime_vozaca : null);
        }
      );
    });

    // Provera da li već postoji zapis
    const rows = await new Promise((resolve, reject) => {
      db.query(
        'SELECT id FROM rfid_log WHERE vreme_unix = ? AND rfid = ? AND unit_id = ? AND unit_name = ?',
        [vreme_unix, rfid, unit_id, unit_name],
        (err, results) => {
          if (err) return reject(err);
          resolve(results);
        }
      );
    });

    if (rows.length === 0) {
      // Upis novog zapisa
      await new Promise((resolve, reject) => {
        db.query(
          'INSERT INTO rfid_log (vreme_unix, vreme_str, rfid, ime_vozaca, unit_id, unit_name) VALUES (?, ?, ?, ?, ?, ?)',
          [vreme_unix, vreme_str, rfid, ime, unit_id, unit_name],
          (err) => {
            if (err) return reject(err);
            resolve();
          }
        );
      });
      // console.log('Upisan:', vreme_str, vreme_unix, rfid, ime, unit_id);
    }
  }
}

async function upisiRFIDOverwrite(reportRows) {
  const PAUSE_LIMIT = 10 * 60; // 10 minuta u sekundama
  for (const row of reportRows) {
    const vreme_unix = row.c[2].v;
    const unit_id = row.c[2].u;
    const unit_name = vehicleNameMap[unit_id] || '';
    const rfidRaw = row.c[3];
    const rfid = rfidRaw.split(' ')[0];

    const ime = await new Promise((resolve, reject) => {
      db.query(
        'SELECT ime_vozaca FROM rfid_drivers WHERE rfid = ?',
        [rfid],
        (err, results) => {
          if (err) return reject(err);
          resolve(results[0] ? results[0].ime_vozaca : null);
        }
      );
    });

    // 1. Proveri poslednje javljanje
    const last = await new Promise((resolve, reject) => {
      db.query(
        'SELECT * FROM rfid_last_seen WHERE rfid = ? AND unit_id = ? AND unit_name = ?',
        [rfid, unit_id, unit_name],
        (err, results) => {
          if (err) return reject(err);
          resolve(results[0]);
        }
      );
    });

    if (!last) {
      // Prvo javljanje - upiši u obe tabele
      await new Promise((resolve, reject) => {
        db.query(
          `INSERT INTO rfid_last_seen (rfid, ime_vozaca, unit_id, last_seen_unix, unit_name)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       ime_vozaca = VALUES(ime_vozaca),
       last_seen_unix = VALUES(last_seen_unix),
       unit_name = VALUES(unit_name)`,
          [rfid, ime, unit_id, vreme_unix, unit_name],
          (err) => {
            if (err) return reject(err);
            resolve();
          }
        );
      });
      await new Promise((resolve, reject) => {
        db.query(
          'INSERT INTO rfid_presence (rfid, ime_vozaca, unit_id, start_unix, unit_name) VALUES (?, ?, ?, ?, ?)',
          [rfid, ime, unit_id, vreme_unix, unit_name],
          (err) => {
            if (err) return reject(err);
            resolve();
          }
        );
      });
    } else {
      // Proveri razliku u vremenu
      const diff = vreme_unix - last.last_seen_unix;
      if (diff <= PAUSE_LIMIT) {
        // Overwrite poslednje javljanje
        await new Promise((resolve, reject) => {
          db.query(
            'UPDATE rfid_last_seen SET last_seen_unix = ? WHERE rfid = ? AND unit_id = ? AND unit_name = ?',
            [vreme_unix, rfid, unit_id, unit_name],
            (err) => {
              if (err) return reject(err);
              resolve();
            }
          );
        });
      } else {
        // Pauza - zatvori prethodni interval i otvori novi
        await new Promise((resolve, reject) => {
          db.query(
            'UPDATE rfid_presence SET end_unix = ? WHERE rfid = ? AND unit_id = ? AND unit_name = ? AND end_unix IS NULL',
            [last.last_seen_unix, rfid, unit_id, unit_name],
            (err) => {
              if (err) return reject(err);
              resolve();
            }
          );
        });
        await new Promise((resolve, reject) => {
          db.query(
            'UPDATE rfid_last_seen SET last_seen_unix = ? WHERE rfid = ? AND unit_id = ? AND unit_name = ?',
            [vreme_unix, rfid, unit_id, unit_name],
            (err) => {
              if (err) return reject(err);
              resolve();
            }
          );
        });
        await new Promise((resolve, reject) => {
          db.query(
            'INSERT INTO rfid_presence (rfid, ime_vozaca, unit_id, start_unix, unit_name) VALUES (?, ?, ?, ?, ?)',
            [rfid, ime, unit_id, vreme_unix, unit_name],
            (err) => {
              if (err) return reject(err);
              resolve();
            }
          );
        });
      }
    }
  }
}

function utcToSerbiaDate(unix) {
  return new Date(unix * 1000).toLocaleString('sr-RS', {
    timeZone: 'Europe/Belgrade',
  });
}
function isInShift(vreme_unix, from_time, from_min, to_time, to_min) {
  const date = new Date(vreme_unix * 1000);
  // Lokalizuj u srpsku vremensku zonu
  const options = { timeZone: 'Europe/Belgrade', hour12: false };
  const lokalniSat = Number(
    date.toLocaleString('en-GB', { ...options, hour: '2-digit' })
  );
  const lokalniMin = Number(
    date.toLocaleString('en-GB', { ...options, minute: '2-digit' })
  );

  // Početak i kraj smene u minutima
  const shiftStart = from_time * 60 + (from_min || 0);
  const shiftEnd = to_time * 60 + (to_min || 0);
  const eventTime = lokalniSat * 60 + lokalniMin;

  return eventTime >= shiftStart && eventTime < shiftEnd;
}

(async () => {
  // Prvo pokretanje
  await refreshSessionAndFetch();

  // Osveži vozače iz Wialon API-ja i upiši u bazu
  const { eid } = await Login(process.env.TOKEN);
  const drivers = await AllDrivers(eid);
  await saveDriversToDb(drivers);

  // Periodično pokretanje na 30 minuta
  setInterval(refreshSessionAndFetch, 30 * 60 * 1000);

  // Osvežavanje vozača jednom dnevno (24h)
  setInterval(async () => {
    const { eid } = await Login(process.env.TOKEN);
    const drivers = await AllDrivers(eid);
    await saveDriversToDb(drivers);
    console.log('Vozači osveženi (1x dnevno)');
  }, 24 * 60 * 60 * 1000);
})();

app.listen(3001, () => console.log('API running on port 3001'));
