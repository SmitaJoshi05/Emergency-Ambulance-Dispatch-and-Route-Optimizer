const columns=require('../models/schema-v5');
module.exports={version:'005-dispatch',async up(sequelize){
  const qi=sequelize.getQueryInterface(), existing=await qi.describeTable('dispatch_assignments');
  if(Object.keys(columns).some(k=>existing[k]))throw Error('Partial dispatch migration; inspect backup before retrying');
  for(const [name,field] of Object.entries(columns))await qi.addColumn('dispatch_assignments',name,field);
}};
