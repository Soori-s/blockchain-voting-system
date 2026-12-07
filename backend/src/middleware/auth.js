const { verifyToken } = require('../utils/crypto');
const { User } = require('../models');

/**
 * Middleware to authenticate requests using Bearer JWT
 */
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.split(' ')[1]
      : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Access denied. No authorization token provided.',
      });
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid token: User no longer exists.',
      });
    }

    if (user.status === 'SUSPENDED') {
      return res.status(403).json({
        success: false,
        error: 'Account suspended. Contact administrator.',
      });
    }

    req.user = user;
    req.tokenPayload = decoded;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: 'Authorization token has expired.',
      });
    }
    return res.status(401).json({
      success: false,
      error: 'Invalid authorization token.',
    });
  }
};

/**
 * Middleware to restrict route access to specific roles
 */
const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: Access requires one of [${allowedRoles.join(', ')}] role(s).`,
      });
    }
    next();
  };
};

module.exports = {
  authenticateToken,
  requireRole,
};
