const crypto = require('crypto');
const { Web3 } = require('web3');

// No provider needed: we only use pure cryptographic helpers (no Ganache call).
const web3 = new Web3();

const APP_NAME = process.env.APP_NAME || 'SecureVote';
const CHALLENGE_TTL_MINUTES = 5;

/**
 * Is MetaMask approval mandatory for casting a vote?
 * On by default. Set METAMASK_APPROVAL_REQUIRED=false only for legacy tests.
 */
const isApprovalRequired = () => process.env.METAMASK_APPROVAL_REQUIRED !== 'false';

const generateNonce = () => crypto.randomBytes(16).toString('hex');

const getChallengeExpiry = (minutes = CHALLENGE_TTL_MINUTES) =>
  new Date(Date.now() + minutes * 60 * 1000);

/**
 * Validate and lower-case an Ethereum address. Throws on invalid input.
 */
const normalizeAddress = (address) => {
  if (typeof address !== 'string' || !web3.utils.isAddress(address)) {
    throw new Error('Invalid Ethereum wallet address.');
  }
  return address.toLowerCase();
};

const buildLinkMessage = ({ address, nonce, issuedAt, expiresAt }) =>
  [
    `${APP_NAME} - Link Wallet`,
    '',
    'I confirm that I own this wallet and want to link it to my voter account.',
    'This signature costs no gas and does not move any funds.',
    '',
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expires At: ${expiresAt.toISOString()}`,
  ].join('\n');

const buildApprovalMessage = ({
  address,
  nonce,
  issuedAt,
  expiresAt,
  electionTitle,
  electionId,
  candidateName,
}) =>
  [
    `${APP_NAME} - Ballot Approval`,
    '',
    'I approve submitting the following ballot to the blockchain.',
    'This signature costs no gas and does not move any funds.',
    '',
    `Election: ${electionTitle}`,
    `Election ID: ${electionId}`,
    `Candidate: ${candidateName}`,
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expires At: ${expiresAt.toISOString()}`,
  ].join('\n');

/**
 * Recover the address that produced an EIP-191 personal_sign signature.
 * Returns a lower-case address, or null if the signature is malformed.
 */
const recoverSigner = (message, signature) => {
  try {
    if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
      return null;
    }
    return web3.eth.accounts.recover(message, signature).toLowerCase();
  } catch (_err) {
    return null;
  }
};

module.exports = {
  isApprovalRequired,
  generateNonce,
  getChallengeExpiry,
  normalizeAddress,
  buildLinkMessage,
  buildApprovalMessage,
  recoverSigner,
};
