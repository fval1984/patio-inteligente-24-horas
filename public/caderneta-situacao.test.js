const assert = require("assert");
const api = require("./caderneta-situacao.js");

const aberto = {
  id: "1",
  vehicle_id: "v1",
  valor: 1000,
  status: "EM_ABERTO",
  period_start: "2026-03-02",
  observacoes: '[[finmeta:{"vencimento":"2026-03-31","valor_faturado":1000,"valor_recebido":0,"valor_desconto":0}]]',
};

const parcial = api.aplicar(aberto, { valor: 400, desconto: 0 });
assert.strictEqual(parcial.faturado, 1000);
assert.strictEqual(parcial.recebido, 400);
assert.strictEqual(parcial.saldo, 600);
assert.strictEqual(parcial.status, "EM_ABERTO");

const depois = {
  ...aberto,
  observacoes:
    '[[finmeta:{"vencimento":"2026-03-31","valor_faturado":1000,"valor_recebido":400,"valor_desconto":0}]]',
};
assert.strictEqual(api.situacao(depois, new Date("2026-03-10T12:00:00")), "Parcialmente recebido");
assert.strictEqual(api.situacao(depois, new Date("2026-04-02T12:00:00")), "Atrasado");

const quitado = api.aplicar(depois, { valor: 600, desconto: 0 });
assert.strictEqual(quitado.saldo, 0);
assert.strictEqual(quitado.status, "PAGO");

const colunaNova = {
  ...aberto,
  valor_recebido: 400,
  observacoes: '[[finmeta:{"vencimento":"2026-03-31","valor_faturado":1000,"valor_recebido":0}]]',
};
assert.strictEqual(api.valorRecebido(colunaNova), 400);
assert.strictEqual(api.saldo(colunaNova), 600);

const legadoPago = { valor: 250, status: "PAGO", period_end: "2026-01-10" };
assert.strictEqual(api.valorRecebido(legadoPago), 250);
assert.strictEqual(api.saldo(legadoPago), 0);
assert.strictEqual(api.situacao(legadoPago, new Date("2026-12-01T12:00:00")), "Recebido");

const escritorio = {
  ...aberto,
  id: "e",
  observacoes: '[[finmeta:{"vencimento":"2026-03-31","valor_faturado":600,"valor_recebido":0}]]',
  valor: 600,
};
const leiloeiro = {
  ...aberto,
  id: "l",
  vehicle_id: "v1",
  valor: 400,
  observacoes: '[[finmeta:{"vencimento":"2026-03-31","valor_faturado":400,"valor_recebido":400}]]',
  status: "PAGO",
};
const doVeiculo = api.doVeiculo([escritorio, leiloeiro, { vehicle_id: "outro", valor: 50, status: "EM_ABERTO" }], "v1");
assert.strictEqual(doVeiculo.length, 2);
assert.strictEqual(api.saldoVeiculo(doVeiculo), 600);

const resumo = api.resumo([aberto, depois, legadoPago], new Date("2026-03-10T12:00:00"));
assert.strictEqual(resumo.aberto, 1600);
assert.strictEqual(resumo.aVencer, 1600);
assert.strictEqual(resumo.vencidos, 0);
assert.strictEqual(resumo.recebidos, 650);

const grupos = api.gruposMensais([
  { period_start: "2026-04-02", valor: 10, status: "EM_ABERTO" },
  { period_start: "2026-03-11", valor: 20, status: "EM_ABERTO" },
]);
assert.strictEqual(grupos[0].rotulo, "MARÇO DE 2026");
assert.strictEqual(grupos[1].rotulo, "ABRIL DE 2026");

console.log("caderneta-situacao.test: ok");
