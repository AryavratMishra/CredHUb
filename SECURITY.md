# Security review: CredentialRegistry v2 and platform

Scope: [contracts/contracts/CredentialRegistry.sol](contracts/contracts/CredentialRegistry.sol) (deployed on Sepolia at `0x985B71286aF573b7adD8e95c47B17c06A9029C0e`), the backend, and the frontend. This is a student prototype. **The review is not a professional audit.**

## 1. Automated analysis (Slither 0.11.4)

`slither . --filter-paths node_modules --exclude-informational` returned **3 results, all false positives:**

| Detector | Location | Why it is safe |
|---|---|---|
| `incorrect-equality` | `getCredential`: `c.status == Status.None` | The check compares an enum, not an ETH or token balance. Exact equality is intended. |
| `timestamp` (×2) | `getCredential`, `exists` | The flagged lines compare `status`, not time. Slither reports them because `status` shares a packed storage slot with `issuedAt`/`revokedAt`. No logic depends on `block.timestamp`. |

## 2. Manual review

| Area | Finding |
|---|---|
| Access control | OpenZeppelin `AccessControl`. Only `DEFAULT_ADMIN_ROLE` can add or remove issuers. Only `ISSUER_ROLE` can issue. The admin is **not** automatically an issuer. |
| Overwriting / forgery | A credential ID can be written only once (`CredentialExists`). There is no update function, so a correction means revoke + re-issue. |
| Revocation | Only the original issuer (while still trusted) or the admin can revoke. Double revocation reverts. Another university cannot revoke your credentials. |
| Reentrancy / funds | No external calls, no ETH handling, no `payable`, no `delegatecall`. Nothing to drain. |
| Input validation | Rejects a zero ID, zero hash, zero CID digest and unsupported CID codecs. |
| Integer ranges | `uint32` timestamps last until the year 2106. Solidity 0.8 checks overflow. |
| Gas / DoS | No loops or unbounded arrays. Every function costs a fixed amount. |
| Signature | EIP-191 over `docHash`, emitted in `CredentialIssued`. The issuer is already proven by `msg.sender`, so the signature is a portable extra proof. |

## 3. Known risks and mitigations

| Risk | Impact | Mitigation in this prototype | Production recommendation |
|---|---|---|---|
| **Admin key is a single wallet** | Whoever controls it can add or remove issuers | Test wallet only | Use a multisig (e.g. Safe) or a DAO of universities as admin |
| **Issuer key compromised** | The attacker can issue fake credentials | Admin calls `removeIssuer`. **All** of that issuer's credentials then show `UNTRUSTED_ISSUER`, including genuine ones | Record a `removedAt` time and trust credentials issued before it, or re-issue from a new key; use HSM-backed keys |
| **Front-running a credential ID** | A *malicious issuer* who sees a pending tx could register the same ID first (griefing only; the record still shows their address) | IDs are random; only trusted issuers can issue | Derive IDs as `keccak256(issuer, nonce)` |
| **Linking a known document to the chain** | Someone with a guessed PDF could confirm it was registered | **Salted commitment**: `docHash = SHA-256(salt ‖ PDF)`. The salt travels only in the holder's links (`#s=`) and is never on-chain or returned by public APIs | Same; also consider zero-knowledge proofs |
| **Revocation reason is public** | Personal data in `reason` would be public forever | The UI calls it "stored in the on-chain event" | Allow only fixed reason codes |
| **AES keys in files** (`backend/keystore/`) | A server breach leaks keys and so the certificates | git-ignored, file mode 600 | KMS/HSM; per-holder key wrapping |
| **IPFS availability** | Content can disappear if nobody pins it | Pinned on Pinata **plus** an issuer-retained encrypted copy (`.ipfs-cache/`) checked against its CID | Several pinning providers; a retention policy |
| **TLS-intercepting networks** | Some campus firewalls (seen: Fortinet) re-sign HTTPS to IPFS gateways | Certificate checks are **never** disabled. The issuer copy is used first. The error message tells the user to try another network | Run your own gateway on an allowed domain |
| **Issuer portal auth** | One shared API key; sessions are kept in memory | Random key in `.env`; timing-safe comparison; 8 h sessions | Per-user accounts, SSO, audit log |
| **Browser RPC trust** | A malicious RPC node could lie to the verifier | The verifier chooses the RPC (`VITE_RPC_URL`); the contract source is verified on Etherscan | Let verifiers pick their own node / light client |

## 4. What the system does *not* prove

A match proves the file is **byte-identical** to the one a then-trusted issuer registered. It does **not** prove the academic facts were true when issued (pitch §10).
