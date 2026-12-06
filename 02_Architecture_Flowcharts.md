# Ethereum Day — Architecture Flowcharts

**Team:** All Rounders

## Flowchart A — Issuing / Storing

```text
UNIVERSITY / AUTHORIZED ISSUER
              |
              v
    Verify academic record
              |
              v
    Generate final certificate
              |
              v
      Calculate SHA-256 hash
              |
              +----------------------------+
              |                            |
              v                            v
 Sign credential hash (optional)    Encrypt certificate
 with institutional private key     using AES-256-GCM
              |                            |
              v                            v
 Preserve signature for             Upload ciphertext to IPFS
 later verification                         |
                                           v
                                      Receive CID
                                           |
              +----------------------------+
              |
              v
 Ethereum smart contract transaction
 (signed by authorized university account)
              |
              v
 Check issuer permissions
              |
              v
 Store selected verification data:
 - Credential ID
 - SHA-256 digest of original PDF
 - IPFS CID for encrypted content
 - Issuer address/reference
 - Current status
              |
              v
 Student receives certificate and verification QR/link
```

### Notes

- CID identifies the encrypted IPFS content; it is not necessarily the SHA-256 digest of the original PDF.
- Keep the full certificate, personal information, AES key, and private signing keys off public contract storage.
- IPFS availability requires pinning or another retention arrangement.

## Flowchart B — Verifying

```text
EMPLOYER / VERIFIER
        |
        v
 Scan QR code or enter credential ID
        |
        v
 Read record from Ethereum smart contract
        |
        v
 Check record exists, issuer is trusted, status is active
        |
        v
 Obtain certificate from holder or retrieve ciphertext using CID
        |
        v
 If encrypted: obtain authorized key and decrypt
        |
        v
 Calculate SHA-256 of exact original PDF bytes
        |
        v
 Compare calculated digest with registered digest
        |
        +--------------------------+
        |                          |
        v                          v
     MATCH                    MISMATCH
        |                          |
        v                          v
 Verify institutional        Flag a discrepancy;
 signature if used           do not mark verified
        |
        v
 Check status and issuer trust again as required
        |
        v
 All required checks pass?
        |
        +--------------------------+
        |                          |
        v                          v
       YES                    NO / INCOMPLETE
        |                          |
        v                          v
 CREDENTIAL VERIFIED       Revoked / untrusted / mismatch /
                           unable to verify
```

## Disclaimers for Demonstration

- Read-only contract calls generally do not require an on-chain transaction fee.
- Issuing and revoking credentials are state-changing operations and generally require gas paid in ETH.
- A successful match proves the file matches the trusted registered digest; it does not independently prove the academic facts were truthful at issuance.
