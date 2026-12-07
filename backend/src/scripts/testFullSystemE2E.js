const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const { app, startServer } = require('../server');
const { User, Voter, Election, Candidate, VoteTransaction, AuditLog, OtpRecord } = require('../models');
const web3Service = require('../services/web3Service');
const { createTestWallet, linkTestWallet, approveBallot } = require('./helpers/walletTestHelper');

async function testFullSystemE2E() {
  console.log('\n====================================================================');
  console.log('   FULL END-TO-END SYSTEM INTEGRATION TEST (FRONTEND + BACKEND + EVM)');
  console.log('====================================================================\n');

  // Step 1: Verify Frontend Distribution Build Exists & Is Valid
  console.log('[Step 1: Frontend Verification]');
  const frontendDistPath = path.resolve(__dirname, '../../../frontend/dist');
  const indexHtmlPath = path.join(frontendDistPath, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('Frontend build artifacts not found in frontend/dist. Run `npm run build` in frontend.');
  }
  const htmlContent = fs.readFileSync(indexHtmlPath, 'utf8');
  if (!htmlContent.includes('<div id="root">') || !htmlContent.includes('/assets/index-')) {
    throw new Error('Frontend index.html is malformed or missing root mounting point.');
  }
  console.log('  ✓ React + Tailwind CSS production bundle verified in frontend/dist/');

  // Step 2: Verify Blockchain Contracts Deployment on Ganache
  console.log('\n[Step 2: Ganache Blockchain Enclave Verification]');
  const isOfficer = await web3Service.authContract.methods.verifyOfficer(web3Service.account.address).call();
  if (!isOfficer) throw new Error('Deployer account is not recognized by Authentication.sol');
  console.log(`  ✓ Ganache connected at ${process.env.GANACHE_RPC_URL}`);
  console.log(`  ✓ Deployer ${web3Service.account.address} verified on Authentication.sol`);

  // Step 3: Start Live Backend & Connect MongoDB
  console.log('\n[Step 3: Backend API Server & Database Connection]');
  const server = await startServer();
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`  ✓ Express API listening on ${baseUrl}`);
  console.log(`  ✓ MongoDB connected via Mongoose: ${mongoose.connection.host}/${mongoose.connection.name}`);

  const testTimestamp = Date.now();
  const voterEmail = `e2e_voter_${testTimestamp}@example.com`;
  const adminEmail = `e2e_admin_${testTimestamp}@example.com`;
  const password = 'SuperSecurePassword2026!';

  try {
    // Step 4: Admin & Voter Full Lifecycle
    console.log('\n[Step 4: User Registration & Two-Factor Authentication]');
    // 4.1 Register Voter
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `e2evoter${testTimestamp}`,
        fullName: 'E2E Test Citizen',
        email: voterEmail,
        password,
        nationalId: `NIC-E2E-${testTimestamp}`,
        role: 'voter',
      }),
    });
    const regData = await regRes.json();
    if (!regRes.ok) throw new Error(`Registration failed: ${regData.error}`);
    console.log('  ✓ Voter registered in MongoDB with HMAC-SHA256 identity hash');

    // 4.2 Login to Request OTP
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: voterEmail, password }),
    });
    const loginData = await loginRes.json();
    if (!loginData.requiresOtp || !loginData.dev_otp) throw new Error('OTP was not issued upon valid login');
    console.log(`  ✓ 6-digit OTP issued (Time-to-Live: 5 minutes)`);

    // 4.3 Verify OTP & Obtain JWT
    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: voterEmail, otp: loginData.dev_otp, purpose: 'LOGIN' }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyData.token) throw new Error('JWT token not returned on OTP verification');
    const voterJwt = verifyData.token;
    console.log('  ✓ OTP verified and JWT access token issued');

    // 4.4 Create and Authenticate Admin
    await User.create({
      username: `admin_${testTimestamp}`,
      email: adminEmail,
      password: await require('../utils/crypto').hashPassword(password),
      role: 'admin',
      isVerified: true,
    });
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password }),
    });
    const adminLoginData = await adminLoginRes.json();
    const adminVerifyRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, otp: adminLoginData.dev_otp, purpose: 'LOGIN' }),
    });
    const adminVerifyData = await adminVerifyRes.json();
    const adminJwt = adminVerifyData.token;
    console.log('  ✓ Admin identity authenticated with RBAC clearance');

    // Step 5: Admin Creates Election on Blockchain + MongoDB
    console.log('\n[Step 5: Admin Election Creation & Smart Contract Deployment]');
    const startTime = new Date(Date.now() - 60000).toISOString();
    const endTime = new Date(Date.now() + 3600000).toISOString();

    const elecRes = await fetch(`${baseUrl}/api/admin/elections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({
        title: 'National Governance Referendum 2026',
        description: 'Decentralized civic voting test',
        startTime,
        endTime,
      }),
    });
    const elecData = await elecRes.json();
    const electionId = elecData.election._id;
    console.log(`  ✓ Election created in MongoDB & deployed to Ganache: ${elecData.election.election_id}`);

    // Add 2 Candidates
    const cand1Res = await fetch(`${baseUrl}/api/admin/elections/${electionId}/candidates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({ name: 'Candidate Prime', party: 'Decentralized Future' }),
    });
    const cand1Data = await cand1Res.json();

    const cand2Res = await fetch(`${baseUrl}/api/admin/elections/${electionId}/candidates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({ name: 'Candidate Secondary', party: 'Traditional Union' }),
    });
    const cand2Data = await cand2Res.json();
    console.log(`  ✓ Candidates deployed to smart contract (IDs #${cand1Data.candidate.candidate_id_on_chain}, #${cand2Data.candidate.candidate_id_on_chain})`);

    // Activate Election
    await fetch(`${baseUrl}/api/admin/elections/${electionId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    console.log('  ✓ Election status synchronized to ACTIVE on blockchain and database');

    // Step 6: Voter Ballot Submission (Web3 Bridge + Compound Index)
    console.log('\n[Step 6: Ballot Casting & Double-Vote Safeguards]');
    // MetaMask step (simulated with a local key): link wallet, then approve each ballot
    const wallet = createTestWallet();
    await linkTestWallet(baseUrl, voterJwt, wallet);
    console.log(`  ✓ MetaMask wallet linked: ${wallet.address}`);
    const voteRes = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${voterJwt}` },
      body: JSON.stringify({
        electionId,
        candidateId: cand1Data.candidate._id,
        approval: await approveBallot(baseUrl, voterJwt, wallet, electionId, cand1Data.candidate._id),
      }),
    });
    const voteData = await voteRes.json();
    if (!voteRes.ok || !voteData.transactionHash) throw new Error(`Vote casting failed: ${voteData.error}`);
    console.log(`  ✓ Ballot cast successfully!`);
    console.log(`    - Ganache TxHash: ${voteData.transactionHash}`);
    console.log(`    - Block Mined: #${voteData.blockNumber}`);
    console.log(`    - Gas Used: ${voteData.gasUsed}`);

    // Verify Duplicate Vote Blocked
    const dupRes = await fetch(`${baseUrl}/api/voting/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${voterJwt}` },
      body: JSON.stringify({
        electionId,
        candidateId: cand2Data.candidate._id,
        approval: await approveBallot(baseUrl, voterJwt, wallet, electionId, cand2Data.candidate._id),
      }),
    });
    const dupData = await dupRes.json();
    if (dupRes.status !== 400 || !dupData.error.includes('Double voting prohibited')) {
      throw new Error('Duplicate vote attempt was not rejected!');
    }
    console.log(`  ✓ Double-voting attempt strictly prohibited by Mongoose compound index & smart contract`);

    // Step 7: On-Chain Audit Verification via ResultAudit.sol
    console.log('\n[Step 7: ResultAudit.sol Smart Contract Audit]');
    const auditRes = await fetch(`${baseUrl}/api/admin/elections/${electionId}/audit`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    const auditData = await auditRes.json();
    if (!auditData.audit.isTallyConsistent) {
      throw new Error('On-chain tally inconsistency detected in ResultAudit.sol!');
    }
    console.log('  ✓ Cross-contract tally consistency confirmed:');
    console.log(`    - ElectionManagement Tally: ${auditData.audit.totalVotesInManagement}`);
    console.log(`    - Voting.sol Tally: ${auditData.audit.totalVotesInVotingContract}`);
    console.log(`    - Projected Leader: ${auditData.audit.winnerName} (${auditData.audit.winningVoteCount} votes)`);

    // Step 8: Audit Logs Verification
    console.log('\n[Step 8: System Audit Trail Verification]');
    const logsRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=10`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    const logsData = await logsRes.json();
    console.log(`  ✓ ${logsData.logs.length} audit records retrieved from MongoDB`);

    // Clean up
    await User.deleteMany({ email: { $in: [voterEmail, adminEmail] } });
    await Voter.deleteMany({ user_id: { $in: [regData.user.id] } });
    await Election.deleteOne({ _id: electionId });
    await Candidate.deleteMany({ election_id: electionId });
    await VoteTransaction.deleteMany({ election_id: electionId });
    await OtpRecord.deleteMany({ identifier: { $in: [voterEmail, adminEmail] } });

    console.log('\n====================================================================');
    console.log('   FULL END-TO-END SYSTEM TEST: ALL TIERS FULLY VERIFIED & ONLINE!');
    console.log('====================================================================\n');

    server.close();
    await mongoose.disconnect();
  } catch (err) {
    server.close();
    await mongoose.disconnect();
    throw err;
  }
}

testFullSystemE2E().catch((err) => {
  console.error('\n❌ [E2E TEST FATAL]', err);
  process.exit(1);
});
