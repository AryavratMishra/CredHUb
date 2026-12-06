// Read-only blockchain access straight from the browser: trust comes from the contract,
// not from our backend. Reads are free (no wallet, no gas).
import { JsonRpcProvider, Contract } from "ethers";
import { readCredential } from "@acad/lib/browser";
import { getConfig } from "./api.js";

const RPC_URL = import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545";
let cached;

export async function registry() {
  if (cached) return cached;
  const cfg = await getConfig(); // contract address + ABI (VITE_CONTRACT_ADDRESS overrides the address)
  const provider = new JsonRpcProvider(RPC_URL, undefined, { staticNetwork: true });
  const address = import.meta.env.VITE_CONTRACT_ADDRESS || cfg.contractAddress;
  const deployBlock = import.meta.env.VITE_CONTRACT_ADDRESS ? 0 : cfg.deployBlock || 0;
  cached = { contract: new Contract(address, cfg.abi, provider), address, deployBlock, network: cfg.network, rpcUrl: RPC_URL };
  return cached;
}

export async function fetchRecord(id) {
  const { contract, deployBlock } = await registry();
  return readCredential(contract, id.toLowerCase(), { fromBlock: deployBlock });
}

export function explorerTx(network, hash) {
  return network === "sepolia" ? `https://sepolia.etherscan.io/tx/${hash}` : null;
}
export function explorerAddress(network, addr) {
  return network === "sepolia" ? `https://sepolia.etherscan.io/address/${addr}` : null;
}
