const express = require('express');
const router = express.Router();

const {
  createElection,
  getElections,
  addCandidate,
  getCandidates,
  updateElectionStatus,
  registerVoterOnChain,
  getVoters,
  getAuditLogs,
  getElectionAudit,
} = require('../controllers/adminController');

const { authenticateToken, requireRole } = require('../middleware/auth');

// All Admin routes require valid JWT and 'admin' role
router.use(authenticateToken, requireRole('admin'));

// Election Management
router.post('/elections', createElection);
router.get('/elections', getElections);
router.patch('/elections/:id/status', updateElectionStatus);
router.get('/elections/:id/audit', getElectionAudit);

// Candidate Management
router.post('/elections/:id/candidates', addCandidate);
router.get('/elections/:id/candidates', getCandidates);

// Voter Management
router.get('/voters', getVoters);
router.post('/voters/register-chain', registerVoterOnChain);

// Audit Logs
router.get('/audit-logs', getAuditLogs);

module.exports = router;
