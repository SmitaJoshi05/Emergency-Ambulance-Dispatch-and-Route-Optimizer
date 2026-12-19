const { QueryTypes } = require('sequelize');
const sequelize = require('../config/sequelize');
const migration = require('../migrations/001-initial');
const pool = require('../config/db');
async function migrate() {
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [[row]] = await connection.query("SELECT GET_LOCK(CONCAT('ambulance-migrate:', LEFT(SHA2(DATABASE(),256),40)), 15) AS acquired");
    if (row.acquired !== 1) throw new Error('Migration lock unavailable');
    locked = true;
    const existing = await sequelize.getQueryInterface().showAllTables();
    if (existing.includes('schema_migrations')) {
      const applied = await sequelize.query('SELECT version FROM schema_migrations', {type:QueryTypes.SELECT});
      if (applied.some(r => r.version === migration.version)) {
        const expected = Object.keys(require('../models/schema-v1').tables);
        if (expected.some(t => !existing.includes(t))) throw new Error('Migration marked applied but tables are missing');
        console.log('Migration already applied');
        return;
      }
    }
    if (existing.some(t => t !== 'schema_migrations')) throw new Error('Unverified existing schema or partial migration; no changes made. Back up and inspect before adopting.');
    await sequelize.query('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
    await migration.up(sequelize);
    await sequelize.query('INSERT INTO schema_migrations(version) VALUES (?)', {replacements:[migration.version]});
    console.log('Applied ' + migration.version);
  } finally {
    try { if (locked) await connection.query("SELECT RELEASE_LOCK(CONCAT('ambulance-migrate:', LEFT(SHA2(DATABASE(),256),40)))"); }
    finally { connection.release(); }
  }
}
migrate().catch(err => { console.error('Migration failed:', err.original?.code || err.message); process.exitCode = 1; })
  .finally(async () => { await sequelize.close(); await pool.end(); });
