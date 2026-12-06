import { Link } from "react-router-dom";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Tamper-resistant academic credentials, verified in seconds</h1>
        <p>
          Universities register a SHA-256 fingerprint of each certificate on Ethereum. The certificate itself is
          encrypted (AES-256-GCM) and stored on IPFS. Anyone can check a credential against the chain, for free.
        </p>
      </section>
      <div className="roles">
        <Link to="/issuer" className="card role">
          <h3>🏛️ Issuer</h3>
          <p>University staff: issue and revoke credentials.</p>
        </Link>
        <div className="card role">
          <h3>🎓 Holder</h3>
          <p>Students: open the link you got from your university to show your QR code and share your credential.</p>
        </div>
        <Link to="/verify" className="card role">
          <h3>🔍 Verifier</h3>
          <p>Employers and admissions: scan a QR code or enter an ID, then check the document.</p>
        </Link>
      </div>
    </>
  );
}
