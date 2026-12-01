import { readFileSync, writeFileSync } from "fs";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const canvasFactory = {
  create(width, height) {
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext("2d") };
  },
  reset(pair, width, height) {
    pair.canvas.width = width;
    pair.canvas.height = height;
  },
  destroy(pair) {
    pair.canvas.width = 0;
    pair.canvas.height = 0;
  },
};

const data = new Uint8Array(readFileSync("c:/Users/FERNANDO/Downloads/Vistoria_AMPLIGUARD_ampliada.pdf"));
const doc = await getDocument({ data, disableWorker: true, canvasFactory }).promise;
const page = await doc.getPage(1);
const scale = 2;
const viewport = page.getViewport({ scale });
const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
const context = canvas.getContext("2d");
await page.render({ canvasContext: context, viewport, canvasFactory }).promise;
const png = canvas.toBuffer("image/png");
writeFileSync("c:/Users/FERNANDO/OneDrive/Desktop/AMPLIAUTO24Hrs/scripts/pdfread/vistoria-model.png", png);
console.log(png.length, canvas.width, canvas.height);
