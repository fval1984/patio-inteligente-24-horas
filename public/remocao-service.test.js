/**
 * Regras do módulo Remoção. Executar: node public/remocao-service.test.js
 */
const assert = require("assert");
const svc = require("./remocao-service.js");

const prestador = { role: "PRESTADOR_REMOCAO", userId: "prestador-1", nome: "guincho.norte" };
const outro = { role: "PRESTADOR_REMOCAO", userId: "prestador-2", nome: "outro" };
const adm = { role: "ADM", userId: "adm-1", nome: "principal" };
const CNPJ = "11.222.333/0001-81";

function servico(extra) {
  return Object.assign(
    {
      id: "s1",
      prestador_user_id: "prestador-1",
      data_servico: "2026-11-02",
      placa: "ABC1D23",
      marca_modelo: "Fiat Uno",
      contratante: "Financeira Sul",
      origem: "Recife",
      destino: "Olinda",
      valor: 350,
      observacoes: "",
      status: svc.STATUS.AGUARDANDO_ACEITE,
    },
    extra || {}
  );
}

function emitente(extra) {
  return Object.assign({ cnpj: CNPJ, razao_social: "Guincho Norte Ltda" }, extra || {});
}

assert.strictEqual(svc.validateServico(servico()).ok, true, "serviço válido");
assert.strictEqual(svc.validateServico(servico({ valor: 0 })).ok, false, "valor zero");
assert.strictEqual(svc.validateServico(servico({ placa: "ABC" })).ok, false, "placa curta");
assert.strictEqual(svc.validateServico(servico({ contratante: "  " })).ok, false, "contratante");

assert.strictEqual(svc.canEdit(prestador, servico()), true, "edita aguardando");
assert.strictEqual(svc.canEdit(prestador, servico({ status: svc.STATUS.DEVOLVIDO_CORRECAO })), true, "edita devolvido");
assert.strictEqual(svc.canEdit(prestador, servico({ status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL })), false, "aprovado bloqueado");
assert.strictEqual(svc.canEdit(adm, servico()), false, "principal não edita no lugar do prestador");
assert.strictEqual(svc.canEdit(outro, servico()), false, "outro prestador não edita");

assert.strictEqual(svc.canAccept(adm, servico()), true, "principal aceita");
assert.strictEqual(svc.canAccept(prestador, servico()), false, "prestador não aceita");
const aceite = svc.aceitePatch(adm, "2026-11-03T15:04:00.000Z");
assert.strictEqual(aceite.ok, true);
assert.strictEqual(aceite.patch.status, svc.STATUS.APROVADO_AGUARDANDO_FISCAL);
assert.strictEqual(aceite.patch.aceite_em, "2026-11-03T15:04:00.000Z");
assert.strictEqual(aceite.patch.aceite_user_id, "adm-1");
assert.strictEqual(aceite.patch.aceite_nome, "principal");
assert.strictEqual(svc.aceitePatch(prestador, "2026-11-03T15:04:00.000Z").ok, false);

const devolvido = svc.devolucaoPatch(adm, "Placa trocada", "2026-11-03T16:00:00.000Z");
assert.strictEqual(devolvido.ok, true);
assert.strictEqual(devolvido.patch.status, svc.STATUS.DEVOLVIDO_CORRECAO);
assert.strictEqual(svc.devolucaoPatch(adm, "ok").ok, false, "motivo curto");
assert.strictEqual(svc.resubmitStatus(servico({ status: svc.STATUS.DEVOLVIDO_CORRECAO })), svc.STATUS.AGUARDANDO_ACEITE);

const aprovado = servico({ status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL });
assert.strictEqual(svc.canReopen(adm, aprovado, null), true, "reabre aprovado sem documento");
assert.strictEqual(svc.canReopen(prestador, aprovado, null), false);
assert.strictEqual(svc.canReopen(adm, servico({ status: svc.STATUS.DOCUMENTO_EMITIDO }), { status: "EMITIDO" }), false, "impedimento fiscal");
assert.strictEqual(
  svc.canReopen(adm, servico({ status: svc.STATUS.DOCUMENTO_CANCELADO }), { status: "CANCELADO" }),
  true,
  "reabre depois do cancelamento"
);

assert.strictEqual(svc.canEmit(prestador, aprovado), true);
assert.strictEqual(svc.canEmit(prestador, servico()), false, "sem aceite não emite");
assert.strictEqual(svc.canEmit(adm, aprovado), true);
assert.strictEqual(svc.canCancel(prestador, servico({ status: svc.STATUS.DOCUMENTO_EMITIDO }), { status: "EMITIDO" }), true);
assert.strictEqual(svc.canCancel(prestador, aprovado, null), false);

const conjunto = [
  aprovado,
  servico({ id: "s2", placa: "DEF2E34", valor: 150, status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL }),
];
assert.strictEqual(svc.eligibleForJoint(prestador, conjunto).ok, true, "mesma contratante");
assert.strictEqual(
  svc.eligibleForJoint(prestador, [conjunto[0], servico({ id: "s3", contratante: "Outra", status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL })]).ok,
  false,
  "contratantes diferentes"
);
assert.strictEqual(
  svc.eligibleForJoint(prestador, [conjunto[0], servico({ id: "s4", prestador_user_id: "prestador-2", status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL })]).ok,
  false,
  "prestadores diferentes"
);

const bloqueado = svc.validateEmitente({ cnpj: "57.936.119/0001-98", razao_social: "Prestador Teste" });
assert.strictEqual(bloqueado.ok, false, "CNPJ da empresa bloqueado");
assert.strictEqual(svc.validateEmitente({ cnpj: "17.402.374/0001-36", razao_social: "Prestador Teste" }).ok, false);
assert.strictEqual(svc.validateEmitente(emitente()).ok, true);

const snap = svc.buildSnapshot({
  actor: prestador,
  tipo: "NFSE",
  numero: "000001",
  serie: "1",
  emitidoEm: "2026-11-04T12:00:00.000Z",
  emitidoNome: "guincho.norte",
  emitente: emitente({ pix: "11222333000181" }),
  servicos: conjunto,
});
assert.strictEqual(snap.ok, true, snap.error || "snapshot");
assert.strictEqual(snap.snapshot.valorTotal, 500);
assert.ok(snap.snapshot.texto.indexOf("11.222.333/0001-81") >= 0, "CNPJ do prestador");
assert.strictEqual(svc.documentoUsaCnpjEmpresa(snap.snapshot.texto), false);
assert.ok(snap.snapshot.texto.indexOf("57.936.119/0001-98") < 0);
assert.ok(snap.snapshot.texto.indexOf("17.402.374/0001-36") < 0);
assert.ok(!/ampliguard/i.test(snap.snapshot.texto), "texto sem a marca da empresa");
const html = svc.renderDocumentoHtml(snap.snapshot, {});
assert.ok(html.indexOf("11.222.333/0001-81") >= 0);
assert.strictEqual(svc.documentoUsaCnpjEmpresa(html), false);
assert.strictEqual(
  svc.buildSnapshot({
    actor: prestador,
    tipo: "CUPOM",
    numero: "1",
    emitente: { cnpj: "57.936.119/0001-98", razao_social: "Guincho Norte Ltda" },
    servicos: [aprovado],
  }).ok,
  false
);

const lista = [
  servico({ id: "a", data_servico: "2026-11-01", valor: 100, status: svc.STATUS.AGUARDANDO_ACEITE }),
  servico({ id: "b", data_servico: "2026-11-10", placa: "ZZZ9Z99", contratante: "Banco Norte", valor: 40, prestador_user_id: "prestador-2" }),
  servico({ id: "c", data_servico: "2026-11-20", valor: 10, status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL }),
];
const filtrada = svc.filterServicos(lista, { de: "2026-11-05", ate: "2026-11-30", status: svc.STATUS.APROVADO_AGUARDANDO_FISCAL });
assert.deepStrictEqual(filtrada.map((r) => r.id), ["c"]);
const porPlaca = svc.filterServicos(lista, { placa: "zzz-9z99", prestadorId: "prestador-2" });
assert.deepStrictEqual(porPlaca.map((r) => r.id), ["b"]);
const resumo = svc.summarize(filtrada);
assert.strictEqual(resumo.quantidade, 1);
assert.strictEqual(resumo.valorTotal, 10);
const tudo = svc.summarize(lista);
assert.strictEqual(tudo.quantidade, 3);
assert.strictEqual(tudo.valorTotal, 150);
assert.notStrictEqual(resumo.valorTotal, tudo.valorTotal, "total acompanha só o filtro");

const rostan = {
  user_id: "prestador-1",
  favorecido: "Rostan Alexsandro de Albuquerque",
  documento_rotulo: "CNPJ",
  documento: "17.402.374/0001-36",
  banco: "Banco do Brasil (001)",
  agencia: "5740-1",
  conta: "44.928-8",
  pix_rotulo: "PIX (CPF)",
  pix: "031.996.354-31",
};
const descricao = svc.descricaoServico(servico({ valor: 1680.5, data_servico: "2026-11-02" }), rostan);
assert.strictEqual(descricao.ok, true, descricao.error || "descrição");
assert.strictEqual(
  descricao.texto,
  [
    "Serviço de transporte de veículo automotor por reboque (guincho).",
    "",
    "Veículo: Fiat Uno",
    "Placa: ABC1D23",
    "Data: 02/11/2026",
    "Origem: Recife",
    "Destino: Olinda",
    "Valor total: R$ 1.680,50.",
    "",
    "Dados para pagamento:",
    "Rostan Alexsandro de Albuquerque",
    "CNPJ: 17.402.374/0001-36",
    "Banco do Brasil (001)",
    "Agência: 5740-1",
    "Conta Corrente: 44.928-8",
    "PIX (CPF): 031.996.354-31.",
  ].join("\n")
);
assert.strictEqual(svc.descricaoServico(servico({ prestador_user_id: "prestador-2" }), rostan).ok, false, "não usa pagamento de outro prestador");
assert.strictEqual(svc.descricaoServico(servico(), null).ok, false, "sem cadastro não gera");
assert.strictEqual(svc.cadastroDoPrestador(rostan, "prestador-2"), null);
assert.strictEqual(svc.validatePagamento(rostan).ok, true);
assert.strictEqual(svc.validatePagamento({ favorecido: "Outro" }).ok, false);
assert.ok(snap.snapshot.texto.indexOf("17.402.374/0001-36") < 0, "descrição não altera o texto fiscal");
assert.strictEqual(
  svc.descricaoNotaFiscal({
    veiculo: "Fiat Uno",
    placa: "abc1d23",
    data: "02/11/2026",
    origem: "Recife",
    destino: "Olinda",
    valor: "1680,5",
  }),
  "Serviço de transporte de veículo automotor por reboque (guincho). Veículo: Fiat Uno. Placa: ABC1D23. Data: 02/11/2026. Origem: Recife. Destino: Olinda. Valor total: R$ 1.680,50. Dados para pagamento: Rostan Alexsandro de Albuquerque. CNPJ: 17.402.374/0001-36. Banco do Brasil (001). Agência: 5740-1. Conta Corrente: 44.928-8. PIX (CPF): 031.996.354-31."
);
assert.strictEqual(
  svc.descricaoNotaFiscal({}),
  "Serviço de transporte de veículo automotor por reboque (guincho). Veículo: [VEÍCULO]. Placa: [PLACA]. Data: [DATA]. Origem: [ORIGEM]. Destino: [DESTINO]. Valor total: R$ [VALOR]. Dados para pagamento: Rostan Alexsandro de Albuquerque. CNPJ: 17.402.374/0001-36. Banco do Brasil (001). Agência: 5740-1. Conta Corrente: 44.928-8. PIX (CPF): 031.996.354-31."
);
assert.strictEqual(svc.descricaoNotaFiscal({ veiculo: "Gol" }).indexOf("Veículo: Gol.") >= 0, true);
assert.strictEqual(svc.descricaoNotaFiscal({ veiculo: "Gol" }).indexOf("[PLACA]") >= 0, true);
assert.strictEqual(svc.mascaraDataLivre("02112026"), "02/11/2026");
assert.strictEqual(svc.descricaoServico(servico({ valor: 1680.5 }), rostan).texto.indexOf("\n") >= 0, true, "a descrição da remoção cadastrada permanece em linhas");

const impacto = svc.impactosFinanceiros();
assert.strictEqual(impacto.entradas, false);
assert.strictEqual(impacto.saidas, false);
assert.strictEqual(impacto.caixa, false);
assert.strictEqual(impacto.faturamento, false);
assert.strictEqual(impacto.dashboard, false);
assert.strictEqual(impacto.relatorios, false);

console.log("remocao-service.test.js ok");
