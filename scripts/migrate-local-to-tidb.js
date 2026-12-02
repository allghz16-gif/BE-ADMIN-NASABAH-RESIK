require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const source = mysql.createPool({
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '',
  database: 'resik',
  waitForConnections: true,
  connectionLimit: 2,
});

const target = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  waitForConnections: true,
  connectionLimit: 2,
});

const quote = (value) => `\`${String(value).replace(/`/g, '``')}\``;

async function tables(db) {
  const [rows] = await db.query('SHOW TABLES');
  return rows.map((row) => Object.values(row)[0]);
}

async function rowsFor(db, table) {
  const [rows] = await db.query(`SELECT * FROM ${quote(table)}`);
  return rows;
}

async function columnsFor(db, table) {
  const [rows] = await db.query(`SHOW COLUMNS FROM ${quote(table)}`);
  return rows;
}

async function snapshot(db, tableNames) {
  const result = {};
  for (const table of tableNames) result[table] = await rowsFor(db, table);
  return result;
}

async function main() {
  const sourceTables = await tables(source);
  const targetTables = new Set(await tables(target));
  const missing = sourceTables.filter((table) => !targetTables.has(table));
  if (missing.length) throw new Error(`Tabel belum ada di TiDB: ${missing.join(', ')}`);

  const sourceSnapshot = await snapshot(source, sourceTables);
  const targetSnapshot = await snapshot(target, sourceTables);
  const counts = Object.fromEntries(sourceTables.map((table) => [table, sourceSnapshot[table].length]));
  console.log('SOURCE_COUNTS=' + JSON.stringify(counts));

  if (process.argv.includes('--dry-run')) {
    console.log('DRY_RUN=true');
    return;
  }

  const backupDir = path.join(process.cwd(), 'migration-backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `tidb-before-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), tables: targetSnapshot }, null, 2));
  console.log('TARGET_BACKUP=' + backupPath);

  await target.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const table of sourceTables) {
      const rows = sourceSnapshot[table];
      if (!rows.length) continue;
      const columns = await columnsFor(source, table);
      const names = columns.map((column) => column.Field);
      const primaryKeys = new Set(columns.filter((column) => column.Key === 'PRI').map((column) => column.Field));
      const assignments = names
        .filter((name) => !primaryKeys.has(name))
        .map((name) => `${quote(name)} = VALUES(${quote(name)})`);
      const updates = assignments.length ? assignments.join(', ') : `${quote(names[0])} = ${quote(names[0])}`;
      const columnSql = names.map(quote).join(', ');

      for (let offset = 0; offset < rows.length; offset += 100) {
        const chunk = rows.slice(offset, offset + 100);
        const placeholders = chunk.map(() => `(${names.map(() => '?').join(', ')})`).join(', ');
        const values = chunk.flatMap((row) => names.map((name) => row[name]));
        await target.query(
          `INSERT INTO ${quote(table)} (${columnSql}) VALUES ${placeholders} ON DUPLICATE KEY UPDATE ${updates}`,
          values
        );
      }
      console.log(`MIGRATED ${table}: ${rows.length}`);
    }
  } finally {
    await target.query('SET FOREIGN_KEY_CHECKS = 1');
  }

  console.log('MIGRATION_COMPLETE=true');
}

main()
  .catch((error) => {
    console.error('MIGRATION_FAILED:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await source.end();
    await target.end();
  });
