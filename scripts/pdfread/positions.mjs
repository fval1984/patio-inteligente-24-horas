import { readFileSync, writeFileSync } from "fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const data = new Uint8Array(readFileSync("c:/Users/FERNANDO/Downloads/Vistoria_AMPLIGUARD_ampliada.pdf"));
const doc = await getDocument({ data, disableWorker: true }).promise;
const page = await doc.getPage(1);
const content = await page.getTextContent();
const rows = content.items
  .filter((it) => it.str && it.str.trim())
  .map((it) => ({
    x: Math.round(it.transform[4] * 10) / 10,
    y: Math.round(it.transform[5] * 10) / 10,
    w: Math.round((it.width || 0) * 10) / 10,
    h: Math.round((it.height || 0) * 10) / 10,
    s: it.str,
  }))
  .sort((a, b) => b.y - a.y || a.x - b.x);
writeFileSync(
  "c:/Users/FERNANDO/OneDrive/Desktop/AMPLIAUTO24Hrs/scripts/pdfread/positions.json",
  JSON.stringify(rows, null, 0)
);
console.log(rows.length);
console.log(rows.slice(0, 40).map((r) => `${r.x},${r.y} ${r.s}`).join("\n"));
