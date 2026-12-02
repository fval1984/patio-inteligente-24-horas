const assert = require("assert");
const olho = require("./olho-de-aguia.js");

const texto = `
Consulta
Placa
ABC1D23
Marca
FIAT
Modelo
ARGO DRIVE
Cor
PRATA
Financeira
Banco Pan
Escritório
Assessoria Lima
Telefone
(81) 99991-8484
`;

const lido = olho.lerTexto(texto);
assert.strictEqual(lido.placa, "ABC1D23");
assert.strictEqual(lido.marca, "FIAT");
assert.strictEqual(lido.modelo, "ARGO DRIVE");
assert.strictEqual(lido.cor, "PRATA");
assert.strictEqual(lido.financeira, "Banco Pan");
assert.strictEqual(lido.escritorio, "Assessoria Lima");
assert.ok(lido.telefone.indexOf("99991") >= 0);

const combinado = olho.lerTexto("Marca/Modelo: VOLKSWAGEN/GOL 1.0\nPlaca: QWE1A23");
assert.strictEqual(combinado.marca, "VOLKSWAGEN");
assert.strictEqual(combinado.modelo, "GOL 1.0");
assert.strictEqual(combinado.placa, "QWE1A23");

const antiga = olho.lerTexto("Placa: abc-1234");
assert.strictEqual(antiga.placa, "ABC1234");

const financeiras = [
  { id: "f1", nome: "Banco Pan", telefone: "" },
  { id: "f2", nome: "Outra Financeira", telefone: "81988887777" },
];
assert.strictEqual(olho.casarCadastro("banco pan", "", financeiras), "f1");
assert.strictEqual(olho.casarCadastro("", "(81) 98888-7777", financeiras), "f2");
assert.strictEqual(olho.casarCadastro("Banco", "", financeiras), "");

const escritorios = [
  { id: "e1", nome: "Assessoria Lima", telefone: "81999918484", whatsapp: "" },
  { id: "e2", nome: "Escritório Norte", telefone: "" },
];
assert.strictEqual(olho.casarCadastro("Assessoria Lima", "", escritorios), "e1");
assert.strictEqual(olho.casarCadastro("nome diferente", "81999918484", escritorios), "e1");
assert.strictEqual(olho.casarCadastro("Lima", "", escritorios), "");
assert.strictEqual(typeof olho.ligarConsulta, "function");

console.log("olho-de-aguia: ok");
