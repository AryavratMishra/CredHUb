// Workflow B, run entirely in the browser:
//   chain read (free) → document from holder (PDF upload) or from IPFS (share key) → SHA-256 → evaluate().
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { evaluate, OUTCOME, SALT_REQUIRED } from "@acad/lib/browser";
import { isHexString } from "ethers";
import { fetchRecord, registry } from "../chain.js";
import { fetchCiphertext } from "../api.js";
import { commitmentHex, decryptPacked } from "../crypto.js";
import ResultCard from "../components/ResultCard.jsx";
import RecordSummary from "../components/RecordSummary.jsx";
import QrScanner from "../components/QrScanner.jsx";

const unable = (detail) => ({
  outcome: OUTCOME.UNABLE_TO_VERIFY, reason: "CHAIN_UNAVAILABLE",
  checks: [{ name: "blockchain", ok: false, detail }], record: null,
});

export default function Verify() {
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const idParam = new URLSearchParams(search).get("id") || "";
  const frag = new URLSearchParams(hash.slice(1));
  const key = frag.get("k");
  const saltFromLink = frag.get("s") || "";
  const [salt, setSalt] = useState(saltFromLink);

  const [input, setInput] = useState(idParam);
  const [scanning, setScanning] = useState(false);
  const [record, setRecord] = useState(undefined); // undefined = not loaded, null = not found
  const [network, setNetwork] = useState();
  const [result, setResult] = useState(null);
  const [docUrl, setDocUrl] = useState(null);
  const [busy, setBusy] = useState("");

  useEffect(() => setSalt(saltFromLink), [saltFromLink]);

  // Hash exactly as registered: salted commitment when the record says so (pitch §10).
  const check = useCallback(async (rec, bytes) => {
    if (rec.salted && !salt) return evaluate(rec, null, { documentError: SALT_REQUIRED });
    try { return evaluate(rec, await commitmentHex(bytes, rec.salted ? salt.trim() : undefined)); }
    catch (e) { return evaluate(rec, null, { documentError: e.message }); }
  }, [salt]);

  // Step 2–3: read record from Ethereum whenever the ID in the URL changes.
  useEffect(() => {
    setRecord(undefined); setResult(null); setDocUrl(null);
    if (!idParam) return;
    if (!isHexString(idParam, 32)) { setResult(unable("Not a valid credential ID (0x + 64 hex characters)")); return; }
    setBusy("Reading the blockchain…");
    registry().then((r) => setNetwork(r.network)).catch(() => {});
    fetchRecord(idParam)
      .then((rec) => {
        setRecord(rec);
        const pre = evaluate(rec, null);
        if (pre.reason !== "DOCUMENT_UNAVAILABLE") setResult(pre); // already decisive: not found / revoked / untrusted
      })
      .catch((e) => setResult(unable(`Could not reach the blockchain: ${e.shortMessage || e.message}`)))
      .finally(() => setBusy(""));
  }, [idParam]);

  // Path B: share key present → fetch ciphertext by CID, decrypt locally, hash, evaluate.
  const verifyWithKey = useCallback(async () => {
    if (!record || !key) return;
    setBusy("Fetching encrypted file from IPFS and decrypting in your browser…");
    try {
      const pdf = await decryptPacked(await fetchCiphertext(record.cid), key, idParam.toLowerCase());
      setResult(await check(record, pdf));
      setDocUrl(URL.createObjectURL(new Blob([pdf], { type: "application/pdf" })));
    } catch (e) {
      setResult(evaluate(record, null, { documentError: e.message }));
    } finally { setBusy(""); }
  }, [record, key, idParam, check]);

  useEffect(() => {
    if (record && key && record.status === "Active" && record.issuerTrusted) verifyWithKey();
  }, [record, key, verifyWithKey]);

  // Path A: PDF from the holder → hashed locally, never uploaded.
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !record) return;
    setBusy("Hashing document locally…");
    const bytes = new Uint8Array(await file.arrayBuffer());
    setResult(await check(record, bytes));
    setDocUrl(null);
    setBusy("");
    e.target.value = "";
  };

  const go = (id, fragment = "") => { setScanning(false); setInput(id); navigate(`/verify?id=${id.trim()}${fragment}`); };
  // A scanned QR carries "?id=…#s=salt": keep the salt fragment.
  const onScan = useCallback(({ id, fragment }) => go(id, fragment), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <h1>Verify a credential</h1>
      <form className="card row" onSubmit={(e) => { e.preventDefault(); go(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Credential ID (0x…)" className="grow mono" />
        <button>Look up</button>
        <button type="button" className="secondary" onClick={() => setScanning(true)}>Scan QR</button>
      </form>
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}

      {busy && <p className="busy">{busy}</p>}

      {record && (
        <section className="card">
          <h2>On-chain record</h2>
          <RecordSummary record={record} network={network} />
          {record.status === "Active" && record.issuerTrusted && record.salted && !saltFromLink && (
            <label className="salt">
              Salt from the holder's QR code or link (the part after <code>#s=</code>)
              <input value={salt} onChange={(e) => setSalt(e.target.value)} className="mono" placeholder="e.g. 3q2-7wEj…" />
            </label>
          )}
          {record.status === "Active" && record.issuerTrusted && (
            <div className="methods">
              <label className="button">
                Check the PDF the holder gave you
                <input type="file" accept="application/pdf" hidden onChange={onFile} />
              </label>
              <span className="hint">The file is hashed in your browser and never uploaded.</span>
              {key && <button type="button" className="secondary" onClick={verifyWithKey}>Re-check using the private share link</button>}
            </div>
          )}
        </section>
      )}

      {result && <ResultCard result={result} />}
      {docUrl && result?.outcome === OUTCOME.VERIFIED && (
        <p><a className="button" href={docUrl} target="_blank" rel="noreferrer">Open decrypted certificate</a></p>
      )}
    </>
  );
}
