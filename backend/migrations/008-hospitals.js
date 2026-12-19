const s=require('../models/schema-v8');
module.exports={version:'008-hospitals',async up(sequelize){
  const qi=sequelize.getQueryInterface(),existing=await qi.showAllTables(),cols=await qi.describeTable('hospital_capacity');
  if(cols.verified_by||Object.keys(s.tables).some(t=>existing.includes(t)))throw Error('Partial hospital migration; inspect backup before retrying');
  await qi.addColumn('hospital_capacity','verified_by',s.capacityColumns.verified_by);
  for(const [name,fields] of Object.entries(s.tables))await qi.createTable(name,fields,{engine:'InnoDB',charset:'utf8mb4'});
  await qi.addIndex('hospital_reservations',['hospital_id','resource_kind']);
  await qi.addIndex('hospital_selection_history',['emergency_id','created_at']);
}};
