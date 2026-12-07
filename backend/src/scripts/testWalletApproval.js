/**
 * MetaMask approval tests (backend).
 * Needs MongoDB + Ganache running (same as the other test scripts).
 * MetaMask is simulated with a local private key: the signature format is identical.
 *
 * Run:  node src/scripts/testWalletApproval.js
 */
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const { startServer } = require('../server');
const { User, Voter, Election, Candidate, VoteTransaction, WalletChallenge } = require('../models');
const { issueToken, hashPassword, generateVoterReferenceHash } = require('../utils/crypto');
const web3Service = require('../services/web3Service');
const { createTestWallet, linkTestWallet, approveBallot, post } = require('./helpers/walletTestHelper');

let passed = 0;
let failed = 0;
const check = (cond, label) => {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ FAILED: ${label}`);
  }
};

const makeVoter = async (tag) => {
  const stamp = `${tag}_${Date.now()}`;
  const user = await User.create({
    username: `Wallet ${tag}`,
    email: `wallet_${stamp}@example.com`,
    password: await hashPassword('Password123!'),
    role: 'voter',
    isVerified: true,
  });
  const hash = generateVoterReferenceHash(`NIC-${stamp}`);
  const voter = await Voter.create({
    user_id: user._id,
    national_id_hash: hash,
    full_name: `Wallet ${tag}`,
    eligibility_status: true,
  });
  const jwt = issueToken({ id: user._id, username: user.username, email: user.email, role: 'voter' });
  return { user, voter, hash, jwt };
};

async function main() {
  console.log('[Wallet Approval Test] Starting...');
  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const vote = (jwt, body) => post(baseUrl, '/api/voting/vote', jwt, body);

  const created = { users: [], elections: [] };

  try {
    // ---------- Setup: election with 2 candidates, two voters ----------
    const electionUniqueId = `ELEC-WALLET-${Date.now()}`;
    const startUnix = Math.floor(Date.now() / 1000) - 120;
    const endUnix = startUnix + 7200;
    const onChainElection = await web3Service.createElectionOnChain(electionUniqueId, 'Wallet Approval Election', startUnix, endUnix);
    const election = await Election.create({
      election_id: electionUniqueId,
      title: 'Wallet Approval Election',
      start_time: new Date(startUnix * 1000),
      end_time: new Date(endUnix * 1000),
      status: 'ACTIVE',
      contract_address: onChainElection.transactionHash,
    });
    created.elections.push(election._id);

    const makeCandidate = async (name, party) => {
      const onChain = await web3Service.addCandidateOnChain(electionUniqueId, name, party);
      return Candidate.create({
        election_id: election._id,
        candidate_id_on_chain: onChain.candidateId,
        name,
        party,
        vote_count: 0,
      });
    };
    const candA = await makeCandidate('Candidate Alpha', 'Party A');
    const candB = await makeCandidate('Candidate Beta', 'Party B');
    await web3Service.setElectionStatusOnChain(electionUniqueId, 1);

    const alice = await makeVoter('alice');
    const bob = await makeVoter('bob');
    created.users.push(alice.user._id, bob.user._id);
    const aliceWallet = createTestWallet();
    const bobWallet = createTestWallet();
    const attackerWallet = createTestWallet();

    // ---------- 1. Before linking ----------
    console.log('\n[1] Before a wallet is linked');
    let r = await vote(alice.jwt, { electionId: election._id, candidateId: candA._id });
    check(r.status === 403 && r.data.code === 'WALLET_NOT_LINKED', 'Vote without a linked wallet is refused (403 WALLET_NOT_LINKED)');

    r = await post(baseUrl, '/api/wallet/challenge', alice.jwt, {
      purpose: 'APPROVE_VOTE',
      address: aliceWallet.address,
      electionId: String(election._id),
      candidateId: String(candA._id),
    });
    check(r.status === 403 && r.data.code === 'WALLET_NOT_LINKED', 'Approval challenge before linking is refused');

    r = await post(baseUrl, '/api/wallet/challenge', alice.jwt, { purpose: 'LINK_WALLET', address: 'not-an-address' });
    check(r.status === 400, 'Invalid wallet address rejected (400)');

    // ---------- 2. Linking ----------
    console.log('\n[2] Linking a wallet');
    // 2a: signature from the wrong key
    let ch = await post(baseUrl, '/api/wallet/challenge', alice.jwt, { purpose: 'LINK_WALLET', address: aliceWallet.address });
    check(ch.status === 200 && ch.data.message.includes(aliceWallet.address.toLowerCase()), 'Link challenge issued and names the wallet');
    r = await post(baseUrl, '/api/wallet/link', alice.jwt, {
      challengeId: ch.data.challengeId,
      signature: attackerWallet.sign(ch.data.message).signature,
    });
    check(r.status === 401 && r.data.code === 'SIGNER_MISMATCH', 'Link signed with a different key is rejected (401 SIGNER_MISMATCH)');

    // 2b: correct link
    await linkTestWallet(baseUrl, alice.jwt, aliceWallet);
    const aliceDb = await Voter.findById(alice.voter._id);
    check(aliceDb.blockchain_address === aliceWallet.address.toLowerCase(), 'Wallet address stored on the voter record');
    let st = await (await fetch(`${baseUrl}/api/wallet/status`, { headers: { Authorization: `Bearer ${alice.jwt}` } })).json();
    check(st.linked === true && st.address === aliceWallet.address.toLowerCase(), 'GET /api/wallet/status reports linked wallet');

    // 2c: cannot link again
    r = await post(baseUrl, '/api/wallet/challenge', alice.jwt, { purpose: 'LINK_WALLET', address: attackerWallet.address });
    check(r.status === 409, 'Linking a second wallet to the same voter is blocked (409)');

    // 2d: same wallet cannot be linked to another voter
    r = await post(baseUrl, '/api/wallet/challenge', bob.jwt, { purpose: 'LINK_WALLET', address: aliceWallet.address });
    check(r.status === 409, "Alice's wallet cannot be linked to Bob (409)");
    await linkTestWallet(baseUrl, bob.jwt, bobWallet);

    // ---------- 3. Approval attacks ----------
    console.log('\n[3] Approval checks on voting');
    r = await vote(alice.jwt, { electionId: election._id, candidateId: candA._id });
    check(r.status === 400 && r.data.code === 'APPROVAL_MISSING', 'Vote with no approval is refused (400 APPROVAL_MISSING)');

    r = await post(baseUrl, '/api/wallet/challenge', alice.jwt, {
      purpose: 'APPROVE_VOTE',
      address: attackerWallet.address,
      electionId: String(election._id),
      candidateId: String(candA._id),
    });
    check(r.status === 403 && r.data.code === 'WRONG_ACCOUNT', 'Challenge for a non-linked MetaMask account is refused (403 WRONG_ACCOUNT)');

    // Signed by a different key than the challenge address
    ch = await post(baseUrl, '/api/wallet/challenge', alice.jwt, {
      purpose: 'APPROVE_VOTE',
      address: aliceWallet.address,
      electionId: String(election._id),
      candidateId: String(candA._id),
    });
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: ch.data.challengeId, signature: attackerWallet.sign(ch.data.message).signature },
    });
    check(r.status === 401 && r.data.code === 'SIGNER_MISMATCH', 'Approval signed by the wrong key is refused (401)');

    // Garbage signature
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: ch.data.challengeId, signature: '0x1234' },
    });
    check(r.status === 400 && r.data.code === 'SIGNATURE_MALFORMED', 'Malformed signature refused (400)');

    // Signature over a different text than the server issued
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: ch.data.challengeId, signature: aliceWallet.sign('I vote for someone else').signature },
    });
    check(r.status === 401, 'Signature over different text refused (401)');

    // Approval for candidate A cannot be used for candidate B
    const approvalA = await approveBallot(baseUrl, alice.jwt, aliceWallet, election._id, candA._id);
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candB._id,
      approval: { challengeId: approvalA.challengeId, signature: approvalA.signature },
    });
    check(r.status === 400 && r.data.code === 'BALLOT_MISMATCH', 'Approval for candidate A cannot be used for candidate B (400 BALLOT_MISMATCH)');

    // Bob cannot use Alice's approval
    r = await vote(bob.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: approvalA.challengeId, signature: approvalA.signature },
    });
    check(r.status === 400 && r.data.code === 'CHALLENGE_NOT_FOUND', "Bob cannot use Alice's approval (CHALLENGE_NOT_FOUND)");

    // Expired challenge
    await WalletChallenge.updateOne({ _id: approvalA.challengeId }, { $set: { expires_at: new Date(Date.now() - 1000) } });
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: approvalA.challengeId, signature: approvalA.signature },
    });
    check(r.status === 400 && r.data.code === 'CHALLENGE_EXPIRED', 'Expired approval refused (400 CHALLENGE_EXPIRED)');

    // ---------- 4. Happy path + replay ----------
    console.log('\n[4] Successful approved vote and replay protection');
    const goodApproval = await approveBallot(baseUrl, alice.jwt, aliceWallet, election._id, candA._id);
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: goodApproval.challengeId, signature: goodApproval.signature },
    });
    check(r.status === 200 && !!r.data.transactionHash, `Approved vote mined on Ganache (tx ${r.data.transactionHash || 'none'})`);
    check(r.data.approvedByWallet === aliceWallet.address.toLowerCase(), 'Response names the approving wallet');

    const tx = await VoteTransaction.findOne({ election_id: election._id, voter_reference_hash: alice.hash });
    check(tx && tx.metadata.get('approvalSigner') === aliceWallet.address.toLowerCase(), 'Approving wallet recorded in VoteTransaction metadata');

    // Replay the exact same approval
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candA._id,
      approval: { challengeId: goodApproval.challengeId, signature: goodApproval.signature },
    });
    check(r.status === 400 && r.data.code === 'CHALLENGE_USED', 'Replaying the same signature is refused (CHALLENGE_USED)');

    // Fresh approval, but already voted
    const secondApproval = await approveBallot(baseUrl, alice.jwt, aliceWallet, election._id, candB._id);
    r = await vote(alice.jwt, {
      electionId: election._id,
      candidateId: candB._id,
      approval: { challengeId: secondApproval.challengeId, signature: secondApproval.signature },
    });
    check(r.status === 400 && /Double voting/.test(r.data.error || ''), 'Second ballot still blocked by double-vote protection');

    // Bob votes normally
    const bobApproval = await approveBallot(baseUrl, bob.jwt, bobWallet, election._id, candB._id);
    r = await vote(bob.jwt, {
      electionId: election._id,
      candidateId: candB._id,
      approval: { challengeId: bobApproval.challengeId, signature: bobApproval.signature },
    });
    check(r.status === 200, "Bob's approved vote also succeeds");

    // Tally on-chain
    const audit = await web3Service.auditElectionOnChain(electionUniqueId);
    check(audit.totalVotesInVotingContract === 2 && audit.isTallyConsistent, 'On-chain tally = 2 votes and consistent');
  } finally {
    try {
      await User.deleteMany({ _id: { $in: created.users } });
      await Voter.deleteMany({ user_id: { $in: created.users } });
      await WalletChallenge.deleteMany({ user_id: { $in: created.users } });
      for (const id of created.elections) {
        await VoteTransaction.deleteMany({ election_id: id });
        await Candidate.deleteMany({ election_id: id });
        await Election.deleteOne({ _id: id });
      }
    } catch (cleanupErr) {
      console.warn('[Cleanup warning]', cleanupErr.message);
    }
    server.close();
    await mongoose.disconnect();
  }

  console.log(`\n[Wallet Approval Test] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[Wallet Approval Test FATAL]', err);
  process.exit(1);
});
