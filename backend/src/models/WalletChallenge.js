const mongoose = require('mongoose');

/**
 * One-time challenge that a voter must sign with MetaMask.
 * Used for two purposes:
 *   LINK_WALLET  - prove the voter owns the wallet they want to link
 *   APPROVE_VOTE - approve one specific ballot (election + candidate)
 */
const WalletChallengeSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['LINK_WALLET', 'APPROVE_VOTE'],
      required: true,
    },
    address: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    nonce: {
      type: String,
      required: true,
    },
    // The exact text the wallet signs. The server verifies against THIS copy,
    // never against text sent back by the browser.
    message: {
      type: String,
      required: true,
    },
    election_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Election',
    },
    candidate_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Candidate',
    },
    expires_at: {
      type: Date,
      required: true,
      index: { expires: 0 }, // MongoDB TTL: expired challenges are purged automatically
    },
    is_used: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

module.exports = mongoose.model('WalletChallenge', WalletChallengeSchema);
