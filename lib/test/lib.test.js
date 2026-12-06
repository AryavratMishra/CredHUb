import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Wallet } from "ethers";
import {
  sha256, generateKey, encrypt, decrypt, keyToString, keyFromString,
  signDigest, recoverSigner, isSignedBy, newCredentialId, isCredentialId,
  createIpfs, computeCid,
} from "../src/index.js";

const tmp = () => mkdtemp(path.join(tmpdir(), "acad-ipfs-"));

describe("hash", () => {
  test("SHA-256 known test vector ('abc')", () => {
    assert.equal(sha256("abc"), "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  test("one changed byte gives a completely different hash", () => {
    const a = Buffer.from("Marks: 85"), b = Buffer.from("Marks: 95");
    assert.notEqual(sha256(a), sha256(b));
  });
});

describe("aes-256-gcm", () => {
  const pdf = Buffer.from("%PDF-1.7 fictional certificate");
  test("round-trip", () => {
    const key = generateKey();
    assert.deepEqual(decrypt(encrypt(pdf, key), key), pdf);
  });
  test("ciphertext differs from plaintext and between runs (random IV)", () => {
    const key = generateKey();
    const c1 = encrypt(pdf, key), c2 = encrypt(pdf, key);
    assert.ok(!c1.includes(pdf));
    assert.notDeepEqual(c1, c2);
  });
  test("tampered ciphertext is rejected", () => {
    const key = generateKey();
    const c = encrypt(pdf, key);
    c[c.length - 1] ^= 0x01;
    assert.throws(() => decrypt(c, key), /tampered/);
  });
  test("wrong key is rejected", () => {
    assert.throws(() => decrypt(encrypt(pdf, generateKey()), generateKey()), /wrong key/);
  });
  test("AAD binds ciphertext to a credential id", () => {
    const key = generateKey(), id = newCredentialId();
    const c = encrypt(pdf, key, id);
    assert.deepEqual(decrypt(c, key, id), pdf);
    assert.throws(() => decrypt(c, key, newCredentialId()));
  });
  test("key string round-trip is URL-safe", () => {
    const key = generateKey();
    const s = keyToString(key);
    assert.match(s, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(keyFromString(s), key);
    assert.throws(() => keyFromString("short"));
  });
});

describe("signature", () => {
  test("sign digest and recover issuer address", async () => {
    const w = Wallet.createRandom();
    const d = sha256("certificate");
    const sig = await signDigest(w, d);
    assert.equal(recoverSigner(d, sig), w.address);
    assert.ok(isSignedBy(d, sig, w.address));
    assert.ok(!isSignedBy(sha256("other"), sig, w.address));
    assert.ok(!isSignedBy(d, sig, Wallet.createRandom().address));
  });
  test("rejects non-digest input", async () => {
    await assert.rejects(signDigest(Wallet.createRandom(), "0x1234"));
  });
});

describe("credential id", () => {
  test("random bytes32", () => {
    const a = newCredentialId(), b = newCredentialId();
    assert.ok(isCredentialId(a));
    assert.notEqual(a, b);
    assert.ok(!isCredentialId("0x" + "0".repeat(64)));
  });
});

describe("ipfs (mock)", () => {
  test("add/get round-trip with a real CIDv1", async () => {
    const ipfs = createIpfs("mock", { dir: await tmp() });
    const data = Buffer.from("encrypted bytes");
    const cid = await ipfs.add(data);
    assert.match(cid, /^bafkrei[a-z2-7]+$/);
    assert.equal(cid, await computeCid(data)); // content-addressed: same bytes → same CID
    assert.deepEqual(await ipfs.get(cid), data);
  });
  test("unknown CID → not found; corrupted file → detected", async () => {
    const dir = await tmp();
    const ipfs = createIpfs("mock", { dir });
    await assert.rejects(ipfs.get(await computeCid(Buffer.from("never stored"))), /not found/);
    const cid = await ipfs.add(Buffer.from("original"));
    await writeFile(path.join(dir, cid), "changed on disk");
    await assert.rejects(ipfs.get(cid), /corrupted/);
  });
  test("invalid CID string is rejected", async () => {
    const ipfs = createIpfs("mock", { dir: await tmp() });
    await assert.rejects(ipfs.get("not-a-cid"));
  });
  test("unknown provider and missing Pinata JWT are reported", () => {
    assert.throws(() => createIpfs("nope"), /Unknown IPFS_PROVIDER/);
    assert.throws(() => createIpfs("pinata", { jwt: "" }), /PINATA_JWT/);
  });
});

describe("workflow A + B (off-chain parts, no blockchain)", () => {
  test("issue → store → retrieve → decrypt → hash matches; tampered copy does not", async () => {
    const ipfs = createIpfs("mock", { dir: await tmp() });
    const university = Wallet.createRandom();
    const pdf = Buffer.from("%PDF fictional: Student X, B.Tech, CGPA 8.5");

    // Workflow A (issuer)
    const id = newCredentialId();
    const docHash = sha256(pdf);
    const sig = await signDigest(university, docHash);
    const key = generateKey();
    const cid = await ipfs.add(encrypt(pdf, key, id));
    const onChain = { id, docHash, cid, issuer: university.address, sig }; // what Phase 3 writes to the contract
    const shareKey = keyToString(key);

    // Workflow B (verifier with share link)
    const recovered = decrypt(await ipfs.get(onChain.cid), keyFromString(shareKey), onChain.id);
    assert.equal(sha256(recovered), onChain.docHash);
    assert.ok(isSignedBy(onChain.docHash, onChain.sig, onChain.issuer));

    // Verifier with a doctored PDF from the holder
    const forged = Buffer.from("%PDF fictional: Student X, B.Tech, CGPA 9.5");
    assert.notEqual(sha256(forged), onChain.docHash);

    // Ciphertext is not the PDF, and the CID is not the PDF hash (pitch §6C)
    assert.notEqual("0x" + cid, docHash);
  });
});

describe("phase 6: CID parts + salted commitment", () => {
  test("CID ↔ (codec, digest) round-trip for raw, dag-pb and CIDv0", async () => {
    const { cidToParts, cidFromParts, CODEC_RAW, CODEC_DAG_PB } = await import("../src/index.js");
    const raw = await computeCid(Buffer.from("x"));
    const p = cidToParts(raw);
    assert.equal(p.codec, CODEC_RAW);
    assert.match(p.digest, /^0x[0-9a-f]{64}$/);
    assert.equal(cidFromParts(p.codec, p.digest), raw);
    const v0 = "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"; // dag-pb, CIDv0
    const q = cidToParts(v0);
    assert.equal(q.codec, CODEC_DAG_PB);
    assert.ok(cidFromParts(q.codec, q.digest).startsWith("bafybei"));
    assert.throws(() => cidToParts("bafyreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy"), /codec/); // dag-cbor
  });
  test("salted commitment hides the plain hash and depends on the salt", async () => {
    const { commitment, newSalt } = await import("../src/index.js");
    const pdf = Buffer.from("%PDF same certificate");
    const s1 = newSalt(), s2 = newSalt();
    assert.equal(commitment(pdf), sha256(pdf));
    assert.notEqual(commitment(pdf, s1), sha256(pdf));
    assert.notEqual(commitment(pdf, s1), commitment(pdf, s2));
    assert.equal(commitment(pdf, s1), commitment(pdf, s1));
    assert.throws(() => commitment(pdf, "short"));
  });
});
