const assert = require("assert");
const fs = require("fs");
const laudo = require("./vehicle-entry-inspection-laudo.js");
const keys = JSON.parse(
  fs.readFileSync(require("path").join(__dirname, "../lib/vehicle-entry-inspection-checklist-keys.json"), "utf8")
);

assert.deepStrictEqual(laudo.classifyKeys, keys.LAUDO);
assert.equal(laudo.classifyKeys.length, 59);
assert.equal(new Set(laudo.classifyKeys).size, laudo.classifyKeys.length);

const html = laudo.renderSheet({ classifications: {}, formExtras: {}, generalNotes: "" }, { readOnly: false });
assert.ok(html.includes("LAUDO DE VISTORIA DE ENTRADA"));
assert.ok(html.includes("PÁTIO DE GUARDA DE VEÍCULOS"));
assert.ok(html.includes(">BOM<"));
assert.ok(html.includes(">REGULAR<"));
assert.ok(html.includes(">DANIFICADO<"));
assert.ok(html.includes(">S/TESTE<"));
assert.ok(html.includes(">AUSENTE<"));
assert.ok(html.includes('data-extra-key="laudo_km"'));
assert.ok(!html.includes("Quantas"));
assert.ok(!html.includes("Quais?"));
assert.ok(!html.includes('aria-pressed="true"'));
assert.ok(!/class="[^"]*\bis-on/.test(html));

const filled = laudo.renderSheet(
  {
    classifications: { laudo_a_capo: "DANIFICADO" },
    formExtras: { laudo_km: "12000", laudo_chave_ignicao: "SIM", laudo_obs: "Risco na porta" },
    generalNotes: "",
  },
  { readOnly: true }
);
assert.ok(filled.includes("12000"));
assert.ok(filled.includes("Risco na porta"));
assert.ok(/class="[^"]*\bis-on/.test(filled));
assert.ok(!filled.includes("veiSaveDraftBtn"));
assert.ok(!filled.includes("<button"));

console.log("vehicle-entry-inspection-laudo.test.js ok");
