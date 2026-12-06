// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title CredentialRegistry (v2, gas-optimised)
/// @notice Registers verification data for academic credentials issued by authorized institutions.
/// @dev Only references are stored on-chain: the SHA-256 commitment of the original PDF, the IPFS CID of
///      the ENCRYPTED file, the issuer address and status. No personal data, no files, no keys.
///      Storage is packed into 3 slots per credential (new storage slots are the dominant gas cost):
///        slot 0: docHash   slot 1: cidDigest   slot 2: issuer|issuedAt|revokedAt|status|cidCodec|salted
///      The CID is rebuilt off-chain as CIDv1(codec = cidCodec, multihash = sha2-256(cidDigest)).
///      The optional institutional signature is emitted in the CredentialIssued event, not stored.
contract CredentialRegistry is AccessControl {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    enum Status { None, Active, Revoked }

    /// Result of `verify`, in the order the checks are applied.
    enum VerifyResult { NotFound, Revoked, UntrustedIssuer, HashMismatch, Valid }

    /// Multicodec codes accepted for the CID of the encrypted file.
    uint8 public constant CODEC_RAW = 0x55;    // single-block file (bafkrei…)
    uint8 public constant CODEC_DAG_PB = 0x70; // chunked file (bafybei…)

    struct Credential {
        bytes32 docHash;     // SHA-256 of the original PDF, or SHA-256(salt ‖ PDF) when `salted`
        bytes32 cidDigest;   // sha2-256 digest inside the CIDv1 of the AES-256-GCM encrypted file
        address issuer;      // institution account that registered it      ┐
        uint32 issuedAt;     // block timestamp (fits until year 2106)       │
        uint32 revokedAt;    // 0 while active                               │ one packed slot
        Status status;       //                                              │ (31 bytes)
        uint8 cidCodec;      // CODEC_RAW or CODEC_DAG_PB                     │
        bool salted;         // docHash is a salted commitment               ┘
    }

    mapping(bytes32 => Credential) private _credentials;
    mapping(address => string) public issuerName;

    event IssuerAdded(address indexed issuer, string name);
    event IssuerRemoved(address indexed issuer);
    event CredentialIssued(
        bytes32 indexed id, address indexed issuer, bytes32 docHash, uint8 cidCodec, bytes32 cidDigest, bool salted, bytes issuerSig
    );
    event CredentialRevoked(bytes32 indexed id, address indexed revokedBy, string reason);

    error ZeroAddress();
    error EmptyName();
    error AlreadyIssuer(address account);
    error NotIssuer(address account);
    error ZeroId();
    error ZeroHash();
    error EmptyCid();
    error UnsupportedCidCodec(uint8 codec);
    error CredentialExists(bytes32 id);
    error CredentialNotFound(bytes32 id);
    error AlreadyRevoked(bytes32 id);
    error NotAuthorizedToRevoke(bytes32 id, address caller);

    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    // ------------------------------------------------------------------ issuers (governance)

    function addIssuer(address account, string calldata name) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (account == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyName();
        if (hasRole(ISSUER_ROLE, account)) revert AlreadyIssuer(account);
        _grantRole(ISSUER_ROLE, account);
        issuerName[account] = name;
        emit IssuerAdded(account, name);
    }

    /// @notice Removing an issuer (e.g. key compromise) makes all its credentials verify as UntrustedIssuer.
    function removeIssuer(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!hasRole(ISSUER_ROLE, account)) revert NotIssuer(account);
        _revokeRole(ISSUER_ROLE, account);
        emit IssuerRemoved(account);
        // issuerName is kept so verifiers can still see who the former issuer was.
    }

    function isTrustedIssuer(address account) public view returns (bool) {
        return hasRole(ISSUER_ROLE, account);
    }

    // ------------------------------------------------------------------ credentials

    /// @param issuerSig optional EIP-191 signature over docHash by the issuer's key; emitted, not stored.
    function issueCredential(
        bytes32 id,
        bytes32 docHash,
        uint8 cidCodec,
        bytes32 cidDigest,
        bool salted,
        bytes calldata issuerSig
    ) external onlyRole(ISSUER_ROLE) {
        if (id == bytes32(0)) revert ZeroId();
        if (docHash == bytes32(0)) revert ZeroHash();
        if (cidDigest == bytes32(0)) revert EmptyCid();
        if (cidCodec != CODEC_RAW && cidCodec != CODEC_DAG_PB) revert UnsupportedCidCodec(cidCodec);
        if (_credentials[id].status != Status.None) revert CredentialExists(id);

        _credentials[id] = Credential({
            docHash: docHash,
            cidDigest: cidDigest,
            issuer: msg.sender,
            issuedAt: uint32(block.timestamp),
            revokedAt: 0,
            status: Status.Active,
            cidCodec: cidCodec,
            salted: salted
        });
        emit CredentialIssued(id, msg.sender, docHash, cidCodec, cidDigest, salted, issuerSig);
    }

    /// @notice Only the original issuer (while still trusted) or the admin can revoke.
    function revokeCredential(bytes32 id, string calldata reason) external {
        Credential storage c = _credentials[id];
        if (c.status == Status.None) revert CredentialNotFound(id);
        if (c.status == Status.Revoked) revert AlreadyRevoked(id);
        bool isOwnIssuer = msg.sender == c.issuer && hasRole(ISSUER_ROLE, msg.sender);
        if (!isOwnIssuer && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotAuthorizedToRevoke(id, msg.sender);
        }
        c.status = Status.Revoked;
        c.revokedAt = uint32(block.timestamp);
        emit CredentialRevoked(id, msg.sender, reason);
    }

    // ------------------------------------------------------------------ reads (free, no gas for callers)

    function getCredential(bytes32 id) external view returns (Credential memory) {
        Credential memory c = _credentials[id];
        if (c.status == Status.None) revert CredentialNotFound(id);
        return c;
    }

    function exists(bytes32 id) external view returns (bool) {
        return _credentials[id].status != Status.None;
    }

    /// @notice One-call check used by verifiers: existence → revocation → issuer trust → hash match.
    function verify(bytes32 id, bytes32 docHash) external view returns (VerifyResult) {
        Credential storage c = _credentials[id];
        if (c.status == Status.None) return VerifyResult.NotFound;
        if (c.status == Status.Revoked) return VerifyResult.Revoked;
        if (!hasRole(ISSUER_ROLE, c.issuer)) return VerifyResult.UntrustedIssuer;
        if (c.docHash != docHash) return VerifyResult.HashMismatch;
        return VerifyResult.Valid;
    }
}
