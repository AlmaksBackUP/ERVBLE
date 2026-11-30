// pm2: jedan proces, restart pri padu i posle reboot-a (pm2 startup + pm2 save)
const fs = require('fs');
const path = require('path');

// ERVBLE ima svoj Node 22 u /opt/ervbl-node/current (ostale aplikacije na serveru ostaju na svom Node-u)
const NODE = process.env.ERVBL_NODE || '/opt/ervbl-node/current/bin/node';

module.exports = {
  apps: [
    {
      name: 'ervbl',
      cwd: path.join(__dirname, '..', 'server'),
      script: 'src/index.js',
      interpreter: fs.existsSync(NODE) ? NODE : 'node',
      exec_mode: 'fork',
      instances: 1, // samo jedan: čitanje iz Wialona ne sme da radi duplo
      env: { NODE_ENV: 'production' },
      max_memory_restart: '300M',
      time: true, // vreme u logovima
    },
  ],
};
