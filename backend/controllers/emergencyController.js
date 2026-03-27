const db = require('../config/db');

// POST /api/emergencies
// Who can call: dispatcher, admin
const createEmergency = async (req, res) => {
  const { patient_name, location_address, latitude, longitude, severity } = req.body;

  if (!latitude || !longitude || !severity) {
    return res.status(400).json({
      message: 'latitude, longitude and severity are required'
    });
  }

  const validSeverities = ['low', 'medium', 'critical'];
  if (!validSeverities.includes(severity)) {
    return res.status(400).json({
      message: 'severity must be low, medium, or critical'
    });
  }

  try {
    const [result] = await db.query(
      `INSERT INTO emergencies
        (created_by, patient_name, location_address, latitude, longitude, severity, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [
        req.user.id,
        patient_name || null,
        location_address || null,
        latitude,
        longitude,
        severity,
      ]
    );

    const [rows] = await db.query(
      'SELECT * FROM emergencies WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      message: 'Emergency created successfully',
      emergency: rows[0],
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// GET /api/emergencies
// Who can call: dispatcher, admin, hospital_staff
// Returns all non-resolved emergencies, critical ones first
const getActiveEmergencies = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
          e.*,
          u.name  AS created_by_name,
          a.vehicle_number AS ambulance_number,
          h.name  AS hospital_name
       FROM emergencies e
       LEFT JOIN users      u ON e.created_by           = u.id
       LEFT JOIN ambulances a ON e.assigned_ambulance_id = a.id
       LEFT JOIN hospitals  h ON e.assigned_hospital_id  = h.id
       WHERE e.status != 'resolved'
       ORDER BY
         FIELD(e.severity, 'critical', 'medium', 'low'),
         e.created_at DESC`
    );

    res.json({ count: rows.length, emergencies: rows });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// GET /api/emergencies/:id
// Who can call: dispatcher, admin, hospital_staff, driver
const getEmergencyById = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
          e.*,
          u.name  AS created_by_name,
          a.vehicle_number AS ambulance_number,
          h.name  AS hospital_name
       FROM emergencies e
       LEFT JOIN users      u ON e.created_by           = u.id
       LEFT JOIN ambulances a ON e.assigned_ambulance_id = a.id
       LEFT JOIN hospitals  h ON e.assigned_hospital_id  = h.id
       WHERE e.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0)
      return res.status(404).json({ message: 'Emergency not found' });

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// PATCH /api/emergencies/:id/status
// Who can call: dispatcher, admin
const updateEmergencyStatus = async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['pending', 'dispatched', 'resolved'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      message: 'status must be pending, dispatched, or resolved'
    });
  }

  try {
    const [check] = await db.query(
      'SELECT id FROM emergencies WHERE id = ?',
      [req.params.id]
    );
    if (check.length === 0)
      return res.status(404).json({ message: 'Emergency not found' });

    await db.query(
      'UPDATE emergencies SET status = ? WHERE id = ?',
      [status, req.params.id]
    );

    res.json({ message: `Emergency status updated to '${status}'` });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

module.exports = {
  createEmergency,
  getActiveEmergencies,
  getEmergencyById,
  updateEmergencyStatus,
};