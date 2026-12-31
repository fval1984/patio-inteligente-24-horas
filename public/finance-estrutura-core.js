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
    ["receber", "Contas a receber"],
    ["pagar", "Contas a pagar"],
    ["caixa", "Caixa"],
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

  const FORMAS_PAGAMENTO = ["PIX", "Dinheiro", "Transferência", "Boleto", "Cartão Débito", "Cartão Crédito", "Cheque"];

  function unpackObservacoesForma(raw) {
    const s = String(raw || "");
    if (!s.startsWith("[[finmeta:")) return { forma: "", notas: s, meta: {} };
    const end = s.indexOf("]]");
    if (end < 0) return { forma: "", notas: s, meta: {} };
    let meta = {};
    try {
      meta = JSON.parse(s.slice(10, end)) || {};
    } catch (e) {
      meta = {};
    }
    return { forma: String(meta.forma_pagamento || ""), notas: s.slice(end + 2).trim(), meta };
  }

  function packObservacoesForma(forma, notas, metaAnterior) {
    const meta = Object.assign({}, metaAnterior || {}, {
      forma_pagamento: String(forma || "").trim() || null,
      lancamento_manual: true,
    });
    const texto = String(notas || "").trim();
    return ("[[finmeta:" + JSON.stringify(meta) + "]]" + (texto ? " " + texto : "")).trim();
  }

  function ehLancamentoAvulso(p) {
    if (!p || p.cancelado) return false;
    if (ehDespesaFixa(p) || p.serie_recorrencia_id) return false;
    const tipo = String(p.tipo || "UNICA").toUpperCase();
    return tipo === "UNICA" || tipo === "";
  }

  function lancamentoAvulsoEditavel(p) {
    return ehLancamentoAvulso(p) && !despesaBaixada(p);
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

  function ehDespesaFixa(p) {
    if (!p) return false;
    if (String(p.tipo || "").toUpperCase() === "RECORRENTE") return true;
    return /"modo"\s*:\s*"RECORRENTE"/i.test(String(p.descricao || ""));
  }

  function competenciaDespesa(p) {
    const due = ymd(p && p.data_vencimento);
    return due ? due.slice(0, 7) : "";
  }

  function mesAtualLocal(now) {
    return hojeLocal(now).slice(0, 7);
  }

  function proximoMesYm(ym) {
    const [y, m] = String(ym || "").split("-").map(Number);
    if (!y || !m) return "";
    const d = new Date(y, m, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function vencimentoNoMes(modelo, ym) {
    const day = Number(String((modelo && modelo.data_vencimento) || "").slice(8, 10) || 10);
    const [y, m] = String(ym || "").split("-").map(Number);
    if (!y || !m) return "";
    const last = new Date(y, m, 0).getDate();
    const d = Math.min(Math.max(1, day || 10), last);
    return `${ym}-${String(d).padStart(2, "0")}`;
  }

  const RECORRENCIAS = ["semanal", "quinzenal", "mensal", "bimestral", "trimestral", "semestral", "anual"];

  function recorrenciaDespesa(p) {
    const coluna = String((p && p.recorrencia) || "")
      .trim()
      .toLowerCase();
    if (RECORRENCIAS.indexOf(coluna) >= 0) return coluna;
    const meta = String((p && p.descricao) || "").match(/"recorrencia"\s*:\s*"([^"]+)"/i);
    const intervalo = meta ? String(meta[1] || "").trim().toLowerCase() : "";
    return RECORRENCIAS.indexOf(intervalo) >= 0 ? intervalo : "";
  }

  function somarMesesYmd(valor, meses) {
    const dia = ymd(valor);
    if (!dia) return "";
    const [y, m, d] = dia.split("-").map(Number);
    const base = new Date(y, m - 1 + meses, 1);
    const ultimo = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const escolhido = Math.min(d, ultimo);
    return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(escolhido).padStart(2, "0")}`;
  }

  function proximoVencimentoRecorrente(valor, recorrencia) {
    const dia = ymd(valor);
    const intervalo = String(recorrencia || "").toLowerCase();
    if (!dia) return "";
    if (intervalo === "semanal") return addDays(dia, 7);
    if (intervalo === "quinzenal") return addDays(dia, 14);
    const meses = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }[intervalo];
    return meses ? somarMesesYmd(dia, meses) : "";
  }

  function proximaDoVencimentoPagar(p, hoje) {
    if (!p || p.cancelado || saldoPagar(p) <= 0.009) return false;
    const due = ymd(p.data_vencimento);
    const dia = hoje || hojeLocal();
    if (!due || due < dia) return false;
    return due <= addDays(dia, 30);
  }

  function textoDataPagamento(p) {
    const dia = ymd(p && p.data_pagamento);
    return dia ? dataBr(dia) : "Data não registrada";
  }

  function configDaSerie(configs, modelo) {
    return configRecorrencia(configs, modelo);
  }

  function despesaBaixada(p) {
    if (!p) return false;
    if (String(p.status || "").toUpperCase() === "PAGO") return true;
    if (valorPago(p) > 0.009) return true;
    return !!ymd(p.data_pagamento);
  }

  function chaveSerieDespesaFixa(p) {
    if (p && p.serie_recorrencia_id) return "serie|" + String(p.serie_recorrencia_id);
    const desc = textoLimpo(p && p.descricao)
      .trim()
      .toLowerCase();
    const forn = String((p && p.fornecedor) || "")
      .trim()
      .toLowerCase();
    const valor = round(p && p.valor).toFixed(2);
    const dia = String((p && p.data_vencimento) || "").slice(8, 10);
    return [desc, forn, valor, dia].join("|");
  }

  function despesaFixaFutura(p, ym) {
    if (!ehDespesaFixa(p)) return false;
    const mes = competenciaDespesa(p);
    const atual = ym || mesAtualLocal();
    return !!(mes && atual && mes > atual);
  }

  function despesaVisivelContasPagar(p, ym) {
    if (!p || p.cancelado) return false;
    if (saldoPagar(p) <= 0.009) return false;
    return !despesaFixaFutura(p, ym);
  }

  function indicadoresContasPagar(payables, ym, hoje) {
    const mes = ym || mesAtualLocal();
    const dia = hoje || hojeLocal();
    let mesAtual = 0;
    let atraso = 0;
    let geral = 0;
    (payables || []).forEach((p) => {
      if (!despesaVisivelContasPagar(p, mes)) return;
      const saldo = saldoPagar(p);
      geral = round(geral + saldo);
      const comp = competenciaDespesa(p);
      if (!comp || comp === mes) mesAtual = round(mesAtual + saldo);
      const due = ymd(p.data_vencimento);
      if (due && due < dia) atraso = round(atraso + saldo);
    });
    return { mesAtual, atraso, geral };
  }

  function configRecorrencia(configs, modelo) {
    const id = modelo && modelo.serie_recorrencia_id;
    if (!id) return null;
    return (configs || []).find((c) => c && String(c.id) === String(id)) || null;
  }

  function chaveCadastroRecorrente(c) {
    return [
      String((c && c.descricao) || "")
        .trim()
        .toLowerCase(),
      String((c && c.fornecedor) || "")
        .trim()
        .toLowerCase(),
      String((c && c.recorrencia) || "")
        .trim()
        .toLowerCase(),
    ].join("|");
  }

  function cadastroRecorrenteDuplicado(lista, candidato, ignorarId) {
    if (!candidato || candidato.ativo === false) return false;
    const chave = chaveCadastroRecorrente(candidato);
    return (lista || []).some(
      (c) => c && c.ativo !== false && String(c.id) !== String(ignorarId || "") && chaveCadastroRecorrente(c) === chave
    );
  }

  function valorRecorrenciaNoVencimento(config, modelo, vencimento) {
    const atual = Number((config && config.valor != null ? config.valor : modelo && modelo.valor) || 0);
    const desde = ymd(config && config.valor_vigente_desde);
    const due = ymd(vencimento);
    if (desde && due && due < desde) return Number((modelo && modelo.valor) || atual);
    return atual;
  }

  function dataEfeitoProximoLancamento(payables, serieId, hoje, recorrencia, dia) {
    const diaHoje = ymd(hoje) || hojeLocal();
    const dues = (payables || [])
      .filter((p) => p && String(p.serie_recorrencia_id) === String(serieId) && !p.cancelado)
      .map((p) => ymd(p.data_vencimento))
      .filter(Boolean)
      .sort();
    const futuro = dues.find((d) => d > diaHoje);
    if (futuro) return futuro;
    let cursor = dues[dues.length - 1] || diaHoje;
    let passos = 0;
    while (cursor && cursor <= diaHoje && passos < 48) {
      const seguinte = proximoVencimentoRecorrente(cursor, recorrencia);
      if (!seguinte || seguinte <= cursor) break;
      cursor = seguinte;
      passos += 1;
    }
    if (cursor && dia && recorrencia !== "semanal" && recorrencia !== "quinzenal") {
      cursor = vencimentoNoDia(cursor, dia);
    }
    return cursor && cursor > diaHoje ? cursor : "";
  }

  function proximoVencimentoCadastro(payables, cfg, hoje) {
    const diaHoje = ymd(hoje) || hojeLocal();
    const serieId = cfg && cfg.id;
    const dues = (payables || [])
      .filter((p) => p && String(p.serie_recorrencia_id) === String(serieId) && !p.cancelado)
      .map((p) => ymd(p.data_vencimento))
      .filter(Boolean)
      .sort();
    const aberto = (payables || [])
      .filter(
        (p) =>
          p &&
          String(p.serie_recorrencia_id) === String(serieId) &&
          !p.cancelado &&
          !despesaBaixada(p) &&
          ymd(p.data_vencimento) &&
          ymd(p.data_vencimento) >= diaHoje
      )
      .map((p) => ymd(p.data_vencimento))
      .sort();
    if (aberto[0]) return aberto[0];
    const futuro = dues.find((d) => d >= diaHoje);
    if (futuro) return futuro;
    return dataEfeitoProximoLancamento(payables, serieId, diaHoje, cfg && cfg.recorrencia, cfg && cfg.dia_vencimento);
  }

  function lancamentoFuturoEditavel(p, hoje) {
    if (!p || p.cancelado || despesaBaixada(p)) return false;
    const due = ymd(p.data_vencimento);
    const dia = ymd(hoje) || hojeLocal();
    return !!(due && due > dia);
  }

  function lancamentoRecebeValorNovo(p, efeitoDesde, hoje) {
    if (!p || p.cancelado || despesaBaixada(p)) return false;
    const due = ymd(p.data_vencimento);
    const dia = ymd(hoje) || hojeLocal();
    const desde = ymd(efeitoDesde);
    return !!(due && desde && due > dia && due >= desde);
  }

  function vencimentoNoDia(valor, dia) {
    const base = ymd(valor);
    if (!base) return "";
    const [y, m] = base.split("-").map(Number);
    const ultimo = new Date(y, m, 0).getDate();
    const escolhido = Math.min(Math.max(1, Number(dia) || Number(base.slice(8, 10)) || 1), ultimo);
    return `${base.slice(0, 7)}-${String(escolhido).padStart(2, "0")}`;
  }

  function planoGeracaoDespesasFixas(payables, ymAtual, configs) {
    const atual = ymAtual || mesAtualLocal();
    const series = new Map();
    const vencimentosExistentes = new Map();
    (payables || []).forEach((p) => {
      if (!p || !ehDespesaFixa(p)) return;
      const key = chaveSerieDespesaFixa(p);
      if (!vencimentosExistentes.has(key)) vencimentosExistentes.set(key, new Set());
      const due = ymd(p.data_vencimento);
      if (due) vencimentosExistentes.get(key).add(due);
      if (p.cancelado) return;
      if (!series.has(key)) series.set(key, []);
      series.get(key).push(p);
    });
    const plano = [];
    series.forEach((records, key) => {
      const amostra = records[records.length - 1];
      const config = configDaSerie(configs, amostra);
      if (config && config.ativo === false) return;
      const recorrencia = (config && recorrenciaDespesa(config)) || records.map(recorrenciaDespesa).find(Boolean) || "";
      if (!recorrencia) return;
      const comVenc = records
        .filter((p) => competenciaDespesa(p))
        .sort((a, b) => String(a.data_vencimento || "").localeCompare(String(b.data_vencimento || "")));
      if (!comVenc.length) return;
      const meses = new Set(comVenc.map(competenciaDespesa));
      const anterior = (() => {
        const [y, m] = atual.split("-").map(Number);
        const d = new Date(y, m - 2, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      })();
      const ativa = config ? config.ativo !== false : [...meses].some((mes) => mes === atual || mes === anterior || mes > atual);
      if (!ativa) return;
      const variosNoMes = recorrencia === "semanal" || recorrencia === "quinzenal";
      if (!variosNoMes && meses.has(atual)) return;
      const existentes = vencimentosExistentes.get(key) || new Set();
      const modelo =
        [...comVenc].reverse().find((p) => competenciaDespesa(p) <= atual) || comVenc[comVenc.length - 1];
      let cursor = ymd((config && config.data_inicial) || comVenc[0].data_vencimento);
      if (config && config.dia_vencimento && recorrencia !== "semanal" && recorrencia !== "quinzenal") {
        cursor = vencimentoNoDia(cursor, config.dia_vencimento);
      }
      const inicio = ymd(config && config.data_inicial);
      const fim = ymd(config && config.data_final);
      let passos = 0;
      while (cursor && cursor.slice(0, 7) <= atual && passos < 240) {
        passos += 1;
        const dentroInicio = !inicio || cursor >= inicio;
        const dentroFim = !fim || cursor <= fim;
        if (cursor.slice(0, 7) === atual && dentroInicio && dentroFim && !existentes.has(cursor)) {
          plano.push({ modelo, ym: atual, vencimento: cursor, recorrencia, config: config || null });
          existentes.add(cursor);
        }
        const seguinte = proximoVencimentoRecorrente(cursor, recorrencia);
        if (!seguinte || seguinte <= cursor) break;
        cursor = seguinte;
      }
    });
    return plano;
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

  function normalizarPlaca(valor) {
    return String(valor || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  function placaCombinaBusca(placa, consulta) {
    const q = normalizarPlaca(consulta);
    const p = normalizarPlaca(placa);
    if (q.length < 2 || !p) return false;
    return p.includes(q);
  }

  function mapearAba(view) {
    const v = String(view || "");
    const mapa = {
      dashboard: "receber",
      visao: "receber",
      visao_geral: "receber",
      receber: "receber",
      entradas: "receber",
      cobrancas: "receber",
      aguardando: "",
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
    FORMAS_PAGAMENTO,
    unpackObservacoesForma,
    packObservacoesForma,
    ehLancamentoAvulso,
    lancamentoAvulsoEditavel,
    situacaoReceber,
    situacaoPagar,
    valorPago,
    saldoPagar,
    ehDespesaFixa,
    competenciaDespesa,
    mesAtualLocal,
    RECORRENCIAS,
    recorrenciaDespesa,
    proximoVencimentoRecorrente,
    proximaDoVencimentoPagar,
    textoDataPagamento,
    chaveSerieDespesaFixa,
    despesaFixaFutura,
    despesaVisivelContasPagar,
    indicadoresContasPagar,
    configDaSerie,
    despesaBaixada,
    vencimentoNoDia,
    chaveCadastroRecorrente,
    cadastroRecorrenteDuplicado,
    valorRecorrenciaNoVencimento,
    dataEfeitoProximoLancamento,
    lancamentoRecebeValorNovo,
    lancamentoFuturoEditavel,
    proximoVencimentoCadastro,
    planoGeracaoDespesasFixas,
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
    normalizarPlaca,
    placaCombinaBusca,
    mapearAba,
  };
});
