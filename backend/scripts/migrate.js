const { QueryTypes } = require('sequelize');
const sequelize = require('../config/sequelize');
const migrations = [require('../migrations/001-initial'),require('../migrations/002-auth'),require('../migrations/003-emergencies'),require('../migrations/004-ambulances'),require('../migrations/005-dispatch'),require('../migrations/006-routes'),require('../migrations/007-tracking'),require('../migrations/008-hospitals'),require('../migrations/009-notifications')];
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
    if([...versions].some(v=>!migrations.some(m=>m.version===v)) || (versions.has('002-auth')&&!versions.has('001-initial'))||(versions.has('003-emergencies')&&!versions.has('002-auth'))||(versions.has('004-ambulances')&&!versions.has('003-emergencies'))||(versions.has('005-dispatch')&&!versions.has('004-ambulances'))||(versions.has('006-routes')&&!versions.has('005-dispatch'))||(versions.has('007-tracking')&&!versions.has('006-routes'))||(versions.has('008-hospitals')&&!versions.has('007-tracking'))||(versions.has('009-notifications')&&!versions.has('008-hospitals'))) throw Error('Unknown or inconsistent migration ledger');
    if(!versions.has('001-initial') && existing.some(t=>t!=='schema_migrations')) throw Error('Unverified existing schema or partial migration; no changes made. Back up and inspect before adopting.');
    if(versions.has('001-initial')&&Object.keys(require('../models/schema-v1').tables).some(t=>!existing.includes(t)))throw Error('Initial schema incomplete');
    if(versions.has('002-auth')&&(Object.keys(require('../models/schema-v2').tables).some(t=>!existing.includes(t))||!(await sequelize.getQueryInterface().describeTable('users')).must_change_password))throw Error('Auth schema incomplete');
    if(versions.has('003-emergencies')&&!(await sequelize.getQueryInterface().describeTable('emergencies')).reference_id)throw Error('Emergency schema incomplete');
    if(!ledger) await sequelize.query('CREATE TABLE schema_migrations (version VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
    for(const migration of migrations){
      if(versions.has(migration.version)){console.log(migration.version+' already applied');continue;}
      await migration.up(sequelize);
      await sequelize.query('INSERT INTO schema_migrations(version) VALUES (?)',{replacements:[migration.version]});
      console.log('Applied '+migration.version);
    }
    existing=await sequelize.getQueryInterface().showAllTables();
    const expected=[...Object.keys(require('../models/schema-v1').tables),...Object.keys(require('../models/schema-v2').tables),...Object.keys(require('../models/schema-v4').tables),...Object.keys(require('../models/schema-v8').tables)];
    if(expected.some(t=>!existing.includes(t))) throw Error('Migration marked applied but tables are missing');
    if(!(await sequelize.getQueryInterface().describeTable('users')).must_change_password) throw Error('Auth column missing');
    const e=await sequelize.getQueryInterface().describeTable('emergencies');
    if(!e.reference_id||!e.updated_at||!e.cancelled_at||!String(e.status.type).includes('cancelled')||!(await sequelize.getQueryInterface().describeTable('emergency_status_history')).reason)throw Error('Emergency schema incomplete');
    const a=await sequelize.getQueryInterface().describeTable('ambulances');
    if(!a.vehicle_type||!a.gps_captured_at||!String(a.status.type).includes('breakdown'))throw Error('Ambulance schema incomplete');
    const d=await sequelize.getQueryInterface().describeTable('dispatch_assignments');
    if(!d.requirements||!d.override_reason)throw Error('Dispatch schema incomplete');
    const r=await sequelize.getQueryInterface().describeTable('route_history');
    if(!r.leg||!r.context||!r.steps||!r.alternatives)throw Error('Route schema incomplete');
    for(const table of ['ambulances','ambulance_location_history']){const t=await sequelize.getQueryInterface().describeTable(table);if(Object.keys(require('../models/schema-v7')).some(k=>!t[k]))throw Error('Tracking schema incomplete');}
    if(!(await sequelize.getQueryInterface().describeTable('hospital_capacity')).verified_by)throw Error('Hospital schema incomplete');
    const n=await sequelize.getQueryInterface().describeTable('notifications');if(!n.emergency_id||!n.priority)throw Error('Notification schema incomplete');
  } finally {
    try { if (locked) await connection.query("SELECT RELEASE_LOCK(CONCAT('ambulance-migrate:', LEFT(SHA2(DATABASE(),256),40)))"); }
    finally { connection.release(); }
  }
}
migrate().catch(err => { console.error('Migration failed:', err.original?.code || err.message); process.exitCode = 1; })
  .finally(async () => { await sequelize.close(); await pool.end(); });
