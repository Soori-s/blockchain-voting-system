const mongoose = require('mongoose');

const VoterSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    national_id_hash: {
      type: String,
      required: [true, 'National ID hash is required'],
      unique: true,
      index: true,
    },
    full_name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    phone_number: {
      type: String,
      trim: true,
    },
    is_registered_on_chain: {
      type: Boolean,
      default: false,
    },
    // MetaMask wallet linked by the voter (lower-case 0x address).
    // Unique + sparse: one wallet per voter, and voters without a wallet don't collide.
    blockchain_address: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    wallet_linked_at: {
      type: Date,
    },
    eligibility_status: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: { createdAt: 'registered_at', updatedAt: 'updated_at' },
  }
);

module.exports = mongoose.model('Voter', VoterSchema);
