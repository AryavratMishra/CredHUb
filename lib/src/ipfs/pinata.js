// Real IPFS pinning via Pinata. Needs PINATA_JWT.
// The issuer also keeps a local copy of every ENCRYPTED file it pins (pitch §10: "the issuer or storage
// providers must pin and retain the encrypted content"). Reads try that copy first, verified against the CID
// (raw CIDs) — then the public gateway. Networks that intercept IPFS gateways (TLS inspection) therefore
// still work; certificate checks are never disabled.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toBuffer } from "../hash.js";
import { parseCid, computeCid, CODEC_RAW } from "./cid.js";

const DEFAULT_CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.ipfs-cache");

export function createPinataIpfs({
  jwt = process.env.PINATA_JWT,
  gateway = process.env.PINATA_GATEWAY || "https://gateway.pinata.cloud",
  cacheDir = process.env.IPFS_CACHE_DIR || DEFAULT_CACHE,
} = {}) {
  if (!jwt) throw new Error("PINATA_JWT is not set");
  const cachePath = (cid) => path.join(cacheDir, cid);
  const remember = async (cid, bytes) => {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cachePath(cid), bytes);
  };
  const fromCache = async (cid) => {
    try {
      const bytes = await readFile(cachePath(cid));
      if (parseCid(cid).code === CODEC_RAW && (await computeCid(bytes)) !== cid) return null; // corrupted copy
      return bytes;
    } catch { return null; }
  };

  const ipfs = {
    name: "pinata",
    lastSource: null, // "local-pin-copy" | "gateway" — reported by the demo
    async add(data, name = "credential.enc") {
      const bytes = toBuffer(data);
      const form = new FormData();
      form.append("file", new Blob([bytes]), name);
      form.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));
      const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}` },
        body: form,
      });
      if (!res.ok) throw new Error(`Pinata upload failed: ${res.status} ${await res.text()}`);
      const cid = (await res.json()).IpfsHash;
      await remember(cid, bytes);
      return cid;
    },
    async get(cid) {
      parseCid(cid);
      const cached = await fromCache(cid);
      if (cached) { ipfs.lastSource = "local-pin-copy"; return cached; }
      let res;
      try {
        res = await fetch(`${gateway.replace(/\/$/, "")}/ipfs/${cid}`);
      } catch (e) {
        throw new Error(`IPFS gateway unreachable (${e.cause?.code || e.message}); on networks that intercept HTTPS to IPFS gateways, use another network`);
      }
      if (!res.ok) throw new Error(`IPFS fetch failed for ${cid}: ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (parseCid(cid).code === CODEC_RAW && (await computeCid(bytes)) !== cid) throw new Error(`Gateway returned wrong content for ${cid}`);
      await remember(cid, bytes);
      ipfs.lastSource = "gateway";
      return bytes;
    },
  };
  return ipfs;
}
