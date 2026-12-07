const { User, Voter, OtpRecord } = require('../models');
const {
  hashPassword,
  comparePassword,
  generateOtp,
  hashOtp,
  getOtpExpiry,
  generateVoterReferenceHash,
  issueToken,
} = require('../utils/crypto');
const { recordAuditLog } = require('../utils/auditLogger');

/**
 * Register a new user and optional voter profile
 */
const register = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { username, email, password, role = 'voter', fullName, nationalId, phone } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Username, email, and password are required.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.',
      });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      await recordAuditLog({
        action: 'REGISTRATION_ATTEMPT',
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'Email already registered' },
      });
      return res.status(400).json({
        success: false,
        error: 'A user with this email already exists.',
      });
    }

    // Hash password
    const hashedPassword = await hashPassword(password);

    // Create user
    const newUser = await User.create({
      username,
      email: email.toLowerCase(),
      password: hashedPassword,
      role: role === 'admin' ? 'admin' : 'voter',
      isVerified: false,
    });

    let voterRecord = null;
    // If voter profile data provided or role is voter
    if (role !== 'admin' || nationalId) {
      const natId = nationalId || `VOTER-${Date.now()}`;
      const voterRefHash = generateVoterReferenceHash(natId);

      voterRecord = await Voter.create({
        user_id: newUser._id,
        national_id_hash: voterRefHash,
        full_name: fullName || username,
        phone_number: phone || '',
        eligibility_status: true,
      });
    }

    await recordAuditLog({
      action: 'USER_REGISTERED',
      userId: newUser._id,
      identifier: newUser.email,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: { role: newUser.role, hasVoterProfile: !!voterRecord },
    });

    return res.status(201).json({
      success: true,
      message: 'User registered successfully. Please log in and verify OTP.',
      user: {
        id: newUser._id,
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
        isVerified: newUser.isVerified,
      },
    });
  } catch (error) {
    console.error('[Register Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Registration failed: ' + error.message,
    });
  }
};

/**
 * Login: Verify credentials and issue OTP
 */
const login = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required.',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      await recordAuditLog({
        action: 'LOGIN_FAILURE',
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'User not found' },
      });
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    const isMatch = await comparePassword(password, user.password);
    if (!isMatch) {
      await recordAuditLog({
        action: 'LOGIN_FAILURE',
        userId: user._id,
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'Incorrect password' },
      });
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    // Generate 6-digit OTP
    const rawOtp = generateOtp();
    const hashedOtp = hashOtp(rawOtp);
    const expiresAt = getOtpExpiry(5); // 5 minutes

    // Invalidate prior unused OTPs for this identifier and purpose
    await OtpRecord.updateMany(
      { identifier: user.email, purpose: 'LOGIN', is_used: false },
      { $set: { is_used: true } }
    );

    await OtpRecord.create({
      identifier: user.email,
      user_id: user._id,
      otp_hash: hashedOtp,
      purpose: 'LOGIN',
      expires_at: expiresAt,
      is_used: false,
      attempts: 0,
    });

    console.log(`\n======================================================`);
    console.log(`[AUTH NOTIFICATION SIMULATOR]`);
    console.log(`Recipient: ${user.email}`);
    console.log(`One-Time Password (OTP): ${rawOtp}`);
    console.log(`Expires in: 5 minutes (${expiresAt.toLocaleTimeString()})`);
    console.log(`======================================================\n`);

    await recordAuditLog({
      action: 'OTP_ISSUED',
      userId: user._id,
      identifier: user.email,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: { purpose: 'LOGIN' },
    });

    return res.status(200).json({
      success: true,
      message: 'Credentials verified. OTP sent to registered email.',
      email: user.email,
      requiresOtp: true,
      // Provide OTP in response payload for dev/test convenience while logged to terminal
      dev_otp: process.env.NODE_ENV !== 'production' ? rawOtp : undefined,
    });
  } catch (error) {
    console.error('[Login Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Login failed: ' + error.message,
    });
  }
};

/**
 * Request a fresh OTP
 */
const requestOtp = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { email, purpose = 'LOGIN' } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Email is required.',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found.',
      });
    }

    const rawOtp = generateOtp();
    const hashedOtp = hashOtp(rawOtp);
    const expiresAt = getOtpExpiry(5);

    await OtpRecord.updateMany(
      { identifier: user.email, purpose, is_used: false },
      { $set: { is_used: true } }
    );

    await OtpRecord.create({
      identifier: user.email,
      user_id: user._id,
      otp_hash: hashedOtp,
      purpose,
      expires_at: expiresAt,
      is_used: false,
      attempts: 0,
    });

    console.log(`\n======================================================`);
    console.log(`[AUTH OTP RE-ISSUED] Recipient: ${user.email} | OTP: ${rawOtp}`);
    console.log(`======================================================\n`);

    await recordAuditLog({
      action: 'OTP_REQUESTED',
      userId: user._id,
      identifier: user.email,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: { purpose },
    });

    return res.status(200).json({
      success: true,
      message: 'A fresh OTP has been sent.',
      email: user.email,
      dev_otp: process.env.NODE_ENV !== 'production' ? rawOtp : undefined,
    });
  } catch (error) {
    console.error('[Request OTP Error]', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to request OTP: ' + error.message,
    });
  }
};

/**
 * Verify OTP and issue JWT access token
 */
const verifyOtp = async (req, res) => {
  const ipAddress = req.ip || req.connection?.remoteAddress;
  const userAgent = req.headers['user-agent'];

  try {
    const { email, otp, purpose = 'LOGIN' } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        error: 'Email and OTP code are required.',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found.',
      });
    }

    // Find latest unused OTP
    const otpRecord = await OtpRecord.findOne({
      identifier: user.email,
      purpose,
      is_used: false,
    }).sort({ created_at: -1 });

    if (!otpRecord) {
      await recordAuditLog({
        action: 'OTP_VERIFICATION_FAILED',
        userId: user._id,
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'No active OTP found' },
      });
      return res.status(400).json({
        success: false,
        error: 'No active OTP request found. Please request a new OTP.',
      });
    }

    // Check expiration
    if (new Date() > otpRecord.expires_at) {
      otpRecord.is_used = true;
      await otpRecord.save();

      await recordAuditLog({
        action: 'OTP_VERIFICATION_FAILED',
        userId: user._id,
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'OTP expired' },
      });
      return res.status(400).json({
        success: false,
        error: 'OTP has expired. Please request a new one.',
      });
    }

    // Check max attempts
    if (otpRecord.attempts >= 5) {
      otpRecord.is_used = true;
      await otpRecord.save();

      await recordAuditLog({
        action: 'OTP_LOCKOUT',
        userId: user._id,
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { reason: 'Max OTP attempts exceeded' },
      });
      return res.status(429).json({
        success: false,
        error: 'Too many incorrect attempts. Please request a new OTP.',
      });
    }

    // Validate hash
    const inputHash = hashOtp(otp.toString().trim());
    if (inputHash !== otpRecord.otp_hash) {
      otpRecord.attempts += 1;
      await otpRecord.save();

      await recordAuditLog({
        action: 'OTP_INVALID_INPUT',
        userId: user._id,
        identifier: email,
        status: 'FAILURE',
        ipAddress,
        userAgent,
        details: { attempts: otpRecord.attempts },
      });
      return res.status(400).json({
        success: false,
        error: `Invalid OTP code. ${5 - otpRecord.attempts} attempts remaining.`,
      });
    }

    // OTP is valid!
    otpRecord.is_used = true;
    await otpRecord.save();

    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
    }

    // Look up Voter profile
    const voter = await Voter.findOne({ user_id: user._id });

    // Issue signed JWT token
    const token = issueToken({
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      voter_reference_hash: voter ? voter.national_id_hash : null,
      voter_id: voter ? voter._id : null,
    });

    await recordAuditLog({
      action: 'LOGIN_SUCCESS',
      userId: user._id,
      identifier: email,
      status: 'SUCCESS',
      ipAddress,
      userAgent,
      details: { role: user.role },
    });

    return res.status(200).json({
      success: true,
      message: 'Authentication successful.',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        isVerified: user.isVerified,
        voter: voter || null,
      },
    });
  } catch (error) {
    console.error('[Verify OTP Error]', error);
    return res.status(500).json({
      success: false,
      error: 'OTP verification failed: ' + error.message,
    });
  }
};

/**
 * Get current authenticated user profile
 */
const getMe = async (req, res) => {
  try {
    const voter = await Voter.findOne({ user_id: req.user._id });
    return res.status(200).json({
      success: true,
      user: {
        id: req.user._id,
        username: req.user.username,
        email: req.user.email,
        role: req.user.role,
        isVerified: req.user.isVerified,
        status: req.user.status,
        createdAt: req.user.createdAt,
        voter: voter || null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve profile: ' + error.message,
    });
  }
};

module.exports = {
  register,
  login,
  requestOtp,
  verifyOtp,
  getMe,
};
