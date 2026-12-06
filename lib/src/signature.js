// Institutional digital signature over the document digest (pitch §6F).
// EIP-191 personal_sign over the 32 digest bytes — same scheme the contract tests use,
// so anyone can recover the signer address and compare it with the on-chain issuer.
import { getBytes, verifyMessage, isHexString } from "ethers";

export async function signDigest(signer, digest) {
  checkDigest(digest);
  return signer.signMessage(getBytes(digest));
}

export function recoverSigner(digest, signature) {
  checkDigest(digest);
  return verifyMessage(getBytes(digest), signature);
}

export function isSignedBy(digest, signature, expectedAddress) {
  try {
    return recoverSigner(digest, signature).toLowerCase() === expectedAddress.toLowerCase();
  } catch {
    return false;
  }
}

function checkDigest(d) {
  if (!isHexString(d, 32)) throw new Error("Digest must be 0x-prefixed 32-byte hex");
}
