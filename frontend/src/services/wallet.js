import api from './api';
import { connectWallet, signMessage } from './metamask';

/**
 * Current wallet-link status of the logged-in voter.
 */
export const fetchWalletStatus = async () => {
  const res = await api.get('/wallet/status');
  return res.data; // { linked, address, linkedAt }
};

/**
 * One-time: connect MetaMask, sign a challenge, link the wallet to the voter.
 * Returns the linked address.
 */
export const linkMetaMaskWallet = async () => {
  const address = await connectWallet();

  const challengeRes = await api.post('/wallet/challenge', {
    purpose: 'LINK_WALLET',
    address,
  });
  const { challengeId, message } = challengeRes.data;

  const signature = await signMessage(message, address);

  const linkRes = await api.post('/wallet/link', { challengeId, signature });
  return linkRes.data.address;
};

/**
 * Per ballot: ask MetaMask to sign approval for this exact election + candidate.
 * Returns { challengeId, signature } to attach to the vote request.
 */
export const requestBallotApproval = async (electionId, candidateId) => {
  const address = await connectWallet(); // currently selected MetaMask account

  const challengeRes = await api.post('/wallet/challenge', {
    purpose: 'APPROVE_VOTE',
    address,
    electionId,
    candidateId,
  });
  const { challengeId, message } = challengeRes.data;

  const signature = await signMessage(message, address);
  return { challengeId, signature };
};
