// HTTP layer. All business logic lives in services/; this file only validates input and maps errors.
import express from "express";
import cors from "cors";
import multer from "multer";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { isCredentialId, parseCid } from "@acad/lib";
import { HttpError } from "./errors.js";
import { issueCredential, revokeCredential, credentialLinks } from "./services/issue.js";
import { readCredential, verifyDocument, verifyWithKey } from "./services/verify.js";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function createApp(deps) {
  const { cfg, chain, ipfs, keystore } = deps;
  const app = express();
  const sessions = new Map(); // token -> expiresAt
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: cfg.maxPdfBytes, files: 1 } });

  app.use(cors());
  app.use(express.json({ limit: "64kb" }));
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // ---------------------------------------------------------------- helpers
  const requireIssuer = (req, _res, next) => {
    const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const exp = sessions.get(token);
    if (!token || !exp || exp < Date.now()) return next(new HttpError(401, "Issuer login required"));
    next();
  };
  const credentialIdParam = (v) => {
    if (!isCredentialId(v)) throw new HttpError(400, "Invalid credential ID (expected 0x + 64 hex chars)");
    return v.toLowerCase();
  };
  const requirePdf = (file) => {
    if (!file) throw new HttpError(400, "Attach the certificate PDF as form field 'certificate'");
    if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new HttpError(415, "File is not a PDF");
    return file.buffer;
  };
  const sameSecret = (a, b) => {
    const h = (s) => createHash("sha256").update(String(s)).digest();
    return timingSafeEqual(h(a), h(b));
  };

  // ---------------------------------------------------------------- public
  app.get("/api/health", wrap(async (_req, res) => {
    const block = await chain.provider.getBlockNumber();
    res.json({ ok: true, network: cfg.network, block, ipfs: ipfs.name });
  }));

  app.get("/api/config", (_req, res) => {
    res.json({ network: cfg.network, contractAddress: cfg.contractAddress, deployBlock: cfg.deployBlock, issuer: chain.issuerAddress, abi: cfg.abi });
  });

  app.get("/api/credentials/:id", wrap(async (req, res) => {
    const id = credentialIdParam(req.params.id);
    const record = await readCredential(chain, id);
    if (!record) throw new HttpError(404, "Credential not found");
    // Public lookup: never returns the salt or key (that would undo salting). The holder page builds its QR itself.
    res.json({ ...record, ...credentialLinks(cfg, id) });
  }));

  app.get("/api/ipfs/:cid", wrap(async (req, res) => {
    try { parseCid(req.params.cid); } catch { throw new HttpError(400, "Invalid CID"); }
    const bytes = await ipfs.get(req.params.cid).catch((e) => { throw new HttpError(404, e.message); });
    res.type("application/octet-stream").send(bytes); // ciphertext only — useless without the key
  }));

  app.post("/api/verify", upload.single("certificate"), wrap(async (req, res) => {
    const credentialId = credentialIdParam(req.body?.credentialId);
    const pdf = requirePdf(req.file);
    const salt = typeof req.body?.salt === "string" && req.body.salt ? req.body.salt : undefined;
    res.json(await verifyDocument(deps, { credentialId, pdf, salt }));
  }));

  app.post("/api/verify/by-key", wrap(async (req, res) => {
    const credentialId = credentialIdParam(req.body?.credentialId);
    if (typeof req.body?.key !== "string") throw new HttpError(400, "Missing 'key'");
    const salt = typeof req.body?.salt === "string" && req.body.salt ? req.body.salt : undefined;
    const { document, ...result } = await verifyWithKey(deps, { credentialId, key: req.body.key, salt });
    res.json({ ...result, documentBase64: document ? document.toString("base64") : null });
  }));

  // ---------------------------------------------------------------- issuer
  app.post("/api/issuers/login", (req, res) => {
    if (!req.body?.apiKey || !sameSecret(req.body.apiKey, cfg.issuerApiKey)) throw new HttpError(401, "Invalid API key");
    const token = randomBytes(24).toString("base64url");
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({ token, expiresInSeconds: SESSION_TTL_MS / 1000, issuer: chain.issuerAddress });
  });

  app.get("/api/credentials", requireIssuer, wrap(async (_req, res) => {
    const list = await keystore.list();
    res.json(list.map((r) => ({ ...r, ...credentialLinks(cfg, r.credentialId, { salt: r.salt, key: r.key }) })));
  }));

  app.post("/api/credentials", requireIssuer, upload.single("certificate"), wrap(async (req, res) => {
    const pdf = requirePdf(req.file);
    const metadata = {};
    for (const f of ["studentName", "program", "degree", "graduationYear", "notes"]) {
      if (req.body?.[f]) metadata[f] = String(req.body[f]).slice(0, 200);
    }
    const result = await issueCredential(deps, { pdf, metadata });
    res.status(201).json(result);
  }));

  app.post("/api/credentials/:id/revoke", requireIssuer, wrap(async (req, res) => {
    const credentialId = credentialIdParam(req.params.id);
    const reason = String(req.body?.reason ?? "").slice(0, 200);
    res.json(await revokeCredential(deps, { credentialId, reason }));
  }));

  // ---------------------------------------------------------------- errors
  app.use((_req, _res, next) => next(new HttpError(404, "Not found")));
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.message });
    }
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? "Internal error" : err.message, ...err.extra });
  });

  return app;
}
