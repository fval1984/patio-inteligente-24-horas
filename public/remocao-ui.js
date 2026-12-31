/**
 * Tela do módulo Remoção. Os lançamentos ficam nas tabelas remocao_* e não entram no financeiro.
 */
(function remocaoUiModule(global) {
  "use strict";

  const svc = function () {
    return global.remocaoService;
  };
  let bound = false;
  let screen = "lista";
  let rows = [];
  let docs = [];
  let emitentes = [];
  let pagamentos = [];
  let credencial = null;
  let filters = { de: "", ate: "", placa: "", contratante: "", prestadorId: "", status: "" };
  let selected = {};
  let editingId = "";
  let draft = null;
  let emitQueue = [];
  let formError = "";
  let listError = "";
  let fiscalMsg = "";
  let pagamentoMsg = "";
  let descricaoId = "";
  let descricaoTexto = "";
  let descricaoMsg = "";
  let livre = { veiculo: "", placa: "", data: "", origem: "", destino: "", valor: "" };
  let livreTexto = "";
  let livreEditado = false;
  let livreMsg = "";
  let pagamentoPrestadorId = "";
  let pagamentoRascunho = null;
  let missingTable = false;
  let pagamentoTabelaAusente = false;
  let busy = false;
  let proximaTela = "";

  function sb() {
    return global.supabaseClient || null;
  }

  function state() {
    return global.__ampliState || {};
  }

  function actor() {
    const user = state().user || {};
    const prestador = global.isPrestadorRemocao === true;
    return {
      role: prestador ? "PRESTADOR_REMOCAO" : "ADM",
      userId: user.id || "",
      nome: svc().displayLogin(user.email || ""),
      ownerId: state().patioOwnerUserId || user.id || "",
    };
  }

  function root() {
    return document.getElementById("remocaoRoot");
  }

  function esc(v) {
    return svc().escapeHtml(v);
  }

  function isMissing(error) {
    const msg = String((error && (error.message || error.details || error.code)) || "");
    return /PGRST205|PGRST202|schema cache|does not exist|remocao_|Could not find the function/i.test(msg);
  }

  function rowById(id) {
    return rows.find(function (row) {
      return String(row.id) === String(id);
    });
  }

  function docById(id) {
    return docs.find(function (doc) {
      return String(doc.id) === String(id);
    });
  }

  function visibleRows() {
    return svc().filterServicos(rows, filters);
  }

  function selectedRows() {
    return visibleRows().filter(function (row) {
      return !!selected[row.id];
    });
  }

  function statusOptions() {
    return Object.keys(svc().STATUS_LABEL)
      .map(function (key) {
        return '<option value="' + key + '"' + (filters.status === key ? " selected" : "") + ">" + esc(svc().STATUS_LABEL[key]) + "</option>";
      })
      .join("");
  }

  function prestadorOptions() {
    const map = {};
    rows.forEach(function (row) {
      if (!row.prestador_user_id) return;
      map[row.prestador_user_id] = row.prestador_nome || row.prestador_user_id;
    });
    emitentes.forEach(function (item) {
      if (!map[item.user_id]) map[item.user_id] = item.razao_social || item.user_id;
    });
    return Object.keys(map)
      .map(function (id) {
        return '<option value="' + esc(id) + '"' + (filters.prestadorId === id ? " selected" : "") + ">" + esc(map[id]) + "</option>";
      })
      .join("");
  }

  function bindOnce() {
    const host = root();
    if (!host || bound) return;
    bound = true;
    host.addEventListener("click", onClick);
    host.addEventListener("input", onFilter);
    host.addEventListener("change", onFilter);
    host.addEventListener("input", onDescricaoLivre);
    host.addEventListener("input", onGeradorTexto);
    host.addEventListener("change", onPagamentoPrestador);
  }

  function onPagamentoPrestador(event) {
    const el = event.target.closest("[data-rem-pag-prestador]");
    if (!el || !root().contains(el)) return;
    pagamentoPrestadorId = el.value;
    pagamentoMsg = "";
    pagamentoRascunho = null;
    screen = "fiscal";
    render();
  }

  function onFilter(event) {
    const el = event.target.closest("[data-rem-filter]");
    if (!el || !root().contains(el)) return;
    filters[el.getAttribute("data-rem-filter")] = el.value;
    const ids = {};
    visibleRows().forEach(function (row) {
      ids[row.id] = true;
    });
    Object.keys(selected).forEach(function (id) {
      if (!ids[id]) delete selected[id];
    });
    paintList();
  }

  async function onClick(event) {
    const btn = event.target.closest("[data-rem-action]");
    if (!btn || !root().contains(btn)) return;
    const action = btn.getAttribute("data-rem-action");
    const id = btn.getAttribute("data-id") || "";
    if (action === "tab-lista") {
      screen = "lista";
      formError = "";
      render();
    } else if (action === "tab-fiscal") {
      screen = "fiscal";
      fiscalMsg = "";
      pagamentoMsg = "";
      pagamentoRascunho = null;
      render();
    } else if (action === "tab-descricao") {
      screen = "descricao-livre";
      livreMsg = "";
      render();
    } else if (action === "copiar-descricao-livre") {
      await copiarDescricaoLivre();
    } else if (action === "limpar-descricao-livre") {
      livre = { veiculo: "", placa: "", data: "", origem: "", destino: "", valor: "" };
      livreTexto = "";
      livreEditado = false;
      livreMsg = "";
      render();
    } else if (action === "gerar-descricao") {
      abrirDescricao(rowById(id));
    } else if (action === "copiar-descricao") {
      await copiarDescricao();
    } else if (action === "novo") {
      editingId = "";
      draft = blankDraft();
      formError = "";
      screen = "form";
      render();
    } else if (action === "editar") {
      const row = rowById(id);
      if (!row || !svc().canEdit(actor(), row)) return;
      editingId = row.id;
      draft = Object.assign({}, row);
      formError = "";
      screen = "form";
      render();
    } else if (action === "salvar") {
      await salvarServico();
    } else if (action === "aceitar") {
      await aceitar([rowById(id)].filter(Boolean));
    } else if (action === "aceitar-lote") {
      await aceitar(selectedRows());
    } else if (action === "devolver") {
      await devolver(rowById(id));
    } else if (action === "reabrir") {
      await reabrir(rowById(id));
    } else if (action === "emitir") {
      abrirEmissao([rowById(id)].filter(Boolean));
    } else if (action === "emitir-lote") {
      abrirEmissao(selectedRows());
    } else if (action === "confirmar-doc") {
      await emitir(btn.getAttribute("data-tipo"), emitQueue);
    } else if (action === "baixar") {
      baixar(docById(id));
    } else if (action === "imprimir") {
      imprimir(docById(id));
    } else if (action === "cancelar-doc") {
      await cancelarDocumento(rowById(id));
    } else if (action === "salvar-fiscal") {
      await salvarFiscal();
    } else if (action === "salvar-pagamento") {
      await salvarPagamento();
    } else if (action === "toggle") {
      if (selected[id]) delete selected[id];
      else selected[id] = true;
      paintList();
    } else if (action === "toggle-all") {
      const vis = visibleRows();
      const allOn = vis.length && vis.every(function (row) { return selected[row.id]; });
      vis.forEach(function (row) {
        if (allOn) delete selected[row.id];
        else selected[row.id] = true;
      });
      paintList();
    }
  }

  function blankDraft() {
    const hoje = new Date();
    const iso = hoje.getFullYear() + "-" + String(hoje.getMonth() + 1).padStart(2, "0") + "-" + String(hoje.getDate()).padStart(2, "0");
    return { data_servico: iso, placa: "", marca_modelo: "", contratante: "", origem: "", destino: "", valor: "", observacoes: "" };
  }

  async function reload() {
    const client = sb();
    const me = actor();
    listError = "";
    missingTable = false;
    if (!client || !me.ownerId) return;
    let q = client.from("remocao_servicos").select("*").eq("owner_user_id", me.ownerId).order("data_servico", { ascending: false });
    if (svc().isPrestador(me)) q = q.eq("prestador_user_id", me.userId);
    const servicos = await q;
    if (servicos.error) {
      missingTable = isMissing(servicos.error);
      listError = missingTable
        ? "Execute o script supabase/remocao.sql no SQL Editor do Supabase para ativar o módulo."
        : servicos.error.message || "Não foi possível carregar os serviços.";
      rows = [];
    } else {
      rows = servicos.data || [];
    }
    let dq = client.from("remocao_documentos").select("*").eq("owner_user_id", me.ownerId).order("emitido_em", { ascending: false });
    if (svc().isPrestador(me)) dq = dq.eq("prestador_user_id", me.userId);
    const documentos = await dq;
    docs = documentos.error ? [] : documentos.data || [];
    let eq = client.from("remocao_emitentes").select("*").eq("owner_user_id", me.ownerId);
    if (svc().isPrestador(me)) eq = eq.eq("user_id", me.userId);
    const em = await eq;
    emitentes = em.error ? [] : em.data || [];
    let pq = client.from("remocao_pagamentos").select("*").eq("owner_user_id", me.ownerId);
    if (svc().isPrestador(me)) pq = pq.eq("user_id", me.userId);
    const pag = await pq;
    pagamentoTabelaAusente = !!(pag.error && isMissing(pag.error));
    pagamentos = pag.error ? [] : pag.data || [];
    if (svc().isPrestador(me)) {
      const cred = await client
        .from("remocao_credenciais")
        .select("token_informado, certificado_obs")
        .eq("user_id", me.userId)
        .maybeSingle();
      credencial = cred.error ? null : cred.data;
    } else {
      credencial = null;
    }
  }

  function telaAtual() {
    return screen === "descricao-livre" ? "gerador" : "servicos";
  }

  function preparar(qual) {
    proximaTela = qual === "gerador" ? "gerador" : "servicos";
  }

  function aplicarEntrada() {
    if (proximaTela === "gerador") {
      screen = "descricao-livre";
      livreMsg = "";
    } else if (proximaTela === "servicos") {
      screen = "lista";
      formError = "";
    }
    proximaTela = "";
  }

  async function mount() {
    bindOnce();
    aplicarEntrada();
    if (screen !== "form" && screen !== "emitir" && screen !== "descricao") render();
    await reload();
    if (screen === "lista" || screen === "fiscal") render();
  }

  function paintList() {
    const body = document.getElementById("remocaoTableBody");
    const summary = document.getElementById("remocaoSummary");
    if (!body || !summary) return;
    const vis = visibleRows();
    const tot = svc().summarize(vis);
    summary.innerHTML =
      "<span><strong>" + tot.quantidade + "</strong> serviço" + (tot.quantidade === 1 ? "" : "s") + "</span>" +
      "<span>Total filtrado <strong>" + esc(svc().formatMoney(tot.valorTotal)) + "</strong></span>";
    if (!vis.length) {
      body.innerHTML = '<tr><td colspan="9"><em>Nenhum serviço neste filtro.</em></td></tr>';
      return;
    }
    body.innerHTML = vis.map(renderRow).join("");
  }

  function renderRow(row) {
    const me = actor();
    const doc = docById(row.documento_id);
    const aceite = row.aceite_em
      ? svc().formatDateTimeBr(row.aceite_em) + (row.aceite_nome ? " · " + row.aceite_nome : "")
      : "—";
    const buttons = [];
    if (svc().canEdit(me, row)) buttons.push(actionBtn("Editar", "editar", row.id));
    if (svc().canAccept(me, row)) buttons.push(actionBtn("Aceitar", "aceitar", row.id));
    if (svc().canReturn(me, row)) buttons.push(actionBtn("Devolver", "devolver", row.id, "secondary"));
    if (svc().canReopen(me, row, doc)) buttons.push(actionBtn("Reabrir", "reabrir", row.id, "secondary"));
    if (svc().canEmit(me, row)) buttons.push(actionBtn("Emitir", "emitir", row.id));
    if (doc) {
      buttons.push(actionBtn("Baixar", "baixar", doc.id, "secondary"));
      buttons.push(actionBtn("Imprimir", "imprimir", doc.id, "secondary"));
    }
    if (svc().canCancel(me, row, doc)) buttons.push(actionBtn("Cancelar documento", "cancelar-doc", row.id, "secondary"));
    buttons.push(actionBtn("Gerar descrição do serviço", "gerar-descricao", row.id, "secondary"));
    const motivo = row.status === svc().STATUS.DEVOLVIDO_CORRECAO && row.devolucao_motivo
      ? '<p class="notice rem-motivo">' + esc(row.devolucao_motivo) + "</p>"
      : "";
    return (
      "<tr>" +
      '<td data-label=""><input type="checkbox" data-rem-action="toggle" data-id="' + esc(row.id) + '"' + (selected[row.id] ? " checked" : "") + " /></td>" +
      "<td data-label='Data'>" + esc(svc().formatDateBr(row.data_servico)) + "</td>" +
      "<td data-label='Placa'>" + esc(row.placa) + "<br><span class='notice'>" + esc(row.marca_modelo) + "</span></td>" +
      "<td data-label='Contratante'>" + esc(row.contratante) + "</td>" +
      "<td data-label='Percurso'>" + esc(row.origem) + " → " + esc(row.destino) + "</td>" +
      "<td data-label='Valor'>" + esc(svc().formatMoney(row.valor)) + "</td>" +
      (svc().isPrincipal(me) ? "<td data-label='Prestador'>" + esc(row.prestador_nome || "—") + "</td>" : "") +
      "<td data-label='Status'><span class='rem-status rem-status--" + esc(row.status) + "'>" + esc(svc().statusLabel(row.status)) + "</span>" + motivo +
      "<br><span class='notice'>Aceite: " + esc(aceite) + "</span></td>" +
      "<td data-label='Ações' class='rem-actions'>" + buttons.join("") + "</td>" +
      "</tr>"
    );
  }

  function actionBtn(label, action, id, cls) {
    return '<button type="button" class="' + (cls || "") + '" data-rem-action="' + action + '" data-id="' + esc(id) + '">' + esc(label) + "</button>";
  }

  function render() {
    const host = root();
    if (!host) return;
    bindOnce();
    if (screen === "form") host.innerHTML = formHtml();
    else if (screen === "fiscal") host.innerHTML = fiscalHtml();
    else if (screen === "emitir") host.innerHTML = emitirHtml();
    else if (screen === "descricao") host.innerHTML = descricaoHtml();
    else if (screen === "descricao-livre") host.innerHTML = descricaoLivreHtml();
    else host.innerHTML = listaHtml();
    if (screen === "lista") paintList();
  }

  function tabs(active) {
    return (
      '<div class="subnav ag-module-tabs" role="tablist" aria-label="Remoção" style="margin-bottom:14px">' +
      '<button type="button" data-rem-action="tab-lista"' + (active === "lista" ? ' class="active"' : "") + ">Serviços</button>" +
      '<button type="button" data-rem-action="tab-descricao"' + (active === "descricao" ? ' class="active"' : "") + ">Gerador de texto</button>" +
      '<button type="button" data-rem-action="tab-fiscal"' + (active === "fiscal" ? ' class="active"' : "") + ">Dados fiscais</button>" +
      "</div>"
    );
  }

  function listaHtml() {
    const me = actor();
    const principal = svc().isPrincipal(me);
    return (
      '<div class="rem-shell">' +
      '<div class="rem-head"><div><h2>Remoção</h2>' +
      '<p class="notice">Serviços de reboque do prestador. O aceite é do usuário principal. Os valores não entram em entradas, saídas, caixa, faturamento, dashboard nem relatórios.</p></div>' +
      '<div class="form-actions">' +
      (svc().isPrestador(me) ? '<button type="button" data-rem-action="novo">Novo serviço</button>' : "") +
      (principal ? '<button type="button" data-rem-action="aceitar-lote">Aceitar selecionados</button>' : "") +
      '<button type="button" class="secondary" data-rem-action="emitir-lote">Emitir nota dos selecionados</button>' +
      "</div></div>" +
      tabs("lista") +
      (listError ? '<p class="notice">' + esc(listError) + "</p>" : "") +
      '<div class="rem-filters">' +
      fieldFilter("de", "De", "date") +
      fieldFilter("ate", "Até", "date") +
      fieldFilter("placa", "Placa", "text") +
      fieldFilter("contratante", "Contratante", "text") +
      (principal
        ? '<div><label>Prestador</label><select data-rem-filter="prestadorId"><option value="">Todos</option>' + prestadorOptions() + "</select></div>"
        : "") +
      '<div><label>Status</label><select data-rem-filter="status"><option value="">Todos</option>' + statusOptions() + "</select></div>" +
      "</div>" +
      '<div class="rem-summary" id="remocaoSummary"></div>' +
      '<div class="table-wrap"><table class="table stacked"><thead><tr>' +
      '<th><input type="checkbox" data-rem-action="toggle-all" aria-label="Selecionar visíveis" /></th>' +
      "<th>Data</th><th>Veículo</th><th>Contratante</th><th>Percurso</th><th>Valor</th>" +
      (principal ? "<th>Prestador</th>" : "") +
      "<th>Status</th><th>Ações</th></tr></thead><tbody id='remocaoTableBody'></tbody></table></div></div>"
    );
  }

  function fieldFilter(key, label, type) {
    return (
      "<div><label>" + esc(label) + "</label><input data-rem-filter='" + key + "' type='" + type + "' value='" + esc(filters[key] || "") + "' /></div>"
    );
  }

  function formHtml() {
    const d = draft || blankDraft();
    const valor = d.valor === 0 || d.valor ? String(d.valor).replace(".", ",") : "";
    return (
      '<div class="section-card"><h2>' + (editingId ? "Editar serviço" : "Novo serviço") + "</h2>" +
      '<p class="notice">Enquanto aguarda o aceite, o prestador pode corrigir o registro. Depois do aceite, a edição fica bloqueada.</p>' +
      (formError ? '<p class="notice">' + esc(formError) + "</p>" : "") +
      '<div class="form-grid">' +
      input("data_servico", "Data do serviço", "date", d.data_servico) +
      input("placa", "Placa do veículo", "text", d.placa) +
      input("marca_modelo", "Marca e modelo", "text", d.marca_modelo, "full") +
      input("contratante", "Contratante do serviço", "text", d.contratante, "full") +
      input("origem", "Local de origem", "text", d.origem) +
      input("destino", "Local de destino", "text", d.destino) +
      input("valor", "Valor da remoção", "text", valor) +
      '<div class="full"><label for="remObs">Observações</label><textarea id="remObs" name="observacoes" class="textarea" rows="3">' + esc(d.observacoes || "") + "</textarea></div>" +
      "</div><div class='form-actions'>" +
      '<button type="button" data-rem-action="salvar">Salvar</button>' +
      '<button type="button" class="secondary" data-rem-action="tab-lista">Voltar</button></div></div>'
    );
  }

  function input(name, label, type, value, span) {
    return (
      '<div class="' + (span || "") + '"><label>' + esc(label) + "</label><input name='" + name + "' data-rem-field='" + name + "' type='" + type + "' value='" + esc(value || "") + "' /></div>"
    );
  }

  function readFields() {
    const host = root();
    const out = {};
    host.querySelectorAll("[data-rem-field]").forEach(function (el) {
      out[el.getAttribute("data-rem-field")] = el.value;
    });
    const obs = host.querySelector("#remObs");
    if (obs) out.observacoes = obs.value;
    return out;
  }

  async function salvarServico() {
    if (busy) return;
    const me = actor();
    if (!svc().isPrestador(me)) return;
    const check = svc().validateServico(readFields());
    if (!check.ok) {
      formError = check.errors.join(" ");
      draft = readFields();
      render();
      return;
    }
    busy = true;
    const client = sb();
    let error = null;
    if (editingId) {
      const atual = rowById(editingId);
      if (!svc().canEdit(me, atual)) {
        busy = false;
        formError = "Este registro não pode mais ser editado.";
        render();
        return;
      }
      const upd = await client
        .from("remocao_servicos")
        .update(Object.assign({}, check.value, { status: svc().resubmitStatus(atual) }))
        .eq("id", editingId);
      error = upd.error;
    } else {
      const ins = await client.from("remocao_servicos").insert(Object.assign({}, check.value, {
        owner_user_id: me.ownerId,
        prestador_user_id: me.userId,
        prestador_nome: me.nome,
        status: svc().STATUS.AGUARDANDO_ACEITE,
      }));
      error = ins.error;
    }
    busy = false;
    if (error) {
      formError = error.message || "Não foi possível salvar.";
      draft = readFields();
      render();
      return;
    }
    editingId = "";
    screen = "lista";
    await reload();
    render();
  }

  async function aceitar(lista) {
    const me = actor();
    const alvos = (lista || []).filter(function (row) { return svc().canAccept(me, row); });
    if (!alvos.length) {
      alert("Selecione serviços que estejam aguardando aceite.");
      return;
    }
    const patch = svc().aceitePatch(me, new Date().toISOString());
    if (!patch.ok) {
      alert(patch.error);
      return;
    }
    const ids = alvos.map(function (row) { return row.id; });
    const upd = await sb().from("remocao_servicos").update(patch.patch).in("id", ids).eq("status", svc().STATUS.AGUARDANDO_ACEITE);
    if (upd.error) {
      alert(upd.error.message || "Não foi possível registrar o aceite.");
      return;
    }
    selected = {};
    await reload();
    render();
  }

  async function devolver(row) {
    if (!row || !svc().canReturn(actor(), row)) return;
    const motivo = prompt("O que precisa ser corrigido?");
    if (motivo == null) return;
    const patch = svc().devolucaoPatch(actor(), motivo, new Date().toISOString());
    if (!patch.ok) {
      alert(patch.error);
      return;
    }
    const upd = await sb().from("remocao_servicos").update(patch.patch).eq("id", row.id).eq("status", svc().STATUS.AGUARDANDO_ACEITE);
    if (upd.error) {
      alert(upd.error.message || "Não foi possível devolver.");
      return;
    }
    await reload();
    render();
  }

  async function reabrir(row) {
    const doc = row ? docById(row.documento_id) : null;
    if (!svc().canReopen(actor(), row, doc)) {
      alert("Há documento fiscal emitido. Cancele o documento antes de reabrir.");
      return;
    }
    const motivo = prompt("Motivo da reabertura", "Reaberto para correção pelo usuário principal.");
    if (motivo == null) return;
    const patch = svc().reopenPatch(actor(), motivo, new Date().toISOString());
    const upd = await sb().from("remocao_servicos").update(patch.patch).eq("id", row.id);
    if (upd.error) {
      alert(upd.error.message || "Não foi possível reabrir.");
      return;
    }
    await reload();
    render();
  }

  function abrirEmissao(lista) {
    const gate = svc().eligibleForJoint(actor(), lista || []);
    if (!gate.ok) {
      alert(gate.error);
      return;
    }
    emitQueue = lista.slice();
    screen = "emitir";
    render();
  }

  function emitirHtml() {
    const linhas = emitQueue
      .map(function (row) {
        return "<li>" + esc(row.placa) + " · " + esc(row.contratante) + " · " + esc(svc().formatMoney(row.valor)) + "</li>";
      })
      .join("");
    const total = svc().summarize(emitQueue);
    return (
      '<div class="section-card"><h2>Emissão fiscal</h2>' +
      '<p class="notice">A nota e o cupom saem pelo CNPJ do prestador. Escolha o documento. Vários serviços entram na mesma nota somente quando o contratante é o mesmo.</p>' +
      "<ul>" + linhas + "</ul><p><strong>" + total.quantidade + " serviço(s) · " + esc(svc().formatMoney(total.valorTotal)) + "</strong></p>" +
      '<div class="form-actions">' +
      '<button type="button" data-rem-action="confirmar-doc" data-tipo="NFSE">Emitir nota fiscal</button>' +
      '<button type="button" data-rem-action="confirmar-doc" data-tipo="CUPOM">Emitir cupom fiscal</button>' +
      '<button type="button" class="secondary" data-rem-action="tab-lista">Voltar</button></div></div>'
    );
  }

  async function emitir(tipo, lista) {
    if (busy) return;
    const me = actor();
    const gate = svc().eligibleForJoint(me, lista || []);
    if (!gate.ok) {
      alert(gate.error);
      return;
    }
    const emitente = emitentes.find(function (item) { return String(item.user_id) === String(gate.prestadorUserId); });
    if (!emitente) {
      alert("Cadastre o CNPJ e a razão social do prestador em Dados fiscais antes de emitir.");
      return;
    }
    busy = true;
    const alocado = await sb().rpc("remocao_alocar_numero", { p_prestador: gate.prestadorUserId, p_tipo: tipo });
    const pack = Array.isArray(alocado.data) ? alocado.data[0] : alocado.data;
    if (alocado.error || !pack || pack.numero == null) {
      busy = false;
      alert((alocado.error && alocado.error.message) || "Não foi possível numerar o documento.");
      return;
    }
    const numero = String(pack.numero).padStart(6, "0");
    const serie = pack.serie || "1";
    const built = svc().buildSnapshot({
      actor: me,
      tipo: tipo,
      numero: numero,
      serie: serie,
      emitidoEm: new Date().toISOString(),
      emitidoNome: me.nome,
      emitente: emitente,
      servicos: lista,
    });
    if (!built.ok) {
      busy = false;
      alert(built.error);
      return;
    }
    const ins = await sb()
      .from("remocao_documentos")
      .insert({
        owner_user_id: me.ownerId,
        prestador_user_id: gate.prestadorUserId,
        tipo: built.snapshot.tipo,
        numero: built.snapshot.numero,
        serie: built.snapshot.serie,
        emitente_cnpj: built.snapshot.emitente.cnpj,
        emitente_razao: built.snapshot.emitente.razao_social,
        contratante: built.snapshot.contratante,
        valor_total: built.snapshot.valorTotal,
        status: "EMITIDO",
        servico_ids: lista.map(function (row) { return row.id; }),
        snapshot: built.snapshot,
        emitido_em: built.snapshot.emitidoEm,
        emitido_user_id: me.userId,
        emitido_nome: me.nome,
      })
      .select("*")
      .single();
    if (ins.error) {
      busy = false;
      alert(ins.error.message || "Não foi possível gravar o documento.");
      return;
    }
    const upd = await sb()
      .from("remocao_servicos")
      .update({ status: svc().STATUS.DOCUMENTO_EMITIDO, documento_id: ins.data.id })
      .in("id", lista.map(function (row) { return row.id; }));
    busy = false;
    if (upd.error) {
      alert(upd.error.message || "O documento foi gravado, mas o status dos serviços não atualizou.");
      return;
    }
    selected = {};
    baixar(ins.data);
    screen = "lista";
    await reload();
    render();
  }

  function extrasDoc(doc) {
    if (!doc || doc.status !== "CANCELADO") return {};
    return { cancelado: true, canceladoEm: doc.cancelado_em, motivo: doc.cancelamento_motivo };
  }

  function baixar(doc) {
    if (!doc || !doc.snapshot) return;
    const html = svc().renderDocumentoHtml(doc.snapshot, extrasDoc(doc));
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const link = document.createElement("a");
    const nome = (doc.tipo === "CUPOM" ? "cupom" : "nota") + "-remocao-" + doc.numero + ".html";
    link.href = URL.createObjectURL(blob);
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  function imprimir(doc) {
    if (!doc || !doc.snapshot) return;
    const win = window.open("", "_blank");
    if (!win) {
      alert("Permita a janela do navegador para imprimir.");
      return;
    }
    win.document.write(svc().renderDocumentoHtml(doc.snapshot, extrasDoc(doc)));
    win.document.close();
    win.focus();
    win.print();
  }

  async function cancelarDocumento(row) {
    const doc = row ? docById(row.documento_id) : null;
    if (!svc().canCancel(actor(), row, doc)) return;
    const motivo = prompt("Motivo do cancelamento fiscal");
    if (motivo == null) return;
    if (String(motivo).trim().length < 3) {
      alert("Descreva o motivo do cancelamento.");
      return;
    }
    const me = actor();
    const updDoc = await sb()
      .from("remocao_documentos")
      .update({
        status: "CANCELADO",
        cancelamento_motivo: String(motivo).trim(),
        cancelado_em: new Date().toISOString(),
        cancelado_user_id: me.userId,
        cancelado_nome: me.nome,
      })
      .eq("id", doc.id)
      .eq("status", "EMITIDO");
    if (updDoc.error) {
      alert(updDoc.error.message || "Não foi possível cancelar o documento.");
      return;
    }
    const ids = doc.servico_ids && doc.servico_ids.length ? doc.servico_ids : [row.id];
    const upd = await sb().from("remocao_servicos").update({ status: svc().STATUS.DOCUMENTO_CANCELADO }).in("id", ids);
    if (upd.error) {
      alert(upd.error.message || "O documento foi cancelado, mas o status dos serviços não atualizou.");
      return;
    }
    await reload();
    render();
  }

  function pagamentoDoServico(row) {
    if (!row) return null;
    return svc().cadastroDoPrestador(
      pagamentos.find(function (item) {
        return String(item.user_id) === String(row.prestador_user_id || "");
      }) || null,
      row.prestador_user_id
    );
  }

  function abrirDescricao(row) {
    if (!row) return;
    if (pagamentoTabelaAusente) {
      alert("Os dados para pagamento ainda não estão disponíveis. Tente de novo em instantes.");
      return;
    }
    const gerado = svc().descricaoServico(row, pagamentoDoServico(row));
    if (!gerado.ok) {
      alert(gerado.error);
      return;
    }
    descricaoId = row.id;
    descricaoTexto = gerado.texto;
    descricaoMsg = "";
    screen = "descricao";
    render();
  }

  function campoLivre(name, label, value, extra) {
    return (
      '<div><label>' + esc(label) + '</label><input data-rem-desc="' + name + '" type="text" value="' + esc(value || "") + '"' + (extra || "") + " /></div>"
    );
  }

  function textoDescricaoLivre() {
    return svc().descricaoNotaFiscal(livre);
  }

  function textoGeradorAtual() {
    if (livreEditado && livreTexto) return livreTexto;
    return textoDescricaoLivre();
  }

  function onGeradorTexto(event) {
    const el = event.target.closest("#remGeradorTexto");
    if (!el || !root() || !root().contains(el)) return;
    livreTexto = el.value;
    livreEditado = true;
  }

  function onDescricaoLivre(event) {
    const el = event.target.closest("[data-rem-desc]");
    if (!el || !root() || !root().contains(el)) return;
    const key = el.getAttribute("data-rem-desc");
    if (key === "data") {
      const masked = svc().mascaraDataLivre(el.value);
      if (el.value !== masked) el.value = masked;
      livre.data = masked;
    } else {
      livre[key] = el.value;
    }
    livreEditado = false;
    livreTexto = textoDescricaoLivre();
    const preview = root().querySelector("#remGeradorTexto");
    if (preview) preview.value = livreTexto;
  }

  function descricaoLivreHtml() {
    if (!livreEditado) livreTexto = textoDescricaoLivre();
    return (
      '<div class="rem-shell rem-gerador-shell">' +
      tabs("descricao") +
      '<div class="section-card rem-gerador-card"><h2>Gerador de texto</h2>' +
      (livreMsg ? '<p class="notice" id="remDescLivreMsg">' + esc(livreMsg) + "</p>" : "") +
      '<div class="form-grid">' +
      campoLivre("veiculo", "Veículo", livre.veiculo) +
      campoLivre("placa", "Placa", livre.placa) +
      campoLivre("data", "Data", livre.data, ' inputmode="numeric" placeholder="DD/MM/AAAA" maxlength="10"') +
      campoLivre("origem", "Origem", livre.origem) +
      campoLivre("destino", "Destino", livre.destino) +
      campoLivre("valor", "Valor total", livre.valor, ' inputmode="decimal"') +
      "</div>" +
      '<label for="remGeradorTexto">Texto</label>' +
      '<textarea id="remGeradorTexto" class="textarea rem-gerador-texto" rows="8">' + esc(textoGeradorAtual()) + "</textarea>" +
      '<div class="form-actions">' +
      '<button type="button" data-rem-action="copiar-descricao-livre">Copiar texto</button>' +
      '<button type="button" class="secondary" data-rem-action="limpar-descricao-livre">Limpar</button>' +
      "</div></div></div>"
    );
  }

  async function copiarDescricaoLivre() {
    const area = root() && root().querySelector("#remGeradorTexto");
    const texto = area ? area.value : textoGeradorAtual();
    livreTexto = texto;
    livreEditado = true;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(texto);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }
    if (!ok) {
      const area = document.createElement("textarea");
      area.value = texto;
      document.body.appendChild(area);
      area.select();
      try {
        ok = document.execCommand("copy");
      } catch (err) {
        ok = false;
      }
      area.remove();
    }
    livreMsg = ok ? "Texto copiado." : "Não foi possível copiar. Selecione o texto e copie manualmente.";
    render();
    const again = root() && root().querySelector("#remGeradorTexto");
    if (again) again.value = texto;
  }

  function descricaoHtml() {
    return (
      '<div class="section-card"><h2>Gerar descrição do serviço</h2>' +
      '<p class="notice">O texto usa os dados já cadastrados nesta remoção e o pagamento deste prestador. Você pode editar antes de copiar.</p>' +
      (descricaoMsg ? '<p class="notice" id="remDescricaoMsg">' + esc(descricaoMsg) + "</p>" : "") +
      '<label for="remDescricaoTexto">Descrição</label>' +
      '<textarea id="remDescricaoTexto" class="textarea rem-descricao-texto" rows="16">' + esc(descricaoTexto) + "</textarea>" +
      '<div class="form-actions">' +
      '<button type="button" data-rem-action="copiar-descricao">Copiar descrição</button>' +
      '<button type="button" class="secondary" data-rem-action="tab-lista">Voltar</button></div></div>'
    );
  }

  async function copiarDescricao() {
    const area = root() && root().querySelector("#remDescricaoTexto");
    const texto = area ? area.value : descricaoTexto;
    descricaoTexto = texto;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(texto);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }
    if (!ok && area) {
      area.focus();
      area.select();
      try {
        ok = document.execCommand("copy");
      } catch (err) {
        ok = false;
      }
    }
    descricaoMsg = ok ? "Descrição copiada." : "Não foi possível copiar. Selecione o texto e copie manualmente.";
    render();
    const again = root() && root().querySelector("#remDescricaoTexto");
    if (again) again.value = texto;
  }

  function pagamentoAtual(userId) {
    if (pagamentoRascunho) return pagamentoRascunho;
    return pagamentos.find(function (item) {
      return String(item.user_id) === String(userId || "");
    }) || {};
  }

  function pagamentoCamposHtml(atual) {
    const p = atual || {};
    return (
      '<div class="form-grid">' +
      pagInput("favorecido", "Favorecido", p.favorecido, "full") +
      pagInput("documento_rotulo", "Tipo do documento", p.documento_rotulo || "CNPJ") +
      pagInput("documento", "Documento", p.documento) +
      pagInput("banco", "Banco", p.banco, "full") +
      pagInput("agencia", "Agência", p.agencia) +
      pagInput("conta", "Conta corrente", p.conta) +
      pagInput("pix_rotulo", "Tipo da chave PIX", p.pix_rotulo || "PIX (CPF)") +
      pagInput("pix", "Chave PIX", p.pix) +
      "</div>"
    );
  }

  function pagInput(name, label, value, span) {
    return (
      '<div class="' + (span || "") + '"><label>' + esc(label) + '</label><input name="pag_' + name + '" data-rem-pag="' + name + '" type="text" value="' + esc(value || "") + '" /></div>'
    );
  }

  function readPagamentoFields() {
    const host = root();
    const out = {};
    host.querySelectorAll("[data-rem-pag]").forEach(function (el) {
      out[el.getAttribute("data-rem-pag")] = el.value;
    });
    return out;
  }

  function pagamentoSecaoHtml() {
    const me = actor();
    if (pagamentoTabelaAusente) {
      return '<div class="section-card"><h2>Dados para pagamento</h2><p class="notice">Os dados para pagamento ainda não estão disponíveis.</p></div>';
    }
    if (svc().isPrestador(me)) {
      return (
        '<div class="section-card"><h2>Dados para pagamento</h2>' +
        '<p class="notice">Estes dados entram só na descrição dos seus serviços. Eles podem ser alterados aqui.</p>' +
        (pagamentoMsg ? '<p class="notice">' + esc(pagamentoMsg) + "</p>" : "") +
        pagamentoCamposHtml(pagamentoAtual(me.userId)) +
        "<div class='form-actions'><button type='button' data-rem-action='salvar-pagamento'>Salvar dados para pagamento</button></div></div>"
      );
    }
    const ids = {};
    pagamentos.forEach(function (item) { if (item.user_id) ids[item.user_id] = item.favorecido || item.user_id; });
    emitentes.forEach(function (item) { if (item.user_id && !ids[item.user_id]) ids[item.user_id] = item.razao_social || item.user_id; });
    rows.forEach(function (row) { if (row.prestador_user_id && !ids[row.prestador_user_id]) ids[row.prestador_user_id] = row.prestador_nome || row.prestador_user_id; });
    const opcoes = Object.keys(ids);
    if (!pagamentoPrestadorId && opcoes.length === 1) pagamentoPrestadorId = opcoes[0];
    const escolhido = pagamentoPrestadorId;
    const select = opcoes.length
      ? '<div><label>Prestador</label><select data-rem-pag-prestador="1">' +
        '<option value="">Selecione</option>' +
        opcoes.map(function (id) {
          return '<option value="' + esc(id) + '"' + (escolhido === id ? " selected" : "") + ">" + esc(ids[id]) + "</option>";
        }).join("") +
        "</select></div>"
      : '<p class="notice">Nenhum prestador com dados para pagamento.</p>';
    return (
      '<div class="section-card"><h2>Dados para pagamento dos prestadores</h2>' +
      '<p class="notice">Cada prestador tem o próprio cadastro. Os dados de um prestador não entram na descrição de outro.</p>' +
      (pagamentoMsg ? '<p class="notice">' + esc(pagamentoMsg) + "</p>" : "") +
      select +
      (escolhido ? pagamentoCamposHtml(pagamentoAtual(escolhido)) + "<div class='form-actions'><button type='button' data-rem-action='salvar-pagamento'>Salvar dados para pagamento</button></div>" : "") +
      "</div>"
    );
  }

  async function salvarPagamento() {
    if (busy) return;
    const me = actor();
    const alvo = svc().isPrestador(me) ? me.userId : pagamentoPrestadorId;
    if (!alvo) {
      pagamentoMsg = "Selecione o prestador.";
      screen = "fiscal";
      render();
      return;
    }
    if (svc().isPrestador(me) && String(alvo) !== String(me.userId)) return;
    const check = svc().validatePagamento(readPagamentoFields());
    if (!check.ok) {
      pagamentoMsg = check.errors.join(" ");
      pagamentoRascunho = readPagamentoFields();
      screen = "fiscal";
      render();
      return;
    }
    busy = true;
    const payload = {
      user_id: alvo,
      owner_user_id: me.ownerId,
      favorecido: check.value.favorecido,
      documento_rotulo: check.value.documento_rotulo,
      documento: check.value.documento,
      banco: check.value.banco,
      agencia: check.value.agencia,
      conta: check.value.conta,
      pix_rotulo: check.value.pix_rotulo,
      pix: check.value.pix,
      updated_at: new Date().toISOString(),
    };
    const existente = pagamentos.find(function (item) { return String(item.user_id) === String(alvo); });
    let error = null;
    if (existente) {
      const upd = await sb().from("remocao_pagamentos").update({
        favorecido: payload.favorecido,
        documento_rotulo: payload.documento_rotulo,
        documento: payload.documento,
        banco: payload.banco,
        agencia: payload.agencia,
        conta: payload.conta,
        pix_rotulo: payload.pix_rotulo,
        pix: payload.pix,
        updated_at: payload.updated_at,
      }).eq("user_id", alvo).eq("owner_user_id", me.ownerId);
      error = upd.error;
    } else {
      const ins = await sb().from("remocao_pagamentos").insert(payload);
      error = ins.error;
    }
    busy = false;
    if (error) {
      pagamentoMsg = error.message || "Não foi possível salvar os dados para pagamento.";
      screen = "fiscal";
      render();
      return;
    }
    pagamentoMsg = "Dados para pagamento salvos.";
    pagamentoRascunho = null;
    await reload();
    screen = "fiscal";
    render();
  }

  function fiscalHtml() {
    const me = actor();
    if (!svc().isPrestador(me)) {
      const linhas = emitentes.length
        ? emitentes.map(function (item) {
          return "<tr><td>" + esc(item.razao_social || "—") + "</td><td>" + esc(item.cnpj || "—") + "</td><td>" + esc(item.municipio || "—") + "</td><td>" + esc(item.ambiente || "—") + "</td></tr>";
        }).join("")
        : "<tr><td colspan='4'><em>Nenhum prestador com cadastro fiscal.</em></td></tr>";
      return (
        '<div class="section-card"><h2>Dados fiscais dos prestadores</h2>' +
        tabs("fiscal") +
        '<p class="notice">Cada prestador emite pelo próprio CNPJ. As credenciais do emissor ficam visíveis só para o prestador que as cadastrou.</p>' +
        '<table class="table stacked"><thead><tr><th>Razão social</th><th>CNPJ</th><th>Município</th><th>Ambiente</th></tr></thead><tbody>' +
        linhas + "</tbody></table></div>" +
        pagamentoSecaoHtml()
      );
    }
    const atual = emitentes[0] || {};
    const tokenHint = credencial && credencial.token_informado ? "Já existe um token salvo. Preencha só para substituir." : "Token ou chave do emissor deste CNPJ.";
    return (
      '<div class="section-card"><h2>Cadastro fiscal do prestador</h2>' +
      tabs("fiscal") +
      '<p class="notice">Notas e cupons deste módulo usam estes dados. O CNPJ da empresa não entra no documento. O token fica restrito a este usuário.</p>' +
      (fiscalMsg ? '<p class="notice">' + esc(fiscalMsg) + "</p>" : "") +
      '<div class="form-grid">' +
      input("cnpj", "CNPJ", "text", atual.cnpj) +
      input("razao_social", "Razão social", "text", atual.razao_social, "full") +
      input("nome_fantasia", "Nome fantasia", "text", atual.nome_fantasia) +
      input("inscricao_municipal", "Inscrição municipal", "text", atual.inscricao_municipal) +
      input("municipio", "Município", "text", atual.municipio) +
      input("uf", "UF", "text", atual.uf) +
      input("endereco", "Endereço", "text", atual.endereco, "full") +
      input("cep", "CEP", "text", atual.cep) +
      input("email_fiscal", "E-mail fiscal", "text", atual.email_fiscal) +
      input("telefone", "Telefone", "text", atual.telefone) +
      input("serie_nfse", "Série da nota", "text", atual.serie_nfse || "1") +
      input("serie_cupom", "Série do cupom", "text", atual.serie_cupom || "1") +
      '<div><label>Ambiente</label><select data-rem-field="ambiente"><option value="HOMOLOGACAO"' + (atual.ambiente !== "PRODUCAO" ? " selected" : "") + '>Homologação</option><option value="PRODUCAO"' + (atual.ambiente === "PRODUCAO" ? " selected" : "") + ">Produção</option></select></div>" +
      input("banco", "Banco", "text", atual.banco) +
      input("agencia", "Agência", "text", atual.agencia) +
      input("conta", "Conta", "text", atual.conta) +
      input("pix", "PIX", "text", atual.pix) +
      '<div class="full"><label>Token do emissor</label><input data-rem-field="token_emissor" type="password" autocomplete="new-password" placeholder="' + esc(tokenHint) + '" /></div>' +
      '<div class="full"><label>Observação do certificado</label><input data-rem-field="certificado_obs" type="text" value="' + esc((credencial && credencial.certificado_obs) || "") + '" /></div>' +
      "</div><div class='form-actions'><button type='button' data-rem-action='salvar-fiscal'>Salvar dados fiscais</button></div></div>" +
      pagamentoSecaoHtml()
    );
  }

  async function salvarFiscal() {
    if (busy || !svc().isPrestador(actor())) return;
    const fields = readFields();
    const check = svc().validateEmitente(fields);
    if (!check.ok) {
      fiscalMsg = check.errors.join(" ");
      render();
      return;
    }
    busy = true;
    const me = actor();
    const payload = Object.assign({}, check.value, {
      user_id: me.userId,
      owner_user_id: me.ownerId,
      updated_at: new Date().toISOString(),
    });
    const existente = emitentes.find(function (item) { return item.user_id === me.userId; });
    let error = null;
    if (existente) {
      delete payload.user_id;
      const upd = await sb().from("remocao_emitentes").update(payload).eq("user_id", me.userId);
      error = upd.error;
    } else {
      const ins = await sb().from("remocao_emitentes").insert(payload);
      error = ins.error;
    }
    if (!error) {
      const token = String(fields.token_emissor || "").trim();
      const obs = String(fields.certificado_obs || "").trim();
      if (token || obs || credencial) {
        const credPayload = {
          user_id: me.userId,
          owner_user_id: me.ownerId,
          certificado_obs: obs,
          updated_at: new Date().toISOString(),
        };
        if (token) {
          credPayload.token_emissor = token;
          credPayload.token_informado = true;
        }
        const cred = await sb().from("remocao_credenciais").upsert(credPayload, { onConflict: "user_id" });
        error = cred.error;
      }
    }
    busy = false;
    if (error) {
      fiscalMsg = error.message || "Não foi possível salvar o cadastro fiscal.";
      render();
      return;
    }
    fiscalMsg = "Dados fiscais salvos. A emissão usa este CNPJ.";
    await reload();
    render();
  }

  global.remocaoUi = { mount: mount, preparar: preparar, tela: telaAtual };
})(typeof window !== "undefined" ? window : globalThis);
