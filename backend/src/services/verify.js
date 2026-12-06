// Workflow B — Verifying (pitch §8). Decision rules live in @acad/lib (shared with the frontend).
import { commitment, decrypt, keyFromString, readCredential as readOnChain, evaluate, OUTCOME, SALT_REQUIRED } from "@acad/lib";

export { OUTCOME, evaluate };
export const readCredential = (chain, id) => readOnChain(chain.reader, id, { fromBlock: chain.deployBlock });

/** Hash the document the same way it was registered: salted if the record says so. */
function evaluateDocument(record, pdf, salt) {
  if (record?.salted && !salt) return evaluate(record, null, { documentError: SALT_REQUIRED });
  try {
    return evaluate(record, commitment(pdf, record?.salted ? salt : undefined));
  } catch (e) {
    return evaluate(record, null, { documentError: e.message });
  }
}

/** Path 1: verifier has the PDF from the holder. */
export async function verifyDocument({ chain }, { credentialId, pdf, salt }) {
  const record = await readCredential(chain, credentialId);
  if (!record) return evaluate(null, null);
  return evaluateDocument(record, pdf, salt);
}

/** Path 2: verifier has the private share key → fetch ciphertext by CID, decrypt, hash. */
export async function verifyWithKey({ chain, ipfs }, { credentialId, key, salt }) {
  const record = await readCredential(chain, credentialId);
  if (!record || record.status !== "Active" || !record.issuerTrusted) return evaluate(record, null);

  let pdf;
  try {
    const ciphertext = await ipfs.get(record.cid);
    pdf = decrypt(ciphertext, keyFromString(key), credentialId);
  } catch (err) {
    return evaluate(record, null, { documentError: err.message });
  }
  return { ...evaluateDocument(record, pdf, salt), document: pdf };
}
