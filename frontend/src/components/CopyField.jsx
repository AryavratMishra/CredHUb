import { useState } from "react";

export default function CopyField({ label, value, hint }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="copyfield">
      <span className="label">{label}</span>
      <div className="row">
        <code title={value}>{value}</code>
        <button type="button" className="small" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}
