const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
function config() {
  const e = process.env;
  for (const key of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!e[key]) throw new Error('Missing configuration: ' + key);
  }
  const dbPort = Number(e.DB_PORT || 3306);
  const port = Number(e.PORT || 5000);
  if (![dbPort, port].every(n => Number.isInteger(n) && n > 0 && n <= 65535)) throw new Error('Invalid port');
  const ssl = e.DB_SSL_CA ? { ca: fs.readFileSync(e.DB_SSL_CA), rejectUnauthorized: true, verifyIdentity: e.DB_SSL_VERIFY_IDENTITY !== 'false' } : undefined;
  return { ssl, host: e.DB_HOST, port: dbPort, database: e.DB_NAME, user: e.DB_USER, password: e.DB_PASSWORD, appPort: port, origin: e.CORS_ORIGIN || 'http://localhost:3000' };
}
module.exports = { config };
