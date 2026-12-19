const columns=require('../models/schema-v7');
module.exports={version:'007-tracking',async up(sequelize){
  const qi=sequelize.getQueryInterface(),tables=['ambulances','ambulance_location_history'];
  for(const table of tables){const existing=await qi.describeTable(table);if(Object.keys(columns).some(k=>existing[k]))throw Error('Partial tracking migration; inspect backup before retrying');}
  for(const table of tables)for(const [name,field] of Object.entries(columns))await qi.addColumn(table,name,field);
}};
