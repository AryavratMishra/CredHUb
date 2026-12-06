// End-to-end: real Hardhat chain + deployed contract + mock IPFS + HTTP API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonRpcProvider, Wallet, NonceManager, ContractFactory, Contract } from "ethers";
import { buildDeps } from "../src/server.js";
import { cidFromParts, sha256 } from "@acad/lib";
import { createApp } from "../src/app.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8547;
const RPC = `http://127.0.0.1:${PORT}`;
const ADMIN_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // hardhat #0
const ISSUER_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"; // hardhat #1

const PDF = Buffer.from("%PDF-1.4\n% FICTIONAL certificate: Student X, B.Tech CSE, CGPA 8.50, 2026\n%%EOF");
const PDF_TAMPERED = Buffer.from("%PDF-1.4\n% FICTIONAL certificate: Student X, B.Tech CSE, CGPA 9.50, 2026\n%%EOF");
const PDF_2 = Buffer.from("%PDF-1.4\n% FICTIONAL certificate: Student Y, M.Tech, 2026\n%%EOF");

let node, server, base, registry, token;

async function waitForRpc(url, ms = 30000) {
  const p = new JsonRpcProvider(url, undefined, { staticNetwork: true });
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { await p.getBlockNumber(); return; } catch { await new Promise((r) => setTimeout(r, 300)); }
  }
  throw new Error("Hardhat node did not start");
}

before(async () => {
  node = spawn("npx", ["hardhat", "node", "--port", String(PORT)], { cwd: path.join(ROOT, "contracts"), stdio: "ignore" });
  await waitForRpc(RPC);

  const artifact = JSON.parse(await readFile(
    path.join(ROOT, "contracts/artifacts/contracts/CredentialRegistry.sol/CredentialRegistry.json"), "utf8"));
  const provider = new JsonRpcProvider(RPC, undefined, { staticNetwork: true });
  const admin = new NonceManager(new Wallet(ADMIN_KEY, provider));
  const c = await new ContractFactory(artifact.abi, artifact.bytecode, admin).deploy(await admin.getAddress());
  await c.waitForDeployment();
  registry = new Contract(await c.getAddress(), artifact.abi, admin);
  await (await registry.addIssuer(new Wallet(ISSUER_KEY).address, "Demo University (fictional)")).wait();

  const deps = await buildDeps({
    network: "test", rpcUrl: RPC, contractAddress: await c.getAddress(), abi: artifact.abi,
    issuerPrivateKey: ISSUER_KEY, issuerApiKey: "test-key", confirmations: 1,
    ipfsProvider: "mock", ipfsOptions: { dir: await mkdtemp(path.join(tmpdir(), "acad-ipfs-")) },
    keystoreDir: await mkdtemp(path.join(tmpdir(), "acad-keys-")), publicAppUrl: "http://app.test",
  });
  server = createApp(deps).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => { server?.close(); node?.kill(); });

const json = (method, url, body, auth) => fetch(base + url, {
  method, headers: { "content-type": "application/json", ...(auth && { authorization: `Bearer ${auth}` }) },
  body: body && JSON.stringify(body),
});
const multipart = (url, fields, file, auth) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (file) form.append("certificate", new Blob([file], { type: "application/pdf" }), "cert.pdf");
  return fetch(base + url, { method: "POST", body: form, headers: auth ? { authorization: `Bearer ${auth}` } : {} });
};

let issued;

test("health", async () => {
  const r = await (await fetch(base + "/health")).json();
  assert.equal(r.ok, true);
});

test("issuer auth: wrong key and missing token are rejected", async () => {
  assert.equal((await json("POST", "/issuers/login", { apiKey: "nope" })).status, 401);
  assert.equal((await multipart("/credentials", {}, PDF)).status, 401);
  const r = await (await json("POST", "/issuers/login", { apiKey: "test-key" })).json();
  token = r.token;
  assert.ok(token);
});

test("non-PDF upload is rejected", async () => {
  const r = await multipart("/credentials", {}, Buffer.from("hello"), token);
  assert.equal(r.status, 415);
});

test("Workflow A: issue a credential", async () => {
  const r = await multipart("/credentials", { studentName: "Student X (fictional)", program: "B.Tech CSE" }, PDF, token);
  assert.equal(r.status, 201);
  issued = await r.json();
  assert.match(issued.credentialId, /^0x[0-9a-f]{64}$/);
  assert.match(issued.cid, /^bafkrei/);
  assert.match(issued.txHash, /^0x/);
  assert.ok(issued.qrPngDataUrl.startsWith("data:image/png;base64,"));
  assert.ok(issued.shareUrl.includes("&k="));
  assert.ok(!issued.verifyUrl.includes("k=")); // QR link never contains the key
  const onChain = await registry.getCredential(issued.credentialId);
  assert.equal(cidFromParts(onChain.cidCodec, onChain.cidDigest), issued.cid); // CID rebuilt from 33 stored bytes
  assert.equal(onChain.salted, true);
  assert.notEqual(onChain.docHash, sha256(PDF));                              // chain holds the salted commitment
  assert.ok(issued.verifyUrl.includes("#s=") && !issued.verifyUrl.includes("k="));
});

test("public record lookup (free read)", async () => {
  const r = await (await fetch(`${base}/credentials/${issued.credentialId}`)).json();
  assert.equal(r.status, "Active");
  assert.equal(r.issuerName, "Demo University (fictional)");
  assert.equal(r.shareUrl, undefined); // public endpoint never leaks the key…
  assert.ok(!r.verifyUrl.includes("#")); // …nor the salt
  assert.match(r.issuerSignature, /^0x[0-9a-f]{130}$/); // read back from the CredentialIssued event
});

test("Workflow B: holder's original PDF → VERIFIED", async () => {
  const r = await (await multipart("/verify", { credentialId: issued.credentialId, salt: issued.salt }, PDF)).json();
  assert.equal(r.outcome, "VERIFIED");
  assert.deepEqual(r.checks.map((c) => c.name), ["exists", "status", "issuer", "hash", "signature"]);
  assert.ok(r.checks.every((c) => c.ok));
});

test("salted credential checked without its salt → UNABLE_TO_VERIFY (not a false mismatch)", async () => {
  const r = await (await multipart("/verify", { credentialId: issued.credentialId }, PDF)).json();
  assert.equal(r.outcome, "UNABLE_TO_VERIFY");
  assert.match(r.checks.at(-1).detail, /salt/);
});

test("Workflow B: altered PDF → HASH_MISMATCH", async () => {
  const r = await (await multipart("/verify", { credentialId: issued.credentialId, salt: issued.salt }, PDF_TAMPERED)).json();
  assert.equal(r.outcome, "HASH_MISMATCH");
});

test("Workflow B: share key → fetch from IPFS, decrypt, VERIFIED", async () => {
  const key = new URLSearchParams(issued.shareUrl.split("#")[1]).get("k");
  const r = await (await json("POST", "/verify/by-key", { credentialId: issued.credentialId, key, salt: issued.salt })).json();
  assert.equal(r.outcome, "VERIFIED");
  assert.deepEqual(Buffer.from(r.documentBase64, "base64"), PDF);
});

test("wrong share key → UNABLE_TO_VERIFY", async () => {
  const r = await (await json("POST", "/verify/by-key", { credentialId: issued.credentialId, salt: issued.salt, key: "A".repeat(43) })).json();
  assert.equal(r.outcome, "UNABLE_TO_VERIFY");
  assert.equal(r.documentBase64, null);
});

test("ciphertext is served by CID but is not the PDF", async () => {
  const bytes = Buffer.from(await (await fetch(`${base}/ipfs/${issued.cid}`)).arrayBuffer());
  assert.ok(bytes.length > 0 && !bytes.includes(Buffer.from("Student X")));
});

test("unknown ID → UNABLE_TO_VERIFY / NOT_FOUND; malformed ID → 400", async () => {
  const r = await (await multipart("/verify", { credentialId: "0x" + "ab".repeat(32) }, PDF)).json();
  assert.equal(r.outcome, "UNABLE_TO_VERIFY");
  assert.equal(r.reason, "NOT_FOUND");
  assert.equal((await multipart("/verify", { credentialId: "0x123" }, PDF)).status, 400);
});

test("issuer lists issued credentials", async () => {
  const list = await (await json("GET", "/credentials", null, token)).json();
  assert.ok(list.some((c) => c.credentialId === issued.credentialId && c.metadata.studentName));
});

test("revoke → REVOKED; double revoke → 409", async () => {
  const r = await json("POST", `/credentials/${issued.credentialId}/revoke`, { reason: "issued in error" }, token);
  assert.equal(r.status, 200);
  const v = await (await multipart("/verify", { credentialId: issued.credentialId, salt: issued.salt }, PDF)).json();
  assert.equal(v.outcome, "REVOKED");
  const again = await json("POST", `/credentials/${issued.credentialId}/revoke`, {}, token);
  assert.equal(again.status, 409);
});

test("issuer removed by admin → UNTRUSTED_ISSUER", async () => {
  const second = await (await multipart("/credentials", {}, PDF_2, token)).json();
  assert.ok(second.credentialId, JSON.stringify(second));
  await (await registry.removeIssuer(new Wallet(ISSUER_KEY).address)).wait();
  const v = await (await multipart("/verify", { credentialId: second.credentialId, salt: second.salt }, PDF_2)).json();
  assert.equal(v.outcome, "UNTRUSTED_ISSUER");
});
