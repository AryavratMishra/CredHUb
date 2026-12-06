# Ethereum Day — Student Pitch Submission

## 1. Team Details

**Team Name:** All Rounders

**Team Members:**
- Aryavrat Mishra
- Aakash Singh
- Rohit Pawar
- Ajay Singh Yadav

## 2. Pitch Title

**An Ethereum-Based Platform for Issuing and Instantly Verifying Tamper-Resistant Academic Credentials Using Smart Contracts**

## 3. Pitch Overview

Our pitch proposes a platform that helps educational institutions issue academic credentials and enables employers, universities, and other authorized verifiers to check those credentials digitally. The idea combines cryptographic hashing, digital signatures, encryption, decentralized content storage, and Ethereum smart contracts.

The central problem is not simply how to store a digital certificate. It is how to verify that the certificate corresponds to a trusted issuer's record, that its contents have not changed since issuance, and that its status has not been revoked. Traditional verification processes vary by institution and may involve document uploads, physical checks, issuer databases, email communication, or manual approval. Such processes can be time-consuming and can depend on the availability and interoperability of institutional systems. A centralized database is not inherently insecure, but relying on one system as the only source of verification can create a single point of operational dependence.

Our proposed approach registers selected verification information on Ethereum, while keeping the full academic document and its sensitive contents off the public blockchain. This separation aims to retain independent verifiability without publishing students' personal information on-chain.

## 4. Problem Statement and Motivation

During admissions, recruitment, scholarship applications, and further education, institutions need to establish whether an academic document is genuine. A certificate may look authentic while containing altered marks, a modified graduation year, or other incorrect information. Serial numbers and manual cross-checks can help, but a verifier may still need to contact the issuing authority or query a specific database.

The project is motivated by the need for a verification process that can be checked independently against a trustworthy record. An IIT Indore admission-document verification scenario provides a relatable illustration: students may upload academic documents during an application and later present originals for checks. The exact procedure differs across institutions; this example is a motivation for the problem, not a claim that every institution follows an identical process.

The design must answer four questions:

- Who issued the credential, and was that issuer authorized?
- Does the presented file match the credential originally registered?
- Is the credential currently active or has it been revoked?
- Can a verifier access the relevant record without depending entirely on manual communication with the issuer?

## 5. Proposed Solution

The platform uses an **issuer–holder–verifier** model. An educational institution (**issuer**) confirms the academic record and creates the credential. The student (**holder**) receives the digital certificate and a verification link or QR code. An employer or another institution (**verifier**) uses the link or credential ID to check the credential against the registered record.

At issuance, the application calculates a SHA-256 digest of the final certificate file. SHA-256 produces a fixed-length cryptographic fingerprint. The system encrypts the certificate using AES-256-GCM to protect confidentiality, then stores the encrypted file on IPFS. IPFS returns a Content Identifier (CID) that can be used to retrieve that encrypted content, provided one or more nodes continue to host it.

The authorized institution's Ethereum account signs a transaction that calls the credential smart contract. The contract checks issuer permissions and registers selected verification information, which may include the credential ID, SHA-256 digest, IPFS CID, issuer address or reference, and credential status. The complete certificate, personal student data, and AES decryption key are **not** placed in public smart-contract storage.

During verification, the verifier reads the existing record from Ethereum, checks the issuer and status, and obtains the certificate either from the holder or from IPFS through an authorized access process. If the file is encrypted, it must be decrypted with an appropriately managed key before the application recalculates the SHA-256 digest over the original certificate bytes. The newly calculated digest is compared with the digest registered at issuance. A match means the presented file matches the registered digital reference; a mismatch flags a discrepancy. If implemented, an institutional digital signature can also be checked using a trusted public key.

## 6. Architecture and Technologies

### A. SHA-256 — Document integrity

SHA-256 creates the digest used as the document's digital fingerprint. It helps detect whether the exact file bytes differ from the file that was registered. It does not hide the document or independently prove who issued it.

### B. AES-256-GCM — Confidentiality

AES-256-GCM encrypts the certificate and provides authenticated encryption. The encryption key is managed separately and is not placed in a public smart contract, transaction, or general-purpose QR code. Secure key sharing and recovery are necessary for an employer to access an encrypted file.

### C. IPFS and CID — Content-addressed storage

IPFS is a peer-to-peer system for retrieving content using content-based identifiers. The CID identifies the stored representation—here, the encrypted file—and is not necessarily equal to the SHA-256 digest of the original, unencrypted PDF. IPFS does not guarantee permanent availability by itself, so the issuer or storage providers must pin and retain the encrypted content.

### D. Ethereum — Shared verification record

Ethereum provides a public blockchain on which authorized transactions can register credential references and update status. Verifiers can read the existing contract state without necessarily submitting a new transaction.

### E. Smart contracts — Rules and state

The smart contract enforces programmed rules such as issuer authorization, credential registration, uniqueness checks, and revocation. The quality of the outcome depends on correctly designed and tested code.

### F. Public and private keys; digital signatures

The university's Ethereum wallet uses a private key to sign a transaction; the network verifies that transaction's signature. A separate institutional key may be used to sign the credential or its digest. A trusted public key can verify that signature. These keys should be managed separately where appropriate, and private keys must remain secret.

### G. Ether and gas

State-changing Ethereum transactions—such as credential registration or revocation—consume gas, with transaction fees paid in Ether (ETH). A typical read-only lookup of existing contract data does not require the verifier to pay an on-chain transaction fee.

## 7. Workflow A — Issuing / Storing

1. The issuer authenticates to the platform and confirms the student's academic record using the institution's authoritative process.
2. The issuer creates and finalizes the digital credential.
3. The application calculates the SHA-256 digest of the exact final PDF bytes.
4. If credential-level signatures are used, the institution signs the relevant credential data or digest with its institutional signing key.
5. The certificate is encrypted using AES-256-GCM and the encryption key is securely managed.
6. The encrypted file is added to IPFS, producing a CID. The issuer or a storage provider pins the file to help maintain availability.
7. The authorized university Ethereum account signs and submits a transaction to the smart contract.
8. The contract checks issuer authorization and registers the credential ID, digest, CID, issuer reference, and status if the transaction succeeds.
9. After the transaction is included and sufficiently confirmed, the holder receives the certificate, credential ID, and verification link or QR code.

## 8. Workflow B — Verifying

1. The verifier scans the QR code or enters the credential ID in a trusted verification application.
2. The application reads the credential record from Ethereum.
3. It checks that the record exists, the issuer is trusted, and the recorded status is active.
4. The verifier obtains the certificate from the holder or retrieves the encrypted file using the CID.
5. When retrieving encrypted content, the verifier obtains authorized access to the decryption key and decrypts the certificate.
6. The application calculates SHA-256 over the exact original PDF bytes and compares the result with the trusted digest registered at issuance.
7. If an institutional signature is part of the design, the verifier checks it using the appropriate trusted public key.
8. The application presents a clear outcome: **verified**, **hash mismatch**, **revoked**, **untrusted issuer**, or **unable to verify** because of missing data or unavailable services.

## 9. Importance and Expected Benefits

The proposed system could reduce repetitive manual verification by allowing a verifier to inspect the registered credential record independently. It could help identify modified documents by comparing hashes, clarify which institution registered a credential, and expose revocation status. IPFS could reduce dependence on one document server by allowing content to be retrieved from other available providers. Encryption helps keep certificate content confidential while using decentralized storage.

The project also provides a practical demonstration of how complementary technologies address different needs:

| Need | Technology |
|---|---|
| Integrity | Hashing (SHA-256) |
| Origin of signed data | Digital signatures |
| Confidentiality | Encryption (AES-256-GCM) |
| Content-addressed storage | IPFS |
| Shared verification records and programmed rules | Ethereum smart contracts |

## 10. Security, Privacy, and Limitations

The design is **tamper-resistant, not infallible**. A blockchain cannot independently prove that academic information was truthful when entered by an authorized issuer. SHA-256 establishes a match with a registered fingerprint, not the factual correctness of the record. A public blockchain can reveal transaction data and metadata, so unnecessary personal information should not be recorded on-chain. Hashes can also create privacy concerns if they are linkable to predictable documents; a privacy review may recommend salting or commitment techniques.

IPFS does not guarantee that a file will remain available permanently. Pinning and a clear storage-retention strategy are needed. Encryption keys and institutional private keys must be protected, rotated or revoked when necessary, and never exposed in the public contract. Smart contracts should be tested for access-control errors, overwriting, revocation mistakes, and other vulnerabilities. A production deployment would also need governance rules for issuer onboarding, key compromise, credential correction, and recovery.

## 11. Project Scope

The pitch presents a proposed architecture. A practical prototype could demonstrate issuing a sample credential on a test network, registering a digest and CID, and verifying that a supplied PDF matches the registered digest. Demonstration data should be fictional; real student personal information and production credentials should not be placed on a public blockchain without a careful privacy, security, legal, and operational review.

## 12. Supporting Materials Included

- `Academic_Credentials_Pitch.pptx` — editable presentation deck
- `Academic_Credentials_Pitch.pdf` — PDF version of the deck
- `Slide_Preview.png` — overview image of the slides

## 13. Keywords

Ethereum · smart contracts · SHA-256 · digital signatures · public and private keys · AES-256-GCM · IPFS · Content Identifier (CID) · academic credentials · document integrity · decentralized verification · credential revocation
