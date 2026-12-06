// Ethereum connection: a read-only contract (for anyone) and an issuer-signed contract (for writes).
import { JsonRpcProvider, Wallet, Contract } from "ethers";

export function connectChain(cfg) {
  const provider = new JsonRpcProvider(cfg.rpcUrl, undefined, { staticNetwork: true });
  const wallet = new Wallet(cfg.issuerPrivateKey, provider);
  const reader = new Contract(cfg.contractAddress, cfg.abi, provider);
  const writer = new Contract(cfg.contractAddress, cfg.abi, wallet);

  // Writes are queued one at a time, each with a nonce read fresh from the node (raw RPC, bypassing
  // ethers' short request cache). A reverted tx therefore can never leave a nonce gap behind.
  let queue = Promise.resolve();
  function sendTx(build, confirmations = 1) {
    const run = queue.then(async () => {
      const nonce = Number(await provider.send("eth_getTransactionCount", [wallet.address, "pending"]));
      const tx = await build({ nonce });
      return tx.wait(confirmations);
    });
    queue = run.catch(() => {});
    return run;
  }

  return { provider, wallet, reader, writer, sendTx, issuerAddress: wallet.address, deployBlock: cfg.deployBlock };
}

/** Turn a contract revert into { name, args } using the ABI's custom errors, if possible. */
export function decodeRevert(err, contract) {
  const data = err?.data ?? err?.info?.error?.data ?? err?.error?.data;
  if (err?.revert?.name) return { name: err.revert.name, args: err.revert.args };
  if (typeof data === "string" && data.length >= 10) {
    try {
      const parsed = contract.interface.parseError(data);
      if (parsed) return { name: parsed.name, args: parsed.args };
    } catch { /* not a known error */ }
  }
  return null;
}
