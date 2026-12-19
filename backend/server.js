const { config } = require('./config/env');
const db = require('./config/db');
const { createApp } = require('./app');
async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  await db.query('SELECT 1');
  const server = createApp().listen(config().appPort, () => console.log(JSON.stringify({ event:'server_started', port:config().appPort })));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close(async () => { await db.end(); }));
}
start().catch(async err => { console.error('Startup failed:', err.code || err.message); await db.end(); process.exitCode=1; });
