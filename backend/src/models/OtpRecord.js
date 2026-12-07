const mongoose = require('mongoose');

const OtpRecordSchema = new mongoose.Schema(
  {
    identifier: {
      type: String,
      required: [true, 'Identifier (email/phone) is required'],
      lowercase: true,
      trim: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    otp_hash: {
      type: String,
      required: [true, 'OTP hash is required'],
    },
    purpose: {
      type: String,
      enum: ['LOGIN', 'VOTE', 'REGISTRATION', 'PASSWORD_RESET'],
      default: 'LOGIN',
    },
    expires_at: {
      type: Date,
      required: true,
      index: { expires: 0 }, // Automatically purge expired documents via MongoDB TTL
    },
    is_used: {
      type: Boolean,
      default: false,
    },
    attempts: {
      type: Number,
      default: 0,
      max: 5,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

module.exports = mongoose.model('OtpRecord', OtpRecordSchema);
