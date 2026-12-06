// Generates FICTIONAL sample certificate PDFs (no dependencies) + one tampered copy for the demo.
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "certificates");
mkdirSync(OUT, { recursive: true });

function pdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c);
  let y = 700;
  const text = lines.map(([size, t]) => { const s = `BT /F1 ${size} Tf 72 ${y} Td (${esc(t)}) Tj ET`; y -= size + 18; return s; }).join("\n");
  const objs = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${Buffer.byteLength(text)}>>stream\n${text}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offs = objs.map((o, i) => { const off = Buffer.byteLength(out); out += `${i + 1} 0 obj\n${o}\nendobj\n`; return off; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const cert = (name, program, cgpa, year, serial) => [
  [22, "Demo University (FICTIONAL - for demonstration only)"],
  [14, "This is to certify that"],
  [20, name],
  [14, `has been awarded the degree of ${program}`],
  [14, `with a CGPA of ${cgpa} in the year ${year}.`],
  [10, `Certificate No. ${serial}`],
];

const files = {
  "asha-example-btech.pdf": cert("Asha Example", "Bachelor of Technology (CSE)", "8.52", "2026", "DU-2026-0001"),
  "ravi-sample-mtech.pdf": cert("Ravi Sample", "Master of Technology (VLSI)", "9.01", "2026", "DU-2026-0002"),
  "meera-test-bsc.pdf": cert("Meera Test", "Bachelor of Science (Physics)", "7.88", "2025", "DU-2025-0417"),
  // Same as Asha's certificate, but the CGPA was "improved" — the classic forgery.
  "asha-example-btech-TAMPERED.pdf": cert("Asha Example", "Bachelor of Technology (CSE)", "9.52", "2026", "DU-2026-0001"),
};
for (const [name, lines] of Object.entries(files)) writeFileSync(path.join(OUT, name), pdf(lines));
console.log(`Wrote ${Object.keys(files).length} fictional PDFs to ${path.relative(process.cwd(), OUT)}/`);
