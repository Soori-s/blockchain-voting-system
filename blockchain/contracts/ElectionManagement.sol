// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Authentication.sol";

/**
 * @title ElectionManagement
 * @dev Creates and manages elections, candidate rosters, and election lifecycles
 */
contract ElectionManagement {
    Authentication public authContract;

    enum ElectionStatus { Created, Active, Concluded, Cancelled }

    struct Candidate {
        uint256 id;
        string name;
        string party;
        uint256 voteCount;
    }

    struct Election {
        bytes32 electionId;
        string title;
        uint256 startTime;
        uint256 endTime;
        ElectionStatus status;
        uint256 candidateCount;
        uint256 totalVotes;
    }

    mapping(bytes32 => Election) public elections;
    mapping(bytes32 => mapping(uint256 => Candidate)) public candidates;
    bytes32[] public electionIds;

    event ElectionCreated(bytes32 indexed electionId, string title, uint256 startTime, uint256 endTime);
    event CandidateAdded(bytes32 indexed electionId, uint256 indexed candidateId, string name, string party);
    event ElectionStatusChanged(bytes32 indexed electionId, ElectionStatus newStatus);

    modifier onlyAuthorized() {
        require(authContract.verifyOfficer(msg.sender), "ElectionMgmt: Unauthorized caller");
        _;
    }

    constructor(address _authContractAddress) {
        require(_authContractAddress != address(0), "ElectionMgmt: Invalid auth address");
        authContract = Authentication(_authContractAddress);
    }

    function createElection(
        bytes32 electionId,
        string calldata title,
        uint256 startTime,
        uint256 endTime
    ) external onlyAuthorized {
        require(electionId != bytes32(0), "ElectionMgmt: Invalid ID");
        require(elections[electionId].electionId == bytes32(0), "ElectionMgmt: Election already exists");
        require(bytes(title).length > 0, "ElectionMgmt: Title required");
        require(endTime > startTime, "ElectionMgmt: End time must be after start time");

        elections[electionId] = Election({
            electionId: electionId,
            title: title,
            startTime: startTime,
            endTime: endTime,
            status: ElectionStatus.Created,
            candidateCount: 0,
            totalVotes: 0
        });

        electionIds.push(electionId);
        emit ElectionCreated(electionId, title, startTime, endTime);
    }

    function addCandidate(
        bytes32 electionId,
        string calldata name,
        string calldata party
    ) external onlyAuthorized returns (uint256 candidateId) {
        Election storage el = elections[electionId];
        require(el.electionId != bytes32(0), "ElectionMgmt: Election does not exist");
        require(el.status == ElectionStatus.Created, "ElectionMgmt: Candidates only addable in Created state");
        require(bytes(name).length > 0, "ElectionMgmt: Candidate name required");

        el.candidateCount++;
        candidateId = el.candidateCount;

        candidates[electionId][candidateId] = Candidate({
            id: candidateId,
            name: name,
            party: party,
            voteCount: 0
        });

        emit CandidateAdded(electionId, candidateId, name, party);
    }

    function setElectionStatus(bytes32 electionId, ElectionStatus newStatus) external onlyAuthorized {
        Election storage el = elections[electionId];
        require(el.electionId != bytes32(0), "ElectionMgmt: Election does not exist");
        el.status = newStatus;
        emit ElectionStatusChanged(electionId, newStatus);
    }

    function getCandidate(bytes32 electionId, uint256 candidateId) external view returns (
        uint256 id,
        string memory name,
        string memory party,
        uint256 voteCount
    ) {
        Candidate memory c = candidates[electionId][candidateId];
        require(c.id != 0, "ElectionMgmt: Candidate not found");
        return (c.id, c.name, c.party, c.voteCount);
    }

    function isElectionActive(bytes32 electionId) external view returns (bool) {
        Election memory el = elections[electionId];
        if (el.electionId == bytes32(0)) return false;
        if (el.status != ElectionStatus.Active) return false;
        if (block.timestamp < el.startTime || block.timestamp > el.endTime) return false;
        return true;
    }

    function getElectionCount() external view returns (uint256) {
        return electionIds.length;
    }

    function getElectionDetails(bytes32 electionId) external view returns (
        bytes32 id,
        string memory title,
        uint256 startTime,
        uint256 endTime,
        ElectionStatus status,
        uint256 candidateCount,
        uint256 totalVotes
    ) {
        Election memory el = elections[electionId];
        require(el.electionId != bytes32(0), "ElectionMgmt: Election does not exist");
        return (
            el.electionId,
            el.title,
            el.startTime,
            el.endTime,
            el.status,
            el.candidateCount,
            el.totalVotes
        );
    }

    /**
     * @dev Internal/authorized increment called by Voting contract
     */
    function recordVote(bytes32 electionId, uint256 candidateId) external {
        Election storage el = elections[electionId];
        require(el.electionId != bytes32(0), "ElectionMgmt: Election not found");
        require(candidateId > 0 && candidateId <= el.candidateCount, "ElectionMgmt: Invalid candidate ID");

        candidates[electionId][candidateId].voteCount++;
        el.totalVotes++;
    }
}
