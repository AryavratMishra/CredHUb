import { explorerAddress } from "../chain.js";

const fmt = (ts) => (ts ? new Date(ts * 1000).toLocaleString() : "—");

export default function RecordSummary({ record, network }) {
  const addrLink = explorerAddress(network, record.issuer);
  return (
    <dl className="record">
      <dt>Status</dt><dd><span className={`pill ${record.status.toLowerCase()}`}>{record.status}</span></dd>
      <dt>Issuer</dt>
      <dd>
        {record.issuerName || "Unknown"} {record.issuerTrusted ? "" : <span className="pill revoked">not trusted</span>}
        <br />
        {addrLink ? <a href={addrLink} target="_blank" rel="noreferrer" className="mono small">{record.issuer}</a>
                  : <span className="mono small">{record.issuer}</span>}
      </dd>
      <dt>Issued</dt><dd>{fmt(record.issuedAt)}</dd>
      {record.revokedAt && (<><dt>Revoked</dt><dd>{fmt(record.revokedAt)}</dd></>)}
      <dt>Document SHA-256</dt><dd className="mono small">{record.docHash}</dd>
      <dt>IPFS CID (encrypted)</dt><dd className="mono small">{record.cid}</dd>
      <dt>Institution signature</dt><dd>{record.issuerSignature ? "present" : "none"}</dd>
    </dl>
  );
}
