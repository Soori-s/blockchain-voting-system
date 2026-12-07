const express = require('express');
const router = express.Router();

const {
  register,
  login,
  requestOtp,
  verifyOtp,
  getMe,
} = require('../controllers/authController');

const { authenticateToken } = require('../middleware/auth');

// Public Auth Endpoints
router.post('/register', register);
router.post('/login', login);
router.post('/request-otp', requestOtp);
router.post('/verify-otp', verifyOtp);

// Protected Auth Endpoints
router.get('/me', authenticateToken, getMe);

module.exports = router;
