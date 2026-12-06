const LOOK = {
  VERIFIED: { icon: "✅", title: "Credential verified", cls: "ok" },
  HASH_MISMATCH: { icon: "❌", title: "Hash mismatch: document was altered", cls: "bad" },
  REVOKED: { icon: "⛔", title: "Credential revoked", cls: "bad" },
  UNTRUSTED_ISSUER: { icon: "⚠️", title: "Untrusted issuer", cls: "warn" },
  UNABLE_TO_VERIFY: { icon: "❓", title: "Unable to verify", cls: "warn" },
};

export default function ResultCard({ result }) {
  const look = LOOK[result.outcome];
  return (
    <section className={`card result ${look.cls}`} aria-live="polite">
      <h2>{look.icon} {look.title}</h2>
      <ul className="checks">
        {result.checks.map((c) => (
          <li key={c.name} className={c.ok ? "pass" : "fail"}>
            <span>{c.ok ? "✔" : "✘"}</span> <strong>{c.name}</strong>: {c.detail}
          </li>
        ))}
      </ul>
      {result.computedHash && (
        <p className="mono small">Computed SHA-256: {result.computedHash}</p>
      )}
    </section>
  );
}
