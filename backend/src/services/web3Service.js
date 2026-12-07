const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const { Web3 } = require('web3');
const deploymentConfig = require('../config/deployed_contracts.json');

const RPC_URL = process.env.GANACHE_RPC_URL || 'http://127.0.0.1:7545';
const DEPLOYER_KEY = process.env.DEPLOYER_PRIVATE_KEY;

class Web3Service {
  constructor() {
    this.web3 = new Web3(RPC_URL);

    if (DEPLOYER_KEY) {
      this.account = this.web3.eth.accounts.privateKeyToAccount(DEPLOYER_KEY);
      this.web3.eth.accounts.wallet.add(this.account);
      this.web3.eth.defaultAccount = this.account.address;
    } else {
      console.warn('[Web3Service Warning] DEPLOYER_PRIVATE_KEY is not defined.');
    }

    const { contracts } = deploymentConfig;
    this.authContract = new this.web3.eth.Contract(contracts.Authentication.abi, contracts.Authentication.address);
    this.voterRegContract = new this.web3.eth.Contract(contracts.VoterRegistration.abi, contracts.VoterRegistration.address);
    this.electionMgmtContract = new this.web3.eth.Contract(contracts.ElectionManagement.abi, contracts.ElectionManagement.address);
    this.votingContract = new this.web3.eth.Contract(contracts.Voting.abi, contracts.Voting.address);
    this.resultAuditContract = new this.web3.eth.Contract(contracts.ResultAudit.abi, contracts.ResultAudit.address);

    console.log(`[Web3Service] Connected to Ganache (${RPC_URL}) with account ${this.account?.address}`);
  }

  /**
   * Format any identifier string to bytes32 format
   */
  toBytes32(value) {
    if (this.web3.utils.isHexStrict(value) && value.length === 66) {
      return value;
    }
    return this.web3.utils.keccak256(value);
  }

  /**
   * Register a voter identity hash on-chain
   */
  async registerVoterOnChain(voterHash) {
    const hashBytes32 = this.toBytes32(voterHash);
    const gas = await this.voterRegContract.methods.registerVoter(hashBytes32).estimateGas({ from: this.account.address });
    const receipt = await this.voterRegContract.methods.registerVoter(hashBytes32).send({
      from: this.account.address,
      gas: Math.floor(Number(gas) * 1.2).toString(),
    });
    return {
      voterHash: hashBytes32,
      transactionHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
    };
  }

  /**
   * Verify voter eligibility on-chain
   */
  async isVoterEligibleOnChain(voterHash) {
    const hashBytes32 = this.toBytes32(voterHash);
    return await this.voterRegContract.methods.isVoterEligible(hashBytes32).call();
  }

  /**
   * Create an election on-chain
   */
  async createElectionOnChain(electionId, title, startTimeUnix, endTimeUnix) {
    const elIdBytes32 = this.toBytes32(electionId);
    const gas = await this.electionMgmtContract.methods
      .createElection(elIdBytes32, title, startTimeUnix, endTimeUnix)
      .estimateGas({ from: this.account.address });

    const receipt = await this.electionMgmtContract.methods
      .createElection(elIdBytes32, title, startTimeUnix, endTimeUnix)
      .send({
        from: this.account.address,
        gas: Math.floor(Number(gas) * 1.2).toString(),
      });

    return {
      electionIdOnChain: elIdBytes32,
      transactionHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
    };
  }

  /**
   * Add a candidate to an election on-chain
   */
  async addCandidateOnChain(electionId, name, party) {
    const elIdBytes32 = this.toBytes32(electionId);
    const gas = await this.electionMgmtContract.methods
      .addCandidate(elIdBytes32, name, party)
      .estimateGas({ from: this.account.address });

    const receipt = await this.electionMgmtContract.methods
      .addCandidate(elIdBytes32, name, party)
      .send({
        from: this.account.address,
        gas: Math.floor(Number(gas) * 1.2).toString(),
      });

    const candidateAddedEvent = receipt.events?.CandidateAdded;
    const candidateId = candidateAddedEvent ? Number(candidateAddedEvent.returnValues.candidateId) : 1;

    return {
      candidateId,
      transactionHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
    };
  }

  /**
   * Set election lifecycle state on-chain
   * Status: 0 = Created, 1 = Active, 2 = Concluded, 3 = Cancelled
   */
  async setElectionStatusOnChain(electionId, statusIndex) {
    const elIdBytes32 = this.toBytes32(electionId);
    const gas = await this.electionMgmtContract.methods
      .setElectionStatus(elIdBytes32, statusIndex)
      .estimateGas({ from: this.account.address });

    const receipt = await this.electionMgmtContract.methods
      .setElectionStatus(elIdBytes32, statusIndex)
      .send({
        from: this.account.address,
        gas: Math.floor(Number(gas) * 1.2).toString(),
      });

    return {
      statusIndex,
      transactionHash: receipt.transactionHash,
    };
  }

  /**
   * Check whether an election is actively accepting votes on-chain
   */
  async isElectionActiveOnChain(electionId) {
    const elIdBytes32 = this.toBytes32(electionId);
    return await this.electionMgmtContract.methods.isElectionActive(elIdBytes32).call();
  }

  /**
   * Cast a vote on-chain via the Voting contract
   */
  async castVoteOnChain(electionId, voterHash, candidateId) {
    const elIdBytes32 = this.toBytes32(electionId);
    const vHashBytes32 = this.toBytes32(voterHash);

    const gas = await this.votingContract.methods
      .castVote(elIdBytes32, vHashBytes32, candidateId)
      .estimateGas({ from: this.account.address });

    const receipt = await this.votingContract.methods
      .castVote(elIdBytes32, vHashBytes32, candidateId)
      .send({
        from: this.account.address,
        gas: Math.floor(Number(gas) * 1.2).toString(),
      });

    return {
      transactionHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      gasUsed: Number(receipt.gasUsed),
    };
  }

  /**
   * Check if a voter has already voted in this election on-chain
   */
  async hasVotedOnChain(electionId, voterHash) {
    const elIdBytes32 = this.toBytes32(electionId);
    const vHashBytes32 = this.toBytes32(voterHash);
    return await this.votingContract.methods.checkIfVoted(elIdBytes32, vHashBytes32).call();
  }

  /**
   * Audit election results on-chain
   */
  async auditElectionOnChain(electionId) {
    const elIdBytes32 = this.toBytes32(electionId);
    const report = await this.resultAuditContract.methods.auditElection(elIdBytes32).call();
    const candidateResults = await this.resultAuditContract.methods.getElectionResults(elIdBytes32).call();

    return {
      electionId: report.electionId,
      title: report.title,
      totalVotesInManagement: Number(report.totalVotesInManagement),
      totalVotesInVotingContract: Number(report.totalVotesInVotingContract),
      isTallyConsistent: Boolean(report.isTallyConsistent),
      winnerCandidateId: Number(report.winnerCandidateId),
      winnerName: report.winnerName,
      winningVoteCount: Number(report.winningVoteCount),
      candidateResults: candidateResults.map((c) => ({
        candidateId: Number(c.candidateId),
        name: c.name,
        party: c.party,
        voteCount: Number(c.voteCount),
      })),
    };
  }
}

module.exports = new Web3Service();
