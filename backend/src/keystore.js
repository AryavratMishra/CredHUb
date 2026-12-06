// Prototype key store: one JSON file per credential holding the AES key + off-chain metadata.
// Never committed (git-ignored). A production system would use an HSM / KMS instead.
import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

export function createKeystore(dir) {
  const file = (id) => path.join(dir, `${id.toLowerCase()}.json`);
  return {
    async save(record) {
      await mkdir(dir, { recursive: true });
      await writeFile(file(record.credentialId), JSON.stringify(record, null, 2), { mode: 0o600 });
    },
    async get(id) {
      try { return JSON.parse(await readFile(file(id), "utf8")); } catch { return null; }
    },
    async update(id, patch) {
      const rec = await this.get(id);
      if (!rec) return null;
      const next = { ...rec, ...patch };
      await this.save(next);
      return next;
    },
    async list() {
      let names = [];
      try { names = await readdir(dir); } catch { return []; }
      const recs = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => this.get(n.slice(0, -5))));
      return recs.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  };
}
