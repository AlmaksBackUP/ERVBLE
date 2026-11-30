const mysql = require('mysql');

let db;

function handleDisconnect() {
  // db = mysql.createConnection({
  //   host: 'mysql384.loopia.se',
  //   user: 'almaks@a55162',
  //   password: 'AlmaksGV129',
  //   database: 'almaks_rs_db_4',
  // });
  db = mysql.createConnection({
    host: 'localhost', // Just the hostname
    port: 3306, // Port must be a number (not included in host)
    user: 'root',
    password: '',
    database: 'almaks_erv_bla',
  });

  db.connect(function (err) {
    if (err) {
      console.error('Error connecting to MySQL:', err);
      setTimeout(handleDisconnect, 2000); // Try again after 2s
    } else {
      console.log('Connected to MySQL!');
    }
  });

  db.on('error', function (err) {
    console.error('MySQL error', err);
    if (err.code === 'PROTOCOL_CONNECTION_LOST') {
      handleDisconnect();
    } else {
      throw err;
    }
  });
}

// Keep-alive ping
setInterval(() => {
  if (db) {
    db.query('SELECT 1', (err) => {
      if (err) {
        console.error('Keep-alive query error:', err);
        handleDisconnect();
      }
    });
  }
}, 60000);

handleDisconnect();

module.exports = () => db;
