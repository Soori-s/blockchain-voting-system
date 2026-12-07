// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Authentication.sol";

/**
 * @title VoterRegistration
 * @dev Manages voter identity hashes, eligibility, and on-chain registration state
 */
contract VoterRegistration {
    Authentication public authContract;

    struct VoterInfo {
        bool isRegistered;
        bool isEligible;
        uint256 registrationTime;
    }

    // Mapping from voter identity hash (keccak256 / sha256) to VoterInfo
    mapping(bytes32 => VoterInfo) private voters;
    uint256 public totalRegisteredVoters;

    event VoterRegistered(bytes32 indexed voterHash, uint256 timestamp);
    event VoterStatusUpdated(bytes32 indexed voterHash, bool isEligible);

    modifier onlyAuthorized() {
        require(authContract.verifyOfficer(msg.sender), "VoterReg: Unauthorized caller");
        _;
    }

    constructor(address _authContractAddress) {
        require(_authContractAddress != address(0), "VoterReg: Invalid auth contract address");
        authContract = Authentication(_authContractAddress);
    }

    /**
     * @dev Register a new voter using their anonymous identity hash
     */
    function registerVoter(bytes32 voterHash) external onlyAuthorized {
        require(voterHash != bytes32(0), "VoterReg: Invalid voter hash");
        require(!voters[voterHash].isRegistered, "VoterReg: Voter already registered");

        voters[voterHash] = VoterInfo({
            isRegistered: true,
            isEligible: true,
            registrationTime: block.timestamp
        });

        totalRegisteredVoters++;
        emit VoterRegistered(voterHash, block.timestamp);
    }

    /**
     * @dev Batch register voters
     */
    function registerVotersBatch(bytes32[] calldata voterHashes) external onlyAuthorized {
        for (uint256 i = 0; i < voterHashes.length; i++) {
            bytes32 vHash = voterHashes[i];
            if (vHash != bytes32(0) && !voters[vHash].isRegistered) {
                voters[vHash] = VoterInfo({
                    isRegistered: true,
                    isEligible: true,
                    registrationTime: block.timestamp
                });
                totalRegisteredVoters++;
                emit VoterRegistered(vHash, block.timestamp);
            }
        }
    }

    /**
     * @dev Set eligibility status of a registered voter
     */
    function setVoterEligibility(bytes32 voterHash, bool isEligible) external onlyAuthorized {
        require(voters[voterHash].isRegistered, "VoterReg: Voter not registered");
        voters[voterHash].isEligible = isEligible;
        emit VoterStatusUpdated(voterHash, isEligible);
    }

    /**
     * @dev Check if a voter is eligible to vote
     */
    function isVoterEligible(bytes32 voterHash) external view returns (bool) {
        return voters[voterHash].isRegistered && voters[voterHash].isEligible;
    }

    /**
     * @dev Retrieve voter details
     */
    function getVoter(bytes32 voterHash) external view returns (bool isRegistered, bool isEligible, uint256 registrationTime) {
        VoterInfo memory v = voters[voterHash];
        return (v.isRegistered, v.isEligible, v.registrationTime);
    }
}
