const express = require('express');
const router = express.Router();
const {
  getAllAmbulances,
  getAvailableAmbulances,
  getAmbulanceById,
  updateAmbulanceStatus,
  updateAmbulanceLocation,
} = require('../controllers/ambulanceController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

router.get(
  '/',
  authorize('dispatcher', 'admin', 'hospital_staff'),
  getAllAmbulances
);

router.get(
  '/available',
  authorize('dispatcher', 'admin'),
  getAvailableAmbulances
);

router.get(
  '/:id',
  authorize('dispatcher', 'admin', 'driver'),
  getAmbulanceById
);

router.patch(
  '/:id/status',
  authorize('dispatcher', 'admin', 'driver'),
  updateAmbulanceStatus
);

router.patch(
  '/:id/location',
  authorize('driver', 'dispatcher', 'admin'),
  updateAmbulanceLocation
);

module.exports = router;