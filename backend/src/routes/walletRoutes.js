const express = require('express');
const router = express.Router();

const { getWalletStatus, createChallenge, linkWallet } = require('../controllers/walletController');
const { authenticateToken } = require('../middleware/auth');

// All wallet routes require a logged-in user (password + OTP already passed)
router.use(authenticateToken);

router.get('/status', getWalletStatus);
router.post('/challenge', createChallenge);
router.post('/link', linkWallet);

module.exports = router;
