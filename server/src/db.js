const mysql = require('mysql2/promise');
const { db } = require('./config');

const pool = mysql.createPool({
  ...db,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: 'Z',
  charset: 'utf8mb4',
  enableKeepAlive: true,
});

async function upit(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** fn(q) dobija q(sql, params) na istoj konekciji u transakciji */
async function transakcija(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const q = async (sql, params = []) => (await conn.query(sql, params))[0];
    const r = await fn(q);
    await conn.commit();
    return r;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = { pool, upit, transakcija };
