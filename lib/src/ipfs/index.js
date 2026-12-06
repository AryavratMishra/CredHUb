// Pick the IPFS adapter from IPFS_PROVIDER (mock | pinata). Both expose add(bytes)→cid, get(cid)→bytes.
import { createMockIpfs } from "./mock.js";
import { createPinataIpfs } from "./pinata.js";

export function createIpfs(provider = process.env.IPFS_PROVIDER || "mock", options) {
  if (provider === "mock") return createMockIpfs(options);
  if (provider === "pinata") return createPinataIpfs(options);
  throw new Error(`Unknown IPFS_PROVIDER "${provider}" (use mock or pinata)`);
}

export { createMockIpfs, createPinataIpfs };
export { computeCid, parseCid, cidToParts, cidFromParts, CODEC_RAW, CODEC_DAG_PB } from "./cid.js";
