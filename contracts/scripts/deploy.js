// Deploys CredentialRegistry and writes address + ABI to deployments/<network>.json.
// On local networks it also registers a fictional "Demo University" issuer (account #1).
const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");

async function main() {
  const [deployer, demoIssuer] = await ethers.getSigners();
  const reg = await ethers.deployContract("CredentialRegistry", [deployer.address]);
  await reg.waitForDeployment();
  const address = await reg.getAddress();
  const receipt = await reg.deploymentTransaction().wait();
  console.log(`CredentialRegistry deployed to ${address} on ${network.name} (block ${receipt.blockNumber})`);

  // Register the demo issuer: Hardhat account #1 locally, or the wallet of ISSUER_PRIVATE_KEY on a testnet.
  const isLocal = ["hardhat", "localhost"].includes(network.name);
  const issuerAddress = isLocal
    ? demoIssuer?.address
    : process.env.ISSUER_PRIVATE_KEY && new ethers.Wallet(process.env.ISSUER_PRIVATE_KEY).address;
  const issuerName = process.env.ISSUER_NAME || "Demo University (fictional)";
  if (issuerAddress) {
    await (await reg.addIssuer(issuerAddress, issuerName)).wait(isLocal ? 1 : 2);
    console.log(`Registered issuer "${issuerName}" ${issuerAddress}`);
  }

  const out = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const { abi } = await artifacts.readArtifact("CredentialRegistry");
  fs.writeFileSync(out, JSON.stringify({
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    address,
    admin: deployer.address,
    deployBlock: receipt.blockNumber,
    issuer: issuerAddress || null,
    issuerName: issuerAddress ? issuerName : null,
    deployTx: receipt.hash,
    abi,
  }, null, 2));
  console.log(`Wrote ${path.relative(process.cwd(), out)}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
