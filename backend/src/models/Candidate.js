const mongoose = require('mongoose');

const CandidateSchema = new mongoose.Schema(
  {
    election_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Election',
      required: [true, 'Election reference is required'],
      index: true,
    },
    candidate_id_on_chain: {
      type: Number,
      required: [true, 'On-chain candidate ID is required'],
    },
    name: {
      type: String,
      required: [true, 'Candidate name is required'],
      trim: true,
    },
    party: {
      type: String,
      default: 'Independent',
      trim: true,
    },
    biography: {
      type: String,
      trim: true,
    },
    avatar_url: {
      type: String,
      trim: true,
    },
    vote_count: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Ensure candidate ID on chain is unique within a specific election
CandidateSchema.index({ election_id: 1, candidate_id_on_chain: 1 }, { unique: true });

module.exports = mongoose.model('Candidate', CandidateSchema);
