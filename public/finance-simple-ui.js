/**
 * Interface simples do Financeiro — só apresentação.
 * Lê receivables, payables, cash_movements e vehicles já carregados.
 * Não grava, não apaga e não recalcula valores históricos.
 */
(function financeSimpleUi(global) {
  "use strict";

  function esc(s) {
    return typeof escapeHtml === "function"
      ? escapeHtml(s)
      : String(s ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
  }

  function money(n) {
    if (typeof formatCurrency === "function") return formatCurrency(n);
    return Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function todayYmd() {
    if (typeof financeTodayYmd === "function") return financeTodayYmd();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function addDays(ymd, days) {
    const d = new Date(`${ymd}T12:00:00`);
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function monthYm() {
    return todayYmd().slice(0, 7);
  }

  function ymdFromDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function weekStartYmd(asOf) {
    const d = new Date(`${asOf}T12:00:00`);
    const day = d.getDay();
    const diff = day === 0 ? 6 : day - 1;
    d.setDate(d.getDate() - diff);
    return ymdFromDate(d);
  }

  function monthStartYmd(asOf) {
    return `${String(asOf).slice(0, 7)}-01`;
  }

  function prevMonthRange(asOf) {
    const d = new Date(`${monthStartYmd(asOf)}T12:00:00`);
    d.setDate(0);
    const to = ymdFromDate(d);
    return { from: `${to.slice(0, 7)}-01`, to };
  }

  function opsDashState() {
    if (!global.finOpsDash) {
      global.finOpsDash = {
        period: "month",
        customFrom: "",
        customTo: "",
        screen: "home",
        receberSituacao: "todos",
        receberVencimento: "todos",
        receberBusca: "",
        receberPage: 1,
        saldoVisivel: true,
      };
    }
    const st = global.finOpsDash;
    if (st.receberSituacao == null) st.receberSituacao = "todos";
    if (st.receberVencimento == null) st.receberVencimento = "todos";
    if (st.receberBusca == null) st.receberBusca = "";
    if (!st.receberPage) st.receberPage = 1;
    if (st.saldoVisivel == null) st.saldoVisivel = true;
    return st;
  }

  function opsDashRange() {
    const st = opsDashState();
    const today = todayYmd();
    if (st.period === "today") return { from: today, to: today, label: "Hoje" };
    if (st.period === "week") return { from: weekStartYmd(today), to: today, label: "Esta semana" };
    if (st.period === "prev_month") {
      const r = prevMonthRange(today);
      return { from: r.from, to: r.to, label: "Mês anterior" };
    }
    if (st.period === "custom") {
      let from = st.customFrom || monthStartYmd(today);
      let to = st.customTo || today;
      if (from > to) [from, to] = [to, from];
      return { from, to, label: "Período personalizado" };
    }
    return { from: monthStartYmd(today), to: today, label: "Este mês" };
  }

  function cashInRange(from, to) {
    if (typeof financeCaixaMovsForPeriod === "function") {
      return financeCaixaMovsForPeriod("", { useDomFilters: false, de: from, ate: to });
    }
    return [];
  }

  function cashTotals(movs) {
    if (typeof global.financeCaixaTotalsForMovs === "function") return global.financeCaixaTotalsForMovs(movs);
    let entradas = 0;
    let saidas = 0;
    (movs || []).forEach((mov) => {
      const v = typeof global.financeCashMovValor === "function" ? global.financeCashMovValor(mov) : Number(mov?.valor || 0);
      if (typeof global.financeCashIsEntrada === "function" && global.financeCashIsEntrada(mov)) entradas += v;
      else if (typeof global.financeCashIsSaida === "function" && global.financeCashIsSaida(mov)) saidas += v;
    });
    return { entradas, saidas, saldo: entradas - saidas };
  }

  function isEntrada(mov) {
    return typeof global.financeCashIsEntrada === "function" && global.financeCashIsEntrada(mov);
  }

  function isSaida(mov) {
    return typeof global.financeCashIsSaida === "function" && global.financeCashIsSaida(mov);
  }

  function movValor(mov) {
    return typeof global.financeCashMovValor === "function" ? global.financeCashMovValor(mov) : Number(mov?.valor || 0);
  }

  function movYmd(mov) {
    if (typeof global.financeCaixaMovCompetenciaYmd === "function") return global.financeCaixaMovCompetenciaYmd(mov) || "";
    return String(mov?.data_movimento || mov?.created_at || "").slice(0, 10);
  }

  function stripMeta(text) {
    let raw = String(text || "");
    const mark = "[[finmeta:";
    const end = raw.lastIndexOf("]]");
    if (raw.includes(mark) && end >= 0) raw = raw.slice(end + 2);
    return raw.replace(/^\s*di[aá]rias\s*[—\-–:]\s*/i, "").replace(/\s+/g, " ").trim();
  }

  function monthLabel(ym) {
    const names = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const m = Number(String(ym).slice(5, 7));
    return names[m - 1] || ym;
  }

  function monthsEnding(endYm, count) {
    let y = Number(String(endYm).slice(0, 4));
    let m = Number(String(endYm).slice(5, 7));
    const out = [];
    for (let i = 0; i < count; i += 1) {
      out.unshift(`${y}-${String(m).padStart(2, "0")}`);
      m -= 1;
      if (m === 0) {
        m = 12;
        y -= 1;
      }
    }
    return out;
  }

  function lastDay(ym) {
    const y = Number(String(ym).slice(0, 4));
    const m = Number(String(ym).slice(5, 7));
    const d = new Date(y, m, 0);
    return ymdFromDate(d);
  }

  function chartHtml(range) {
    const endYm = String(range.to || todayYmd()).slice(0, 7);
    const months = monthsEnding(endYm, 6);
    const movs = cashInRange(`${months[0]}-01`, lastDay(months[months.length - 1]));
    const buckets = new Map(months.map((ym) => [ym, { in: 0, out: 0 }]));
    movs.forEach((mov) => {
      const ym = movYmd(mov).slice(0, 7);
      const bucket = buckets.get(ym);
      if (!bucket) return;
      const v = movValor(mov);
      if (isEntrada(mov)) bucket.in += v;
      else if (isSaida(mov)) bucket.out += v;
    });
    const max = Math.max(1, ...[...buckets.values()].flatMap((b) => [b.in, b.out]));
    const bars = months
      .map((ym) => {
        const b = buckets.get(ym);
        const hIn = Math.round((b.in / max) * 100);
        const hOut = Math.round((b.out / max) * 100);
        return `<div class="fin-ops-bar">
          <div class="fin-ops-bar-pair">
            <i class="fin-ops-bar-in" style="height:${hIn}%" title="Entradas ${esc(money(b.in))}"></i>
            <i class="fin-ops-bar-out" style="height:${hOut}%" title="Saídas ${esc(money(b.out))}"></i>
          </div>
          <span>${esc(monthLabel(ym))}</span>
        </div>`;
      })
      .join("");
    return `<section class="fin-ops-chart">
      <h3 class="fin-simple-h">Entradas x Saídas</h3>
      <p class="notice">Evolução mensal do que entrou e do que saiu de fato.</p>
      <div class="fin-ops-legend"><span><i class="fin-ops-dot fin-ops-dot--in"></i> Entradas</span><span><i class="fin-ops-dot fin-ops-dot--out"></i> Saídas</span></div>
      <div class="fin-ops-bars">${bars}</div>
    </section>`;
  }

  function weekBucketsForRange(range) {
    const from = range.from;
    const to = range.to;
    const start = new Date(`${from}T12:00:00`);
    const end = new Date(`${to}T12:00:00`);
    const weeks = [];
    let cursor = new Date(start);
    let idx = 1;
    while (cursor <= end && weeks.length < 6) {
      const wFrom = ymdFromDate(cursor);
      const wEnd = new Date(cursor);
      wEnd.setDate(wEnd.getDate() + 6);
      if (wEnd > end) wEnd.setTime(end.getTime());
      const wTo = ymdFromDate(wEnd);
      weeks.push({ key: `w${idx}`, label: `Sem ${idx}`, from: wFrom, to: wTo, in: 0, out: 0 });
      cursor.setDate(cursor.getDate() + 7);
      idx += 1;
    }
    if (!weeks.length) weeks.push({ key: "w1", label: "Sem 1", from, to, in: 0, out: 0 });
    const movs = cashInRange(from, to);
    movs.forEach((mov) => {
      const ymd = movYmd(mov);
      if (!ymd) return;
      const week = weeks.find((w) => ymd >= w.from && ymd <= w.to);
      if (!week) return;
      const v = movValor(mov);
      if (isEntrada(mov)) week.in += v;
      else if (isSaida(mov)) week.out += v;
    });
    return weeks;
  }

  function weekChartHtml(range) {
    const weeks = weekBucketsForRange(range);
    const max = Math.max(1, ...weeks.flatMap((w) => [w.in, w.out]));
    const bars = weeks
      .map((w) => {
        const hIn = Math.round((w.in / max) * 100);
        const hOut = Math.round((w.out / max) * 100);
        return `<div class="fin-ops-bar">
          <div class="fin-ops-bar-pair">
            <i class="fin-ops-bar-in" style="height:${hIn}%" title="Entradas ${esc(money(w.in))}"></i>
            <i class="fin-ops-bar-out" style="height:${hOut}%" title="Saídas ${esc(money(w.out))}"></i>
          </div>
          <span>${esc(w.label)}</span>
        </div>`;
      })
      .join("");
    return `<section class="fin-vg-chart fin-act-panel">
      <div class="fin-vg-panel-head">
        <h3>Fluxo de caixa</h3>
        <span class="notice" style="margin:0">${esc(range.label)}</span>
      </div>
      <div class="fin-ops-legend"><span><i class="fin-ops-dot fin-ops-dot--in"></i> Entradas</span><span><i class="fin-ops-dot fin-ops-dot--out"></i> Saídas</span></div>
      <div class="fin-ops-bars">${bars}</div>
    </section>`;
  }

  function statusTone(status) {
    const s = String(status || "");
    if (/recebido|pago/i.test(s)) return "ok";
    if (/vencido|atrasado/i.test(s)) return "late";
    return "due";
  }

  function formatDue(ymd) {
    if (!ymd) return "—";
    if (typeof formatDate === "function") return formatDate(ymd);
    const [y, m, d] = String(ymd).split("-");
    return d && m && y ? `${d}/${m}/${y}` : ymd;
  }

  function isRecorrentePayable(p) {
    if (!p) return false;
    const modo = String(p.modo || p.tipo_lancamento || p.tipo || p.recorrencia || "").toUpperCase();
    if (/RECORRENTE|MENSAL/.test(modo)) return true;
    if (p.recorrente === true || p.recorrente_ativo === true) return true;
    const meta = String(p.observacoes || p.descricao || "");
    return /RECORRENTE|MENSALISTA/i.test(meta);
  }

  function recorrentesAtivas() {
    const payables = global.state?.payables || [];
    const list = payables
      .filter((p) => isRecorrentePayable(p))
      .filter((p) => {
        const st = String(p.status || "").toUpperCase();
        return st !== "PAGO" && st !== "CANCELADO";
      });
    const byName = new Map();
    list.forEach((p) => {
      const nome = p.fornecedor || p.descricao || p.categoria || "Despesa";
      const key = String(nome).toLowerCase();
      if (!byName.has(key)) byName.set(key, p);
    });
    if (byName.size) return [...byName.values()].slice(0, 6);
    const contacts = global.state?.financeContacts || global.state?.finContacts || [];
    return (contacts || [])
      .filter((c) => c && (c.recorrente_ativo || c.recorrente))
      .slice(0, 6)
      .map((c) => ({
        fornecedor: c.nome || c.razao_social || "Contato",
        valor: Number(c.valor_padrao || c.valor || 0),
        dia: c.dia_vencimento || c.dia || "",
        status: "Ativa",
        _contact: true,
      }));
  }

  function kpiCard({ label, valueHtml, value, meta, goto, tone, id, trailingHtml }) {
    const go = goto ? ` data-fin-simple-goto="${esc(goto)}"` : "";
    const toneCls = tone ? ` fin-vg-kpi--${esc(tone)}` : "";
    const idAttr = id ? ` data-fin-vg-kpi="${esc(id)}"` : "";
    const shown = valueHtml != null ? valueHtml : esc(value || "");
    return `<div class="fin-vg-kpi${toneCls}" role="button" tabindex="0"${go}${idAttr}>
      <span class="fin-vg-kpi-label">${esc(label)}</span>
      <div class="fin-vg-kpi-value-row">
        <strong class="fin-vg-kpi-value">${shown}</strong>
        ${trailingHtml || ""}
      </div>
      ${meta ? `<small class="fin-vg-kpi-meta">${esc(meta)}</small>` : ""}
    </div>`;
  }

  function card(label, value, hint, goto, extraClass) {
    const go = goto ? ` data-fin-simple-goto="${esc(goto)}"` : "";
    const cls = extraClass ? ` fin-simple-card--${esc(extraClass)}` : "";
    return `<button type="button" class="fin-simple-card${cls}"${go}>
      <span class="fin-card-label">${esc(label)}</span>
      <strong>${esc(value)}</strong>
      ${hint ? `<small>${esc(hint)}</small>` : ""}
    </button>`;
  }

  function attentionItem(tone, title, count, value, goto) {
    return `<button type="button" class="fin-simple-attn fin-simple-attn--${tone}" data-fin-simple-goto="${esc(goto)}">
      <span>${esc(title)}</span>
      <strong>${esc(String(count))} · ${esc(money(value))}</strong>
    </button>`;
  }

  function diariasGeradasNoDia(vehicles, ymd) {
    if (typeof calcDiariaValorGeradoNoDiaLocal !== "function") return 0;
    return (vehicles || []).reduce((s, v) => s + Number(calcDiariaValorGeradoNoDiaLocal(v, ymd) || 0), 0);
  }

  function diariasGeradasNoMes(vehicles, ym) {
    if (typeof sumDiariasGeradasNoMes === "function") return sumDiariasGeradasNoMes(ym, vehicles || []);
    return 0;
  }

  function contasReceberAbertas() {
    if (typeof global.financeContasReceberList === "function") return global.financeContasReceberList();
    if (typeof financeContasReceberList === "function") return financeContasReceberList();
    return [];
  }

  function statusReceber(r) {
    if (typeof financeReceivableDisplayStatus === "function") return financeReceivableDisplayStatus(r);
    return String(r?.status || "");
  }

  function dueReceber(r) {
    if (typeof financeContaDueYmd === "function") return financeContaDueYmd(r, "receivable");
    return String(r?.period_end || "").slice(0, 10);
  }

  function recentPaid(limit) {
    const list =
      typeof financeReceivablePaidList === "function"
        ? financeReceivablePaidList()
        : (global.state?.receivables || []).filter((r) => String(r.status || "").toUpperCase() === "PAGO");
    return [...list]
      .sort((a, b) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")))
      .slice(0, limit);
  }

  global.financeDashboardRender = function financeRenderSimpleDashboard(_data, ctx) {
    const root = document.getElementById("finDashRoot");
    if (!root) return;
    document.getElementById("finDashFilterBar")?.classList.add("hub-dash-legacy-hidden");
    const bar = document.getElementById("finDashFilterBar");
    if (bar) {
      bar.hidden = true;
      bar.setAttribute("aria-hidden", "true");
    }

    const m = ctx?.metrics || (typeof global.financeMetrics === "function" ? global.financeMetrics() : {});
    const recsAll = contasReceberAbertas();
    const today = todayYmd();
    const st = opsDashState();
    const range = opsDashRange();
    const movs = cashInRange(range.from, range.to);
    const fluxo = cashTotals(movs);
    const fmt = ctx?.formatCurrency || money;
    const totalReceber = Number(m.totalReceber != null ? m.totalReceber : recsAll.reduce((s, r) => s + Number(r.valor || 0), 0));
    const totalPagar = Number(m.totalPagar || 0);
    const receitas = Number(fluxo.entradas || m.recebidoMes || 0);
    const despesas = Number(fluxo.saidas || m.despesasMes || 0);
    const saldo = Number(m.saldo != null ? m.saldo : fluxo.saldo || 0);
    const resultado = receitas - despesas;
    const payablesAbertas =
      typeof global.financePayablesAbertas === "function"
        ? global.financePayablesAbertas()
        : (global.state?.payables || []).filter((p) => String(p.status || "").toUpperCase() !== "PAGO");

    const periods = [
      ["today", "Hoje"],
      ["month", "Este mês"],
      ["prev_month", "Mês anterior"],
      ["custom", "Personalizado"],
    ];
    const periodBtns = periods
      .map(
        ([id, label]) =>
          `<button type="button" class="fin-act-chip${st.period === id ? " is-active" : ""}" data-fin-ops-period="${id}">${label}</button>`
      )
      .join("");
    const customHidden = st.period === "custom" ? "" : " hidden";
    const periodBar = `<div class="fin-vg-period-row">
        <div class="fin-act-chips fin-ops-period" aria-label="Período">${periodBtns}</div>
        <div class="fin-ops-custom${customHidden}">
          <label>De <input type="date" id="finOpsCustomFrom" value="${esc(st.customFrom || range.from)}" /></label>
          <label>Até <input type="date" id="finOpsCustomTo" value="${esc(st.customTo || range.to)}" /></label>
        </div>
        <span class="fin-vg-period-label">Período: ${esc(range.label)}</span>
      </div>`;

    if (st.screen === "recebidos" || st.screen === "saidas" || st.screen === "fluxo") {
      root.innerHTML = `<div class="fin-simple-dash fin-ops-dash">
        <button type="button" class="secondary" data-fin-ops-home>← Visão financeira</button>
        ${periodBar}
        ${movementScreen(st.screen, movs, fluxo, fmt, range)}
      </div>`;
      return;
    }

    const saldoTxt = st.saldoVisivel ? fmt(saldo) : "••••••";
    const kpis = `
      <div class="fin-vg-kpis" aria-label="Indicadores financeiros">
        ${kpiCard({
          label: "Saldo do Caixa",
          value: saldoTxt,
          trailingHtml: `<span class="fin-vg-eye" data-fin-vg-toggle-saldo role="button" tabindex="0" aria-label="${st.saldoVisivel ? "Ocultar saldo" : "Mostrar saldo"}">${st.saldoVisivel ? "👁" : "👁‍🗨"}</span>`,
          meta: "Entradas − saídas",
          goto: "caixa",
          tone: "cash",
          id: "saldo",
        })}
        ${kpiCard({
          label: "Total a Receber",
          value: fmt(totalReceber),
          meta: `${recsAll.length} cobrança(s)`,
          goto: "receber:todos",
          tone: "in",
        })}
        ${kpiCard({
          label: "Total a Pagar",
          value: fmt(totalPagar),
          meta: `${payablesAbertas.length} despesa(s)`,
          goto: "pagar",
          tone: "out",
        })}
        ${kpiCard({
          label: "Receitas (Recebidas)",
          value: fmt(receitas),
          meta: range.label,
          goto: "tela:recebidos",
          tone: "paid",
        })}
        ${kpiCard({
          label: "Despesas (Pagas)",
          value: fmt(despesas),
          meta: range.label,
          goto: "tela:saidas",
          tone: "pay",
        })}
        ${kpiCard({
          label: "Resultado do Período",
          value: fmt(resultado),
          meta: "Receitas − despesas",
          goto: "tela:fluxo",
          tone: resultado < 0 ? "neg" : "result",
        })}
      </div>`;

    const tabs = `<div class="fin-vg-tabs" role="tablist" aria-label="Atalhos financeiros">
        <div class="fin-vg-tab" role="button" tabindex="0" data-fin-simple-goto="receber:todos"><span class="fin-vg-tab-ico" aria-hidden="true">↓</span> Entradas</div>
        <div class="fin-vg-tab" role="button" tabindex="0" data-fin-simple-goto="pagar"><span class="fin-vg-tab-ico" aria-hidden="true">↑</span> Saídas</div>
        <div class="fin-vg-tab" role="button" tabindex="0" data-fin-simple-goto="caixa"><span class="fin-vg-tab-ico" aria-hidden="true">▣</span> Caixa</div>
      </div>`;

    let rows = [...recsAll];
    const q = String(st.receberBusca || "").trim().toLowerCase();
    if (q) {
      rows = rows.filter((r) => {
        const vehicle = (global.state?.vehicles || []).find((v) => String(v.id) === String(r.vehicle_id || ""));
        const ident = typeof global.financeReceivableDevedorIdentity === "function" ? global.financeReceivableDevedorIdentity(r) : null;
        const blob = [vehicle?.placa, ident?.nome, r.descricao, r.observacoes, statusReceber(r)].join(" ").toLowerCase();
        return blob.includes(q);
      });
    }
    if (st.receberSituacao === "recebido") rows = rows.filter((r) => /recebido|pago/i.test(statusReceber(r)));
    else if (st.receberSituacao === "a_vencer") rows = rows.filter((r) => /a vencer|em aberto|pendente/i.test(statusReceber(r)));
    else if (st.receberSituacao === "vencido") rows = rows.filter((r) => /vencido|atrasado/i.test(statusReceber(r)));
    if (st.receberVencimento === "hoje") rows = rows.filter((r) => dueReceber(r) === today);
    else if (st.receberVencimento === "7d") {
      const lim = addDays(today, 7);
      rows = rows.filter((r) => {
        const d = dueReceber(r);
        return d && d >= today && d <= lim;
      });
    } else if (st.receberVencimento === "mes") {
      const ym = today.slice(0, 7);
      rows = rows.filter((r) => String(dueReceber(r) || "").startsWith(ym));
    }
    rows.sort((a, b) => String(dueReceber(a) || "").localeCompare(String(dueReceber(b) || "")));
    const pageSize = 8;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    if (st.receberPage > pages) st.receberPage = pages;
    if (st.receberPage < 1) st.receberPage = 1;
    const pageRows = rows.slice((st.receberPage - 1) * pageSize, st.receberPage * pageSize);
    const tableBody = pageRows.length
      ? pageRows
          .map((r) => {
            const vehicle = (global.state?.vehicles || []).find((v) => String(v.id) === String(r.vehicle_id || ""));
            const ident = typeof global.financeReceivableDevedorIdentity === "function" ? global.financeReceivableDevedorIdentity(r) : null;
            const status = statusReceber(r);
            const tone = statusTone(status);
            const desc =
              stripMeta(r.descricao || r.observacoes || "") ||
              (vehicle ? [vehicle.marca, vehicle.modelo].filter(Boolean).join(" ") : "") ||
              "Cobrança";
            const nfRaw = r.nota_fiscal || r.nfse || r.numero_nf || "";
            const nf = nfRaw
              ? `<span class="fin-vg-nf fin-vg-nf--ok">Emitida</span>`
              : `<span class="fin-vg-nf fin-vg-nf--pending">Pendente</span>`;
            const placa = vehicle?.placa || "—";
            const placaCell = vehicle?.id
              ? `<button type="button" class="vp-plate-open vp-plate-open--text" data-open-vehicle="${esc(vehicle.id)}">${esc(placa)}</button>`
              : esc(placa);
            return `<tr>
              <td data-label="Vencimento">${esc(formatDue(dueReceber(r)))}</td>
              <td data-label="Placa">${placaCell}</td>
              <td data-label="Cliente / Responsável">${esc(ident?.nome || "—")}</td>
              <td data-label="Descrição">${esc(desc)}</td>
              <td data-label="Valor">${esc(fmt(r.valor))}</td>
              <td data-label="Nota Fiscal">${nf}</td>
              <td data-label="Status"><span class="fin-vg-status fin-vg-status--${tone}">${esc(status || "—")}</span></td>
              <td data-label="Ações"><button type="button" class="secondary" data-fin-open-recebimento="${esc(r.id)}">Abrir</button></td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="8" class="notice">Nenhuma cobrança encontrada com os filtros atuais.</td></tr>`;

    const pageBtns = Array.from({ length: pages }, (_, i) => i + 1)
      .filter((p) => pages <= 5 || p === 1 || p === pages || Math.abs(p - st.receberPage) <= 1)
      .map(
        (p) =>
          `<button type="button" class="fin-vg-page${p === st.receberPage ? " is-active" : ""}" data-fin-vg-page="${p}">${p}</button>`
      )
      .join("");

    const receberPanel = `<section class="fin-vg-receber fin-act-panel">
        <div class="fin-vg-panel-head">
          <div>
            <h3>Contas a receber (Entradas)</h3>
            <p class="notice" style="margin:4px 0 0">Títulos em aberto e cobranças do pátio no período selecionado.</p>
          </div>
          <div class="fin-vg-panel-actions">
            <button type="button" class="secondary" data-fin-simple-goto="receber:todos">Exportar / ver todas</button>
            <button type="button" data-fin-simple-goto="cobrancas">+ Nova cobrança (do Pátio)</button>
          </div>
        </div>
        <div class="fin-vg-filters">
          <input type="search" id="finVgReceberBusca" value="${esc(st.receberBusca)}" placeholder="Buscar por placa, cliente ou descrição..." autocomplete="off" />
          <select id="finVgReceberSituacao" aria-label="Situação">
            <option value="todos"${st.receberSituacao === "todos" ? " selected" : ""}>Situação: Todas</option>
            <option value="a_vencer"${st.receberSituacao === "a_vencer" ? " selected" : ""}>A vencer</option>
            <option value="vencido"${st.receberSituacao === "vencido" ? " selected" : ""}>Vencido</option>
            <option value="recebido"${st.receberSituacao === "recebido" ? " selected" : ""}>Recebido</option>
          </select>
          <select id="finVgReceberVencimento" aria-label="Vencimento">
            <option value="todos"${st.receberVencimento === "todos" ? " selected" : ""}>Vencimento: Todos</option>
            <option value="hoje"${st.receberVencimento === "hoje" ? " selected" : ""}>Vence hoje</option>
            <option value="7d"${st.receberVencimento === "7d" ? " selected" : ""}>Próximos 7 dias</option>
            <option value="mes"${st.receberVencimento === "mes" ? " selected" : ""}>Este mês</option>
          </select>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Vencimento</th><th>Placa</th><th>Cliente / Responsável</th><th>Descrição do Serviço</th>
                <th>Valor</th><th>Nota Fiscal</th><th>Status</th><th>Ações</th>
              </tr>
            </thead>
            <tbody>${tableBody}</tbody>
          </table>
        </div>
        <div class="fin-vg-pager">
          <span>${rows.length} registro(s)</span>
          <div class="fin-vg-pages">${pageBtns}</div>
        </div>
      </section>`;

    const recorrentes = recorrentesAtivas();
    const recorrentesHtml = recorrentes.length
      ? `<ul class="fin-vg-rec-list">${recorrentes
          .map((p) => {
            const nome = p.fornecedor || p.descricao || "Despesa";
            const dia = p.dia || (dueReceber(p) ? String(dueReceber(p)).slice(8, 10) : "") || "—";
            const valor = Number(p.valor || 0);
            return `<li>
              <div>
                <strong>${esc(nome)}</strong>
                <span>Todo dia ${esc(dia)}</span>
              </div>
              <div class="fin-vg-rec-right">
                <strong>${esc(fmt(valor))}</strong>
                <span class="fin-vg-status fin-vg-status--ok">Ativa</span>
              </div>
            </li>`;
          })
          .join("")}</ul>`
      : `<p class="notice" style="margin:0">Nenhuma despesa recorrente ativa encontrada.</p>`;

    const aside = `<aside class="fin-vg-aside">
        <section class="fin-act-panel">
          <h3>Ações rápidas</h3>
          <div class="fin-vg-quick">
            <button type="button" data-fin-simple-goto="pagar">+ Lançar despesa (saída)</button>
            <button type="button" class="secondary" data-fin-simple-goto="recorrentes">Cadastrar despesa recorrente</button>
            <button type="button" class="secondary" data-fin-simple-goto="receber:todos">Novo recebimento (entrada)</button>
          </div>
        </section>
        <section class="fin-act-panel">
          <div class="fin-vg-panel-head">
            <h3>Despesas recorrentes</h3>
            <button type="button" class="secondary" data-fin-simple-goto="recorrentes">Ver todas</button>
          </div>
          ${recorrentesHtml}
        </section>
        ${weekChartHtml(range)}
      </aside>`;

    root.innerHTML = `
      <div class="fin-vg fin-simple-dash">
        ${periodBar}
        ${kpis}
        ${tabs}
        <div class="fin-vg-body">
          ${receberPanel}
          ${aside}
        </div>
      </div>`;
  };

  function movementScreen(screen, movs, fluxo, fmt, range) {
    if (screen === "fluxo") {
      return `<h3 class="fin-simple-h">Fluxo de caixa</h3>
        <p class="notice">${esc(range.label)}: o que entrou e o que saiu de fato.</p>
        <div class="fin-simple-grid fin-ops-kpis">
          ${card("Entradas", fmt(fluxo.entradas), "Total recebido", "tela:recebidos", "in")}
          ${card("Saídas", fmt(fluxo.saidas), "Total pago", "tela:saidas", "out")}
          ${card("Saldo", fmt(fluxo.saldo), "Entradas − saídas", "", Number(fluxo.saldo) < 0 ? "neg" : "saldo")}
        </div>
        ${chartHtml(range)}`;
    }
    const entrada = screen === "recebidos";
    const rows = (movs || []).filter((mov) => (entrada ? isEntrada(mov) : isSaida(mov)));
    rows.sort((a, b) => movYmd(b).localeCompare(movYmd(a)));
    const total = rows.reduce((s, mov) => s + movValor(mov), 0);
    const body = rows.length
      ? rows.map((mov) => movementRow(mov)).join("")
      : `<tr><td colspan="7" class="notice">Nenhuma movimentação neste período.</td></tr>`;
    return `<h3 class="fin-simple-h">${entrada ? "Recebidos" : "Despesas / Saídas"}</h3>
      <p><strong>Total do período:</strong> ${esc(fmt(total))}</p>
      <div class="table-wrap section-card">
        <table class="table">
          <thead><tr><th>Data</th><th>Devedor</th><th>Placa</th><th>RPP/RPV</th><th>Valor</th><th>Forma</th><th>Ações</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
  }

  function movementRow(mov) {
    const rec = (global.state?.receivables || []).find((r) => String(r.id) === String(mov?.conta_id || ""));
    const pay = !rec ? (global.state?.payables || []).find((p) => String(p.id) === String(mov?.conta_id || "")) : null;
    const vehicle = rec?.vehicle_id ? (global.state?.vehicles || []).find((v) => String(v.id) === String(rec.vehicle_id)) : null;
    const ident = rec && typeof global.financeReceivableDevedorIdentity === "function" ? global.financeReceivableDevedorIdentity(rec) : null;
    const veiculoTxt = [vehicle?.placa, [vehicle?.marca, vehicle?.modelo].filter(Boolean).join(" ")].filter(Boolean).join(" • ");
    const devedor = ident?.nome || pay?.fornecedor || (vehicle ? veiculoTxt : "") || stripMeta(mov?.descricao) || "—";
    const placa = vehicle?.placa || "—";
    const rpp = rec && typeof global.financeReceberRppNome === "function" ? global.financeReceberRppNome(rec, vehicle) : "—";
    const rpv = vehicle && typeof global.financeVehicleRpvNome === "function" ? global.financeVehicleRpvNome(vehicle) : "—";
    const data = typeof formatDate === "function" ? formatDate(movYmd(mov)) : movYmd(mov);
    const forma = mov?.forma_pagamento || "—";
    const abrir = rec
      ? `<button type="button" class="secondary" data-fin-open-recebimento="${esc(rec.id)}">Abrir</button>`
      : "";
    const cdr = vehicle
      ? `<button type="button" class="secondary" data-fin-print-cdr="${esc(vehicle.id)}">Imprimir CDF</button>`
      : "";
    const comprovante =
      rec && isEntrada(mov)
        ? `<button type="button" class="secondary" data-fin-print-comprovante="${esc(rec.id)}" data-fin-print-comprovante-mov="${esc(mov?.id || "")}">Comprovante de Pagamento</button>`
        : "";
    return `<tr>
      <td data-label="Data">${esc(data || "—")}</td>
      <td data-label="Devedor">${esc(devedor || "—")}</td>
      <td data-label="Placa">${vehicle?.id ? `<button type="button" class="vp-plate-open vp-plate-open--text" data-open-vehicle="${esc(vehicle.id)}">${esc(placa)}</button>` : esc(placa)}</td>
      <td data-label="RPP/RPV">${esc([rpp, rpv].filter((x) => x && x !== "—").join(" · ") || "—")}</td>
      <td data-label="Valor">${esc(money(movValor(mov)))}</td>
      <td data-label="Forma">${esc(forma)}</td>
      <td data-label="Ações">${abrir} ${cdr} ${comprovante}</td>
    </tr>`;
  }

  function accountNameForMov(mov) {
    if (typeof financeMovContaLabel === "function") return financeMovContaLabel(mov) || "Caixa";
    return (global.state?.settings && global.state.settings.conta_bancaria) || "Caixa";
  }

  global.financeRenderContas = function financeRenderContas() {
    const body = document.getElementById("finContasBody");
    const extract = document.getElementById("finContasExtractBody");
    const title = document.getElementById("finContasExtractTitle");
    if (!body) return;
    const movs =
      typeof financeCaixaMovsMerged === "function" ? financeCaixaMovsMerged() : global.state?.cash || [];
    const byName = new Map();
    const def = (global.state?.settings && global.state.settings.conta_bancaria) || "Caixa";
    if (!byName.has(def)) byName.set(def, { entradas: 0, saidas: 0, n: 0 });
    movs.forEach((mov) => {
      const name = accountNameForMov(mov) || def;
      const rec = byName.get(name) || { entradas: 0, saidas: 0, n: 0 };
      const val = typeof financeCashMovValor === "function" ? financeCashMovValor(mov) : Number(mov.valor || 0);
      const entrada = typeof financeCashIsEntrada === "function" ? financeCashIsEntrada(mov) : String(mov.tipo_conta || "").toUpperCase() === "RECEBER";
      if (entrada) rec.entradas += val;
      else rec.saidas += val;
      rec.n += 1;
      byName.set(name, rec);
    });
    const selected = document.getElementById("finContasRoot")?.dataset.account || "";
    body.innerHTML = [...byName.entries()]
      .map(([nome, rec]) => {
        const saldo = rec.entradas - rec.saidas;
        const active = selected === nome ? " fin-row-selected" : "";
        return `<tr class="${active.trim()}" data-fin-conta-nome="${esc(nome)}">
          <td data-label="Conta"><button type="button" class="secondary" data-fin-open-conta="${esc(nome)}">${esc(nome)}</button></td>
          <td data-label="Entradas">${esc(money(rec.entradas))}</td>
          <td data-label="Saídas">${esc(money(rec.saidas))}</td>
          <td data-label="Saldo atual"><strong>${esc(money(saldo))}</strong></td>
          <td data-label="Movimentos">${rec.n}</td>
        </tr>`;
      })
      .join("");

    const focus = selected || [...byName.keys()][0] || def;
    if (title) title.textContent = `Extrato — ${focus}`;
    const extractMovs = [...movs]
      .filter((m) => accountNameForMov(m) === focus)
      .sort((a, b) =>
        String(a.data_movimento || a.created_at || "").localeCompare(String(b.data_movimento || b.created_at || ""))
      );
    let running = 0;
    if (extract) {
      if (!extractMovs.length) {
        extract.innerHTML = `<tr><td colspan="5" class="notice">Nenhuma movimentação nesta conta. O histórico existente permanece no módulo Movimentações.</td></tr>`;
        return;
      }
      extract.innerHTML = extractMovs
        .map((mov) => {
          const entrada = typeof financeCashIsEntrada === "function" ? financeCashIsEntrada(mov) : false;
          const val = typeof financeCashMovValor === "function" ? financeCashMovValor(mov) : Number(mov.valor || 0);
          running += entrada ? val : -val;
          const data =
            typeof formatDate === "function"
              ? formatDate(mov.data_movimento || mov.created_at)
              : String(mov.data_movimento || "").slice(0, 10);
          const desc =
            typeof financeDescricaoMovimentoVisivel === "function"
              ? financeDescricaoMovimentoVisivel(mov) || stripMeta(mov.descricao || "")
              : stripMeta(mov.descricao || "");
          return `<tr>
            <td data-label="Data">${esc(data || "—")}</td>
            <td data-label="Descrição">${esc(desc || "—")}</td>
            <td data-label="Entrada">${entrada ? esc(money(val)) : "—"}</td>
            <td data-label="Saída">${entrada ? "—" : esc(money(val))}</td>
            <td data-label="Saldo após">${esc(money(running))}</td>
          </tr>`;
        })
        .join("");
    }
  };

  global.financeSimpleGoto = function financeSimpleGoto(spec) {
    const [view, quick] = String(spec || "").split(":");
    const range = opsDashRange();
    if (view === "em_patio" || view === "diarias") {
      if (typeof setFinanceView === "function") setFinanceView("em_patio");
      return;
    }
    if (view === "contas") {
      if (typeof setFinanceView === "function") setFinanceView("caixa");
      return;
    }
    if (view === "relatorios") {
      if (typeof setFinanceView === "function") setFinanceView("dashboard");
      return;
    }
    if (view === "caixa") {
      if (typeof setFinanceView === "function") setFinanceView("caixa");
      if (typeof window.financeApplyCaixaOpsFilter === "function") {
        window.financeApplyCaixaOpsFilter({
          tipo: quick === "entrada" || quick === "saida" ? quick : "",
          de: range.from,
          ate: range.to,
        });
      }
      return;
    }
    if (view === "receber") {
      ["finReceberPlaca", "finReceberValorDe", "finReceberValorAte"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      const rpp = document.getElementById("finReceberRpp");
      if (rpp) rpp.value = "";
      if (typeof global.financePrepareReceberQuick === "function") global.financePrepareReceberQuick(quick || "todos");
      if (typeof setFinanceView === "function") setFinanceView("receber");
      return;
    }
    if (view === "tela") {
      opsDashState().screen = quick || "home";
      if (typeof setFinanceView === "function") setFinanceView("dashboard");
      else if (typeof financeRenderDashboard === "function") financeRenderDashboard();
      return;
    }
    if (view === "aguardando") {
      if (typeof global.openPatioSubview === "function") global.openPatioSubview("aguardando_faturamento");
      else if (typeof setFinanceView === "function") setFinanceView("aguardando");
      return;
    }
    if (view === "cobrancas") {
      if (typeof setFinanceView === "function") setFinanceView("cobrancas");
      return;
    }
    if (view === "pix") {
      if (typeof setFinanceView === "function") setFinanceView("pix");
      return;
    }
    if (view === "notas" || view === "notas_transporte") {
      if (typeof setFinanceView === "function") setFinanceView("notas_transporte");
      return;
    }
    if (view === "recorrentes") {
      if (typeof setFinanceView === "function") setFinanceView("recorrentes");
      return;
    }
    if (view === "pagar") {
      if (typeof setFinanceView === "function") setFinanceView("pagar");
      setTimeout(() => {
        const chip = document.querySelector(`#finPagarQuickFilters [data-fin-act-chip="${quick || "todos"}"]`);
        chip?.click();
      }, 0);
    }
  };

  function renderFinanceSearch(raw) {
    const host = document.getElementById("finSearchResults");
    if (!host) return;
    const q = String(raw || "").trim().toLowerCase();
    if (q.length < 2) {
      host.classList.add("hidden");
      host.innerHTML = "";
      return;
    }
    const vehicles = global.state?.vehicles || [];
    const vmap = new Map(vehicles.map((v) => [String(v.id), v]));
    const hits = [];
    (global.state?.receivables || []).forEach((r) => {
      const v = vmap.get(String(r.vehicle_id || ""));
      const ident = typeof global.financeReceivableDevedorIdentity === "function" ? global.financeReceivableDevedorIdentity(r) : null;
      const rpp = typeof global.financeReceberRppNome === "function" ? global.financeReceberRppNome(r, v) : "";
      const rpv = typeof global.financeVehicleRpvNome === "function" ? global.financeVehicleRpvNome(v) : "";
      const blob = [v?.placa, v?.marca, v?.modelo, ident?.nome, rpp, rpv, r.id, r.descricao, stripMeta(r.observacoes)]
        .join(" ")
        .toLowerCase();
      if (!blob.includes(q)) return;
      const aberto = String(r.status || "").toUpperCase() !== "PAGO";
      hits.push({
        id: r.id,
        title: v?.placa || ident?.nome || "Título",
        sub: `${ident?.nome || "—"} · ${aberto ? "Em aberto" : "Recebido"} · ${money(r.valor)}`,
      });
    });
    if (!hits.length) {
      host.classList.remove("hidden");
      host.innerHTML = `<p class="notice">Nenhum registro encontrado.</p>`;
      return;
    }
    host.classList.remove("hidden");
    host.innerHTML = hits
      .slice(0, 12)
      .map(
        (hit) => `<button type="button" class="fin-search-hit" data-fin-search-hit="${esc(hit.id)}">
          <strong>${esc(hit.title)}</strong>
          <span>${esc(hit.sub)}</span>
        </button>`
      )
      .join("");
  }

  function openSearchHit(id) {
    const input = document.getElementById("finGlobalSearch");
    if (input) input.value = "";
    renderFinanceSearch("");
    const rec = (global.state?.receivables || []).find((r) => String(r.id) === String(id));
    if (!rec) return;
    if (typeof setFinanceView === "function") setFinanceView("receber");
    if (typeof global.financeOpenReceberRegistro === "function") global.financeOpenReceberRegistro(rec.id);
  }

  function openNovoLancamentoModal() {
    document.getElementById("finNovoLancamentoModal")?.classList.remove("hidden");
  }
  function closeNovoLancamentoModal() {
    document.getElementById("finNovoLancamentoModal")?.classList.add("hidden");
  }
  global.financeOpenNovoLancamento = openNovoLancamentoModal;

  function bindOnce() {
    if (bindOnce._done) return;
    bindOnce._done = true;
    document.getElementById("viewFinanceiro")?.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const hit = e.target.closest("[data-fin-simple-goto], [data-fin-vg-toggle-saldo], [data-fin-vg-page]");
      if (!hit) return;
      e.preventDefault();
      hit.click();
    });
    document.getElementById("viewFinanceiro")?.addEventListener("click", (e) => {
      const home = e.target.closest("[data-fin-ops-home]");
      if (home) {
        e.preventDefault();
        opsDashState().screen = "home";
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        return;
      }
      const openRec = e.target.closest("[data-fin-open-recebimento]");
      if (openRec) {
        e.preventDefault();
        const id = openRec.getAttribute("data-fin-open-recebimento");
        if (typeof setFinanceView === "function") setFinanceView("receber");
        if (typeof global.financeOpenReceberRegistro === "function") global.financeOpenReceberRegistro(id);
        return;
      }
      const cdr = e.target.closest("[data-fin-print-cdr]");
      if (cdr) {
        e.preventDefault();
        const vehicle = (global.state?.vehicles || []).find((v) => String(v.id) === String(cdr.getAttribute("data-fin-print-cdr")));
        if (vehicle && typeof global.openNfseThermalModal === "function") global.openNfseThermalModal(vehicle);
        return;
      }
      const comprovante = e.target.closest("[data-fin-print-comprovante]");
      if (comprovante) {
        e.preventDefault();
        const rec = (global.state?.receivables || []).find(
          (r) => String(r.id) === String(comprovante.getAttribute("data-fin-print-comprovante"))
        );
        const movId = comprovante.getAttribute("data-fin-print-comprovante-mov");
        const mov = movId
          ? (global.state?.cash || []).find((m) => String(m.id) === String(movId))
          : null;
        if (rec && typeof global.printComprovantePagamentoRecebimento === "function") {
          global.printComprovantePagamentoRecebimento(rec, mov || null);
        }
        return;
      }
      const searchHit = e.target.closest("[data-fin-search-hit]");
      if (searchHit) {
        e.preventDefault();
        openSearchHit(searchHit.getAttribute("data-fin-search-hit"));
        return;
      }
      const periodBtn = e.target.closest("[data-fin-ops-period]");
      if (periodBtn) {
        e.preventDefault();
        const st = opsDashState();
        st.period = periodBtn.getAttribute("data-fin-ops-period") || "month";
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        return;
      }
      const toggleSaldo = e.target.closest("[data-fin-vg-toggle-saldo]");
      if (toggleSaldo) {
        e.preventDefault();
        e.stopPropagation();
        const st = opsDashState();
        st.saldoVisivel = !st.saldoVisivel;
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        return;
      }
      const pageBtn = e.target.closest("[data-fin-vg-page]");
      if (pageBtn) {
        e.preventDefault();
        const st = opsDashState();
        st.receberPage = Number(pageBtn.getAttribute("data-fin-vg-page") || 1) || 1;
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        return;
      }
      const goto = e.target.closest("[data-fin-simple-goto]");
      if (goto) {
        e.preventDefault();
        global.financeSimpleGoto(goto.getAttribute("data-fin-simple-goto"));
        return;
      }
      const conta = e.target.closest("[data-fin-open-conta]");
      if (conta) {
        const root = document.getElementById("finContasRoot");
        if (root) root.dataset.account = conta.getAttribute("data-fin-open-conta") || "";
        global.financeRenderContas();
        return;
      }
    });
    document.getElementById("viewFinanceiro")?.addEventListener("change", (e) => {
      if (e.target?.id === "finOpsCustomFrom" || e.target?.id === "finOpsCustomTo") {
        const st = opsDashState();
        st.period = "custom";
        st.customFrom = document.getElementById("finOpsCustomFrom")?.value || "";
        st.customTo = document.getElementById("finOpsCustomTo")?.value || "";
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        return;
      }
      if (e.target?.id === "finVgReceberSituacao" || e.target?.id === "finVgReceberVencimento") {
        const st = opsDashState();
        st.receberSituacao = document.getElementById("finVgReceberSituacao")?.value || "todos";
        st.receberVencimento = document.getElementById("finVgReceberVencimento")?.value || "todos";
        st.receberPage = 1;
        if (typeof financeRenderDashboard === "function") financeRenderDashboard();
      }
    });
    document.getElementById("viewFinanceiro")?.addEventListener("input", (e) => {
      if (e.target?.id !== "finVgReceberBusca") return;
      const st = opsDashState();
      st.receberBusca = e.target.value || "";
      st.receberPage = 1;
      if (typeof global.clearTimeout === "function" && typeof global.setTimeout === "function") {
        global.clearTimeout(st._buscaTimer);
        st._buscaTimer = global.setTimeout(() => {
          if (typeof financeRenderDashboard === "function") financeRenderDashboard();
        }, 220);
      } else if (typeof financeRenderDashboard === "function") {
        financeRenderDashboard();
      }
    });
    document.getElementById("finSubnav")?.addEventListener("click", (e) => {
      if (e.target.closest("[data-finance-subview-btn='dashboard']")) opsDashState().screen = "home";
    });
    document.getElementById("finGlobalSearch")?.addEventListener("input", () => {
      renderFinanceSearch(document.getElementById("finGlobalSearch")?.value || "");
    });
    document.getElementById("finBtnNovoLancamento")?.addEventListener("click", openNovoLancamentoModal);
    document.getElementById("finNovoLancamentoClose")?.addEventListener("click", closeNovoLancamentoModal);
    document.getElementById("finNovoLancamentoCancel")?.addEventListener("click", closeNovoLancamentoModal);
    document.getElementById("finNovoLancamentoModal")?.addEventListener("click", (e) => {
      if (e.target.id === "finNovoLancamentoModal") closeNovoLancamentoModal();
    });
    document.getElementById("finNovoLancReceita")?.addEventListener("click", () => {
      closeNovoLancamentoModal();
      if (typeof financeOpenReceitaModal === "function") financeOpenReceitaModal(false);
    });
    document.getElementById("finNovoLancDespesa")?.addEventListener("click", () => {
      closeNovoLancamentoModal();
      if (typeof financeOpenDespesaModal === "function") financeOpenDespesaModal();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindOnce);
  } else {
    bindOnce();
  }
})(typeof window !== "undefined" ? window : globalThis);
