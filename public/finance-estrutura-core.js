/**
 * Regras do Financeiro reestruturado.
 * Não grava no banco. Usa os lançamentos já existentes.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.financeEstruturaCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function financeEstruturaCoreFactory() {
  "use strict";

  const ABAS = [
    ["visao", "Visão geral"],
    ["receber", "Contas a receber"],
    ["pagar", "Contas a pagar"],
    ["caixa", "Caixa e bancos"],
    ["caderneta", "Caderneta"],
    ["conciliacao", "Conciliação bancária"],
    ["relatorios", "Relatórios"],
    ["config", "Configurações financeiras"],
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

  function hojeLocal(now) {
    const d = now instanceof Date ? now : new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  function addDays(ymdStr, days) {
    const [y, m, d] = String(ymdStr).split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    return hojeLocal(dt);
  }

  function periodo(chave, custom, now) {
    const hoje = hojeLocal(now);
    const [y, m] = hoje.split("-").map(Number);
    if (chave === "hoje") return { de: hoje, ate: hoje };
    if (chave === "ontem") {
      const ontem = addDays(hoje, -1);
      return { de: ontem, ate: ontem };
    }
    if (chave === "semana") {
      const dt = now instanceof Date ? now : new Date();
      const dia = dt.getDay();
      const recuo = dia === 0 ? 6 : dia - 1;
      return { de: addDays(hoje, -recuo), ate: hoje };
    }
    if (chave === "mes") {
      const mm = String(m).padStart(2, "0");
      return { de: `${y}-${mm}-01`, ate: hoje };
    }
    if (chave === "mes_anterior") {
      const prev = new Date(y, m - 2, 1);
      const fim = new Date(y, m - 1, 0);
      return { de: hojeLocal(prev), ate: hojeLocal(fim) };
    }
    if (chave === "ano") return { de: `${y}-01-01`, ate: hoje };
    if (chave === "personalizado") {
      return { de: ymd(custom && custom.de) || hoje, ate: ymd(custom && custom.ate) || hoje };
    }
    return { de: `${y}-${String(m).padStart(2, "0")}-01`, ate: hoje };
  }

  function dentro(data, faixa) {
    const dia = ymd(data);
    if (!dia || !faixa) return false;
    return dia >= faixa.de && dia <= faixa.ate;
  }

  function money(value) {
    return round(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
  }

  function dataBr(value) {
    const dia = ymd(value);
    if (!dia) return "—";
    const [y, m, d] = dia.split("-");
    return `${d}/${m}/${y}`;
  }

  function textoLimpo(raw) {
    const s = String(raw || "");
    if (!s.startsWith("[[finmeta:")) return s;
    const end = s.indexOf("]]");
    return end >= 0 ? s.slice(end + 2).trim() : s;
  }

  function situacaoReceber(r, apiSit, now) {
    if (r && r.cancelado) return "Cancelado";
    const sit = apiSit && typeof apiSit.situacao === "function" ? apiSit.situacao(r, now) : "";
    if (sit === "Recebido") return "Recebido";
    if (sit === "Parcialmente recebido") return "Parcialmente pago";
    if (sit === "Atrasado") return "Vencido";
    if (sit === "Cancelado") return "Cancelado";
    return "A vencer";
  }

  function situacaoPagar(p, now) {
    if (p && p.cancelado) return "Cancelado";
    const valor = round(p && p.valor);
    const pago = valorPago(p);
    const saldo = round(Math.max(0, valor - pago));
    if (saldo <= 0.009) return "Pago";
    const due = ymd(p && p.data_vencimento);
    const dia = hojeLocal(now);
    if (pago > 0.009) return due && due < dia ? "Vencido" : "Parcialmente pago";
    if (due && due < dia) return "Vencido";
    return "A vencer";
  }

  function valorPago(p) {
    const pago = round(p && p.valor_pago);
    if (pago > 0) return pago;
    if (String((p && p.status) || "").toUpperCase() === "PAGO") return round(p && p.valor);
    return 0;
  }

  function saldoPagar(p) {
    if (p && p.cancelado) return 0;
    return round(Math.max(0, round(p && p.valor) - valorPago(p)));
  }

  function movimentoRealizado(m) {
    if (!m) return false;
    if (m.excluir_do_saldo === true) return false;
    if (m.aprovado_caixa === false) return false;
    return Number(m.valor || 0) > 0;
  }

  function ehEntrada(m) {
    const t = String((m && m.tipo_conta) || "").toUpperCase();
    return t === "RECEBER" || t === "ENTRADA";
  }

  function ehTransferencia(m) {
    return !!(m && m.transferencia_id);
  }

  function saldoConta(movimentos, contaId, ate) {
    let saldo = 0;
    (movimentos || []).forEach((m) => {
      if (!movimentoRealizado(m)) return;
      if (contaId && String(m.conta_financeira_id || "") !== String(contaId)) return;
      if (!contaId && m.conta_financeira_id) return;
      if (ate && ymd(m.data_movimento) > ate) return;
      saldo = round(saldo + (ehEntrada(m) ? Number(m.valor) : -Number(m.valor)));
    });
    return saldo;
  }

  function resumoCaixa(movimentos, contaId, faixa) {
    let anterior = 0;
    let entradas = 0;
    let saidas = 0;
    (movimentos || []).forEach((m) => {
      if (!movimentoRealizado(m)) return;
      if (contaId === "__sem__") {
        if (m.conta_financeira_id) return;
      } else if (contaId && String(m.conta_financeira_id || "") !== String(contaId)) {
        return;
      }
      const dia = ymd(m.data_movimento);
      const valor = Number(m.valor || 0);
      if (faixa && dia && dia < faixa.de) {
        anterior = round(anterior + (ehEntrada(m) ? valor : -valor));
        return;
      }
      if (faixa && dia && dia > faixa.ate) return;
      if (ehEntrada(m)) entradas = round(entradas + valor);
      else saidas = round(saidas + valor);
    });
    return { anterior, entradas, saidas, atual: round(anterior + entradas - saidas) };
  }

  function diariasAcumuladas(vehicles, now) {
    const fim = now instanceof Date ? now : new Date();
    let total = 0;
    let qtd = 0;
    (vehicles || []).forEach((v) => {
      if (String(v.status || "") !== "NO_PATIO") return;
      const diaria = Number(v.valor_diaria || 0);
      if (!v.data_entrada || !(diaria > 0)) return;
      const start = new Date(v.data_entrada);
      const days = Math.max(1, Math.ceil((fim - start) / 86400000));
      total = round(total + days * diaria);
      qtd += 1;
    });
    return { total, qtd };
  }

  function distribuir(valor, debitos) {
    let resto = round(valor);
    const partes = [];
    const ordenados = (debitos || []).slice().sort((a, b) => String(a.vencimento || "").localeCompare(String(b.vencimento || "")));
    ordenados.forEach((item) => {
      if (resto <= 0) return;
      const usa = round(Math.min(resto, Number(item.saldo || 0)));
      if (usa > 0) {
        partes.push({ id: item.id, valor: usa });
        resto = round(resto - usa);
      }
    });
    return { partes, sobra: resto };
  }

  function parseOfx(texto) {
    const src = String(texto || "");
    const blocos = src.split(/<STMTTRN>/i).slice(1);
    return blocos.map((bloco, idx) => {
      const pegar = (tag) => {
        const m = bloco.match(new RegExp("<" + tag + ">([^<\\r\\n]+)", "i"));
        return m ? m[1].trim() : "";
      };
      const valor = Number(String(pegar("TRNAMT")).replace(",", "."));
      const dt = pegar("DTPOSTED").replace(/\D/g, "").slice(0, 8);
      const data = dt.length === 8 ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}` : "";
      return {
        fitid: pegar("FITID") || `ofx-${idx}-${data}-${valor}`,
        data,
        descricao: pegar("MEMO") || pegar("NAME") || "Movimento OFX",
        valor: round(Math.abs(valor)),
        tipo: valor < 0 ? "SAIDA" : "ENTRADA",
      };
    }).filter((item) => item.valor > 0);
  }

  function parseCsv(texto) {
    const linhas = String(texto || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    if (linhas.length < 2) return [];
    const sep = linhas[0].includes(";") ? ";" : ",";
    const cab = linhas[0].split(sep).map((c) => c.trim().toLowerCase());
    const idx = (nomes) => cab.findIndex((c) => nomes.some((n) => c.includes(n)));
    const iData = idx(["data", "date"]);
    const iDesc = idx(["descr", "histor", "memo", "lançamento", "lancamento"]);
    const iValor = idx(["valor", "amount", "value"]);
    const iTipo = idx(["tipo", "type"]);
    return linhas.slice(1).map((linha, n) => {
      const cols = linha.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
      const bruto = String(cols[iValor] || "0").replace(/\./g, "").replace(",", ".");
      const num = Number(bruto);
      const dataRaw = String(cols[iData] || "");
      let data = ymd(dataRaw);
      const br = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (br) data = `${br[3]}-${br[2]}-${br[1]}`;
      const tipoTxt = String(cols[iTipo] || "").toUpperCase();
      const tipo = tipoTxt.includes("SAI") || tipoTxt.includes("DEB") || num < 0 ? "SAIDA" : "ENTRADA";
      return {
        fitid: `csv-${n}-${data}-${num}`,
        data,
        descricao: cols[iDesc] || "Movimento CSV",
        valor: round(Math.abs(num)),
        tipo,
      };
    }).filter((item) => item.valor > 0 && item.data);
  }

  function sugerir(linha, movimentos) {
    const candidatos = (movimentos || []).filter((m) => movimentoRealizado(m) && !m.conciliado && !m.estornado);
    let melhor = null;
    let nota = 0;
    candidatos.forEach((m) => {
      let pontos = 0;
      if (round(m.valor) === round(linha.valor)) pontos += 5;
      const diaM = ymd(m.data_movimento);
      if (diaM && linha.data) {
        const diff = Math.abs((new Date(diaM) - new Date(linha.data)) / 86400000);
        if (diff === 0) pontos += 3;
        else if (diff <= 3) pontos += 1;
      }
      const desc = textoLimpo(m.descricao).toLowerCase();
      const alvo = String(linha.descricao || "").toLowerCase();
      if (desc && alvo && (desc.includes(alvo.slice(0, 8)) || alvo.includes(desc.slice(0, 8)))) pontos += 2;
      const entrada = ehEntrada(m);
      if ((linha.tipo === "ENTRADA") === entrada) pontos += 1;
      if (pontos > nota) {
        nota = pontos;
        melhor = m;
      }
    });
    if (!melhor || nota < 6) return null;
    return { movimento: melhor, nota };
  }

  function mapearAba(view) {
    const v = String(view || "");
    const mapa = {
      dashboard: "visao",
      visao: "visao",
      visao_geral: "visao",
      receber: "receber",
      entradas: "receber",
      cobrancas: "receber",
      aguardando: "receber",
      pagar: "pagar",
      saidas: "pagar",
      recorrentes: "pagar",
      caixa: "caixa",
      caderneta: "caderneta",
      conciliacao: "conciliacao",
      relatorios: "relatorios",
      config: "config",
      configuracoes: "config",
      cadastros: "config",
    };
    return mapa[v] || "";
  }

  return {
    ABAS,
    round,
    ymd,
    hojeLocal,
    periodo,
    dentro,
    money,
    dataBr,
    textoLimpo,
    situacaoReceber,
    situacaoPagar,
    valorPago,
    saldoPagar,
    movimentoRealizado,
    ehEntrada,
    ehTransferencia,
    saldoConta,
    resumoCaixa,
    diariasAcumuladas,
    distribuir,
    parseOfx,
    parseCsv,
    sugerir,
    mapearAba,
  };
});
