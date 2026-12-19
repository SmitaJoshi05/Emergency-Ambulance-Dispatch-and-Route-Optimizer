const sequelize = require('../config/sequelize');
const { tables: v1 } = require('./schema-v1');
const { tables: v2, mustChange } = require('./schema-v2');
const v3=require('./schema-v3');
const v4=require('./schema-v4');
const tables={...v1,...v2,...v4.tables,...require('./schema-v8').tables,notifications:{...v1.notifications,...require('./schema-v9')},hospital_capacity:{...v1.hospital_capacity,...require('./schema-v8').capacityColumns},route_history:{...v1.route_history,...require('./schema-v6')},dispatch_assignments:{...v1.dispatch_assignments,...require('./schema-v5')},ambulances:{...v1.ambulances,...v4.columns,...require('./schema-v7'),status:v4.status,gps_updated_at:{type:require('sequelize').DataTypes.DATE(3),allowNull:true},location_source:v4.locationSource,driver_id:{...v1.ambulances.driver_id,unique:true}},ambulance_location_history:{...v1.ambulance_location_history,...v4.historyColumns,...require('./schema-v7'),captured_at:{type:require('sequelize').DataTypes.DATE(3),allowNull:false,defaultValue:require('sequelize').Sequelize.literal('CURRENT_TIMESTAMP(3)')},source:v4.historySource},users:{...v1.users,must_change_password:mustChange},emergencies:{...v1.emergencies,status:v3.status,reference_id:v3.reference,updated_at:v3.updatedAt,cancelled_at:v3.cancelledAt},emergency_status_history:{...v1.emergency_status_history,previous_status:v3.previousStatus,new_status:v3.newStatus,reason:v3.reason}};
const models = Object.fromEntries(Object.entries(tables).map(([name, fields]) =>
  [name, sequelize.define(name, fields, { tableName: name })]));
for (const [name, fields] of Object.entries(tables)) {
  for (const [key, definition] of Object.entries(fields)) {
    if (!definition.references) continue;
    const target = definition.references.model;
    models[name].belongsTo(models[target], { foreignKey: key, as: 'rel_' + key });
    models[target].hasMany(models[name], { foreignKey: key, as: name + '_' + key });
  }
}
module.exports = { sequelize, models };
