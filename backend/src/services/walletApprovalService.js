const mongoose = require('mongoose');
const { WalletChallenge } = require('../models');
const { recoverSigner } = require('../utils/walletAuth');

const fail = (status, error, code) => ({ ok: false, status, error, code });

/**
 * Verify a MetaMask signature for a pending challenge and consume it (one-time use).
 *
 * Checks, in order:
 *  1. challenge exists, belongs to this user, has the right purpose
 *  2. not expired, not already used
 *  3. (votes only) challenge was issued for exactly this election + candidate
 *  4. signature recovers to the address the challenge was issued for
 *  5. (votes only) that address is the voter's linked wallet
 *  6. challenge is atomically marked used, so a replay is impossible
 */
const verifyChallengeSignature = async ({
  userId,
  purpose,
  challengeId,
  signature,
  electionId = null,
  candidateId = null,
  expectedAddress = null,
}) => {
  if (!challengeId || !signature) {
    return fail(400, 'MetaMask approval is required: challengeId and signature must be provided.', 'APPROVAL_MISSING');
  }
  if (!mongoose.Types.ObjectId.isValid(challengeId)) {
    return fail(400, 'Invalid challengeId.', 'APPROVAL_INVALID');
  }

  const challenge = await WalletChallenge.findOne({
    _id: challengeId,
    user_id: userId,
    purpose,
  });

  if (!challenge) {
    return fail(400, 'Approval challenge not found. Please request a new one.', 'CHALLENGE_NOT_FOUND');
  }
  if (challenge.is_used) {
    return fail(400, 'This approval has already been used. Please sign a new one.', 'CHALLENGE_USED');
  }
  if (new Date() > challenge.expires_at) {
    return fail(400, 'Approval challenge expired. Please try again.', 'CHALLENGE_EXPIRED');
  }

  if (purpose === 'APPROVE_VOTE') {
    const sameElection = challenge.election_id && String(challenge.election_id) === String(electionId);
    const sameCandidate = challenge.candidate_id && String(challenge.candidate_id) === String(candidateId);
    if (!sameElection || !sameCandidate) {
      return fail(400, 'This approval was signed for a different ballot.', 'BALLOT_MISMATCH');
    }
  }

  const signer = recoverSigner(challenge.message, signature);
  if (!signer) {
    return fail(400, 'Malformed MetaMask signature.', 'SIGNATURE_MALFORMED');
  }
  if (signer !== challenge.address) {
    return fail(401, 'Signature does not match the wallet this challenge was issued for.', 'SIGNER_MISMATCH');
  }
  if (expectedAddress && signer !== expectedAddress.toLowerCase()) {
    return fail(403, 'Signed with a wallet that is not linked to this voter account.', 'WALLET_NOT_LINKED');
  }

  // Atomic consume: only one request can flip is_used from false to true.
  const consumed = await WalletChallenge.findOneAndUpdate(
    { _id: challenge._id, is_used: false },
    { $set: { is_used: true } },
    { new: true }
  );
  if (!consumed) {
    return fail(400, 'This approval has already been used. Please sign a new one.', 'CHALLENGE_USED');
  }

  return { ok: true, signer, challengeId: String(challenge._id) };
};

module.exports = { verifyChallengeSignature };
