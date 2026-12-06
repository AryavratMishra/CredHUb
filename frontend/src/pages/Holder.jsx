import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Link, useLocation, useParams } from "react-router-dom";
import { getPublicRecord, getConfig } from "../api.js";
import RecordSummary from "../components/RecordSummary.jsx";
import CopyField from "../components/CopyField.jsx";

export default function Holder() {
  const { id } = useParams();
  const { hash } = useLocation();
  const frag = new URLSearchParams(hash.slice(1));
  const key = frag.get("k");
  const salt = frag.get("s");
  const [qr, setQr] = useState(null);
  const [rec, setRec] = useState(null);
  const [network, setNetwork] = useState();
  const [error, setError] = useState("");

  useEffect(() => {
    getPublicRecord(id).then(setRec).catch((e) => setError(e.message));
    getConfig().then((c) => setNetwork(c.network)).catch(() => {});
  }, [id]);

  // QR = verify link + salt, built here in the browser: the server never sees the salt.
  const verifyLink = rec ? rec.verifyUrl + (salt ? `#s=${salt}` : "") : "";
  const shareLink = rec && key ? `${rec.verifyUrl}#${new URLSearchParams({ ...(salt && { s: salt }), k: key })}` : "";
  useEffect(() => {
    if (verifyLink) QRCode.toDataURL(verifyLink, { margin: 1, width: 256 }).then(setQr);
  }, [verifyLink]);

  if (error) return <p className="error">{error}</p>;
  if (!rec) return <p>Loading credential…</p>;

  return (
    <>
      <h1>My credential</h1>
      <div className="issued card">
        <div className="center">
          {qr && <img src={qr} alt="Verification QR code" width="220" height="220" />}
          <p className="hint">Show this QR code to a verifier. It contains your credential ID and salt, but not your decryption key.</p>
          {rec.salted && !salt && <p className="error">Open this page from your university's private link: the salt is missing.</p>}
        </div>
        <RecordSummary record={rec} network={network} />
      </div>
      <section className="card">
        <h2>Share</h2>
        <CopyField label="Verify link (same as the QR)" value={verifyLink}
                   hint="The verifier still needs your PDF, or the private link below, to check the document." />
        {key ? (
          <CopyField label="Private share link (lets the verifier open your certificate)" value={shareLink}
                     hint="Includes your decryption key. Only share it with verifiers you trust." />
        ) : (
          <p className="hint">Open this page from the private link your university sent you to get a share link that includes your key.</p>
        )}
        <p><Link to={`/verify?id=${id}${hash}`}>Try verifying it yourself →</Link></p>
      </section>
    </>
  );
}
