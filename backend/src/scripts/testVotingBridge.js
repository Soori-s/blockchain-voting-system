const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const { app, startServer } = require('../server');
const { User, Voter, Election, Candidate, VoteTransaction } = require('../models');
const { issueToken, hashPassword, generateVoterReferenceHash } = require('../utils/crypto');
const web3Service = require('../services/web3Service');
const { createTestWallet, linkTestWallet, approveBallot } = require('./helpers/walletTestHelper');

async function testVotingBridge() {
  console.log('[Test Voting Bridge] Starting Web3.js Voting Bridge Integration Test...');
  const server = await startServer();
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const voterEmail = `bridge_voter_${Date.now()}@example.com`;
  const nationalId = `NIC-BRIDGE-${Date.now()}`;
  const voterRefHash = generateVoterReferenceHash(nationalId);

  try {
    // 1. Create Voter User and Voter record
    const user = await User.create({
      username: 'Bridge Voter',
      email: voterEmail,
      password: await hashPassword('Password123!'),
      role: 'voter',
      isVerified: true,
    });

    const voter = await Voter.create({
      user_id: user._id,
      national_id_hash: voterRefHash,
      full_name: 'Bridge Voter',
      eligibility_status: true,
    });

    const token = issueToken({
      id: user._id,
      username: user.username,
      email: user.email,
      role: 'voter',
      voter_reference_hash: voterRefHash,
      voter_id: voter._id,
    });

    // 2. Create Active Election in DB and on Ganache
    const electionUniqueId = `ELEC-BRIDGE-${Date.now()}`;
    const startUnix = Math.floor(Date.now() / 1000) - 120; // started 2 mins ago
    const endUnix = startUnix + 7200; // ends in 2 hours

    const onChainElection = await web3Service.createElectionOnChain(
      electionUniqueId,
      'National Parliamentary Election',
      startUnix,
      endUnix
    );

    const election = await Election.create({
      election_id: electionUniqueId,
      title: 'National Parliamentary Election',
      description: 'Parliamentary representatives selection',
      start_time: new Date(startUnix * 1000),
      end_time: new Date(endUnix * 1000),
      status: 'ACTIVE',
      contract_address: onChainElection.transactionHash,
    });

    // Add candidate on-chain and in DB
    const onChainCand = await web3Service.addCandidateOnChain(
      electionUniqueId,
      'Senator Robert Vance',
      'Federal Coalition'
    );

    const candidate = await Candidate.create({
      election_id: election._id,
      candidate_id_on_chain: onChainCand.candidateId,
      name: 'Senator Robert Vance',
      party: 'Federal Coalition',
      vote_count: 0,
    });

    // Set election status to ACTIVE on-chain (index 1)
    await web3Service.setElectionStatusOnChain(electionUniqueId, 1);
    console.log('[Test Voting Bridge] Election and Candidate initialized on Ganache & MongoDB.');

    // Register voter on-chain
    await web3Service.registerVoterOnChain(voterRefHash);
    voter.is_registered_on_chain = true;
    await voter.save();
    console.log('[Test Voting Bridge] Voter registered on-chain.');

    // 2b. Link a (simulated) MetaMask wallet - votes now require wallet approval
    const wallet = createTestWallet();
    await linkTestWallet(baseUrl, token, wallet);
    console.log(`[Test Voting Bridge] Wallet ${wallet.address} linked to voter.`);

    // 3. Test First Ballot Cast via POST /api/voting/vote
    console.log('[Test Voting Bridge] Casting first ballot via REST API...');
    const voteRes = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        electionId: election._id,
        candidateId: candidate._id,
        approval: await approveBallot(baseUrl, token, wallet, election._id, candidate._id),
      }),
    });
    const voteData = await voteRes.json();

    if (!voteRes.ok || !voteData.transactionHash) {
      throw new Error(`First vote failed: ${JSON.stringify(voteData)}`);
    }
    console.log(`[Test Voting Bridge] ✓ First vote successful! Blockchain Tx Hash: ${voteData.transactionHash}`);

    // Verify MongoDB VoteTransaction record
    const storedTx = await VoteTransaction.findOne({
      election_id: election._id,
      voter_reference_hash: voterRefHash,
    });
    if (!storedTx || storedTx.transaction_hash !== voteData.transactionHash) {
      throw new Error('VoteTransaction was not persisted correctly in MongoDB!');
    }
    console.log('[Test Voting Bridge] ✓ Vote transaction record confirmed in MongoDB.');

    // 4. Test Double Voting Rejection
    console.log('[Test Voting Bridge] Attempting double vote (should be rejected)...');
    const doubleVoteRes = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        electionId: election._id,
        candidateId: candidate._id,
        approval: await approveBallot(baseUrl, token, wallet, election._id, candidate._id),
      }),
    });
    const doubleVoteData = await doubleVoteRes.json();

    if (doubleVoteRes.status !== 400 || !doubleVoteData.error.includes('Double voting prohibited')) {
      throw new Error(`Double voting was NOT rejected! Status: ${doubleVoteRes.status}, Body: ${JSON.stringify(doubleVoteData)}`);
    }
    console.log(`[Test Voting Bridge] ✓ Success! Double voting attempt correctly rejected with HTTP 400: "${doubleVoteData.error}"`);

    // 5. Test Voter Status Endpoint
    const statusRes = await fetch(`${baseUrl}/api/voting/status/${election._id}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const statusData = await statusRes.json();
    if (!statusRes.ok || !statusData.hasVoted || statusData.transactionHash !== voteData.transactionHash) {
      throw new Error(`Voter status mismatch: ${JSON.stringify(statusData)}`);
    }
    console.log('[Test Voting Bridge] ✓ GET /api/voting/status verified (hasVoted=true, TxHash matched).');

    // Clean up
    await User.deleteOne({ _id: user._id });
    await Voter.deleteOne({ _id: voter._id });
    await VoteTransaction.deleteMany({ election_id: election._id });
    await Candidate.deleteMany({ election_id: election._id });
    await Election.deleteOne({ _id: election._id });
    console.log('[Test Voting Bridge] Cleaned up test database records.');

    server.close();
    await mongoose.disconnect();
    console.log('[Test Voting Bridge] All Web3.js Voting Bridge tests PASSED successfully!');
  } catch (err) {
    server.close();
    await mongoose.disconnect();
    throw err;
  }
}

testVotingBridge().catch((err) => {
  console.error('[Test Voting Bridge FATAL]', err);
  process.exit(1);
});
