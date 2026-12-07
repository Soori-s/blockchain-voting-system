const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { User, Voter, OtpRecord, AuditLog } = require('../models');
const {
  hashPassword,
  comparePassword,
  generateOtp,
  hashOtp,
  issueToken,
  verifyToken,
} = require('../utils/crypto');

async function testAuthModule() {
  console.log('[Test Auth] Starting Auth & OTP Unit Verification...');
  await connectDB();

  const testEmail = `testuser_${Date.now()}@example.com`;
  const testPassword = 'SecurePassword123!';
  const testNationalId = `NIC-${Date.now()}`;

  // 1. Password Hashing & Comparison Test
  const hashedPassword = await hashPassword(testPassword);
  const passwordMatch = await comparePassword(testPassword, hashedPassword);
  const wrongPasswordMatch = await comparePassword('WrongPassword', hashedPassword);
  if (!passwordMatch || wrongPasswordMatch) {
    throw new Error('Password hashing verification failed!');
  }
  console.log('[Test Auth] Bcrypt password hashing & comparison verified.');

  // 2. User & Voter creation test
  const user = await User.create({
    username: 'Test Voter',
    email: testEmail,
    password: hashedPassword,
    role: 'voter',
  });

  const voter = await Voter.create({
    user_id: user._id,
    national_id_hash: hashOtp(testNationalId),
    full_name: 'Test Voter',
    eligibility_status: true,
  });
  console.log('[Test Auth] User & Voter records created (User ID:', user._id, ')');

  // 3. OTP Generation & Verification Test
  const rawOtp = generateOtp();
  const hashedOtp = hashOtp(rawOtp);
  const otpRecord = await OtpRecord.create({
    identifier: user.email,
    user_id: user._id,
    otp_hash: hashedOtp,
    purpose: 'LOGIN',
    expires_at: new Date(Date.now() + 5 * 60 * 1000),
  });

  // Verify bad OTP rejected
  const badOtpHash = hashOtp('000000');
  if (badOtpHash === otpRecord.otp_hash) {
    throw new Error('False positive in OTP hash comparison!');
  }

  // Verify correct OTP matched
  const correctOtpHash = hashOtp(rawOtp);
  if (correctOtpHash !== otpRecord.otp_hash) {
    throw new Error('OTP hash comparison failed for valid OTP!');
  }
  console.log('[Test Auth] Cryptographic OTP generation & hashing verified.');

  // 4. JWT Token Issuance & Verification Test
  const token = issueToken({
    id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
    voter_reference_hash: voter.national_id_hash,
  });

  const decoded = verifyToken(token);
  if (decoded.id !== user._id.toString() || decoded.email !== user.email) {
    throw new Error('JWT token payload mismatch!');
  }
  console.log('[Test Auth] JWT token issuance & signature validation verified.');

  // Clean up
  await User.deleteOne({ _id: user._id });
  await Voter.deleteOne({ _id: voter._id });
  await OtpRecord.deleteMany({ identifier: user.email });
  console.log('[Test Auth] Cleaned up test database records.');

  await mongoose.disconnect();
  console.log('[Test Auth] All Auth & OTP verification tests PASSED!');
}

testAuthModule().catch((err) => {
  console.error('[Test Auth FAILED]', err);
  process.exit(1);
});
