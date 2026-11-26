// Copies everything from the local SQLite file (data/crm.db) into the cloud PostgreSQL database.
// Usage (from the CRM folder):   npm run move-to-cloud
// Needs DATABASE_URL in the .env file. Refuses to overwrite a cloud database that already has leads
// unless you add --force.
const path = require('path');
const fs = require('fs');

(async () => {
  const { db, init, DATA_DIR, TABLES, isPg } = require('../src/db');
  if (!isPg) {
    console.error('DATABASE_URL is not set. Put your cloud database link in the .env file first.');
    process.exit(1);
  }
  const file = path.join(process.env.SQLITE_FILE ? path.dirname(process.env.SQLITE_FILE) : DATA_DIR, process.env.SQLITE_FILE ? path.basename(process.env.SQLITE_FILE) : 'crm.db');
  if (!fs.existsSync(file)) { console.error('No local database found at ' + file); process.exit(1); }

  await init(); // creates the tables in the cloud database if needed
  const existing = (await db.get('SELECT COUNT(*) AS c FROM leads')).c;
  if (existing > 0 && !process.argv.includes('--force')) {
    console.error(`The cloud database already has ${existing} leads. Nothing was changed.\nRun again with --force to REPLACE everything in the cloud with the local data.`);
    process.exit(1);
  }

  const Database = require('better-sqlite3');
  const src = new Database(file, { readonly: true });
  console.log('Copying from ' + file + ' to the cloud database...');

  await db.tx(async (t) => {
    await t.exec('TRUNCATE ' + TABLES.join(', ') + ' RESTART IDENTITY CASCADE');
    for (const table of TABLES) {
      const rows = src.prepare(`SELECT * FROM ${table}`).all();
      if (!rows.length) { console.log(`  ${table}: 0 rows`); continue; }
      const cols = Object.keys(rows[0]);
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const values = [], tuples = [];
        chunk.forEach((r, ri) => {
          tuples.push('(' + cols.map((_, ci) => '$' + (ri * cols.length + ci + 1)).join(', ') + ')');
          cols.forEach((c) => values.push(r[c] === undefined ? null : r[c]));
        });
        // raw pg placeholders, so bypass the ?/@ converter by using exec-style query on the client
        await t.all(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${tuples.join(', ')}`.replace(/\$(\d+)/g, '@p$1'),
          Object.fromEntries(values.map((v, k) => ['p' + (k + 1), v])));
      }
      if (table !== 'settings') {
        await t.exec(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 0) + 1, false)`);
      }
      console.log(`  ${table}: ${rows.length} rows`);
    }
  });
  console.log('\nDone. All your data is now in the cloud database. Start the CRM with: npm start');
  process.exit(0);
})().catch((e) => { console.error('\nMove failed: ' + e.message + '\nNothing was changed in the cloud database.'); process.exit(1); });
