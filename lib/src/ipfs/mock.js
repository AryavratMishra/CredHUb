// Offline IPFS stand-in: stores blobs on disk under their real CID. Used in Phases 0–4.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeCid, parseCid } from "./cid.js";
import { toBuffer } from "../hash.js";

const DEFAULT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.ipfs-mock");

export function createMockIpfs({ dir = process.env.IPFS_MOCK_DIR || DEFAULT_DIR } = {}) {
  return {
    name: "mock",
    async add(data) {
      const bytes = toBuffer(data);
      const cid = await computeCid(bytes);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, cid), bytes);
      return cid;
    },
    async get(cid) {
      parseCid(cid);
      const file = path.join(dir, cid);
      try { await access(file); } catch { throw new Error(`IPFS content not found: ${cid}`); }
      const bytes = await readFile(file);
      if ((await computeCid(bytes)) !== cid) throw new Error(`IPFS content corrupted: ${cid}`);
      return bytes;
    },
  };
}
