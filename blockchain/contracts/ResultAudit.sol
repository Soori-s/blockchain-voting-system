// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Authentication.sol";
import "./ElectionManagement.sol";
import "./Voting.sol";

/**
 * @title ResultAudit
 * @dev Read-only auditing and verification contract for election results and tally integrity
 */
contract ResultAudit {
    Authentication public authContract;
    ElectionManagement public electionManagementContract;
    Voting public votingContract;

    struct CandidateResult {
        uint256 candidateId;
        string name;
        string party;
        uint256 voteCount;
    }

    struct ElectionAuditReport {
        bytes32 electionId;
        string title;
        uint256 totalVotesInManagement;
        uint256 totalVotesInVotingContract;
        bool isTallyConsistent;
        uint256 winnerCandidateId;
        string winnerName;
        uint256 winningVoteCount;
    }

    constructor(
        address _authAddress,
        address _electionMgmtAddress,
        address _votingAddress
    ) {
        require(_authAddress != address(0), "ResultAudit: Invalid auth address");
        require(_electionMgmtAddress != address(0), "ResultAudit: Invalid election mgmt address");
        require(_votingAddress != address(0), "ResultAudit: Invalid voting address");

        authContract = Authentication(_authAddress);
        electionManagementContract = ElectionManagement(_electionMgmtAddress);
        votingContract = Voting(_votingAddress);
    }

    /**
     * @dev Fetch complete results for all candidates in an election
     */
    function getElectionResults(bytes32 electionId) external view returns (CandidateResult[] memory results) {
        (, , , , , uint256 candidateCount, ) = electionManagementContract.getElectionDetails(electionId);
        results = new CandidateResult[](candidateCount);

        for (uint256 i = 1; i <= candidateCount; i++) {
            (uint256 id, string memory name, string memory party, uint256 count) = 
                electionManagementContract.getCandidate(electionId, i);
            results[i - 1] = CandidateResult({
                candidateId: id,
                name: name,
                party: party,
                voteCount: count
            });
        }
    }

    /**
     * @dev Audit an election to verify total vote integrity and determine the leader/winner
     */
    function auditElection(bytes32 electionId) external view returns (ElectionAuditReport memory report) {
        (, string memory title, , , , uint256 candidateCount, uint256 totalVotesInMgmt) = 
            electionManagementContract.getElectionDetails(electionId);

        uint256 totalVotesInVoting = votingContract.electionVoteCount(electionId);
        bool isConsistent = (totalVotesInMgmt == totalVotesInVoting);

        uint256 topVotes = 0;
        uint256 winningId = 0;
        string memory winningName = "None";

        for (uint256 i = 1; i <= candidateCount; i++) {
            (uint256 id, string memory name, , uint256 count) = 
                electionManagementContract.getCandidate(electionId, i);
            if (count > topVotes) {
                topVotes = count;
                winningId = id;
                winningName = name;
            }
        }

        report = ElectionAuditReport({
            electionId: electionId,
            title: title,
            totalVotesInManagement: totalVotesInMgmt,
            totalVotesInVotingContract: totalVotesInVoting,
            isTallyConsistent: isConsistent,
            winnerCandidateId: winningId,
            winnerName: winningName,
            winningVoteCount: topVotes
        });
    }
}
