const { Sequelize } = require('sequelize');
const { config } = require('./env');
const { host, port, database, user, password, ssl } = config();
module.exports = new Sequelize(database, user, password, {
  host, port, dialect: 'mysql', ...(ssl ? {dialectOptions:{ssl}} : {}), logging: false, timezone: '+00:00',
  define: { timestamps: false, freezeTableName: true },
});
