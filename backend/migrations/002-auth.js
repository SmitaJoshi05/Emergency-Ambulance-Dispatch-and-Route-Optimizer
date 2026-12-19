const {tables,mustChange}=require('../models/schema-v2');
module.exports={
  version:'002-auth',
  async up(sequelize){
    const qi=sequelize.getQueryInterface();
    const existing=await qi.showAllTables();
    const users=await qi.describeTable('users');
    if(users.must_change_password || Object.keys(tables).some(name=>existing.includes(name))) throw Error('Partial auth migration detected; inspect backup before retrying');
    await qi.addColumn('users','must_change_password',mustChange);
    for(const [name,fields] of Object.entries(tables)) await qi.createTable(name,fields,{engine:'InnoDB',charset:'utf8mb4'});
    await qi.addIndex('auth_sessions',['user_id','revoked_at']);
  }
};
