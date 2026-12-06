// AES-256-GCM authenticated encryption (pitch §6B).
// Packed format: [ version(1) | iv(12) | authTag(16) | ciphertext(...) ]
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { toBuffer } from "./hash.js";

const VERSION = 1;
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
const HEADER = 1 + IV_LEN + TAG_LEN;

export function generateKey() {
  return randomBytes(KEY_LEN);
}

/** Encrypt bytes. Optional `aad` (e.g. the credential ID) is authenticated but not encrypted. */
export function encrypt(plaintext, key, aad) {
  checkKey(key);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_LEN });
  if (aad) cipher.setAAD(toBuffer(aad));
  const ct = Buffer.concat([cipher.update(toBuffer(plaintext)), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ct]);
}

/** Decrypt a packed buffer. Throws if the key is wrong or any byte was tampered with. */
export function decrypt(packed, key, aad) {
  checkKey(key);
  packed = toBuffer(packed);
  if (packed.length < HEADER) throw new Error("Ciphertext too short");
  if (packed[0] !== VERSION) throw new Error(`Unsupported ciphertext version ${packed[0]}`);
  const iv = packed.subarray(1, 1 + IV_LEN);
  const tag = packed.subarray(1 + IV_LEN, HEADER);
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_LEN });
  if (aad) decipher.setAAD(toBuffer(aad));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(packed.subarray(HEADER)), decipher.final()]);
  } catch {
    throw new Error("Decryption failed: wrong key or tampered ciphertext");
  }
}

/** URL-safe text form of a key, used in the holder's private share link (#k=...). */
export function keyToString(key) {
  checkKey(key);
  return key.toString("base64url");
}

export function keyFromString(str) {
  const key = Buffer.from(str, "base64url");
  checkKey(key);
  return key;
}

function checkKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== KEY_LEN) throw new Error("AES key must be a 32-byte Buffer");
}
