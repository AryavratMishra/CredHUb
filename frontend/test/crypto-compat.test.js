// The browser code (Web Crypto) must read exactly what the backend (node:crypto) writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sha256, generateKey, encrypt, keyToString, newCredentialId, commitment, newSalt } from "@acad/lib";
import { sha256Hex, decryptPacked, commitmentHex } from "../src/crypto.js";
import { idFromScan } from "../src/qr.js";

const pdf = Buffer.from("%PDF-1.4 fictional certificate for compat test");

test("browser SHA-256 equals backend SHA-256", async () => {
  assert.equal(await sha256Hex(pdf), sha256(pdf));
});

test("browser decrypts backend ciphertext (with credential-ID AAD)", async () => {
  const key = generateKey(), id = newCredentialId();
  const out = await decryptPacked(encrypt(pdf, key, id), keyToString(key), id);
  assert.deepEqual(Buffer.from(out), pdf);
});

test("browser rejects wrong key / wrong ID / tampering", async () => {
  const key = generateKey(), id = newCredentialId();
  const ct = encrypt(pdf, key, id);
  await assert.rejects(decryptPacked(ct, keyToString(generateKey()), id), /wrong key/);
  await assert.rejects(decryptPacked(ct, keyToString(key), newCredentialId()));
  ct[ct.length - 1] ^= 1;
  await assert.rejects(decryptPacked(ct, keyToString(key), id));
});

test("browser salted commitment equals backend commitment", async () => {
  const salt = newSalt();
  assert.equal(await commitmentHex(pdf, salt), commitment(pdf, salt));
  assert.equal(await commitmentHex(pdf), sha256(pdf));
  await assert.rejects(commitmentHex(pdf, "bad"));
});

test("QR text → credential ID + salt fragment", () => {
  const id = newCredentialId();
  assert.deepEqual(idFromScan(`http://localhost:5173/verify?id=${id}#s=abc`), { id, fragment: "#s=abc" });
  assert.deepEqual(idFromScan(`  ${id} `), { id, fragment: "" });
});
