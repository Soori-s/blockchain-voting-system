const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const { app, startServer } = require('../server');
const { User, Voter, Election, Candidate, AuditLog } = require('../models');
const { issueToken, hashPassword } = require('../utils/crypto');

async function testAdminRoutes() {
  console.log('[Test Admin] Starting Admin RBAC & Blockchain Integration Tests...');
  const server = await startServer();
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const adminEmail = `admin_${Date.now()}@example.com`;
  const voterEmail = `voter_${Date.now()}@example.com`;

  try {
    // 1. Create Admin User & Token
    const adminUser = await User.create({
      username: 'System Admin',
      email: adminEmail,
      password: await hashPassword('AdminPass123!'),
      role: 'admin',
      isVerified: true,
    });
    const adminToken = issueToken({
      id: adminUser._id,
      username: adminUser.username,
      email: adminUser.email,
      role: 'admin',
    });

    // 2. Create Normal Voter User & Token
    const normalUser = await User.create({
      username: 'Normal Voter',
      email: voterEmail,
      password: await hashPassword('VoterPass123!'),
      role: 'voter',
      isVerified: true,
    });
    const voterToken = issueToken({
      id: normalUser._id,
      username: normalUser.username,
      email: normalUser.email,
      role: 'voter',
    });

    // 3. Test RBAC: Non-admin trying to access admin endpoint should get 403
    const forbiddenRes = await fetch(`${baseUrl}/api/admin/elections`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${voterToken}` },
    });
    if (forbiddenRes.status !== 403) {
      throw new Error(`RBAC failure: non-admin received status ${forbiddenRes.status} instead of 403`);
    }
    console.log('[Test Admin] ✓ RBAC Verified: Non-admin strictly forbidden (403).');

    // 4. Test Create Election (Admin)
    const startTime = new Date(Date.now() - 60000).toISOString();
    const endTime = new Date(Date.now() + 3600000).toISOString();

    const createElecRes = await fetch(`${baseUrl}/api/admin/elections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: '2026 Board of Directors Election',
        description: 'Annual election for board leadership',
        startTime,
        endTime,
      }),
    });
    const createElecData = await createElecRes.json();
    if (!createElecRes.ok || !createElecData.election) {
      throw new Error(`Failed to create election: ${JSON.stringify(createElecData)}`);
    }
    const electionId = createElecData.election._id;
    console.log(`[Test Admin] ✓ Election created in MongoDB and deployed on-chain (Tx: ${createElecData.onChain.transactionHash.slice(0, 16)}...)`);

    // 5. Test Add Candidate
    const candRes = await fetch(`${baseUrl}/api/admin/elections/${electionId}/candidates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: 'Dr. Jane Smith',
        party: 'Innovators Alliance',
        biography: 'Experienced board member and technologist',
      }),
    });
    const candData = await candRes.json();
    if (!candRes.ok || !candData.candidate) {
      throw new Error(`Failed to add candidate: ${JSON.stringify(candData)}`);
    }
    console.log(`[Test Admin] ✓ Candidate registered in MongoDB & on-chain (Candidate On-Chain ID: ${candData.candidate.candidate_id_on_chain})`);

    // 6. Test Update Election Status to ACTIVE
    const statusRes = await fetch(`${baseUrl}/api/admin/elections/${electionId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    const statusData = await statusRes.json();
    if (!statusRes.ok || statusData.election.status !== 'ACTIVE') {
      throw new Error(`Failed to update election status: ${JSON.stringify(statusData)}`);
    }
    console.log('[Test Admin] ✓ Election status set to ACTIVE on MongoDB and Ganache.');

    // 7. Test Register Voter On-Chain
    const voterRecord = await Voter.create({
      user_id: normalUser._id,
      national_id_hash: `0x${'a'.repeat(64)}`,
      full_name: 'Normal Voter',
      eligibility_status: true,
    });

    const regVoterRes = await fetch(`${baseUrl}/api/admin/voters/register-chain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ voterId: voterRecord._id }),
    });
    const regVoterData = await regVoterRes.json();
    if (!regVoterRes.ok || !regVoterData.voter.is_registered_on_chain) {
      throw new Error(`Failed to register voter on chain: ${JSON.stringify(regVoterData)}`);
    }
    console.log(`[Test Admin] ✓ Voter registered on-chain via Admin route (Tx: ${regVoterData.onChainTx.transactionHash.slice(0, 16)}...)`);

    // Clean up
    await User.deleteMany({ _id: { $in: [adminUser._id, normalUser._id] } });
    await Voter.deleteOne({ _id: voterRecord._id });
    await Election.deleteOne({ _id: electionId });
    await Candidate.deleteMany({ election_id: electionId });
    console.log('[Test Admin] Cleaned up test database records.');

    server.close();
    await mongoose.disconnect();
    console.log('[Test Admin] All Admin RBAC & Blockchain tests PASSED successfully!');
  } catch (err) {
    server.close();
    await mongoose.disconnect();
    throw err;
  }
}

testAdminRoutes().catch((err) => {
  console.error('[Test Admin FATAL]', err);
  process.exit(1);
});
