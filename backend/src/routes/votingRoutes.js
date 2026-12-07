const express = require('express');
const router = express.Router();

const {
  castVote,
  getVoterStatus,
  getActiveElections,
} = require('../controllers/votingController');

const { authenticateToken } = require('../middleware/auth');

// All voting routes require authenticated token
router.use(authenticateToken);

// Voter operations
router.post('/vote', castVote);
router.get('/elections', getActiveElections);
router.get('/status/:electionId', getVoterStatus);

module.exports = router;
