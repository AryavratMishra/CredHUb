const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const R = { NotFound: 0n, Revoked: 1n, UntrustedIssuer: 2n, HashMismatch: 3n, Valid: 4n };
const S = { None: 0n, Active: 1n, Revoked: 2n };

const id = (s) => ethers.id("cred-" + s); // deterministic bytes32 for tests
const sha = (s) => ethers.sha256(ethers.toUtf8Bytes(s));
const RAW = 0x55, DAG_PB = 0x70;
const CID_DIGEST = sha("encrypted-bytes"); // sha2-256 digest inside the CIDv1

// issueCredential(id, docHash, cidCodec, cidDigest, salted, issuerSig)
const issue = (reg, who, i, h, { codec = RAW, digest = CID_DIGEST, salted = false, sig = "0x" } = {}) =>
  reg.connect(who).issueCredential(i, h, codec, digest, salted, sig);

async function deploy() {
  const [admin, uniA, uniB, stranger] = await ethers.getSigners();
  const reg = await ethers.deployContract("CredentialRegistry", [admin.address]);
  await reg.addIssuer(uniA.address, "University A");
  await reg.addIssuer(uniB.address, "University B");
  return { reg, admin, uniA, uniB, stranger };
}

async function deployWithCredential() {
  const f = await deploy();
  const sig = await f.uniA.signMessage(ethers.getBytes(sha("pdf-1")));
  await issue(f.reg, f.uniA, id(1), sha("pdf-1"), { sig });
  return { ...f, sig };
}

describe("CredentialRegistry", function () {
  describe("deployment", function () {
    it("sets the admin", async function () {
      const { reg, admin } = await loadFixture(deploy);
      expect(await reg.hasRole(await reg.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
    });
    it("rejects a zero admin", async function () {
      const F = await ethers.getContractFactory("CredentialRegistry");
      await expect(F.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(F, "ZeroAddress");
    });
  });

  describe("issuer management", function () {
    it("admin adds an issuer with a name", async function () {
      const { reg, stranger } = await loadFixture(deploy);
      await expect(reg.addIssuer(stranger.address, "College C"))
        .to.emit(reg, "IssuerAdded").withArgs(stranger.address, "College C");
      expect(await reg.isTrustedIssuer(stranger.address)).to.equal(true);
      expect(await reg.issuerName(stranger.address)).to.equal("College C");
    });
    it("non-admin cannot add or remove issuers", async function () {
      const { reg, uniA, stranger } = await loadFixture(deploy);
      await expect(reg.connect(uniA).addIssuer(stranger.address, "X"))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
      await expect(reg.connect(stranger).removeIssuer(uniA.address))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
    });
    it("rejects zero address, empty name and duplicates", async function () {
      const { reg, uniA, stranger } = await loadFixture(deploy);
      await expect(reg.addIssuer(ethers.ZeroAddress, "X")).to.be.revertedWithCustomError(reg, "ZeroAddress");
      await expect(reg.addIssuer(stranger.address, "")).to.be.revertedWithCustomError(reg, "EmptyName");
      await expect(reg.addIssuer(uniA.address, "Again")).to.be.revertedWithCustomError(reg, "AlreadyIssuer");
    });
    it("admin removes an issuer; removing a non-issuer reverts", async function () {
      const { reg, uniA, stranger } = await loadFixture(deploy);
      await expect(reg.removeIssuer(uniA.address)).to.emit(reg, "IssuerRemoved").withArgs(uniA.address);
      expect(await reg.isTrustedIssuer(uniA.address)).to.equal(false);
      expect(await reg.issuerName(uniA.address)).to.equal("University A"); // name kept for history
      await expect(reg.removeIssuer(stranger.address)).to.be.revertedWithCustomError(reg, "NotIssuer");
    });
  });

  describe("issuing", function () {
    it("issuer registers a credential and the record is stored", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      const c = await reg.getCredential(id(1));
      expect(c.docHash).to.equal(sha("pdf-1"));
      expect(c.cidDigest).to.equal(CID_DIGEST);
      expect(c.cidCodec).to.equal(BigInt(RAW));
      expect(c.salted).to.equal(false);
      expect(c.issuer).to.equal(uniA.address);
      expect(c.status).to.equal(S.Active);
      expect(c.issuedAt).to.be.greaterThan(0n);
      expect(c.revokedAt).to.equal(0n);
      expect(await reg.exists(id(1))).to.equal(true);
    });
    it("emits CredentialIssued with the signature (signature is not stored)", async function () {
      const { reg, uniA } = await loadFixture(deploy);
      const sig = await uniA.signMessage(ethers.getBytes(sha("pdf-2")));
      await expect(issue(reg, uniA, id(2), sha("pdf-2"), { codec: DAG_PB, salted: true, sig }))
        .to.emit(reg, "CredentialIssued").withArgs(id(2), uniA.address, sha("pdf-2"), DAG_PB, CID_DIGEST, true, sig);
      const [log] = await reg.queryFilter(reg.filters.CredentialIssued(id(2)));
      expect(ethers.verifyMessage(ethers.getBytes(log.args.docHash), log.args.issuerSig)).to.equal(uniA.address);
      expect((await reg.getCredential(id(2))).salted).to.equal(true);
    });
    it("packs each credential into 3 storage slots", async function () {
      const { reg, uniA } = await loadFixture(deploy);
      const tx = await issue(reg, uniA, id(5), sha("pdf-5"));
      const rc = await tx.wait();
      // 3 new slots ≈ 3 × 22.1k on Hardhat's gas schedule + 21k base + calldata/event/logic
      expect(rc.gasUsed).to.be.lessThan(125000n);
    });
    it("rejects an unsupported CID codec", async function () {
      const { reg, uniA } = await loadFixture(deploy);
      await expect(issue(reg, uniA, id(6), sha("x"), { codec: 0x71 }))
        .to.be.revertedWithCustomError(reg, "UnsupportedCidCodec").withArgs(0x71);
    });
    it("non-issuer (even admin without issuer role) cannot issue", async function () {
      const { reg, admin, stranger } = await loadFixture(deploy);
      for (const who of [admin, stranger]) {
        await expect(issue(reg, who, id(3), sha("x")))
          .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
      }
    });
    it("rejects zero id, zero hash, empty CID digest", async function () {
      const { reg, uniA } = await loadFixture(deploy);
      await expect(issue(reg, uniA, ethers.ZeroHash, sha("x"))).to.be.revertedWithCustomError(reg, "ZeroId");
      await expect(issue(reg, uniA, id(4), ethers.ZeroHash)).to.be.revertedWithCustomError(reg, "ZeroHash");
      await expect(issue(reg, uniA, id(4), sha("x"), { digest: ethers.ZeroHash })).to.be.revertedWithCustomError(reg, "EmptyCid");
    });
    it("rejects a duplicate id (no overwriting), even from another issuer", async function () {
      const { reg, uniA, uniB } = await loadFixture(deployWithCredential);
      for (const who of [uniA, uniB]) {
        await expect(issue(reg, who, id(1), sha("forged")))
          .to.be.revertedWithCustomError(reg, "CredentialExists");
      }
    });
    it("getCredential reverts for an unknown id", async function () {
      const { reg } = await loadFixture(deploy);
      await expect(reg.getCredential(id(99))).to.be.revertedWithCustomError(reg, "CredentialNotFound");
    });
  });

  describe("revoking", function () {
    it("original issuer revokes", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      await expect(reg.connect(uniA).revokeCredential(id(1), "issued in error"))
        .to.emit(reg, "CredentialRevoked").withArgs(id(1), uniA.address, "issued in error");
      const c = await reg.getCredential(id(1));
      expect(c.status).to.equal(S.Revoked);
      expect(c.revokedAt).to.be.greaterThan(0n);
    });
    it("admin revokes", async function () {
      const { reg, admin } = await loadFixture(deployWithCredential);
      await expect(reg.revokeCredential(id(1), "governance"))
        .to.emit(reg, "CredentialRevoked").withArgs(id(1), admin.address, anyValue);
    });
    it("another issuer or a stranger cannot revoke", async function () {
      const { reg, uniB, stranger } = await loadFixture(deployWithCredential);
      for (const who of [uniB, stranger]) {
        await expect(reg.connect(who).revokeCredential(id(1), "x"))
          .to.be.revertedWithCustomError(reg, "NotAuthorizedToRevoke");
      }
    });
    it("a removed issuer can no longer revoke its old credentials", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      await reg.removeIssuer(uniA.address);
      await expect(reg.connect(uniA).revokeCredential(id(1), "x"))
        .to.be.revertedWithCustomError(reg, "NotAuthorizedToRevoke");
    });
    it("double revoke and unknown id revert", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      await reg.connect(uniA).revokeCredential(id(1), "x");
      await expect(reg.connect(uniA).revokeCredential(id(1), "x")).to.be.revertedWithCustomError(reg, "AlreadyRevoked");
      await expect(reg.revokeCredential(id(99), "x")).to.be.revertedWithCustomError(reg, "CredentialNotFound");
    });
  });

  describe("verify()", function () {
    it("Valid for a matching hash", async function () {
      const { reg } = await loadFixture(deployWithCredential);
      expect(await reg.verify(id(1), sha("pdf-1"))).to.equal(R.Valid);
    });
    it("HashMismatch for a tampered document", async function () {
      const { reg } = await loadFixture(deployWithCredential);
      expect(await reg.verify(id(1), sha("pdf-1-tampered"))).to.equal(R.HashMismatch);
    });
    it("NotFound for an unknown id", async function () {
      const { reg } = await loadFixture(deployWithCredential);
      expect(await reg.verify(id(42), sha("pdf-1"))).to.equal(R.NotFound);
    });
    it("Revoked after revocation (takes priority over hash)", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      await reg.connect(uniA).revokeCredential(id(1), "x");
      expect(await reg.verify(id(1), sha("pdf-1"))).to.equal(R.Revoked);
    });
    it("UntrustedIssuer once the issuer is removed", async function () {
      const { reg, uniA } = await loadFixture(deployWithCredential);
      await reg.removeIssuer(uniA.address);
      expect(await reg.verify(id(1), sha("pdf-1"))).to.equal(R.UntrustedIssuer);
    });
    it("is a free read: a stranger can call it without sending a transaction", async function () {
      const { reg, stranger } = await loadFixture(deployWithCredential);
      const before = await ethers.provider.getTransactionCount(stranger.address);
      await reg.connect(stranger).verify(id(1), sha("pdf-1"));
      expect(await ethers.provider.getTransactionCount(stranger.address)).to.equal(before);
    });
  });
});
