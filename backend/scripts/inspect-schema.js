const sequelize = require('../config/sequelize');
(async () => {
  const qi = sequelize.getQueryInterface();
  for (const table of await qi.showAllTables()) {
    console.log(JSON.stringify({ table, columns: await qi.describeTable(table), indexes: await qi.showIndex(table) }, null, 2));
  }
})().catch(e => { console.error(e.original?.code || e.message); process.exitCode = 1; }).finally(() => sequelize.close());
