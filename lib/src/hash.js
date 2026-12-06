// SHA-256 document fingerprint (pitch §6A). Output is 0x-prefixed hex = Solidity bytes32.
import { createHash, randomBytes } from "node:crypto";

export function sha256(data) {
  return "0x" + createHash("sha256").update(toBuffer(data)).digest("hex");
}

export function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (typeof data === "string") return Buffer.from(data, "utf8");
  throw new TypeError("Expected Buffer, Uint8Array or string");
}

/** Random 16-byte salt, URL-safe text (goes in the holder's links after #s=). */
export function newSalt() {
  return randomBytes(16).toString("base64url");
}

/**
 * The value registered on-chain. Without a salt: SHA-256(pdf).
 * With a salt (pitch §10 privacy): SHA-256(salt ‖ pdf), so someone who only sees the chain
 * cannot confirm a guessed document.
 */
export function commitment(data, salt) {
  if (!salt) return sha256(data);
  const s = Buffer.from(salt, "base64url");
  if (s.length !== 16) throw new Error("Salt must be 16 bytes (base64url)");
  return sha256(Buffer.concat([s, toBuffer(data)]));
}
