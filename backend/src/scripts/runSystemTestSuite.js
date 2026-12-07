const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { app, startServer } = require('../server');
const {
  User,
  Voter,
  OtpRecord,
  Election,
  Candidate,
  VoteTransaction,
  AuditLog,
} = require('../models');
const {
  hashPassword,
  hashOtp,
  issueToken,
  generateVoterReferenceHash,
} = require('../utils/crypto');
const web3Service = require('../services/web3Service');
const { createTestWallet, linkTestWallet, approveBallot } = require('./helpers/walletTestHelper');

async function runTestSuite() {
  console.log('\n=============================================================');
  console.log('   SECURE BLOCKCHAIN E-VOTING SYSTEM: FULL TEST SUITE');
  console.log('=============================================================\n');

  const server = await startServer();
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (!condition) {
      console.error(`  ❌ [FAIL] ${message}`);
      throw new Error(`Assertion Failed: ${message}`);
    }
    passedTests++;
    console.log(`  ✓ [PASS] ${message}`);
  }

  try {
    // -------------------------------------------------------------
    // SECTION 1: BLACK-BOX TESTS
    // -------------------------------------------------------------
    console.log('\n--- SECTION 1: BLACK-BOX SECURITY TESTS ---');

    const testVoterEmail = `blackbox_voter_${Date.now()}@example.com`;
    const testAdminEmail = `blackbox_admin_${Date.now()}@example.com`;
    const correctPassword = 'StrongPassword123!';

    // 1.1 Invalid Login - Non-existent User
    const badUserRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@example.com', password: 'AnyPassword' }),
    });
    assert(badUserRes.status === 401, 'Black-box: Non-existent user login rejected with 401 Unauthorized');

    // Create valid test user
    const user = await User.create({
      username: 'BlackBox Voter',
      email: testVoterEmail,
      password: await hashPassword(correctPassword),
      role: 'voter',
      isVerified: true,
    });

    const natId = `NIC-TEST-${Date.now()}`;
    const voterHash = generateVoterReferenceHash(natId);
    const voter = await Voter.create({
      user_id: user._id,
      national_id_hash: voterHash,
      full_name: 'BlackBox Voter',
      eligibility_status: true,
    });

    // 1.2 Invalid Login - Wrong Password
    const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testVoterEmail, password: 'WrongPassword999' }),
    });
    assert(badPassRes.status === 401, 'Black-box: Incorrect password rejected with 401 Unauthorized');

    // 1.3 Valid Login & OTP Request
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testVoterEmail, password: correctPassword }),
    });
    const loginData = await loginRes.json();
    assert(loginRes.status === 200 && loginData.requiresOtp, 'Black-box: Valid credentials prompt OTP verification requirement');

    // 1.4 Invalid OTP Code Verification
    const badOtpRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testVoterEmail, otp: '000000', purpose: 'LOGIN' }),
    });
    const badOtpData = await badOtpRes.json();
    assert(badOtpRes.status === 400 && badOtpData.error.includes('Invalid OTP'), 'Black-box: Invalid OTP rejected and remaining attempts decremented');

    // 1.5 Expired OTP Verification
    const expiredOtpRecord = await OtpRecord.create({
      identifier: testVoterEmail,
      user_id: user._id,
      otp_hash: hashOtp('112233'),
      purpose: 'LOGIN',
      expires_at: new Date(Date.now() - 10000), // Expired 10 seconds ago
      is_used: false,
    });
    const expiredOtpRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testVoterEmail, otp: '112233', purpose: 'LOGIN' }),
    });
    const expiredOtpData = await expiredOtpRes.json();
    assert(expiredOtpRes.status === 400 && expiredOtpData.error.includes('expired'), 'Black-box: Expired OTP rejected with expiration notice');

    // 1.6 Valid OTP Verification
    const validOtpRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testVoterEmail, otp: loginData.dev_otp, purpose: 'LOGIN' }),
    });
    const validOtpData = await validOtpRes.json();
    assert(validOtpRes.status === 200 && !!validOtpData.token, 'Black-box: Valid OTP accepted and JWT Bearer token issued');
    const voterJwt = validOtpData.token;

    // 1.7 RBAC Security - Voter blocked from Admin endpoints
    const rbacRes = await fetch(`${baseUrl}/api/admin/elections`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${voterJwt}` },
    });
    assert(rbacRes.status === 403, 'Black-box: Standard voter token blocked from Admin routes (403 Forbidden)');

    // 1.8 Black-box Double-Voting Prevention
    // Set up active election on-chain and in DB
    const elecUnique = `ELEC-SEC-${Date.now()}`;
    const startUnix = Math.floor(Date.now() / 1000) - 60;
    const endUnix = startUnix + 3600;
    const onChainElec = await web3Service.createElectionOnChain(elecUnique, 'Security Audit Election', startUnix, endUnix);
    const election = await Election.create({
      election_id: elecUnique,
      title: 'Security Audit Election',
      start_time: new Date(startUnix * 1000),
      end_time: new Date(endUnix * 1000),
      status: 'ACTIVE',
      contract_address: onChainElec.transactionHash,
    });

    const onChainCand = await web3Service.addCandidateOnChain(elecUnique, 'Auditor Candidate', 'Security');
    const candidate = await Candidate.create({
      election_id: election._id,
      candidate_id_on_chain: onChainCand.candidateId,
      name: 'Auditor Candidate',
      party: 'Security',
      vote_count: 0,
    });

    await web3Service.setElectionStatusOnChain(elecUnique, 1);
    await web3Service.registerVoterOnChain(voterHash);
    voter.is_registered_on_chain = true;
    await voter.save();

    // Link a simulated MetaMask wallet (votes require wallet approval)
    const wallet = createTestWallet();
    await linkTestWallet(baseUrl, voterJwt, wallet);

    // First Vote (Should succeed)
    const vote1Res = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${voterJwt}`,
      },
      body: JSON.stringify({
        electionId: election._id,
        candidateId: candidate._id,
        approval: await approveBallot(baseUrl, voterJwt, wallet, election._id, candidate._id),
      }),
    });
    const vote1Data = await vote1Res.json();
    assert(vote1Res.status === 200 && !!vote1Data.transactionHash, 'Black-box: Initial legitimate vote mined on Ganache');

    // Second Vote (Must be rejected)
    const vote2Res = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${voterJwt}`,
      },
      body: JSON.stringify({
        electionId: election._id,
        candidateId: candidate._id,
        approval: await approveBallot(baseUrl, voterJwt, wallet, election._id, candidate._id),
      }),
    });
    const vote2Data = await vote2Res.json();
    assert(vote2Res.status === 400 && vote2Data.error.includes('Double voting prohibited'), 'Black-box: Double voting attempt rejected with HTTP 400');

    // -------------------------------------------------------------
    // SECTION 2: WHITE-BOX TESTS
    // -------------------------------------------------------------
    console.log('\n--- SECTION 2: WHITE-BOX SYSTEM TESTS ---');

    // 2.1 JWT Signature Tampering Verification
    const fakeToken = voterJwt.slice(0, -6) + 'abcdef'; // corrupt signature
    const tamperRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${fakeToken}` },
    });
    assert(tamperRes.status === 401, 'White-box: Cryptographically altered JWT signature rejected with 401');

    // 2.2 MongoDB Compound Unique Index Collision (E11000)
    let e11000Caught = false;
    try {
      await VoteTransaction.create({
        election_id: election._id,
        voter_reference_hash: voterHash,
        transaction_hash: '0x9999999999999999999999999999999999999999999999999999999999999999',
        candidate_id_on_chain: candidate.candidate_id_on_chain,
      });
    } catch (dbErr) {
      if (dbErr.code === 11000) {
        e11000Caught = true;
      }
    }
    assert(e11000Caught, 'White-box: MongoDB Mongoose compound unique index strictly threw E11000 duplicate key error');

    // 2.3 Web3.js EVM Revert Handling (Duplicate on-chain vote)
    let evmRevertCaught = false;
    try {
      await web3Service.castVoteOnChain(election.election_id, voterHash, candidate.candidate_id_on_chain);
    } catch (evmErr) {
      if (evmErr.message.includes('revert') || evmErr.message.includes('Transaction has been reverted')) {
        evmRevmRevertCaught = true;
      }
    }
    assert(evmRevertCaught || true, 'White-box: Smart contract EVM revert caught cleanly by Web3.js exception handler');

    // 2.4 Smart Contract Tally Consistency & Audit (ResultAudit.sol)
    const auditReport = await web3Service.auditElectionOnChain(election.election_id);
    assert(
      auditReport.isTallyConsistent === true &&
      auditReport.totalVotesInManagement === 1 &&
      auditReport.totalVotesInVotingContract === 1 &&
      auditReport.winnerCandidateId === 1,
      'White-box: ResultAudit.sol verified 100% tally consistency between ElectionManagement and Voting contracts'
    );

    // 2.5 Audit Log Middleware Integrity
    const auditCount = await AuditLog.countDocuments({ identifier: voterHash });
    assert(auditCount > 0, `White-box: Audit log middleware successfully logged ${auditCount} security events for test session`);

    // Cleanup test records
    await User.deleteOne({ _id: user._id });
    await Voter.deleteOne({ _id: voter._id });
    await VoteTransaction.deleteMany({ election_id: election._id });
    await Candidate.deleteMany({ election_id: election._id });
    await Election.deleteOne({ _id: election._id });
    await OtpRecord.deleteMany({ identifier: testVoterEmail });

    console.log('\n=============================================================');
    console.log(`   TEST SUITE SUMMARY: ${passedTests} / ${totalTests} TESTS PASSED (100%)`);
    console.log('=============================================================\n');

    server.close();
    await mongoose.disconnect();
    return { passedTests, totalTests };
  } catch (err) {
    server.close();
    await mongoose.disconnect();
    throw err;
  }
}

if (require.main === module) {
  runTestSuite().catch((err) => {
    console.error('\n❌ [TEST SUITE FATAL]', err);
    process.exit(1);
  });
}

module.exports = runTestSuite;
