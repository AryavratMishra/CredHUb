// Verification decision logic (pitch §8 steps 2–3, 6–8). Browser-safe: depends only on ethers,
// so the backend AND the frontend apply exactly the same rules.
import { isSignedBy } from "./signature.js";
import { cidFromParts } from "./ipfs/cid.js";

export const OUTCOME = {
  VERIFIED: "VERIFIED",
  HASH_MISMATCH: "HASH_MISMATCH",
  REVOKED: "REVOKED",
  UNTRUSTED_ISSUER: "UNTRUSTED_ISSUER",
  UNABLE_TO_VERIFY: "UNABLE_TO_VERIFY",
};
const STATUS = ["None", "Active", "Revoked"];

/**
 * Read the on-chain record (free view calls) from a CredentialRegistry contract. Null if absent.
 * The institutional signature lives in the CredentialIssued event; `fromBlock` (the deploy block) keeps
 * that log query small. If logs can't be read, the signature check is simply skipped.
 */
export async function readCredential(reader, credentialId, { fromBlock = 0 } = {}) {
  const exists = await reader.exists(credentialId);
  if (!exists) return null;
  const c = await reader.getCredential(credentialId);
  const [trusted, issuerName, issuerSignature] = await Promise.all([
    reader.isTrustedIssuer(c.issuer),
    reader.issuerName(c.issuer),
    reader.queryFilter(reader.filters.CredentialIssued(credentialId), fromBlock)
      .then((logs) => (logs[0]?.args?.issuerSig && logs[0].args.issuerSig !== "0x" ? logs[0].args.issuerSig : null))
      .catch(() => undefined), // undefined = could not check
  ]);
  return {
    credentialId,
    docHash: c.docHash,
    cid: cidFromParts(c.cidCodec, c.cidDigest),
    salted: c.salted,
    issuer: c.issuer,
    issuerName,
    issuerTrusted: trusted,
    issuedAt: Number(c.issuedAt),
    revokedAt: Number(c.revokedAt) || null,
    status: STATUS[Number(c.status)],
    issuerSignature,
  };
}

/** Message used when a salted credential is checked without its salt. */
export const SALT_REQUIRED = "This credential uses a salted fingerprint: the salt from the holder's QR code or link (#s=…) is required";

/** Core decision, steps 3 + 6 + 7. `computedHash` may be null when the document could not be obtained. */
export function evaluate(record, computedHash, { documentError } = {}) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const result = (outcome, reason) => ({ outcome, reason, checks, record, computedHash: computedHash ?? null });

  if (!record) {
    add("exists", false, "No credential with this ID is registered on-chain");
    return result(OUTCOME.UNABLE_TO_VERIFY, "NOT_FOUND");
  }
  add("exists", true, "Credential record found on-chain");

  if (record.status === "Revoked") {
    add("status", false, "Credential has been revoked by its issuer or the registry admin");
    return result(OUTCOME.REVOKED, "REVOKED");
  }
  add("status", true, "Credential is active");

  if (!record.issuerTrusted) {
    add("issuer", false, `Issuer ${record.issuerName || record.issuer} is no longer an authorized issuer`);
    return result(OUTCOME.UNTRUSTED_ISSUER, "UNTRUSTED_ISSUER");
  }
  add("issuer", true, `Issued by ${record.issuerName} (${record.issuer})`);

  if (!computedHash) {
    add("document", false, documentError || "Document could not be obtained");
    return result(OUTCOME.UNABLE_TO_VERIFY, "DOCUMENT_UNAVAILABLE");
  }
  if (computedHash.toLowerCase() !== record.docHash.toLowerCase()) {
    add("hash", false, "Document SHA-256 does not match the digest registered at issuance");
    return result(OUTCOME.HASH_MISMATCH, "HASH_MISMATCH");
  }
  add("hash", true, "Document SHA-256 matches the registered digest");

  if (record.issuerSignature) {
    if (!isSignedBy(record.docHash, record.issuerSignature, record.issuer)) {
      add("signature", false, "Institutional signature does not recover to the issuer address");
      return result(OUTCOME.UNTRUSTED_ISSUER, "BAD_SIGNATURE");
    }
    add("signature", true, "Institutional signature is valid for the issuer");
  } else if (record.issuerSignature === undefined) {
    add("signature", true, "Signature log not available from this node; issuer already proven by the on-chain sender");
  }

  return result(OUTCOME.VERIFIED, "ALL_CHECKS_PASSED");
}

