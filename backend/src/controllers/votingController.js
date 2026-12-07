const mongoose = require('mongoose');
const { Election, Candidate, Voter, VoteTransaction, AuditLog } = require('../models');
const web3Service = require('../services/web3Service');
const { recordAuditLog } = require('../utils/auditLogger');
const { isApprovalRequired } = require('../utils/walletAuth');
const { verifyChallengeSignature } = require('../services/walletApprovalService');

/**
 * Cast an anonymous, tamper-proof ballot for an active election
 */
const castVote = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { electionId, candidateId } = req.body;

    if (!electionId || !candidateId) {
      return res.status(400).json({
        success: false,
        error: 'electionId and candidateId are required.',
      });
    }

    // 1. Retrieve voter profile
    const voter = await Voter.findOne({ user_id: req.user._id });
    if (!voter) {
      return res.status(403).json({
        success: false,
        error: 'No voter record associated with this account. Please complete registration.',
      });
    }

    if (!voter.eligibility_status) {
      return res.status(403).json({
        success: false,
        error: 'Voter profile is marked as ineligible to vote.',
      });
    }

    // 2. Validate election
    const election = await Election.findById(electionId);
    if (!election) {
      return res.status(404).json({
        success: false,
        error: 'Election not found.',
      });
    }

    const now = new Date();
    if (election.status !== 'ACTIVE' || now < election.start_time || now > election.end_time) {
      return res.status(400).json({
        success: false,
        error: 'Election is not currently active for voting.',
      });
    }

    // 3. Validate candidate
    const candidate = await Candidate.findOne({
      _id: candidateId,
      election_id: election._id,
    });
    if (!candidate) {
      return res.status(404).json({
        success: false,
        error: 'Candidate not found in this election.',
      });
    }

    const voterHash = voter.national_id_hash;

    // 3b. MetaMask approval: the voter must sign this exact ballot with their linked wallet
    let approvalInfo = null;
    if (isApprovalRequired()) {
      if (!voter.blockchain_address) {
        return res.status(403).json({
          success: false,
          error: 'Link your MetaMask wallet before voting.',
          code: 'WALLET_NOT_LINKED',
        });
      }

      const approval = await verifyChallengeSignature({
        userId: req.user._id,
        purpose: 'APPROVE_VOTE',
        challengeId: req.body.approval?.challengeId,
        signature: req.body.approval?.signature,
        electionId: election._id,
        candidateId: candidate._id,
        expectedAddress: voter.blockchain_address,
      });

      if (!approval.ok) {
        await recordAuditLog({
          action: 'VOTE_APPROVAL_REJECTED',
          userId: req.user._id,
          identifier: voterHash,
          status: 'FAILURE',
          ipAddress,
          userAgent,
          details: { electionId: election._id, code: approval.code },
        });
        return res.status(approval.status).json({
          success: false,
          error: approval.error,
          code: approval.code,
        });
      }
      approvalInfo = approval;
    }

    // 4. Pre-check: Ensure voter is registered on-chain
    const isEligibleOnChain = await web3Service.isVoterEligibleOnChain(voterHash);
    if (!isEligibleOnChain) {
      console.log(`[Voting Bridge] Voter hash not yet on-chain. Auto-registering on-chain...`);
      await web3Service.registerVoterOnChain(voterHash);
      voter.is_registered_on_chain = true;
      await voter.save();
    }

    // 5. Pre-check: Verify no existing vote record in MongoDB
    const existingVote = await VoteTransaction.findOne({
      election_id: election._id,
      voter_reference_hash: voterHash,
    });

    if (existingVote) {
      await recordAuditLog({
        action: 'DOUBLE_VOTE_BLOCKED_DB',
        userId: req.user._id,
        identifier: voterHash,
        status: 'WARNING',
        ipAddress,
        userAgent,
        details: {
          electionId: election._id,
          existingTxHash: existingVote.transaction_hash,
        },
      });
      return res.status(400).json({
        success: false,
        error: 'Double voting prohibited: You have already cast a vote in this election.',
        transactionHash: existingVote.transaction_hash,
      });
    }

    // 6. Pre-check: Verify no existing vote record on blockchain
    const hasVotedChain = await web3Service.hasVotedOnChain(election.election_id, voterHash);
    if (hasVotedChain) {
      await recordAuditLog({
        action: 'DOUBLE_VOTE_BLOCKED_CHAIN',
        userId: req.user._id,
        identifier: voterHash,
        status: 'WARNING',
        ipAddress,
        userAgent,
        details: { electionId: election._id },
      });
      return res.status(400).json({
        success: false,
        error: 'Double voting prohibited: Blockchain record indicates you have already voted.',
      });
    }

    // 7. Dispatch transaction to Ganache smart contract via Web3.js
    console.log(`[Voting Bridge] Submitting vote to blockchain: Election=${election.election_id}, Candidate=${candidate.candidate_id_on_chain}`);
    const receipt = await web3Service.castVoteOnChain(
      election.election_id,
      voterHash,
      candidate.candidate_id_on_chain
    );

    console.log(`[Voting Bridge] ✓ Blockchain transaction confirmed! Hash: ${receipt.transactionHash}`);

    // 8. Persist vote transaction record in MongoDB (enforced by compound unique index)
    let voteTxRecord;
    try {
      voteTxRecord = await VoteTransaction.create({
        election_id: election._id,
        voter_reference_hash: voterHash,
        transaction_hash: receipt.transactionHash,
        candidate_id_on_chain: candidate.candidate_id_on_chain,
        block_number: receipt.blockNumber,
        status: 'CONFIRMED',
        metadata: {
          candidateName: candidate.name,
          gasUsed: receipt.gasUsed.toString(),
          ...(approvalInfo && {
            approvalSigner: approvalInfo.signer,
            approvalChallengeId: approvalInfo.challengeId,
          }),
        },
      });
    } catch (dbErr) {
      if (dbErr.code === 11000) {
        console.warn(`[Voting Bridge Warning] MongoDB compound index caught race condition duplicate vote.`);
        return res.status(400).json({
          success: false,
          error: 'Double voting prohibited: Duplicate transaction caught by database index.',
        });
      }
      throw dbErr;
    }

    // 9. Increment candidate cached vote count in MongoDB
    candidate.vote_count += 1;
    await candidate.save();

    // 10. Record audit log
    await recordAuditLog({
      action: 'VOTE_CAST_SUCCESS',
      userId: req.user._id,
      identifier: voterHash,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: {
        electionId: election._id,
        candidateId: candidate._id,
        candidateName: candidate.name,
        txHash: receipt.transactionHash,
        blockNumber: receipt.blockNumber,
        approvedByWallet: approvalInfo ? approvalInfo.signer : null,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Ballot successfully cast and recorded on blockchain.',
      approvedByWallet: approvalInfo ? approvalInfo.signer : null,
      transactionHash: receipt.transactionHash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
      voterReferenceHash: voterHash,
    });
  } catch (error) {
    console.error('[Voting Bridge Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Vote processing failed: ' + error.message,
    });
  }
};

/**
 * Check if the authenticated voter has voted in a specific election
 */
const getVoterStatus = async (req, res) => {
  try {
    const { electionId } = req.params;
    const voter = await Voter.findOne({ user_id: req.user._id });

    if (!voter) {
      return res.status(404).json({
        success: false,
        error: 'Voter profile not found.',
      });
    }

    const election = await Election.findById(electionId);
    if (!election) {
      return res.status(404).json({
        success: false,
        error: 'Election not found.',
      });
    }

    const voteTx = await VoteTransaction.findOne({
      election_id: election._id,
      voter_reference_hash: voter.national_id_hash,
    });

    const hasVotedOnChain = await web3Service.hasVotedOnChain(
      election.election_id,
      voter.national_id_hash
    );

    return res.status(200).json({
      success: true,
      hasVoted: Boolean(voteTx || hasVotedOnChain),
      transactionHash: voteTx ? voteTx.transaction_hash : null,
      castAt: voteTx ? voteTx.cast_at : null,
      blockNumber: voteTx ? voteTx.block_number : null,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve voter status: ' + error.message,
    });
  }
};

/**
 * Get active and upcoming elections for voter dashboard
 */
const getActiveElections = async (req, res) => {
  try {
    const voter = await Voter.findOne({ user_id: req.user._id });
    const elections = await Election.find({ status: { $in: ['ACTIVE', 'UPCOMING', 'CONCLUDED'] } })
      .sort({ createdAt: -1 });

    const enriched = await Promise.all(
      elections.map(async (el) => {
        const candidates = await Candidate.find({ election_id: el._id }).sort({
          candidate_id_on_chain: 1,
        });

        let hasVoted = false;
        let voteRecord = null;
        if (voter) {
          voteRecord = await VoteTransaction.findOne({
            election_id: el._id,
            voter_reference_hash: voter.national_id_hash,
          });
          hasVoted = Boolean(voteRecord);
        }

        return {
          ...el.toObject(),
          candidates,
          hasVoted,
          voteRecord: voteRecord
            ? {
                transactionHash: voteRecord.transaction_hash,
                blockNumber: voteRecord.block_number,
                castAt: voteRecord.cast_at,
              }
            : null,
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

module.exports = {
  castVote,
  getVoterStatus,
  getActiveElections,
};
