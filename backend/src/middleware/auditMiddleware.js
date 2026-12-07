const { recordAuditLog } = require('../utils/auditLogger');

/**
 * Global audit middleware to track security-sensitive HTTP endpoints
 */
const requestAuditMiddleware = (req, res, next) => {
  const startTime = Date.now();
  const originalJson = res.json;

  // Intercept response to log security outcome
  res.json = function (body) {
    res.json = originalJson;

    const duration = Date.now() - startTime;
    const ipAddress = req.ip || req.connection?.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const statusCode = res.statusCode;

    // Log security-sensitive route actions
    if (req.originalUrl.startsWith('/api/')) {
      const isSensitive =
        req.method !== 'GET' ||
        req.originalUrl.includes('/admin') ||
        req.originalUrl.includes('/auth') ||
        req.originalUrl.includes('/voting');

      if (isSensitive) {
        let action = `HTTP_${req.method}_${req.originalUrl.split('?')[0].replace(/\//g, '_').toUpperCase()}`;
        
        // Normalize common route actions
        if (req.originalUrl.includes('/auth/login')) action = 'AUTH_LOGIN_REQUEST';
        else if (req.originalUrl.includes('/auth/verify-otp')) action = 'AUTH_OTP_VERIFY_REQUEST';
        else if (req.originalUrl.includes('/voting/vote')) action = 'VOTING_BALLOT_SUBMISSION';
        else if (req.originalUrl.includes('/admin/elections')) action = 'ADMIN_ELECTION_ACTION';

        recordAuditLog({
          action,
          userId: req.user ? req.user._id : null,
          identifier: req.user ? req.user.email : req.body?.email || null,
          status: statusCode >= 400 ? 'FAILURE' : 'SUCCESS',
          ipAddress,
          userAgent,
          details: {
            method: req.method,
            path: req.originalUrl,
            statusCode,
            durationMs: duration,
            success: body?.success ?? (statusCode < 400),
          },
        }).catch((err) => console.error('[AuditMiddleware Error]', err.message));
      }
    }

    return res.json(body);
  };

  next();
};

module.exports = { requestAuditMiddleware };
