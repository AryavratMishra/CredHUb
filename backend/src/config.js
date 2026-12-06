// Central configuration. Reads the root .env; sensible defaults make local dev work with zero setup.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });

// Hardhat's publicly known test account #1 — the "Demo University" registered by deploy.js. LOCAL ONLY.
const HARDHAT_DEMO_ISSUER_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

export function loadConfig(overrides = {}) {
  const env = process.env;
  const network = overrides.network || env.NETWORK || "localhost";
  const isLocal = network === "localhost" || network === "hardhat";

  let contractAddress = overrides.contractAddress ?? env.CONTRACT_ADDRESS;
  let abi = overrides.abi;
  let deployBlock = overrides.deployBlock;
  const deploymentFile = path.join(ROOT, "contracts", "deployments", `${network}.json`);
  if ((!contractAddress || !abi) && existsSync(deploymentFile)) {
    const d = JSON.parse(readFileSync(deploymentFile, "utf8"));
    if (!contractAddress || contractAddress.toLowerCase() === d.address.toLowerCase()) deployBlock ??= d.deployBlock;
    contractAddress ||= d.address;
    abi ||= d.abi;
  }
  if (!abi) {
    const artifact = path.join(ROOT, "contracts/artifacts/contracts/CredentialRegistry.sol/CredentialRegistry.json");
    if (existsSync(artifact)) abi = JSON.parse(readFileSync(artifact, "utf8")).abi;
  }

  const cfg = {
    network,
    port: Number(overrides.port ?? env.PORT ?? 4000),
    rpcUrl: overrides.rpcUrl || env.RPC_URL || (isLocal ? "http://127.0.0.1:8545" : env.SEPOLIA_RPC_URL),
    contractAddress,
    deployBlock: deployBlock ?? 0,
    abi,
    issuerPrivateKey: overrides.issuerPrivateKey || env.ISSUER_PRIVATE_KEY || (isLocal ? HARDHAT_DEMO_ISSUER_KEY : undefined),
    issuerApiKey: overrides.issuerApiKey || env.ISSUER_API_KEY || "demo-issuer-key",
    confirmations: Number(overrides.confirmations ?? env.CONFIRMATIONS ?? (isLocal ? 1 : 2)),
    ipfsProvider: overrides.ipfsProvider ?? env.IPFS_PROVIDER ?? "mock",
    ipfsOptions: overrides.ipfsOptions,
    keystoreDir: overrides.keystoreDir ?? env.KEYSTORE_DIR ?? path.join(ROOT, "backend", "keystore", network),
    publicAppUrl: (overrides.publicAppUrl ?? env.PUBLIC_APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
    maxPdfBytes: Number(overrides.maxPdfBytes ?? env.MAX_PDF_BYTES ?? 5 * 1024 * 1024),
  };

  const missing = ["rpcUrl", "contractAddress", "abi", "issuerPrivateKey"].filter((k) => !cfg[k]);
  if (missing.length) {
    throw new Error(
      `Missing config: ${missing.join(", ")}. ` +
        (isLocal ? "Run `npm run node` and `npm run deploy:local` first." : "Fill in .env (see .env.example).")
    );
  }
  return cfg;
}
