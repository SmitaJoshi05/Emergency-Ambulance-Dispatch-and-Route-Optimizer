const columns=require('../models/schema-v9');
module.exports={version:'009-notifications',async up(sequelize){
  const qi=sequelize.getQueryInterface(),existing=await qi.describeTable('notifications');
  if(Object.keys(columns).some(k=>existing[k]))throw Error('Partial notification migration; inspect backup before retrying');
  for(const [name,field] of Object.entries(columns))await qi.addColumn('notifications',name,field);
}};
