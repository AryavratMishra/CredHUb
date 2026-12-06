# Academic Credentials on Ethereum: Team All Rounders

A working prototype that lets universities **issue** academic credentials and lets anyone **verify** them in seconds, for free. It uses SHA-256 (salted), AES-256-GCM, IPFS (Pinata) and an Ethereum smart contract. It is live on the Sepolia testnet.

| Document | What's in it |
|---|---|
| [01_Team_and_Pitch_Details.md](01_Team_and_Pitch_Details.md) | The pitch |
| [02_Architecture_Flowcharts.md](02_Architecture_Flowcharts.md) | Original flowcharts |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | The 7-phase build plan (all ✅) |
| [SECURITY.md](SECURITY.md) | Security review, Slither results, risks and mitigations |
| [demo/DEMO_RESULTS.md](demo/DEMO_RESULTS.md) | Latest live Sepolia demo, with Etherscan links and gas |

## Live deployment (Sepolia testnet)

| | |
|---|---|
| Contract (v2) | [`0x985B71286aF573b7adD8e95c47B17c06A9029C0e`](https://sepolia.etherscan.io/address/0x985B71286aF573b7adD8e95c47B17c06A9029C0e#code), source verified |
| Issuer | `0x1C18dc2ae36537D9335604C7401B4805771d2162`: "Demo University (fictional)" |
| Storage | Pinata (IPFS), encrypted files only |
| Superseded v1 | `0xF18e1cc0Fcd9b143f8eCBbA943903fC5cEAF59a9`. Kept for reference; it used ~3× more gas ([contracts/deployments/sepolia-v1.json](contracts/deployments/sepolia-v1.json)) |

## Architecture

```mermaid
flowchart LR
  subgraph Issuer["🏛️ University (Issuer portal + backend)"]
    PDF[Certificate PDF] --> H["SHA-256(salt ‖ PDF)"]
    H --> SIG[Sign digest<br/>EIP-191]
    PDF --> ENC[AES-256-GCM encrypt<br/>AAD = credential ID]
  end
  ENC -->|ciphertext| IPFS[(IPFS / Pinata<br/>+ issuer copy)]
  IPFS -->|CID| TX
  H --> TX[issueCredential tx]
  SIG -->|in event log| TX
  TX --> SC[(CredentialRegistry<br/>3 storage slots)]
  Issuer -->|"QR: ?id=…#s=salt<br/>private link: #s=…&k=key"| Holder[🎓 Student]
  Holder --> V
  subgraph V["🔍 Verifier (browser)"]
    R[Read record from Ethereum<br/>free] --> C{exists · active ·<br/>issuer trusted?}
    C --> D[Get PDF from holder<br/>or IPFS + decrypt]
    D --> M["SHA-256(salt ‖ PDF)<br/>== on-chain hash?"]
    M --> SG[Signature valid?]
  end
  SC -.-> R
  IPFS -.-> D
```

**What is stored on-chain for each credential** (3 storage slots): the salted document hash, the IPFS CID digest, and one packed slot holding the issuer address, issue/revoke times, status, CID codec and a "salted" flag. **Never on-chain:** the PDF, student names, salts, AES keys or private keys.

**The five outcomes:**
- ✅ `VERIFIED`
- ❌ `HASH_MISMATCH`: the document was altered
- ⛔ `REVOKED`
- ⚠️ `UNTRUSTED_ISSUER`
- ❓ `UNABLE_TO_VERIFY`: unknown ID, missing salt or key, or the file is unavailable

## Quick start

```bash
npm install
npm test                  # 63 tests: contracts 25 · lib 18 · backend 15 · frontend 5
npm run demo              # live demo on Sepolia (needs .env, see .env.example)

# Web app on Sepolia:
npm run dev               # backend  → http://localhost:4000
npm run dev:frontend      # web app  → http://localhost:5173  (Issuer password = ISSUER_API_KEY in .env)

# Fully offline instead: set NETWORK=localhost, IPFS_PROVIDER=mock, VITE_RPC_URL=http://127.0.0.1:8545, then
npm run node              # local chain
npm run deploy:local      # deploy + Demo University
```

## Limitations

- **Truth of the data:** a verified credential proves the file matches what a trusted issuer registered. It does not prove the issuer entered true information.
- **One issuer wallet per backend; shared portal password; keys kept in files.** Fine for a demo, not for production (see [SECURITY.md](SECURITY.md)).
- **Removing a compromised issuer** also marks its genuine credentials as untrusted.
- **IPFS availability** depends on pinning. Some campus networks block IPFS gateways; the issuer's own copy covers its own files.
- **Mainnet gas:** issuing costs ~357k gas on Sepolia today. On mainnet that is real money; an L2 would be far cheaper.

## Future work

- **W3C Verifiable Credentials:** wrap each credential in the standard VC data model, so wallets and other systems understand it.
- **Soulbound tokens (EIP-5192):** give the student a non-transferable token pointing at the credential.
- **Zero-knowledge proofs:** prove "CGPA ≥ 8" or "graduated in 2026" without revealing the whole document.
- **L2 deployment (Base / Arbitrum / Optimism):** roughly 10–100× cheaper issuing.
- **Governance:** a multisig or university consortium as admin; per-issuer `removedAt` timestamps; batch issuing with Merkle roots, so one transaction covers a whole graduating class.

## Progress log

Each phase adds a section below explaining what was built, how to run it and how it maps to the pitch.

### Planning (done)

- Wrote `IMPLEMENTATION_PLAN.md` with 7 phases (0–6).
- Chose the tech stack: Solidity + Hardhat, Node/Express backend, React frontend, mock IPFS locally and Pinata on testnet, Sepolia testnet.
- Phases 0–4 run fully offline on a local chain. Real keys and accounts are only needed in Phase 5.

### Phase 0: Project setup ✅

**What was built:** an empty but working project skeleton. No credential features exist yet.

```
Academic smartcontracts/
├── package.json        # root: npm workspaces + shortcut scripts
├── .env.example        # every secret/config the project will need (copy to .env in Phase 5)
├── .gitignore          # keeps node_modules, .env, keys and build output out of git
├── contracts/          # Hardhat 2.30 project (Solidity 0.8.24, ethers v6, OpenZeppelin 5)
│   ├── hardhat.config.js   # networks: in-memory, localhost:8545, sepolia (if .env filled)
│   ├── contracts/Placeholder.sol   # temporary, replaced in Phase 1
│   └── test/placeholder.test.js    # proves compile → deploy → call works
├── lib/  backend/  frontend/       # placeholders (Phases 2, 3, 4)
└── demo/                           # sample fictional certificates (Phase 5)
```

**Key ideas:**
- **npm workspaces:** one `npm install` at the root installs every sub-project. Shared tools are installed only once.
- **Hardhat:** compiles Solidity and runs a local Ethereum blockchain on your Mac. Tests run on it with no real ETH and no internet.
- **`.env`:** secrets such as private keys live here and are never committed. Phases 0–4 need none.

**How to run** (from the project folder):
```bash
npm install          # first time only
npm run compile      # compile Solidity contracts
npm test             # run contract tests  → "1 passing"
npm run node         # (optional) start a local blockchain at http://127.0.0.1:8545
```

**Notes:** Hardhat prints an "unsupported Node.js v25" warning, but everything works. If something odd happens, switch to Node 22 LTS. A git repo was created, with no commits yet.

### Phase 1: Smart contract `CredentialRegistry` ✅

**What was built:** the on-chain part of the pitch (Workflow A steps 7–8 and Workflow B steps 2–3).

| File | Purpose |
|---|---|
| [contracts/contracts/CredentialRegistry.sol](contracts/contracts/CredentialRegistry.sol) | The smart contract |
| [contracts/test/CredentialRegistry.test.js](contracts/test/CredentialRegistry.test.js) | 23 automated tests |
| [contracts/scripts/deploy.js](contracts/scripts/deploy.js) | Deploys the contract and saves its address + ABI to `contracts/deployments/<network>.json` |

**What is stored on-chain for each credential.** No names, files or keys are stored.

| Field | Meaning |
|---|---|
| `docHash` | SHA-256 fingerprint of the original PDF |
| `cid` | IPFS address of the **encrypted** PDF |
| `issuer` | Ethereum address of the university that registered it |
| `issuedAt` / `revokedAt` | Timestamps |
| `status` | `Active` or `Revoked` |
| `issuerSig` | Optional university signature over `docHash` |

**Functions:**

| Function | Who can call it | Costs gas? | What it does |
|---|---|---|---|
| `addIssuer(addr, name)` | Admin | yes (~75k gas) | Authorizes a university |
| `removeIssuer(addr)` | Admin | yes (~28k) | Removes a university (e.g. its key was stolen). All its credentials then show as **untrusted** |
| `issueCredential(id, hash, cid, sig)` | Authorized university | yes (~167k–255k) | Registers a credential. Rejects duplicate IDs, so nothing can be overwritten |
| `revokeCredential(id, reason)` | The university that issued it, or the admin | yes (~35k) | Marks a credential revoked |
| `getCredential(id)` | Anyone | **free** | Returns the record |
| `verify(id, hash)` | Anyone | **free** | Returns `NotFound`, `Revoked`, `UntrustedIssuer`, `HashMismatch` or `Valid` |
| `isTrustedIssuer(addr)`, `issuerName(addr)` | Anyone | free | Issuer lookups |

**Security choices:**
- Roles use OpenZeppelin `AccessControl`, a widely audited library.
- The admin is **not** automatically an issuer. Governance and issuing are kept separate.
- Another university cannot revoke your credentials. A removed university cannot revoke either.
- Custom errors (e.g. `CredentialExists`) give clear failure reasons and use less gas.

**How to run:**
```bash
npm test                         # 23 passing
npm run test:gas -w contracts    # same tests + gas cost table
npm run node                     # terminal 1: local blockchain
npm run deploy:local             # terminal 2: deploy + register "Demo University (fictional)"
```
The local deploy prints the contract address (usually `0x5FbDB2315678afecb367f032d93F642f64180aa3`). It also registers Hardhat test account #1 as the demo university.

### Phase 2: Crypto & storage library (`lib/`) ✅

**What was built:** the off-chain building blocks of the pitch (Workflow A steps 3–6, Workflow B steps 4–7). The backend (Phase 3) uses these. The package uses ES modules and is imported as `@acad/lib`.

| Module | Pitch section | What it does |
|---|---|---|
| [lib/src/hash.js](lib/src/hash.js) | §6A Integrity | `sha256(pdf)` → `0x…` fingerprint, ready to store as `bytes32` on-chain |
| [lib/src/aes.js](lib/src/aes.js) | §6B Confidentiality | AES-256-GCM `encrypt` / `decrypt`, `generateKey`, and `keyToString` / `keyFromString` (URL-safe, for share links) |
| [lib/src/signature.js](lib/src/signature.js) | §6F Signatures | `signDigest(wallet, hash)`, `recoverSigner`, `isSignedBy`. Uses the same scheme as the contract tests |
| [lib/src/credentialId.js](lib/src/credentialId.js) | — | Random, unguessable 32-byte credential ID |
| [lib/src/ipfs/](lib/src/ipfs/) | §6C IPFS + CID | `createIpfs()` → `add(bytes) → cid` and `get(cid) → bytes` |

**How the encrypted file is laid out:** `[version 1 byte | IV 12 bytes | auth tag 16 bytes | ciphertext]`
- A fresh random IV for every encryption means the same PDF encrypts differently each time.
- The **auth tag** makes decryption fail if even one byte was changed or the key is wrong.
- The credential ID is passed as **AAD** (authenticated extra data). An encrypted file therefore can't be swapped onto a different credential.

**Two IPFS options, chosen with `IPFS_PROVIDER` in `.env`:**
- `mock` (default): saves files in `.ipfs-mock/` under a **real** IPFS CID (CIDv1, raw, sha2-256). This is the same CID real IPFS gives files up to 256 KiB. It runs offline and checks file integrity on read.
- `pinata`: real pinned IPFS storage, for Phase 5. ⚠️ Written but not yet tested against the live Pinata service.

**Tests (16):**
- SHA-256 known test vector
- Encryption round-trip; tampered data, wrong key and wrong credential ID are all rejected
- Signer recovery
- Mock IPFS round-trip and corruption detection
- A full off-chain **issue → store → retrieve → decrypt → hash match** run, plus a forged-PDF mismatch

**How to run:**
```bash
npm test -w lib     # 16 passing
npm test            # contracts (23) + lib (16)
```

### Phase 3: Backend API (`backend/`) ✅

**What was built:** an Express server that runs both workflows from the pitch from start to finish. It uses the Phase 2 library and the Phase 1 contract.

| File | Role |
|---|---|
| [backend/src/services/issue.js](backend/src/services/issue.js) | **Workflow A:** hash → sign → encrypt → IPFS → contract transaction → keystore → links + QR |
| [backend/src/services/verify.js](backend/src/services/verify.js) | **Workflow B:** reads the on-chain record and runs the checks in order. The result is one of the 5 pitch outcomes, with a check-by-check list |
| [backend/src/app.js](backend/src/app.js) | HTTP routes, input checks, error mapping |
| [backend/src/chain.js](backend/src/chain.js) | Ethereum connection, with a one-at-a-time transaction queue |
| [backend/src/keystore.js](backend/src/keystore.js) | Prototype key store: one git-ignored JSON file per credential (AES key + fictional metadata) |
| [backend/src/config.js](backend/src/config.js) | Reads `.env`; on localhost it works with no setup |

**API:**

| Method & path | Who | What |
|---|---|---|
| `GET /api/health` | anyone | Chain block number and IPFS mode |
| `GET /api/config` | anyone | Contract address + ABI (used by the frontend in Phase 4) |
| `POST /api/issuers/login` `{apiKey}` | issuer | Returns a session token (valid 8 h) |
| `POST /api/credentials` (form: `certificate` PDF, `studentName`, `program`, …) | issuer | **Issues** a credential. Returns ID, tx hash, CID, QR, `verifyUrl`, `shareUrl` |
| `GET /api/credentials` | issuer | Lists issued credentials |
| `POST /api/credentials/:id/revoke` `{reason}` | issuer | **Revokes** a credential |
| `GET /api/credentials/:id` | anyone | Public on-chain record + QR (never includes the key) |
| `GET /api/ipfs/:cid` | anyone | The encrypted file (useless without the key) |
| `POST /api/verify` (form: `credentialId`, `certificate` PDF) | verifier | Verifies the PDF the holder sent |
| `POST /api/verify/by-key` `{credentialId, key}` | verifier | Fetches the file from IPFS, decrypts it and verifies it. Also returns the PDF |

**Verification outcomes**, with checks applied in this order: exists → not revoked → issuer trusted → hash matches → signature valid.

| Outcome | Meaning |
|---|---|
| `VERIFIED` | All checks passed |
| `HASH_MISMATCH` | The file was changed after issuance |
| `REVOKED` | The issuer or admin revoked it |
| `UNTRUSTED_ISSUER` | The issuer was removed, or the signature is invalid |
| `UNABLE_TO_VERIFY` | Unknown ID, wrong key, or the file is unavailable (`reason` gives details) |

**The two links a holder gets:**
- `verifyUrl` (in the QR code) contains **only the credential ID**. It is safe to print on a CV.
- `shareUrl` = `verifyUrl#k=<AES key>`. It is private, given only to verifiers the student trusts. Browsers never send the `#…` part to servers.

**Bugs found and fixed while testing:**
- When a transaction reverted (e.g. revoking twice), ethers' nonce tracker drifted, and every later transaction failed. Fix: blockchain writes are now queued one at a time, each with a nonce read fresh from the node.
- The server didn't start from this folder because of the space in "Academic smartcontracts". Fixed.

**Tests (14, end to end):** start a real local chain → deploy → issue → VERIFIED → tampered PDF = HASH_MISMATCH → share key = VERIFIED → wrong key = UNABLE_TO_VERIFY → revoke = REVOKED → issuer removed = UNTRUSTED_ISSUER. They also cover login/auth, non-PDF uploads and bad IDs.

**How to run:**
```bash
npm test                    # all suites: contracts 23 + lib 16 + backend 14
# Manual run (3 terminals):
npm run node                # 1. local blockchain
npm run deploy:local        # 2. deploy contract + Demo University
npm run dev                 # 3. backend on http://localhost:4000
```
Try it with curl:
```bash
T=$(curl -s -XPOST localhost:4000/api/issuers/login -H 'content-type: application/json' \
     -d '{"apiKey":"demo-issuer-key"}' | jq -r .token)
curl -s -XPOST localhost:4000/api/credentials -H "authorization: Bearer $T" \
     -F studentName="Test Student (fictional)" -F certificate=@some.pdf | jq
curl -s -XPOST localhost:4000/api/verify -F credentialId=0x... -F certificate=@some.pdf | jq .outcome
```
⚠️ Restarting `npm run node` wipes the local chain. Run `npm run deploy:local` again, and delete `backend/keystore/` and `.ipfs-mock/`.

**Prototype limits (addressed later or noted in the pitch):**
- One issuer wallet per backend.
- The demo API key is shared.
- Keys are stored in files, not an HSM/KMS.
- Sessions are lost when the server restarts.

### Phase 4: Frontend (`frontend/`) ✅

**What was built:** "CredChain", a React + Vite web app with one page per pitch role.

| Page | URL | What you can do |
|---|---|---|
| Home | `/` | Explains the idea; links to each role |
| **Issuer portal** | `/issuer` | Log in (local demo key `demo-issuer-key`). Issue a credential (upload PDF + fictional student details). See the QR, tx hash and links. List and **revoke** credentials |
| **Holder** | `/credential/<id>` | The student's page: QR code, on-chain record, public link, and a private share link (when opened with `#k=`) |
| **Verifier** | `/verify?id=<id>` | Enter an ID or **scan a QR** (camera or photo). Then upload the holder's PDF **or** open the private share link. Shows ✅ / ❌ / ⛔ / ⚠️ / ❓ with every check listed |

**Why the verifier can trust the result without trusting our server:**
- The on-chain record is read **directly from Ethereum in the browser** (ethers.js, free read calls).
- An uploaded PDF is **hashed in the browser** (Web Crypto). It is never uploaded anywhere.
- With a share link, the browser fetches only the *encrypted* file. It **decrypts locally** using the key in `#k=`, which is never sent to any server.
- The pass/fail rules come from [lib/src/evaluate.js](lib/src/evaluate.js), the **same code** the backend uses. I moved them there in this phase so the two can't drift apart.

| File | Role |
|---|---|
| [frontend/src/pages/](frontend/src/pages/) | `Home`, `Issuer`, `Holder`, `Verify` |
| [frontend/src/crypto.js](frontend/src/crypto.js) | Browser SHA-256 + AES-256-GCM decryption, compatible byte-for-byte with `lib/` |
| [frontend/src/chain.js](frontend/src/chain.js) | Read-only contract access from the browser |
| [frontend/src/api.js](frontend/src/api.js) | Calls the backend (issuing, revoking, the encrypted file, config) |
| [frontend/src/components/](frontend/src/components/) | Result card, record summary, QR scanner, copy-to-clipboard fields |

**Tests:**
- 4 compatibility tests. The browser hash equals the backend hash; the browser decrypts backend-encrypted files; a wrong key, wrong ID or tampered file is rejected; QR text parsing works.
- Checked in a real browser (Playwright):
  - The share link auto-verified → **✅ VERIFIED**, all 5 checks green, decrypted PDF viewable.
  - An altered PDF uploaded → **❌ Hash mismatch**.
  - The Holder page shows the QR and share links.
- ⚠️ The Issuer portal was only checked through the build and the backend API tests, not clicked in a browser.

**How to run the full demo** (4 terminals, from the project folder):
```bash
npm run node            # 1. local blockchain
npm run deploy:local    # 2. deploy contract + Demo University (run again whenever you restart 1)
npm run dev             # 3. backend  → http://localhost:4000
npm run dev:frontend    # 4. web app  → http://localhost:5173
```
Then:
1. Go to **Issuer portal** → key `demo-issuer-key` → issue a PDF.
2. Click **Holder view** → **Try verifying it yourself** → ✅.
3. On the Verify page, upload a *different* PDF → ❌.
4. Revoke it in the portal → verify again → ⛔.

`npm test` now runs all 4 suites: contracts 23, lib 16, backend 14, frontend 4.

**Notes:**
- The browser reads the chain from `VITE_RPC_URL` (default `http://127.0.0.1:8545`). Phase 5 points it at Sepolia.
- The production build is about 600 kB, mostly ethers + the QR scanner. Vite warns about this; it's fine for a prototype.

### Phase 5: Live on Sepolia + demo ✅

**What was built:** the project now runs on the public Ethereum **Sepolia** test network, with real IPFS storage on **Pinata**, plus a one-command demo for the pitch.

| Item | Value |
|---|---|
| Contract | [`0xF18e1cc0Fcd9b143f8eCBbA943903fC5cEAF59a9`](https://sepolia.etherscan.io/address/0xF18e1cc0Fcd9b143f8eCBbA943903fC5cEAF59a9#code), source **verified** on Etherscan, so anyone can read the code |
| Admin + issuer | `0x1C18dc2ae36537D9335604C7401B4805771d2162` (your MetaMask test account), registered as "Demo University (fictional)" |
| Deployment record | [contracts/deployments/sepolia.json](contracts/deployments/sepolia.json) (address, ABI, deploy tx) |
| Live demo results | [demo/DEMO_RESULTS.md](demo/DEMO_RESULTS.md): every transaction linked to Etherscan |

**The demo** (`npm run demo`, about 2–3 minutes on Sepolia) runs the whole pitch story with real transactions:

| Scenario | Result |
|---|---|
| Asha's genuine certificate | ✅ VERIFIED |
| Asha's certificate with the CGPA edited from 8.52 to 9.52 | ❌ HASH_MISMATCH |
| Asha's credential ID shown with Ravi's PDF | ❌ HASH_MISMATCH |
| Ravi's private share link (Pinata download → decrypt → hash) | ✅ VERIFIED |
| Ravi's credential with the wrong key | ❓ UNABLE_TO_VERIFY |
| Meera's credential after the university revoked it | ⛔ REVOKED |
| A random, unknown ID | ❓ UNABLE_TO_VERIFY |

The certificates are fictional PDFs in [demo/certificates/](demo/certificates/), generated by `npm run demo:certificates`.

**Also checked in a real browser:** the web app, pointed at Sepolia, opened a demo share link → ✅ VERIFIED. The record was read from the public chain and the file came from Pinata and was decrypted in the browser. The issuer address links to Etherscan.

**How keys and connections are set up (`.env`, never committed):**
- **Backend and deploy:** use your **Alchemy** Sepolia URL (`SEPOLIA_RPC_URL`).
- **Browser:** uses a *public* Sepolia URL (`VITE_RPC_URL`). Anything starting `VITE_` is shipped to every visitor, so the Alchemy key must never go there.
- **One wallet for deploying and issuing**, for the demo. On-chain the two roles are still separate (admin ≠ issuer role).
- **Local and Sepolia keys are kept apart:** `backend/keystore/localhost/` and `backend/keystore/sepolia/`.

**Findings:**
- **Gas:** issuing used **~1.13M gas on Sepolia**, against ~220k in local tests. Revoking costs ~36k on both, so the difference is only in writing *new* storage. My best guess is newer storage pricing on Sepolia, but that's unconfirmed. Phase 6 will look into it and reduce what's stored. Sepolia gas is nearly free today: the whole demo cost ~0.0000000001 test ETH.
- **Network:** connections to Alchemy take ~11 s on the college network. The first deploy timed out and the retry worked.

**Bugs fixed:**
- An empty `RPC_URL=` line in `.env` stopped the backend falling back to `SEPOLIA_RPC_URL`. Empty values now count as "not set".

**How to run:**
```bash
npm run demo              # full scripted demo on Sepolia → writes demo/DEMO_RESULTS.md
npm run dev               # backend on Sepolia (NETWORK=sepolia in .env)
npm run dev:frontend      # web app → http://localhost:5173 (Issuer portal password = ISSUER_API_KEY in .env)
npm run deploy:sepolia    # only if you ever need a fresh contract (then re-run hardhat verify)
```
To go back to the offline local chain, set `NETWORK=localhost`, `IPFS_PROVIDER=mock` and `VITE_RPC_URL=http://127.0.0.1:8545` in `.env`.

**Not done:** hosting the web app publicly (Vercel/Netlify). It runs on your laptop against Sepolia, and can be hosted later if you want.

**Next:** Phase 6: privacy (salted hashes), security review, the gas investigation, final docs and diagrams.

### Phase 6: Hardening, privacy, gas & final docs ✅

**1. Gas investigation and contract v2 (−68% gas for issuing).**

Free `estimateGas` calls on Sepolia showed that each *new* storage slot costs **~111k gas** there, against ~22k on Hardhat's local chain. I believe this comes from newer storage pricing on the network, but the measurement is the solid part. v1 used about 10 slots per credential:
- the signature took 4 slots (~443k gas);
- the 59-character CID string took 3 slots.

v2 changes:

| Change | Detail |
|---|---|
| CID stored compactly | Stored as `cidCodec` (1 byte) + `cidDigest` (32 bytes); the CID string is rebuilt off-chain |
| Signature moved to the event | Emitted in the `CredentialIssued` event (cheap log) instead of storage |
| Small fields packed | Issuer address, `uint32` timestamps, status, codec and a `salted` flag share **one** slot |

Result on Sepolia:

| Action | v1 | v2 |
|---|---|---|
| `issueCredential` | 1,128,223 gas | **357,275 gas** |
| `revokeCredential` | 36,546 gas | 34,572 gas |
| Verify / read | free | free |

**2. Privacy: salted fingerprint (pitch §10).**
- New credentials register `SHA-256(salt ‖ PDF)` with a random 16-byte salt.
- The salt exists only in the holder's links: the QR is `?id=…#s=salt`, and the private link adds `&k=key`. It is never on-chain and never returned by public API endpoints. The Holder page now builds its QR code **in the browser** for this reason.
- A salted credential checked without its salt gives `UNABLE_TO_VERIFY` ("salt required"), not a misleading hash mismatch.
- The Verify page shows a salt field when someone types the ID by hand.

**3. Security review.** See [SECURITY.md](SECURITY.md):
- Slither 0.11.4 found 3 results, all false positives (explained there).
- Manual review: access control, overwrite protection, reentrancy, inputs, DoS.
- A table of known risks: admin key, issuer compromise, front-running, keys, IPFS, TLS-intercepting networks.

**4. IPFS issue found on the campus network.**
- The college firewall (Fortinet) intercepts HTTPS to IPFS gateways (`gateway.pinata.cloud`, `ipfs.io`). Downloads therefore failed TLS checks. Uploads to `api.pinata.cloud` are not intercepted.
- Certificate checking stays **on**.
- Fix: the issuer now keeps a copy of every encrypted file it pins (`.ipfs-cache/`, checked against its CID before use) and serves that first. This matches pitch §10, "issuer … must pin and retain". The demo prints where the file came from.

**5. Files changed:**
- Contract, lib (`cidToParts` / `cidFromParts`, `commitment` / `newSalt`, signature read from logs), backend, frontend, demo.
- Tests: **63 passing** (contracts 25, lib 18, backend 15, frontend 5).
- v2 deployed and verified on Sepolia; the live demo passes **8/8 scenarios** ([demo/DEMO_RESULTS.md](demo/DEMO_RESULTS.md)).
- The v1 deployment record and demo results are kept as `contracts/deployments/sepolia-v1.json` and `demo/DEMO_RESULTS-v1.md`.

**Note:** the progress-log sections for Phases 1–5 describe the project *as it was then*. For example, Phase 1's function table shows the v1 `issueCredential(id, hash, cid, sig)`. The current interface is `issueCredential(id, docHash, cidCodec, cidDigest, salted, issuerSig)`.
