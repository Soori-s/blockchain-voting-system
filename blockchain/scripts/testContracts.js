const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const { Web3 } = require('web3');
const deployment = require('../deployed_contracts.json');

async function testContracts() {
  console.log('[Test Contracts] Starting Smart Contract Verification on Ganache...');
  const web3 = new Web3(deployment.rpcUrl);
  const account = web3.eth.accounts.privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
  web3.eth.accounts.wallet.add(account);

  const auth = new web3.eth.Contract(deployment.contracts.Authentication.abi, deployment.contracts.Authentication.address);
  const voterReg = new web3.eth.Contract(deployment.contracts.VoterRegistration.abi, deployment.contracts.VoterRegistration.address);
  const electionMgmt = new web3.eth.Contract(deployment.contracts.ElectionManagement.abi, deployment.contracts.ElectionManagement.address);
  const voting = new web3.eth.Contract(deployment.contracts.Voting.abi, deployment.contracts.Voting.address);
  const audit = new web3.eth.Contract(deployment.contracts.ResultAudit.abi, deployment.contracts.ResultAudit.address);

  // 1. Test Voter Registration
  const testVoterHash = web3.utils.keccak256(`TEST_VOTER_${Date.now()}`);
  console.log('[Test Contracts] Registering voter hash:', testVoterHash);
  await voterReg.methods.registerVoter(testVoterHash).send({
    from: account.address,
    gas: '200000',
  });
  const isEligible = await voterReg.methods.isVoterEligible(testVoterHash).call();
  if (!isEligible) throw new Error('Voter registration failed to set eligibility!');
  console.log('[Test Contracts] ✓ Voter registered and eligible.');

  // 2. Test Election Creation
  const testElectionId = web3.utils.keccak256(`ELECTION_${Date.now()}`);
  const now = Math.floor(Date.now() / 1000);
  const startTime = now - 60; // started 1 min ago
  const endTime = now + 3600; // ends in 1 hr

  console.log('[Test Contracts] Creating test election:', testElectionId);
  await electionMgmt.methods.createElection(testElectionId, 'Test Presidential Election', startTime, endTime).send({
    from: account.address,
    gas: '300000',
  });

  // 3. Add Candidates
  await electionMgmt.methods.addCandidate(testElectionId, 'Candidate Alpha', 'Party A').send({
    from: account.address,
    gas: '200000',
  });
  await electionMgmt.methods.addCandidate(testElectionId, 'Candidate Beta', 'Party B').send({
    from: account.address,
    gas: '200000',
  });
  console.log('[Test Contracts] ✓ Candidates added to election.');

  // Set Election to Active (Status enum index 1: Active)
  await electionMgmt.methods.setElectionStatus(testElectionId, 1).send({
    from: account.address,
    gas: '150000',
  });
  const isActive = await electionMgmt.methods.isElectionActive(testElectionId).call();
  if (!isActive) throw new Error('Election is not active!');
  console.log('[Test Contracts] ✓ Election set to Active state.');

  // 4. Test Casting Vote via Voting Contract
  console.log('[Test Contracts] Casting ballot for Candidate 1 (Alpha)...');
  const voteTx = await voting.methods.castVote(testElectionId, testVoterHash, 1).send({
    from: account.address,
    gas: '300000',
  });
  console.log(`[Test Contracts] ✓ Vote cast successfully! Tx Hash: ${voteTx.transactionHash}`);

  // 5. Test Double Voting Rejection on Blockchain
  console.log('[Test Contracts] Testing double-voting on-chain prevention...');
  let doubleVoteReverted = false;
  try {
    await voting.methods.castVote(testElectionId, testVoterHash, 2).send({
      from: account.address,
      gas: '300000',
    });
  } catch (err) {
    doubleVoteReverted = true;
    console.log('[Test Contracts] ✓ Success! On-chain double vote reverted as expected with error:', err.message.slice(0, 100));
  }
  if (!doubleVoteReverted) throw new Error('Double voting did not revert on-chain!');

  // 6. Test ResultAudit Contract
  const auditReport = await audit.methods.auditElection(testElectionId).call();
  console.log('[Test Contracts] Election Audit Report:', {
    title: auditReport.title,
    totalVotesInManagement: auditReport.totalVotesInManagement.toString(),
    totalVotesInVotingContract: auditReport.totalVotesInVotingContract.toString(),
    isTallyConsistent: auditReport.isTallyConsistent,
    winnerCandidateId: auditReport.winnerCandidateId.toString(),
    winnerName: auditReport.winnerName,
    winningVoteCount: auditReport.winningVoteCount.toString(),
  });

  if (!auditReport.isTallyConsistent || auditReport.winnerCandidateId.toString() !== '1') {
    throw new Error('Audit report consistency check failed!');
  }

  console.log('[Test Contracts] All 5 Smart Contracts verified successfully on Ganache!');
}

testContracts().catch((err) => {
  console.error('[Test Contracts FATAL]', err);
  process.exit(1);
});
