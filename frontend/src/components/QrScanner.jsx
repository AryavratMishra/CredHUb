import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { idFromScan } from "../qr.js";

export default function QrScanner({ onResult, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const scanner = new Html5Qrcode("qr-reader");
    ref.current = scanner;
    scanner
      .start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, (text) => {
        scanner.stop().catch(() => {});
        onResult(idFromScan(text));
      })
      .catch(() => setError("Camera unavailable. Upload a photo of the QR code instead."));
    return () => { if (scanner.isScanning) scanner.stop().catch(() => {}); };
  }, [onResult]);

  const fromFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (ref.current?.isScanning) await ref.current.stop();
      onResult(idFromScan(await ref.current.scanFile(file, false)));
    } catch {
      setError("No QR code found in that image.");
    }
  };

  return (
    <div className="card scanner">
      <div id="qr-reader" />
      {error && <p className="error">{error}</p>}
      <label className="button secondary">
        Scan from image <input type="file" accept="image/*" hidden onChange={fromFile} />
      </label>
      <button type="button" className="secondary" onClick={onClose}>Close scanner</button>
    </div>
  );
}
