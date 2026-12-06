// Random, unguessable 32-byte credential ID (bytes32 on-chain).
import { randomBytes } from "node:crypto";
import { isHexString } from "ethers";

export function newCredentialId() {
  return "0x" + randomBytes(32).toString("hex");
}

export function isCredentialId(v) {
  return isHexString(v, 32) && !/^0x0{64}$/.test(v);
}
