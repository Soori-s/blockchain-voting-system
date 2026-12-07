/**
 * Test helper that plays the role of MetaMask.
 * A real MetaMask holds a private key and signs with personal_sign (EIP-191).
 * web3.eth.accounts does exactly the same thing, so the backend cannot tell the difference.
 */
const { Web3 } = require('web3');

const web3 = new Web3();

const createTestWallet = () => web3.eth.accounts.create();

const post = async (baseUrl, path, jwt, body) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};

/** Link a wallet to the voter behind `jwt` (what the "Connect & Link MetaMask" button does). */
const linkTestWallet = async (baseUrl, jwt, wallet) => {
  const ch = await post(baseUrl, '/api/wallet/challenge', jwt, {
    purpose: 'LINK_WALLET',
    address: wallet.address,
  });
  if (ch.status !== 200) throw new Error(`Link challenge failed: ${JSON.stringify(ch.data)}`);
  const signature = wallet.sign(ch.data.message).signature;
  const link = await post(baseUrl, '/api/wallet/link', jwt, {
    challengeId: ch.data.challengeId,
    signature,
  });
  if (link.status !== 200) throw new Error(`Wallet link failed: ${JSON.stringify(link.data)}`);
  return link.data.address;
};

/** Produce the { challengeId, signature } approval that the vote endpoint expects. */
const approveBallot = async (baseUrl, jwt, wallet, electionId, candidateId) => {
  const ch = await post(baseUrl, '/api/wallet/challenge', jwt, {
    purpose: 'APPROVE_VOTE',
    address: wallet.address,
    electionId: String(electionId),
    candidateId: String(candidateId),
  });
  if (ch.status !== 200) throw new Error(`Approval challenge failed: ${JSON.stringify(ch.data)}`);
  return {
    challengeId: ch.data.challengeId,
    signature: wallet.sign(ch.data.message).signature,
    message: ch.data.message,
  };
};

module.exports = { createTestWallet, linkTestWallet, approveBallot, post };
