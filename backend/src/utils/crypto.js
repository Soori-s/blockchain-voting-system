const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const SALT_ROUNDS = 10;
const OTP_EXPIRY_MINUTES = 5;

/**
 * Hash a plain password using bcrypt
 */
const hashPassword = async (password) => {
  return await bcrypt.hash(password, SALT_ROUNDS);
};

/**
 * Compare plain password against hash
 */
const comparePassword = async (plainPassword, hashedPassword) => {
  return await bcrypt.compare(plainPassword, hashedPassword);
};

/**
 * Generate a 6-digit numeric OTP
 */
const generateOtp = () => {
  return crypto.randomInt(100000, 1000000).toString();
};

/**
 * Hash an OTP using SHA-256 for secure storage
 */
const hashOtp = (otp) => {
  return crypto.createHash('sha256').update(otp).digest('hex');
};

/**
 * Calculate OTP expiry date (default 5 minutes)
 */
const getOtpExpiry = (minutes = OTP_EXPIRY_MINUTES) => {
  return new Date(Date.now() + minutes * 60 * 1000);
};

/**
 * Generate deterministic voter reference hash from national ID / voter ID
 * Used for anonymous one-voter-one-vote compound index tracking
 */
const generateVoterReferenceHash = (nationalId, salt = process.env.JWT_SECRET || 'secure-voting-salt') => {
  return crypto
    .createHmac('sha256', salt)
    .update(nationalId.trim().toUpperCase())
    .digest('hex');
};

/**
 * Issue a signed JWT token
 */
const issueToken = (payload) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured in environment variables');
  }
  const expiresIn = process.env.JWT_EXPIRES_IN || '1h';
  return jwt.sign(payload, secret, { expiresIn });
};

/**
 * Verify a JWT token
 */
const verifyToken = (token) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured in environment variables');
  }
  return jwt.verify(token, secret);
};

module.exports = {
  hashPassword,
  comparePassword,
  generateOtp,
  hashOtp,
  getOtpExpiry,
  generateVoterReferenceHash,
  issueToken,
  verifyToken,
};
