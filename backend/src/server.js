import { fileURLToPath } from "node:url";
import { createIpfs } from "@acad/lib";
import { loadConfig } from "./config.js";
import { connectChain } from "./chain.js";
import { createKeystore } from "./keystore.js";
import { createApp } from "./app.js";

export async function buildDeps(overrides) {
  const cfg = loadConfig(overrides);
  const chain = connectChain(cfg);
  const ipfs = createIpfs(cfg.ipfsProvider, cfg.ipfsOptions);
  const keystore = createKeystore(cfg.keystoreDir);

  const code = await chain.provider.getCode(cfg.contractAddress);
  if (code === "0x") throw new Error(`No contract at ${cfg.contractAddress} on ${cfg.network}. Redeploy (npm run deploy:local).`);
  if (!(await chain.reader.isTrustedIssuer(chain.issuerAddress))) {
    console.warn(`⚠️  Issuer wallet ${chain.issuerAddress} is NOT an authorized issuer — issuing will fail.`);
  }
  return { cfg, chain, ipfs, keystore };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const deps = await buildDeps();
  createApp(deps).listen(deps.cfg.port, () => {
    console.log(`Backend on http://localhost:${deps.cfg.port}  ·  network=${deps.cfg.network}  ·  contract=${deps.cfg.contractAddress}`);
    console.log(`Issuer wallet ${deps.chain.issuerAddress}  ·  IPFS=${deps.ipfs.name}`);
  });
}
