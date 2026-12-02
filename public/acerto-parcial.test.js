const assert = require("assert");
const ap = require("./acerto-parcial.js");

const vehicle = {
  id: "v1",
  placa: "ABC1D23",
  status: "NO_PATIO",
  data_entrada: "2026-01-01T10:00:00",
  valor_diaria: 30,
};

const agora = new Date("2026-02-10T12:00:00");
const antes = ap.resumo(vehicle, [], agora, []);
assert.strictEqual(antes.diasTotal, 41);
assert.strictEqual(antes.bruto, 1230);
assert.strictEqual(antes.recebido, 0);
assert.strictEqual(antes.saldoAberto, 1230);
assert.strictEqual(antes.saldo, 1230);

function pagamento(id, valor, data) {
  return {
    id,
    valor,
    tipo_conta: "ENTRADA",
    data_movimento: data,
    descricao: `[[finmeta:${JSON.stringify({
      pagamento_parcial: true,
      vehicle_id: "v1",
      data_pagamento: data,
      aprovado_caixa: true,
      excluir_do_saldo: false,
    })}]]Pagamento parcial · ABC1D23`,
  };
}

const um = ap.resumo(vehicle, [], agora, [pagamento("c1", 400, "2026-02-01")]);
assert.strictEqual(um.diasTotal, 41);
assert.strictEqual(um.bruto, 1230);
assert.strictEqual(um.recebido, 400);
assert.strictEqual(um.saldoAberto, 830);
assert.strictEqual(um.itens.length, 1);
assert.strictEqual(um.itens[0].data, "2026-02-01");

const dois = ap.resumo(vehicle, [], agora, [pagamento("c1", 400, "2026-02-01"), pagamento("c2", 200, "2026-02-10")]);
assert.strictEqual(dois.recebido, 600);
assert.strictEqual(dois.saldo, 630);
assert.strictEqual(dois.itens.length, 2);
assert.strictEqual(dois.diasTotal, 41);

const diaSeguinte = ap.resumo(vehicle, [], new Date("2026-02-11T12:00:00"), [pagamento("c2", 200, "2026-02-10")]);
assert.strictEqual(diaSeguinte.diasTotal, 42);
assert.strictEqual(diaSeguinte.bruto, 1260);
assert.strictEqual(diaSeguinte.recebido, 200);
assert.strictEqual(diaSeguinte.saldo, 1060);

const outro = ap.resumo(vehicle, [], agora, [pagamento("c1", 400, "2026-02-01"), {
  id: "outro",
  valor: 999,
  tipo_conta: "ENTRADA",
  descricao: `[[finmeta:${JSON.stringify({ pagamento_parcial: true, vehicle_id: "v2", data_pagamento: "2026-02-01" })}]]`,
}]);
assert.strictEqual(outro.recebido, 400);

const caixaAtual = [pagamento("c1", 400, "2026-02-01")];
const vivo = ap.resumo(vehicle, [], new Date(), caixaAtual);
const ok = ap.validar(vehicle, { valor: 100, data: "2026-02-10" }, caixaAtual);
assert.strictEqual(ok.ok, true);
assert.strictEqual(ok.valor, 100);
assert.strictEqual(ok.saldo, vivo.saldo);

const acima = ap.validar(vehicle, { valor: vivo.saldo + 0.01, data: "2026-02-10" }, caixaAtual);
assert.strictEqual(acima.ok, false);

const zero = ap.validar(vehicle, { valor: 0, data: "2026-02-10" }, []);
assert.strictEqual(zero.ok, false);

const futuro = ap.validar(vehicle, { valor: 10, data: "2099-01-01" }, []);
assert.strictEqual(futuro.ok, false);

const removido = ap.validar({ ...vehicle, status: "REMOVIDO" }, { valor: 10, data: "2026-02-10" }, []);
assert.strictEqual(removido.ok, false);

const html = ap.fichaHtml(vehicle, [], [pagamento("c1", 400, "2026-02-01")]);
assert.ok(html.includes("Total acumulado das diárias"));
assert.ok(html.includes("Total recebido"));
assert.ok(html.includes("Saldo devedor"));
assert.ok(html.includes("01/02/2026"));

console.log("acerto-parcial: ok");
