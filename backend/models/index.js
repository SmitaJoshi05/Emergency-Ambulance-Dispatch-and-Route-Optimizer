const sequelize = require('../config/sequelize');
const { tables: v1 } = require('./schema-v1');
const { tables: v2, mustChange } = require('./schema-v2');
const tables={...v1,...v2,users:{...v1.users,must_change_password:mustChange}};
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
