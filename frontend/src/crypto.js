// Browser-side crypto with the Web Crypto API. Mirrors lib/src/hash.js and lib/src/aes.js exactly,
// so documents and keys never have to leave the verifier's machine.
const IV_LEN = 12, TAG_LEN = 16, HEADER = 1 + IV_LEN + TAG_LEN;

export async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return "0x" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Same as lib commitment(): SHA-256(pdf), or SHA-256(salt ‖ pdf) when a salt is given. */
export async function commitmentHex(bytes, salt) {
  if (!salt) return sha256Hex(bytes);
  const s = base64urlToBytes(salt);
  if (s.length !== 16) throw new Error("Invalid salt (expected the value after #s= in the holder's link)");
  const buf = new Uint8Array(s.length + bytes.length);
  buf.set(s);
  buf.set(new Uint8Array(bytes), s.length);
  return sha256Hex(buf);
}

export function base64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** Decrypt the packed format [version|iv|tag|ciphertext] produced by lib/src/aes.js. */
export async function decryptPacked(packed, keyString, aad) {
  packed = new Uint8Array(packed);
  if (packed.length < HEADER || packed[0] !== 1) throw new Error("Unsupported or corrupt ciphertext");
  const raw = base64urlToBytes(keyString);
  if (raw.length !== 32) throw new Error("Invalid key in share link");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const iv = packed.slice(1, 1 + IV_LEN);
  const tag = packed.slice(1 + IV_LEN, HEADER);
  const body = packed.slice(HEADER);
  const ctWithTag = new Uint8Array(body.length + TAG_LEN); // Web Crypto wants ciphertext || tag
  ctWithTag.set(body);
  ctWithTag.set(tag, body.length);
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, tagLength: TAG_LEN * 8, additionalData: new TextEncoder().encode(aad) },
      key, ctWithTag);
    return new Uint8Array(pt);
  } catch {
    throw new Error("Decryption failed: wrong key or tampered file");
  }
}
