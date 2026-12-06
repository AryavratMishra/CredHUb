# Implementation Plan — Academic Credentials on Ethereum

**Team:** All Rounders · **Source docs:** `01_Team_and_Pitch_Details.md`, `02_Architecture_Flowcharts.md`

This plan turns the pitch into a working prototype. It is split into **7 phases**. Each phase is sized to finish in **one Claude session**, ends with passing checks, and updates `README.md` with what was built.

---

## How to resume in a new session

Paste this into a fresh session:

> Read `IMPLEMENTATION_PLAN.md` and `README.md` in this folder. Do **Phase N** only. When done, tick its checkboxes here and add a "Phase N" section to README.md.

The **Status** table below is the source of truth for what is done.

## Status

| Phase | Name | Status |
|---|---|---|
| 0 | Project setup | ✅ Done |
| 1 | Smart contract + tests | ✅ Done |
| 2 | Crypto & storage library | ✅ Done |
| 3 | Backend API | ✅ Done |
| 4 | Frontend (Issuer / Holder / Verifier) | ✅ Done |
| 5 | Testnet deployment + demo | ✅ Done |
| 6 | Hardening, privacy & final docs | ✅ Done |

---

## Tech stack (decided)

| Concern | Choice | Why |
|---|---|---|
| Smart contract | Solidity ^0.8.24 + OpenZeppelin `AccessControl` | Standard, audited role handling |
| Contract tooling | Hardhat (JavaScript) + ethers v6 + chai | Simple local chain and tests |
| Backend | Node.js + Express | Same language as contract tooling |
| Hashing | SHA-256 (Node `crypto`) | As in pitch |
| Encryption | AES-256-GCM (Node `crypto`) | As in pitch; 12-byte IV, 16-byte auth tag |
| Institutional signature | ECDSA via ethers `signMessage` (EIP-191) over the digest | Verifiable with a public address; no extra crypto library |
| IPFS | Pluggable adapter: **local mock** (default, offline) + **Pinata** (real pinning, Phase 5) | Demo works without any IPFS daemon |
| Frontend | React + Vite, ethers v6, `qrcode` / `html5-qrcode` | Quick to build, QR show + scan |
| Testnet | Sepolia (via Alchemy/Infura RPC) | Free test ETH |

Node in this machine: v25. Hardhat may print an "unsupported Node version" warning; it still works. If it breaks, use Node 22 LTS (`nvm install 22`).

## Folder layout (target)

```
Academic smartcontracts/
├── IMPLEMENTATION_PLAN.md
├── README.md
├── contracts/          # Hardhat project (Solidity, tests, deploy scripts)
├── lib/                # Shared crypto + IPFS code (used by backend & scripts)
├── backend/            # Express API
├── frontend/           # React app
└── demo/               # Fictional sample certificates + demo script
```

## Key design decisions (apply to all phases)

1. **On-chain record** per credential: `credentialId (bytes32)`, `docHash (bytes32, SHA-256 of original PDF)`, `cid (string, IPFS CID of ciphertext)`, `issuer (address)`, `issuedAt (uint64)`, `status (Active | Revoked)`, optional `issuerSignature (bytes)`.
2. **Never on-chain:** the PDF, student name/personal data, AES key, private keys.
3. **Credential ID** = random 32 bytes generated off-chain; contract rejects duplicates.
4. **AES key handling (prototype):** one random key per credential. The backend keystore stores it (file-based, for the demo). The holder gets:
   - a **public QR / link** with only the credential ID → the verifier can check issuer + status and verify a PDF the holder sends them;
   - a **private share link** with the key in the URL fragment (`#k=...`, which is never sent to servers) → lets a verifier fetch and decrypt the file from IPFS.
5. **Verification outcomes** (exactly as in the pitch): `VERIFIED`, `HASH_MISMATCH`, `REVOKED`, `UNTRUSTED_ISSUER`, `UNABLE_TO_VERIFY` (plus `NOT_FOUND` as a sub-case of unable to verify).
6. **All demo data is fictional.**

---

## Phase 0 — Project setup

**Goal:** Empty but runnable skeleton.

- [x] `git init`, `.gitignore` (node_modules, .env, artifacts, cache, keystore, uploads)
- [x] Create `contracts/` Hardhat project (JS, ethers v6 toolbox), install OpenZeppelin
- [x] Create `lib/`, `backend/`, `frontend/`, `demo/` folders with placeholder `package.json`s
- [x] Root `package.json` with npm workspaces and scripts: `test`, `node` (local chain), `dev`
- [x] `.env.example` listing every variable that will be needed (RPC URL, deployer key, Pinata JWT, etc.)
- [x] Confirm `npx hardhat compile` and `npx hardhat test` run (with an empty test)

**Done when:** compile and test commands succeed. **README:** setup steps, folder map.

## Phase 1 — Smart contract `CredentialRegistry.sol`

**Goal:** On-chain rules from Workflow A step 7–8 and Workflow B step 2–3.

Contract API:
- Roles: `DEFAULT_ADMIN_ROLE` (governance), `ISSUER_ROLE` (universities)
- `addIssuer(address, string name)` / `removeIssuer(address)`: admin only; keeps an issuer name registry
- `issueCredential(bytes32 id, bytes32 docHash, string cid, bytes issuerSig)`: issuer only; rejects zero hash, empty CID and duplicate ID
- `revokeCredential(bytes32 id, string reason)`: only the original issuer, or the admin
- `getCredential(bytes32 id) view` → full record
- `isTrustedIssuer(address) view`
- `verify(bytes32 id, bytes32 docHash) view` → status enum (`NotFound`, `Revoked`, `UntrustedIssuer`, `HashMismatch`, `Valid`)
- Events: `IssuerAdded`, `IssuerRemoved`, `CredentialIssued`, `CredentialRevoked`
- Custom errors instead of revert strings (cheaper gas)

Tests (Hardhat + chai), at least:
- [x] Admin can add/remove issuers; non-admin cannot
- [x] Issuer can issue; non-issuer reverts
- [x] Duplicate ID, zero hash and empty CID revert
- [x] Revoke: issuer OK, another issuer reverts, admin OK, double-revoke reverts
- [x] `verify` returns each of the 5 statuses correctly
- [x] A removed issuer's old credentials show as `UntrustedIssuer`
- [x] Gas report enabled (`hardhat-gas-reporter`)
- [x] `scripts/deploy.js` deploys to the local Hardhat node and writes the address + ABI to `contracts/deployments/<network>.json`

**Done when:** all tests pass and a local deploy works. **README:** contract overview, function table, how to run tests.

## Phase 2 — Crypto & storage library (`lib/`)

**Goal:** Reusable, tested building blocks for Workflow A steps 3–6 and Workflow B steps 4–7.

- [x] `hash.js`: `sha256(buffer) → 0x…` hex (bytes32-compatible)
- [x] `aes.js`: `generateKey()`, `encrypt(buffer, key) → {iv, tag, ciphertext}` packed into one buffer, and `decrypt(packed, key)`. Tampered ciphertext must throw.
- [x] `signature.js`: `signDigest(wallet, digest)` and `recoverSigner(digest, sig)` (EIP-191)
- [x] `ipfs/index.js`: adapter interface `add(buffer) → cid`, `get(cid) → buffer`
  - `ipfs/mock.js`: stores files in `.ipfs-mock/`, computes a real CIDv1 with the `multiformats` package, so CIDs look and behave like real ones
  - `ipfs/pinata.js`: upload/pin via Pinata API, fetch via gateway (used in Phase 5). ⚠️ Written but not yet tested against the live service; test in Phase 5
  - Choose the adapter with the `IPFS_PROVIDER=mock|pinata` env variable
- [x] `credentialId.js`: random bytes32
- [x] Unit tests (node:test or mocha): hash known vector, AES round-trip + tamper detection, signature recover, mock IPFS round-trip

**Done when:** lib tests pass. **README:** what each module does, mapped to the pitch's technology table.

## Phase 3 — Backend API (`backend/`)

**Goal:** One service that runs the full issuing and verifying workflows against the contract.

Endpoints:
- [x] `POST /api/issuers/login`: simple demo auth (API key per issuer, from `.env`) → session token
- [x] `POST /api/credentials` (issuer, multipart PDF + fictional metadata): hash → sign → encrypt → IPFS add → `issueCredential` tx → wait for confirmation → store AES key in keystore → return `{credentialId, txHash, cid, verifyUrl, shareUrl, qrPngDataUrl}`
- [x] `POST /api/credentials/:id/revoke` (issuer)
- [x] `GET /api/credentials/:id`: on-chain record + issuer name (read-only, no gas)
- [x] `POST /api/verify` (multipart: credentialId + PDF) → one of the 5 outcomes with a reason per check
- [x] `POST /api/verify/by-key` (credentialId + key): fetch ciphertext from IPFS → decrypt → hash → compare → outcome
- [x] Keystore: `backend/keystore/<id>.json` (git-ignored); the key is only returned to the issuer at creation
- [x] Input validation (PDF only, size limit), error handling, CORS for the frontend
- [x] Integration test: start Hardhat node → deploy → issue a sample PDF → verify OK → verify an altered PDF → `HASH_MISMATCH` → revoke → `REVOKED`

**Done when:** the integration test passes end to end. **README:** API table, curl examples, how to run locally.

## Phase 4 — Frontend (`frontend/`)

**Goal:** Usable demo UI for the three roles.

- [x] **Issuer page:** login with demo key, upload PDF + fictional student fields, issue, then show the tx hash, credential ID, QR and share link; list issued credentials; revoke button
- [x] **Holder page** (`/credential/:id`): shows the record, the QR code (ID only) and "copy private share link"
- [x] **Verifier page** (`/verify`):
  - enter an ID or scan a QR (camera)
  - upload the PDF from the holder **or** open a share link (key from `#k=`)
  - clear result card: ✅ Verified / ❌ Hash mismatch / ⛔ Revoked / ⚠️ Untrusted issuer / ❓ Unable to verify, with the check-by-check breakdown and an Etherscan link
- [x] Read-only checks go straight to the contract from the browser via a public RPC (no gas, and proves the backend isn't needed for trust)
- [x] Hash computed **in the browser** (Web Crypto) for the uploaded-PDF path, so the file never leaves the verifier's machine

**Done when:** the full demo can be clicked through on the local chain. ⚠️ Browser-tested: Verifier (share link → VERIFIED, tampered PDF → HASH_MISMATCH) and Holder pages. The Issuer page has only been checked through the build and the API; click through it manually before Phase 5. **README:** screenshots/flow, how to run.

## Phase 5 — Sepolia deployment + demo

- [x] Fill `.env` (Sepolia RPC, deployer key, Pinata JWT); the user supplies these values
- [x] Get Sepolia test ETH from a faucet
- [x] Deploy the contract, verify the source on Etherscan (`hardhat verify`)
- [x] Register a fictional "Demo University" issuer
- [x] Switch to `IPFS_PROVIDER=pinata`
- [x] `demo/` folder: 3 fictional certificate PDFs + 1 tampered copy; `demo/run-demo.js` script that issues, verifies, tampers, revokes and prints the results
- [ ] Optional: deploy the frontend (Vercel/Netlify), with the user's approval. Not done; the app runs locally against Sepolia

**Done when:** the demo runs against Sepolia and the Etherscan links work. **README:** live addresses, demo script for the pitch.

## Phase 6 — Hardening, privacy & final docs

- [x] **Privacy:** add optional salted commitment `docHash = SHA-256(salt ‖ pdf)` (pitch §10); the salt is shared with the key
- [x] **Security review** of the contract: access control, re-issue/overwrite, revoke edge cases; run `slither` if available
- [x] Issuer key rotation: an admin can remove a compromised issuer; document what happens to that issuer's past credentials
- [x] Gas cost table (issue / revoke / read) for the pitch. ⚠️ Investigate first: `issueCredential` used ~1.13M gas on Sepolia but ~220k on the local Hardhat chain (revoke is ~36k on both). Likely newer storage gas pricing on Sepolia; consider storing less on-chain (e.g. CID as bytes, signature in an event)
- [x] Final `README.md`: architecture diagram (Mermaid version of the flowcharts), setup, demo, limitations (copied/aligned with pitch §10), future work (W3C Verifiable Credentials, Soulbound/EIP-5192, ZK proofs, L2 deployment for cheaper gas)

**Done when:** all tests pass, the README is complete, and the project is ready to present. ✅ Result: contract v2 (−68% issue gas), salted commitments, SECURITY.md, 63 tests, v2 live on Sepolia with an 8/8 demo.

---

## Things the user will need to provide (later phases)

| Item | Needed in | How to get |
|---|---|---|
| Sepolia RPC URL | Phase 5 | Free Alchemy or Infura account ✅ (Alchemy) |
| Deployer wallet private key (test wallet only!) | Phase 5 | New MetaMask account; never use a wallet that holds real funds |
| Sepolia test ETH | Phase 5 | Sepolia faucet |
| Pinata JWT | Phase 5 | Free Pinata account |
| Etherscan API key (optional) | Phase 5 | etherscan.io account |

Phases 0–4 need **none** of these: everything runs locally (Hardhat node + mock IPFS).
