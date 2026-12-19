const columns=require('../models/schema-v6');
module.exports={version:'006-routes',async up(sequelize){
  const qi=sequelize.getQueryInterface(),existing=await qi.describeTable('route_history');
  if(Object.keys(columns).some(k=>existing[k]))throw Error('Partial route migration; inspect backup before retrying');
  for(const [name,field] of Object.entries(columns))await qi.addColumn('route_history',name,field);
}};
