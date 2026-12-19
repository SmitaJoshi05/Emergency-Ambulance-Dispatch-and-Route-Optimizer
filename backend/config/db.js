const mysql = require('mysql2/promise');
const { config } = require('./env');
const { host, port, database, user, password } = config();
module.exports = mysql.createPool({ host, port, database, user, password, waitForConnections: true, connectionLimit: 10 });
