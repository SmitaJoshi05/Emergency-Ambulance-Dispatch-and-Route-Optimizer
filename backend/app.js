const express = require('express');
const cors = require('cors');
const { config } = require('./config/env');
const db = require('./config/db');
function createApp({ database = db } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.use((req,res,next)=>{
    res.set('X-Content-Type-Options','nosniff');
    if(req.path.toLowerCase()==='/api'||req.path.toLowerCase().startsWith('/api/'))res.set('Cache-Control','no-store');
    next();
  });
  app.use(cors({ origin: config().origin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.get('/health', async (req, res) => {
    try {
      await database.query('SELECT 1');
      res.json({ status: 'OK', db: 'Connected' });
    } catch {
      res.status(503).json({ status: 'ERROR', db: 'Unavailable' });
    }
  });
  app.use('/api/auth', require('./routes/authRoutes')());
  app.use('/api/emergencies', require('./routes/emergencyRoutes'));
  app.use('/api/ambulances', require('./routes/ambulanceRoutes'));
  app.use('/api/hospitals', require('./routes/hospitalRoutes'));
  app.use('/api/notifications', require('./routes/notificationRoutes'));
  app.use('/api/operations', require('./routes/operationRoutes'));
  app.use('/api/tracking', require('./routes/trackingRoutes'));
  app.use('/api', require('./routes/analyticsRoutes'));
  app.use((req, res) => res.status(404).json({ message: 'Not found' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(JSON.stringify({ event: 'request_error', method: req.method, code: err.code || 'INTERNAL_ERROR' }));
    res.status(status).json({ message: status === 500 ? 'Server error' : (err.type === 'entity.parse.failed' ? 'Invalid JSON' : err.message) });
  });
  return app;
}
module.exports = { createApp };
