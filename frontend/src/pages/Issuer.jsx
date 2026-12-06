import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api.js";
import CopyField from "../components/CopyField.jsx";

export default function Issuer() {
  const [loggedIn, setLoggedIn] = useState(api.isLoggedIn());
  return loggedIn ? <Dashboard onLogout={() => { api.logout(); setLoggedIn(false); }} />
                  : <Login onDone={() => setLoggedIn(true)} />;
}

function Login({ onDone }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try { await api.login(key); onDone(); } catch (err) { setError(err.message); }
  };
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>Issuer login</h2>
      <label>API key<input type="password" value={key} onChange={(e) => setKey(e.target.value)} required /></label>
      {import.meta.env.DEV && <p className="hint">Local demo key: <code>demo-issuer-key</code></p>}
      {error && <p className="error">{error}</p>}
      <button>Log in</button>
    </form>
  );
}

function Dashboard({ onLogout }) {
  const [list, setList] = useState([]);
  const [issued, setIssued] = useState(null);
  const [error, setError] = useState("");
  const refresh = () => api.listCredentials().then(setList).catch((e) => setError(e.message));
  useEffect(() => { refresh(); }, []);

  const onRevoke = async (id) => {
    const reason = prompt("Reason for revocation (stored in the on-chain event):", "Issued in error");
    if (reason === null) return;
    try { await api.revoke(id, reason); refresh(); } catch (e) { setError(e.message); }
  };

  return (
    <>
      <div className="row spread">
        <h1>Issuer portal</h1>
        <button className="secondary" onClick={onLogout}>Log out</button>
      </div>
      {error && <p className="error">{error}</p>}
      <IssueForm onIssued={(r) => { setIssued(r); refresh(); }} />
      {issued && <IssueResult r={issued} />}
      <section className="card">
        <h2>Issued credentials</h2>
        {list.length === 0 ? <p className="hint">None yet.</p> : (
          <table>
            <thead><tr><th>Student (off-chain)</th><th>Program</th><th>Issued</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.credentialId}>
                  <td>{c.metadata?.studentName || "—"}</td>
                  <td>{c.metadata?.program || "—"}</td>
                  <td>{new Date(c.createdAt).toLocaleDateString()}</td>
                  <td><span className={`pill ${c.status.toLowerCase()}`}>{c.status}</span></td>
                  <td className="actions">
                    <Link to={new URL(c.holderUrl).pathname + new URL(c.holderUrl).hash}>Holder view</Link>
                    {c.status === "Active" && <button className="small danger" onClick={() => onRevoke(c.credentialId)}>Revoke</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function IssueForm({ onIssued }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      onIssued(await api.issue(new FormData(e.target)));
      e.target.reset();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>Issue a credential</h2>
      <p className="hint">Use fictional data only. Student details stay off-chain; only the PDF's hash and the encrypted file's CID go on Ethereum.</p>
      <div className="grid2">
        <label>Student name<input name="studentName" required placeholder="e.g. Asha Example" /></label>
        <label>Program<input name="program" placeholder="e.g. B.Tech Computer Science" /></label>
        <label>Degree<input name="degree" placeholder="e.g. Bachelor of Technology" /></label>
        <label>Graduation year<input name="graduationYear" type="number" min="1950" max="2100" /></label>
      </div>
      <label>Certificate PDF<input name="certificate" type="file" accept="application/pdf" required /></label>
      {error && <p className="error">{error}</p>}
      <button disabled={busy}>{busy ? "Hashing, encrypting, registering on-chain…" : "Issue credential"}</button>
    </form>
  );
}

function IssueResult({ r }) {
  return (
    <section className="card ok">
      <h2>✅ Credential issued</h2>
      <div className="issued">
        <img src={r.qrPngDataUrl} alt="Verification QR code" width="180" height="180" />
        <div>
          <CopyField label="Credential ID" value={r.credentialId} />
          <CopyField label="Transaction" value={r.txHash} hint={`Block ${r.blockNumber}`} />
          <CopyField label="Verify link (in the QR)" value={r.verifyUrl} hint="ID + salt, no key. Safe to print on a CV." />
          <CopyField label="Holder link: send to the student privately" value={r.holderUrl}
                     hint="Contains the salt and the decryption key after #. Never post it publicly." />
        </div>
      </div>
    </section>
  );
}
