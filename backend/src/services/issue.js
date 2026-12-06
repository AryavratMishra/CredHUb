// Workflow A — Issuing / Storing (pitch §7), steps 3–9.
import QRCode from "qrcode";
import { commitment, newSalt, signDigest, generateKey, encrypt, keyToString, newCredentialId, cidToParts } from "@acad/lib";
import { decodeRevert } from "../chain.js";
import { HttpError } from "../errors.js";

/**
 * Links for a credential. Secrets travel only in the URL fragment (#…), which browsers never send to servers.
 *  - verifyUrl (in the QR): ID + salt → lets a verifier check the PDF the holder hands over
 *  - shareUrl:              ID + salt + AES key → also lets the verifier fetch and decrypt the file from IPFS
 *  - holderUrl:             the student's own page, with salt + key
 * Without a salt/key (public lookups) only the bare ID link is returned.
 */
export function credentialLinks(cfg, id, { salt, key } = {}) {
  const base = `${cfg.publicAppUrl}/verify?id=${id}`;
  const frag = (o) => { const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString(); return q ? `#${q}` : ""; };
  return {
    verifyUrl: base + frag({ s: salt }),
    holderUrl: `${cfg.publicAppUrl}/credential/${id}` + frag({ s: salt, k: key }),
    shareUrl: key ? base + frag({ s: salt, k: key }) : undefined,
  };
}

export async function issueCredential({ cfg, chain, ipfs, keystore }, { pdf, metadata = {} }) {
  const credentialId = newCredentialId();
  const salt = newSalt();
  const docHash = commitment(pdf, salt);                         // step 3 (salted, pitch §10)
  const issuerSignature = await signDigest(chain.wallet, docHash); // step 4
  const key = generateKey();                                     // step 5
  const ciphertext = encrypt(pdf, key, credentialId);
  const cid = await ipfs.add(ciphertext);                        // step 6
  const { codec, digest } = cidToParts(cid);

  let receipt;
  try {                                                          // steps 7–8
    receipt = await chain.sendTx(
      (o) => chain.writer.issueCredential(credentialId, docHash, codec, digest, true, issuerSignature, o), cfg.confirmations);
  } catch (err) {
    throw chainError(err, chain.writer);
  }

  const keyString = keyToString(key);
  const links = credentialLinks(cfg, credentialId, { salt, key: keyString });
  const record = {
    credentialId, docHash, cid, issuer: chain.issuerAddress, issuerSignature,
    txHash: receipt.hash, blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString(), feeWei: (receipt.gasUsed * receipt.gasPrice).toString(),
    salt, key: keyString, metadata, createdAt: new Date().toISOString(), status: "Active",
  };
  await keystore.save(record);

  return {                                                       // step 9
    ...record,
    ...links,
    qrPngDataUrl: await QRCode.toDataURL(links.verifyUrl, { margin: 1, width: 256 }),
  };
}

export async function revokeCredential({ cfg, chain, keystore }, { credentialId, reason }) {
  let receipt;
  try {
    receipt = await chain.sendTx((o) => chain.writer.revokeCredential(credentialId, reason || "", o), cfg.confirmations);
  } catch (err) {
    throw chainError(err, chain.writer);
  }
  await keystore.update(credentialId, { status: "Revoked", revokedReason: reason || "", revokeTxHash: receipt.hash });
  return { credentialId, status: "Revoked", txHash: receipt.hash, gasUsed: receipt.gasUsed.toString(),
    feeWei: (receipt.gasUsed * receipt.gasPrice).toString() };
}

const REVERT_STATUS = {
  CredentialExists: 409, UnsupportedCidCodec: 400, AlreadyRevoked: 409, CredentialNotFound: 404,
  NotAuthorizedToRevoke: 403, AccessControlUnauthorizedAccount: 403,
  ZeroId: 400, ZeroHash: 400, EmptyCid: 400,
};

function chainError(err, contract) {
  const rev = decodeRevert(err, contract);
  if (rev) return new HttpError(REVERT_STATUS[rev.name] ?? 400, `Contract rejected: ${rev.name}`, { revert: rev.name });
  return new HttpError(502, `Blockchain error: ${err.shortMessage || err.message}`);
}
