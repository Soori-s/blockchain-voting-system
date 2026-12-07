const { Voter, Election, Candidate, VoteTransaction, WalletChallenge } = require('../models');
const {
  generateNonce,
  getChallengeExpiry,
  normalizeAddress,
  buildLinkMessage,
  buildApprovalMessage,
} = require('../utils/walletAuth');
const { verifyChallengeSignature } = require('../services/walletApprovalService');
const { recordAuditLog } = require('../utils/auditLogger');

const reqInfo = (req) => ({
  ipAddress: req.ip || req.connection?.remoteAddress,
  userAgent: req.headers['user-agent'],
});

/**
 * GET /api/wallet/status
 * Is a MetaMask wallet linked to this voter?
 */
const getWalletStatus = async (req, res) => {
  try {
    const voter = await Voter.findOne({ user_id: req.user._id });
    if (!voter) {
      return res.status(404).json({ success: false, error: 'Voter profile not found.' });
    }
    return res.status(200).json({
      success: true,
      linked: Boolean(voter.blockchain_address),
      address: voter.blockchain_address || null,
      linkedAt: voter.wallet_linked_at || null,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to read wallet status: ' + error.message });
  }
};

/**
 * POST /api/wallet/challenge
 * body: { purpose: 'LINK_WALLET' | 'APPROVE_VOTE', address, electionId?, candidateId? }
 * Returns the exact message the wallet must sign.
 */
const createChallenge = async (req, res) => {
  try {
    const { purpose, address, electionId, candidateId } = req.body;

    if (!['LINK_WALLET', 'APPROVE_VOTE'].includes(purpose)) {
      return res.status(400).json({ success: false, error: "purpose must be 'LINK_WALLET' or 'APPROVE_VOTE'." });
    }

    const voter = await Voter.findOne({ user_id: req.user._id });
    if (!voter) {
      return res.status(403).json({ success: false, error: 'No voter record associated with this account.' });
    }

    let walletAddress;
    try {
      walletAddress = normalizeAddress(address);
    } catch (e) {
      return res.status(400).json({ success: false, error: e.message });
    }

    const nonce = generateNonce();
    const issuedAt = new Date();
    const expiresAt = getChallengeExpiry();
    let message;
    const extra = {};

    if (purpose === 'LINK_WALLET') {
      if (voter.blockchain_address && process.env.ALLOW_WALLET_RELINK !== 'true') {
        return res.status(409).json({
          success: false,
          error: 'A wallet is already linked to this account. Contact an administrator to change it.',
        });
      }
      const taken = await Voter.findOne({ blockchain_address: walletAddress, _id: { $ne: voter._id } });
      if (taken) {
        return res.status(409).json({
          success: false,
          error: 'This wallet is already linked to another voter account.',
        });
      }
      message = buildLinkMessage({ address: walletAddress, nonce, issuedAt, expiresAt });
    } else {
      // APPROVE_VOTE
      if (!voter.blockchain_address) {
        return res.status(403).json({
          success: false,
          error: 'Link your MetaMask wallet before approving a ballot.',
          code: 'WALLET_NOT_LINKED',
        });
      }
      if (voter.blockchain_address !== walletAddress) {
        return res.status(403).json({
          success: false,
          error: `Wrong MetaMask account selected. Switch to ${voter.blockchain_address}.`,
          code: 'WRONG_ACCOUNT',
        });
      }
      if (!electionId || !candidateId) {
        return res.status(400).json({ success: false, error: 'electionId and candidateId are required.' });
      }

      const election = await Election.findById(electionId);
      if (!election) {
        return res.status(404).json({ success: false, error: 'Election not found.' });
      }
      const now = new Date();
      if (election.status !== 'ACTIVE' || now < election.start_time || now > election.end_time) {
        return res.status(400).json({ success: false, error: 'Election is not currently active for voting.' });
      }
      const candidate = await Candidate.findOne({ _id: candidateId, election_id: election._id });
      if (!candidate) {
        return res.status(404).json({ success: false, error: 'Candidate not found in this election.' });
      }

      message = buildApprovalMessage({
        address: walletAddress,
        nonce,
        issuedAt,
        expiresAt,
        electionTitle: election.title,
        electionId: election.election_id,
        candidateName: candidate.name,
      });
      extra.election_id = election._id;
      extra.candidate_id = candidate._id;
    }

    // Only one live challenge per user + purpose
    await WalletChallenge.updateMany(
      { user_id: req.user._id, purpose, is_used: false },
      { $set: { is_used: true } }
    );

    const challenge = await WalletChallenge.create({
      user_id: req.user._id,
      purpose,
      address: walletAddress,
      nonce,
      message,
      expires_at: expiresAt,
      ...extra,
    });

    return res.status(200).json({
      success: true,
      challengeId: challenge._id,
      message,
      expiresAt,
    });
  } catch (error) {
    console.error('[Wallet Challenge Error]', error);
    return res.status(500).json({ success: false, error: 'Failed to create challenge: ' + error.message });
  }
};

/**
 * POST /api/wallet/link
 * body: { challengeId, signature }
 * Binds the signed wallet address to the voter account.
 */
const linkWallet = async (req, res) => {
  const { ipAddress, userAgent } = reqInfo(req);
  try {
    const { challengeId, signature } = req.body;

    const voter = await Voter.findOne({ user_id: req.user._id });
    if (!voter) {
      return res.status(403).json({ success: false, error: 'No voter record associated with this account.' });
    }
    if (voter.blockchain_address && process.env.ALLOW_WALLET_RELINK !== 'true') {
      return res.status(409).json({ success: false, error: 'A wallet is already linked to this account.' });
    }

    const result = await verifyChallengeSignature({
      userId: req.user._id,
      purpose: 'LINK_WALLET',
      challengeId,
      signature,
    });

    if (!result.ok) {
      await recordAuditLog({
        action: 'WALLET_LINK_FAILED',
        userId: req.user._id,
        identifier: req.user.email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { code: result.code },
      });
      return res.status(result.status).json({ success: false, error: result.error, code: result.code });
    }

    try {
      voter.blockchain_address = result.signer;
      voter.wallet_linked_at = new Date();
      await voter.save();
    } catch (dbErr) {
      if (dbErr.code === 11000) {
        return res.status(409).json({ success: false, error: 'This wallet is already linked to another voter account.' });
      }
      throw dbErr;
    }

    await recordAuditLog({
      action: 'WALLET_LINKED',
      userId: req.user._id,
      identifier: req.user.email,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: { address: result.signer },
    });

    return res.status(200).json({
      success: true,
      message: 'MetaMask wallet linked successfully.',
      address: result.signer,
    });
  } catch (error) {
    console.error('[Wallet Link Error]', error);
    return res.status(500).json({ success: false, error: 'Failed to link wallet: ' + error.message });
  }
};

module.exports = { getWalletStatus, createChallenge, linkWallet };
