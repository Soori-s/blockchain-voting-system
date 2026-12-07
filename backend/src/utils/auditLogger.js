const { AuditLog } = require('../models');

/**
 * Record an audit log entry
 */
const recordAuditLog = async ({
  action,
  userId = null,
  identifier = null,
  status = 'SUCCESS',
  ipAddress = null,
  userAgent = null,
  details = {},
}) => {
  try {
    await AuditLog.create({
      action,
      user_id: userId,
      identifier,
      status,
      ip_address: ipAddress,
      user_agent: userAgent,
      details,
    });
  } catch (error) {
    // Fail-safe: do not crash main request if audit logging encounters a storage issue
    console.error(`[AuditLog Error] Failed to write audit record:`, error.message);
  }
};

module.exports = { recordAuditLog };
