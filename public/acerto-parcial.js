/**
 * Pagamento parcial na ficha do veículo.
 * Saldo devedor = total acumulado das diárias − total dos pagamentos recebidos.
 * Não altera entrada, diária, status nem a contagem da permanência.
 */
(function acertoParcialModule(global) {
  "use strict";

  const TIPO_EVENTO = "PAGAMENTO_PARCIAL";

  function round(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.round(v * 100) / 100;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function ymdLocal(date) {
    const dt = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(dt.getTime())) return "";
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  }

  function parseYmd(value) {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  }

  function formatBr(ymd) {
    const p = parseYmd(ymd);
    if (!p) return "—";
    return `${pad(p.d)}/${pad(p.m)}/${p.y}`;
  }

  function money(n) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(round(n));
  }

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function metaMov(mov) {
    const raw = String(mov?.descricao || "");
    const start = raw.indexOf("[[finmeta:");
    const end = start >= 0 ? raw.indexOf("]]", start) : -1;
    if (start < 0 || end < 0) return {};
    try {
      return JSON.parse(raw.slice(start + 10, end)) || {};
    } catch (_e) {
      return {};
    }
  }

  /** Mesma conta da permanência: um único intervalo da entrada até a saída ou agora. */
  function diasPermanencia(vehicle, agora) {
    if (!vehicle?.data_entrada) return 0;
    const start = new Date(vehicle.data_entrada);
    const end = vehicle.data_saida ? new Date(vehicle.data_saida) : agora instanceof Date ? agora : new Date(agora || Date.now());
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
    return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
  }

  function pagamentosDoVeiculo(vehicle, cash) {
    const id = String(vehicle?.id || "");
    if (!id) return [];
    const vistos = new Set();
    const itens = [];
    (cash || []).forEach((mov) => {
      if (!mov || mov.excluir_do_saldo === true) return;
      const tipo = String(mov.tipo_conta || "").toUpperCase();
      if (tipo && tipo !== "ENTRADA" && tipo !== "RECEBER") return;
      const meta = metaMov(mov);
      if (meta.pagamento_parcial !== true || String(meta.vehicle_id || "") !== id) return;
      const chave = String(mov.id || `${meta.data_pagamento}|${mov.valor}|${mov.data_movimento}`);
      if (vistos.has(chave)) return;
      vistos.add(chave);
      const valor = round(mov.valor);
      if (!(valor > 0)) return;
      itens.push({
        id: mov.id || chave,
        valor,
        data: String(meta.data_pagamento || mov.data_movimento || "").slice(0, 10),
      });
    });
    itens.sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.id).localeCompare(String(b.id)));
    return itens;
  }

  function resumo(vehicle, _receivables, agora, cash) {
    const now = agora instanceof Date ? agora : new Date(agora || Date.now());
    const fim = vehicle?.data_saida ? new Date(vehicle.data_saida) : now;
    const diasTotal = diasPermanencia(vehicle, fim);
    const valorDiaria = round(vehicle?.valor_diaria);
    const bruto = round(diasTotal * valorDiaria);
    const itens = pagamentosDoVeiculo(vehicle, cash);
    const recebido = round(itens.reduce((soma, item) => soma + item.valor, 0));
    const saldo = round(Math.max(0, bruto - recebido));
    return {
      diasTotal,
      valorDiaria,
      bruto,
      recebido,
      saldo,
      saldoAberto: saldo,
      itens,
      entrada: ymdLocal(vehicle?.data_entrada),
      hoje: ymdLocal(fim),
    };
  }

  function validar(vehicle, input, cash) {
    if (!vehicle?.id) return { ok: false, erro: "Veículo não encontrado." };
    if (String(vehicle.status || "").toUpperCase() === "REMOVIDO") {
      return { ok: false, erro: "O veículo já saiu do pátio." };
    }
    if (!vehicle.data_entrada) return { ok: false, erro: "O veículo não tem data de entrada." };
    const diaria = round(vehicle.valor_diaria);
    if (!(diaria > 0)) return { ok: false, erro: "Informe o valor da diária no veículo antes do pagamento." };
    const data = String(input?.data || input?.dataPagamento || "").slice(0, 10);
    if (!parseYmd(data)) return { ok: false, erro: "Informe a data do pagamento." };
    const hoje = ymdLocal(new Date());
    if (data > hoje) return { ok: false, erro: "A data do pagamento não pode ser futura." };
    const valor = round(input?.valor ?? input?.valorRecebido);
    if (!(valor > 0)) return { ok: false, erro: "Informe o valor recebido." };
    const snap = resumo(vehicle, [], new Date(), cash);
    if (valor - snap.saldo > 0.009) {
      return { ok: false, erro: "O valor recebido não pode ser maior que o saldo devedor." };
    }
    return { ok: true, valor, data, saldo: snap.saldo, bruto: snap.bruto, recebido: snap.recebido };
  }

  function fichaHtml(vehicle, receivables, cash) {
    const r = resumo(vehicle, receivables, vehicle?.data_saida ? new Date(vehicle.data_saida) : new Date(), cash);
    const linhas = r.itens
      .map(
        (item) =>
          `<li><strong>${esc(formatBr(item.data))}</strong> · ${esc(money(item.valor))}</li>`
      )
      .join("");
    return `<section class="vif-finance">
      <h2>Pagamentos da estadia</h2>
      <dl class="vif-meta">
        <div><dt>Total acumulado das diárias</dt><dd>${esc(money(r.bruto))}</dd></div>
        <div><dt>Total recebido</dt><dd>${esc(money(r.recebido))}</dd></div>
        <div><dt>Saldo devedor</dt><dd>${esc(money(r.saldo))}</dd></div>
      </dl>
      <h2>Histórico de pagamentos</h2>
      ${linhas ? `<ul class="vif-timeline">${linhas}</ul>` : `<p class="vif-empty">Nenhum pagamento parcial registrado.</p>`}
    </section>`;
  }

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("acertoParcialStyles")) return;
    const style = document.createElement("style");
    style.id = "acertoParcialStyles";
    style.textContent = `
      #acertoParcialModal .modal { width: min(440px, calc(100% - 24px)); }
      #acertoParcialModal label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
      #acertoParcialModal input { width: 100%; box-sizing: border-box; min-height: 36px; }
      #acertoParcialModal .ap-grid { display: grid; gap: 10px; margin-top: 12px; }
      #acertoParcialModal .ap-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    `;
    document.head.appendChild(style);
  }

  function mostrarErro(root, texto) {
    const el = root.querySelector("#apErro");
    if (!el) return;
    el.hidden = !texto;
    el.textContent = texto || "";
  }

  async function gravar(supabase, table, payload) {
    let current = { ...payload };
    let last = null;
    for (let i = 0; i < 12; i += 1) {
      const res = await supabase.from(table).insert(current).select("*").maybeSingle();
      if (!res.error) return res;
      last = res.error;
      const msg = res.error.message || "";
      const found = msg.match(/'([^']+)'/);
      if (!/column|schema cache|PGRST204/i.test(msg) || !found || !(found[1] in current)) break;
      delete current[found[1]];
    }
    return { data: null, error: last };
  }

  async function registrarHistorico(supabase, vehicle, checado, operador) {
    const descricao = `Pagamento parcial de ${money(checado.valor)} em ${formatBr(checado.data)}.`;
    const p = parseYmd(checado.data);
    const dataEvento = p ? new Date(p.y, p.m - 1, p.d, 12, 0, 0, 0).toISOString() : new Date().toISOString();
    const comData = await gravar(supabase, "vehicle_events", {
      vehicle_id: vehicle.id,
      tipo: TIPO_EVENTO,
      responsavel: operador || "",
      descricao,
      data_evento: dataEvento,
    });
    if (!comData.error) return comData;
    return gravar(supabase, "vehicle_events", {
      vehicle_id: vehicle.id,
      tipo: TIPO_EVENTO,
      responsavel: operador || "",
      descricao,
    });
  }

  async function confirmar(vehicle, input, ctx) {
    const checado = validar(vehicle, input, ctx.state?.cash || []);
    if (!checado.ok) return checado;
    const meta = {
      aprovado_caixa: true,
      excluir_do_saldo: false,
      pagamento_parcial: true,
      vehicle_id: String(vehicle.id),
      data_pagamento: checado.data,
    };
    const descricao = `[[finmeta:${JSON.stringify(meta)}]]Pagamento parcial · ${vehicle.placa || "veículo"}`;
    const caixaPayload = {
      user_id: ctx.userId,
      tipo_conta: "ENTRADA",
      valor: checado.valor,
      descricao,
      data_movimento: checado.data,
      aprovado_caixa: true,
      excluir_do_saldo: false,
    };
    let tipoConta = "ENTRADA";
    let gravado = await gravar(ctx.supabase, "cash_movements", { ...caixaPayload, tipo_conta: tipoConta });
    if (gravado.error && /enum|tipo_conta/i.test(gravado.error.message || "")) {
      tipoConta = "RECEBER";
      gravado = await gravar(ctx.supabase, "cash_movements", { ...caixaPayload, tipo_conta: tipoConta });
    }
    if (gravado.error && /date|time|data_movimento/i.test(gravado.error.message || "")) {
      gravado = await gravar(ctx.supabase, "cash_movements", {
        ...caixaPayload,
        tipo_conta: tipoConta,
        data_movimento: `${checado.data}T12:00:00`,
      });
    }
    if (gravado.error || !gravado.data) {
      return { ok: false, erro: gravado.error?.message || "Não foi possível registrar o recebimento no Caixa." };
    }
    if (ctx.state) {
      ctx.state.cash = [...(ctx.state.cash || []), gravado.data];
    }
    await registrarHistorico(ctx.supabase, vehicle, checado, ctx.operador);
    if (typeof ctx.reload === "function") await ctx.reload(vehicle.id);
    return { ok: true, id: gravado.data.id || "" };
  }

  function open(vehicle, ctx) {
    if (typeof document === "undefined") return;
    ensureStyles();
    document.getElementById("acertoParcialModal")?.remove();
    const snap = resumo(vehicle, ctx.state?.receivables || [], new Date(), ctx.state?.cash || []);
    const backdrop = document.createElement("div");
    backdrop.id = "acertoParcialModal";
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="apTitulo">
      <h3 id="apTitulo">Pagamento parcial</h3>
      <p class="notice">${esc(vehicle.placa || "—")} · saldo devedor ${esc(money(snap.saldo))}. As diárias continuam até a saída do veículo.</p>
      <div class="ap-grid">
        <label>Valor recebido
          <input id="apValor" type="number" min="0.01" step="0.01" required />
        </label>
        <label>Data do pagamento
          <input id="apData" type="date" max="${esc(snap.hoje || "")}" value="${esc(snap.hoje || "")}" required />
        </label>
      </div>
      <p id="apErro" class="notice" hidden></p>
      <div class="ap-actions">
        <button type="button" class="secondary" data-ap-cancelar>Cancelar</button>
        <button type="button" data-ap-confirmar>Confirmar</button>
      </div>
    </div>`;
    document.body.appendChild(backdrop);
    const fechar = () => backdrop.remove();
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) fechar();
    });
    backdrop.querySelector("[data-ap-cancelar]")?.addEventListener("click", fechar);
    backdrop.querySelector("[data-ap-confirmar]")?.addEventListener("click", async () => {
      const btn = backdrop.querySelector("[data-ap-confirmar]");
      const input = {
        valor: backdrop.querySelector("#apValor")?.value,
        data: backdrop.querySelector("#apData")?.value || "",
      };
      const checado = validar(vehicle, input, ctx.state?.cash || []);
      if (!checado.ok) {
        mostrarErro(backdrop, checado.erro);
        return;
      }
      if (btn) btn.disabled = true;
      let resultado;
      try {
        resultado = await confirmar(vehicle, input, ctx);
      } catch (err) {
        resultado = { ok: false, erro: err?.message || "Não foi possível registrar o pagamento parcial." };
      }
      if (!resultado.ok) {
        mostrarErro(backdrop, resultado.erro);
        if (btn) btn.disabled = false;
        return;
      }
      fechar();
    });
    backdrop.querySelector("#apValor")?.focus();
  }

  const api = {
    resumo,
    validar,
    fichaHtml,
    open,
    diasPermanencia,
    pagamentosDoVeiculo,
    ymdLocal,
  };
  global.acertoParcial = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
