const express = require('express');
const router = express.Router();
const db = require('./db')();

function unixToSerbia(unix) {
  return new Date(unix * 1000).toLocaleString('sr-RS', {
    timeZone: 'Europe/Belgrade',
  });
}

router.get('/api/erv', async (req, res) => {
  const { period } = req.query; // "today", "yesterday", "month", "year"

  let fromUnix, toUnix;
  const now = new Date();

  switch (period) {
    case 'today': {
      fromUnix = Math.floor(
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() /
          1000
      );
      toUnix = Math.floor(now.getTime() / 1000);
      break;
    }
    case 'yesterday': {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      fromUnix = Math.floor(
        new Date(
          yesterday.getFullYear(),
          yesterday.getMonth(),
          yesterday.getDate()
        ).getTime() / 1000
      );
      toUnix = Math.floor(
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() /
          1000
      );
      break;
    }
    case 'week': {
      // Prethodna nedelja (ponedeljak-nedelja)
      const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay();
      const lastMonday = new Date(now);
      lastMonday.setDate(now.getDate() - dayOfWeek - 6);
      lastMonday.setHours(0, 0, 0, 0);
      const lastSunday = new Date(now);
      lastSunday.setDate(now.getDate() - dayOfWeek);
      lastSunday.setHours(23, 59, 59, 999);
      fromUnix = Math.floor(lastMonday.getTime() / 1000);
      toUnix = Math.floor(lastSunday.getTime() / 1000);
      break;
    }
    case 'month': {
      // Ceo prethodni mesec
      const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
      const prevYear =
        now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
      fromUnix = Math.floor(new Date(prevYear, prevMonth, 1).getTime() / 1000);
      toUnix = Math.floor(
        new Date(prevYear, prevMonth + 1, 0, 23, 59, 59, 999).getTime() / 1000
      );
      break;
    }
    case 'custom': {
      if (req.query.from) {
        const fromDate = new Date(req.query.from);
        fromDate.setHours(0, 0, 0, 0); // početak dana
        fromUnix = Math.floor(fromDate.getTime() / 1000);
      } else {
        fromUnix = null;
      }
      if (req.query.to) {
        const toDate = new Date(req.query.to);
        toDate.setHours(23, 59, 59, 999); // kraj dana
        toUnix = Math.floor(toDate.getTime() / 1000);
      } else {
        toUnix = null;
      }
      break;
    }
    default:
      return res.status(400).json({ error: 'Invalid period' });
  }

  try {
    let sql = `
      SELECT rfid, ime_vozaca, unit_id, unit_name, start_unix, end_unix
      FROM rfid_presence
      WHERE start_unix BETWEEN ? AND ?
    `;
    let params = [fromUnix, toUnix];

    if (req.query.unit_id) {
      const unitIds = req.query.unit_id.split(',');
      sql += ` AND unit_id IN (${unitIds.map(() => '?').join(',')})`;
      params.push(...unitIds);
    }
    if (req.query.rfid) {
      const rfids = req.query.rfid.split(',');
      sql += ` AND rfid IN (${rfids.map(() => '?').join(',')})`;
      params.push(...rfids);
    }

    db.query(sql, params, (err, results) => {
      if (err) return res.status(500).json({ error: err.message });

      const formatted = results
        .filter((r) => r.start_unix !== r.end_unix) // ignoriši nultu dužinu
        .map((r) => ({
          vozac: r.ime_vozaca || r.rfid,
          dolazak: unixToSerbia(r.start_unix),
          odlazak: r.end_unix ? unixToSerbia(r.end_unix) : 'Prisutan',
          trajanje: r.end_unix
            ? ((r.end_unix - r.start_unix) / 3600).toFixed(2) + ' h'
            : 'u toku',
          unit: r.unit_name,
        }));

      res.json(formatted);
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// server.js ili routes/erv.js
router.get('/api/erv-today', (req, res) => {
  try {
    const now = new Date();
    const startOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const endOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    );

    const fromUnix = Math.floor(startOfDay.getTime() / 1000);
    const toUnix = Math.floor(endOfDay.getTime() / 1000);

    const sql = `
      SELECT 
        ime_vozaca,
        rfid,
        unit_name,
        MIN(vreme_unix) AS prvi,
        MAX(vreme_unix) AS poslednji
      FROM rfid_log
      WHERE vreme_unix BETWEEN ? AND ?
      GROUP BY ime_vozaca, rfid, unit_name
      ORDER BY ime_vozaca;
    `;

    db.query(sql, [fromUnix, toUnix], (err, results) => {
      if (err) {
        console.error('Greška u upitu:', err);
        return res.status(500).json({ error: err.message });
      }

      const formatted = results.map((r) => ({
        vozac: r.ime_vozaca || r.rfid || 'Nepoznat',
        dolazak: new Date(r.prvi * 1000).toLocaleString('sr-RS'),
        odlazak: new Date(r.poslednji * 1000).toLocaleString('sr-RS'),
        trajanje: ((r.poslednji - r.prvi) / 3600).toFixed(2) + ' h',
        vozilo: r.unit_name || '-',
      }));

      res.json(formatted);
    });
  } catch (err) {
    console.error('Greška servera:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/units', async (req, res) => {
  db.query(
    'SELECT DISTINCT unit_id, unit_name FROM rfid_log WHERE unit_name IS NOT NULL',
    (err, results) => {
      // console.log('results units from rfid_log:', results);
      if (err) return res.status(500).json({ error: err.message });
      res.json(results);
    }
  );
});

router.get('/api/rfid-users', async (req, res) => {
  const unitIds = req.query.unit_id ? req.query.unit_id.split(',') : [];
  let sql =
    'SELECT DISTINCT rfid, ime_vozaca FROM rfid_log WHERE ime_vozaca IS NOT NULL';
  let params = [];
  if (unitIds.length > 0) {
    sql += ' AND unit_id IN (' + unitIds.map(() => '?').join(',') + ')';
    params = unitIds;
  }
  db.query(sql, params, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

router.get('/api/driver-status', async (req, res) => {
  const today = new Date();

  // Od 00:00 do 23:59 današnjeg dana
  const fromUnix = Math.floor(
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      0,
      0,
      0
    ).getTime() / 1000
  );
  const toUnix = Math.floor(
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      23,
      59,
      59
    ).getTime() / 1000
  );

  try {
    // 1️⃣ Svi vozači
    const drivers = await new Promise((resolve, reject) => {
      db.query('SELECT rfid, ime_vozaca FROM rfid_drivers', (err, results) => {
        if (err) return reject(err);
        resolve(results);
      });
    });

    // 2️⃣ Prvo javljanje za danas (najranije vreme po rfid)
    const arrivals = await new Promise((resolve, reject) => {
      db.query(
        `
        SELECT rfid, MIN(vreme_unix) AS arrival
        FROM rfid_log
        WHERE vreme_unix BETWEEN ? AND ?
        GROUP BY rfid
        `,
        [fromUnix, toUnix],
        (err, results) => {
          if (err) return reject(err);
          resolve(results);
        }
      );
    });

    // 3️⃣ Mapiranje dolazaka
    const arrivalMap = {};
    arrivals.forEach((a) => (arrivalMap[a.rfid] = a.arrival));

    // 4️⃣ Početak smene u 08:00
    const shiftStartUnix = Math.floor(
      new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        8,
        0,
        0
      ).getTime() / 1000
    );

    // 5️⃣ Odredi status za svakog vozača
    const statusList = drivers.map((drv) => {
      const arrival = arrivalMap[drv.rfid];
      let status = 'red'; // podrazumevano nije stigao

      if (arrival) {
        if (arrival <= shiftStartUnix) status = 'green'; // stigao pre 8h
        else status = 'yellow'; // zakasnio
      }

      return {
        rfid: drv.rfid,
        ime_vozaca: drv.ime_vozaca,
        status,
        arrival: arrival
          ? new Date(arrival * 1000).toLocaleTimeString('sr-RS')
          : null,
      };
    });

    res.json(statusList);
  } catch (err) {
    console.error('Greška u /api/driver-status:', err);
    res
      .status(500)
      .json({ error: 'Greška prilikom dohvatanja statusa vozača' });
  }
});

module.exports = router;
