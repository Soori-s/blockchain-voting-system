const User = require('./User');
const Voter = require('./Voter');
const OtpRecord = require('./OtpRecord');
const Election = require('./Election');
const Candidate = require('./Candidate');
const VoteTransaction = require('./VoteTransaction');
const AuditLog = require('./AuditLog');
const WalletChallenge = require('./WalletChallenge');

module.exports = {
  WalletChallenge,
  User,
  Voter,
  OtpRecord,
  Election,
  Candidate,
  VoteTransaction,
  AuditLog,
};
