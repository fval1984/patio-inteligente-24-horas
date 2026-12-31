/**
 * Estrutura do módulo Financeiro.
 * Lê os lançamentos reais e grava pelas funções transacionais.
 */
(function () {
  "use strict";

  const core = window.financeEstruturaCore;
  if (!core) return;

  const ui = {
    vista: "visao",
    periodo: "mes",
    custom: { de: "", ate: "" },
    busca: "",
    situacao: "todos",
    contaId: "",
    cliente: "",
    selecionados: new Set(),
    loteReceber: new Set(),
    lotePagar: new Set(),
    relatorio: "fluxo_realizado",
    caixaMes: "",
    receberMes: "",
    mes: "",
    rpp: "",
    placa: "",
    fornecedor: "",
    categoria: "",
    tipoCaixa: "todos",
    receberMesAtivo: false,
    filtrosAbertos: false,
    gerenciarRecorrencias: false,
    buscaPlaca: "",
    placaConsulta: "",
    placaCicloId: "",
    placaFichaId: "",
    placaEventos: [],
    placaEventosCarregando: false,
    carregando: false,
    aviso: null,
    extra: { contas: [], centros: [], categorias: [], historico: [], conciliacao: [], recorrencias: [] },
    pronto: false,
  };

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function state() {
    return window.__ampliState || {};
  }

  function uid() {
    const st = state();
    return st.patioOwnerUserId || (st.user && st.user.id) || null;
  }

  function sb() {
    return window.supabaseClient || null;
  }

  function faixa() {
    return core.periodo(ui.periodo, ui.custom);
  }

  function veiculos() {
    return state().vehicles || [];
  }

  function parceiros() {
    return state().partners || [];
  }

  function nomeParceiro(id) {
    if (!id) return "";
    const parceiro = parceiros().find((p) => String(p.id) === String(id));
    return (parceiro && (parceiro.nome || parceiro.nome_fantasia)) || "";
  }

  let veiculoIndexFonte = null;
  let veiculoIndex = null;

  function veiculoDe(id) {
    if (id == null || id === "") return null;
    const lista = veiculos();
    if (veiculoIndexFonte !== lista) {
      veiculoIndex = new Map();
      for (const veiculo of lista) {
        const chave = String(veiculo && veiculo.id);
        if (!veiculoIndex.has(chave)) veiculoIndex.set(chave, veiculo);
      }
      veiculoIndexFonte = lista;
    }
    return veiculoIndex.get(String(id)) || null;
  }

  function receivables() {
    return state().receivables || [];
  }

  function payables() {
    return state().payables || [];
  }

  function cash() {
    return state().cash || state().cashMovements || [];
  }

  function sit() {
    return window.cadernetaSituacao;
  }

  function clienteDe(r) {
    const metaNome = core.textoLimpo(r.cobranca_destinatario_nome || "");
    const resp = core.textoLimpo(r.responsavel_pagamento || "");
    return metaNome || resp || "Sem responsável";
  }

  function rppDe(r, vehicle) {
    const doVeiculo = String((vehicle && vehicle.responsavel_financeiro_nome) || "").trim();
    if (doVeiculo) return doVeiculo;
    return clienteDe(r || {});
  }

  function veiculoRotulo(vehicle) {
    if (!vehicle) return "—";
    const modelo = [vehicle.marca, vehicle.modelo].filter(Boolean).join(" ");
    const placa = vehicle.placa || "—";
    return `${modelo || "Veículo"} · ${placa}`;
  }

  function ehAdministrador() {
    const st = state();
    return !!(st.user && st.user.id && !st.patioOwnerUserId);
  }

  const diaBrasilCache = new Map();
  let diaBrasilFmt = null;

  function diaBrasil(value) {
    if (!value) return "";
    const bruto = String(value);
    const cached = diaBrasilCache.get(bruto);
    if (cached !== undefined) return cached;
    let saida = "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(bruto)) saida = bruto;
    else {
      const data = new Date(value);
      if (Number.isNaN(data.getTime())) saida = core.ymd(value);
      else {
        if (!diaBrasilFmt) {
          diaBrasilFmt = new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Sao_Paulo",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          });
        }
        saida = diaBrasilFmt.format(data);
      }
    }
    if (diaBrasilCache.size > 4000) diaBrasilCache.clear();
    diaBrasilCache.set(bruto, saida);
    return saida;
  }

  function ordenarPorData(rows, dataDe, recentePrimeiro) {
    return rows
      .map((item) => ({ item, chave: String(dataDe(item) || "") }))
      .sort((a, b) => (recentePrimeiro ? b.chave.localeCompare(a.chave) : a.chave.localeCompare(b.chave)))
      .map((linha) => linha.item);
  }

  function mesAtual() {
    return diaBrasil(new Date()).slice(0, 7) || core.hojeLocal().slice(0, 7);
  }

  function mesSelecionado() {
    if (!ui.mes) ui.mes = mesAtual();
    ui.receberMes = ui.mes;
    ui.caixaMes = ui.mes;
    return ui.mes;
  }

  function mesCaixa() {
    return mesSelecionado();
  }

  function mesReceber() {
    return mesSelecionado();
  }

  function mesDaTela() {
    return mesSelecionado();
  }

  function gravarMes(ym) {
    ui.mes = ym;
    ui.receberMes = ym;
    ui.caixaMes = ym;
  }

  function ativarFiltroMesReceber() {
    if (ui.vista === "receber") ui.receberMesAtivo = true;
  }

  function mudarMes(delta) {
    const [y, m] = mesDaTela().split("-").map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    gravarMes(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`);
    ativarFiltroMesReceber();
    ui.loteReceber.clear();
  }

  function faixaMes(ym) {
    const mes = ym || mesSelecionado();
    const [y, m] = mes.split("-").map(Number);
    const ultimo = new Date(y, m, 0).getDate();
    return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, "0")}` };
  }

  function aviso(tipo, texto) {
    ui.aviso = texto ? { tipo: tipo || "ok", texto } : null;
  }

  function icone(nome) {
    const paths = {
      caixa: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 11h18"/>',
      receber: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
      pagar: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
      resultado: '<path d="M4 19h16"/><path d="M7 15l4-5 3 3 5-7"/>',
    };
    return `<span class="fin-dash-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${paths[nome] || paths.caixa}</svg></span>`;
  }

  function rotuloReceberTela(r) {
    const api = sit();
    const saldo = api ? api.saldo(r) : 0;
    if (saldo <= 0.009 || String((r && r.status) || "").toUpperCase() === "PAGO") return "Pago";
    const due = vencimentoReceber(r);
    if (due && due < core.hojeLocal()) return "Vencido";
    return "Em aberto";
  }

  function rotuloPagarTela(p) {
    const sitP = core.situacaoPagar(p);
    if (sitP === "Pago") return "Pago";
    if (sitP === "Vencido") return "Vencido";
    if (core.proximaDoVencimentoPagar(p)) return "Próxima do vencimento";
    return "Pendente";
  }

  function classePagar(situacao) {
    if (situacao === "Vencido") return "is-late";
    if (situacao === "Próxima do vencimento") return "is-soon";
    if (situacao === "Pago") return "is-paid";
    if (situacao === "Pendente") return "is-pending";
    return "";
  }

  function limparFiltros() {
    ui.busca = "";
    ui.situacao = "todos";
    ui.cliente = "";
    ui.rpp = "";
    ui.placa = "";
    ui.fornecedor = "";
    ui.categoria = "";
    ui.tipoCaixa = "todos";
    ui.custom = { de: "", ate: "" };
    ui.periodo = "mes";
    ui.receberMesAtivo = false;
  }

  function linhasLoteReceber() {
    const api = sit();
    return listaReceber().filter((r) => ui.loteReceber.has(String(r.id)) && api && api.saldo(r) > 0.009);
  }

  function resumoLoteReceber() {
    const api = sit();
    const rows = linhasLoteReceber();
    const total = rows.reduce((s, r) => core.round(s + (api ? api.saldo(r) : 0)), 0);
    if (!rows.length) return "";
    return `<div class="fin-est-note fin-est-lote">
      <span class="fin-est-lote-resumo"><strong>${rows.length}</strong> selecionada(s) · <strong>${esc(core.money(total))}</strong></span>
      <span class="fin-est-actions">
        <button type="button" data-lote-pago="1">Pago</button>
        <button type="button" data-lote-apagar="1">Apagar</button>
        <button type="button" data-lote-voltar-faturamento="1">Voltar</button>
      </span>
    </div>`;
  }

  function dataSaidaDe(r) {
    const v = veiculoDe(r.vehicle_id);
    return diaBrasil(v && v.data_saida) || diaBrasil(r.period_end) || diaBrasil(r.data_lancamento) || diaBrasil(r.created_at);
  }

  function dataFaturamentoDe(r) {
    return diaBrasil(r && r.faturado_em) || diaBrasil(r && r.contas_receber_em) || dataSaidaDe(r);
  }

  function navegacaoMes(mes, anosExtras) {
    const nomes = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const anoAtual = Number(mesAtual().slice(0, 4));
    const anos = [];
    for (let ano = anoAtual - 5; ano <= anoAtual + 1; ano += 1) anos.push(String(ano));
    (anosExtras || []).forEach((ano) => {
      if (ano && !anos.includes(ano)) anos.push(ano);
    });
    if (!anos.includes(mes.slice(0, 4))) anos.push(mes.slice(0, 4));
    anos.sort();
    const mesNum = mes.slice(5, 7);
    return `<div class="fin-est-toolbar fin-bank-period">
        <button type="button" data-fluxo-mes="-1" aria-label="Mês anterior">‹</button>
        <select data-fluxo-mes-sel aria-label="Mês">${nomes
          .map((nome, i) => {
            const valor = String(i + 1).padStart(2, "0");
            return `<option value="${valor}" ${valor === mesNum ? "selected" : ""}>${nome}</option>`;
          })
          .join("")}</select>
        <select data-fluxo-ano aria-label="Ano">${anos.map((ano) => `<option value="${esc(ano)}" ${ano === mes.slice(0, 4) ? "selected" : ""}>${esc(ano)}</option>`).join("")}</select>
        <button type="button" data-fluxo-mes="1" aria-label="Próximo mês">›</button>
      </div>`;
  }

  function rotuloMes(ym) {
    const nomes = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    const [y, m] = String(ym).split("-");
    return `${nomes[Number(m) - 1] || ym} de ${y}`;
  }

  function rotuloSeparadorMes(ym) {
    const nomes = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
    const texto = String(ym || "");
    const mes = Number(texto.slice(5, 7));
    if (!/^\d{4}-\d{2}$/.test(texto) || !nomes[mes - 1]) return "SEM DATA";
    return `${nomes[mes - 1]} ${texto.slice(0, 4)}`;
  }

  function blocosPorMes(itens, mesDe) {
    const blocos = [];
    for (const item of itens) {
      const mes = String(mesDe(item) || "").slice(0, 7);
      const ultimo = blocos[blocos.length - 1];
      if (!ultimo || ultimo.mes !== mes) blocos.push({ mes, itens: [item] });
      else ultimo.itens.push(item);
    }
    return blocos;
  }

  function htmlTabelaPorMes(itens, colspan, mesDe, linha, vazio) {
    const blocos = blocosPorMes(itens, mesDe);
    if (!blocos.length) return `<tbody>${vazio}</tbody>`;
    return blocos
      .map(
        (bloco) => `<tbody class="fin-mes-bloco">
          <tr class="fin-mes-sep"><th colspan="${colspan}" scope="colgroup">${esc(rotuloSeparadorMes(bloco.mes))}</th></tr>
          ${bloco.itens.map(linha).join("")}
        </tbody>`
      )
      .join("");
  }

  function htmlCartoesPorMes(itens, mesDe, cartao, vazio) {
    const blocos = blocosPorMes(itens, mesDe);
    if (!blocos.length) return vazio;
    return blocos
      .map(
        (bloco) => `<section class="fin-mes-bloco">
          <div class="fin-mes-sep">${esc(rotuloSeparadorMes(bloco.mes))}</div>
          ${bloco.itens.map(cartao).join("")}
        </section>`
      )
      .join("");
  }

  function ajustarSeparadorMes() {
    const el = root();
    if (!el) return;
    const cabeca = el.querySelector(".fin-table-desktop thead");
    el.style.setProperty("--fin-mes-top", `${cabeca ? cabeca.offsetHeight : 0}px`);
    const barra = document.querySelector(".app-top-shell");
    const alturaBarra = barra ? Math.round(barra.getBoundingClientRect().height) : 0;
    el.style.setProperty("--fin-mes-top-movel", `${alturaBarra}px`);
  }

  function recebimentoDe(mov) {
    const rec = receivables().find((r) => String(r.id) === String(mov.conta_id)) || null;
    const vehicle = rec ? veiculoDe(rec.vehicle_id) : null;
    return { rec, vehicle };
  }

  function descricaoReceber(r) {
    if (r.descricao_servico) return r.descricao_servico;
    const v = veiculoDe(r.vehicle_id);
    if (v && v.placa) return "Diárias e serviços — " + v.placa;
    return core.textoLimpo(r.responsavel_pagamento) || "Receita";
  }

  function lancamentoReceber(r) {
    return core.ymd(r.data_lancamento) || (sit() ? sit().origem(r) : core.ymd(r.created_at));
  }

  function vencimentoReceber(r) {
    return sit() ? sit().vencimento(r) : core.ymd(r.previsao_pagamento);
  }

  function pill(texto) {
    const t = String(texto || "");
    const cls = /Recebido|Pago|PAGO|Entrada/.test(t) ? "is-ok" : /Vencido|Cancelado|Atrasado|Saída/.test(t) ? "is-bad" : /Próxima/.test(t) ? "is-soon" : "is-wait";
    return `<span class="fin-est-pill ${cls}">${esc(t)}</span>`;
  }

  function contasAtivas() {
    return (ui.extra.contas || []).filter((c) => c.ativa !== false);
  }

  function opcoesConta(selected) {
    return contasAtivas()
      .map((c) => `<option value="${esc(c.id)}" ${String(c.id) === String(selected || "") ? "selected" : ""}>${esc(c.nome)}</option>`)
      .join("");
  }

  let extraEmCurso = null;

  async function carregarExtra() {
    if (extraEmCurso) return extraEmCurso;
    extraEmCurso = (async () => {
      const client = sb();
      const userId = uid();
      if (!client || !userId) return;
      const [contas, centros, categorias, historico, conciliacao, recorrencias] = await Promise.all([
        client.from("finance_contas").select("*").eq("user_id", userId).order("nome"),
        client.from("finance_centros").select("*").eq("user_id", userId).order("nome"),
        client.from("finance_categorias").select("*").eq("user_id", userId).order("nome"),
        client.from("finance_historico").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(200),
        client.from("finance_conciliacao").select("*").eq("user_id", userId).order("data_movimento", { ascending: false }).limit(400),
        client.from("payable_recorrencias").select("*").eq("user_id", userId),
      ]);
      ui.extra.contas = contas.data || [];
      ui.extra.centros = centros.data || [];
      ui.extra.categorias = categorias.data || [];
      ui.extra.historico = historico.data || [];
      ui.extra.conciliacao = conciliacao.data || [];
      if (recorrencias.error) throw new Error(recorrencias.error.message || "Não foi possível ler os cadastros de recorrência.");
      ui.extra.recorrencias = recorrencias.data || [];
      window.financeRecorrenciasPagar = ui.extra.recorrencias;
      if (!ui.contaId && contasAtivas()[0]) ui.contaId = contasAtivas()[0].id;
      ui.pronto = true;
    })().finally(() => {
      extraEmCurso = null;
    });
    return extraEmCurso;
  }

  async function historico(entidade, entidadeId, acao, detalhe) {
    const client = sb();
    const userId = uid();
    if (!client || !userId) return;
    await client.from("finance_historico").insert({
      user_id: userId,
      entidade,
      entidade_id: entidadeId || null,
      acao,
      detalhe: detalhe || {},
    });
  }

  async function recarregar() {
    ui.carregando = true;
    render();
    try {
      if (typeof window.refreshFinanceData === "function") {
        await window.refreshFinanceData({ preserveView: true });
      }
      await carregarExtra();
      if (!ui.aviso) aviso("ok", "Dados atualizados.");
    } catch (err) {
      aviso("err", err.message || "Não foi possível atualizar o financeiro.");
    } finally {
      ui.carregando = false;
      render();
    }
  }

  function root() {
    return document.getElementById("finEstruturaRoot");
  }

  function ensureRoot() {
    const view = document.getElementById("viewFinanceiro");
    if (!view) return null;
    let el = root();
    if (!el) {
      el = document.createElement("div");
      el.id = "finEstruturaRoot";
      view.appendChild(el);
    }
    if (!document.getElementById("finEstDialog")) {
      const dlg = document.createElement("div");
      dlg.id = "finEstDialog";
      dlg.className = "fin-est-dialog";
      dlg.hidden = true;
      document.body.appendChild(dlg);
    }
    return el;
  }

  function ativar(vista) {
    const view = document.getElementById("viewFinanceiro");
    if (!view) return;
    ui.vista = vista || ui.vista || "receber";
    if (ui.vista === "caderneta" || ui.vista === "visao") ui.vista = "receber";
    if (!["receber", "pagar", "caixa", "conciliacao", "relatorios", "config"].includes(ui.vista)) ui.vista = "receber";
    if (!view.classList.contains("fin-estrutura-on")) view.classList.add("fin-estrutura-on");
    if (view.classList.contains("caixa-op-on")) view.classList.remove("caixa-op-on");
    const titulo = document.getElementById("agPageTitle");
    if (titulo) titulo.textContent = "Financeiro";
    const sub = document.getElementById("agPageSubtitle") || document.getElementById("finModuleSubtitle");
    if (sub) sub.textContent = "Gestão financeira do Amplipátio";
    ensureRoot();
    ui.carregando = !ui.pronto;
    render();
    carregarExtra()
      .then(() => {
        ui.carregando = false;
        render();
      })
      .catch((err) => {
        ui.carregando = false;
        aviso("err", err.message || "Não foi possível carregar os dados financeiros.");
        render();
        console.error("financeiro", err);
      });
  }

  function filtrosPeriodo() {
    const itens = [
      ["hoje", "Hoje"],
      ["ontem", "Ontem"],
      ["semana", "Esta semana"],
      ["mes", "Este mês"],
      ["mes_anterior", "Mês anterior"],
      ["ano", "Este ano"],
      ["personalizado", "Período personalizado"],
    ];
    return `<div class="fin-est-filters">${itens
      .map(([id, label]) => `<button type="button" data-est-periodo="${id}" class="${ui.periodo === id ? "is-active" : ""}">${label}</button>`)
      .join("")}${
      ui.periodo === "personalizado"
        ? `<input type="date" data-est-de value="${esc(ui.custom.de)}"><input type="date" data-est-ate value="${esc(ui.custom.ate)}">`
        : ""
    }</div>`;
  }

  function indicadores() {
    const api = sit();
    const p = faixa();
    const recs = receivables().filter((r) => !r.cancelado);
    const pags = payables().filter((x) => !x.cancelado);
    const faturamento = recs
      .filter((r) => core.dentro(lancamentoReceber(r), p))
      .reduce((s, r) => core.round(s + (api ? api.valorFaturado(r) : Number(r.valor || 0))), 0);
    const recebido = cash()
      .filter((m) => core.movimentoRealizado(m) && core.ehEntrada(m) && !core.ehTransferencia(m) && !m.estorno_de && core.dentro(m.data_movimento, p))
      .reduce((s, m) => core.round(s + Number(m.valor || 0)), 0);
    const aberto = recs.filter((r) => (api ? api.saldo(r) : 0) > 0.009);
    const aReceber = aberto.reduce((s, r) => core.round(s + api.saldo(r)), 0);
    const hoje = core.hojeLocal();
    const atraso = aberto.filter((r) => vencimentoReceber(r) && vencimentoReceber(r) < hoje).reduce((s, r) => core.round(s + api.saldo(r)), 0);
    const aVencer = core.round(aReceber - atraso);
    const despesasPagas = cash()
      .filter((m) => core.movimentoRealizado(m) && !core.ehEntrada(m) && !core.ehTransferencia(m) && !m.estorno_de && core.dentro(m.data_movimento, p))
      .reduce((s, m) => core.round(s + Number(m.valor || 0)), 0);
    const despesasPagar = core.indicadoresContasPagar(pags).geral;
    const saldo = cash().reduce((s, m) => {
      if (!core.movimentoRealizado(m)) return s;
      return core.round(s + (core.ehEntrada(m) ? Number(m.valor || 0) : -Number(m.valor || 0)));
    }, 0);
    const patio = core.diariasAcumuladas(veiculos());
    return { faturamento, recebido, aReceber, atraso, aVencer, despesasPagas, despesasPagar, saldo, resultado: core.round(recebido - despesasPagas), patio };
  }

  function barras(titulo, itens, classe) {
    const max = Math.max(1, ...itens.map((i) => i.valor));
    return `<div class="fin-est-card"><h3>${esc(titulo)}</h3>${itens
      .map(
        (i) => `<div class="fin-est-bar ${classe || ""}"><span>${esc(i.nome)}</span><i style="width:${Math.max(4, (i.valor / max) * 100)}%"></i><strong>${esc(core.money(i.valor))}</strong></div>`
      )
      .join("") || "<p>Sem dados neste período.</p>"}</div>`;
  }

  function renderVisao() {
    const k = indicadores();
    const p = faixa();
    const meses = {};
    receivables().forEach((r) => {
      if (r.cancelado) return;
      const dia = lancamentoReceber(r);
      if (!dia) return;
      const chave = dia.slice(0, 7);
      meses[chave] = core.round((meses[chave] || 0) + (sit() ? sit().valorFaturado(r) : Number(r.valor || 0)));
    });
    const evolucao = Object.keys(meses)
      .sort()
      .slice(-6)
      .map((nome) => ({ nome, valor: meses[nome] }));
    const cats = {};
    payables().forEach((item) => {
      if (item.cancelado) return;
      const dia = core.ymd(item.data_lancamento) || core.ymd(item.created_at) || core.ymd(item.data_vencimento);
      if (!core.dentro(dia, p) && !core.dentro(item.data_vencimento, p)) return;
      const nome = item.payable_category || "Sem categoria";
      cats[nome] = core.round((cats[nome] || 0) + Number(item.valor || 0));
    });
    const despesasCat = Object.keys(cats).map((nome) => ({ nome, valor: cats[nome] }));
    const cards = [
      ["faturamento", "Faturamento do período", k.faturamento, ""],
      ["recebido", "Total recebido", k.recebido, "is-in"],
      ["a_receber", "Total a receber", k.aReceber, "is-wait"],
      ["atraso", "A receber em atraso", k.atraso, "is-late"],
      ["a_vencer", "A receber a vencer", k.aVencer, "is-wait"],
      ["desp_pagas", "Despesas pagas", k.despesasPagas, "is-out"],
      ["desp_pagar", "Despesas a pagar", k.despesasPagar, "is-wait"],
      ["saldo", "Saldo em caixa e bancos", k.saldo, ""],
      ["resultado", "Resultado do período", k.resultado, k.resultado < 0 ? "is-out" : "is-in"],
    ];
    return `${filtrosPeriodo()}
      <div class="fin-est-note">Receita operacional acumulada ainda não faturada, dos veículos no pátio: <strong>${esc(core.money(k.patio.total))}</strong> em ${k.patio.qtd} veículo(s). Esse valor não gera cobrança nova.</div>
      <div class="fin-est-kpis">${cards
        .map(([id, label, valor, cls]) => `<button type="button" class="fin-est-kpi ${cls}" data-est-kpi="${id}"><span>${esc(label)}</span><strong>${esc(core.money(valor))}</strong></button>`)
        .join("")}</div>
      <div class="fin-est-charts">
        ${barras("Receitas e despesas realizadas", [
          { nome: "Recebido", valor: k.recebido },
          { nome: "Despesas pagas", valor: k.despesasPagas },
        ])}
        ${barras("Evolução mensal do faturamento", evolucao)}
      </div>
      ${barras("Despesas por categoria", despesasCat, "is-out")}`;
  }

  function cobrancaFaturada(r) {
    if (!r) return false;
    if (!r.vehicle_id) return true;
    if (r.financeiro_aprovado_contas_receber === true) return true;
    const meta = sit() ? sit().metaDe(r) : {};
    return meta.financeiro_aprovado_contas_receber === true;
  }

  function listaReceberAberta() {
    const api = sit();
    return receivables().filter((r) => {
      if (!r || r.cancelado) return false;
      if (!cobrancaFaturada(r)) return false;
      const st = String(r.status || "").toUpperCase();
      if (st === "PAGO" || st === "CANCELADO" || st === "CANCELADA") return false;
      return api && api.saldo(r) > 0.009;
    });
  }

  function cobrancasFaturadas() {
    return receivables().filter((r) => r && !r.cancelado && cobrancaFaturada(r));
  }

  function listaReceberDoMes() {
    const mes = mesReceber();
    return ordenarPorData(
      cobrancasFaturadas().filter((r) => dataFaturamentoDe(r).slice(0, 7) === mes),
      dataFaturamentoDe,
      true
    );
  }

  function listaReceberBase() {
    const rows = ordenarPorData(cobrancasFaturadas(), dataFaturamentoDe, true);
    if (!ui.receberMesAtivo) return rows;
    const mes = mesReceber();
    return rows.filter((r) => dataFaturamentoDe(r).slice(0, 7) === mes);
  }

  function listaReceber() {
    const api = sit();
    const q = ui.busca.trim().toLowerCase();
    const status = ui.situacao === "todos" ? "pendentes" : ui.situacao;
    return listaReceberBase().filter((r) => {
      const v = veiculoDe(r.vehicle_id);
      const rotulo = rotuloReceberTela(r);
      if (status === "pendentes" && !(api && api.saldo(r) > 0.009)) return false;
      if (status === "Em aberto" && rotulo !== "Em aberto") return false;
      if (status === "Vencido" && rotulo !== "Vencido") return false;
      if (status === "Pago" && rotulo !== "Pago") return false;
      if (ui.cliente && clienteDe(r) !== ui.cliente) return false;
      if (ui.rpp && rppDe(r, v) !== ui.rpp) return false;
      if (ui.placa && String((v && v.placa) || "").toLowerCase() !== ui.placa.trim().toLowerCase()) return false;
      if (!q) return true;
      return `${clienteDe(r)} ${rppDe(r, v)} ${(v && v.placa) || ""} ${veiculoRotulo(v)} ${descricaoReceber(r)}`.toLowerCase().includes(q);
    });
  }

  function opcoesUnicas(valores, atual, vazio) {
    const lista = Array.from(new Set(valores.filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
    return `<option value="">${esc(vazio)}</option>${lista
      .map((item) => `<option value="${esc(item)}" ${item === atual ? "selected" : ""}>${esc(item)}</option>`)
      .join("")}`;
  }

  function acoesReceber(r, v, aberto) {
    if (!aberto) return `<span class="fin-card-meta">Sem ação pendente</span>`;
    return `<button type="button" data-fluxo-editar="${esc(r.id)}">Editar</button>
      ${v ? `<button type="button" data-fluxo-voltar-faturamento="${esc(r.id)}">Voltar</button>` : ""}
      <button type="button" class="fin-btn-danger" data-fluxo-apagar-cobranca="${esc(r.id)}">Apagar</button>
      <button type="button" class="fin-btn-in" data-fluxo-pago="${esc(r.id)}">Pago</button>`;
  }

  function renderReceber() {
    const api = sit();
    const mes = mesReceber();
    const abertas = listaReceberAberta();
    const doMes = listaReceberDoMes();
    const rows = listaReceber();
    const hoje = core.hojeLocal();
    const listaSemFiltroExtra =
      !ui.busca.trim() &&
      !ui.cliente &&
      !ui.rpp &&
      !ui.placa &&
      (ui.situacao === "todos" || ui.situacao === "pendentes");
    const conjuntoFaixa = listaSemFiltroExtra
      ? rows.filter((r) => api && api.saldo(r) > 0.009)
      : abertas;
    const totalAberto = conjuntoFaixa.reduce((s, r) => core.round(s + api.saldo(r)), 0);
    const totalVencido = conjuntoFaixa
      .filter((r) => vencimentoReceber(r) && vencimentoReceber(r) < hoje)
      .reduce((s, r) => core.round(s + api.saldo(r)), 0);
    const faturadoMes = doMes.reduce((s, r) => core.round(s + (api ? api.valorFaturado(r) : Number(r.valor || 0))), 0);
    const pendentes = conjuntoFaixa.length;
    const idsExibidos = rows.filter((r) => api && api.saldo(r) > 0.009).map((r) => String(r.id));
    const todosMarcados = idsExibidos.length > 0 && idsExibidos.every((id) => ui.loteReceber.has(id));
    const baseFiltro = listaReceberBase();
    const clientes = baseFiltro.map((r) => clienteDe(r));
    const rpps = baseFiltro.map((r) => rppDe(r, veiculoDe(r.vehicle_id)));
    const placas = baseFiltro.map((r) => {
      const v = veiculoDe(r.vehicle_id);
      return (v && v.placa) || "";
    });
    const linhas = rows
      .map((r) => {
        const v = veiculoDe(r.vehicle_id);
        const saldo = api.saldo(r);
        const aberto = saldo > 0.009;
        const valor = aberto ? saldo : api.valorFaturado(r);
        const rotulo = rotuloReceberTela(r);
        const link = v ? ` data-est-ficha="${esc(v.id)}"` : "";
        return { r, v, aberto, valor, rotulo, link };
      });
    return `<div class="fin-mini-kpis">
        <div class="fin-mini-kpi is-wait"><span>Em aberto</span><strong>${esc(core.money(totalAberto))}</strong></div>
        <div class="fin-mini-kpi is-late"><span>Vencido</span><strong>${esc(core.money(totalVencido))}</strong></div>
        <div class="fin-mini-kpi"><span>Faturado no mês</span><strong>${esc(core.money(faturadoMes))}</strong></div>
        <div class="fin-mini-kpi is-wait"><span>Pendentes</span><strong>${esc(String(pendentes))}</strong></div>
      </div>
      <div class="fin-est-note">${
        ui.receberMesAtivo
          ? `Lista filtrada por ${esc(rotuloMes(mes))}. O cartão continua com o total faturado ainda não recebido, de todos os meses.`
          : "Lista com todas as cobranças faturadas ainda não recebidas, de todos os meses. O mês do cabeçalho filtra a lista quando for alterado."
      }${ui.receberMesAtivo ? ` <button type="button" data-est-todos-meses="1">Todos os meses</button>` : ""}</div>
      <div class="fin-filter-panel" ${ui.filtrosAbertos ? "" : "hidden"}>
        <div class="fin-est-toolbar">
          <input type="search" data-est-busca placeholder="Pesquisar cliente, RPP, placa ou veículo" value="${esc(ui.busca)}">
          <select data-est-cliente-filtro>${opcoesUnicas(clientes, ui.cliente, "Cliente")}</select>
          <select data-est-rpp>${opcoesUnicas(rpps, ui.rpp, "RPP")}</select>
          <select data-est-placa>${opcoesUnicas(placas, ui.placa, "Placa")}</select>
          <select data-est-situacao>
            <option value="pendentes" ${ui.situacao === "todos" || ui.situacao === "pendentes" ? "selected" : ""}>Pendentes</option>
            <option value="Em aberto" ${ui.situacao === "Em aberto" ? "selected" : ""}>Em aberto</option>
            <option value="Vencido" ${ui.situacao === "Vencido" ? "selected" : ""}>Vencido</option>
            <option value="Pago" ${ui.situacao === "Pago" ? "selected" : ""}>Pago</option>
          </select>
          <button type="button" data-est-limpar="1">Limpar filtros</button>
        </div>
      </div>
      ${resumoLoteReceber()}
      <div class="fin-est-table-wrap fin-table-desktop"><table class="fin-est-table fin-est-fluxo fin-est-fluxo-receber"><thead><tr>
        <th><input type="checkbox" data-receber-sel-todos ${todosMarcados ? "checked" : ""} aria-label="Marcar ou desmarcar as cobranças desta lista"></th>
        <th>Faturamento</th><th>Vencimento</th><th>RPP</th><th>Veículo e placa</th><th>Cliente/responsável</th><th class="fin-num">Valor</th><th>Situação</th><th>Ações</th>
      </tr></thead>
      ${htmlTabelaPorMes(
        linhas,
        9,
        ({ r }) => dataFaturamentoDe(r),
        ({ r, v, aberto, valor, rotulo, link }) => `<tr class="${rotulo === "Vencido" ? "is-late" : ""} ${rotulo === "Pago" ? "is-paid" : ""}">
              <td>${aberto ? `<input type="checkbox" data-receber-sel="${esc(r.id)}" ${ui.loteReceber.has(String(r.id)) ? "checked" : ""} aria-label="Selecionar cobrança">` : ""}</td>
              <td>${esc(core.dataBr(dataFaturamentoDe(r)))}</td>
              <td>${esc(core.dataBr(vencimentoReceber(r)))}</td>
              <td><button type="button" class="fin-est-link"${link}>${esc(rppDe(r, v))}</button></td>
              <td><button type="button" class="fin-est-link"${link}>${esc(veiculoRotulo(v))}</button></td>
              <td>${esc(clienteDe(r))}</td>
              <td class="fin-num">${esc(core.money(valor))}</td>
              <td>${pill(rotulo)}</td>
              <td class="fin-est-actions">${acoesReceber(r, v, aberto)}</td>
            </tr>`,
        `<tr><td colspan="9" class="fin-est-vazio"><div class="fin-empty">Nenhuma cobrança neste filtro.</div></td></tr>`
      )}
      </table></div>
      <div class="fin-cards-mobile">
        ${htmlCartoesPorMes(
          linhas,
          ({ r }) => dataFaturamentoDe(r),
          ({ r, v, aberto, valor, rotulo, link }) => `<article class="fin-row-card ${rotulo === "Vencido" ? "is-late" : ""}">
              <header>
                <label>${aberto ? `<input type="checkbox" data-receber-sel="${esc(r.id)}" ${ui.loteReceber.has(String(r.id)) ? "checked" : ""} aria-label="Selecionar cobrança">` : ""} <button type="button" class="fin-est-link"${link}>${esc(rppDe(r, v))}</button></label>
                ${pill(rotulo)}
              </header>
              <div class="fin-card-meta">${esc(core.dataBr(dataFaturamentoDe(r)))} · vence ${esc(core.dataBr(vencimentoReceber(r)))}</div>
              <div>${esc(veiculoRotulo(v))}</div>
              <div class="fin-card-meta">${esc(clienteDe(r))}</div>
              <div class="fin-card-value">${esc(core.money(valor))}</div>
              <div class="fin-est-actions">${acoesReceber(r, v, aberto)}</div>
            </article>`,
          `<div class="fin-empty">Nenhuma cobrança neste filtro.</div>`
        )}
      </div>`;
  }

  function listaPagarAberta() {
    const mes = core.mesAtualLocal();
    return payables()
      .filter((p) => core.despesaVisivelContasPagar(p, mes))
      .sort((a, b) => String(a.data_vencimento || "").localeCompare(String(b.data_vencimento || "")));
  }

  function listaPagarHistorico() {
    const q = ui.busca.trim().toLowerCase();
    return payables()
      .filter((p) => p && !p.cancelado && core.saldoPagar(p) <= 0.009)
      .filter((p) => {
        if (ui.fornecedor && String(p.fornecedor || "") !== ui.fornecedor) return false;
        if (ui.categoria && String(p.payable_category || "") !== ui.categoria) return false;
        if (!q) return true;
        return `${p.fornecedor || ""} ${core.textoLimpo(p.descricao)} ${p.payable_category || ""}`.toLowerCase().includes(q);
      })
      .sort((a, b) => String(a.data_vencimento || "").localeCompare(String(b.data_vencimento || "")));
  }

  function listaPagar() {
    const q = ui.busca.trim().toLowerCase();
    const status = ui.situacao;
    const base =
      status === "Pago"
        ? payables()
            .filter((p) => p && !p.cancelado && core.saldoPagar(p) <= 0.009)
            .sort((a, b) => String(a.data_vencimento || "").localeCompare(String(b.data_vencimento || "")))
        : listaPagarAberta();
    return base.filter((p) => {
      const rotulo = rotuloPagarTela(p);
      if (status === "Pendente" && rotulo !== "Pendente") return false;
      if (status === "Em aberto" && rotulo !== "Pendente" && rotulo !== "Próxima do vencimento") return false;
      if (status === "Vencido" && rotulo !== "Vencido") return false;
      if (status === "Próxima" && rotulo !== "Próxima do vencimento") return false;
      if (ui.fornecedor && String(p.fornecedor || "") !== ui.fornecedor) return false;
      if (ui.categoria && String(p.payable_category || "") !== ui.categoria) return false;
      if (!q) return true;
      return `${p.fornecedor || ""} ${core.textoLimpo(p.descricao)} ${p.payable_category || ""}`.toLowerCase().includes(q);
    });
  }

  function pagoNoMes(mes) {
    const faixa = faixaMes(mes);
    return cash()
      .filter((m) => core.movimentoRealizado(m) && !core.ehEntrada(m) && !m.estorno_de && !m.estornado && core.dentro(diaBrasil(m.data_movimento), faixa))
      .reduce((s, m) => core.round(s + Number(m.valor || 0)), 0);
  }

  function linhasLotePagar() {
    return listaPagarAberta().filter((p) => ui.lotePagar.has(String(p.id)));
  }

  function resumoLotePagar() {
    const rows = linhasLotePagar();
    const total = rows.reduce((s, p) => core.round(s + core.saldoPagar(p)), 0);
    if (!rows.length) return "";
    return `<div class="fin-est-note fin-est-lote">
      <span class="fin-est-lote-resumo"><strong>${rows.length}</strong> selecionada(s) · <strong>${esc(core.money(total))}</strong></span>
      <span class="fin-est-actions">
        <button type="button" data-lote-pagar="1">Pagar</button>
      </span>
    </div>`;
  }

  function iconeAcao(nome) {
    if (nome === "editar") {
      return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 7l4 4" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 7h14M9 7V5h6v2m-8 0l1 14h8l1-14" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
  }

  function acoesRecorrencia(p) {
    if (!p || !core.ehDespesaFixa(p) || !p.serie_recorrencia_id) return "";
    return `<button type="button" class="fin-btn-icon" data-pagar-editar="${esc(p.serie_recorrencia_id)}" aria-label="Editar recorrência" title="Editar">${iconeAcao("editar")}</button>
      <button type="button" class="fin-btn-icon fin-btn-danger" data-pagar-apagar="${esc(p.serie_recorrencia_id)}" aria-label="Apagar recorrência" title="Apagar">${iconeAcao("apagar")}</button>`;
  }

  function acoesLancamentoAvulso(p) {
    if (!core.lancamentoAvulsoEditavel(p)) return "";
    return `<button type="button" data-lanc-editar="${esc(p.id)}">Editar</button>
      <button type="button" class="fin-btn-danger" data-lanc-apagar="${esc(p.id)}">Excluir</button>`;
  }

  function acoesPagar(p, aberto) {
    const recorrencia = acoesRecorrencia(p);
    const avulso = acoesLancamentoAvulso(p);
    if (!aberto) return `${recorrencia}<button type="button" data-est-hist="payable" data-est-id="${esc(p.id)}">Histórico</button>`;
    return `<button type="button" class="fin-btn-out" data-est-pagar="${esc(p.id)}">Pagar</button>
      ${avulso}${recorrencia}<button type="button" data-est-hist="payable" data-est-id="${esc(p.id)}">Histórico</button>`;
  }

  function fornecedoresCadastrados() {
    const nomes = [];
    const visto = new Set();
    payables()
      .concat(ui.extra.recorrencias || [])
      .forEach((item) => {
        const nome = String((item && item.fornecedor) || "").trim();
        const chave = nome.toLowerCase();
        if (!nome || visto.has(chave)) return;
        visto.add(chave);
        nomes.push(nome);
      });
    return nomes.sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  function opcoesFormaPagamento(atual) {
    const escolhida = String(atual || "PIX");
    return (core.FORMAS_PAGAMENTO || ["PIX"])
      .map((forma) => `<option value="${esc(forma)}" ${forma === escolhida ? "selected" : ""}>${esc(forma)}</option>`)
      .join("");
  }

  function camposLancamentoAvulso(atual) {
    const cats = (ui.extra.categorias || []).filter((c) => c.tipo === "DESPESA" && c.ativa !== false);
    const unpacked = core.unpackObservacoesForma(atual && atual.observacoes);
    const fornecedorAtual = String((atual && atual.fornecedor) || "");
    const cadastrados = fornecedoresCadastrados();
    const noCadastro = cadastrados.some((nome) => nome === fornecedorAtual);
    const categoriaAtual = String((atual && atual.payable_category) || "");
    const hoje = core.hojeLocal();
    return `${atual ? `<input type="hidden" name="id" value="${esc(atual.id)}">` : ""}
      <label>Descrição</label><input name="descricao" required value="${esc(atual ? core.textoLimpo(atual.descricao) : "")}">
      <label>Fornecedor já cadastrado</label>
      <select name="fornecedor_cadastro" data-fornecedor-cadastro="1">
        <option value="">Preencher manualmente</option>
        ${cadastrados.map((nome) => `<option value="${esc(nome)}" ${nome === fornecedorAtual ? "selected" : ""}>${esc(nome)}</option>`).join("")}
      </select>
      <label>Fornecedor</label><input name="fornecedor" required value="${esc(fornecedorAtual)}" ${noCadastro ? "" : ""}>
      <label>Categoria</label><select name="categoria">${
        cats.length
          ? cats.map((c) => `<option ${c.nome === categoriaAtual ? "selected" : ""}>${esc(c.nome)}</option>`).join("")
          : `<option>${esc(categoriaAtual || "Outras despesas")}</option>`
      }</select>
      <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required value="${esc(atual ? atual.valor : "")}">
      <label>Data de emissão</label><input name="emissao" type="date" required value="${esc(String((atual && atual.data_lancamento) || hoje).slice(0, 10))}">
      <label>Data de vencimento</label><input name="vencimento" type="date" required value="${esc((atual && atual.data_vencimento) || hoje)}">
      <label>Forma de pagamento</label><select name="forma">${opcoesFormaPagamento(unpacked.forma || "PIX")}</select>
      <label>Observações</label><textarea name="observacoes">${esc(unpacked.notas)}</textarea>
      <label>Status</label><select name="status">
        <option value="PENDENTE" ${!atual || String(atual.status || "").toUpperCase() !== "PAGO" ? "selected" : ""}>Pendente</option>
        <option value="PAGO">Pago</option>
      </select>
      <p class="fin-est-note">Lançamento avulso. Não cria recorrência. Se o status for Pago, a baixa usa o mesmo registro de pagamento e a saída do Caixa.</p>`;
  }

  function lerLancamentoAvulso(form) {
    const descricao = String(form.descricao.value || "").trim();
    const fornecedor = String(form.fornecedor.value || "").trim();
    const categoria = String(form.categoria.value || "").trim();
    const valor = Number(form.valor.value);
    const emissao = String(form.emissao.value || "");
    const vencimento = String(form.vencimento.value || "");
    const forma = String(form.forma.value || "").trim();
    const observacoes = String(form.observacoes.value || "").trim();
    const status = String(form.status.value || "PENDENTE").toUpperCase();
    if (!descricao) throw new Error("Informe a descrição.");
    if (!fornecedor) throw new Error("Informe o fornecedor.");
    if (!categoria) throw new Error("Informe a categoria.");
    if (!Number.isFinite(valor) || valor <= 0) throw new Error("Informe um valor válido.");
    if (!emissao) throw new Error("Informe a data de emissão.");
    if (!vencimento) throw new Error("Informe a data de vencimento.");
    if (!forma) throw new Error("Informe a forma de pagamento.");
    return { descricao, fornecedor, categoria, valor, emissao, vencimento, forma, observacoes, status };
  }

  function gravarPayableLocal(row) {
    const st = state();
    if (!Array.isArray(st.payables)) st.payables = [];
    const i = st.payables.findIndex((p) => String(p.id) === String(row.id));
    if (i >= 0) st.payables[i] = Object.assign({}, st.payables[i], row);
    else st.payables.push(row);
  }

  function gravarCaixaLocal(row) {
    const st = state();
    const lista = Array.isArray(st.cash) ? st.cash : Array.isArray(st.cashMovements) ? st.cashMovements : [];
    if (!Array.isArray(st.cash)) st.cash = lista;
    if (!lista.some((m) => String(m.id) === String(row.id))) lista.push(row);
  }

  async function baixarLancamentoAvulso(payable, valor, data) {
    const atual = payables().find((p) => String(p.id) === String(payable.id)) || payable;
    if (core.despesaBaixada(atual) && core.saldoPagar(atual) <= 0.009) return null;
    const saldo = core.saldoPagar(atual);
    const pagar = Math.min(Number(valor || saldo), saldo);
    if (!(pagar > 0.009)) return null;
    const movId = await rpc("finance_registrar_pagamento", {
      p_user_id: uid(),
      p_payable_id: atual.id,
      p_valor: pagar,
      p_data: data || core.hojeLocal(),
      p_conta_financeira_id: ui.contaId || null,
      p_chave: "novo-lancamento-" + atual.id,
      p_descricao: "Pagamento · " + (core.textoLimpo(atual.descricao) || atual.fornecedor || "Despesa"),
    });
    gravarPayableLocal({
      id: atual.id,
      valor_pago: core.round(Number(atual.valor_pago || 0) + pagar),
      status: "PAGO",
      data_pagamento: data || core.hojeLocal(),
    });
    if (movId) {
      gravarCaixaLocal({
        id: movId,
        user_id: uid(),
        tipo_conta: "PAGAR",
        conta_id: atual.id,
        valor: pagar,
        descricao: "Pagamento · " + (core.textoLimpo(atual.descricao) || atual.fornecedor || "Despesa"),
        data_movimento: (data || core.hojeLocal()) + "T12:00:00",
        dia_operacao: data || core.hojeLocal(),
        aprovado_caixa: true,
        excluir_do_saldo: false,
        estornado: false,
        origem_chave: "novo-lancamento-" + atual.id,
      });
    }
    return movId;
  }

  function serieDaDespesa(serieId) {
    return payables().filter((p) => p && String(p.serie_recorrencia_id) === String(serieId));
  }

  function configDaSerieTela(serieId) {
    const salva = (ui.extra.recorrencias || []).find((c) => String(c.id) === String(serieId));
    if (salva) return salva;
    const rows = serieDaDespesa(serieId).filter((p) => !p.cancelado).sort((a, b) => String(a.data_vencimento || "").localeCompare(String(b.data_vencimento || "")));
    const ultima = rows[rows.length - 1] || {};
    return {
      id: serieId,
      descricao: core.textoLimpo(ultima.descricao),
      fornecedor: ultima.fornecedor || "",
      payable_category: ultima.payable_category || "",
      valor: ultima.valor,
      recorrencia: core.recorrenciaDespesa(ultima) || "mensal",
      dia_vencimento: Number(String(ultima.data_vencimento || "").slice(8, 10) || 1),
      data_inicial: rows[0] ? rows[0].data_vencimento : "",
      data_final: "",
      ativo: true,
      valor_vigente_desde: "",
    };
  }

  function descricaoComTexto(atual, texto) {
    const s = String(atual || "");
    if (!s.startsWith("[[finmeta:")) return texto;
    const fim = s.indexOf("]]");
    return fim >= 0 ? `${s.slice(0, fim + 2)} ${texto}` : texto;
  }

  function tabelaPagar(rows, historico) {
    const idsExibidos = rows.filter((p) => core.saldoPagar(p) > 0.009).map((p) => String(p.id));
    const todosMarcados = idsExibidos.length > 0 && idsExibidos.every((id) => ui.lotePagar.has(id));
    const colunas = historico ? 8 : 8;
    return `<div class="fin-est-table-wrap fin-table-desktop"><table class="fin-est-table"><thead><tr>
        ${historico ? "" : `<th><input type="checkbox" data-pagar-sel-todos ${todosMarcados ? "checked" : ""} aria-label="Marcar ou desmarcar as contas a pagar"></th>`}
        <th>Descrição</th><th>Fornecedor</th><th>Categoria</th><th>Vencimento</th>${historico ? "<th>Pagamento</th>" : ""}<th class="fin-num">Valor</th><th>Status</th><th>Ações</th>
      </tr></thead>
      ${htmlTabelaPorMes(
        rows,
        historico ? 8 : 8,
        (p) => p.data_vencimento,
        (p) => {
          const saldo = core.saldoPagar(p);
          const aberto = saldo > 0.009;
          const situacao = rotuloPagarTela(p);
          return `<tr class="${classePagar(situacao)}">
              ${historico ? "" : `<td>${aberto ? `<input type="checkbox" data-pagar-sel="${esc(p.id)}" ${ui.lotePagar.has(String(p.id)) ? "checked" : ""} aria-label="Selecionar conta a pagar">` : ""}</td>`}
              <td>${esc(core.textoLimpo(p.descricao) || "—")}</td>
              <td>${esc(p.fornecedor || "—")}</td>
              <td>${esc(p.payable_category || "—")}</td>
              <td>${esc(core.dataBr(p.data_vencimento))}</td>
              ${historico ? `<td>${esc(core.textoDataPagamento(p))}</td>` : ""}
              <td class="fin-num">${esc(core.money(aberto ? saldo : p.valor))}</td>
              <td>${pill(situacao === "Pago" ? "PAGO" : situacao)}</td>
              <td class="fin-est-actions">${acoesPagar(p, aberto)}</td>
            </tr>`;
        },
        `<tr><td colspan="${colunas}"><div class="fin-empty">${historico ? "Nenhuma conta paga neste filtro." : "Nenhuma obrigação neste filtro."}</div></td></tr>`
      )}
      </table></div>
      <div class="fin-cards-mobile">
        ${htmlCartoesPorMes(
          rows,
          (p) => p.data_vencimento,
          (p) => {
            const saldo = core.saldoPagar(p);
            const aberto = saldo > 0.009;
            const situacao = rotuloPagarTela(p);
            return `<article class="fin-row-card ${classePagar(situacao)}">
                <header>
                  <label>${!historico && aberto ? `<input type="checkbox" data-pagar-sel="${esc(p.id)}" ${ui.lotePagar.has(String(p.id)) ? "checked" : ""}>` : ""} ${esc(core.textoLimpo(p.descricao) || "Despesa")}</label>
                  ${pill(situacao === "Pago" ? "PAGO" : situacao)}
                </header>
                <div class="fin-card-meta">${esc(p.fornecedor || "Sem fornecedor")} · ${esc(p.payable_category || "Sem categoria")}</div>
                <div class="fin-card-meta">Vencimento ${esc(core.dataBr(p.data_vencimento))}</div>
                ${historico ? `<div class="fin-card-meta">Pagamento ${esc(core.textoDataPagamento(p))}</div>` : ""}
                <div class="fin-card-value">${esc(core.money(aberto ? saldo : p.valor))}</div>
                <div class="fin-est-actions">${acoesPagar(p, aberto)}</div>
              </article>`;
          },
          `<div class="fin-empty">${historico ? "Nenhuma conta paga neste filtro." : "Nenhuma obrigação neste filtro."}</div>`
        )}
      </div>`;
  }

  function listaCadastroRecorrente(encerradas) {
    return (ui.extra.recorrencias || [])
      .filter((c) => (encerradas ? c.ativo === false : c.ativo !== false))
      .slice()
      .sort((a, b) => String(a.descricao || "").localeCompare(String(b.descricao || ""), "pt-BR"));
  }

  function acoesCadastroRecorrente(c) {
    const situacao = c && c.ativo === false ? "ATIVAR" : "DESATIVAR";
    return `<button type="button" data-pagar-editar="${esc(c.id)}">EDITAR</button>
      <button type="button" class="fin-btn-danger" data-pagar-apagar="${esc(c.id)}">APAGAR</button>
      <button type="button" data-pagar-alternar="${esc(c.id)}">${situacao}</button>`;
  }

  function tabelaCadastroRecorrente(encerradas) {
    const rows = listaCadastroRecorrente(encerradas);
    const hoje = core.hojeLocal();
    const vazio = `<div class="fin-empty">${encerradas ? "Nenhuma recorrência encerrada." : "Nenhum cadastro ativo de despesa recorrente."}</div>`;
    if (!rows.length) {
      return `<div class="fin-cadastro-recorrente">${vazio}</div>`;
    }
    return `<div class="fin-cadastro-recorrente">
      <div class="fin-est-table-wrap fin-table-desktop"><table class="fin-est-table"><thead><tr>
        <th>Descrição</th><th>Fornecedor</th><th>Categoria</th><th class="fin-num">Valor atual</th><th>Periodicidade</th><th>Dia do vencimento</th><th>Próximo vencimento</th><th>Situação</th><th>Ações</th>
      </tr></thead><tbody>
        ${rows
          .map((c) => {
            const proximo = core.proximoVencimentoCadastro(payables(), c, hoje);
            return `<tr>
              <td>${esc(c.descricao || "—")}</td>
              <td>${esc(c.fornecedor || "—")}</td>
              <td>${esc(c.payable_category || "—")}</td>
              <td class="fin-num">${esc(core.money(c.valor))}</td>
              <td>${esc(c.recorrencia || "—")}</td>
              <td>${esc(c.dia_vencimento || "—")}</td>
              <td>${esc(proximo ? core.dataBr(proximo) : "—")}</td>
              <td>${pill(c.ativo === false ? "Inativa" : "Ativa")}</td>
              <td class="fin-est-actions">${acoesCadastroRecorrente(c)}</td>
            </tr>`;
          })
          .join("")}
      </tbody></table></div>
      <div class="fin-cards-mobile">
        ${rows
          .map((c) => {
            const proximo = core.proximoVencimentoCadastro(payables(), c, hoje);
            return `<article class="fin-row-card">
              <header><strong>${esc(c.descricao || "Cadastro")}</strong>${pill(c.ativo === false ? "Inativa" : "Ativa")}</header>
              <div class="fin-card-meta">${esc(c.fornecedor || "Sem fornecedor")} · ${esc(c.payable_category || "Sem categoria")}</div>
              <div class="fin-card-meta">${esc(c.recorrencia || "—")} · dia ${esc(c.dia_vencimento || "—")}</div>
              <div class="fin-card-meta">Próximo vencimento ${esc(proximo ? core.dataBr(proximo) : "—")}</div>
              <div class="fin-card-value">${esc(core.money(c.valor))}</div>
              <div class="fin-est-actions">${acoesCadastroRecorrente(c)}</div>
            </article>`;
          })
          .join("")}
      </div>
    </div>`;
  }

  function renderGerenciarRecorrencias() {
    return `<div class="fin-recorrencias-tela">
      <div class="fin-recorrencias-entrada">
        <div>
          <h3 class="fin-est-subtitle">GERENCIAR RECORRÊNCIAS</h3>
          <p>Cadastros originais das despesas recorrentes. Conta paga e histórico permanecem.</p>
        </div>
        <div class="fin-est-actions">
          <button type="button" data-voltar-pagar="1">Voltar para Contas a pagar</button>
          <button type="button" class="fin-btn-primary" data-est-acao="nova-recorrencia">NOVA RECORRÊNCIA</button>
        </div>
      </div>
      ${tabelaCadastroRecorrente(false)}
      <h3 class="fin-est-subtitle">Encerradas</h3>
      <div class="fin-est-note">A recorrência encerrada sai da lista ativa. Conta paga, Caixa e histórico permanecem.</div>
      ${tabelaCadastroRecorrente(true)}
    </div>`;
  }

  function renderPagar() {
    if (ui.gerenciarRecorrencias) return renderGerenciarRecorrencias();
    const rows = listaPagar();
    const historico = listaPagarHistorico();
    const abertas = listaPagarAberta();
    const proximas = abertas.filter((p) => core.proximaDoVencimentoPagar(p));
    const ind = core.indicadoresContasPagar(payables());
    const fornecedores = payables().map((p) => p.fornecedor || "");
    const categorias = payables().map((p) => p.payable_category || "");
    const filtroPago = ui.situacao === "Pago";
    return `<div class="fin-mini-kpis">
        <div class="fin-mini-kpi is-wait"><span>Em aberto</span><strong>${esc(core.money(ind.geral))}</strong></div>
        <div class="fin-mini-kpi is-late"><span>Vencido</span><strong>${esc(core.money(ind.atraso))}</strong></div>
        <div class="fin-mini-kpi is-soon"><span>Próximas em 30 dias</span><strong>${esc(String(proximas.length))}</strong></div>
        <div class="fin-mini-kpi is-out"><span>Pago no mês</span><strong>${esc(core.money(pagoNoMes(mesSelecionado())))}</strong></div>
        <div class="fin-mini-kpi is-wait"><span>Pendentes</span><strong>${esc(String(abertas.length))}</strong></div>
      </div>
      <div class="fin-est-note">Pendentes do mês atual e dos meses anteriores. Meses futuros ficam fora desta lista e destes totais. O histórico das pagas permanece abaixo.</div>
      <div class="fin-filter-panel" ${ui.filtrosAbertos ? "" : "hidden"}>
        <div class="fin-est-toolbar">
          <input type="search" data-est-busca placeholder="Fornecedor, descrição ou categoria" value="${esc(ui.busca)}">
          <select data-est-fornecedor>${opcoesUnicas(fornecedores, ui.fornecedor, "Fornecedor")}</select>
          <select data-est-categoria>${opcoesUnicas(categorias, ui.categoria, "Categoria")}</select>
          <select data-est-situacao>
            <option value="todos" ${ui.situacao === "todos" ? "selected" : ""}>Pendentes</option>
            <option value="Pendente" ${ui.situacao === "Pendente" ? "selected" : ""}>Pendente</option>
            <option value="Vencido" ${ui.situacao === "Vencido" ? "selected" : ""}>Vencido</option>
            <option value="Próxima" ${ui.situacao === "Próxima" ? "selected" : ""}>Próxima do vencimento</option>
            <option value="Pago" ${ui.situacao === "Pago" ? "selected" : ""}>Pago</option>
          </select>
          <button type="button" data-est-limpar="1">Limpar filtros</button>
        </div>
      </div>
      <div class="fin-lancamento-entrada">
        <p>Despesa avulsa, sem recorrência. O lançamento entra na lista na hora.</p>
        <button type="button" class="fin-btn-lancamento" data-est-acao="novo-lancamento">+ NOVO LANÇAMENTO</button>
      </div>
      <div class="fin-recorrencias-entrada">
        <p>Cadastros originais das despesas que se repetem.</p>
        <button type="button" class="fin-btn-primary" data-gerenciar-recorrencias="1">GERENCIAR RECORRÊNCIAS</button>
      </div>
      ${filtroPago ? "" : resumoLotePagar()}
      ${filtroPago ? "" : tabelaPagar(rows, false)}
      <h3 class="fin-est-subtitle">Histórico das pagas</h3>
      ${tabelaPagar(filtroPago ? rows : historico, true)}`;
  }

  function faixaCaixa() {
    if (ui.periodo === "personalizado" && (ui.custom.de || ui.custom.ate)) return core.periodo("personalizado", ui.custom);
    if (ui.periodo && ui.periodo !== "mes") return core.periodo(ui.periodo, ui.custom);
    return faixaMes(mesCaixa());
  }

  function linhasCaixa() {
    const faixa = faixaCaixa();
    const q = ui.busca.trim().toLowerCase();
    return cash()
      .filter((m) => core.movimentoRealizado(m) && !m.estorno_de && !m.estornado)
      .filter((m) => core.dentro(diaBrasil(m.data_movimento), faixa))
      .filter((m) => {
        if (ui.tipoCaixa === "entrada" && !core.ehEntrada(m)) return false;
        if (ui.tipoCaixa === "saida" && core.ehEntrada(m)) return false;
        if (ui.categoria && categoriaCaixa(m) !== ui.categoria) return false;
        if (!q) return true;
        const info = core.ehEntrada(m) ? recebimentoDe(m) : { rec: null, vehicle: null };
        const ref = info.rec ? rppDe(info.rec, info.vehicle) : "";
        return `${core.textoLimpo(m.descricao)} ${categoriaCaixa(m)} ${ref}`.toLowerCase().includes(q);
      })
      .map((m) => ({ m, dia: diaBrasil(m.data_movimento), bruto: String(m.data_movimento || "") }))
      .sort((a, b) => b.dia.localeCompare(a.dia) || b.bruto.localeCompare(a.bruto))
      .map((linha) => linha.m);
  }

  function resumoCaixaMes(mes) {
    let anterior = 0;
    let entradas = 0;
    let saidas = 0;
    cash().forEach((m) => {
      if (!core.movimentoRealizado(m) || m.estornado || m.estorno_de) return;
      const dia = diaBrasil(m.data_movimento);
      if (!dia) return;
      const valor = Number(m.valor || 0);
      const entrada = core.ehEntrada(m);
      if (dia < `${mes}-01`) anterior = core.round(anterior + (entrada ? valor : -valor));
      else if (dia.slice(0, 7) === mes) {
        if (entrada) entradas = core.round(entradas + valor);
        else saidas = core.round(saidas + valor);
      }
    });
    return { anterior, entradas, saidas, atual: core.round(anterior + entradas - saidas) };
  }

  function categoriaCaixa(m) {
    if (core.ehEntrada(m)) {
      const rec = receivables().find((r) => String(r.id) === String(m.conta_id));
      return (rec && rec.receivable_category) || "Recebimento";
    }
    const pag = payables().find((p) => String(p.id) === String(m.conta_id));
    return (pag && pag.payable_category) || "Pagamento";
  }

  function acoesCaixa(m, entrada, vehicle) {
    return `${entrada ? `<button type="button" data-fluxo-editar-receb="${esc(m.id)}">Editar</button>` : ""}
      <button type="button" data-fluxo-voltar-pago="${esc(m.id)}">Voltar</button>
      ${ehAdministrador() && vehicle ? `<button type="button" class="fin-btn-danger" data-fluxo-apagar-veiculo="${esc(vehicle.id)}">Apagar</button>` : ""}`;
  }

  function referenciaCaixa(m) {
    if (!core.ehEntrada(m)) {
      const pag = payables().find((p) => String(p.id) === String(m.conta_id));
      return (pag && (pag.fornecedor || core.textoLimpo(pag.descricao))) || "—";
    }
    const info = recebimentoDe(m);
    return info.rec ? rppDe(info.rec, info.vehicle) : "—";
  }

  function renderCaixa() {
    const mes = mesCaixa();
    const linhas = linhasCaixa();
    const resumo = resumoCaixaMes(mes);
    const categorias = cash()
      .filter((m) => core.movimentoRealizado(m) && !m.estorno_de && !m.estornado && diaBrasil(m.data_movimento).slice(0, 7) === mes)
      .map((m) => categoriaCaixa(m));
    return `<div class="fin-mini-kpis">
        <div class="fin-mini-kpi"><span>Saldo anterior</span><strong>${esc(core.money(resumo.anterior))}</strong></div>
        <div class="fin-mini-kpi is-in"><span>Entradas</span><strong>${esc(core.money(resumo.entradas))}</strong></div>
        <div class="fin-mini-kpi is-out"><span>Saídas</span><strong>${esc(core.money(resumo.saidas))}</strong></div>
        <div class="fin-mini-kpi"><span>Saldo atual</span><strong>${esc(core.money(resumo.atual))}</strong></div>
      </div>
      <div class="fin-filter-panel" ${ui.filtrosAbertos ? "" : "hidden"}>
        <div class="fin-est-toolbar">
          <input type="search" data-est-busca placeholder="Descrição, categoria ou RPP" value="${esc(ui.busca)}">
          <select data-est-periodo-caixa>
            <option value="mes" ${ui.periodo === "mes" ? "selected" : ""}>Mês selecionado</option>
            <option value="hoje" ${ui.periodo === "hoje" ? "selected" : ""}>Hoje</option>
            <option value="semana" ${ui.periodo === "semana" ? "selected" : ""}>Esta semana</option>
            <option value="mes_anterior" ${ui.periodo === "mes_anterior" ? "selected" : ""}>Mês anterior</option>
            <option value="ano" ${ui.periodo === "ano" ? "selected" : ""}>Este ano</option>
            <option value="personalizado" ${ui.periodo === "personalizado" ? "selected" : ""}>Período personalizado</option>
          </select>
          ${
            ui.periodo === "personalizado"
              ? `<input type="date" data-est-de value="${esc(ui.custom.de)}"><input type="date" data-est-ate value="${esc(ui.custom.ate)}">`
              : ""
          }
          <select data-est-categoria>${opcoesUnicas(categorias, ui.categoria, "Categoria")}</select>
          <select data-est-tipo-caixa>
            <option value="todos" ${ui.tipoCaixa === "todos" ? "selected" : ""}>Todos os tipos</option>
            <option value="entrada" ${ui.tipoCaixa === "entrada" ? "selected" : ""}>Entrada</option>
            <option value="saida" ${ui.tipoCaixa === "saida" ? "selected" : ""}>Saída</option>
          </select>
          <button type="button" data-est-limpar="1">Limpar filtros</button>
        </div>
      </div>
      <div class="fin-est-table-wrap fin-table-desktop"><table class="fin-est-table fin-est-fluxo fin-est-fluxo-caixa"><thead><tr>
        <th>Data</th><th>Descrição</th><th>Categoria</th><th>Referência/RPP</th><th class="fin-num">Valor</th><th>Tipo</th><th>Ações</th>
      </tr></thead>
      ${htmlTabelaPorMes(
        linhas,
        7,
        (m) => diaBrasil(m.data_movimento),
        (m) => {
          const entrada = core.ehEntrada(m);
          const info = entrada ? recebimentoDe(m) : { vehicle: null };
          const desc = core.textoLimpo(m.descricao) || (entrada ? "Recebimento" : "Pagamento");
          return `<tr>
              <td>${esc(core.dataBr(diaBrasil(m.data_movimento)))}</td>
              <td>${esc(desc)}</td>
              <td>${esc(categoriaCaixa(m))}</td>
              <td>${esc(referenciaCaixa(m))}</td>
              <td class="fin-num ${entrada ? "fin-in" : "fin-out"}">${entrada ? "+" : "−"} ${esc(core.money(m.valor))}</td>
              <td>${pill(entrada ? "Entrada" : "Saída")}</td>
              <td class="fin-est-actions">${acoesCaixa(m, entrada, info.vehicle)}</td>
            </tr>`;
        },
        `<tr><td colspan="7" class="fin-est-vazio"><div class="fin-empty">Nenhuma movimentação neste período.</div></td></tr>`
      )}
      </table></div>
      <div class="fin-cards-mobile">
        ${htmlCartoesPorMes(
          linhas,
          (m) => diaBrasil(m.data_movimento),
          (m) => {
            const entrada = core.ehEntrada(m);
            const info = entrada ? recebimentoDe(m) : { vehicle: null };
            const desc = core.textoLimpo(m.descricao) || (entrada ? "Recebimento" : "Pagamento");
            return `<article class="fin-row-card">
                <header>
                  <strong>${esc(desc)}</strong>
                  ${pill(entrada ? "Entrada" : "Saída")}
                </header>
                <div class="fin-card-meta">${esc(core.dataBr(diaBrasil(m.data_movimento)))} · ${esc(categoriaCaixa(m))}</div>
                <div class="fin-card-meta">${esc(referenciaCaixa(m))}</div>
                <div class="fin-card-value ${entrada ? "fin-in" : "fin-out"}">${entrada ? "+" : "−"} ${esc(core.money(m.valor))}</div>
                <div class="fin-est-actions">${acoesCaixa(m, entrada, info.vehicle)}</div>
              </article>`;
          },
          `<div class="fin-empty">Nenhuma movimentação neste período.</div>`
        )}
      </div>`;
  }

  function clientesCaderneta() {
    const nomes = new Set();
    receivables().forEach((r) => nomes.add(clienteDe(r)));
    (state().partners || []).forEach((p) => {
      if (p.nome) nomes.add(p.nome);
    });
    return Array.from(nomes).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  function cobrancasCliente(nome) {
    return receivables().filter((r) => clienteDe(r) === nome);
  }

  function renderCaderneta() {
    const nomes = clientesCaderneta();
    if (!ui.cliente && nomes[0]) ui.cliente = nomes[0];
    const lista = cobrancasCliente(ui.cliente);
    const api = sit();
    const faturado = lista.filter((r) => !r.cancelado).reduce((s, r) => core.round(s + (api ? api.valorFaturado(r) : 0)), 0);
    const recebido = lista.reduce((s, r) => core.round(s + (api ? api.valorRecebido(r) : 0)), 0);
    const aberto = lista.reduce((s, r) => core.round(s + (api ? api.saldo(r) : 0)), 0);
    const hoje = core.hojeLocal();
    const vencido = lista
      .filter((r) => api && api.saldo(r) > 0.009 && vencimentoReceber(r) && vencimentoReceber(r) < hoje)
      .reduce((s, r) => core.round(s + api.saldo(r)), 0);
    const placas = new Set();
    lista.forEach((r) => {
      const v = veiculoDe(r.vehicle_id);
      if (v && v.placa) placas.add(v.placa);
    });
    const pagamentos = cash().filter((m) => core.ehEntrada(m) && lista.some((r) => String(r.id) === String(m.conta_id) || String(m.descricao || "").includes(String(r.id))));
    return `<div class="fin-est-toolbar">
        <select data-est-cliente>${nomes.map((n) => `<option ${n === ui.cliente ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
        <button type="button" data-est-acao="caderneta-pagar">Receber selecionadas</button>
        <button type="button" data-est-acao="caderneta-print">Imprimir extrato</button>
        <button type="button" data-est-acao="caderneta-export">Exportar extrato</button>
      </div>
      <div class="fin-est-kpis">
        <div class="fin-est-kpi"><span>Total faturado</span><strong>${esc(core.money(faturado))}</strong></div>
        <div class="fin-est-kpi is-in"><span>Total recebido</span><strong>${esc(core.money(recebido))}</strong></div>
        <div class="fin-est-kpi is-wait"><span>Total em aberto</span><strong>${esc(core.money(aberto))}</strong></div>
        <div class="fin-est-kpi is-late"><span>Total vencido</span><strong>${esc(core.money(vencido))}</strong></div>
        <div class="fin-est-kpi"><span>Saldo devedor</span><strong>${esc(core.money(aberto))}</strong></div>
      </div>
      <p class="fin-est-note">Veículos vinculados: ${esc(Array.from(placas).join(", ") || "nenhum")}.</p>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr>
        <th></th><th>Placa</th><th>Descrição</th><th>Vencimento</th><th>Saldo</th><th>Situação</th>
      </tr></thead><tbody>
      ${lista
        .map((r) => {
          const v = veiculoDe(r.vehicle_id);
          const saldo = api ? api.saldo(r) : 0;
          return `<tr>
            <td>${saldo > 0.009 ? `<input type="checkbox" data-est-sel="${esc(r.id)}" ${ui.selecionados.has(String(r.id)) ? "checked" : ""}>` : ""}</td>
            <td>${esc((v && v.placa) || "—")}</td>
            <td>${esc(descricaoReceber(r))}</td>
            <td>${esc(core.dataBr(vencimentoReceber(r)))}</td>
            <td>${esc(core.money(saldo))}</td>
            <td>${pill(core.situacaoReceber(r, api))}</td>
          </tr>`;
        })
        .join("") || `<tr><td colspan="6">Nenhuma cobrança para este cliente.</td></tr>`}
      </tbody></table></div>
      <h3>Pagamentos</h3>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>
      ${pagamentos.map((m) => `<tr><td>${esc(core.dataBr(m.data_movimento))}</td><td>${esc(core.textoLimpo(m.descricao))}</td><td>${esc(core.money(m.valor))}</td></tr>`).join("") || `<tr><td colspan="3">Nenhum pagamento registrado.</td></tr>`}
      </tbody></table></div>`;
  }

  function renderConciliacao() {
    const pendentes = (ui.extra.conciliacao || []).filter((l) => l.situacao === "PENDENTE");
    return `<div class="fin-est-note">A integração bancária por API ainda não está disponível. Importe o extrato em OFX ou CSV. A conciliação não cria um segundo lançamento quando o movimento já existe no caixa.</div>
      <div class="fin-est-toolbar">
        <select data-est-conta>${opcoesConta(ui.contaId)}</select>
        <input type="file" data-est-extrato accept=".ofx,.csv,text/csv">
      </div>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr>
        <th>Data</th><th>Descrição</th><th>Tipo</th><th>Valor</th><th>Sugestão</th><th>Ações</th>
      </tr></thead><tbody>
      ${
        pendentes
          .map((l) => {
            const sug = core.sugerir(l, cash());
            return `<tr>
              <td>${esc(core.dataBr(l.data_movimento))}</td>
              <td>${esc(l.descricao || "—")}</td>
              <td>${l.tipo === "ENTRADA" ? "Entrada" : "Saída"}</td>
              <td>${esc(core.money(l.valor))}</td>
              <td>${sug ? esc(core.textoLimpo(sug.movimento.descricao)) : "Sem correspondência"}</td>
              <td>
                ${sug ? `<button type="button" data-est-conciliar="${esc(l.id)}" data-mov="${esc(sug.movimento.id)}">Conciliar sugestão</button>` : ""}
                <button type="button" data-est-conciliar-manual="${esc(l.id)}">Conciliar</button>
              </td>
            </tr>`;
          })
          .join("") || `<tr><td colspan="6">Nenhum movimento pendente de conciliação.</td></tr>`
      }
      </tbody></table></div>`;
  }

  function linhasRelatorio() {
    const api = sit();
    const p = faixa();
    const id = ui.relatorio;
    if (id === "fluxo_realizado") {
      return {
        titulo: "Fluxo de caixa realizado",
        regime: "Regime de caixa: só entra o que já foi recebido ou pago.",
        headers: ["Data", "Descrição", "Entrada", "Saída"],
        rows: cash()
          .filter((m) => core.movimentoRealizado(m) && core.dentro(m.data_movimento, p) && !core.ehTransferencia(m))
          .map((m) => [core.dataBr(m.data_movimento), core.textoLimpo(m.descricao), core.ehEntrada(m) ? core.money(m.valor) : "", core.ehEntrada(m) ? "" : core.money(m.valor)]),
      };
    }
    if (id === "fluxo_previsto") {
      const receber = receivables()
        .filter((r) => api && api.saldo(r) > 0.009 && core.dentro(vencimentoReceber(r), p))
        .map((r) => [core.dataBr(vencimentoReceber(r)), "A receber — " + clienteDe(r), core.money(api.saldo(r)), ""]);
      const pagar = payables()
        .filter((x) => core.saldoPagar(x) > 0.009 && core.dentro(x.data_vencimento, p))
        .map((x) => [core.dataBr(x.data_vencimento), "A pagar — " + core.textoLimpo(x.descricao), "", core.money(core.saldoPagar(x))]);
      return { titulo: "Fluxo de caixa previsto", regime: "Regime de caixa previsto: títulos em aberto pelo vencimento.", headers: ["Vencimento", "Descrição", "Entrada", "Saída"], rows: receber.concat(pagar) };
    }
    if (id === "dre") {
      const receitas = receivables()
        .filter((r) => !r.cancelado && core.dentro(lancamentoReceber(r), p))
        .reduce((s, r) => core.round(s + (api ? api.valorFaturado(r) : 0)), 0);
      const despesas = payables()
        .filter((x) => !x.cancelado && core.dentro(x.data_lancamento || x.created_at || x.data_vencimento, p))
        .reduce((s, x) => core.round(s + Number(x.valor || 0)), 0);
      return {
        titulo: "DRE gerencial",
        regime: "Regime de competência: faturamento e despesas pela data do lançamento, mesmo sem recebimento ou pagamento.",
        headers: ["Conta", "Valor"],
        rows: [
          ["Receitas", core.money(receitas)],
          ["Despesas", core.money(despesas)],
          ["Resultado", core.money(core.round(receitas - despesas))],
        ],
      };
    }
    if (id === "faturamento") {
      return {
        titulo: "Faturamento por período",
        regime: "Regime de competência.",
        headers: ["Data", "Cliente", "Valor"],
        rows: receivables()
          .filter((r) => !r.cancelado && core.dentro(lancamentoReceber(r), p))
          .map((r) => [core.dataBr(lancamentoReceber(r)), clienteDe(r), core.money(api ? api.valorFaturado(r) : r.valor)]),
      };
    }
    if (id === "receitas_cat" || id === "despesas_cat") {
      const mapa = {};
      if (id === "receitas_cat") {
        receivables().forEach((r) => {
          if (r.cancelado || !core.dentro(lancamentoReceber(r), p)) return;
          const nome = r.receivable_category || "Sem categoria";
          mapa[nome] = core.round((mapa[nome] || 0) + (api ? api.valorFaturado(r) : 0));
        });
      } else {
        payables().forEach((x) => {
          if (x.cancelado) return;
          const nome = x.payable_category || "Sem categoria";
          mapa[nome] = core.round((mapa[nome] || 0) + Number(x.valor || 0));
        });
      }
      return {
        titulo: id === "receitas_cat" ? "Receitas por categoria" : "Despesas por categoria",
        regime: "Regime de competência.",
        headers: ["Categoria", "Valor"],
        rows: Object.keys(mapa).map((nome) => [nome, core.money(mapa[nome])]),
      };
    }
    if (id === "inadimplencia") {
      const hoje = core.hojeLocal();
      return {
        titulo: "Inadimplência",
        regime: "Saldo em aberto com vencimento anterior a hoje.",
        headers: ["Cliente", "Vencimento", "Saldo"],
        rows: receivables()
          .filter((r) => api && api.saldo(r) > 0.009 && vencimentoReceber(r) && vencimentoReceber(r) < hoje)
          .map((r) => [clienteDe(r), core.dataBr(vencimentoReceber(r)), core.money(api.saldo(r))]),
      };
    }
    if (id === "centro") {
      const mapa = {};
      payables().forEach((x) => {
        if (x.cancelado) return;
        const nome = x.centro_custo || "Sem centro de custo";
        mapa[nome] = core.round((mapa[nome] || 0) + Number(x.valor || 0));
      });
      return { titulo: "Resultado por centro de custo", regime: "Despesas lançadas por centro de custo.", headers: ["Centro de custo", "Despesas"], rows: Object.keys(mapa).map((n) => [n, core.money(mapa[n])]) };
    }
    const mapa = {};
    receivables().forEach((r) => {
      if (r.cancelado) return;
      const nome = clienteDe(r);
      if (!mapa[nome]) mapa[nome] = { fat: 0, rec: 0, saldo: 0 };
      mapa[nome].fat = core.round(mapa[nome].fat + (api ? api.valorFaturado(r) : 0));
      mapa[nome].rec = core.round(mapa[nome].rec + (api ? api.valorRecebido(r) : 0));
      mapa[nome].saldo = core.round(mapa[nome].saldo + (api ? api.saldo(r) : 0));
    });
    return {
      titulo: "Relatório por cliente ou parceiro",
      regime: "Faturado, recebido e saldo de cada responsável.",
      headers: ["Cliente", "Faturado", "Recebido", "Saldo"],
      rows: Object.keys(mapa).map((n) => [n, core.money(mapa[n].fat), core.money(mapa[n].rec), core.money(mapa[n].saldo)]),
    };
  }

  function renderRelatorios() {
    const rel = linhasRelatorio();
    const opcoes = [
      ["fluxo_realizado", "Fluxo de caixa realizado"],
      ["fluxo_previsto", "Fluxo de caixa previsto"],
      ["dre", "DRE gerencial"],
      ["faturamento", "Faturamento por período"],
      ["receitas_cat", "Receitas por categoria"],
      ["despesas_cat", "Despesas por categoria"],
      ["inadimplencia", "Inadimplência"],
      ["centro", "Resultado por centro de custo"],
      ["cliente", "Cliente ou parceiro"],
    ];
    return `${filtrosPeriodo()}
      <div class="fin-est-toolbar">
        <select data-est-relatorio>${opcoes.map(([id, label]) => `<option value="${id}" ${ui.relatorio === id ? "selected" : ""}>${label}</option>`).join("")}</select>
        <button type="button" data-est-acao="rel-print">Imprimir</button>
        <button type="button" data-est-acao="rel-pdf">PDF</button>
        <button type="button" data-est-acao="rel-excel">Excel</button>
      </div>
      <div class="fin-est-note">${esc(rel.regime)}</div>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr>${rel.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rel.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${rel.headers.length}">Sem dados neste período.</td></tr>`}</tbody></table></div>`;
  }

  function blocoCadastro(titulo, itens, tipo) {
    return `<div class="fin-est-card"><h3>${esc(titulo)}</h3>
      <div class="fin-est-toolbar"><input data-est-novo="${tipo}" placeholder="Novo nome"><button type="button" data-est-add="${tipo}">Cadastrar</button></div>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><tbody>
      ${itens
        .map((item) => {
          const ativo = item.ativa !== false && item.ativo !== false;
          return `<tr><td>${esc(item.nome)}</td><td>${ativo ? "Ativo" : "Inativo"}</td><td>
            <button type="button" data-est-renomear="${tipo}" data-est-id="${esc(item.id)}">Editar</button>
            <button type="button" data-est-inativar="${tipo}" data-est-id="${esc(item.id)}">${ativo ? "Inativar" : "Reativar"}</button>
          </td></tr>`;
        })
        .join("")}
      </tbody></table></div></div>`;
  }

  function renderConfig() {
    const receitas = (ui.extra.categorias || []).filter((c) => c.tipo === "RECEITA");
    const despesas = (ui.extra.categorias || []).filter((c) => c.tipo === "DESPESA");
    return `<div class="fin-est-charts">
      ${blocoCadastro("Contas financeiras", ui.extra.contas || [], "conta")}
      ${blocoCadastro("Centros de custo", ui.extra.centros || [], "centro")}
      ${blocoCadastro("Categorias de receitas", receitas, "cat-receita")}
      ${blocoCadastro("Categorias de despesas", despesas, "cat-despesa")}
    </div>`;
  }

  function painelDashboard() {
    const api = sit();
    const mes = mesSelecionado();
    const faixa = faixaMes(mes);
    const saldo = cash().reduce((s, m) => {
      if (!core.movimentoRealizado(m)) return s;
      return core.round(s + (core.ehEntrada(m) ? Number(m.valor || 0) : -Number(m.valor || 0)));
    }, 0);
    const abertas = listaReceberAberta();
    const aReceber = abertas.reduce((s, r) => core.round(s + (api ? api.saldo(r) : 0)), 0);
    const hoje = core.hojeLocal();
    const receberVencido = abertas
      .filter((r) => vencimentoReceber(r) && vencimentoReceber(r) < hoje)
      .reduce((s, r) => core.round(s + (api ? api.saldo(r) : 0)), 0);
    const pagar = core.indicadoresContasPagar(payables());
    const resumo = resumoCaixaMes(mes);
    const resultado = core.round(resumo.entradas - resumo.saidas);
    const cards = [
      ["saldo", "caixa", "Saldo em Caixa", saldo, "Somente entradas e saídas realizadas", saldo < 0 ? "Saldo negativo" : "Dinheiro disponível", ""],
      ["a_receber", "receber", "Contas a Receber", aReceber, `${abertas.length} faturada(s) ainda não recebida(s), todos os meses`, receberVencido > 0 ? `${core.money(receberVencido)} vencido` : "Nada vencido", receberVencido > 0 ? "is-late" : "is-wait"],
      ["desp_pagar", "pagar", "Contas a Pagar", pagar.geral, "Despesas pendentes do mês atual e anteriores", pagar.atraso > 0 ? `${core.money(pagar.atraso)} vencido` : "Nada vencido", pagar.atraso > 0 ? "is-late" : "is-wait"],
      ["resultado", "resultado", "Resultado do Mês", resultado, `${rotuloMes(mes)} · entradas menos saídas realizadas`, resultado < 0 ? "Mês negativo" : "Mês positivo", resultado < 0 ? "is-out" : "is-in"],
    ];
    return `<div class="fin-dash">${cards
      .map(
        ([id, ico, titulo, valor, complemento, situacao, cls]) =>
          `<button type="button" class="fin-dash-card ${cls}" data-est-kpi="${id}">
            <div class="fin-dash-top">${icone(ico)}<span class="fin-dash-label">${esc(titulo)}</span></div>
            <strong>${esc(core.money(valor))}</strong>
            <em>${esc(complemento)}</em>
            <em>${esc(situacao)}</em>
          </button>`
      )
      .join("")}</div>`;
  }

  function acoesRapidas() {
    if (ui.vista === "pagar") {
      return `<button type="button" class="fin-btn-lancamento" data-est-acao="novo-lancamento">+ NOVO LANÇAMENTO</button>
        <button type="button" class="fin-btn-primary" data-est-acao="nova-despesa">Nova despesa</button>
        <button type="button" class="fin-btn-primary" data-gerenciar-recorrencias="1">GERENCIAR RECORRÊNCIAS</button>
        <button type="button" data-est-acao="gerar-recorrente">Gerar recorrentes do mês</button>`;
    }
    if (ui.vista === "receber") {
      return `<button type="button" class="fin-btn-primary" data-est-acao="nova-receita">Nova receita</button>`;
    }
    return "";
  }

  function dataVeiculo(value) {
    const dia = diaBrasil(value);
    if (!dia) return "—";
    const data = new Date(value);
    if (Number.isNaN(data.getTime()) || /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return core.dataBr(dia);
    const hora = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(data);
    return `${core.dataBr(dia)} ${hora}`;
  }

  function statusVeiculo(v) {
    const s = String((v && v.status) || "").toUpperCase();
    if (s === "NO_PATIO") return "No pátio";
    if (s === "REMOVIDO") return "Removido";
    return s || "—";
  }

  function localizacaoVeiculo(v) {
    if (!v) return "—";
    if (v.data_saida || String(v.status || "").toUpperCase() === "REMOVIDO") return "Fora do pátio";
    return "No pátio";
  }

  function ciclosDaConsulta() {
    const consulta = ui.placaConsulta;
    if (core.normalizarPlaca(consulta).length < 2) return [];
    return veiculos()
      .filter((v) => v && core.placaCombinaBusca(v.placa, consulta))
      .slice()
      .sort((a, b) => String(b.data_entrada || "").localeCompare(String(a.data_entrada || "")));
  }

  function cobrancasDoCiclo(vehicleId) {
    return receivables().filter((r) => r && String(r.vehicle_id) === String(vehicleId));
  }

  function pagamentosDoCiclo(cobrancas) {
    const ids = new Set((cobrancas || []).map((r) => String(r.id)));
    return cash()
      .filter((m) => m && ids.has(String(m.conta_id)) && core.ehEntrada(m) && !m.estorno_de)
      .slice()
      .sort((a, b) => String(a.data_movimento || "").localeCompare(String(b.data_movimento || "")));
  }

  function resumoFinanceiroCiclo(cobrancas) {
    const api = sit();
    let cobrado = 0;
    let recebido = 0;
    let saldo = 0;
    let abertas = 0;
    (cobrancas || []).forEach((r) => {
      if (!r || r.cancelado) return;
      const faturado = api ? api.valorFaturado(r) : Number(r.valor || 0);
      const pago = api ? api.valorRecebido(r) : Number(r.valor_recebido || 0);
      const resto = api ? api.saldo(r) : Math.max(0, faturado - pago);
      cobrado = core.round(cobrado + faturado);
      recebido = core.round(recebido + pago);
      saldo = core.round(saldo + resto);
      if (resto > 0.009) abertas += 1;
    });
    let quitacao = "Sem cobrança";
    if ((cobrancas || []).some((r) => r && !r.cancelado)) quitacao = saldo <= 0.009 ? "Quitado" : "Em aberto";
    return { cobrado, recebido, saldo, abertas, quitacao };
  }

  function situacaoConsulta(v) {
    if (typeof window.patioConsultaSituacaoLabel === "function") return window.patioConsultaSituacaoLabel(v);
    return statusVeiculo(v);
  }

  function acoesPatioFicha(v) {
    if (typeof window.buildPatioVehicleActionsHtml !== "function") {
      return `<p class="fin-est-note">As ações do Pátio ficam disponíveis com o sistema aberto.</p>`;
    }
    const listContext = String(v.status || "").toUpperCase() === "REMOVIDO" ? "vrp" : "vnp";
    return `<div class="fin-placa-acoes-patio">${window.buildPatioVehicleActionsHtml(v, { listContext })}</div>`;
  }

  let placaFichaSeq = 0;

  async function abrirFichaPlaca(vehicleId) {
    const seq = ++placaFichaSeq;
    ui.placaFichaId = String(vehicleId || "");
    ui.placaCicloId = ui.placaFichaId;
    ui.placaEventos = [];
    ui.placaEventosCarregando = true;
    render();
    const client = sb();
    if (client && ui.placaFichaId) {
      const { data, error } = await client.from("vehicle_events").select("*").eq("vehicle_id", ui.placaFichaId).order("data_evento", { ascending: true });
      if (seq !== placaFichaSeq) return;
      if (!error) ui.placaEventos = data || [];
    }
    if (seq !== placaFichaSeq) return;
    ui.placaEventosCarregando = false;
    if (ui.placaFichaId) render();
  }

  function manterFinanceiroAberto() {
    const view = document.getElementById("viewFinanceiro");
    if (!view || !view.classList.contains("hidden")) return;
    const patio = document.getElementById("viewPatio");
    if (patio) patio.classList.add("hidden");
    view.classList.remove("hidden");
    document.body.classList.remove("app-module-patio");
    document.body.classList.add("app-module-finance");
    const titulo = document.getElementById("agPageTitle");
    if (titulo) titulo.textContent = "Financeiro";
  }

  async function executarAcaoPatioNaFicha(botao, ev) {
    if (typeof window.handleVnpVehicleAction !== "function") {
      alert("As ações do Pátio não estão disponíveis agora.");
      return;
    }
    await window.handleVnpVehicleAction(botao, ev);
    manterFinanceiroAberto();
    if (ui.placaFichaId) await abrirFichaPlaca(ui.placaFichaId);
    else render();
  }

  function renderBuscaPlaca() {
    const ciclos = ui.placaConsulta ? ciclosDaConsulta() : [];
    const ficha = ui.placaFichaId ? veiculos().find((v) => String(v.id) === String(ui.placaFichaId)) : null;
    let resultado = "";
    if (ui.placaFichaId) {
      resultado = ficha
        ? renderDetalhePlaca(ficha)
        : `<div class="fin-placa-ficha-topo"><button type="button" data-fin-placa-voltar="1">VOLTAR</button></div><p class="fin-empty">Este registro não está mais no cadastro.</p>`;
    } else if (ui.placaConsulta) {
      if (core.normalizarPlaca(ui.placaConsulta).length < 2) {
        resultado = `<p class="fin-est-note">Digite ao menos 2 caracteres da placa.</p>`;
      } else if (!ciclos.length) {
        resultado = `<p class="fin-empty">Nenhum veículo encontrado para ${esc(ui.placaConsulta)}.</p>`;
      } else {
        resultado = `<p class="fin-est-note">${ciclos.length === 1 ? "1 passagem encontrada. Clique na placa para abrir a ficha." : `${ciclos.length} passagens encontradas. Cada passagem fica separada. Clique na placa para abrir a ficha.`}</p>
          <div class="fin-placa-ciclos">${ciclos
            .map(
              (v) => `<button type="button" class="fin-placa-ciclo" data-fin-placa-ciclo="${esc(v.id)}">
                <strong>${esc(v.placa || "—")}</strong>
                <span>${esc(dataVeiculo(v.data_entrada))} → ${esc(v.data_saida ? dataVeiculo(v.data_saida) : "em aberto")}</span>
                <span>${esc(situacaoConsulta(v))} · ${esc([v.marca, v.modelo].filter(Boolean).join(" ") || "Veículo")}</span>
              </button>`
            )
            .join("")}</div>`;
      }
    }
    return `<section class="fin-placa-busca" aria-label="Buscar veículo por placa">
      <form data-fin-placa-form="1">
        <label for="finLocalizarVeiculo">Localizar veículo</label>
        <div class="fin-placa-campo">
          <input id="finLocalizarVeiculo" data-fin-placa-input="1" type="search" value="${esc(ui.buscaPlaca)}" placeholder="Placa completa ou parcial" autocomplete="off" spellcheck="false" />
          <button type="submit" aria-label="Buscar veículo por placa" title="Buscar">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </button>
        </div>
      </form>
      <div class="fin-placa-resultado">${resultado}</div>
    </section>`;
  }

  function renderDetalhePlaca(v) {
    const cobrancas = cobrancasDoCiclo(v.id);
    const resumo = resumoFinanceiroCiclo(cobrancas);
    const pagamentos = pagamentosDoCiclo(cobrancas);
    const api = sit();
    const proprietario = v.restituicao_responsavel_nome || v.responsavel_financeiro_nome || v.quem_trouxe || "—";
    const rpp = v.responsavel_financeiro_nome || nomeParceiro(v.patio_parceiro_id) || nomeParceiro(v.localizador_id) || "—";
    const financeira = nomeParceiro(v.financeira_id) || "—";
    const pendencias = cobrancas.filter((r) => r && !r.cancelado && api && api.saldo(r) > 0.009);
    const eventos = (ui.placaEventos || []).filter((evt) => String(evt.vehicle_id) === String(v.id));
    const historicoMov = [];
    if (v.data_entrada) historicoMov.push({ quando: v.data_entrada, texto: "Entrada no pátio" });
    eventos.forEach((evt) => historicoMov.push({ quando: evt.data_evento, texto: `${evt.tipo || "Movimentação"}${evt.descricao ? " — " + evt.descricao : ""}` }));
    if (v.data_saida) historicoMov.push({ quando: v.data_saida, texto: "Saída do pátio" });
    historicoMov.sort((a, b) => String(a.quando || "").localeCompare(String(b.quando || "")));
    const linhasMov = ui.placaEventosCarregando
      ? `<tr><td colspan="2">Carregando histórico de movimentações.</td></tr>`
      : historicoMov.length
        ? historicoMov.map((item) => `<tr><td>${esc(dataVeiculo(item.quando))}</td><td>${esc(item.texto)}</td></tr>`).join("")
        : `<tr><td colspan="2">Nenhuma movimentação registrada neste período.</td></tr>`;
    const linhasPendencia = pendencias.length
      ? pendencias
          .map((r) => {
            const resto = api.saldo(r);
            return `<tr>
              <td>${esc(core.textoLimpo(r.descricao_servico) || r.receivable_category || "Cobrança")}</td>
              <td class="fin-num">${esc(core.money(resto))}</td>
              <td>${esc(api.situacao(r))}</td>
              <td><button type="button" class="fin-btn-in" data-fluxo-pago="${esc(r.id)}">CONFIRMAR PAGAMENTO</button></td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="4">Nenhuma pendência neste período.</td></tr>`;
    const linhasCobranca = cobrancas.length
      ? cobrancas
          .map((r) => {
            const situacao = r.cancelado ? "Cancelada" : api ? api.situacao(r) : r.status || "—";
            const faturado = api ? api.valorFaturado(r) : Number(r.valor || 0);
            const pago = api ? api.valorRecebido(r) : Number(r.valor_recebido || 0);
            const resto = r.cancelado ? 0 : api ? api.saldo(r) : Math.max(0, faturado - pago);
            return `<tr>
              <td>${esc(dataVeiculo(r.data_lancamento || r.period_start || r.created_at))}</td>
              <td>${esc(core.textoLimpo(r.descricao_servico) || r.receivable_category || "Cobrança")}</td>
              <td class="fin-num">${esc(core.money(faturado))}</td>
              <td class="fin-num">${esc(core.money(pago))}</td>
              <td class="fin-num">${esc(core.money(resto))}</td>
              <td>${esc(situacao)}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="6">Nenhuma cobrança neste período.</td></tr>`;
    const linhasPagamento = pagamentos.length
      ? pagamentos
          .map(
            (m) => `<tr>
              <td>${esc(dataVeiculo(m.data_movimento))}</td>
              <td>${esc(core.textoLimpo(m.descricao) || "Recebimento")}</td>
              <td class="fin-num">${esc(core.money(m.valor))}</td>
              <td>${m.estornado ? "Estornado" : "Registrado"}</td>
            </tr>`
          )
          .join("")
      : `<tr><td colspan="4">Nenhum pagamento registrado neste período.</td></tr>`;
    return `<article class="fin-placa-detalhe">
      <div class="fin-placa-ficha-topo">
        <button type="button" data-fin-placa-voltar="1">VOLTAR</button>
        <h3>Ficha — ${esc(v.placa || "Veículo")}</h3>
      </div>
      <dl class="fin-placa-dados">
        <div><dt>Placa</dt><dd>${esc(v.placa || "—")}</dd></div>
        <div><dt>Marca e modelo</dt><dd>${esc([v.marca, v.modelo].filter(Boolean).join(" ") || "—")}</dd></div>
        <div><dt>Cor</dt><dd>${esc(v.cor || "—")}</dd></div>
        <div><dt>Ano</dt><dd>${esc(v.ano || "—")}</dd></div>
        <div><dt>Entrada</dt><dd>${esc(dataVeiculo(v.data_entrada))}</dd></div>
        <div><dt>Saída</dt><dd>${esc(v.data_saida ? dataVeiculo(v.data_saida) : "Ainda no pátio")}</dd></div>
        <div><dt>Situação</dt><dd>${esc(situacaoConsulta(v))}</dd></div>
        <div><dt>Localização</dt><dd>${esc(localizacaoVeiculo(v))}</dd></div>
        <div><dt>Proprietário ou responsável</dt><dd>${esc(proprietario)}</dd></div>
        <div><dt>RPP</dt><dd>${esc(rpp)}</dd></div>
        <div><dt>Instituição financeira</dt><dd>${esc(financeira)}</dd></div>
      </dl>
      <h4>Ações</h4>
      <div class="fin-placa-acoes">
        ${acoesPatioFicha(v)}
      </div>
      <div class="fin-mini-kpis">
        <div class="fin-mini-kpi"><span>Cobrado</span><strong>${esc(core.money(resumo.cobrado))}</strong></div>
        <div class="fin-mini-kpi is-ok"><span>Recebido</span><strong>${esc(core.money(resumo.recebido))}</strong></div>
        <div class="fin-mini-kpi is-wait"><span>Saldo</span><strong>${esc(core.money(resumo.saldo))}</strong></div>
        <div class="fin-mini-kpi"><span>Contas em aberto</span><strong>${esc(String(resumo.abertas))}</strong></div>
        <div class="fin-mini-kpi ${resumo.quitacao === "Quitado" ? "is-ok" : "is-wait"}"><span>Quitação</span><strong>${esc(resumo.quitacao)}</strong></div>
      </div>
      <h4>Histórico de movimentações</h4>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr><th>Quando</th><th>Movimentação</th></tr></thead><tbody>${linhasMov}</tbody></table></div>
      <h4>Cobranças</h4>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr><th>Data</th><th>Descrição</th><th class="fin-num">Cobrado</th><th class="fin-num">Recebido</th><th class="fin-num">Saldo</th><th>Situação</th></tr></thead><tbody>${linhasCobranca}</tbody></table></div>
      <h4>Pagamentos</h4>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr><th>Data</th><th>Descrição</th><th class="fin-num">Valor</th><th>Situação</th></tr></thead><tbody>${linhasPagamento}</tbody></table></div>
      <h4>Pendências</h4>
      <div class="fin-est-table-wrap"><table class="fin-est-table"><thead><tr><th>Cobrança</th><th class="fin-num">Saldo</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${linhasPendencia}</tbody></table></div>
      <p class="fin-est-note">A ficha usa o cadastro original do veículo. Editar, apagar e as demais ações seguem as regras e permissões do Pátio. O pagamento usa a baixa já existente do Financeiro.</p>
    </article>`;
  }

  function render() {
    const el = ensureRoot();
    if (!el) return;
    const anos = []
      .concat(receivables().map((r) => dataFaturamentoDe(r).slice(0, 4)))
      .concat(cash().map((m) => diaBrasil(m.data_movimento).slice(0, 4)))
      .filter(Boolean);
    const corpo =
      ui.vista === "receber"
        ? renderReceber()
        : ui.vista === "pagar"
          ? renderPagar()
          : ui.vista === "caixa"
            ? renderCaixa()
            : ui.vista === "caderneta"
              ? renderCaderneta()
              : ui.vista === "conciliacao"
                ? renderConciliacao()
                : ui.vista === "relatorios"
                  ? renderRelatorios()
                  : ui.vista === "config"
                    ? renderConfig()
                    : renderReceber();
    const toast = ui.aviso
      ? `<div class="fin-toast ${ui.aviso.tipo === "err" ? "is-err" : ui.aviso.tipo === "wait" ? "is-wait" : "is-ok"}" role="status">${esc(ui.aviso.texto)}</div>`
      : "";
    const carga = ui.carregando ? `<div class="fin-skel" aria-live="polite"><i></i><i></i><i></i></div>` : "";
    el.innerHTML = `<div class="fin-bank">
      <header class="fin-bank-head">
        <div>
          <p class="fin-bank-kicker">AMPLIPÁTIO</p>
          <h2>Financeiro</h2>
          <p>Gestão financeira do Amplipátio</p>
        </div>
        <div class="fin-bank-tools">
          ${navegacaoMes(mesSelecionado(), anos)}
          <div class="fin-bank-actions">
            <button type="button" data-est-atualizar="1">Atualizar</button>
            <button type="button" data-est-filtros="1">${ui.filtrosAbertos ? "Ocultar filtros" : "Filtros"}</button>
            ${acoesRapidas()}
          </div>
        </div>
      </header>
      ${toast}
      ${uid() ? `${renderBuscaPlaca()}${carga}${ui.carregando ? "" : `${painelDashboard()}
      <div class="fin-est-tabs">${core.ABAS.map(([id, label]) => `<button type="button" data-est-aba="${id}" class="${ui.vista === id ? "is-active" : ""}">${label}</button>`).join("")}</div>
      ${corpo}`}` : `<p class="fin-est-note">Entre no sistema para ver os lançamentos financeiros.</p>`}
    </div>`;
    const todos = el.querySelector("[data-receber-sel-todos]");
    if (todos) {
      const ids = listaReceber().filter((r) => sit() && sit().saldo(r) > 0.009).map((r) => String(r.id));
      const marcados = ids.filter((id) => ui.loteReceber.has(id)).length;
      todos.indeterminate = marcados > 0 && marcados < ids.length;
    }
    const todosPagar = el.querySelector("[data-pagar-sel-todos]");
    if (todosPagar) {
      const ids = listaPagar().filter((p) => core.saldoPagar(p) > 0.009).map((p) => String(p.id));
      const marcados = ids.filter((id) => ui.lotePagar.has(id)).length;
      todosPagar.indeterminate = marcados > 0 && marcados < ids.length;
    }
    ajustarSeparadorMes();
  }

  function abrirDialog(html) {
    const dlg = document.getElementById("finEstDialog");
    dlg.hidden = false;
    dlg.innerHTML = html;
  }

  function fecharDialog() {
    const dlg = document.getElementById("finEstDialog");
    if (dlg) dlg.hidden = true;
  }

  function dialogPadrao(titulo, campos, acao) {
    abrirDialog(`<form data-est-form="${acao}"><h3>${esc(titulo)}</h3>${campos}<div class="fin-est-actions"><button type="button" data-est-fechar>Cancelar</button><button type="submit">Confirmar</button></div></form>`);
  }

  async function rpc(nome, args) {
    const client = sb();
    const { data, error } = await client.rpc(nome, args);
    if (error) throw new Error(error.message || "Não foi possível concluir a operação.");
    return data;
  }

  function chave() {
    return "fin-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  async function onSubmit(form) {
    const acao = form.getAttribute("data-est-form");
    const userId = uid();
    const client = sb();
    if (!userId || !client) return;
    if (onSubmit._busy) return;
    onSubmit._busy = true;
    const confirmar = form.querySelector('button[type="submit"]');
    if (confirmar) confirmar.disabled = true;
    try {
      if (acao === "receber") {
        await rpc("finance_registrar_recebimento", {
          p_user_id: userId,
          p_receivable_id: form.receivable.value,
          p_valor: Number(form.valor.value),
          p_data: form.data.value,
          p_conta_financeira_id: form.conta.value || null,
          p_chave: form.chave.value,
          p_descricao: form.descricao.value || "Recebimento",
        });
      } else if (acao === "pagar") {
        await rpc("finance_registrar_pagamento", {
          p_user_id: userId,
          p_payable_id: form.payable.value,
          p_valor: Number(form.valor.value),
          p_data: form.data.value,
          p_conta_financeira_id: form.conta.value || null,
          p_chave: form.chave.value,
          p_descricao: form.descricao.value || "Pagamento",
        });
      } else if (acao === "transferir") {
        await rpc("finance_transferir", {
          p_user_id: userId,
          p_origem: form.origem.value,
          p_destino: form.destino.value,
          p_valor: Number(form.valor.value),
          p_data: form.data.value,
          p_descricao: form.descricao.value || "Transferência entre contas",
        });
      } else if (acao === "nova-receita") {
        const { error } = await client.from("receivables").insert({
          user_id: userId,
          vehicle_id: null,
          responsavel_pagamento: form.cliente.value,
          descricao_servico: form.descricao.value,
          receivable_category: form.categoria.value,
          valor: Number(form.valor.value),
          valor_recebido: 0,
          status: "EM_ABERTO",
          data_lancamento: form.lancamento.value,
          previsao_pagamento: form.vencimento.value,
          financeiro_aprovado_contas_receber: true,
          cancelado: false,
        });
        if (error) throw error;
        await historico("receivable", null, "receita_manual", { cliente: form.cliente.value, valor: Number(form.valor.value) });
      } else if (acao === "nova-despesa") {
        const tipo = form.tipo.value;
        const parcelas = tipo === "PARCELADA" ? Math.max(1, Number(form.parcelas.value || 1)) : 1;
        const grupo = tipo === "PARCELADA" ? crypto.randomUUID() : null;
        const serieRecorrente = tipo === "RECORRENTE" ? crypto.randomUUID() : null;
        if (tipo === "RECORRENTE" && core.RECORRENCIAS.indexOf(String(form.recorrencia.value || "")) < 0) {
          throw new Error("Escolha a periodicidade da despesa recorrente.");
        }
        if (
          tipo === "RECORRENTE" &&
          core.cadastroRecorrenteDuplicado(ui.extra.recorrencias, {
            descricao: form.descricao.value,
            fornecedor: form.fornecedor.value,
            recorrencia: form.recorrencia.value,
            ativo: true,
          })
        ) {
          throw new Error("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
        }
        const total = Number(form.valor.value);
        const base = Math.floor((total / parcelas) * 100) / 100;
        for (let i = 0; i < parcelas; i += 1) {
          const valor = i === parcelas - 1 ? core.round(total - base * (parcelas - 1)) : base;
          const venc = new Date(form.vencimento.value + "T12:00:00");
          venc.setMonth(venc.getMonth() + i);
          const { data: criada, error } = await client.from("payables").insert({
            user_id: userId,
            tipo,
            descricao: form.descricao.value,
            fornecedor: form.fornecedor.value,
            payable_category: form.categoria.value,
            centro_custo: form.centro.value,
            valor,
            valor_pago: 0,
            status: "EM_ABERTO",
            data_lancamento: form.lancamento.value,
            data_vencimento: core.hojeLocal(venc),
            observacoes: form.observacoes.value,
            parcela_grupo: grupo,
            parcela_numero: tipo === "PARCELADA" ? i + 1 : null,
            parcela_total: tipo === "PARCELADA" ? parcelas : null,
            recorrencia: tipo === "RECORRENTE" ? form.recorrencia.value : null,
            serie_recorrencia_id: tipo === "RECORRENTE" ? serieRecorrente : null,
            cancelado: false,
          }).select("id").single();
          if (error) throw error;
          const arquivo = form.anexo && form.anexo.files && form.anexo.files[0];
          if (arquivo && criada && criada.id) {
            const caminho = `${userId}/payable/${criada.id}/${arquivo.name}`;
            const up = await client.storage.from("finance-attachments").upload(caminho, arquivo, { upsert: true });
            if (!up.error) {
              await client.from("payables").update({ anexo_path: caminho }).eq("id", criada.id).eq("user_id", userId);
            }
          }
        }
        if (tipo === "RECORRENTE" && serieRecorrente) {
          const { error: erroCfg } = await client.from("payable_recorrencias").insert({
            id: serieRecorrente,
            user_id: userId,
            descricao: form.descricao.value,
            fornecedor: form.fornecedor.value,
            payable_category: form.categoria.value,
            valor: total,
            recorrencia: form.recorrencia.value,
            dia_vencimento: Number(String(form.vencimento.value || "").slice(8, 10) || 1),
            data_inicial: form.vencimento.value,
            data_final: null,
            ativo: true,
            valor_vigente_desde: null,
          });
          if (erroCfg) throw erroCfg;
        }
        await historico("payable", null, "despesa", { tipo, valor: total });
      } else if (acao === "novo-lancamento") {
        const dados = lerLancamentoAvulso(form);
        const { data: criada, error } = await client
          .from("payables")
          .insert({
            user_id: userId,
            tipo: "UNICA",
            descricao: dados.descricao,
            fornecedor: dados.fornecedor,
            payable_category: dados.categoria,
            valor: dados.valor,
            valor_pago: 0,
            status: "EM_ABERTO",
            data_lancamento: dados.emissao,
            data_vencimento: dados.vencimento,
            observacoes: core.packObservacoesForma(dados.forma, dados.observacoes),
            recorrencia: null,
            serie_recorrencia_id: null,
            cancelado: false,
          })
          .select("*")
          .single();
        if (error) throw error;
        gravarPayableLocal(criada);
        await historico("payable", criada.id, "despesa_manual", {
          valor: dados.valor,
          forma_pagamento: dados.forma,
          status: dados.status,
        });
        if (dados.status === "PAGO") await baixarLancamentoAvulso(criada, dados.valor, core.hojeLocal());
      } else if (acao === "editar-lancamento") {
        const atual = payables().find((p) => String(p.id) === String(form.id.value));
        if (!atual) throw new Error("Lançamento não encontrado.");
        if (!core.lancamentoAvulsoEditavel(atual)) {
          throw new Error("Conta paga ou recorrente não pode ser alterada por este lançamento. O histórico permanece.");
        }
        const dados = lerLancamentoAvulso(form);
        const anterior = core.unpackObservacoesForma(atual.observacoes);
        const patch = {
          descricao: dados.descricao,
          fornecedor: dados.fornecedor,
          payable_category: dados.categoria,
          valor: dados.valor,
          data_lancamento: dados.emissao,
          data_vencimento: dados.vencimento,
          observacoes: core.packObservacoesForma(dados.forma, dados.observacoes, anterior.meta),
        };
        const { error } = await client.from("payables").update(patch).eq("id", atual.id).eq("user_id", userId);
        if (error) throw error;
        gravarPayableLocal(Object.assign({}, atual, patch));
        await historico("payable", atual.id, "edicao", { valor: dados.valor, forma_pagamento: dados.forma });
        if (dados.status === "PAGO") await baixarLancamentoAvulso(Object.assign({}, atual, patch), dados.valor, core.hojeLocal());
      } else if (acao === "editar-recorrencia") {
        const serieId = form.serie.value;
        const descricao = String(form.descricao.value || "").trim();
        const periodicidade = String(form.recorrencia.value || "");
        if (!descricao) throw new Error("Informe a descrição.");
        if (core.RECORRENCIAS.indexOf(periodicidade) < 0) throw new Error("Escolha a periodicidade.");
        const anterior = configDaSerieTela(serieId);
        const valorNovo = Number(form.valor.value);
        const valorMudou = core.round(valorNovo) !== core.round(anterior.valor);
        const ativo = form.ativo.value === "1";
        if (
          ativo &&
          core.cadastroRecorrenteDuplicado(
            ui.extra.recorrencias,
            { descricao, fornecedor: form.fornecedor.value, recorrencia: periodicidade, ativo: true },
            serieId
          )
        ) {
          throw new Error("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
        }
        let efeitoDesde = core.ymd(anterior.valor_vigente_desde) || null;
        if (valorMudou) {
          efeitoDesde = core.dataEfeitoProximoLancamento(
            payables(),
            serieId,
            core.hojeLocal(),
            periodicidade,
            Number(form.dia_vencimento.value)
          );
          if (!efeitoDesde) throw new Error("Não foi possível identificar o próximo lançamento.");
        }
        const cfg = {
          id: serieId,
          user_id: userId,
          descricao,
          fornecedor: form.fornecedor.value || null,
          payable_category: form.categoria.value || null,
          valor: valorNovo,
          recorrencia: periodicidade,
          dia_vencimento: Number(form.dia_vencimento.value),
          data_inicial: form.data_inicial.value,
          data_final: form.data_final.value || null,
          ativo,
          valor_vigente_desde: efeitoDesde,
          updated_at: new Date().toISOString(),
        };
        const { error: erroCfg } = await client.from("payable_recorrencias").upsert(cfg);
        if (erroCfg) {
          if (String(erroCfg.code || "") === "23505" || /duplicate|unique/i.test(String(erroCfg.message || ""))) {
            throw new Error("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
          }
          throw erroCfg;
        }
        const hoje = core.hojeLocal();
        const rows = serieDaDespesa(serieId);
        const ocupados = new Set(rows.map((p) => core.ymd(p.data_vencimento)).filter(Boolean));
        for (const p of rows) {
          if (!core.lancamentoFuturoEditavel(p, hoje)) continue;
          const patch = {
            descricao: descricaoComTexto(p.descricao, descricao),
            fornecedor: cfg.fornecedor,
            payable_category: cfg.payable_category,
            recorrencia: cfg.recorrencia,
          };
          if (valorMudou) patch.valor = cfg.valor;
          const due = core.ymd(p.data_vencimento);
          if (due && due > hoje && cfg.dia_vencimento && cfg.recorrencia !== "semanal" && cfg.recorrencia !== "quinzenal") {
            const novo = core.vencimentoNoDia(due, cfg.dia_vencimento);
            if (novo && novo !== due && !ocupados.has(novo)) {
              patch.data_vencimento = novo;
              ocupados.delete(due);
              ocupados.add(novo);
            }
          }
          const { error } = await client.from("payables").update(patch).eq("id", p.id).eq("user_id", userId).eq("status", "EM_ABERTO");
          if (error) throw error;
        }
        await historico("payable", serieId, "editar_recorrencia", { serie: serieId });
      } else if (acao === "nova-recorrencia") {
        const descricao = String(form.descricao.value || "").trim();
        const periodicidade = String(form.recorrencia.value || "");
        const dataInicial = core.ymd(form.data_inicial.value);
        if (!descricao) throw new Error("Informe a descrição.");
        if (core.RECORRENCIAS.indexOf(periodicidade) < 0) throw new Error("Escolha a periodicidade.");
        if (!dataInicial) throw new Error("Informe o primeiro vencimento.");
        if (
          core.cadastroRecorrenteDuplicado(ui.extra.recorrencias, {
            descricao,
            fornecedor: form.fornecedor.value,
            recorrencia: periodicidade,
            ativo: true,
          })
        ) {
          throw new Error("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
        }
        const serieId = crypto.randomUUID();
        const dia = Number(form.dia_vencimento.value) || Number(dataInicial.slice(8, 10)) || 1;
        const vencimento =
          periodicidade === "semanal" || periodicidade === "quinzenal" ? dataInicial : core.vencimentoNoDia(dataInicial, dia);
        const { error: erroCfg } = await client.from("payable_recorrencias").insert({
          id: serieId,
          user_id: userId,
          descricao,
          fornecedor: form.fornecedor.value || null,
          payable_category: form.categoria.value || null,
          valor: Number(form.valor.value),
          recorrencia: periodicidade,
          dia_vencimento: dia,
          data_inicial: vencimento,
          data_final: null,
          ativo: true,
          valor_vigente_desde: null,
        });
        if (erroCfg) {
          if (String(erroCfg.code || "") === "23505" || /duplicate|unique/i.test(String(erroCfg.message || ""))) {
            throw new Error("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
          }
          throw erroCfg;
        }
        const { error: erroLanc } = await client.from("payables").insert({
          user_id: userId,
          tipo: "RECORRENTE",
          descricao,
          fornecedor: form.fornecedor.value || null,
          payable_category: form.categoria.value || null,
          valor: Number(form.valor.value),
          valor_pago: 0,
          status: "EM_ABERTO",
          data_lancamento: core.hojeLocal(),
          data_vencimento: vencimento,
          recorrencia: periodicidade,
          serie_recorrencia_id: serieId,
          cancelado: false,
        });
        if (erroLanc) throw erroLanc;
        if (typeof window.ensureDespesasFixasAteMes === "function") {
          await window.ensureDespesasFixasAteMes(core.mesAtualLocal());
        }
        await historico("payable", serieId, "nova_recorrencia", { serie: serieId, valor: Number(form.valor.value) });
      } else if (acao === "apagar-recorrencia" || acao === "encerrar-recorrencia") {
        const serieId = form.serie.value;
        const modo = form.modo ? form.modo.value : "recorrencia";
        if (modo !== "proximos" && modo !== "recorrencia") throw new Error("Escolha o que apagar.");
        const hoje = core.hojeLocal();
        const alvos = serieDaDespesa(serieId).filter((p) => {
          if (p.cancelado || core.despesaBaixada(p)) return false;
          if (modo === "recorrencia") return true;
          return core.ymd(p.data_vencimento) > hoje;
        });
        for (const p of alvos) {
          const { data: canceladas, error } = await client
            .from("payables")
            .update({ cancelado: true })
            .eq("id", p.id)
            .eq("user_id", userId)
            .eq("status", "EM_ABERTO")
            .eq("cancelado", false)
            .select("id");
          if (error) throw error;
          if (!canceladas || !canceladas.length) throw new Error("O lançamento futuro não foi atualizado no banco.");
        }
        if (modo === "recorrencia") {
          const { data: encerradas, error } = await client
            .from("payable_recorrencias")
            .update({ ativo: false, updated_at: new Date().toISOString() })
            .eq("id", serieId)
            .eq("user_id", userId)
            .select("id, ativo");
          if (error) throw error;
          if (!encerradas || !encerradas.length || encerradas[0].ativo !== false) {
            throw new Error("A recorrência não foi encerrada no banco.");
          }
          ui.extra.recorrencias = (ui.extra.recorrencias || []).map((c) => (String(c.id) === String(serieId) ? { ...c, ativo: false } : c));
          window.financeRecorrenciasPagar = ui.extra.recorrencias;
        }
        await historico("payable", serieId, "apagar_recorrencia", { serie: serieId, modo, quantidade: alvos.length });
      } else if (acao === "editar-cobranca") {
        await rpc("finance_editar_cobranca", {
          p_user_id: userId,
          p_receivable_id: form.id.value,
          p_rpp: form.rpp.value,
          p_valor: Number(form.valor.value),
          p_data_saida: form.data_saida.value,
        });
        if (form.vencimento && form.vencimento.value) {
          const { error } = await client
            .from("receivables")
            .update({ previsao_pagamento: form.vencimento.value })
            .eq("id", form.id.value)
            .eq("user_id", userId);
          if (error) throw error;
        }
      } else if (acao === "confirmar-pago") {
        const item = receivables().find((r) => String(r.id) === String(form.id.value));
        if (!item || !sit()) throw new Error("Cobrança não encontrada.");
        const saldo = sit().saldo(item);
        if (!form.data.value) throw new Error("Informe a data do pagamento.");
        await rpc("finance_registrar_recebimento", {
          p_user_id: userId,
          p_receivable_id: item.id,
          p_valor: saldo,
          p_data: form.data.value,
          p_conta_financeira_id: ui.contaId || null,
          p_chave: "receber-" + item.id + "-" + form.data.value + "-" + saldo,
          p_descricao: "Recebimento · " + rppDe(item, veiculoDe(item.vehicle_id)),
        });
      } else if (acao === "confirmar-pagar-lote") {
        if (!form.data.value) throw new Error("Informe a data do pagamento.");
        const rows = linhasLotePagar();
        if (!rows.length) throw new Error("Selecione ao menos uma conta a pagar.");
        for (const item of rows) {
          const atual = payables().find((p) => String(p.id) === String(item.id)) || item;
          const saldo = core.saldoPagar(atual);
          if (!(saldo > 0.009)) continue;
          await rpc("finance_registrar_pagamento", {
            p_user_id: userId,
            p_payable_id: atual.id,
            p_valor: saldo,
            p_data: form.data.value,
            p_conta_financeira_id: ui.contaId || null,
            p_chave: "pagar-" + atual.id + "-" + form.data.value + "-" + saldo,
            p_descricao: "Pagamento · " + (core.textoLimpo(atual.descricao) || atual.fornecedor || "Despesa"),
          });
        }
        ui.lotePagar.clear();
      } else if (acao === "confirmar-pago-lote") {
        if (!form.data.value) throw new Error("Informe a data do pagamento.");
        const rows = linhasLoteReceber();
        if (!rows.length) throw new Error("Selecione ao menos uma cobrança.");
        const ignoradas = [];
        for (const item of rows) {
          const atual = receivables().find((r) => String(r.id) === String(item.id)) || item;
          if (String(atual.status || "").toUpperCase() === "PAGO") {
            ignoradas.push(atual.id);
            continue;
          }
          const saldo = sit().saldo(atual);
          if (!(saldo > 0.009)) {
            ignoradas.push(atual.id);
            continue;
          }
          const jaNoCaixa = cash().some(
            (m) => String(m.conta_id) === String(atual.id) && core.ehEntrada(m) && !m.estornado
          );
          if (jaNoCaixa) {
            ignoradas.push(atual.id);
            continue;
          }
          await rpc("finance_registrar_recebimento", {
            p_user_id: userId,
            p_receivable_id: atual.id,
            p_valor: saldo,
            p_data: form.data.value,
            p_conta_financeira_id: ui.contaId || null,
            p_chave: "lote-" + atual.id + "-" + form.data.value,
            p_descricao: "Recebimento · " + rppDe(atual, veiculoDe(atual.vehicle_id)),
          });
        }
        ui.loteReceber.clear();
        if (ignoradas.length) {
          alert(ignoradas.length + " cobrança(s) já estavam pagas ou já tinham lançamento no Caixa e não foram duplicadas.");
        }
      } else if (acao === "editar-recebimento") {
        await rpc("finance_editar_recebimento", {
          p_user_id: userId,
          p_movimento_id: form.id.value,
          p_data: form.data.value,
          p_valor: Number(form.valor.value),
          p_rpp: form.rpp.value,
        });
      } else if (acao === "editar") {
        const patch = { descricao_servico: form.descricao.value };
        if (form.valor && !form.valor.disabled) patch.valor = Number(form.valor.value);
        const { error } = await client.from("receivables").update(patch).eq("id", form.id.value).eq("user_id", userId);
        if (error) throw error;
        await historico("receivable", form.id.value, "edicao", patch);
      } else if (acao === "vencer") {
        const { error } = await client.from("receivables").update({ previsao_pagamento: form.vencimento.value }).eq("id", form.id.value).eq("user_id", userId);
        if (error) throw error;
        await historico("receivable", form.id.value, "vencimento", { vencimento: form.vencimento.value });
      } else if (acao === "caderneta") {
        const api = sit();
        const ids = Array.from(ui.selecionados);
        const debitos = ids
          .map((id) => receivables().find((r) => String(r.id) === id))
          .filter(Boolean)
          .map((r) => ({ id: r.id, saldo: api.saldo(r), vencimento: vencimentoReceber(r) }));
        const dist = core.distribuir(Number(form.valor.value), debitos);
        if (!dist.partes.length) throw new Error("Selecione cobranças com saldo.");
        if (dist.sobra > 0.009) throw new Error("O valor passa do saldo das cobranças selecionadas.");
        for (const parte of dist.partes) {
          await rpc("finance_registrar_recebimento", {
            p_user_id: userId,
            p_receivable_id: parte.id,
            p_valor: parte.valor,
            p_data: form.data.value,
            p_conta_financeira_id: form.conta.value || null,
            p_chave: form.chave.value + "-" + parte.id,
            p_descricao: "Recebimento da caderneta · " + ui.cliente,
          });
        }
        ui.selecionados.clear();
      } else if (acao === "conciliar") {
        const linha = (ui.extra.conciliacao || []).find((l) => String(l.id) === String(form.linha.value));
        const movId = form.movimento.value;
        if (!linha || !movId) throw new Error("Escolha o movimento do caixa.");
        const { error } = await client
          .from("finance_conciliacao")
          .update({ situacao: "CONCILIADO", cash_movement_id: movId })
          .eq("id", linha.id)
          .eq("user_id", userId);
        if (error) throw error;
        await client.from("cash_movements").update({ conciliado: true }).eq("id", movId).eq("user_id", userId);
        await historico("conciliacao", linha.id, "conciliacao", { movimento_id: movId });
      }
      fecharDialog();
      await recarregar();
    } catch (err) {
      alert(err.message || String(err));
    } finally {
      onSubmit._busy = false;
      if (confirmar) confirmar.disabled = false;
    }
  }

  function baixar(nome, conteudo, tipo) {
    const blob = new Blob([conteudo], { type: tipo });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportarRelatorio(excel) {
    const rel = linhasRelatorio();
    const linhas = [rel.headers.join(";")].concat(rel.rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")));
    baixar((excel ? "relatorio-" : "extrato-") + core.hojeLocal() + ".csv", "\uFEFF" + linhas.join("\n"), "text/csv;charset=utf-8");
  }

  async function pdfRelatorio() {
    const rel = linhasRelatorio();
    const ctor = window.jspdf && window.jspdf.jsPDF;
    if (!ctor) {
      window.print();
      return;
    }
    const doc = new ctor();
    doc.setFontSize(12);
    doc.text(rel.titulo, 14, 16);
    doc.setFontSize(9);
    doc.text(rel.regime, 14, 24);
    let y = 34;
    rel.rows.slice(0, 40).forEach((row) => {
      doc.text(row.join(" | ").slice(0, 110), 14, y);
      y += 6;
    });
    doc.save(rel.titulo.replace(/\s+/g, "-").toLowerCase() + ".pdf");
  }

  async function importarExtrato(file) {
    const texto = await file.text();
    const origem = /\.ofx$/i.test(file.name) || /OFXHEADER|<STMTTRN>/i.test(texto) ? "OFX" : "CSV";
    const linhas = origem === "OFX" ? core.parseOfx(texto) : core.parseCsv(texto);
    const client = sb();
    const userId = uid();
    for (const linha of linhas) {
      const { error } = await client.from("finance_conciliacao").insert({
        user_id: userId,
        conta_financeira_id: ui.contaId || null,
        origem,
        data_movimento: linha.data,
        descricao: linha.descricao,
        valor: linha.valor,
        tipo: linha.tipo,
        fitid: linha.fitid,
        situacao: "PENDENTE",
      });
      if (error && !/duplicate|unique/i.test(error.message || "")) throw error;
    }
    await carregarExtra();
    render();
  }

  async function onClick(ev) {
    const t = ev.target.closest("button, input, select");
    if (!t) return;
    if (t.matches("[data-est-fechar]")) {
      fecharDialog();
      return;
    }
    if (t.dataset.estFicha) {
      if (typeof window.openVehicleFromFinance === "function") window.openVehicleFromFinance(t.dataset.estFicha);
      else if (typeof window.openFicha === "function") {
        const v = veiculoDe(t.dataset.estFicha);
        if (v) window.openFicha(v);
      }
      return;
    }
    if (t.dataset.fluxoEditar) {
      const item = receivables().find((r) => String(r.id) === t.dataset.fluxoEditar);
      if (!item) return;
      const v = veiculoDe(item.vehicle_id);
      dialogPadrao(
        "Editar cobrança",
        `<input type="hidden" name="id" value="${esc(item.id)}">
         <label>Data da saída</label><input name="data_saida" type="date" value="${esc(dataSaidaDe(item))}" required>
         <label>Vencimento</label><input name="vencimento" type="date" value="${esc(vencimentoReceber(item))}" required>
         <label>RPP</label><input name="rpp" value="${esc(rppDe(item, v))}" required>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" value="${sit() ? sit().valorFaturado(item) : item.valor}" required>`,
        "editar-cobranca"
      );
      return;
    }
    if (t.dataset.fluxoVoltarFaturamento) {
      if (!confirm("Voltar esta cobrança para Aguardando faturamento?")) return;
      try {
        await rpc("patio_voltar_faturamento", { p_user_id: uid(), p_receivable_id: t.dataset.fluxoVoltarFaturamento });
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.fluxoApagarCobranca) {
      if (!confirm("Apagar esta cobrança? Esta ação não pode ser desfeita.")) return;
      try {
        const cobrancaApagada = receivables().find((r) => String(r.id) === String(t.dataset.fluxoApagarCobranca));
        await rpc("finance_apagar_cobranca", { p_user_id: uid(), p_receivable_id: t.dataset.fluxoApagarCobranca });
        if (cobrancaApagada?.vehicle_id && typeof window.persistFinanceAguardandoDismissed === "function") {
          const veiculo = veiculoDe(cobrancaApagada.vehicle_id);
          const aindaTem = receivables().some(
            (r) => String(r.vehicle_id) === String(cobrancaApagada.vehicle_id) && String(r.id) !== String(cobrancaApagada.id)
          );
          if (!aindaTem) {
            await window.persistFinanceAguardandoDismissed(
              cobrancaApagada.vehicle_id,
              veiculo?.data_saida || cobrancaApagada.period_end
            );
          }
        }
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.fluxoPago) {
      const item = receivables().find((r) => String(r.id) === t.dataset.fluxoPago);
      if (!item || !sit()) return;
      const saldo = sit().saldo(item);
      dialogPadrao(
        "Confirmar pagamento",
        `<input type="hidden" name="id" value="${esc(item.id)}">
         <p>Valor: <strong>${esc(core.money(saldo))}</strong></p>
         <label>Data do pagamento</label><input name="data" type="date" value="${esc(diaBrasil(new Date()))}" required>`,
        "confirmar-pago"
      );
      return;
    }
    if (t.dataset.fluxoMes) {
      mudarMes(Number(t.dataset.fluxoMes));
      render();
      return;
    }
    if (t.dataset.lotePagar) {
      const rows = linhasLotePagar();
      if (!rows.length) {
        alert("Selecione ao menos uma conta a pagar.");
        return;
      }
      const total = rows.reduce((s, p) => core.round(s + core.saldoPagar(p)), 0);
      dialogPadrao(
        "Confirmar pagamento das selecionadas",
        `<p>${rows.length} conta(s) · <strong>${esc(core.money(total))}</strong></p>
         <label>Data do pagamento</label><input name="data" type="date" value="${esc(diaBrasil(new Date()))}" required>`,
        "confirmar-pagar-lote"
      );
      return;
    }
    if (t.dataset.lotePago) {
      const rows = linhasLoteReceber();
      if (!rows.length) {
        alert("Selecione ao menos uma cobrança.");
        return;
      }
      const total = rows.reduce((s, r) => core.round(s + sit().saldo(r)), 0);
      dialogPadrao(
        "Confirmar pagamento das selecionadas",
        `<p>${rows.length} cobrança(s) · <strong>${esc(core.money(total))}</strong></p>
         <label>Data do pagamento</label><input name="data" type="date" value="${esc(diaBrasil(new Date()))}" required>`,
        "confirmar-pago-lote"
      );
      return;
    }
    if (t.dataset.loteApagar) {
      const rows = linhasLoteReceber();
      if (!rows.length) {
        alert("Selecione ao menos uma cobrança.");
        return;
      }
      if (!confirm(`Apagar ${rows.length} cobrança(s) selecionada(s)? Esta ação não pode ser desfeita.`)) return;
      try {
        const apagadas = new Set();
        for (const item of rows) {
          await rpc("finance_apagar_cobranca", { p_user_id: uid(), p_receivable_id: item.id });
          apagadas.add(String(item.id));
          if (item.vehicle_id && typeof window.persistFinanceAguardandoDismissed === "function") {
            const veiculo = veiculoDe(item.vehicle_id);
            const aindaTem = receivables().some(
              (r) => String(r.vehicle_id) === String(item.vehicle_id) && !apagadas.has(String(r.id))
            );
            if (!aindaTem) {
              await window.persistFinanceAguardandoDismissed(item.vehicle_id, veiculo?.data_saida || item.period_end);
            }
          }
        }
        ui.loteReceber.clear();
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.loteVoltarFaturamento) {
      const rows = linhasLoteReceber().filter((r) => r.vehicle_id);
      if (!rows.length) {
        alert("Selecione ao menos uma cobrança com veículo.");
        return;
      }
      if (!confirm(`Voltar ${rows.length} cobrança(s) para Aguardando faturamento?`)) return;
      try {
        for (const item of rows) {
          await rpc("patio_voltar_faturamento", { p_user_id: uid(), p_receivable_id: item.id });
        }
        ui.loteReceber.clear();
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.fluxoEditarReceb) {
      const mov = cash().find((m) => String(m.id) === t.dataset.fluxoEditarReceb);
      if (!mov) return;
      const info = recebimentoDe(mov);
      dialogPadrao(
        "Editar recebimento",
        `<input type="hidden" name="id" value="${esc(mov.id)}">
         <label>Data do pagamento</label><input name="data" type="date" value="${esc(diaBrasil(mov.data_movimento))}" required>
         <label>RPP</label><input name="rpp" value="${esc(rppDe(info.rec, info.vehicle))}" required>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" value="${esc(mov.valor)}" required>`,
        "editar-recebimento"
      );
      return;
    }
    if (t.dataset.fluxoVoltarPago) {
      if (!confirm("Desfazer este pagamento e devolver o registro para Contas a receber?")) return;
      try {
        await rpc("finance_estornar", { p_user_id: uid(), p_movimento_id: t.dataset.fluxoVoltarPago, p_motivo: "Retorno para Contas a receber" });
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.fluxoApagarVeiculo) {
      if (!ehAdministrador()) {
        alert("Somente o administrador pode apagar o histórico do veículo.");
        return;
      }
      const v = veiculoDe(t.dataset.fluxoApagarVeiculo);
      if (!v) return;
      const aviso = `Esta operação retira o veículo ${v.placa} das telas do sistema. Documentos e fotos com obrigação legal de guarda ficam arquivados por 5 anos e não são destruídos nesse prazo.`;
      if (!confirm(aviso)) return;
      const digitado = prompt(`Digite a placa ${v.placa} para confirmar a exclusão.`);
      if (digitado == null) return;
      try {
        await rpc("finance_apagar_veiculo_definitivo", {
          p_user_id: uid(),
          p_actor_id: state().user && state().user.id,
          p_vehicle_id: v.id,
          p_confirmacao: digitado,
        });
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.finPlacaVoltar) {
      placaFichaSeq += 1;
      ui.placaFichaId = "";
      ui.placaCicloId = "";
      ui.placaEventos = [];
      ui.placaEventosCarregando = false;
      render();
      return;
    }
    if (t.dataset.finPlacaCiclo) {
      abrirFichaPlaca(t.dataset.finPlacaCiclo);
      return;
    }
    if (t.dataset.action && t.closest(".fin-placa-detalhe")) {
      await executarAcaoPatioNaFicha(t, ev);
      return;
    }
    if (t.dataset.estAba) {
      ui.vista = t.dataset.estAba;
      ui.gerenciarRecorrencias = false;
      render();
      return;
    }
    if (t.dataset.gerenciarRecorrencias) {
      ui.vista = "pagar";
      ui.gerenciarRecorrencias = true;
      render();
      return;
    }
    if (t.dataset.voltarPagar) {
      ui.gerenciarRecorrencias = false;
      render();
      return;
    }
    if (t.dataset.estAtualizar) {
      aviso(null);
      recarregar();
      return;
    }
    if (t.dataset.estFiltros) {
      ui.filtrosAbertos = !ui.filtrosAbertos;
      render();
      return;
    }
    if (t.dataset.estLimpar) {
      limparFiltros();
      render();
      return;
    }
    if (t.dataset.estTodosMeses) {
      ui.receberMesAtivo = false;
      render();
      return;
    }
    if (t.dataset.estPeriodo) {
      ui.periodo = t.dataset.estPeriodo;
      render();
      return;
    }
    if (t.dataset.estKpi) {
      const mapa = {
        faturamento: ["receber", "todos"],
        recebido: ["caixa", "todos"],
        a_receber: ["receber", "todos"],
        atraso: ["receber", "Vencido"],
        a_vencer: ["receber", "Em aberto"],
        desp_pagas: ["caixa", "todos"],
        desp_pagar: ["pagar", "todos"],
        saldo: ["caixa", "todos"],
        resultado: ["caixa", "todos"],
      };
      const dest = mapa[t.dataset.estKpi];
      if (dest) {
        ui.vista = dest[0];
        ui.situacao = dest[1];
        render();
      }
      return;
    }
    const rec = t.dataset.estReceber && receivables().find((r) => String(r.id) === t.dataset.estReceber);
    if (rec) {
      const saldo = sit() ? sit().saldo(rec) : Number(rec.valor || 0);
      dialogPadrao(
        t.dataset.parcial === "1" ? "Recebimento parcial" : "Registrar recebimento",
        `<input type="hidden" name="receivable" value="${esc(rec.id)}"><input type="hidden" name="chave" value="${esc(chave())}">
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" value="${t.dataset.parcial === "1" ? "" : saldo}" required>
         <label>Data</label><input name="data" type="date" value="${core.hojeLocal()}" required>
         <label>Conta</label><select name="conta">${opcoesConta(ui.contaId)}</select>
         <label>Descrição</label><input name="descricao" value="${esc(descricaoReceber(rec))}">`,
        "receber"
      );
      return;
    }
    const pag = t.dataset.estPagar && payables().find((p) => String(p.id) === t.dataset.estPagar);
    if (pag) {
      dialogPadrao(
        "Registrar pagamento",
        `<input type="hidden" name="payable" value="${esc(pag.id)}"><input type="hidden" name="chave" value="${esc(chave())}">
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" value="${core.saldoPagar(pag)}" required>
         <label>Data</label><input name="data" type="date" value="${core.hojeLocal()}" required>
         <label>Conta</label><select name="conta">${opcoesConta(ui.contaId)}</select>
         <label>Descrição</label><input name="descricao" value="${esc(core.textoLimpo(pag.descricao))}">`,
        "pagar"
      );
      return;
    }
    if (t.dataset.estEditar) {
      const item = receivables().find((r) => String(r.id) === t.dataset.estEditar);
      if (!item) return;
      const recebido = sit() ? sit().valorRecebido(item) : 0;
      dialogPadrao(
        "Editar cobrança",
        `<input type="hidden" name="id" value="${esc(item.id)}">
         <label>Descrição</label><input name="descricao" value="${esc(descricaoReceber(item))}">
         <label>Valor original</label><input name="valor" type="number" step="0.01" value="${sit() ? sit().valorFaturado(item) : item.valor}" ${recebido > 0 ? "disabled" : ""}>`,
        "editar"
      );
      return;
    }
    if (t.dataset.estVencer) {
      const item = receivables().find((r) => String(r.id) === t.dataset.estVencer);
      if (!item) return;
      dialogPadrao("Alterar vencimento", `<input type="hidden" name="id" value="${esc(item.id)}"><label>Vencimento</label><input name="vencimento" type="date" value="${esc(vencimentoReceber(item))}" required>`, "vencer");
      return;
    }
    if (t.dataset.estEmitir) {
      const item = receivables().find((r) => String(r.id) === t.dataset.estEmitir);
      if (!item) return;
      const client = sb();
      const { error } = await client
        .from("receivables")
        .update({ cobranca_emitida: true, faturado_em: new Date().toISOString() })
        .eq("id", item.id)
        .eq("user_id", uid());
      if (error) alert(error.message);
      else {
        await historico("receivable", item.id, "emissao", {});
        await recarregar();
      }
      return;
    }
    if (t.dataset.estVeiculo && typeof window.openVehicleFromFinance === "function") {
      window.openVehicleFromFinance(t.dataset.estVeiculo);
      return;
    }
    if (t.dataset.estHist) {
      const itens = (ui.extra.historico || []).filter((h) => String(h.entidade_id) === String(t.dataset.estId));
      abrirDialog(`<form><h3>Histórico</h3>${itens.map((h) => `<p>${esc(core.dataBr(h.created_at))} · ${esc(h.acao)}</p>`).join("") || "<p>Sem alterações registradas.</p>"}<div class="fin-est-actions"><button type="button" data-est-fechar>Fechar</button></div></form>`);
      return;
    }
    if (t.dataset.estCancelar) {
      if (!confirm("Cancelar esta cobrança? O registro permanece no histórico.")) return;
      const { error } = await sb().from("receivables").update({ cancelado: true }).eq("id", t.dataset.estCancelar).eq("user_id", uid());
      if (error) alert(error.message);
      else {
        await historico("receivable", t.dataset.estCancelar, "cancelamento", {});
        await recarregar();
      }
      return;
    }
    if (t.dataset.estEstorno) {
      const motivo = prompt("Motivo do estorno. O lançamento original será preservado.");
      if (motivo == null) return;
      try {
        await rpc("finance_estornar", { p_user_id: uid(), p_movimento_id: t.dataset.estEstorno, p_motivo: motivo });
        await recarregar();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.estAcao === "nova-receita") {
      const cats = (ui.extra.categorias || []).filter((c) => c.tipo === "RECEITA" && c.ativa !== false);
      dialogPadrao(
        "Lançar receita",
        `<label>Cliente</label><input name="cliente" required>
         <label>Descrição</label><input name="descricao" required>
         <label>Categoria</label><select name="categoria">${cats.map((c) => `<option>${esc(c.nome)}</option>`).join("")}</select>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required>
         <label>Lançamento</label><input name="lancamento" type="date" value="${core.hojeLocal()}" required>
         <label>Vencimento</label><input name="vencimento" type="date" value="${core.hojeLocal()}" required>`,
        "nova-receita"
      );
      return;
    }
    if (t.dataset.pagarEditar) {
      const cfg = configDaSerieTela(t.dataset.pagarEditar);
      const cats = (ui.extra.categorias || []).filter((c) => c.tipo === "DESPESA" && c.ativa !== false);
      const opcoes = core.RECORRENCIAS.map((item) => `<option value="${item}" ${cfg.recorrencia === item ? "selected" : ""}>${item}</option>`).join("");
      dialogPadrao(
        "Editar recorrência",
        `<input type="hidden" name="serie" value="${esc(cfg.id)}">
         <label>Descrição</label><input name="descricao" value="${esc(cfg.descricao || "")}" required>
         <label>Fornecedor</label><input name="fornecedor" value="${esc(cfg.fornecedor || "")}">
         <label>Categoria</label><select name="categoria">${cats.map((c) => `<option ${c.nome === cfg.payable_category ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" value="${esc(cfg.valor || "")}" required>
         <p>A alteração de valor, descrição, fornecedor, categoria e periodicidade vale só para lançamentos futuros. Conta paga e histórico permanecem.</p>
         <label>Periodicidade</label><select name="recorrencia">${opcoes}</select>
         <label>Dia do vencimento</label><input name="dia_vencimento" type="number" min="1" max="31" value="${esc(cfg.dia_vencimento || 1)}" required>
         <label>Data inicial</label><input name="data_inicial" type="date" value="${esc(core.ymd(cfg.data_inicial))}" required>
         <label>Data final</label><input name="data_final" type="date" value="${esc(core.ymd(cfg.data_final))}">
         <label>Situação</label><select name="ativo"><option value="1" ${cfg.ativo !== false ? "selected" : ""}>Ativo</option><option value="0" ${cfg.ativo === false ? "selected" : ""}>Inativo</option></select>`,
        "editar-recorrencia"
      );
      return;
    }
    if (t.dataset.estAcao === "nova-recorrencia") {
      const cats = (ui.extra.categorias || []).filter((c) => c.tipo === "DESPESA" && c.ativa !== false);
      dialogPadrao(
        "NOVA RECORRÊNCIA",
        `<label>Descrição</label><input name="descricao" required>
         <label>Fornecedor</label><input name="fornecedor">
         <label>Categoria</label><select name="categoria">${cats.map((c) => `<option>${esc(c.nome)}</option>`).join("")}</select>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required>
         <label>Periodicidade</label><select name="recorrencia" required><option value="mensal">mensal</option><option value="semanal">semanal</option><option value="quinzenal">quinzenal</option><option value="bimestral">bimestral</option><option value="trimestral">trimestral</option><option value="semestral">semestral</option><option value="anual">anual</option></select>
         <label>Dia do vencimento</label><input name="dia_vencimento" type="number" min="1" max="31" value="10" required>
         <label>Primeiro vencimento</label><input name="data_inicial" type="date" value="${core.hojeLocal()}" required>`,
        "nova-recorrencia"
      );
      return;
    }
    if (t.dataset.pagarAlternar) {
      const serieId = t.dataset.pagarAlternar;
      const cfg = configDaSerieTela(serieId);
      const ativar = cfg.ativo === false;
      if (ativar && core.cadastroRecorrenteDuplicado(ui.extra.recorrencias, { ...cfg, ativo: true }, serieId)) {
        alert("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
        return;
      }
      if (!confirm(ativar ? "Ativar esta recorrência? Lançamento cancelado não será recriado." : "Desativar esta recorrência? Conta paga e histórico permanecem.")) return;
      const { error } = await sb()
        .from("payable_recorrencias")
        .update({ ativo: ativar, updated_at: new Date().toISOString() })
        .eq("id", serieId)
        .eq("user_id", uid());
      if (error) {
        alert(error.message);
        return;
      }
      await historico("payable", serieId, ativar ? "ativar_recorrencia" : "desativar_recorrencia", { serie: serieId });
      if (ativar && typeof window.ensureDespesasFixasAteMes === "function") {
        await window.ensureDespesasFixasAteMes(core.mesAtualLocal());
      }
      await recarregar();
      return;
    }
    if (t.dataset.pagarReativar) {
      const serieId = t.dataset.pagarReativar;
      const cfg = configDaSerieTela(serieId);
      if (core.cadastroRecorrenteDuplicado(ui.extra.recorrencias, { ...cfg, ativo: true }, serieId)) {
        alert("Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade.");
        return;
      }
      if (!confirm("Reativar este cadastro? Lançamento cancelado não será recriado.")) return;
      const { error } = await sb()
        .from("payable_recorrencias")
        .update({ ativo: true, updated_at: new Date().toISOString() })
        .eq("id", serieId)
        .eq("user_id", uid());
      if (error) {
        alert(
          String(error.code || "") === "23505" || /duplicate|unique/i.test(String(error.message || ""))
            ? "Já existe um cadastro ativo com a mesma descrição, o mesmo fornecedor e a mesma periodicidade."
            : error.message
        );
        return;
      }
      await historico("payable", serieId, "reativar_recorrencia", { serie: serieId });
      await recarregar();
      return;
    }
    if (t.dataset.pagarApagar) {
      dialogPadrao(
        "APAGAR",
        `<input type="hidden" name="serie" value="${esc(t.dataset.pagarApagar)}">
         <p>Confirmar a exclusão? Contas pagas, o Caixa, o comprovante, o histórico e os lançamentos anteriores não serão apagados.</p>
         <label><input type="radio" name="modo" value="proximos" required> Excluir somente os próximos lançamentos recorrentes</label>
         <label><input type="radio" name="modo" value="recorrencia" required> Excluir a recorrência e os lançamentos ainda não pagos. Conta paga permanece no histórico.</label>`,
        "apagar-recorrencia"
      );
      return;
    }
    if (t.dataset.estAcao === "gerar-recorrente") {
      if (typeof window.ensureDespesasFixasAteMes !== "function") {
        alert("Não foi possível gerar as despesas fixas agora.");
        return;
      }
      const created = await window.ensureDespesasFixasAteMes(core.mesAtualLocal());
      if (created?.error) {
        alert(created.error);
        return;
      }
      await historico("payable", null, "recorrentes_mes", { mes: core.mesAtualLocal(), created: created?.created || 0 });
      await recarregar();
      return;
    }
    if (t.dataset.estAcao === "novo-lancamento") {
      dialogPadrao("+ NOVO LANÇAMENTO", camposLancamentoAvulso(null), "novo-lancamento");
      return;
    }
    if (t.dataset.lancEditar) {
      const item = payables().find((p) => String(p.id) === String(t.dataset.lancEditar));
      if (!item) return;
      if (!core.lancamentoAvulsoEditavel(item)) {
        alert("Conta paga não pode ser editada. O histórico e o Caixa permanecem.");
        return;
      }
      dialogPadrao("Editar lançamento", camposLancamentoAvulso(item), "editar-lancamento");
      return;
    }
    if (t.dataset.lancApagar) {
      const item = payables().find((p) => String(p.id) === String(t.dataset.lancApagar));
      if (!item) return;
      if (!core.lancamentoAvulsoEditavel(item)) {
        alert("Conta paga não pode ser excluída. O histórico e o Caixa permanecem.");
        return;
      }
      if (!confirm("Excluir este lançamento avulso? A conta sai da lista de pendentes. Conta paga, Caixa e histórico permanecem.")) return;
      try {
        const { error } = await sb().from("payables").update({ cancelado: true }).eq("id", item.id).eq("user_id", uid());
        if (error) throw error;
        gravarPayableLocal({ id: item.id, cancelado: true });
        await historico("payable", item.id, "exclusao", { cancelado: true });
        ui.lotePagar.delete(String(item.id));
        await recarregar();
      } catch (err) {
        alert(err.message || String(err));
      }
      return;
    }
    if (t.dataset.estAcao === "nova-despesa") {
      const cats = (ui.extra.categorias || []).filter((c) => c.tipo === "DESPESA" && c.ativa !== false);
      const centros = (ui.extra.centros || []).filter((c) => c.ativo !== false);
      dialogPadrao(
        "Nova despesa",
        `<label>Fornecedor</label><input name="fornecedor" required>
         <label>Descrição</label><input name="descricao" required>
         <label>Categoria</label><select name="categoria">${cats.map((c) => `<option>${esc(c.nome)}</option>`).join("")}</select>
         <label>Centro de custo</label><select name="centro">${centros.map((c) => `<option>${esc(c.nome)}</option>`).join("")}</select>
         <label>Tipo</label><select name="tipo"><option value="UNICA">Única</option><option value="RECORRENTE">Recorrente</option><option value="PARCELADA">Parcelada</option></select>
         <label>Periodicidade</label><select name="recorrencia"><option value="">Escolha se for recorrente</option><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal</option><option value="mensal">Mensal</option><option value="bimestral">Bimestral</option><option value="trimestral">Trimestral</option><option value="semestral">Semestral</option><option value="anual">Anual</option></select>
         <label>Parcelas</label><input name="parcelas" type="number" min="1" value="1">
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required>
         <label>Lançamento</label><input name="lancamento" type="date" value="${core.hojeLocal()}" required>
         <label>Vencimento</label><input name="vencimento" type="date" value="${core.hojeLocal()}" required>
         <label>Observações</label><textarea name="observacoes"></textarea>
         <label>Comprovante</label><input name="anexo" type="file" accept="image/*,.pdf">`,
        "nova-despesa"
      );
      return;
    }
    if (t.dataset.estAcao === "transferir") {
      dialogPadrao(
        "Transferência entre contas",
        `<label>Origem</label><select name="origem">${opcoesConta(ui.contaId)}</select>
         <label>Destino</label><select name="destino">${opcoesConta()}</select>
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required>
         <label>Data</label><input name="data" type="date" value="${core.hojeLocal()}" required>
         <label>Descrição</label><input name="descricao" value="Transferência entre contas">`,
        "transferir"
      );
      return;
    }
    if (t.dataset.estAcao === "caderneta-pagar") {
      if (!ui.selecionados.size) {
        alert("Selecione ao menos uma cobrança.");
        return;
      }
      dialogPadrao(
        "Receber cobranças selecionadas",
        `<input type="hidden" name="chave" value="${esc(chave())}">
         <label>Valor</label><input name="valor" type="number" min="0.01" step="0.01" required>
         <label>Data</label><input name="data" type="date" value="${core.hojeLocal()}" required>
         <label>Conta</label><select name="conta">${opcoesConta(ui.contaId)}</select>`,
        "caderneta"
      );
      return;
    }
    if (t.dataset.estAcao === "caderneta-print") {
      window.print();
      return;
    }
    if (t.dataset.estAcao === "caderneta-export") {
      const api = sit();
      const linhas = [["Placa", "Descricao", "Vencimento", "Saldo", "Situacao"]].concat(
        cobrancasCliente(ui.cliente).map((r) => {
          const v = veiculoDe(r.vehicle_id);
          return [(v && v.placa) || "", descricaoReceber(r), core.dataBr(vencimentoReceber(r)), core.money(api ? api.saldo(r) : 0), core.situacaoReceber(r, api)];
        })
      );
      baixar("caderneta-" + core.hojeLocal() + ".csv", "\uFEFF" + linhas.map((r) => r.join(";")).join("\n"), "text/csv;charset=utf-8");
      return;
    }
    if (t.dataset.estAcao === "rel-print") window.print();
    if (t.dataset.estAcao === "rel-excel") exportarRelatorio(true);
    if (t.dataset.estAcao === "rel-pdf") pdfRelatorio();
    if (t.dataset.estConciliar) {
      try {
        const linha = t.dataset.estConciliar;
        const mov = t.dataset.mov;
        const { error } = await sb().from("finance_conciliacao").update({ situacao: "CONCILIADO", cash_movement_id: mov }).eq("id", linha).eq("user_id", uid());
        if (error) throw error;
        await sb().from("cash_movements").update({ conciliado: true }).eq("id", mov).eq("user_id", uid());
        await carregarExtra();
        render();
      } catch (err) {
        alert(err.message);
      }
      return;
    }
    if (t.dataset.estConciliarManual) {
      const opcoes = cash()
        .filter((m) => core.movimentoRealizado(m) && !m.conciliado)
        .slice(0, 80)
        .map((m) => `<option value="${esc(m.id)}">${esc(core.dataBr(m.data_movimento))} · ${esc(core.money(m.valor))} · ${esc(core.textoLimpo(m.descricao))}</option>`)
        .join("");
      dialogPadrao("Conciliar com movimento existente", `<input type="hidden" name="linha" value="${esc(t.dataset.estConciliarManual)}"><label>Movimento do caixa</label><select name="movimento">${opcoes}</select>`, "conciliar");
      return;
    }
    if (t.dataset.estAdd) {
      const input = document.querySelector(`[data-est-novo="${t.dataset.estAdd}"]`);
      const nome = (input && input.value.trim()) || "";
      if (!nome) return;
      const tipo = t.dataset.estAdd;
      let error = null;
      if (tipo === "conta") ({ error } = await sb().from("finance_contas").insert({ user_id: uid(), nome, tipo: "OUTRA", ativa: true }));
      else if (tipo === "centro") ({ error } = await sb().from("finance_centros").insert({ user_id: uid(), nome, ativo: true }));
      else if (tipo === "cat-receita") ({ error } = await sb().from("finance_categorias").insert({ user_id: uid(), tipo: "RECEITA", nome, ativa: true }));
      else ({ error } = await sb().from("finance_categorias").insert({ user_id: uid(), tipo: "DESPESA", nome, ativa: true }));
      if (error) alert(error.message);
      else {
        await carregarExtra();
        render();
      }
      return;
    }
    if (t.dataset.estRenomear) {
      const nome = prompt("Novo nome");
      if (!nome) return;
      const tipo = t.dataset.estRenomear;
      const tabela = tipo === "conta" ? "finance_contas" : tipo === "centro" ? "finance_centros" : "finance_categorias";
      const { error } = await sb().from(tabela).update({ nome }).eq("id", t.dataset.estId).eq("user_id", uid());
      if (error) alert(error.message);
      else {
        await carregarExtra();
        render();
      }
      return;
    }
    if (t.dataset.estInativar) {
      const tipo = t.dataset.estInativar;
      const tabela = tipo === "conta" ? "finance_contas" : tipo === "centro" ? "finance_centros" : "finance_categorias";
      const campo = tipo === "centro" ? "ativo" : "ativa";
      const atual = (tipo === "conta" ? ui.extra.contas : tipo === "centro" ? ui.extra.centros : ui.extra.categorias).find((x) => String(x.id) === String(t.dataset.estId));
      const ligado = atual && atual[campo] !== false;
      const { error } = await sb().from(tabela).update({ [campo]: !ligado }).eq("id", t.dataset.estId).eq("user_id", uid());
      if (error) alert(error.message);
      else {
        await carregarExtra();
        render();
      }
    }
  }

  function onChange(ev) {
    const t = ev.target;
    if (t.matches("[data-est-busca]")) {
      ui.busca = t.value;
      render();
      const busca = root() && root().querySelector("[data-est-busca]");
      if (busca) {
        busca.focus();
        busca.setSelectionRange(busca.value.length, busca.value.length);
      }
    }
    if (t.matches("[data-est-situacao]")) {
      ui.situacao = t.value;
      render();
    }
    if (t.matches("[data-est-cliente-filtro]")) {
      ui.cliente = t.value;
      render();
    }
    if (t.matches("[data-est-rpp]")) {
      ui.rpp = t.value;
      render();
    }
    if (t.matches("[data-est-placa]")) {
      ui.placa = t.value;
      render();
    }
    if (t.matches("[data-est-fornecedor]")) {
      ui.fornecedor = t.value;
      render();
    }
    if (t.matches("[data-est-categoria]")) {
      ui.categoria = t.value;
      render();
    }
    if (t.matches("[data-fornecedor-cadastro]")) {
      const form = t.closest("form");
      const campo = form && form.querySelector('input[name="fornecedor"]');
      if (campo && t.value) campo.value = t.value;
    }
    if (t.matches("[data-est-tipo-caixa]")) {
      ui.tipoCaixa = t.value;
      render();
    }
    if (t.matches("[data-est-periodo-caixa]")) {
      ui.periodo = t.value;
      render();
    }
    if (t.matches("[data-est-conta]")) {
      ui.contaId = t.value;
      render();
    }
    if (t.matches("[data-fluxo-ano]")) {
      gravarMes(`${t.value}-${mesDaTela().slice(5, 7)}`);
      ativarFiltroMesReceber();
      if (ui.vista === "receber") ui.loteReceber.clear();
      render();
    }
    if (t.matches("[data-fluxo-mes-sel]")) {
      gravarMes(`${mesDaTela().slice(0, 4)}-${t.value}`);
      ativarFiltroMesReceber();
      if (ui.vista === "receber") ui.loteReceber.clear();
      render();
    }
    if (t.matches("[data-receber-sel-todos]")) {
      const ids = listaReceber().filter((r) => sit() && sit().saldo(r) > 0.009).map((r) => String(r.id));
      if (t.checked) ids.forEach((id) => ui.loteReceber.add(id));
      else ids.forEach((id) => ui.loteReceber.delete(id));
      render();
      return;
    }
    if (t.matches("[data-receber-sel]")) {
      if (t.checked) ui.loteReceber.add(String(t.dataset.receberSel));
      else ui.loteReceber.delete(String(t.dataset.receberSel));
      render();
    }
    if (t.matches("[data-pagar-sel-todos]")) {
      const ids = listaPagar().filter((p) => core.saldoPagar(p) > 0.009).map((p) => String(p.id));
      if (t.checked) ids.forEach((id) => ui.lotePagar.add(id));
      else ids.forEach((id) => ui.lotePagar.delete(id));
      render();
      return;
    }
    if (t.matches("[data-pagar-sel]")) {
      if (t.checked) ui.lotePagar.add(String(t.dataset.pagarSel));
      else ui.lotePagar.delete(String(t.dataset.pagarSel));
      render();
    }
    if (t.matches("[data-est-cliente]")) {
      ui.cliente = t.value;
      ui.selecionados.clear();
      render();
    }
    if (t.matches("[data-est-sel]")) {
      if (t.checked) ui.selecionados.add(String(t.dataset.estSel));
      else ui.selecionados.delete(String(t.dataset.estSel));
    }
    if (t.matches("[data-est-relatorio]")) {
      ui.relatorio = t.value;
      render();
    }
    if (t.matches("[data-est-de]")) {
      ui.custom.de = t.value;
      render();
    }
    if (t.matches("[data-est-ate]")) {
      ui.custom.ate = t.value;
      render();
    }
    if (t.matches("[data-est-extrato]") && t.files && t.files[0]) {
      importarExtrato(t.files[0]).catch((err) => alert(err.message || String(err)));
    }
  }

  function bind() {
    document.addEventListener("click", (ev) => {
      if (ev.target.closest("#finEstruturaRoot, #finEstDialog")) onClick(ev);
    });
    document.addEventListener("change", (ev) => {
      if (ev.target.closest("#finEstruturaRoot, #finEstDialog")) onChange(ev);
    });
    document.addEventListener("input", (ev) => {
      if (ev.target.matches("[data-fin-placa-input]") && ev.target.closest("#finEstruturaRoot")) {
        ui.buscaPlaca = ev.target.value;
        return;
      }
      if (ev.target.matches("[data-est-busca]") && ev.target.closest("#finEstruturaRoot")) onChange(ev);
    });
    document.addEventListener("submit", (ev) => {
      const buscaPlaca = ev.target.closest("#finEstruturaRoot form[data-fin-placa-form]");
      if (buscaPlaca) {
        ev.preventDefault();
        const campo = buscaPlaca.querySelector("[data-fin-placa-input]");
        ui.buscaPlaca = campo ? campo.value : "";
        ui.placaConsulta = ui.buscaPlaca;
        ui.placaCicloId = "";
        ui.placaFichaId = "";
        ui.placaEventos = [];
        ui.placaEventosCarregando = false;
        placaFichaSeq += 1;
        render();
        return;
      }
      const form = ev.target.closest("#finEstDialog form[data-est-form]");
      if (!form) return;
      ev.preventDefault();
      onSubmit(form);
    });
  }

  function wrap() {
    if (window.caixaOperacional && typeof window.caixaOperacional.captura === "function" && !window.caixaOperacional.__estrutura) {
      const orig = window.caixaOperacional.captura.bind(window.caixaOperacional);
      window.caixaOperacional.captura = function (view) {
        const aba = core.mapearAba(view);
        if (aba) {
          ativar(aba);
          return true;
        }
        return orig(view);
      };
      const vistaOrig = window.caixaOperacional.vista;
      window.caixaOperacional.vista = function () {
        const view = document.getElementById("viewFinanceiro");
        if (view && view.classList.contains("fin-estrutura-on")) return ui.vista;
        return typeof vistaOrig === "function" ? vistaOrig() : ui.vista;
      };
      window.caixaOperacional.__estrutura = true;
    }
    if (typeof window.setFinanceView === "function" && !window.setFinanceView.__estrutura) {
      const origSet = window.setFinanceView;
      const wrapped = function (view) {
        const aba = core.mapearAba(view);
        if (aba) {
          ativar(aba);
          return;
        }
        return origSet(view);
      };
      wrapped.__estrutura = true;
      window.setFinanceView = wrapped;
    }
  }

  function boot() {
    ensureRoot();
    bind();
    wrap();
    const view = document.getElementById("viewFinanceiro");
    if (view) {
      const obs = new MutationObserver(() => {
        if (!view.classList.contains("hidden") && !view.classList.contains("fin-estrutura-on")) ativar(ui.vista || "receber");
      });
      obs.observe(view, { attributes: true, attributeFilter: ["class"] });
    }
    window.setInterval(wrap, 1500);
    window.addEventListener("resize", ajustarSeparadorMes);
    window.addEventListener("focus", () => {
      if (ui.placaFichaId) render();
    });
  }

  window.financeEstrutura = {
    ativar,
    vista: () => ui.vista,
    render,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
