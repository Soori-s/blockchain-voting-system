const mongoose = require('mongoose');

const VoteTransactionSchema = new mongoose.Schema(
  {
    election_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Election',
      required: [true, 'Election ID is required'],
      index: true,
    },
    voter_reference_hash: {
      type: String,
      required: [true, 'Voter reference hash is required'],
      trim: true,
      index: true,
    },
    transaction_hash: {
      type: String,
      required: [true, 'Blockchain transaction hash is required'],
      unique: true,
      trim: true,
    },
    candidate_id_on_chain: {
      type: Number,
      required: [true, 'Candidate ID is required'],
    },
    block_number: {
      type: Number,
    },
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'FAILED'],
      default: 'CONFIRMED',
      index: true,
    },
    metadata: {
      type: Map,
      of: String,
    },
  },
  {
    timestamps: { createdAt: 'cast_at', updatedAt: 'updated_at' },
  }
);

// CRITICAL CONSTRAINT: One voter, one vote per election enforced via compound unique index
VoteTransactionSchema.index(
  { election_id: 1, voter_reference_hash: 1 },
  { unique: true }
);

module.exports = mongoose.model('VoteTransaction', VoteTransactionSchema);
