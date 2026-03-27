const express = require('express');
const cors = require('cors');
require('dotenv').config();
const db = require('./config/db');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'OK', db: 'Connected' });
  } catch (err) {
    res.status(500).json({ status: 'ERROR', error: err.message });
  }
});

const authRoutes = require('./routes/authRoutes');

const emergencyRoutes = require('./routes/emergencyRoutes');


app.use('/api/auth', authRoutes);


// app.use('/api/emergencies', emergencyRoutes);
app.use('/api/emergencies', require('./routes/emergencyRoutes'));
app.use('/api/ambulances', require('./routes/ambulanceRoutes'));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));