/**
 * Situação financeira da caderneta.
 * Lê a cobrança já vinculada ao veículo (receivables). Não cria outra cobrança.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.cadernetaSituacao = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function cadernetaSituacaoFactory() {
  "use strict";

  const META_PREFIX = "[[finmeta:";
  const PAGOS = ["PAGO", "RECEBIDO", "BAIXADO", "QUITADO"];
  const MESES = [
    "JANEIRO",
    "FEVEREIRO",
    "MARÇO",
    "ABRIL",
    "MAIO",
    "JUNHO",
    "JULHO",
    "AGOSTO",
    "SETEMBRO",
    "OUTUBRO",
    "NOVEMBRO",
    "DEZEMBRO",
  ];

  function round(n) {
    const v = Number(n || 0);
    if (!Number.isFinite(v)) return 0;
    return Math.round(v * 100) / 100;
  }

  function ymd(value) {
    const s = String(value || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  function hoje(now) {
    const d = now instanceof Date ? now : new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  function metaDe(r) {
    if (r && r.meta && typeof r.meta === "object" && !Array.isArray(r.meta)) return r.meta;
    const raw = String(r?.observacoes || r?.responsavel_pagamento || "");
    if (!raw.startsWith(META_PREFIX)) return {};
    const end = raw.indexOf("]]");
    if (end < 0) return {};
    try {
      return JSON.parse(raw.slice(META_PREFIX.length, end)) || {};
    } catch (_e) {
      return {};
    }
  }

  function statusDe(r) {
    return String(r?.status || "").trim().toUpperCase();
  }

  function valorFaturado(r) {
    const meta = metaDe(r);
    const gravado = Number(meta.valor_faturado);
    if (Number.isFinite(gravado) && gravado > 0) return round(gravado);
    const coluna = Number(r?.valor_faturado);
    if (Number.isFinite(coluna) && coluna > 0) return round(coluna);
    return round(r?.valor);
  }

  function valorDesconto(r) {
    const meta = metaDe(r);
    const metaDesc = Number(meta.valor_desconto);
    const coluna = Number(r?.valor_desconto);
    if (Number.isFinite(metaDesc) && metaDesc > 0) return round(metaDesc);
    if (Number.isFinite(coluna) && coluna > 0) return round(coluna);
    return 0;
  }

  function valorRecebido(r) {
    const meta = metaDe(r);
    const daMeta = meta.valor_recebido != null && meta.valor_recebido !== "" ? round(meta.valor_recebido) : null;
    const daColuna = r && r.valor_recebido != null && r.valor_recebido !== "" ? round(r.valor_recebido) : null;
    if (daMeta != null || daColuna != null) {
      const valor = Math.max(daMeta || 0, daColuna || 0);
      if (valor > 0 || !PAGOS.includes(statusDe(r))) return valor;
    }
    if (PAGOS.includes(statusDe(r))) return valorFaturado(r);
    return 0;
  }

  function saldo(r) {
    if (r && r.cancelado) return 0;
    return round(Math.max(0, valorFaturado(r) - valorDesconto(r) - valorRecebido(r)));
  }

  function vencimento(r) {
    const meta = metaDe(r);
    return ymd(meta.vencimento) || ymd(r?.previsao_pagamento) || ymd(r?.data_vencimento) || ymd(r?.period_end) || ymd(r?.created_at);
  }

  function origem(r) {
    const meta = metaDe(r);
    return (
      ymd(meta.data_origem) ||
      ymd(r?.data_origem) ||
      ymd(r?.period_start) ||
      ymd(r?.faturado_em) ||
      ymd(r?.created_at)
    );
  }

  function situacao(r, agora) {
    const restante = saldo(r);
    const recebido = valorRecebido(r);
    const due = vencimento(r);
    const dia = hoje(agora);
    if (r && r.cancelado) return "Cancelado";
    if (restante <= 0.009) return "Recebido";
    if (due && dia && due < dia) return "Atrasado";
    if (recebido > 0.009) return "Parcialmente recebido";
    return "Em aberto";
  }

  function aplicar(r, mov) {
    const faturado = valorFaturado(r);
    const desconto = round(valorDesconto(r) + Number(mov?.desconto || 0));
    const recebido = round(valorRecebido(r) + Number(mov?.valor || 0));
    const restante = round(Math.max(0, faturado - desconto - recebido));
    return {
      faturado,
      desconto,
      recebido,
      saldo: restante,
      status: restante <= 0.009 ? "PAGO" : "EM_ABERTO",
    };
  }

  function resumo(lista, agora) {
    let aberto = 0;
    let aVencer = 0;
    let vencidos = 0;
    let recebidos = 0;
    (lista || []).forEach((r) => {
      const restante = saldo(r);
      const recebido = valorRecebido(r);
      const due = vencimento(r);
      const dia = hoje(agora);
      recebidos = round(recebidos + recebido);
      if (restante <= 0.009) return;
      aberto = round(aberto + restante);
      if (due && dia && due < dia) vencidos = round(vencidos + restante);
      else aVencer = round(aVencer + restante);
    });
    return { aberto, aVencer, vencidos, recebidos, recebido: recebidos, vencido: vencidos };
  }

  function rotuloMes(data) {
    const dia = ymd(data);
    if (!dia) return "SEM DATA DE ORIGEM";
    const mes = Number(dia.slice(5, 7));
    const nome = MESES[mes - 1];
    if (!nome) return "SEM DATA DE ORIGEM";
    return `${nome} DE ${dia.slice(0, 4)}`;
  }

  function gruposMensais(itens) {
    const lista = (Array.isArray(itens) ? itens : []).map((item, index) => ({
      item,
      index,
      origem: origem(item),
    }));
    lista.sort((a, b) => {
      if (!a.origem && !b.origem) return a.index - b.index;
      if (!a.origem) return 1;
      if (!b.origem) return -1;
      if (a.origem !== b.origem) return a.origem < b.origem ? -1 : 1;
      return a.index - b.index;
    });
    const grupos = [];
    let atual = null;
    for (const row of lista) {
      const chave = row.origem ? row.origem.slice(0, 7) : "";
      if (!atual || atual.chave !== chave) {
        atual = { chave, rotulo: rotuloMes(row.origem), itens: [] };
        grupos.push(atual);
      }
      atual.itens.push(row.item);
    }
    return grupos;
  }

  function doVeiculo(lista, vehicleId) {
    const id = String(vehicleId || "");
    if (!id) return [];
    return (lista || []).filter((r) => String(r?.vehicle_id || "") === id);
  }

  function saldoVeiculo(lista) {
    return round((lista || []).reduce((s, r) => s + saldo(r), 0));
  }

  return {
    round,
    ymd,
    hoje,
    metaDe,
    valorFaturado,
    valorDesconto,
    valorRecebido,
    saldo,
    vencimento,
    origem,
    situacao,
    aplicar,
    resumo,
    rotuloMes,
    gruposMensais,
    doVeiculo,
    saldoVeiculo,
  };
});
