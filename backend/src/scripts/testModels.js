const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const {
  User,
  Voter,
  OtpRecord,
  Election,
  Candidate,
  VoteTransaction,
  AuditLog,
} = require('../models');

async function testModels() {
  console.log('[Test] Starting Mongoose Models & Index Verification...');
  await connectDB();

  // Synchronize and build indexes
  await Promise.all([
    User.init(),
    Voter.init(),
    OtpRecord.init(),
    Election.init(),
    Candidate.init(),
    VoteTransaction.init(),
    AuditLog.init(),
  ]);
  console.log('[Test] All collection indexes initialized successfully.');

  // Verify compound unique index on VoteTransaction
  const indexes = await VoteTransaction.collection.indexes();
  const compoundIndex = indexes.find(
    (idx) => idx.key.election_id === 1 && idx.key.voter_reference_hash === 1
  );

  if (!compoundIndex || !compoundIndex.unique) {
    throw new Error('VoteTransaction compound unique index is missing or non-unique!');
  }
  console.log('[Test] Confirmed VoteTransaction compound unique index exists:', compoundIndex.name);

  // Test one-voter-one-vote double insertion rejection (E11000)
  const testElectionId = new mongoose.Types.ObjectId();
  const testVoterHash = '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';

  const tx1 = await VoteTransaction.create({
    election_id: testElectionId,
    voter_reference_hash: testVoterHash,
    transaction_hash: '0xtesttxhash00000000000000000000000000000000000000000000000000000001',
    candidate_id_on_chain: 1,
  });
  console.log('[Test] First vote transaction created successfully (ID:', tx1._id, ')');

  let duplicateCaught = false;
  try {
    await VoteTransaction.create({
      election_id: testElectionId,
      voter_reference_hash: testVoterHash,
      transaction_hash: '0xtesttxhash00000000000000000000000000000000000000000000000000000002',
      candidate_id_on_chain: 2,
    });
  } catch (err) {
    if (err.code === 11000) {
      duplicateCaught = true;
      console.log('[Test] Success! Duplicate vote correctly rejected by MongoDB E11000 error.');
    } else {
      throw err;
    }
  }

  if (!duplicateCaught) {
    throw new Error('Duplicate vote was NOT rejected by compound index!');
  }

  // Cleanup test transaction
  await VoteTransaction.deleteOne({ _id: tx1._id });
  console.log('[Test] Cleaned up test record.');

  await mongoose.disconnect();
  console.log('[Test] Verification finished cleanly. All models verified!');
}

testModels().catch((err) => {
  console.error('[Test Failed]', err);
  process.exit(1);
});
