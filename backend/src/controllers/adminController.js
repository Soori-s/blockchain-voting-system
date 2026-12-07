const mongoose = require('mongoose');
const { Election, Candidate, Voter, User, AuditLog } = require('../models');
const web3Service = require('../services/web3Service');
const { recordAuditLog } = require('../utils/auditLogger');

/**
 * Status mapping between MongoDB status strings and Solidity contract enum:
 * 0: Created (UPCOMING)
 * 1: Active (ACTIVE)
 * 2: Concluded (CONCLUDED)
 * 3: Cancelled (CANCELLED)
 */
const STATUS_TO_CHAIN_ENUM = {
  UPCOMING: 0,
  ACTIVE: 1,
  CONCLUDED: 2,
  CANCELLED: 3,
};

/**
 * Create a new election both in MongoDB and on-chain
 */
const createElection = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { title, description, startTime, endTime } = req.body;

    if (!title || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        error: 'Title, startTime, and endTime are required.',
      });
    }

    const startTimestamp = Math.floor(new Date(startTime).getTime() / 1000);
    const endTimestamp = Math.floor(new Date(endTime).getTime() / 1000);

    if (endTimestamp <= startTimestamp) {
      return res.status(400).json({
        success: false,
        error: 'End time must be strictly after start time.',
      });
    }

    const electionUniqueId = `ELEC-${Date.now()}`;
    const onChainIdBytes32 = web3Service.toBytes32(electionUniqueId);

    // 1. Create on-chain election via Web3.js
    const onChainResult = await web3Service.createElectionOnChain(
      onChainIdBytes32,
      title,
      startTimestamp,
      endTimestamp
    );

    // 2. Persist election in MongoDB
    const election = await Election.create({
      election_id: electionUniqueId,
      title,
      description: description || '',
      start_time: new Date(startTime),
      end_time: new Date(endTime),
      status: 'UPCOMING',
      contract_address: onChainResult.transactionHash,
      created_by: req.user._id,
    });

    await recordAuditLog({
      action: 'ELECTION_CREATED',
      userId: req.user._id,
      identifier: election.election_id,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        electionId: election._id,
        txHash: onChainResult.transactionHash,
        blockNumber: onChainResult.blockNumber,
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Election created and registered on blockchain successfully.',
      election,
      onChain: onChainResult,
    });
  } catch (error) {
    console.error('[Admin createElection Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to create election: ' + error.message,
    });
  }
};

/**
 * List all elections with candidate counts
 */
const getElections = async (req, res) => {
  try {
    const elections = await Election.find().sort({ createdAt: -1 });

    const enriched = await Promise.all(
      elections.map(async (el) => {
        const candidateCount = await Candidate.countDocuments({ election_id: el._id });
        const onChainActive = await web3Service.isElectionActiveOnChain(
          web3Service.toBytes32(el.election_id)
        );
        return {
          ...el.toObject(),
          candidateCount,
          onChainActive,
        };
      })
    );

    return res.status(200).json({
      success: true,
      elections: enriched,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve elections: ' + error.message,
    });
  }
};

/**
 * Add a candidate to an election
 */
const addCandidate = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { id } = req.params;
    const { name, party, biography, avatarUrl } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        error: 'Candidate name is required.',
      });
    }

    const election = await Election.findById(id);
    if (!election) {
      return res.status(404).json({
        success: false,
        error: 'Election not found.',
      });
    }

    const onChainIdBytes32 = web3Service.toBytes32(election.election_id);

    // Register candidate on-chain
    const onChainCandidate = await web3Service.addCandidateOnChain(
      onChainIdBytes32,
      name,
      party || 'Independent'
    );

    // Save in MongoDB
    const candidate = await Candidate.create({
      election_id: election._id,
      candidate_id_on_chain: onChainCandidate.candidateId,
      name,
      party: party || 'Independent',
      biography: biography || '',
      avatar_url: avatarUrl || '',
      vote_count: 0,
    });

    await recordAuditLog({
      action: 'CANDIDATE_ADDED',
      userId: req.user._id,
      identifier: election.election_id,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        candidateId: candidate._id,
        candidateIdOnChain: onChainCandidate.candidateId,
        txHash: onChainCandidate.transactionHash,
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Candidate added and synced to smart contract.',
      candidate,
      onChain: onChainCandidate,
    });
  } catch (error) {
    console.error('[Admin addCandidate Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to add candidate: ' + error.message,
    });
  }
};

/**
 * Get all candidates for a given election
 */
const getCandidates = async (req, res) => {
  try {
    const { id } = req.params;
    const candidates = await Candidate.find({ election_id: id }).sort({ candidate_id_on_chain: 1 });
    return res.status(200).json({
      success: true,
      candidates,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve candidates: ' + error.message,
    });
  }
};

/**
 * Update election status (UPCOMING, ACTIVE, CONCLUDED, CANCELLED)
 */
const updateElectionStatus = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['UPCOMING', 'ACTIVE', 'CONCLUDED', 'CANCELLED'].includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid status. Must be UPCOMING, ACTIVE, CONCLUDED, or CANCELLED.',
      });
    }

    const election = await Election.findById(id);
    if (!election) {
      return res.status(404).json({
        success: false,
        error: 'Election not found.',
      });
    }

    const chainEnumIndex = STATUS_TO_CHAIN_ENUM[status];
    const onChainIdBytes32 = web3Service.toBytes32(election.election_id);

    // Sync status change to smart contract
    const onChainTx = await web3Service.setElectionStatusOnChain(onChainIdBytes32, chainEnumIndex);

    election.status = status;
    await election.save();

    await recordAuditLog({
      action: 'ELECTION_STATUS_CHANGED',
      userId: req.user._id,
      identifier: election.election_id,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        newStatus: status,
        onChainStatus: chainEnumIndex,
        txHash: onChainTx.transactionHash,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Election status updated to ${status} on both database and blockchain.`,
      election,
      onChainTx,
    });
  } catch (error) {
    console.error('[Admin updateElectionStatus Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to update election status: ' + error.message,
    });
  }
};

/**
 * Register a voter on-chain
 */
const registerVoterOnChain = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { voterId } = req.body;

    if (!voterId) {
      return res.status(400).json({
        success: false,
        error: 'voterId is required.',
      });
    }

    const voter = await Voter.findById(voterId).populate('user_id', 'username email');
    if (!voter) {
      return res.status(404).json({
        success: false,
        error: 'Voter not found in database.',
      });
    }

    // Call smart contract to register voter hash
    const onChainTx = await web3Service.registerVoterOnChain(voter.national_id_hash);

    voter.is_registered_on_chain = true;
    await voter.save();

    await recordAuditLog({
      action: 'VOTER_REGISTERED_ON_CHAIN',
      userId: req.user._id,
      identifier: voter.user_id?.email || voter.national_id_hash,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        voterId: voter._id,
        voterHash: onChainTx.voterHash,
        txHash: onChainTx.transactionHash,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Voter successfully registered on blockchain.',
      voter,
      onChainTx,
    });
  } catch (error) {
    console.error('[Admin registerVoterOnChain Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to register voter on chain: ' + error.message,
    });
  }
};

/**
 * List all voters
 */
const getVoters = async (req, res) => {
  try {
    const voters = await Voter.find()
      .populate('user_id', 'username email isVerified role status')
      .sort({ registered_at: -1 });

    return res.status(200).json({
      success: true,
      voters,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve voters: ' + error.message,
    });
  }
};

/**
 * List audit logs
 */
const getAuditLogs = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 50;
    const logs = await AuditLog.find()
      .populate('user_id', 'username email role')
      .sort({ timestamp: -1 })
      .limit(limit);

    return res.status(200).json({
      success: true,
      logs,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve audit logs: ' + error.message,
    });
  }
};

/**
 * Audit election tally and integrity directly on-chain via ResultAudit contract
 */
const getElectionAudit = async (req, res) => {
  try {
    const { id } = req.params;
    const election = await Election.findById(id);
    if (!election) {
      return res.status(404).json({
        success: false,
        error: 'Election not found.',
      });
    }

    const auditData = await web3Service.auditElectionOnChain(election.election_id);

    return res.status(200).json({
      success: true,
      election,
      audit: auditData,
    });
  } catch (error) {
    console.error('[Admin getElectionAudit Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to audit election: ' + error.message,
    });
  }
};

module.exports = {
  createElection,
  getElections,
  addCandidate,
  getCandidates,
  updateElectionStatus,
  registerVoterOnChain,
  getVoters,
  getAuditLogs,
  getElectionAudit,
};
