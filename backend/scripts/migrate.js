const { QueryTypes } = require('sequelize');
const sequelize = require('../config/sequelize');
const migrations = [require('../migrations/001-initial'),require('../migrations/002-auth')];
const pool = require('../config/db');
async function migrate() {
  const connection = await pool.getConnection();
  let locked = false;
  try {
    const [[row]] = await connection.query("SELECT GET_LOCK(CONCAT('ambulance-migrate:', LEFT(SHA2(DATABASE(),256),40)), 15) AS acquired");
    if (row.acquired !== 1) throw new Error('Migration lock unavailable');
    locked = true;
    let existing=await sequelize.getQueryInterface().showAllTables();
    const ledger=existing.includes('schema_migrations');
    const applied=ledger ? await sequelize.query('SELECT version FROM schema_migrations',{type:QueryTypes.SELECT}) : [];
    const versions=new Set(applied.map(row=>row.version));
    if([...versions].some(v=>!migrations.some(m=>m.version===v)) || (versions.has('002-auth')&&!versions.has('001-initial'))) throw Error('Unknown or inconsistent migration ledger');
    if(!versions.has('001-initial') && existing.some(t=>t!=='schema_migrations')) throw Error('Unverified existing schema or partial migration; no changes made. Back up and inspect before adopting.');
    if(!ledger) await sequelize.query('CREATE TABLE schema_migrations (version VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
    for(const migration of migrations){
      if(versions.has(migration.version)){console.log(migration.version+' already applied');continue;}
      await migration.up(sequelize);
      await sequelize.query('INSERT INTO schema_migrations(version) VALUES (?)',{replacements:[migration.version]});
      console.log('Applied '+migration.version);
    }
    existing=await sequelize.getQueryInterface().showAllTables();
    const expected=[...Object.keys(require('../models/schema-v1').tables),...Object.keys(require('../models/schema-v2').tables)];
    if(expected.some(t=>!existing.includes(t))) throw Error('Migration marked applied but tables are missing');
    if(!(await sequelize.getQueryInterface().describeTable('users')).must_change_password) throw Error('Auth column missing');
  } finally {
    try { if (locked) await connection.query("SELECT RELEASE_LOCK(CONCAT('ambulance-migrate:', LEFT(SHA2(DATABASE(),256),40)))"); }
    finally { connection.release(); }
  }
}
migrate().catch(err => { console.error('Migration failed:', err.original?.code || err.message); process.exitCode = 1; })
  .finally(async () => { await sequelize.close(); await pool.end(); });
