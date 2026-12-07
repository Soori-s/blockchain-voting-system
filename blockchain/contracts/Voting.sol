// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Authentication.sol";
import "./VoterRegistration.sol";
import "./ElectionManagement.sol";

/**
 * @title Voting
 * @dev Core smart contract enforcing anonymous, tamper-proof, single-vote execution on-chain
 */
contract Voting {
    Authentication public authContract;
    VoterRegistration public voterRegistrationContract;
    ElectionManagement public electionManagementContract;

    // electionId => voterHash => hasVoted
    mapping(bytes32 => mapping(bytes32 => bool)) public hasVoted;

    // electionId => total votes cast
    mapping(bytes32 => uint256) public electionVoteCount;

    event VoteCast(
        bytes32 indexed electionId,
        bytes32 indexed voterHash,
        uint256 candidateId,
        uint256 timestamp
    );

    modifier onlyAuthorized() {
        require(authContract.verifyOfficer(msg.sender), "Voting: Caller is not authorized");
        _;
    }

    constructor(
        address _authAddress,
        address _voterRegAddress,
        address _electionMgmtAddress
    ) {
        require(_authAddress != address(0), "Voting: Invalid auth address");
        require(_voterRegAddress != address(0), "Voting: Invalid voter reg address");
        require(_electionMgmtAddress != address(0), "Voting: Invalid election mgmt address");

        authContract = Authentication(_authAddress);
        voterRegistrationContract = VoterRegistration(_voterRegAddress);
        electionManagementContract = ElectionManagement(_electionMgmtAddress);
    }

    /**
     * @dev Cast an anonymous ballot for an active election
     * @param electionId The unique identifier of the election
     * @param voterHash The anonymized cryptographic hash of the voter
     * @param candidateId The numeric identifier of the candidate
     */
    function castVote(
        bytes32 electionId,
        bytes32 voterHash,
        uint256 candidateId
    ) external onlyAuthorized returns (bool) {
        // 1. Verify Voter Eligibility on-chain
        require(
            voterRegistrationContract.isVoterEligible(voterHash),
            "Voting: Voter is not registered or ineligible"
        );

        // 2. Verify Election is Active
        require(
            electionManagementContract.isElectionActive(electionId),
            "Voting: Election is not currently active"
        );

        // 3. Strict On-Chain Double Voting Prevention
        require(
            !hasVoted[electionId][voterHash],
            "Voting: Voter has already cast a ballot in this election"
        );

        // 4. Mark Voter as Voted
        hasVoted[electionId][voterHash] = true;
        electionVoteCount[electionId]++;

        // 5. Record Vote in ElectionManagement
        electionManagementContract.recordVote(electionId, candidateId);

        // 6. Emit verifiable VoteCast event
        emit VoteCast(electionId, voterHash, candidateId, block.timestamp);

        return true;
    }

    /**
     * @dev Check if a voter has voted in a particular election
     */
    function checkIfVoted(bytes32 electionId, bytes32 voterHash) external view returns (bool) {
        return hasVoted[electionId][voterHash];
    }
}
