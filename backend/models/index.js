const sequelize = require('../config/sequelize');
const { tables: v1 } = require('./schema-v1');
const { tables: v2, mustChange } = require('./schema-v2');
const v3=require('./schema-v3');
const tables={...v1,...v2,users:{...v1.users,must_change_password:mustChange},emergencies:{...v1.emergencies,status:v3.status,reference_id:v3.reference,updated_at:v3.updatedAt,cancelled_at:v3.cancelledAt},emergency_status_history:{...v1.emergency_status_history,previous_status:v3.previousStatus,new_status:v3.newStatus,reason:v3.reason}};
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
