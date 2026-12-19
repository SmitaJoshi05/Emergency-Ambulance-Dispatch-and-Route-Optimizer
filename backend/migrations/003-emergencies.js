const {DataTypes:D}=require('sequelize');
const s=require('../models/schema-v3');
module.exports={version:'003-emergencies',async up(sequelize){
  const qi=sequelize.getQueryInterface();
  const e=await qi.describeTable('emergencies');
  const h=await qi.describeTable('emergency_status_history');
  if(e.reference_id||e.updated_at||e.cancelled_at||h.reason||String(e.status.type).includes('cancelled'))throw Error('Partial emergency migration; inspect backup before retrying');
  await qi.addColumn('emergencies','reference_id',{type:D.STRING(36),allowNull:true});
  await qi.addColumn('emergencies','updated_at',{type:D.DATE,allowNull:true});
  await sequelize.query('UPDATE emergencies SET reference_id=UUID(), updated_at=COALESCE(resolved_at,created_at)');
  await qi.changeColumn('emergencies','reference_id',{type:D.STRING(36),allowNull:false});
  await qi.addIndex('emergencies',['reference_id'],{unique:true,name:'emergencies_reference_unique'});
  await qi.changeColumn('emergencies','updated_at',s.updatedAt);
  await qi.addColumn('emergencies','cancelled_at',s.cancelledAt);
  await qi.changeColumn('emergencies','status',s.status);
  await qi.changeColumn('emergency_status_history','previous_status',s.previousStatus);
  await qi.changeColumn('emergency_status_history','new_status',s.newStatus);
  await qi.addColumn('emergency_status_history','reason',s.reason);
}};
