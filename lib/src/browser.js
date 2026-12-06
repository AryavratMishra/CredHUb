// Browser-safe subset of @acad/lib (no node:crypto / fs).
export { OUTCOME, readCredential, evaluate, SALT_REQUIRED } from "./evaluate.js";
export { cidFromParts, cidToParts } from "./ipfs/cid.js";
export { recoverSigner, isSignedBy } from "./signature.js";
