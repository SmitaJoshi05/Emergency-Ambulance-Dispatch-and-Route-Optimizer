const db = require('../config/db');

// GET /api/ambulances
// Returns all ambulances with driver info
const getAllAmbulances = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
          a.id, a.vehicle_number, a.status,
          a.latitude, a.longitude, a.last_updated,
          u.name  AS driver_name,
          u.email AS driver_email
       FROM ambulances a
       LEFT JOIN users u ON a.driver_id = u.id
       ORDER BY a.status ASC, a.id ASC`
    );
    res.json({ count: rows.length, ambulances: rows });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// GET /api/ambulances/available
// Returns only available ambulances — used by dispatch algorithm in Sprint 2
const getAvailableAmbulances = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
          a.id, a.vehicle_number,
          a.latitude, a.longitude, a.last_updated,
          u.name AS driver_name
       FROM ambulances a
       LEFT JOIN users u ON a.driver_id = u.id
       WHERE a.status = 'available'
       ORDER BY a.id ASC`
    );
    res.json({ count: rows.length, ambulances: rows });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// GET /api/ambulances/:id
const getAmbulanceById = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
          a.*, u.name AS driver_name, u.email AS driver_email
       FROM ambulances a
       LEFT JOIN users u ON a.driver_id = u.id
       WHERE a.id = ?`,
      [req.params.id]
    );
    if (rows.length === 0)
      return res.status(404).json({ message: 'Ambulance not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// PATCH /api/ambulances/:id/status
// Who can call: driver (own vehicle), dispatcher, admin
const updateAmbulanceStatus = async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['available', 'dispatched', 'maintenance'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      message: 'status must be available, dispatched, or maintenance'
    });
  }

  try {
    const [check] = await db.query(
      'SELECT * FROM ambulances WHERE id = ?',
      [req.params.id]
    );
    if (check.length === 0)
      return res.status(404).json({ message: 'Ambulance not found' });

    // Drivers can only update their own assigned ambulance
    if (req.user.role === 'driver' && check[0].driver_id !== req.user.id) {
      return res.status(403).json({
        message: 'Drivers can only update their own ambulance status'
      });
    }

    await db.query(
      'UPDATE ambulances SET status = ? WHERE id = ?',
      [status, req.params.id]
    );

    res.json({ message: `Ambulance status updated to '${status}'` });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// PATCH /api/ambulances/:id/location
// Called by driver app to update GPS position
const updateAmbulanceLocation = async (req, res) => {
  const { latitude, longitude } = req.body;

  if (!latitude || !longitude)
    return res.status(400).json({ message: 'latitude and longitude are required' });

  try {
    const [check] = await db.query(
      'SELECT * FROM ambulances WHERE id = ?',
      [req.params.id]
    );
    if (check.length === 0)
      return res.status(404).json({ message: 'Ambulance not found' });

    if (req.user.role === 'driver' && check[0].driver_id !== req.user.id) {
      return res.status(403).json({
        message: 'Drivers can only update their own ambulance location'
      });
    }

    await db.query(
      'UPDATE ambulances SET latitude = ?, longitude = ? WHERE id = ?',
      [latitude, longitude, req.params.id]
    );

    res.json({ message: 'Location updated' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

module.exports = {
  getAllAmbulances,
  getAvailableAmbulances,
  getAmbulanceById,
  updateAmbulanceStatus,
  updateAmbulanceLocation,
};