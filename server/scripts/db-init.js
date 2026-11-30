// node scripts/db-init.js               -> kreira/dopunjuje bazu i tabele (sql/001_schema.sql), podaci ostaju
// node scripts/db-init.js --reset --da  -> BRIŠE sve tabele (i stare rfid_*) pa kreira iznova
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
process.env.AUTH_DISABLED ??= 'true'; // config ne traži SESSION_SECRET za skripte
const { db } = require('../src/config');

const SVE_TABELE = [
  'odsustva', 'praznici', 'podesavanja', 'segmenti', 'prisustvo', 'ingest_stanje', 'radnici', 'grupe', 'smene', 'uredjaji',
  'rfid_log', 'rfid_drivers', 'rfid_presence', 'rfid_last_seen',
];

(async () => {
  const conn = await mysql.createConnection({ ...db, database: undefined, multipleStatements: true });
  if (process.argv.includes('--reset')) {
    if (!process.argv.includes('--da')) {
      console.log(`Ovo briše tabele ${SVE_TABELE.join(', ')} u bazi ${db.database}.`);
      console.log('Za potvrdu pokreni: npm run db:reset -- --da');
      process.exit(1);
    }
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db.database}\``);
    await conn.query(`USE \`${db.database}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of SVE_TABELE) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('-> obrisane tabele');
  }
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', '001_schema.sql'), 'utf8').replaceAll('almaks_erv_bla', db.database);
  await conn.query(sql);
  console.log(`-> šema spremna u bazi ${db.database}`);
  await conn.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
