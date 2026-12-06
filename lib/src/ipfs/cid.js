// CID helpers (browser-safe). The contract stores a CIDv1 as (codec, sha2-256 digest) = 1 byte + 32 bytes.
import { CID } from "multiformats/cid";
import * as raw from "multiformats/codecs/raw";
import { sha256 } from "multiformats/hashes/sha2";
import * as Digest from "multiformats/hashes/digest";

const SHA2_256 = 0x12;
export const CODEC_RAW = 0x55;
export const CODEC_DAG_PB = 0x70;

/** CIDv1 (raw codec, sha2-256) — what IPFS assigns to a single-block file added with CIDv1. */
export async function computeCid(bytes) {
  return CID.create(1, raw.code, await sha256.digest(bytes)).toString();
}

export function parseCid(str) {
  return CID.parse(str); // throws if invalid
}

/** Split a CID string into the two values stored on-chain. Accepts v0 (Qm…) and v1 with sha2-256. */
export function cidToParts(str) {
  const cid = CID.parse(str).toV1();
  if (cid.multihash.code !== SHA2_256 || cid.multihash.size !== 32) throw new Error("CID must use sha2-256");
  if (cid.code !== CODEC_RAW && cid.code !== CODEC_DAG_PB) throw new Error(`Unsupported CID codec 0x${cid.code.toString(16)}`);
  const hex = [...cid.multihash.digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { codec: cid.code, digest: "0x" + hex };
}

/** Rebuild the CIDv1 string from the on-chain (codec, digest). */
export function cidFromParts(codec, digestHex) {
  const bytes = Uint8Array.from(digestHex.slice(2).match(/../g), (h) => parseInt(h, 16));
  return CID.create(1, Number(codec), Digest.create(SHA2_256, bytes)).toString();
}
