import { readFileSync, writeFileSync } from "fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const data = new Uint8Array(readFileSync("c:/Users/FERNANDO/Downloads/Vistoria_AMPLIGUARD_ampliada.pdf"));
const doc = await getDocument({ data, disableWorker: true }).promise;
let out = `pages ${doc.numPages}\n`;
for (let i = 1; i <= doc.numPages; i++) {
  const page = await doc.getPage(i);
  const viewport = page.getViewport({ scale: 1 });
  out += `page ${i} ${viewport.width} x ${viewport.height}\n`;
  const content = await page.getTextContent();
  const lines = [];
  let lastY = null;
  let buf = "";
  for (const item of content.items) {
    const y = Math.round(item.transform[5]);
    if (lastY !== null && Math.abs(y - lastY) > 2) {
      lines.push(buf.trim());
      buf = "";
    }
    buf += item.str;
    lastY = y;
  }
  if (buf.trim()) lines.push(buf.trim());
  out += lines.join("\n") + "\n---\n";
}
writeFileSync("c:/Users/FERNANDO/OneDrive/Desktop/AMPLIAUTO24Hrs/scripts/pdfread/vistoria.txt", out);
console.log(out.slice(0, 4000));
