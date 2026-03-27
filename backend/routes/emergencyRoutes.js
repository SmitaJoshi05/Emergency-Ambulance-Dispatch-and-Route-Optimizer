const express = require('express');
const router = express.Router();
const {
  createEmergency,
  getActiveEmergencies,
  getEmergencyById,
  updateEmergencyStatus,
} = require('../controllers/emergencyController');
const { protect, authorize } = require('../middleware/authMiddleware');

// All emergency routes require login
router.use(protect);

router.post(
  '/',
  authorize('dispatcher', 'admin'),
  createEmergency
);

router.get(
  '/',
  authorize('dispatcher', 'admin', 'hospital_staff'),
  getActiveEmergencies
);

router.get(
  '/:id',
  authorize('dispatcher', 'admin', 'hospital_staff', 'driver'),
  getEmergencyById
);

router.patch(
  '/:id/status',
  authorize('dispatcher', 'admin'),
  updateEmergencyStatus
);

module.exports = router;