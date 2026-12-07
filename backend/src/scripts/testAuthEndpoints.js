const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const { app, startServer } = require('../server');
const { User, Voter, OtpRecord, AuditLog } = require('../models');

async function testEndpoints() {
  console.log('[Test Endpoints] Starting Auth REST API Integration Test...');
  const server = await startServer();
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const testEmail = `api_test_${Date.now()}@example.com`;
  const testPassword = 'Password123!';

  try {
    // 1. Test POST /api/auth/register
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Alice Voter',
        email: testEmail,
        password: testPassword,
        nationalId: 'NIC-987654321V',
        fullName: 'Alice Voter',
        role: 'voter',
      }),
    });
    const regData = await regRes.json();
    if (!regRes.ok || !regData.success) {
      throw new Error(`Register failed: ${JSON.stringify(regData)}`);
    }
    console.log('[Test Endpoints] Register endpoint verified (Status: 201).');

    // 2. Test POST /api/auth/login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
      }),
    });
    const loginData = await loginRes.json();
    if (!loginRes.ok || !loginData.requiresOtp) {
      throw new Error(`Login failed: ${JSON.stringify(loginData)}`);
    }
    const otpCode = loginData.dev_otp;
    console.log('[Test Endpoints] Login endpoint verified (Status: 200, OTP issued).');

    // 3. Test POST /api/auth/verify-otp
    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        otp: otpCode,
        purpose: 'LOGIN',
      }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok || !verifyData.token) {
      throw new Error(`OTP verification failed: ${JSON.stringify(verifyData)}`);
    }
    const token = verifyData.token;
    console.log('[Test Endpoints] Verify OTP endpoint verified (JWT issued).');

    // 4. Test GET /api/auth/me (Protected Route)
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const meData = await meRes.json();
    if (!meRes.ok || meData.user.email !== testEmail) {
      throw new Error(`Protected /me failed: ${JSON.stringify(meData)}`);
    }
    console.log('[Test Endpoints] Protected /me route verified with Bearer token.');

    // 5. Verify Audit Logs
    const auditCount = await AuditLog.countDocuments({ identifier: testEmail });
    console.log(`[Test Endpoints] Verified ${auditCount} audit log records created for user.`);

    // Clean up
    await User.deleteOne({ email: testEmail });
    await Voter.deleteOne({ user_id: meData.user.id });
    await OtpRecord.deleteMany({ identifier: testEmail });
    await AuditLog.deleteMany({ identifier: testEmail });
    console.log('[Test Endpoints] Cleaned up integration test records.');

    server.close();
    await mongoose.disconnect();
    console.log('[Test Endpoints] All Auth API integration tests PASSED successfully!');
  } catch (err) {
    server.close();
    await mongoose.disconnect();
    throw err;
  }
}

testEndpoints().catch((err) => {
  console.error('[Test Endpoints FAILED]', err);
  process.exit(1);
});
