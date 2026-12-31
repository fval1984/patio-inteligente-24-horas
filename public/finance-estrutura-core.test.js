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

const pagarAberto = [
  { id: "a", tipo: "RECORRENTE", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2026-11-10", descricao: "Aluguel" },
  { id: "b", tipo: "RECORRENTE", status: "EM_ABERTO", valor: 50, valor_pago: 0, data_vencimento: "2026-12-20", descricao: "Aluguel" },
  { id: "c", tipo: "RECORRENTE", status: "EM_ABERTO", valor: 80, valor_pago: 0, data_vencimento: "2027-01-10", descricao: "Aluguel" },
  { id: "d", tipo: "RECORRENTE", status: "PAGO", valor: 100, valor_pago: 100, data_vencimento: "2026-10-10", descricao: "Aluguel" },
];
const indPagar = api.indicadoresContasPagar(pagarAberto, "2026-12", "2026-12-31");
assert.strictEqual(indPagar.mesAtual, 50);
assert.strictEqual(indPagar.atraso, 150);
assert.strictEqual(indPagar.geral, 150);
assert.strictEqual(api.despesaVisivelContasPagar(pagarAberto[2], "2026-12"), false);
const plano = api.planoGeracaoDespesasFixas(
  [{ tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-11-20", descricao: "Internet", cancelado: false, recorrencia: "mensal" }],
  "2026-12"
);
assert.deepStrictEqual(plano.map((item) => item.vencimento), ["2026-12-20"]);
const planoParado = api.planoGeracaoDespesasFixas(
  [{ tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-06-20", descricao: "Internet", cancelado: false, recorrencia: "mensal" }],
  "2026-12"
);
assert.strictEqual(planoParado.length, 0);
const planoSemIntervalo = api.planoGeracaoDespesasFixas(
  [{ tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-11-20", descricao: "Internet", cancelado: false }],
  "2026-12"
);
assert.strictEqual(planoSemIntervalo.length, 0);
const planoSemanal = api.planoGeracaoDespesasFixas(
  [{ tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-12-03", descricao: "Semanal", cancelado: false, recorrencia: "semanal", serie_recorrencia_id: "s1" }],
  "2026-12"
);
assert.deepStrictEqual(planoSemanal.map((item) => item.vencimento), ["2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]);
const planoSemanalExistente = api.planoGeracaoDespesasFixas(
  [
    { tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-12-03", descricao: "Semanal", cancelado: false, recorrencia: "semanal", serie_recorrencia_id: "s1" },
    { tipo: "RECORRENTE", valor: 50, data_vencimento: "2026-12-10", descricao: "Semanal", cancelado: true, recorrencia: "semanal", serie_recorrencia_id: "s1" },
  ],
  "2026-12"
);
assert.deepStrictEqual(planoSemanalExistente.map((item) => item.vencimento), ["2026-12-17", "2026-12-24", "2026-12-31"]);
assert.strictEqual(api.proximoVencimentoRecorrente("2026-01-31", "mensal"), "2026-02-28");
assert.strictEqual(api.proximoVencimentoRecorrente("2026-01-15", "bimestral"), "2026-03-15");
assert.strictEqual(api.proximoVencimentoRecorrente("2026-01-15", "trimestral"), "2026-04-15");
assert.strictEqual(api.proximoVencimentoRecorrente("2026-01-15", "semestral"), "2026-07-15");
assert.strictEqual(api.proximoVencimentoRecorrente("2026-01-15", "anual"), "2027-01-15");
assert.strictEqual(api.proximoVencimentoRecorrente("2026-12-20", "quinzenal"), "2027-01-03");
assert.strictEqual(api.proximaDoVencimentoPagar({ valor: 10, valor_pago: 0, data_vencimento: "2027-01-20" }, "2026-12-31"), true);
assert.strictEqual(api.proximaDoVencimentoPagar({ valor: 10, valor_pago: 0, data_vencimento: "2027-02-01" }, "2026-12-31"), false);
assert.strictEqual(api.textoDataPagamento({}), "Data não registrada");
assert.strictEqual(api.textoDataPagamento({ data_pagamento: "2026-12-10" }), "10/12/2026");
const serieCompleta = [
  { tipo: "RECORRENTE", status: "PAGO", valor: 100, valor_pago: 100, data_vencimento: "2026-10-10", descricao: "Aluguel 106", recorrencia: "mensal" },
  { tipo: "RECORRENTE", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2026-11-10", descricao: "Aluguel 106", recorrencia: "mensal" },
  { tipo: "RECORRENTE", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2026-12-10", descricao: "Aluguel 106", recorrencia: "mensal" },
  { tipo: "RECORRENTE", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2027-01-10", descricao: "Aluguel 106", recorrencia: "mensal" },
];
assert.strictEqual(api.planoGeracaoDespesasFixas(serieCompleta, "2026-12").length, 0);
const serieInativa = [
  { tipo: "RECORRENTE", status: "PAGO", valor: 50, valor_pago: 50, data_vencimento: "2026-11-20", descricao: "Internet", recorrencia: "mensal", serie_recorrencia_id: "s2" },
];
assert.strictEqual(api.planoGeracaoDespesasFixas(serieInativa, "2026-12", [{ id: "s2", ativo: false, recorrencia: "mensal" }]).length, 0);
const serieExcluida = [
  { tipo: "RECORRENTE", status: "EM_ABERTO", valor: 50, valor_pago: 0, data_vencimento: "2026-11-20", descricao: "Internet", recorrencia: "mensal", serie_recorrencia_id: "s3" },
  { tipo: "RECORRENTE", status: "EM_ABERTO", valor: 50, valor_pago: 0, data_vencimento: "2026-12-20", descricao: "Internet", recorrencia: "mensal", serie_recorrencia_id: "s3", cancelado: true },
];
assert.strictEqual(api.planoGeracaoDespesasFixas(serieExcluida, "2026-12", [{ id: "s3", ativo: true, recorrencia: "mensal", dia_vencimento: 20, data_inicial: "2026-11-20" }]).length, 0);
assert.strictEqual(api.despesaBaixada({ status: "PAGO", valor: 10, valor_pago: 10 }), true);
assert.strictEqual(api.despesaBaixada({ status: "EM_ABERTO", valor: 10, valor_pago: 0 }), false);
assert.strictEqual(api.vencimentoNoDia("2026-02-10", 31), "2026-02-28");
assert.strictEqual(
  api.cadastroRecorrenteDuplicado(
    [{ id: "a", ativo: true, descricao: "Aluguel 119", fornecedor: "", recorrencia: "mensal" }],
    { descricao: " aluguel 119 ", fornecedor: null, recorrencia: "mensal", ativo: true },
    ""
  ),
  true
);
assert.strictEqual(
  api.cadastroRecorrenteDuplicado(
    [{ id: "a", ativo: false, descricao: "Tim", fornecedor: "", recorrencia: "mensal" }],
    { descricao: "Tim", fornecedor: "", recorrencia: "mensal", ativo: true },
    ""
  ),
  false
);
assert.strictEqual(api.valorRecorrenciaNoVencimento({ valor: 2200, valor_vigente_desde: "2027-01-10" }, { valor: 2100 }, "2026-12-10"), 2100);
assert.strictEqual(api.valorRecorrenciaNoVencimento({ valor: 2200, valor_vigente_desde: "2027-01-10" }, { valor: 2100 }, "2027-01-10"), 2200);
assert.strictEqual(
  api.dataEfeitoProximoLancamento(
    [
      { serie_recorrencia_id: "s1", data_vencimento: "2026-12-10", cancelado: false },
      { serie_recorrencia_id: "s1", data_vencimento: "2027-01-10", cancelado: false },
    ],
    "s1",
    "2026-12-31",
    "mensal",
    10
  ),
  "2027-01-10"
);
assert.strictEqual(api.lancamentoRecebeValorNovo({ status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2027-01-10" }, "2027-01-10", "2026-12-31"), true);
assert.strictEqual(api.lancamentoRecebeValorNovo({ status: "PAGO", valor: 100, valor_pago: 100, data_vencimento: "2027-01-10" }, "2027-01-10", "2026-12-31"), false);
assert.strictEqual(api.lancamentoRecebeValorNovo({ status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2026-12-10" }, "2026-12-01", "2026-12-31"), false);
assert.strictEqual(api.lancamentoFuturoEditavel({ status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2027-01-10" }, "2026-12-31"), true);
assert.strictEqual(api.lancamentoFuturoEditavel({ status: "PAGO", valor: 100, valor_pago: 100, data_vencimento: "2027-01-10" }, "2026-12-31"), false);
assert.strictEqual(
  api.proximoVencimentoCadastro(
    [
      { serie_recorrencia_id: "s1", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2026-12-10", cancelado: false },
      { serie_recorrencia_id: "s1", status: "EM_ABERTO", valor: 100, valor_pago: 0, data_vencimento: "2027-01-10", cancelado: false },
    ],
    { id: "s1", recorrencia: "mensal", dia_vencimento: 10 },
    "2026-12-31"
  ),
  "2027-01-10"
);

const patio = api.diariasAcumuladas(
  [{ status: "NO_PATIO", valor_diaria: 50, data_entrada: "2026-12-20T12:00:00" }],
  new Date("2026-12-22T12:00:00")
);
assert.ok(patio.total >= 100);

assert.strictEqual(api.normalizarPlaca(" pcd-7225 "), "pcd7225");
assert.strictEqual(api.placaCombinaBusca("PCD7225", "pcd-72"), true);
assert.strictEqual(api.placaCombinaBusca("QQJ9G76", "qqj 9g"), true);
assert.strictEqual(api.placaCombinaBusca("PCD7225", "ZZZ"), false);
assert.strictEqual(api.placaCombinaBusca("PCD7225", "P"), false);

const packed = api.packObservacoesForma("PIX", "Nota da despesa fictícia");
const unpacked = api.unpackObservacoesForma(packed);
assert.strictEqual(unpacked.forma, "PIX");
assert.strictEqual(unpacked.notas, "Nota da despesa fictícia");
assert.strictEqual(api.unpackObservacoesForma("somente texto").notas, "somente texto");
assert.strictEqual(api.ehLancamentoAvulso({ tipo: "UNICA", status: "EM_ABERTO" }), true);
assert.strictEqual(api.ehLancamentoAvulso({ tipo: "RECORRENTE", serie_recorrencia_id: "s1" }), false);
assert.strictEqual(api.lancamentoAvulsoEditavel({ tipo: "UNICA", status: "EM_ABERTO", valor: 10, valor_pago: 0 }), true);
assert.strictEqual(api.lancamentoAvulsoEditavel({ tipo: "UNICA", status: "PAGO", valor: 10, valor_pago: 10 }), false);

console.log("finance-estrutura-core.test: ok");
