/* Applies schema.sql to DATABASE_URL. */
'use strict';
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL first.'); process.exit(1); }

(async () => {
  const pool = new Pool({ connectionString: url });
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await pool.end();
  console.log('schema applied');
})().catch(e => { console.error(e); process.exit(1); });
