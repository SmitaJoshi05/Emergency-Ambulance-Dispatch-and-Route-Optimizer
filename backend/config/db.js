const mysql = require('mysql2/promise');
const { config } = require('./env');
const { host, port, database, user, password, ssl } = config();
module.exports = mysql.createPool({ host, port, database, user, password, ...(ssl ? {ssl} : {}), waitForConnections: true, connectionLimit: 10, timezone: 'Z' });
