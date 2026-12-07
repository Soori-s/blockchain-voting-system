const mongoose = require('mongoose');

const ElectionSchema = new mongoose.Schema(
  {
    election_id: {
      type: String,
      required: [true, 'Election ID is required'],
      unique: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    start_time: {
      type: Date,
      required: [true, 'Start time is required'],
    },
    end_time: {
      type: Date,
      required: [true, 'End time is required'],
    },
    status: {
      type: String,
      enum: ['UPCOMING', 'ACTIVE', 'CONCLUDED', 'CANCELLED'],
      default: 'UPCOMING',
      index: true,
    },
    contract_address: {
      type: String,
      trim: true,
      lowercase: true,
    },
    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Election', ElectionSchema);
