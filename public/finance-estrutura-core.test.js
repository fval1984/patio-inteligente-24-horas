const assert = require("assert");
const api = require("./finance-estrutura-core.js");
const sit = require("./caderneta-situacao.js");

const faixa = api.periodo("hoje", null, new Date("2026-12-22T15:00:00"));
assert.strictEqual(faixa.de, "2026-12-22");
assert.strictEqual(api.dataBr("2026-12-22"), "22/12/2026");
assert.strictEqual(api.money(1234.5), "R$ 1.234,50");

const aberto = {
  valor: 200,
  status: "EM_ABERTO",
  previsao_pagamento: "2026-12-30",
  responsavel_pagamento: '[[finmeta:{"valor_faturado":200,"valor_recebido":50}]]Receita',
};
assert.strictEqual(api.situacaoReceber(aberto, sit, new Date("2026-12-22T12:00:00")), "Parcialmente pago");
assert.strictEqual(api.situacaoReceber({ ...aberto, cancelado: true }, sit), "Cancelado");

const pagoLegado = { valor: 80, status: "PAGO", valor_pago: 0 };
assert.strictEqual(api.valorPago(pagoLegado), 80);
assert.strictEqual(api.saldoPagar({ valor: 100, status: "EM_ABERTO", valor_pago: 40 }), 60);

const movs = [
  { valor: 100, tipo_conta: "RECEBER", data_movimento: "2026-12-01", aprovado_caixa: true, excluir_do_saldo: false, conta_financeira_id: "c1" },
  { valor: 30, tipo_conta: "PAGAR", data_movimento: "2026-12-10", aprovado_caixa: true, excluir_do_saldo: false, conta_financeira_id: "c1" },
  { valor: 999, tipo_conta: "RECEBER", data_movimento: "2026-12-10", aprovado_caixa: false, excluir_do_saldo: true, conta_financeira_id: "c1" },
];
const caixa = api.resumoCaixa(movs, "c1", { de: "2026-12-05", ate: "2026-12-22" });
assert.strictEqual(caixa.anterior, 100);
assert.strictEqual(caixa.entradas, 0);
assert.strictEqual(caixa.saidas, 30);
assert.strictEqual(caixa.atual, 70);

const dist = api.distribuir(70, [
  { id: "b", saldo: 40, vencimento: "2026-12-20" },
  { id: "a", saldo: 50, vencimento: "2026-12-01" },
]);
assert.deepStrictEqual(dist.partes, [
  { id: "a", valor: 50 },
  { id: "b", valor: 20 },
]);

const ofx = api.parseOfx("<STMTTRN><DTPOSTED>20261221<TRNAMT>-150.00<FITID>abc<MEMO>Aluguel</STMTTRN>");
assert.strictEqual(ofx[0].tipo, "SAIDA");
assert.strictEqual(ofx[0].valor, 150);
assert.strictEqual(ofx[0].data, "2026-12-21");

const csv = api.parseCsv("Data;Descricao;Valor\n21/12/2026;PIX cliente;1.250,00");
assert.strictEqual(csv[0].valor, 1250);
assert.strictEqual(csv[0].tipo, "ENTRADA");

const sug = api.sugerir(ofx[0], [
  { id: "m1", valor: 150, tipo_conta: "PAGAR", data_movimento: "2026-12-21", descricao: "Aluguel dezembro", aprovado_caixa: true, excluir_do_saldo: false },
]);
assert.ok(sug && sug.movimento.id === "m1");

assert.strictEqual(api.mapearAba("entradas"), "receber");
assert.strictEqual(api.mapearAba("saidas"), "pagar");
assert.strictEqual(api.mapearAba("aguardando"), "");

const patio = api.diariasAcumuladas(
  [{ status: "NO_PATIO", valor_diaria: 50, data_entrada: "2026-12-20T12:00:00" }],
  new Date("2026-12-22T12:00:00")
);
assert.ok(patio.total >= 100);

console.log("finance-estrutura-core.test: ok");
