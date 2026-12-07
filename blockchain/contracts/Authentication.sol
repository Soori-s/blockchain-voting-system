// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title Authentication
 * @dev Access control and identity verification for the E-Voting System
 */
contract Authentication {
    address public admin;
    mapping(address => bool) public electionOfficers;

    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);
    event OfficerAdded(address indexed officer);
    event OfficerRemoved(address indexed officer);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Auth: Caller is not the admin");
        _;
    }

    modifier onlyAuthorized() {
        require(
            msg.sender == admin || electionOfficers[msg.sender],
            "Auth: Caller is not authorized"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "Auth: Invalid new admin address");
        emit AdminTransferred(admin, newAdmin);
        admin = newAdmin;
    }

    function addOfficer(address officer) external onlyAdmin {
        require(officer != address(0), "Auth: Invalid officer address");
        require(!electionOfficers[officer], "Auth: Already an officer");
        electionOfficers[officer] = true;
        emit OfficerAdded(officer);
    }

    function removeOfficer(address officer) external onlyAdmin {
        require(electionOfficers[officer], "Auth: Not an officer");
        electionOfficers[officer] = false;
        emit OfficerRemoved(officer);
    }

    function verifyOfficer(address account) external view returns (bool) {
        return account == admin || electionOfficers[account];
    }
}
