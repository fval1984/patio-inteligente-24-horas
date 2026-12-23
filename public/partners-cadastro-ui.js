/**
 * Partners Cadastro UI (browser runtime).
 * Monta cadastro inteligente em #partnerCadastroRoot.
 */
(function partnersCadastroUiModule(global) {
  "use strict";

  let _stylesInjected = false;
  let _bound = false;
  let _lastState = null;
  let _lastCtx = null;
  let _filters = Object.assign({}, global.DEFAULT_PARTNER_FILTERS || { tipo: "", cidade: "", estado: "", status: "", search: "", sort: "nome" });
  let _category = "localizadores";
  let editingPartnerId = null;
  let _modalReadonly = false;
  let _activeTab = "dados";
  let _contatos = [];
  let _documentos = [];
  let _historico = [];
  let _pagePartnerId = "";
  let _pageOptions = null;
  let _pageHistSearch = "";
  let _pageTab = "dados";
  let _cadernetaMes = "";
  let _cadernetaTexto = "";

  const DOC_TIPOS = [
    { value: "CONTRATO", label: "Contrato" },
    { value: "PROCURACAO", label: "Procuração" },
    { value: "CNH", label: "CNH" },
    { value: "CNPJ", label: "CNPJ" },
    { value: "CPF", label: "CPF" },
    { value: "OUTROS", label: "Outros" },
  ];

  function svc() {
    return global.partnersCadastroService || null;
  }

  function escapeHtmlDefault(str) {
    return String(str != null ? str : "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function esc(str, ctx) {
    if (ctx && typeof ctx.escapeHtml === "function") return ctx.escapeHtml(str);
    return escapeHtmlDefault(str);
  }

  function formatMoney(n, ctx) {
    if (ctx && typeof ctx.formatCurrency === "function") return ctx.formatCurrency(n);
    return Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function uid() {
    return "pc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  }

  function injectStylesOnce() {
    if (_stylesInjected) return;
    _stylesInjected = true;
    if (document.getElementById("partnersCadastroUiStyles")) return;
    const style = document.createElement("style");
    style.id = "partnersCadastroUiStyles";
    style.textContent = `
      .pc-legacy-hidden { display: none !important; }
      .pc-cadastro-root { display: flex; flex-direction: column; gap: 14px; min-height: 80px; }
      .pc-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; justify-content: space-between; }
      .pc-toolbar .filter-bar { margin: 0; flex: 1 1 100%; }
      .pc-table-panel {
        background: var(--card, #fff);
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 12px;
        overflow: hidden;
      }
      .pc-table-title {
        margin: 0; padding: 14px 16px 10px;
        font-size: 0.95rem; color: var(--text, #0f2744);
        border-bottom: 1px solid var(--border, #e2e8f0);
      }
      .pc-table-wrap { margin: 0; overflow-x: auto; }
      .pc-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
      .pc-table th, .pc-table td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--border, #e2e8f0); color: var(--text, #0f2744); }
      .pc-section { margin: 0 0 16px; padding: 14px; border: 1px solid var(--border, #e2e8f0); border-radius: 12px; background: var(--card, #fff); }
      .pc-section h4 { margin: 0 0 10px; font-size: 0.95rem; color: var(--text, #0f2744); }
      .pc-section-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; margin: 0 0 10px; }
      .pc-section-head h4 { margin: 0; }
      #pcManagerModal { z-index: 220; }
      #pcManagerModal .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      #pcManagerModal .form-grid .full { grid-column: 1 / -1; }
      .pc-table th, .pc-table td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--border, #e2e8f0); }
      .pc-table th { color: var(--muted, #64748b); font-weight: 600; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; }
      .pc-table td { color: var(--text, #0f2744); }
      .pc-table-empty { text-align: center; color: #64748b; padding: 28px 16px !important; }
      .pc-table .actions { white-space: nowrap; display: flex; gap: 6px; flex-wrap: wrap; }
      .pc-table .actions button { font-size: 0.78rem; padding: 4px 10px; }
      #partnerCadastroRoot tr[data-partner-id],
      #reboqueTransporteRoot tr[data-rt-open] { cursor: pointer; }
      .pc-page-hidden { display: none !important; }
      .pc-partner-page { display: flex; flex-direction: column; gap: 14px; }
      .pc-partner-page .pc-page-head { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; justify-content: space-between; }
      .pc-partner-page .pc-page-head h2 { margin: 0; }
      .pc-page-tabs {
        display: flex; flex-wrap: wrap; gap: 6px;
        margin: 0; padding: 0 0 4px;
      }
      .pc-page-tab {
        padding: 8px 14px; border-radius: 8px; border: 1px solid var(--border, #e2e8f0);
        background: var(--card, #fff); color: var(--text, #0f2744); cursor: pointer; font-size: 0.88rem;
      }
      .pc-page-tab.active {
        color: #fff; border-color: #0f3d2e; background: #0f3d2e;
      }
      .pc-page-panel { display: flex; flex-direction: column; gap: 14px; }
      .pc-page-panel[hidden] { display: none !important; }
      .pc-partner-page button.pc-page-tab {
        background: #fff !important; color: #0f2744 !important; border: 1px solid #c5d9cc !important;
        box-shadow: none !important;
      }
      .pc-partner-page button.pc-page-tab.active {
        background: #0f3d2e !important; color: #fff !important; border-color: #0f3d2e !important;
      }
      .pc-caderneta-kpis {
        display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0 0 12px;
      }
      .pc-caderneta-kpi {
        padding: 10px 12px; border: 1px solid var(--border, #e2e8f0); border-radius: 10px; background: var(--card, #fff);
      }
      .pc-caderneta-kpi span { display: block; font-size: 0.78rem; color: var(--muted, #64748b); }
      .pc-caderneta-kpi strong { display: block; margin-top: 4px; font-size: 1.05rem; color: var(--text, #0f2744); }
      .pc-caderneta-nav, .pc-caderneta-acoes {
        display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 12px;
      }
      .pc-caderneta-nav select { min-height: 38px; }
      .pc-caderneta-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
      .pc-caderneta-table th, .pc-caderneta-table td {
        padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--border, #e2e8f0); color: var(--text, #0f2744);
      }
      @media (max-width: 720px) {
        .pc-caderneta-kpis { grid-template-columns: 1fr; }
        .pc-caderneta-table thead { display: none; }
        .pc-caderneta-table, .pc-caderneta-table tbody, .pc-caderneta-table tr, .pc-caderneta-table td { display: block; width: 100%; }
        .pc-caderneta-table tr { border: 1px solid var(--border, #e2e8f0); border-radius: 10px; margin: 0 0 8px; padding: 6px 0; }
        .pc-caderneta-table td { border: 0; display: flex; justify-content: space-between; gap: 10px; }
        .pc-caderneta-table td::before { content: attr(data-label); color: var(--muted, #64748b); font-size: 0.78rem; }
      }
      @media print {
        body.pc-print-caderneta * { visibility: hidden !important; }
        body.pc-print-caderneta #pcPageCaderneta,
        body.pc-print-caderneta #pcPageCaderneta * { visibility: visible !important; }
        body.pc-print-caderneta #pcPageCaderneta {
          position: absolute; left: 0; top: 0; width: 100%; background: #fff; color: #111;
        }
        body.pc-print-caderneta .pc-caderneta-acoes,
        body.pc-print-caderneta .pc-caderneta-nav button,
        body.pc-print-caderneta [data-pc-caderneta-veiculo] { display: none !important; }
      }
      .pc-partner-page .pc-ro {
        min-height: 38px; padding: 8px 10px; border-radius: 8px;
        border: 1px solid var(--border, #e2e8f0); background: var(--card, #fff); color: var(--text, #0f2744);
      }
      .pc-partner-page .form-grid label { display: block; margin-bottom: 4px; font-size: 0.8rem; color: var(--muted, #64748b); }
      .pc-partner-page .ao-mgr-head { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; margin: 0 0 10px; }
      .pc-partner-page .ao-mgr-head h4 { margin: 0; font-size: 1rem; }
      .partner-tipo-badge {
        display: inline-block; padding: 3px 10px; border-radius: 999px;
        font-size: 0.72rem; font-weight: 600; letter-spacing: 0.02em;
        border: 1px solid transparent;
      }
      .partner-tipo-badge--green { background: rgba(52,211,153,0.15); color: #34d399; border-color: rgba(52,211,153,0.35); }
      .partner-tipo-badge--orange { background: rgba(251,146,60,0.15); color: #fb923c; border-color: rgba(251,146,60,0.35); }
      .partner-tipo-badge--purple { background: rgba(167,139,250,0.15); color: #a78bfa; border-color: rgba(167,139,250,0.35); }
      .partner-tipo-badge--blue { background: rgba(56,189,248,0.15); color: #38bdf8; border-color: rgba(56,189,248,0.35); }
      .pc-status-ativo { color: #34d399; }
      .pc-status-inativo { color: #94a3b8; }
      #partnerModal.pc-modal-large .modal { max-width: min(960px, 96vw); width: 100%; }
      #partnerModal .pc-modal-tabs {
        display: flex; flex-wrap: wrap; gap: 4px;
        margin: 0 0 16px; padding-bottom: 10px;
        border-bottom: 1px solid rgba(148,163,184,0.15);
      }
      #partnerModal .pc-modal-tab {
        padding: 8px 14px; border-radius: 8px; border: 1px solid transparent;
        background: transparent; color: var(--muted, #64748b); cursor: pointer; font-size: 0.84rem;
      }
      #partnerModal .pc-modal-tab:hover { color: var(--text, #0f2744); background: rgba(148,163,184,0.08); }
      #partnerModal .pc-modal-tab.active {
        color: var(--primary-strong, #1d4ed8); border-color: rgba(37,99,235,0.35);
        background: rgba(37,99,235,0.08);
      }
      #partnerModal .pc-tab-panel { display: none; }
      #partnerModal .pc-tab-panel.active { display: block; }
      #partnerModal .pc-form-grid {
        display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 14px;
      }
      #partnerModal .pc-form-grid .full { grid-column: 1 / -1; }
      #partnerModal .pc-form-grid label { display: block; margin-bottom: 4px; font-size: 0.8rem; color: var(--muted, #64748b); }
      #partnerModal .pc-form-grid input,
      #partnerModal .pc-form-grid select,
      #partnerModal .pc-form-grid textarea {
        width: 100%; box-sizing: border-box;
      }
      #partnerModal .pc-tipo-section {
        margin-top: 8px; padding-top: 14px;
        border-top: 1px dashed rgba(148,163,184,0.2);
      }
      #partnerModal .pc-tipo-section h4 {
        margin: 0 0 12px; font-size: 0.85rem; color: var(--primary-strong, #1d4ed8); font-weight: 600;
      }
      .pc-contato-row, .pc-doc-row {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 8px; align-items: end; padding: 10px;
        border: 1px solid var(--border, #e2e8f0); border-radius: 10px;
        margin-bottom: 8px; background: var(--card, #fff);
      }
      .pc-contato-row label, .pc-doc-row label { font-size: 0.75rem; color: var(--muted, #64748b); display: block; margin-bottom: 3px; }
      .pc-summary-grid {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px;
      }
      .pc-summary-card {
        padding: 14px; border-radius: 10px;
        background: var(--card, #fff); border: 1px solid var(--border, #e2e8f0);
      }
      .pc-summary-card span { display: block; font-size: 0.75rem; color: var(--muted, #64748b); margin-bottom: 4px; }
      .pc-summary-card strong { font-size: 1.1rem; color: var(--text, #0f2744); }
      .pc-hist-table { width: 100%; font-size: 0.82rem; border-collapse: collapse; }
      .pc-hist-table th, .pc-hist-table td { padding: 8px 10px; border-bottom: 1px solid var(--border, #e2e8f0); text-align: left; }
      .pc-hist-table th { color: var(--muted, #64748b); font-size: 0.75rem; }
      .pc-form-errors {
        margin: 0 0 12px; padding: 10px 12px; border-radius: 8px;
        background: #fee2e2; border: 1px solid rgba(220,38,38,0.25);
        color: #b91c1c; font-size: 0.84rem;
      }
      .pc-form-errors ul { margin: 4px 0 0; padding-left: 18px; }
      @media (max-width: 720px) {
        #partnerModal .pc-form-grid { grid-template-columns: 1fr; }
        .pc-toolbar { flex-direction: column; align-items: stretch; }
        #pcManagerModal .form-grid { grid-template-columns: 1fr; }
      }
      }
    `;
    document.head.appendChild(style);
  }

  function resolveMountRoot() {
    let root = document.getElementById("partnerCadastroRoot");
    if (root) return root;

    const subview =
      document.querySelector('#viewParceiros .partner-subview[data-subview="cadastro"]') ||
      document.querySelector('.partner-subview[data-subview="cadastro"]') ||
      document.querySelector('#viewParceiros .partner-subview[data-subview="parceiros"]') ||
      document.querySelector('.partner-subview[data-subview="parceiros"]');
    if (!subview) return null;

    root = document.createElement("div");
    root.id = "partnerCadastroRoot";
    root.className = "pc-cadastro-root hub-table-panel";

    const legacyTable = subview.querySelector(".table-wrap");
    if (legacyTable) {
      legacyTable.classList.add("pc-legacy-hidden");
      subview.insertBefore(root, legacyTable);
    } else {
      subview.appendChild(root);
    }
    return root;
  }

  function hideLegacyTable() {
    const subview =
      document.querySelector('#viewParceiros .partner-subview[data-subview="cadastro"]') ||
      document.querySelector('.partner-subview[data-subview="cadastro"]');
    if (!subview) return;
    const legacyTable = subview.querySelector(".table-wrap.hub-dash-legacy-hidden");
    if (legacyTable) legacyTable.classList.add("pc-legacy-hidden");
  }

  function canManagePartners() {
    return !global.isGestorPista && !global.isVistoriador && !global.isVisualizador;
  }

  function fieldLabelOverrides() {
    const id = categoryMeta().id;
    if (id === "leiloeiros") return { nome: "Nome / Razão social", cpf: "CNPJ/CPF" };
    if (id === "patios") return { nome: "Nome / Razão social", cpf: "CNPJ/CPF" };
    if (id === "financeiras") return { nome: "Nome / Razão social", cpf: "CNPJ/CPF" };
    if (id === "localizadores") return { nome: "Nome / Razão social", cpf: "CNPJ/CPF" };
    return { nome: "Nome / Razão social", cpf: "CNPJ/CPF" };
  }

  function uniqueCidades(partners) {
    const set = new Set();
    (partners || []).forEach(function (p) {
      const c = String(p.cidade || "").trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort(function (a, b) {
      return a.localeCompare(b, "pt-BR");
    });
  }

  function categoryMeta() {
    const tabs = (svc() && svc().PARTNER_CATEGORY_TABS) || global.PARTNER_CATEGORY_TABS || {};
    return tabs[_category] || tabs.localizadores || {};
  }

  function allowedTiposForCategory() {
    const meta = categoryMeta();
    return meta.tipos || [];
  }

  function renderTipoBadge(tipo, ctx) {
    const badgeFn = global.partnerTipoBadge || (svc() && svc().partnerTipoBadge);
    const labelFn = global.partnerTipoLabel || (svc() && svc().partnerTipoLabel);
    const badge = badgeFn ? badgeFn(tipo) : "blue";
    const label = labelFn ? labelFn(tipo) : String(tipo || "—");
    return '<span class="partner-tipo-badge partner-tipo-badge--' + esc(badge, ctx) + '">' + esc(label, ctx) + "</span>";
  }

  function categoryPartnersBase() {
    const listFn = global.ListPartners || (svc() && svc().ListPartners);
    const raw = (_lastState && _lastState.partners) || [];
    const meta = categoryMeta();
    if (!listFn) return raw;
    return listFn(raw, {
      tipos: meta.tipos || [],
      includeUnknown: !!meta.includeUnknown,
      search: "",
      status: "",
      tipo: "",
      cidade: "",
      estado: "",
    });
  }

  function renderFilters(partners, ctx) {
    const base = categoryPartnersBase();
    const cidades = uniqueCidades(base.length ? base : partners);
    const meta = categoryMeta();
    const allowed = allowedTiposForCategory();
    const allTipos = global.PARTNER_TIPOS || (svc() && svc().PARTNER_TIPOS) || [];
    const tipos = meta.lockTipo ? [] : allTipos.filter(function (t) {
      return !allowed.length || allowed.indexOf(t.code) >= 0 || meta.includeUnknown;
    });
    const ufs = global.UF_OPTIONS || (svc() && svc().UF_OPTIONS) || [];

    let tipoBlock = "";
    if (!meta.lockTipo && tipos.length) {
      let tipoOpts = '<option value="">Todos os tipos desta aba</option>';
      for (let i = 0; i < tipos.length; i++) {
        const t = tipos[i];
        tipoOpts +=
          '<option value="' +
          esc(t.code, ctx) +
          '"' +
          (_filters.tipo === t.code ? " selected" : "") +
          ">" +
          esc(t.label, ctx) +
          "</option>";
      }
      tipoBlock =
        "<label for=\"pcFilterTipo\">Tipo</label>" +
        '<select id="pcFilterTipo" title="Filtrar por tipo">' +
        tipoOpts +
        "</select>";
    }

    let cidadeOpts = '<option value="">Todas as cidades</option>';
    for (let j = 0; j < cidades.length; j++) {
      const c = cidades[j];
      cidadeOpts +=
        '<option value="' +
        esc(c, ctx) +
        '"' +
        (_filters.cidade === c ? " selected" : "") +
        ">" +
        esc(c, ctx) +
        "</option>";
    }

    let ufOpts = '<option value="">Todos os estados</option>';
    for (let k = 0; k < ufs.length; k++) {
      const uf = ufs[k];
      ufOpts +=
        '<option value="' +
        esc(uf.value, ctx) +
        '"' +
        (_filters.estado === uf.value ? " selected" : "") +
        ">" +
        esc(uf.label, ctx) +
        "</option>";
    }

    return (
      '<div class="filter-bar hub-dash-filters pc-filters" id="pcFilterBar">' +
      tipoBlock +
      "<label for=\"pcFilterCidade\">Cidade</label>" +
      '<select id="pcFilterCidade" title="Filtrar por cidade">' +
      cidadeOpts +
      "</select>" +
      "<label for=\"pcFilterEstado\">Estado</label>" +
      '<select id="pcFilterEstado" title="Filtrar por estado">' +
      ufOpts +
      "</select>" +
      "<label for=\"pcFilterStatus\">Status</label>" +
      '<select id="pcFilterStatus" title="Filtrar por status">' +
      '<option value="">Todos</option>' +
      '<option value="ATIVO"' +
      (_filters.status === "ATIVO" ? " selected" : "") +
      ">Ativo</option>" +
      '<option value="INATIVO"' +
      (_filters.status === "INATIVO" ? " selected" : "") +
      ">Inativo</option>" +
      "</select>" +
      "<label for=\"pcFilterSort\">Ordenar</label>" +
      '<select id="pcFilterSort" title="Ordenação">' +
      '<option value="nome"' +
      (_filters.sort === "nome" ? " selected" : "") +
      ">Nome</option>" +
      '<option value="cidade"' +
      (_filters.sort === "cidade" ? " selected" : "") +
      ">Cidade</option>" +
      '<option value="status"' +
      (_filters.sort === "status" ? " selected" : "") +
      ">Status</option>" +
      "</select>" +
      "<label for=\"pcFilterSearch\">Pesquisar</label>" +
      '<input id="pcFilterSearch" type="search" placeholder="' +
      esc(meta.searchPlaceholder || "Nome, CPF, telefone…", ctx) +
      '" value="' +
      esc(_filters.search, ctx) +
      '" />' +
      "</div>"
    );
  }

  function partnerManagerCounts(partnerId) {
    const mgrSvc = global.partnerManagersService;
    const list = (global.__ampliState && global.__ampliState.partnerManagers) || [];
    if (!mgrSvc || !partnerId) return { carteira: 0, cobranca: 0 };
    return mgrSvc.countsForPartner(list, partnerId);
  }

  function categoryHasCarteiraManagers() {
    return categoryMeta().hasCarteiraManagers !== false;
  }

  function managerListRows(partner, ctx, kind, showCarteira) {
    const mgrSvc = global.partnerManagersService;
    const list = (global.__ampliState && global.__ampliState.partnerManagers) || [];
    if (!mgrSvc || !partner || !partner.id) return "";
    const isCobranca = kind === mgrSvc.KIND_COBRANCA;
    const gestores = mgrSvc.listForParent(list, { partner_id: partner.id }, kind);
    const showTipo = !categoryMeta().lockTipo || !!categoryMeta().includeUnknown;
    const papel = isCobranca ? "Gestor de cobrança" : "Gestor de carteira";
    const tipoCell = showTipo ? '<td data-label="Tipo">' + papel + "</td>" : "";
    const carteiraCell = showCarteira
      ? '<td data-label="Carteira">' + (isCobranca ? "—" : "Gestor de carteira") + "</td>"
      : "";
    const cidadeUf = [partner.cidade, partner.estado].filter(Boolean).join("/") || "—";
    return gestores
      .map(function (m) {
        const inativo = m.status === "INATIVO" ? " (inativo)" : "";
        const stClass = m.status === "INATIVO" ? "pc-status-inativo" : "pc-status-ativo";
        const stLabel = m.status === "INATIVO" ? "Inativo" : "Ativo";
        return (
          "<tr>" +
          '<td data-label="Nome">' +
          esc(m.name || "—", ctx) +
          esc(inativo, ctx) +
          '<div class="notice" style="margin:4px 0 0">Parceiro: ' +
          esc(partner.nome || "—", ctx) +
          "</div></td>" +
          tipoCell +
          '<td data-label="CNPJ/CPF">' +
          esc(m.cpf || "—", ctx) +
          "</td>" +
          '<td data-label="Cidade/UF">' +
          esc(cidadeUf, ctx) +
          "</td>" +
          '<td data-label="Telefone">' +
          esc(m.phone || m.whatsapp || "—", ctx) +
          "</td>" +
          carteiraCell +
          '<td data-label="Cobrança">' +
          (isCobranca ? "Gestor de cobrança" : "—") +
          "</td>" +
          '<td data-label="Status"><span class="' +
          stClass +
          '">' +
          esc(stLabel, ctx) +
          "</span></td>" +
          '<td data-label="Ações"></td>' +
          "</tr>"
        );
      })
      .join("");
  }

  function renderTableRows(list, ctx) {
    const meta = categoryMeta();
    const showCarteira = categoryHasCarteiraManagers();
    const showTipo = !meta.lockTipo || !!meta.includeUnknown;
    const colSpan = 7 + (showTipo ? 1 : 0) + (showCarteira ? 1 : 0);
    const manage = canManagePartners();
    if (!list.length) {
      return '<tr><td colspan="' + colSpan + '" class="pc-table-empty">Nenhum cadastro nesta aba.</td></tr>';
    }
    return list
      .map(function (p) {
        const tel = p.telefone || p.contato || p.whatsapp || "—";
        const st = String(p.status || "ATIVO").toUpperCase();
        const stClass = st === "INATIVO" ? "pc-status-inativo" : "pc-status-ativo";
        const stLabel = st === "INATIVO" ? "Inativo" : "Ativo";
        const toggleLabel = st === "INATIVO" ? "Reativar" : "Inativar";
        const cidadeUf = [p.cidade, p.estado].filter(Boolean).join("/") || "—";
        const counts = partnerManagerCounts(p.id);
        const carteiraRows = showCarteira ? managerListRows(p, ctx, "CARTEIRA", true) : "";
        const cobrancaRows = managerListRows(p, ctx, "COBRANCA", showCarteira);
        const tipoCell = showTipo ? "<td data-label=\"Tipo\">" + renderTipoBadge(p.tipo, ctx) + "</td>" : "";
        const edits = manage
          ? '<button type="button" class="secondary" data-pc-action="editar" data-id="' +
            esc(p.id, ctx) +
            '">Editar</button>' +
            '<button type="button" class="secondary" data-pc-action="toggle" data-id="' +
            esc(p.id, ctx) +
            '">' +
            toggleLabel +
            "</button>" +
            '<button type="button" class="secondary" data-pc-action="apagar" data-id="' +
            esc(p.id, ctx) +
            '">Apagar</button>'
          : "";
        return (
          "<tr data-partner-id=\"" +
          esc(p.id, ctx) +
          "\">" +
          "<td data-label=\"Nome\">" +
          esc(p.nome || "—", ctx) +
          "</td>" +
          tipoCell +
          "<td data-label=\"CNPJ/CPF\">" +
          esc(p.cpf || "—", ctx) +
          "</td>" +
          "<td data-label=\"Cidade/UF\">" +
          esc(cidadeUf, ctx) +
          "</td>" +
          "<td data-label=\"Telefone\">" +
          esc(tel, ctx) +
          "</td>" +
          (showCarteira
            ? "<td data-label=\"Carteira\">" + String(counts.carteira) + "</td>"
            : "") +
          "<td data-label=\"Cobrança\">" +
          String(counts.cobranca) +
          "</td>" +
          "<td data-label=\"Status\"><span class=\"" +
          stClass +
          "\">" +
          esc(stLabel, ctx) +
          "</span></td>" +
          '<td data-label="Ações" class="actions">' +
          '<button type="button" class="secondary" data-pc-action="detalhes" data-id="' +
          esc(p.id, ctx) +
          '">Visualizar</button>' +
          edits +
          "</td>" +
          "</tr>" +
          carteiraRows +
          cobrancaRows
        );
      })
      .join("");
  }

  function renderShell(list, ctx) {
    const meta = categoryMeta();
    const showTipo = !meta.lockTipo || !!meta.includeUnknown;
    const tipoTh = showTipo ? "<th>Tipo</th>" : "";
    const novo = canManagePartners()
      ? '<button type="button" id="pcBtnNovo" class="primary">' +
        esc(meta.novoLabel || "+ Novo parceiro", ctx) +
        "</button>"
      : "";
    return (
      '<div class="pc-toolbar">' +
      renderFilters(_lastState && _lastState.partners ? _lastState.partners : list, ctx) +
      novo +
      "</div>" +
      '<div class="pc-table-panel section-card">' +
      '<h3 class="pc-table-title hub-table-title">' +
      esc(meta.title || "Cadastro de parceiros", ctx) +
      "</h3>" +
      '<div class="table-wrap pc-table-wrap hub-table-wrap">' +
      '<table class="table pc-table hub-exec-table stacked">' +
      "<thead><tr>" +
      "<th>" +
      esc(fieldLabelOverrides().nome, ctx) +
      "</th>" +
      tipoTh +
      "<th>" +
      esc(fieldLabelOverrides().cpf, ctx) +
      "</th><th>Cidade/Estado</th><th>Telefone</th>" +
      (categoryHasCarteiraManagers() ? "<th>Gestores de Carteira</th>" : "") +
      "<th>Gestores de Cobrança</th><th>Status</th><th>Ações</th>" +
      "</tr></thead>" +
      "<tbody id=\"pcTableBody\">" +
      renderTableRows(list, ctx) +
      "</tbody></table></div></div>"
    );
  }

  function syncFiltersFromDom() {
    const tipo = document.getElementById("pcFilterTipo");
    const cidade = document.getElementById("pcFilterCidade");
    const estado = document.getElementById("pcFilterEstado");
    const status = document.getElementById("pcFilterStatus");
    const search = document.getElementById("pcFilterSearch");
    if (tipo) _filters.tipo = tipo.value || "";
    if (cidade) _filters.cidade = cidade.value || "";
    if (estado) _filters.estado = estado.value || "";
    if (status) _filters.status = status.value || "";
    if (search) _filters.search = String(search.value || "").trim();
    const sort = document.getElementById("pcFilterSort");
    if (sort) _filters.sort = sort.value || "nome";
  }

  function getFilteredList() {
    const listFn = global.ListPartners || (svc() && svc().ListPartners);
    const normFn = global.normalizePartnerRecord || (svc() && svc().normalizePartnerRecord);
    const raw = (_lastState && _lastState.partners) || [];
    const meta = categoryMeta();
    const filters = Object.assign({}, _filters, {
      tipos: meta.tipos || [],
      includeUnknown: !!meta.includeUnknown,
      sort: _filters.sort || "nome",
    });
    const list = listFn ? listFn(raw, filters) : raw;
    if (!listFn && normFn) {
      return raw.map(normFn);
    }
    return list;
  }

  function refreshTable(ctx) {
    const tbody = document.getElementById("pcTableBody");
    if (!tbody) return;
    syncFiltersFromDom();
    tbody.innerHTML = renderTableRows(getFilteredList(), ctx || _lastCtx || {});
  }

  function renderFieldInput(field, value, prefix, readonly) {
    const id = prefix + field.key;
    const ro = readonly ? " readonly disabled" : "";
    const val = value != null ? value : "";
    const spanClass = field.span === "full" ? " full" : "";

    if (field.kind === "textarea") {
      return (
        '<div class="' +
        spanClass +
        '"><label for="' +
        id +
        '">' +
        escapeHtmlDefault(field.label) +
        (field.required ? " *" : "") +
        '</label><textarea id="' +
        id +
        '" data-pc-field="' +
        field.key +
        '" data-pc-group="' +
        field.group +
        '" rows="3"' +
        ro +
        ">" +
        escapeHtmlDefault(val) +
        "</textarea></div>"
      );
    }

    if (field.kind === "select") {
      let opts = "";
      const options = field.options || [];
      for (let i = 0; i < options.length; i++) {
        const o = options[i];
        const sel = String(val) === String(o.value) ? " selected" : "";
        opts +=
          '<option value="' +
          escapeHtmlDefault(o.value) +
          '"' +
          sel +
          ">" +
          escapeHtmlDefault(o.label) +
          "</option>";
      }
      return (
        '<div class="' +
        spanClass +
        '"><label for="' +
        id +
        '">' +
        escapeHtmlDefault(field.label) +
        (field.required ? " *" : "") +
        '</label><select id="' +
        id +
        '" data-pc-field="' +
        field.key +
        '" data-pc-group="' +
        field.group +
        '"' +
        ro +
        ">" +
        opts +
        "</select></div>"
      );
    }

    if (field.kind === "checkbox") {
      const checked = val === true || val === "true" || val === "sim" ? " checked" : "";
      return (
        '<div class="' +
        spanClass +
        '"><label><input type="checkbox" id="' +
        id +
        '" data-pc-field="' +
        field.key +
        '" data-pc-group="' +
        field.group +
        '"' +
        checked +
        ro +
        " /> " +
        escapeHtmlDefault(field.label) +
        "</label></div>"
      );
    }

    const inputType =
      field.kind === "email" ? "email" : field.kind === "tel" ? "tel" : field.kind === "number" ? "number" : "text";
    return (
      '<div class="' +
      spanClass +
      '"><label for="' +
      id +
      '">' +
      escapeHtmlDefault(field.label) +
      (field.required ? " *" : "") +
      '</label><input type="' +
      inputType +
      '" id="' +
      id +
      '" data-pc-field="' +
      field.key +
      '" data-pc-group="' +
      field.group +
      '" value="' +
      escapeHtmlDefault(val) +
      '"' +
      ro +
      " /></div>"
    );
  }

  function renderCommonFields(partner, readonly) {
    const fieldsFn = global.fieldsForTipo || (svc() && svc().fieldsForTipo);
    const tipo = partner.tipo || "LOCALIZADOR";
    const all = fieldsFn ? fieldsFn(tipo) : [];
    const common = all.filter(function (f) {
      return f.group === "common" && f.key !== "tipo";
    });
    let html = "";
    const labels = fieldLabelOverrides();
    for (let i = 0; i < common.length; i++) {
      const f = common[i];
      const labeled = labels[f.key] ? Object.assign({}, f, { label: labels[f.key] }) : f;
      html += renderFieldInput(labeled, partner[f.key], "pcCommon_", readonly);
    }
    return html;
  }

  function renderTipoFields(partner, readonly) {
    const fieldsFn = global.fieldsForTipo || (svc() && svc().fieldsForTipo);
    const tipo = partner.tipo || "LOCALIZADOR";
    const all = fieldsFn ? fieldsFn(tipo) : [];
    const tipoFields = all.filter(function (f) {
      return f.group === "tipo";
    });
    const perfil = partner.perfil || {};
    let html = "";
    for (let i = 0; i < tipoFields.length; i++) {
      const f = tipoFields[i];
      html += renderFieldInput(f, perfil[f.key], "pcTipo_", readonly);
    }
    const on = perfil.programa_cliente_parceiro === true || perfil.programa_cliente_parceiro === "true";
    const ro = readonly ? " disabled" : "";
    html +=
      '<div class="pc-span-full" style="margin-top:8px">' +
      '<label style="display:flex;gap:8px;align-items:flex-start">' +
      '<input type="checkbox" data-pc-field="programa_cliente_parceiro" data-pc-group="tipo"' +
      (on ? " checked" : "") +
      ro +
      " />" +
      "<span><strong>Programa Cliente Parceiro</strong><br />" +
      '<span class="notice" style="margin:0">Diária R$ 25,00 (NF do parceiro). A partir de 10 ciclos no mês: R$ 20,00. A partir de 15: R$ 15,00. Fechamento no último dia útil; vencimento dia 15 do mês seguinte. Cliente convencional permanece em R$ 30,00 com NF AMPLIGUARD.</span></span>' +
      "</label></div>";
    return html;
  }

  function renderTipoSelect(partner, readonly) {
    const meta = categoryMeta();
    const allTipos = global.PARTNER_TIPOS || (svc() && svc().PARTNER_TIPOS) || [];
    const allowed = allowedTiposForCategory();
    const tipos = allTipos.filter(function (t) {
      if (meta.includeUnknown) return allowed.indexOf(t.code) >= 0;
      return !allowed.length || allowed.indexOf(t.code) >= 0;
    });
      const val = partner.tipo || meta.defaultTipo || "LOCALIZADOR";
    const lock = readonly || meta.lockTipo;
    if (lock) {
      return (
        '<input type="hidden" id="pcCommon_tipo" data-pc-field="tipo" data-pc-group="common" value="' +
        escapeHtmlDefault(val) +
        '" />'
      );
    }
    let opts = "";
    for (let i = 0; i < tipos.length; i++) {
      const t = tipos[i];
      opts +=
        '<option value="' +
        escapeHtmlDefault(t.code) +
        '"' +
        (val === t.code ? " selected" : "") +
        ">" +
        escapeHtmlDefault(t.label) +
        "</option>";
    }
    const ro = lock ? " disabled" : "";
    return (
      '<div><label for="pcCommon_tipo">Tipo de Parceiro *</label>' +
      '<select id="pcCommon_tipo" data-pc-field="tipo" data-pc-group="common"' +
      ro +
      ">" +
      opts +
      "</select></div>"
    );
  }

  function renderContatoRow(c, idx, readonly) {
    const ro = readonly ? " readonly disabled" : "";
    return (
      '<div class="pc-contato-row" data-contato-idx="' +
      idx +
      '">' +
      "<div><label>Nome</label><input data-pc-contato=\"nome\" value=\"" +
      escapeHtmlDefault(c.nome || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label>Cargo</label><input data-pc-contato=\"cargo\" value=\"" +
      escapeHtmlDefault(c.cargo || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label>Telefone</label><input data-pc-contato=\"telefone\" value=\"" +
      escapeHtmlDefault(c.telefone || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label>WhatsApp</label><input data-pc-contato=\"whatsapp\" value=\"" +
      escapeHtmlDefault(c.whatsapp || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label>E-mail</label><input data-pc-contato=\"email\" type=\"email\" value=\"" +
      escapeHtmlDefault(c.email || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label><input type=\"checkbox\" data-pc-contato=\"principal\"" +
      (c.principal ? " checked" : "") +
      ro +
      " /> Principal</label></div>" +
      (readonly
        ? ""
        : '<div><button type="button" class="secondary" data-pc-remove-contato="' +
          idx +
          '">Remover</button></div>') +
      "</div>"
    );
  }

  function renderContatosTab(readonly) {
    let rows = "";
    for (let i = 0; i < _contatos.length; i++) {
      rows += renderContatoRow(_contatos[i], i, readonly);
    }
    if (!_contatos.length) {
      rows = '<p class="notice" style="margin:0">Nenhum contato adicional.</p>';
    }
    return (
      '<div id="pcContatosList">' +
      rows +
      "</div>" +
      (readonly ? "" : '<button type="button" class="secondary" id="pcBtnAddContato" style="margin-top:8px">+ Adicionar contato</button>')
    );
  }

  function renderDocRow(d, idx, readonly) {
    let tipoOpts = "";
    for (let i = 0; i < DOC_TIPOS.length; i++) {
      const t = DOC_TIPOS[i];
      tipoOpts +=
        '<option value="' +
        t.value +
        '"' +
        (d.tipo === t.value ? " selected" : "") +
        ">" +
        t.label +
        "</option>";
    }
    const ro = readonly ? " readonly disabled" : "";
    return (
      '<div class="pc-doc-row" data-doc-idx="' +
      idx +
      '">' +
      "<div><label>Nome</label><input data-pc-doc=\"nome\" value=\"" +
      escapeHtmlDefault(d.nome || "") +
      '"' +
      ro +
      " /></div>" +
      "<div><label>Tipo</label><select data-pc-doc=\"tipo\"" +
      ro +
      ">" +
      tipoOpts +
      "</select></div>" +
      "<div><label>Arquivo</label>" +
      (readonly
        ? "<span>" + escapeHtmlDefault(d.path || d.nome || "—") + "</span>"
        : '<input type="file" data-pc-doc="file" />') +
      "</div>" +
      (readonly
        ? ""
        : '<div><button type="button" class="secondary" data-pc-remove-doc="' +
          idx +
          '">Remover</button></div>') +
      "</div>"
    );
  }

  function renderDocumentosTab(readonly) {
    let rows = "";
    for (let i = 0; i < _documentos.length; i++) {
      rows += renderDocRow(_documentos[i], i, readonly);
    }
    if (!_documentos.length) {
      rows = '<p class="notice" style="margin:0">Nenhum documento anexado.</p>';
    }
    return (
      '<div id="pcDocumentosList">' +
      rows +
      "</div>" +
      (readonly ? "" : '<button type="button" class="secondary" id="pcBtnAddDoc" style="margin-top:8px">+ Adicionar documento</button>')
    );
  }

  function renderHistoricoTab() {
    if (!_historico.length) {
      return '<p class="notice" style="margin:0">Sem histórico registrado.</p>';
    }
    let rows = "";
    for (let i = 0; i < _historico.length; i++) {
      const h = _historico[i];
      rows +=
        "<tr><td>" +
        escapeHtmlDefault(h.data || "") +
        " " +
        escapeHtmlDefault(h.hora || "") +
        "</td><td>" +
        escapeHtmlDefault(h.acao || "") +
        "</td><td>" +
        escapeHtmlDefault(h.detalhe || "") +
        "</td><td>" +
        escapeHtmlDefault(h.usuario || "") +
        "</td></tr>";
    }
    return (
      '<table class="pc-hist-table"><thead><tr><th>Data</th><th>Ação</th><th>Detalhe</th><th>Usuário</th></tr></thead><tbody>' +
      rows +
      "</tbody></table>"
    );
  }

  function renderResumoTab(partner, ctx) {
    const summaryFn = global.buildPartnerSummary || (svc() && svc().buildPartnerSummary);
    const summary = summaryFn
      ? summaryFn(partner, {
          vehicles: (_lastState && _lastState.vehicles) || [],
          receivables: (_lastState && _lastState.receivables) || [],
        })
      : { nome: partner.nome, tipoLabel: "—", veiculosAtivos: 0, receitaAno: 0, ultimaMovimentacao: "—", status: partner.status };

    return (
      '<div class="pc-summary-grid">' +
      '<div class="pc-summary-card"><span>Nome</span><strong>' +
      esc(summary.nome, ctx) +
      "</strong></div>" +
      '<div class="pc-summary-card"><span>Tipo</span><strong>' +
      esc(summary.tipoLabel, ctx) +
      "</strong></div>" +
      '<div class="pc-summary-card"><span>Veículos ativos</span><strong>' +
      esc(summary.veiculosAtivos, ctx) +
      "</strong></div>" +
      '<div class="pc-summary-card"><span>Receita no ano</span><strong>' +
      formatMoney(summary.receitaAno, ctx) +
      "</strong></div>" +
      '<div class="pc-summary-card"><span>Última movimentação</span><strong>' +
      esc(summary.ultimaMovimentacao, ctx) +
      "</strong></div>" +
      '<div class="pc-summary-card"><span>Status</span><strong>' +
      esc(summary.status, ctx) +
      "</strong></div>" +
      "</div>"
    );
  }

  function renderManagersKind(kind, title, addLabel, opts) {
    opts = opts || {};
    const mgrSvc = global.partnerManagersService;
    const parentId = editingPartnerId;
    const list = (global.__ampliState && global.__ampliState.partnerManagers) || [];
    const idPrefix = opts.idPrefix || "pcMgrSearch";
    const searchId = idPrefix + (kind === "CARTEIRA" ? "Carteira" : "Cobranca");
    const searchVal = (document.getElementById(searchId) && document.getElementById(searchId).value) || "";
    const rows = parentId && mgrSvc
      ? mgrSvc.listForParent(list, { partner_id: parentId }, kind, searchVal)
      : [];
    const readonly = opts.readonly != null ? !!opts.readonly : !!_modalReadonly;
    const manage = canManagePartners() && !readonly;
    const addBtn =
      manage && parentId
        ? '<button type="button" class="secondary" data-pc-mgr-add="' +
          kind +
          '">' +
          addLabel +
          "</button>"
        : "";
    const notice = !parentId
      ? '<p class="notice" style="margin:0">Salve o parceiro para cadastrar gestores. O vínculo é 1 para N neste cadastro.</p>'
      : "";
    const body = !parentId
      ? ""
      : '<div class="filter-bar" style="margin:0 0 10px"><label for="' +
        searchId +
        '">Pesquisar gestor</label><input id="' +
        searchId +
        '" type="search" data-pc-mgr-search="' +
        kind +
        '" placeholder="Nome do gestor" value="' +
        escapeHtmlDefault(searchVal) +
        '" /></div>' +
        '<div class="table-wrap"><table class="table stacked"><thead><tr>' +
        "<th>Nome</th><th>CPF</th><th>Telefone</th><th>WhatsApp</th><th>E-mail</th><th>Cargo</th><th>Status</th><th>Ações</th>" +
        "</tr></thead><tbody>" +
        (rows.length
          ? rows
              .map(function (m) {
                const st = m.status === "INATIVO" ? "Inativo" : "Ativo";
                const stClass = m.status === "INATIVO" ? "pc-status-inativo" : "pc-status-ativo";
                const tog = m.status === "INATIVO" ? "Reativar" : "Inativar";
                const acts = manage
                  ? '<button type="button" class="secondary" data-pc-mgr-edit="' +
                    escapeHtmlDefault(m.id) +
                    '">Editar</button>' +
                    '<button type="button" class="secondary" data-pc-mgr-toggle="' +
                    escapeHtmlDefault(m.id) +
                    '">' +
                    tog +
                    "</button>" +
                    '<button type="button" class="secondary" data-pc-mgr-del="' +
                    escapeHtmlDefault(m.id) +
                    '">Excluir</button>'
                  : "—";
                return (
                  "<tr>" +
                  "<td data-label=\"Nome\">" +
                  escapeHtmlDefault(m.name) +
                  "</td>" +
                  "<td data-label=\"CPF\">" +
                  escapeHtmlDefault(m.cpf || "—") +
                  "</td>" +
                  "<td data-label=\"Telefone\">" +
                  escapeHtmlDefault(m.phone || "—") +
                  "</td>" +
                  "<td data-label=\"WhatsApp\">" +
                  escapeHtmlDefault(m.whatsapp || "—") +
                  "</td>" +
                  "<td data-label=\"E-mail\">" +
                  escapeHtmlDefault(m.email || "—") +
                  "</td>" +
                  "<td data-label=\"Cargo\">" +
                  escapeHtmlDefault(m.role_title || "—") +
                  "</td>" +
                  "<td data-label=\"Status\"><span class=\"" +
                  stClass +
                  "\">" +
                  st +
                  "</span></td>" +
                  '<td data-label="Ações" class="actions">' +
                  acts +
                  "</td></tr>"
                );
              })
              .join("")
          : '<tr><td colspan="8" class="notice" style="text-align:center;padding:16px">Nenhum gestor neste setor.</td></tr>') +
        "</tbody></table></div>";
    return (
      '<div class="pc-section" data-pc-mgr-kind="' +
      kind +
      '"><div class="pc-section-head"><h4>' +
      title +
      " — " +
      rows.length +
      "</h4>" +
      addBtn +
      "</div>" +
      notice +
      body +
      "</div>"
    );
  }

  function renderModalForm(partner, ctx) {
    const tabs = [
      { id: "dados", label: "Dados do parceiro" },
      { id: "retomados", label: "Setor de Retomados", hide: !categoryHasCarteiraManagers() },
      { id: "financeiro", label: "Financeiro" },
      { id: "resumo", label: "Resumo" },
      { id: "contatos", label: "Contatos" },
      { id: "documentos", label: "Documentos" },
      { id: "historico", label: "Histórico" },
    ].filter(function (t) {
      return !t.hide;
    });
    let tabsHtml = "";
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i];
      tabsHtml +=
        '<button type="button" class="pc-modal-tab' +
        (_activeTab === t.id ? " active" : "") +
        '" data-pc-tab="' +
        t.id +
        '">' +
        t.label +
        "</button>";
    }

    const ro = _modalReadonly;
    return (
      '<div class="pc-modal-tabs">' +
      tabsHtml +
      "</div>" +
      '<div id="pcFormErrors" class="pc-form-errors hidden" role="alert"></div>' +
      '<div class="pc-tab-panel' +
      (_activeTab === "dados" ? " active" : "") +
      '" data-pc-panel="dados">' +
      '<div class="pc-form-grid">' +
      renderTipoSelect(partner, ro) +
      renderCommonFields(partner, ro) +
      "</div>" +
      '<div class="pc-tipo-section"><h4>Dados específicos do tipo</h4>' +
      '<div class="pc-form-grid" id="pcTipoFields">' +
      renderTipoFields(partner, ro) +
      "</div></div>" +
      "</div>" +
      (categoryHasCarteiraManagers()
        ? '<div class="pc-tab-panel' +
          (_activeTab === "retomados" ? " active" : "") +
          '" data-pc-panel="retomados">' +
          renderManagersKind("CARTEIRA", "Gestores de Carteira", "+ Adicionar Gestor de Carteira") +
          "</div>"
        : "") +
      '<div class="pc-tab-panel' +
      (_activeTab === "financeiro" ? " active" : "") +
      '" data-pc-panel="financeiro">' +
      renderManagersKind("COBRANCA", "Gestores de Cobrança", "+ Adicionar Gestor de Cobrança") +
      "</div>" +
      '<div class="pc-tab-panel' +
      (_activeTab === "resumo" ? " active" : "") +
      '" data-pc-panel="resumo">' +
      renderResumoTab(partner, ctx) +
      "</div>" +
      '<div class="pc-tab-panel' +
      (_activeTab === "contatos" ? " active" : "") +
      '" data-pc-panel="contatos">' +
      renderContatosTab(ro) +
      "</div>" +
      '<div class="pc-tab-panel' +
      (_activeTab === "documentos" ? " active" : "") +
      '" data-pc-panel="documentos">' +
      renderDocumentosTab(ro) +
      "</div>" +
      '<div class="pc-tab-panel' +
      (_activeTab === "historico" ? " active" : "") +
      '" data-pc-panel="historico">' +
      renderHistoricoTab() +
      "</div>"
    );
  }

  function ensureModalShell() {
    let modal = document.getElementById("partnerModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "partnerModal";
      modal.className = "modal-backdrop hidden pc-modal-large";
      modal.innerHTML =
        '<div class="modal"><div class="modal-header"><h3 id="partnerModalTitle">Novo cadastro</h3>' +
        '<button type="button" class="modal-close" id="closePartnerModal">Fechar</button></div>' +
        '<form id="partnerForm"><div id="partnerFormInner"></div>' +
        '<div class="form-actions"><button type="submit" id="pcBtnSalvar">Salvar</button>' +
        '<button type="button" class="secondary" id="cancelPartnerForm">Cancelar</button></div></form></div>';
      document.body.appendChild(modal);
    }
    modal.classList.add("pc-modal-large");
    return modal;
  }

  function showFormErrors(errors) {
    const box = document.getElementById("pcFormErrors");
    if (!box) return;
    if (!errors || !errors.length) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    box.innerHTML = "<strong>Corrija os campos:</strong><ul>" + errors.map(function (e) {
      return "<li>" + escapeHtmlDefault(e) + "</li>";
    }).join("") + "</ul>";
  }

  function collectFormPayload() {
    const payload = {
      perfil: {},
      status: "ATIVO",
    };
    const fields = document.querySelectorAll("#partnerForm [data-pc-field]");
    for (let i = 0; i < fields.length; i++) {
      const el = fields[i];
      const key = el.getAttribute("data-pc-field");
      const group = el.getAttribute("data-pc-group");
      let val;
      if (el.type === "checkbox") {
        val = el.checked;
      } else {
        val = el.value;
      }
      if (group === "tipo") {
        payload.perfil[key] = val;
      } else {
        payload[key] = val;
      }
    }

    syncContatosFromDom();
    syncDocumentosFromDom();
    payload.contatos = _contatos.slice();
    payload.documentos = _documentos.slice();
    payload.historico = _historico.slice();
    if (editingPartnerId) payload.id = editingPartnerId;
    return payload;
  }

  function syncContatosFromDom() {
    const rows = document.querySelectorAll(".pc-contato-row");
    const next = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const idx = row.getAttribute("data-contato-idx");
      const existing = _contatos[Number(idx)] || {};
      const c = { id: existing.id || uid() };
      const inputs = row.querySelectorAll("[data-pc-contato]");
      for (let j = 0; j < inputs.length; j++) {
        const inp = inputs[j];
        const k = inp.getAttribute("data-pc-contato");
        if (inp.type === "checkbox") c[k] = inp.checked;
        else c[k] = inp.value;
      }
      if (c.nome || c.telefone || c.email) next.push(c);
    }
    if (rows.length) _contatos = next;
  }

  function syncDocumentosFromDom() {
    const rows = document.querySelectorAll(".pc-doc-row");
    const next = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const idx = row.getAttribute("data-doc-idx");
      const existing = _documentos[Number(idx)] || {};
      const d = {
        id: existing.id || uid(),
        data: existing.data || (global.datasBr ? global.datasBr.formatDate(new Date()) : new Date().toLocaleDateString("pt-BR", { timeZone: "America/Recife" })),
        usuario: existing.usuario,
        path: existing.path,
        url: existing.url,
      };
      const inputs = row.querySelectorAll("[data-pc-doc]");
      for (let j = 0; j < inputs.length; j++) {
        const inp = inputs[j];
        const k = inp.getAttribute("data-pc-doc");
        if (k === "file") continue;
        d[k] = inp.value;
      }
      next.push(d);
    }
    if (rows.length) _documentos = next;
  }

  function rerenderTipoFieldsOnly() {
    const tipoEl = document.getElementById("pcCommon_tipo");
    const container = document.getElementById("pcTipoFields");
    if (!tipoEl || !container) return;
    const partner = collectFormPayload();
    partner.tipo = tipoEl.value;
    container.innerHTML = renderTipoFields(partner, _modalReadonly);
  }

  function setActiveTab(tabId) {
    if (tabId === "retomados" && !categoryHasCarteiraManagers()) tabId = "dados";
    _activeTab = tabId;
    document.querySelectorAll("#partnerForm .pc-modal-tab").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-pc-tab") === tabId);
    });
    document.querySelectorAll("#partnerForm .pc-tab-panel").forEach(function (panel) {
      panel.classList.toggle("active", panel.getAttribute("data-pc-panel") === tabId);
    });
  }

  function openModal(partner, mode, ctx) {
    const modal = ensureModalShell();
    ensurePartnerManagerModal();
    const title = document.getElementById("partnerModalTitle");
    const inner = document.getElementById("partnerFormInner") || document.getElementById("partnerForm");
    const formInner = document.getElementById("partnerFormInner");
    const target = formInner || inner;

    _modalReadonly = mode === "detalhes";
    _activeTab = mode === "detalhes" ? "resumo" : "dados";

    const normFn = global.normalizePartnerRecord || (svc() && svc().normalizePartnerRecord);
    const p = normFn ? normFn(partner || {}) : partner || {};

    _contatos = (p.contatos || []).slice();
    _documentos = (p.documentos || []).slice();
    _historico = (p.historico || []).slice();

    if (title) {
      title.textContent =
        mode === "create" ? "Novo parceiro" : mode === "detalhes" ? "Detalhes do parceiro" : "Editar parceiro";
    }

    if (target) {
      target.innerHTML = renderModalForm(p, ctx || _lastCtx || {});
    }

    const salvar = document.getElementById("pcBtnSalvar");
    if (salvar) salvar.style.display = _modalReadonly ? "none" : "";

    showFormErrors(null);
    modal.classList.remove("hidden");
    bindModalEvents(ctx || _lastCtx || {});
  }

  function closeModal() {
    closePartnerManagerModal();
    const modal = document.getElementById("partnerModal");
    if (modal) modal.classList.add("hidden");
    editingPartnerId = null;
    _modalReadonly = false;
    showFormErrors(null);
  }

  function ensurePartnerManagerModal() {
    let modal = document.getElementById("pcManagerModal");
    if (!modal) {
    modal = document.createElement("div");
    modal.id = "pcManagerModal";
    modal.className = "modal-backdrop hidden";
    modal.innerHTML =
      '<div class="modal"><div class="modal-header"><h3 id="pcManagerModalTitle">Gestor</h3>' +
      '<button type="button" class="modal-close" id="pcCloseManagerModal">Fechar</button></div>' +
      '<form id="pcManagerForm" action="#" method="post" novalidate><div id="pcManagerFormErrors" class="pc-form-errors hidden"></div>' +
      '<input type="hidden" id="pcMgrKind" />' +
      '<p class="notice" style="margin:0 0 12px">Este gestor fica vinculado a este parceiro (vários gestores por setor).</p>' +
      '<div class="form-grid">' +
      '<div><label for="pcMgrName">Nome completo</label><input id="pcMgrName" type="text" required /></div>' +
      '<div><label for="pcMgrCpf">CPF</label><input id="pcMgrCpf" type="text" inputmode="numeric" /></div>' +
      '<div><label for="pcMgrPhone">Telefone</label><input id="pcMgrPhone" type="tel" /></div>' +
      '<div><label for="pcMgrWhatsapp">WhatsApp</label><input id="pcMgrWhatsapp" type="tel" /></div>' +
      '<div><label for="pcMgrEmail">E-mail</label><input id="pcMgrEmail" type="email" /></div>' +
      '<div><label for="pcMgrRole">Cargo/Função</label><input id="pcMgrRole" type="text" /></div>' +
      '<div><label for="pcMgrStatus">Status</label><select id="pcMgrStatus"><option value="ATIVO">Ativo</option><option value="INATIVO">Inativo</option></select></div>' +
      '<div class="full"><label for="pcMgrNotes">Observações</label><textarea id="pcMgrNotes" rows="3"></textarea></div>' +
      "</div>" +
      '<div class="form-actions"><button type="submit" id="pcMgrSave" form="pcManagerForm">Salvar</button>' +
      '<button type="button" class="secondary" id="pcMgrCancel">Cancelar</button></div></form></div>';
    document.body.appendChild(modal);
    }
    bindPartnerManagerForm();
    return modal;
  }

  let _mgrSaving = false;

  async function submitPartnerManagerForm(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (_mgrSaving) return;
    _mgrSaving = true;
    try {
    const mgrSvc = global.partnerManagersService;
    if (!mgrSvc || typeof global.savePartnerManager !== "function") return;
    const payload = mgrSvc.normalizeManagerPayload({
      name: document.getElementById("pcMgrName")?.value,
      cpf: document.getElementById("pcMgrCpf")?.value,
      phone: document.getElementById("pcMgrPhone")?.value,
      whatsapp: document.getElementById("pcMgrWhatsapp")?.value,
      email: document.getElementById("pcMgrEmail")?.value,
      role_title: document.getElementById("pcMgrRole")?.value,
      notes: document.getElementById("pcMgrNotes")?.value,
      status: document.getElementById("pcMgrStatus")?.value,
      kind: document.getElementById("pcMgrKind")?.value,
    });
    const parent = { partner_id: editingPartnerId };
    const errors = mgrSvc.validateManager(
      payload,
      (global.__ampliState && global.__ampliState.partnerManagers) || [],
      parent,
      _editingMgrId
    );
    const errBox = document.getElementById("pcManagerFormErrors");
    if (errors.length) {
      if (errBox) {
        errBox.classList.remove("hidden");
        errBox.innerHTML = "<ul>" + errors.map(function (x) {
          return "<li>" + escapeHtmlDefault(x) + "</li>";
        }).join("") + "</ul>";
      }
      return;
    }
    const ok = await global.savePartnerManager(parent, _editingMgrId, payload);
    if (ok) {
      closePartnerManagerModal();
      refreshManagerPanels();
      refreshTable(_lastCtx || {});
    }
    } finally {
      _mgrSaving = false;
    }
  }

  function bindPartnerManagerForm() {
    const mgrForm = document.getElementById("pcManagerForm");
    if (!mgrForm || mgrForm.dataset.pcBound) return;
    mgrForm.dataset.pcBound = "1";
    mgrForm.addEventListener("submit", submitPartnerManagerForm);
    document.getElementById("pcMgrSave")?.addEventListener("click", submitPartnerManagerForm);
    document.getElementById("pcMgrCancel")?.addEventListener("click", closePartnerManagerModal);
    document.getElementById("pcCloseManagerModal")?.addEventListener("click", closePartnerManagerModal);
  }

  let _editingMgrId = null;

  function closePartnerManagerModal() {
    document.getElementById("pcManagerModal")?.classList.add("hidden");
    _editingMgrId = null;
  }

  function fillPartnerManagerForm(kind, manager) {
    ensurePartnerManagerModal();
    _editingMgrId = manager && manager.id ? manager.id : null;
    const title = document.getElementById("pcManagerModalTitle");
    const isCobranca = kind === "COBRANCA";
    if (title) {
      title.textContent = manager && manager.id
        ? isCobranca
          ? "Editar gestor de cobrança"
          : "Editar gestor de carteira"
        : isCobranca
          ? "Novo gestor de cobrança"
          : "Novo gestor de carteira";
    }
    const set = function (id, val) {
      const el = document.getElementById(id);
      if (el) el.value = val || "";
    };
    set("pcMgrKind", kind);
    set("pcMgrName", manager && manager.name);
    set("pcMgrCpf", manager && manager.cpf);
    set("pcMgrPhone", manager && manager.phone);
    set("pcMgrWhatsapp", manager && manager.whatsapp);
    set("pcMgrEmail", manager && manager.email);
    set("pcMgrRole", manager && manager.role_title);
    set("pcMgrNotes", manager && manager.notes);
    set("pcMgrStatus", manager && manager.status === "INATIVO" ? "INATIVO" : "ATIVO");
    const err = document.getElementById("pcManagerFormErrors");
    if (err) {
      err.classList.add("hidden");
      err.innerHTML = "";
    }
    document.getElementById("pcManagerModal")?.classList.remove("hidden");
  }

  function pageManagerOpts() {
    return { readonly: !canManagePartners(), idPrefix: "pcPageMgrSearch" };
  }

  function refreshManagerPanels() {
    const ret = document.querySelector('#partnerForm [data-pc-panel="retomados"]');
    const fin = document.querySelector('#partnerForm [data-pc-panel="financeiro"]');
    if (ret) ret.innerHTML = renderManagersKind("CARTEIRA", "Gestores de Carteira", "+ Adicionar Gestor de Carteira");
    if (fin) fin.innerHTML = renderManagersKind("COBRANCA", "Gestores de Cobrança", "+ Adicionar Gestor de Cobrança");
    const pageCarteira = document.getElementById("pcPageMgrCarteira");
    const pageCobranca = document.getElementById("pcPageMgrCobranca");
    if (pageCarteira) {
      pageCarteira.innerHTML = renderManagersKind("CARTEIRA", "Setor de Retomados — Gestores de Carteira", "+ Adicionar Gestor de Carteira", pageManagerOpts());
    }
    if (pageCobranca) {
      pageCobranca.innerHTML = renderManagersKind("COBRANCA", "Financeiro — Gestores de Cobrança", "+ Adicionar Gestor de Cobrança", pageManagerOpts());
    }
  }

  function effectiveUserId(ctx) {
    if (ctx && typeof ctx.effectiveUserId === "function") return ctx.effectiveUserId();
    if (typeof global.effectiveUserId === "function") return global.effectiveUserId();
    return null;
  }

  async function reloadPartners(ctx) {
    if (ctx && typeof ctx.loadPartners === "function") {
      await ctx.loadPartners();
      return;
    }
    if (typeof global.loadPartners === "function") {
      await global.loadPartners();
    }
  }

  async function uploadDocumentFile(file, partnerId, userId) {
    if (!file || !global.supabase || !userId) return null;
    try {
      const path = userId + "/" + (partnerId || "draft") + "/" + Date.now() + "_" + file.name;
      const bucket = global.supabase.storage.from("partner-attachments");
      const up = await bucket.upload(path, file);
      if (up.error) return { path: file.name, url: null };
      const pub = bucket.getPublicUrl(path);
      return { path: path, url: (pub.data && pub.data.publicUrl) || path };
    } catch (_e) {
      return { path: file.name, url: null };
    }
  }

  async function processDocumentUploads(partnerId, userId) {
    const rows = document.querySelectorAll(".pc-doc-row");
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const fileInput = row.querySelector('[data-pc-doc="file"]');
      if (!fileInput || !fileInput.files || !fileInput.files[0]) continue;
      const file = fileInput.files[0];
      const idx = Number(row.getAttribute("data-doc-idx"));
      const uploaded = await uploadDocumentFile(file, partnerId, userId);
      if (_documentos[idx]) {
        _documentos[idx].nome = _documentos[idx].nome || file.name;
        if (uploaded) {
          _documentos[idx].path = uploaded.path;
          _documentos[idx].url = uploaded.url;
        }
      }
    }
  }

  async function partnersCadastroSubmit() {
    const ctx = _lastCtx || {};
    const userId = effectiveUserId(ctx);
    const supabaseClient = (ctx && ctx.supabase) || global.supabase;
    if (!supabaseClient || !userId) {
      alert("Sessão indisponível. Faça login novamente.");
      return { ok: false };
    }

    syncContatosFromDom();
    syncDocumentosFromDom();
    const payload = collectFormPayload();
    const wasCreate = !editingPartnerId;

    if (ctx && typeof ctx.requireSupabaseSessionForWrite === "function") {
      const okSession = await ctx.requireSupabaseSessionForWrite();
      if (!okSession) return { ok: false };
    }

    if (ctx && typeof ctx.findDuplicatePartner === "function") {
      const dup = ctx.findDuplicatePartner({
        nome: payload.nome,
        cpf: payload.cpf,
        tipo: payload.tipo,
        excludePartnerId: editingPartnerId || null,
      });
      if (dup) {
        showFormErrors([
          "Já existe um cadastro com o mesmo nome ou CPF/CNPJ. Corrija o documento ou use outro nome.",
        ]);
        return { ok: false, errors: ["duplicado"] };
      }
    }

    const opts = {
      userEmail: (ctx && ctx.userEmail) || (typeof global.currentUserEmail === "function" ? global.currentUserEmail() : undefined),
    };

    let result;
    if (editingPartnerId) {
      const updateFn = global.UpdatePartner || (svc() && svc().UpdatePartner);
      result = updateFn
        ? await updateFn(supabaseClient, userId, editingPartnerId, payload, opts)
        : { ok: false, errors: ["UpdatePartner indisponível."] };
    } else {
      const createFn = global.CreatePartner || (svc() && svc().CreatePartner);
      result = createFn
        ? await createFn(supabaseClient, userId, payload, opts)
        : { ok: false, errors: ["CreatePartner indisponível."] };
    }

    if (!result.ok) {
      if (result.errors && result.errors.length) showFormErrors(result.errors);
      else if (result.error) alert(result.error.message || String(result.error));
      return result;
    }

    const savedId = (result.data && result.data.id) || editingPartnerId;
    await processDocumentUploads(savedId, userId);

    if (savedId && _documentos.some(function (d) {
      return d.path && !d.url;
    })) {
      const updateFn = global.UpdatePartner || (svc() && svc().UpdatePartner);
      if (updateFn) {
        await updateFn(
          supabaseClient,
          userId,
          savedId,
          Object.assign({}, payload, result.data, { documentos: _documentos }),
          Object.assign({}, opts, { historico: { acao: "Documentos", detalhe: "Anexos atualizados" } })
        );
      }
    }

    closeModal();
    await reloadPartners(ctx);
    if (_lastState) {
      _lastState.partners = (global.state && global.state.partners) || _lastState.partners;
      partnersCadastroRender(_lastState, ctx);
    }
    if (wasCreate && savedId) {
      const getFn = global.GetPartner || (svc() && svc().GetPartner);
      const partner = getFn ? getFn(_lastState, savedId) : result.data;
      if (partner) {
        partnersCadastroOpenEdit(partner);
        setTimeout(function () {
          setActiveTab(categoryHasCarteiraManagers() ? "retomados" : "dados");
        }, 0);
      }
    }
    if (result.lean) {
      console.warn("[partners-cadastro] Gravação em modo compatível (colunas limitadas).");
    }
    return result;
  }

  async function deletePartner(id, ctx) {
    if (!confirm("Deseja apagar este cadastro?")) return;
    ctx = ctx || _lastCtx || {};
    const supabaseClient = (ctx && ctx.supabase) || global.supabase;
    const userId = effectiveUserId(ctx);
    if (ctx && typeof ctx.deletePartner === "function") {
      await ctx.deletePartner(id);
    } else if (supabaseClient && userId) {
      const run = ctx.runSupabaseWrite
        ? ctx.runSupabaseWrite
        : function (fn) {
            return fn();
          };
      const { error } = await run(function () {
        return supabaseClient.from("partners").delete().eq("id", id).eq("user_id", userId);
      });
      if (error) {
        alert(error.message || String(error));
        return;
      }
    } else {
      document.dispatchEvent(new CustomEvent("partners-cadastro:delete", { detail: { id: id } }));
    }
    await reloadPartners(ctx);
    if (_lastState) {
      _lastState.partners = (global.state && global.state.partners) || _lastState.partners;
      partnersCadastroRender(_lastState, ctx);
    }
  }

  async function togglePartnerStatus(partner, ctx) {
    ctx = ctx || _lastCtx || {};
    const next = String(partner.status || "ATIVO").toUpperCase() === "INATIVO" ? "ATIVO" : "INATIVO";
    const supabaseClient = (ctx && ctx.supabase) || global.supabase;
    const userId = effectiveUserId(ctx);
    if (!supabaseClient || !userId) return;
    const run = ctx.runSupabaseWrite
      ? ctx.runSupabaseWrite
      : function (fn) {
          return fn();
        };
    const { error } = await run(function () {
      return supabaseClient
        .from("partners")
        .update({ status: next })
        .eq("id", partner.id)
        .eq("user_id", userId);
    });
    if (error) {
      alert(error.message || "Não foi possível alterar o status.");
      return;
    }
    await reloadPartners(ctx);
    if (_lastState) {
      _lastState.partners = (global.state && global.state.partners) || _lastState.partners;
      partnersCadastroRender(_lastState, ctx);
    }
  }

  function bindModalEvents(ctx) {
    const form = document.getElementById("partnerForm");
    const tipoEl = document.getElementById("pcCommon_tipo");
    if (tipoEl && !tipoEl.dataset.pcBound) {
      tipoEl.dataset.pcBound = "1";
      tipoEl.addEventListener("change", function () {
        rerenderTipoFieldsOnly();
      });
    }

    document.querySelectorAll("#partnerForm .pc-modal-tab").forEach(function (btn) {
      if (btn.dataset.pcTabBound) return;
      btn.dataset.pcTabBound = "1";
      btn.addEventListener("click", function () {
        setActiveTab(btn.getAttribute("data-pc-tab"));
      });
    });

    const addContato = document.getElementById("pcBtnAddContato");
    if (addContato && !addContato.dataset.pcBound) {
      addContato.dataset.pcBound = "1";
      addContato.addEventListener("click", function () {
        _contatos.push({ id: uid(), nome: "", principal: false });
        const list = document.getElementById("pcContatosList");
        if (list) list.insertAdjacentHTML("beforeend", renderContatoRow(_contatos[_contatos.length - 1], _contatos.length - 1, false));
      });
    }

    const addDoc = document.getElementById("pcBtnAddDoc");
    if (addDoc && !addDoc.dataset.pcBound) {
      addDoc.dataset.pcBound = "1";
      addDoc.addEventListener("click", function () {
        _documentos.push({
          id: uid(),
          nome: "",
          tipo: "OUTROS",
          data: global.datasBr ? global.datasBr.formatDate(new Date()) : new Date().toLocaleDateString("pt-BR", { timeZone: "America/Recife" }),
        });
        const list = document.getElementById("pcDocumentosList");
        if (list) list.insertAdjacentHTML("beforeend", renderDocRow(_documentos[_documentos.length - 1], _documentos.length - 1, false));
      });
    }

    document.querySelectorAll("[data-pc-remove-contato]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const idx = Number(btn.getAttribute("data-pc-remove-contato"));
        _contatos.splice(idx, 1);
        const panel = document.querySelector('[data-pc-panel="contatos"]');
        if (panel) panel.innerHTML = renderContatosTab(false);
        bindModalEvents(ctx);
      });
    });

    document.querySelectorAll("[data-pc-remove-doc]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const idx = Number(btn.getAttribute("data-pc-remove-doc"));
        _documentos.splice(idx, 1);
        const panel = document.querySelector('[data-pc-panel="documentos"]');
        if (panel) panel.innerHTML = renderDocumentosTab(false);
        bindModalEvents(ctx);
      });
    });

    if (form && !form.dataset.pcSubmitBound) {
      form.dataset.pcSubmitBound = "1";
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (_modalReadonly) return;
        const submitter = e.submitter;
        if (submitter && (submitter.id === "pcMgrSave" || submitter.closest("#pcManagerModal"))) return;
        partnersCadastroSubmit();
      });
    }

    if (form && !form.dataset.pcMgrClickBound) {
      form.dataset.pcMgrClickBound = "1";
      form.addEventListener("click", async function (e) {
        const add = e.target.closest("[data-pc-mgr-add]");
        if (add) {
          fillPartnerManagerForm(add.getAttribute("data-pc-mgr-add"), null);
          return;
        }
        const edit = e.target.closest("[data-pc-mgr-edit]");
        const tog = e.target.closest("[data-pc-mgr-toggle]");
        const del = e.target.closest("[data-pc-mgr-del]");
        const mgrSvc = global.partnerManagersService;
        const list = (global.__ampliState && global.__ampliState.partnerManagers) || [];
        if (edit && mgrSvc) {
          const m = mgrSvc.listForParent(list, { partner_id: editingPartnerId }).find(function (x) {
            return String(x.id) === String(edit.getAttribute("data-pc-mgr-edit"));
          });
          if (m) fillPartnerManagerForm(m.kind, m);
          return;
        }
        if (tog && typeof global.togglePartnerManager === "function") {
          await global.togglePartnerManager(tog.getAttribute("data-pc-mgr-toggle"));
          refreshManagerPanels();
          return;
        }
        if (del && typeof global.deletePartnerManager === "function") {
          await global.deletePartnerManager(del.getAttribute("data-pc-mgr-del"));
          refreshManagerPanels();
          refreshTable(ctx);
        }
      });
      form.addEventListener("input", function (e) {
        if (e.target && e.target.getAttribute("data-pc-mgr-search")) refreshManagerPanels();
      });
    }

    bindPartnerManagerForm();

    const closeBtn = document.getElementById("closePartnerModal");
    const cancelBtn = document.getElementById("cancelPartnerForm");
    if (closeBtn && !closeBtn.dataset.pcBound) {
      closeBtn.dataset.pcBound = "1";
      closeBtn.addEventListener("click", closeModal);
    }
    if (cancelBtn && !cancelBtn.dataset.pcBound) {
      cancelBtn.dataset.pcBound = "1";
      cancelBtn.addEventListener("click", closeModal);
    }
  }

  function bindRootEvents(root, ctx) {
    const novo = document.getElementById("pcBtnNovo");
    if (novo && !novo.dataset.pcBound) {
      novo.dataset.pcBound = "1";
      novo.addEventListener("click", function () {
        partnersCadastroOpenCreate();
      });
    }

    root.querySelectorAll("[data-pc-action]").forEach(function (btn) {
      if (btn.dataset.pcActionBound) return;
      btn.dataset.pcActionBound = "1";
      btn.addEventListener("click", function () {
        const action = btn.getAttribute("data-pc-action");
        const id = btn.getAttribute("data-id");
        const getFn = global.GetPartner || (svc() && svc().GetPartner);
        const partner = getFn ? getFn(_lastState, id) : null;
        if (!partner) return;
        if (action === "detalhes") {
          openPartnerPage(partner);
        } else if (action === "editar") {
          partnersCadastroOpenEdit(partner);
        } else if (action === "toggle") {
          togglePartnerStatus(partner, ctx);
        } else if (action === "apagar") {
          deletePartner(id, ctx);
        }
      });
    });

    if (!root.dataset.pcPageNav) {
      root.dataset.pcPageNav = "1";
      root.addEventListener("click", function (e) {
        if (e.target.closest("button, a, input, select, textarea, label")) return;
        const tr = e.target.closest("tr[data-partner-id]");
        if (!tr || !root.contains(tr)) return;
        openPartnerPageById(tr.getAttribute("data-partner-id"));
      });
    }

    const filterBar = document.getElementById("pcFilterBar");
    if (filterBar && !filterBar.dataset.pcBound) {
      filterBar.dataset.pcBound = "1";
      filterBar.addEventListener("change", function () {
        refreshTable(ctx);
      });
      filterBar.addEventListener("input", function (e) {
        if (e.target && e.target.id === "pcFilterSearch") refreshTable(ctx);
      });
    }
  }

  function bindGlobalOnce() {
    if (_bound) return;
    _bound = true;
    document.addEventListener("submit", function (e) {
      if (e.target && e.target.id === "pcManagerForm") submitPartnerManagerForm(e);
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        const mgr = document.getElementById("pcManagerModal");
        if (mgr && !mgr.classList.contains("hidden")) {
          closePartnerManagerModal();
          return;
        }
        const modal = document.getElementById("partnerModal");
        if (modal && !modal.classList.contains("hidden")) closeModal();
      }
    });
  }

  function roField(label, value, full) {
    const text = String(value != null ? value : "").trim();
    return (
      '<div class="' +
      (full ? "full" : "") +
      '"><label>' +
      escapeHtmlDefault(label) +
      '</label><div class="pc-ro">' +
      escapeHtmlDefault(text || "—") +
      "</div></div>"
    );
  }

  function formatHistoryWhen(row) {
    if (row.data || row.hora) return [row.data, row.hora].filter(Boolean).join(" ") || "—";
    const at = String(row.at || "");
    if (!at) return "—";
    const d = new Date(at);
    if (Number.isNaN(d.getTime())) return at;
    if (global.datasBr) return global.datasBr.formatDateTime(d);
    return d.toLocaleString("pt-BR", { timeZone: "America/Recife", hour12: false });
  }

  function seeFinanceNow(options) {
    if (options && typeof options.seeFinance === "boolean") return options.seeFinance;
    return !global.isGestorPista && !global.isVisualizador;
  }

  function pageState(options) {
    const live = global.__ampliState || {};
    if (options && options.state) {
      return {
        partners: options.state.partners || [],
        vehicles: options.state.vehicles || [],
        receivables: options.state.receivables || [],
        cash: options.state.cash || live.cash || [],
      };
    }
    if (live.vehicles || live.receivables || live.cash) {
      return {
        partners: live.partners || (_lastState && _lastState.partners) || [],
        vehicles: live.vehicles || (_lastState && _lastState.vehicles) || [],
        receivables: live.receivables || (_lastState && _lastState.receivables) || [],
        cash: live.cash || (_lastState && _lastState.cash) || [],
      };
    }
    return _lastState || { partners: [], vehicles: [], receivables: [], cash: [] };
  }

  function partnerCategoryOf(partner) {
    const fn = svc() && svc().partnerCategoryOfTipo;
    return fn ? fn(partner && partner.tipo) : "localizadores";
  }

  function categoryHasCarteiraFor(partner) {
    const tabs = (svc() && svc().PARTNER_CATEGORY_TABS) || {};
    const meta = tabs[partnerCategoryOf(partner)] || {};
    return meta.hasCarteiraManagers !== false;
  }

  function extraPerfilFields(tipo) {
    const code = (svc() && svc().normalizePartnerTipo ? svc().normalizePartnerTipo(tipo) : tipo) || "";
    if (code === "EMPRESA_REBOQUE") return [{ key: "responsavel", label: "Nome do responsável" }];
    if (code === "REBOQUEIRO_AUTONOMO") {
      return [
        { key: "tipo_pessoa", label: "Tipo de prestador" },
        { key: "nome_empresarial", label: "Nome empresarial" },
        { key: "cpf", label: "CPF" },
      ];
    }
    return [];
  }

  function perfilDisplay(key, value) {
    if (key === "tipo_pessoa") {
      const v = String(value || "").toUpperCase();
      if (v === "PJ") return "Pessoa jurídica";
      if (v === "PF") return "Pessoa física";
    }
    return value;
  }

  function renderSpecificFields(partner) {
    const tipo = partner.tipo;
    const fieldsFn = svc() && svc().fieldsForTipo;
    const all = fieldsFn ? fieldsFn(tipo) : [];
    const tipoFields = all.filter(function (f) {
      return f.group === "tipo";
    });
    const extra = extraPerfilFields(tipo).filter(function (f) {
      return !tipoFields.some(function (x) {
        return x.key === f.key;
      });
    });
    const perfil = partner.perfil || {};
    const chunks = tipoFields.concat(extra).map(function (f) {
      return roField(f.label, perfilDisplay(f.key, perfil[f.key]), f.span === "full");
    });
    if (!chunks.length) return "";
    return (
      '<section class="section-card"><h3 style="margin:0 0 12px">Informações específicas</h3><div class="form-grid">' +
      chunks.join("") +
      "</div></section>"
    );
  }

  function renderContactsBlock(partner) {
    const list = partner.contatos || [];
    if (!list.length) return "";
    const rows = list
      .map(function (c) {
        return (
          "<tr><td data-label=\"Nome\">" +
          escapeHtmlDefault(c.nome || "—") +
          "</td><td data-label=\"Cargo\">" +
          escapeHtmlDefault(c.cargo || "—") +
          "</td><td data-label=\"Telefone\">" +
          escapeHtmlDefault(c.telefone || "—") +
          "</td><td data-label=\"WhatsApp\">" +
          escapeHtmlDefault(c.whatsapp || "—") +
          "</td><td data-label=\"E-mail\">" +
          escapeHtmlDefault(c.email || "—") +
          "</td><td data-label=\"Principal\">" +
          (c.principal ? "Sim" : "—") +
          "</td></tr>"
        );
      })
      .join("");
    return (
      '<section class="section-card"><h3 style="margin:0 0 12px">Contatos</h3><div class="table-wrap"><table class="table stacked"><thead><tr><th>Nome</th><th>Cargo</th><th>Telefone</th><th>WhatsApp</th><th>E-mail</th><th>Principal</th></tr></thead><tbody>' +
      rows +
      "</tbody></table></div></section>"
    );
  }

  function renderDocsBlock(partner) {
    const list = partner.documentos || [];
    if (!list.length) return "";
    const rows = list
      .map(function (d) {
        const nome = escapeHtmlDefault(d.nome || "Documento");
        const cell = d.url
          ? '<a href="' + escapeHtmlDefault(d.url) + '" target="_blank" rel="noopener">' + nome + "</a>"
          : nome;
        return "<tr><td data-label=\"Nome\">" + cell + "</td><td data-label=\"Tipo\">" + escapeHtmlDefault(d.tipo || "—") + "</td></tr>";
      })
      .join("");
    return (
      '<section class="section-card"><h3 style="margin:0 0 12px">Documentos</h3><div class="table-wrap"><table class="table stacked"><thead><tr><th>Nome</th><th>Tipo</th></tr></thead><tbody>' +
      rows +
      "</tbody></table></div></section>"
    );
  }

  function renderBankBlock(banking, seeFinance) {
    if (!seeFinance || !banking) return "";
    const fields = [
      ["Inscrição estadual", banking.inscricao_estadual],
      ["Banco", banking.banco],
      ["Agência", banking.agencia],
      ["Conta", banking.conta],
      ["Tipo de conta", banking.tipo_conta],
      ["Chave PIX", banking.chave_pix],
    ];
    return (
      '<section class="section-card"><h3 style="margin:0 0 12px">Dados para pagamento</h3><div class="form-grid">' +
      fields.map(function (f) {
        return roField(f[0], f[1]);
      }).join("") +
      "</div></section>"
    );
  }

  function renderMiniTable(title, heads, rows, empty) {
    const body = rows.length
      ? rows.join("")
      : '<tr><td colspan="' + heads.length + '" class="notice" style="text-align:center;padding:16px">' + escapeHtmlDefault(empty) + "</td></tr>";
    return (
      '<section class="section-card"><h3 style="margin:0 0 12px">' +
      escapeHtmlDefault(title) +
      '</h3><div class="table-wrap"><table class="table stacked"><thead><tr>' +
      heads.map(function (h) {
        return "<th>" + escapeHtmlDefault(h) + "</th>";
      }).join("") +
      "</tr></thead><tbody>" +
      body +
      "</tbody></table></div></section>"
    );
  }

  function renderReboqueBlocks(options) {
    const kind = options && options.kind;
    const trucks = (options && options.trucks) || [];
    const drivers = (options && options.drivers) || [];
    let html = "";
    if (options && (options.kind === "EMPRESA" || options.kind === "AUTONOMO" || trucks.length)) {
      html += renderMiniTable(
        "Caminhões",
        ["Placa", "Modelo", "Situação"],
        trucks.map(function (t) {
          return (
            "<tr><td data-label=\"Placa\">" +
            escapeHtmlDefault(t.placa || "—") +
            "</td><td data-label=\"Modelo\">" +
            escapeHtmlDefault(t.modelo || t.tipo_equipamento || "—") +
            "</td><td data-label=\"Situação\">" +
            escapeHtmlDefault(t.status || "—") +
            "</td></tr>"
          );
        }),
        "Nenhum caminhão vinculado."
      );
    }
    if (kind === "EMPRESA") {
      html += renderMiniTable(
        "Motoristas",
        ["Nome", "CPF", "Situação"],
        drivers.map(function (d) {
          return (
            "<tr><td data-label=\"Nome\">" +
            escapeHtmlDefault(d.nome || "—") +
            "</td><td data-label=\"CPF\">" +
            escapeHtmlDefault(d.cpf || "—") +
            "</td><td data-label=\"Situação\">" +
            escapeHtmlDefault(d.status || "—") +
            "</td></tr>"
          );
        }),
        "Nenhum motorista vinculado."
      );
    }
    return html;
  }

  function historyRowsFor(partner, options) {
    const build = (svc() && svc().buildPartnerHistory) || global.buildPartnerHistory;
    if (!build) return { vehicles: [], rows: [] };
    const state = pageState(options);
    const q = String(_pageHistSearch || "").trim().toLowerCase();
    const built = build(partner, {
      vehicles: state.vehicles || [],
      receivables: state.receivables || [],
      towServices: (options && options.towServices) || [],
      seeFinance: seeFinanceNow(options),
    });
    if (!q) return built;
    built.rows = (built.rows || []).filter(function (r) {
      const hay = [r.tipo, r.veiculo, r.placa, r.detalhe, r.responsavel, r.data, r.hora].join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    return built;
  }

  function renderHistoryBlock(partner, options) {
    const built = historyRowsFor(partner, options);
    const vehicles = built.vehicles || [];
    const noPatio = vehicles.filter(function (v) {
      return String(v.status || "").toUpperCase() !== "REMOVIDO" && !v.data_saida;
    }).length;
    const baixados = vehicles.filter(function (v) {
      return String(v.status || "").toUpperCase() === "REMOVIDO" || !!v.data_saida;
    }).length;
    const remocoes = ((options && options.towServices) || []).filter(function (s) {
      return String(s.partner_id || "") === String(partner.id || "");
    }).length;
    const rows = built.rows || [];
    const summary = vehicles.length
      ? "Veículos vinculados: " + vehicles.length + " · No pátio: " + noPatio + " · Com saída: " + baixados
      : remocoes
        ? "Remoções vinculadas: " + remocoes
        : rows.length
          ? "Sem veículos vinculados. Há alterações cadastrais deste parceiro."
          : "Nenhum registro vinculado a este parceiro.";
    const body = rows.length
      ? rows
          .map(function (r) {
            return (
              "<tr><td data-label=\"Data\">" +
              escapeHtmlDefault(formatHistoryWhen(r)) +
              "</td><td data-label=\"Tipo\">" +
              escapeHtmlDefault(r.tipo || "—") +
              "</td><td data-label=\"Veículo\">" +
              escapeHtmlDefault(r.veiculo || "—") +
              "</td><td data-label=\"Placa\">" +
              escapeHtmlDefault(r.placa || "—") +
              "</td><td data-label=\"Detalhe\">" +
              escapeHtmlDefault(r.detalhe || "—") +
              "</td><td data-label=\"Responsável\">" +
              escapeHtmlDefault(r.responsavel || "—") +
              "</td></tr>"
            );
          })
          .join("")
      : '<tr><td colspan="6" class="notice" style="text-align:center;padding:16px">Nenhum registro vinculado a este parceiro.</td></tr>';
    return (
      '<section class="section-card"><h3 style="margin:0 0 8px">Histórico</h3><p class="notice" style="margin:0 0 10px">' +
      escapeHtmlDefault(summary) +
      '</p><label style="display:block;margin:0 0 10px">Pesquisar no histórico<input type="search" id="pcPageHistSearch" value="' +
      escapeHtmlDefault(_pageHistSearch) +
      '" placeholder="Placa, veículo, tipo…" /></label><div class="table-wrap"><table class="table stacked"><thead><tr><th>Data</th><th>Tipo</th><th>Veículo</th><th>Placa</th><th>Detalhe</th><th>Responsável</th></tr></thead><tbody>' +
      body +
      "</tbody></table></div></section>"
    );
  }

  function dinheiroCaderneta(valor) {
    const fmt = _lastCtx && _lastCtx.formatCurrency;
    if (typeof fmt === "function") return fmt(valor);
    return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function diaCaderneta(valor) {
    if (!valor) return "";
    const bruto = String(valor);
    if (/^\d{4}-\d{2}-\d{2}$/.test(bruto)) return bruto;
    const data = new Date(valor);
    if (!Number.isNaN(data.getTime())) {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(data);
    }
    const dia = bruto.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : "";
  }

  function dataCaderneta(valor) {
    const dia = diaCaderneta(valor);
    if (!dia) return "—";
    const p = dia.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  function mesAtualCaderneta() {
    return diaCaderneta(new Date()).slice(0, 7);
  }

  function mesCadernetaAtual() {
    if (!/^\d{4}-\d{2}$/.test(_cadernetaMes)) _cadernetaMes = mesAtualCaderneta();
    return _cadernetaMes;
  }

  function rotuloMesCaderneta(ym) {
    const nomes = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const mes = Number(String(ym || "").slice(5, 7));
    return (nomes[mes - 1] || ym) + " de " + String(ym || "").slice(0, 4);
  }

  function rppIdDoVeiculo(vehicle) {
    if (!vehicle) return "";
    return String(vehicle.responsavel_financeiro_id || vehicle.localizador_id || "").trim();
  }

  function dataCobrancaCaderneta(receivable, vehicle) {
    return (
      diaCaderneta(vehicle && vehicle.data_saida) ||
      diaCaderneta(receivable && receivable.period_end) ||
      diaCaderneta(receivable && receivable.data_lancamento) ||
      diaCaderneta(receivable && receivable.created_at)
    );
  }

  function saldoCaderneta(receivable, api) {
    if (api) return api.saldo(receivable);
    return Math.max(0, Number(receivable && receivable.valor || 0) - Number(receivable && receivable.valor_recebido || 0));
  }

  function recebidoCaderneta(receivable, api) {
    if (api) return api.valorRecebido(receivable);
    return Number(receivable && receivable.valor_recebido || 0);
  }

  function faturadoCaderneta(receivable, api) {
    if (api) return api.valorFaturado(receivable);
    return Number(receivable && receivable.valor || 0);
  }

  function cobrancasDoParceiro(partner, stateLike) {
    const vehicles = (stateLike && stateLike.vehicles) || [];
    const receivables = (stateLike && stateLike.receivables) || [];
    const byId = {};
    vehicles.forEach(function (v) {
      if (v && v.id) byId[String(v.id)] = v;
    });
    const nome = String((partner && partner.nome) || "").trim().toLowerCase();
    return receivables.filter(function (r) {
      if (!r || r.cancelado) return false;
      const vehicle = r.vehicle_id ? byId[String(r.vehicle_id)] : null;
      const rppId = rppIdDoVeiculo(vehicle);
      if (rppId) return rppId === String(partner.id);
      const gravado = String((vehicle && vehicle.responsavel_financeiro_nome) || r.responsavel_pagamento || "")
        .replace(/^\[\[finmeta:[\s\S]*?\]\]/, "")
        .trim()
        .toLowerCase();
      return !!(nome && gravado && gravado === nome);
    });
  }

  function movimentoCaixaCaderneta(mov) {
    if (!mov) return false;
    if (mov.excluir_do_saldo === true || mov.aprovado_caixa === false) return false;
    if (!(Number(mov.valor || 0) > 0)) return false;
    const tipo = String(mov.tipo_conta || "").toUpperCase();
    if (tipo !== "RECEBER" && tipo !== "ENTRADA") return false;
    if (mov.transferencia_id || mov.estorno_de || mov.estornado) return false;
    return true;
  }

  function pagamentosDoParceiro(cobrancas, stateLike, api) {
    const porId = {};
    (cobrancas || []).forEach(function (r) {
      if (r && r.id) porId[String(r.id)] = r;
    });
    const caixaPorCobranca = {};
    const pagamentos = [];
    ((stateLike && stateLike.cash) || []).forEach(function (mov) {
      if (!movimentoCaixaCaderneta(mov)) return;
      let rec = mov.conta_id ? porId[String(mov.conta_id)] : null;
      if (!rec) {
        const desc = String(mov.descricao || "");
        Object.keys(porId).some(function (id) {
          if (id && desc.indexOf(id) >= 0) {
            rec = porId[id];
            return true;
          }
          return false;
        });
      }
      if (!rec) return;
      const chave = String(rec.id);
      caixaPorCobranca[chave] = (caixaPorCobranca[chave] || 0) + Number(mov.valor || 0);
      pagamentos.push({
        data: diaCaderneta(mov.data_movimento),
        valor: Number(mov.valor || 0),
        receivable: rec,
        origem: "caixa",
      });
    });
    (cobrancas || []).forEach(function (r) {
      const recebido = recebidoCaderneta(r, api);
      const noCaixa = caixaPorCobranca[String(r.id)] || 0;
      const resto = Math.round((recebido - noCaixa) * 100) / 100;
      if (!(resto > 0.009)) return;
      const meta = api && typeof api.metaDe === "function" ? api.metaDe(r) : {};
      pagamentos.push({
        data: diaCaderneta(meta.data_pagamento || r.data_recebimento || r.pago_em || r.updated_at || r.created_at),
        valor: resto,
        receivable: r,
        origem: "receber",
      });
    });
    return pagamentos;
  }

  function anosCaderneta(cobrancas, pagamentos, byId) {
    const anos = {};
    const atual = Number(mesAtualCaderneta().slice(0, 4));
    for (let ano = atual - 5; ano <= atual + 1; ano += 1) anos[String(ano)] = true;
    (cobrancas || []).forEach(function (r) {
      const dia = dataCobrancaCaderneta(r, byId[String(r.vehicle_id)]);
      if (dia) anos[dia.slice(0, 4)] = true;
    });
    (pagamentos || []).forEach(function (p) {
      if (p.data) anos[p.data.slice(0, 4)] = true;
    });
    return Object.keys(anos).sort();
  }

  function montarCaderneta(partner, options) {
    const api = global.cadernetaSituacao;
    const stateLike = pageState(options);
    const vehicles = stateLike.vehicles || [];
    const byId = {};
    vehicles.forEach(function (v) {
      if (v && v.id) byId[String(v.id)] = v;
    });
    const cobrancas = cobrancasDoParceiro(partner, stateLike);
    const pagamentos = pagamentosDoParceiro(cobrancas, stateLike, api);
    const mes = mesCadernetaAtual();
    let saldoGeral = 0;
    let totalMensal = 0;
    let abertoMes = 0;
    let recebidoMes = 0;
    const pendentes = [];
    cobrancas.forEach(function (r) {
      const saldo = saldoCaderneta(r, api);
      saldoGeral += saldo;
      const dia = dataCobrancaCaderneta(r, byId[String(r.vehicle_id)]);
      if (!dia || dia.slice(0, 7) !== mes) return;
      totalMensal += faturadoCaderneta(r, api);
      if (saldo > 0.009) {
        abertoMes += saldo;
        pendentes.push(r);
      }
    });
    const pagosMes = pagamentos.filter(function (p) {
      return p.data && p.data.slice(0, 7) === mes;
    });
    pagosMes.forEach(function (p) {
      recebidoMes += Number(p.valor || 0);
    });
    pendentes.sort(function (a, b) {
      return String(dataCobrancaCaderneta(b, byId[String(b.vehicle_id)])).localeCompare(String(dataCobrancaCaderneta(a, byId[String(a.vehicle_id)])));
    });
    pagosMes.sort(function (a, b) {
      return String(b.data).localeCompare(String(a.data));
    });
    return {
      api: api,
      byId: byId,
      mes: mes,
      anos: anosCaderneta(cobrancas, pagamentos, byId),
      pendentes: pendentes,
      pagosMes: pagosMes,
      saldoGeral: Math.round(saldoGeral * 100) / 100,
      totalMensal: Math.round(totalMensal * 100) / 100,
      abertoMes: Math.round(abertoMes * 100) / 100,
      recebidoMes: Math.round(recebidoMes * 100) / 100,
    };
  }

  function linhaVeiculoCaderneta(vehicle) {
    const placa = (vehicle && vehicle.placa) || "—";
    if (!vehicle) return escapeHtmlDefault(placa);
    return '<button type="button" class="secondary" data-pc-caderneta-veiculo="' + escapeHtmlDefault(vehicle.id) + '">' + escapeHtmlDefault(placa) + "</button>";
  }

  function textoCaderneta(partner, dados) {
    const linhas = [
      "Caderneta — " + (partner.nome || "RPP"),
      "RPP: " + (partner.nome || "—"),
      "Período: " + rotuloMesCaderneta(dados.mes),
      "Saldo geral em aberto: " + dinheiroCaderneta(dados.saldoGeral),
      "Total mensal: " + dinheiroCaderneta(dados.totalMensal),
      "Em aberto no mês: " + dinheiroCaderneta(dados.abertoMes),
      "Recebido no mês: " + dinheiroCaderneta(dados.recebidoMes),
      "",
      "Cobranças pendentes",
    ];
    if (!dados.pendentes.length) linhas.push("Nenhuma cobrança pendente neste mês.");
    dados.pendentes.forEach(function (r) {
      const v = dados.byId[String(r.vehicle_id)] || null;
      linhas.push(
        dataCaderneta(dataCobrancaCaderneta(r, v)) +
          " · " +
          ((v && v.placa) || "—") +
          " · " +
          dinheiroCaderneta(saldoCaderneta(r, dados.api)) +
          " · " +
          (dados.api ? dados.api.situacao(r) : "Em aberto")
      );
    });
    linhas.push("", "Pagamentos realizados");
    if (!dados.pagosMes.length) linhas.push("Nenhum pagamento neste mês.");
    dados.pagosMes.forEach(function (p) {
      const v = p.receivable ? dados.byId[String(p.receivable.vehicle_id)] : null;
      linhas.push(dataCaderneta(p.data) + " · " + ((v && v.placa) || "—") + " · " + dinheiroCaderneta(p.valor));
    });
    return linhas.join("\n");
  }

  function renderCadernetaParceiro(partner, options) {
    if (!seeFinanceNow(options)) return "";
    const dados = montarCaderneta(partner, options);
    _cadernetaTexto = textoCaderneta(partner, dados);
    const nomes = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const mesNum = dados.mes.slice(5, 7);
    const ano = dados.mes.slice(0, 4);
    const pendentes = dados.pendentes
      .map(function (r) {
        const v = dados.byId[String(r.vehicle_id)] || null;
        const modelo = v ? [v.marca, v.modelo].filter(Boolean).join(" ") : "";
        const saldo = saldoCaderneta(r, dados.api);
        return (
          "<tr><td data-label=\"Data da saída\">" +
          escapeHtmlDefault(dataCaderneta(dataCobrancaCaderneta(r, v))) +
          "</td><td data-label=\"Placa\">" +
          linhaVeiculoCaderneta(v) +
          "</td><td data-label=\"Veículo\">" +
          escapeHtmlDefault(modelo || "—") +
          "</td><td data-label=\"Valor\">" +
          escapeHtmlDefault(dinheiroCaderneta(faturadoCaderneta(r, dados.api))) +
          "</td><td data-label=\"Saldo\">" +
          escapeHtmlDefault(dinheiroCaderneta(saldo)) +
          "</td><td data-label=\"Situação\">" +
          escapeHtmlDefault(dados.api ? dados.api.situacao(r) : "Em aberto") +
          "</td></tr>"
        );
      })
      .join("");
    const pagos = dados.pagosMes
      .map(function (p) {
        const v = p.receivable ? dados.byId[String(p.receivable.vehicle_id)] : null;
        const modelo = v ? [v.marca, v.modelo].filter(Boolean).join(" ") : "";
        return (
          "<tr><td data-label=\"Data do pagamento\">" +
          escapeHtmlDefault(dataCaderneta(p.data)) +
          "</td><td data-label=\"Placa\">" +
          linhaVeiculoCaderneta(v) +
          "</td><td data-label=\"Veículo\">" +
          escapeHtmlDefault(modelo || "—") +
          "</td><td data-label=\"Valor\">" +
          escapeHtmlDefault(dinheiroCaderneta(p.valor)) +
          "</td></tr>"
        );
      })
      .join("");
    return (
      '<section class="section-card" id="pcPageCaderneta">' +
      "<h3 style=\"margin:0 0 8px\">Caderneta</h3>" +
      '<p class="notice" style="margin:0 0 12px">RPP: ' +
      escapeHtmlDefault(partner.nome || "—") +
      ". Somente os registros financeiros deste RPP. A tela acompanha Contas a receber e o Caixa.</p>" +
      '<div class="pc-caderneta-acoes">' +
      '<button type="button" data-pc-caderneta="imprimir">Imprimir</button>' +
      '<button type="button" class="secondary" data-pc-caderneta="compartilhar">Compartilhar</button>' +
      "</div>" +
      '<div class="pc-caderneta-nav">' +
      '<button type="button" class="secondary" data-pc-caderneta-mes="-1" aria-label="Mês anterior">‹</button>' +
      '<select data-pc-caderneta-mes-sel aria-label="Mês">' +
      nomes
        .map(function (nome, i) {
          const valor = String(i + 1).padStart(2, "0");
          return '<option value="' + valor + '"' + (valor === mesNum ? " selected" : "") + ">" + nome + "</option>";
        })
        .join("") +
      "</select>" +
      '<select data-pc-caderneta-ano aria-label="Ano">' +
      dados.anos
        .map(function (item) {
          return '<option value="' + escapeHtmlDefault(item) + '"' + (item === ano ? " selected" : "") + ">" + escapeHtmlDefault(item) + "</option>";
        })
        .join("") +
      "</select>" +
      '<button type="button" class="secondary" data-pc-caderneta-mes="1" aria-label="Próximo mês">›</button>' +
      "<strong>" +
      escapeHtmlDefault(rotuloMesCaderneta(dados.mes)) +
      "</strong></div>" +
      '<div class="pc-caderneta-kpis">' +
      '<div class="pc-caderneta-kpi"><span>Saldo geral em aberto</span><strong>' +
      escapeHtmlDefault(dinheiroCaderneta(dados.saldoGeral)) +
      "</strong></div>" +
      '<div class="pc-caderneta-kpi"><span>Total mensal</span><strong>' +
      escapeHtmlDefault(dinheiroCaderneta(dados.totalMensal)) +
      "</strong></div>" +
      '<div class="pc-caderneta-kpi"><span>Em aberto no mês</span><strong>' +
      escapeHtmlDefault(dinheiroCaderneta(dados.abertoMes)) +
      "</strong></div>" +
      '<div class="pc-caderneta-kpi"><span>Recebido no mês</span><strong>' +
      escapeHtmlDefault(dinheiroCaderneta(dados.recebidoMes)) +
      "</strong></div></div>" +
      "<h4 style=\"margin:16px 0 8px\">Cobranças pendentes</h4>" +
      '<div class="table-wrap" style="overflow:auto"><table class="pc-caderneta-table"><thead><tr>' +
      "<th>Data da saída</th><th>Placa</th><th>Veículo</th><th>Valor</th><th>Saldo</th><th>Situação</th>" +
      "</tr></thead><tbody>" +
      (pendentes || '<tr><td colspan="6">Nenhuma cobrança pendente neste mês.</td></tr>') +
      "</tbody></table></div>" +
      "<h4 style=\"margin:16px 0 8px\">Pagamentos realizados</h4>" +
      '<div class="table-wrap" style="overflow:auto"><table class="pc-caderneta-table"><thead><tr>' +
      "<th>Data do pagamento</th><th>Placa</th><th>Veículo</th><th>Valor</th>" +
      "</tr></thead><tbody>" +
      (pagos || '<tr><td colspan="4">Nenhum pagamento neste mês.</td></tr>') +
      "</tbody></table></div></section>"
    );
  }

  function redesenharPaginaParceiro() {
    const partner = currentPagePartner();
    if (!partner || !_pagePartnerId) return;
    const mount = (_pageOptions && _pageOptions.mount) || document.getElementById("partnerCadastroRoot");
    if (!mount) return;
    const page = mount.querySelector("#pcPartnerPage");
    if (!page) return;
    page.innerHTML = renderPartnerPageHtml(partner, _pageOptions || {});
  }

  function imprimirCaderneta() {
    document.body.classList.add("pc-print-caderneta");
    const limpar = function () {
      document.body.classList.remove("pc-print-caderneta");
      global.removeEventListener("afterprint", limpar);
    };
    global.addEventListener("afterprint", limpar);
    global.print();
  }

  function compartilharCaderneta() {
    const texto = _cadernetaTexto || "";
    if (!texto) return;
    if (global.navigator && typeof global.navigator.share === "function") {
      global.navigator.share({ title: "Caderneta", text: texto }).catch(function () {});
      return;
    }
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === "function") {
      global.navigator.clipboard.writeText(texto).then(
        function () {
          alert("Caderneta copiada. Você já pode compartilhar o texto.");
        },
        function () {
          alert(texto);
        }
      );
      return;
    }
    alert(texto);
  }

  function renderPartnerPageHtml(partner, options) {
    options = options || {};
    const normFn = global.normalizePartnerRecord || (svc() && svc().normalizePartnerRecord);
    const p = normFn ? normFn(partner || {}) : partner || {};
    const labelFn = global.partnerTipoLabel || (svc() && svc().partnerTipoLabel);
    const tipoLabel = labelFn ? labelFn(p.tipo) : p.tipo || "Parceiro";
    const cat = partnerCategoryOf(p);
    const tabs = (svc() && svc().PARTNER_CATEGORY_TABS) || {};
    const catLabel = (tabs[cat] && tabs[cat].label) || tipoLabel;
    const st = String(p.status || "ATIVO").toUpperCase() === "INATIVO" ? "Inativo" : "Ativo";
    const stClass = st === "Inativo" ? "pc-status-inativo" : "pc-status-ativo";
    const manage = canManagePartners() && !(options && options.readOnly);
    const editBtn = manage ? '<button type="button" data-pc-page="editar">Editar</button>' : "";
    const common = ((svc() && svc().COMMON_FIELDS) || []).filter(function (f) {
      return f.key !== "tipo";
    });
    const dados = common
      .map(function (f) {
        const raw = f.key === "status" ? st : p[f.key];
        return roField(f.label, raw, f.span === "full");
      })
      .join("");
    const carteira = categoryHasCarteiraFor(p)
      ? '<section class="section-card" id="pcPageMgrCarteira">' +
        renderManagersKind("CARTEIRA", "Setor de Retomados — Gestores de Carteira", "+ Adicionar Gestor de Carteira", pageManagerOpts()) +
        "</section>"
      : "";
    const mostraCaderneta = seeFinanceNow(options);
    if (!mostraCaderneta) _pageTab = "dados";
    if (_pageTab !== "caderneta") _pageTab = "dados";
    const pageTabs = mostraCaderneta
      ? '<div class="pc-page-tabs" role="tablist">' +
        '<button type="button" class="pc-page-tab' +
        (_pageTab === "dados" ? " active" : "") +
        '" data-pc-page-tab="dados" role="tab">Dados cadastrais</button>' +
        '<button type="button" class="pc-page-tab' +
        (_pageTab === "caderneta" ? " active" : "") +
        '" data-pc-page-tab="caderneta" role="tab">Caderneta</button>' +
        "</div>"
      : "";
    const painelDados =
      '<div class="pc-page-panel" data-pc-page-panel="dados"' +
      (_pageTab === "dados" ? "" : ' hidden') +
      ">" +
      '<section class="section-card"><h3 style="margin:0 0 12px">Dados cadastrais</h3><div class="form-grid">' +
      dados +
      "</div></section>" +
      renderSpecificFields(p) +
      renderContactsBlock(p) +
      renderDocsBlock(p) +
      renderBankBlock(options.banking, seeFinanceNow(options)) +
      renderReboqueBlocks(options) +
      carteira +
      '<section class="section-card" id="pcPageMgrCobranca">' +
      renderManagersKind("COBRANCA", "Financeiro — Gestores de Cobrança", "+ Adicionar Gestor de Cobrança", pageManagerOpts()) +
      "</section>" +
      renderHistoryBlock(p, options) +
      "</div>";
    const painelCaderneta = mostraCaderneta
      ? '<div class="pc-page-panel" data-pc-page-panel="caderneta"' + (_pageTab === "caderneta" ? "" : " hidden") + ">" + renderCadernetaParceiro(p, options) + "</div>"
      : "";
    return (
      '<div class="pc-partner-page">' +
      '<div class="pc-page-head"><div><h2>' +
      escapeHtmlDefault(p.nome || "Parceiro") +
      '</h2><p class="notice" style="margin:6px 0 0">' +
      escapeHtmlDefault(catLabel) +
      " · " +
      escapeHtmlDefault(tipoLabel) +
      ' · <span class="' +
      stClass +
      '">' +
      escapeHtmlDefault(st) +
      "</span></p></div><div class=\"actions\">" +
      '<button type="button" class="secondary" data-pc-page="voltar">Voltar</button>' +
      editBtn +
      "</div></div>" +
      pageTabs +
      painelDados +
      painelCaderneta +
      "</div>"
    );
  }

  function bindPartnerPage(host) {
    if (!host || host.dataset.pcPageBound) return;
    host.dataset.pcPageBound = "1";
    host.addEventListener("click", async function (e) {
      const back = e.target.closest("[data-pc-page='voltar']");
      if (back) {
        const backFn = _pageOptions && _pageOptions.onBack;
        _pagePartnerId = "";
        _pageHistSearch = "";
        _pageTab = "dados";
        _cadernetaMes = "";
        if (typeof backFn === "function") {
          _pageOptions = null;
          backFn();
        } else closePartnerPage();
        return;
      }
      const aba = e.target.closest("[data-pc-page-tab]");
      if (aba) {
        _pageTab = aba.getAttribute("data-pc-page-tab") === "caderneta" ? "caderneta" : "dados";
        redesenharPaginaParceiro();
        return;
      }
      const mesPasso = e.target.closest("[data-pc-caderneta-mes]");
      if (mesPasso) {
        const atual = mesCadernetaAtual();
        const partes = atual.split("-").map(Number);
        const dt = new Date(partes[0], partes[1] - 1 + Number(mesPasso.getAttribute("data-pc-caderneta-mes") || 0), 1);
        _cadernetaMes = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
        _pageTab = "caderneta";
        redesenharPaginaParceiro();
        return;
      }
      const acaoCaderneta = e.target.closest("[data-pc-caderneta]");
      if (acaoCaderneta) {
        const acao = acaoCaderneta.getAttribute("data-pc-caderneta");
        if (acao === "imprimir") imprimirCaderneta();
        if (acao === "compartilhar") compartilharCaderneta();
        return;
      }
      const veiculoCaderneta = e.target.closest("[data-pc-caderneta-veiculo]");
      if (veiculoCaderneta) {
        const id = veiculoCaderneta.getAttribute("data-pc-caderneta-veiculo");
        if (typeof global.openVehicleFromFinance === "function") global.openVehicleFromFinance(id);
        return;
      }
      const edit = e.target.closest("[data-pc-page='editar']");
      if (edit) {
        if (_pageOptions && typeof _pageOptions.onEdit === "function") _pageOptions.onEdit();
        else {
          const partner = currentPagePartner();
          if (partner) partnersCadastroOpenEdit(partner);
        }
        return;
      }
      const add = e.target.closest("[data-pc-mgr-add]");
      if (add) {
        fillPartnerManagerForm(add.getAttribute("data-pc-mgr-add"), null);
        return;
      }
      const editMgr = e.target.closest("[data-pc-mgr-edit]");
      const tog = e.target.closest("[data-pc-mgr-toggle]");
      const del = e.target.closest("[data-pc-mgr-del]");
      const mgrSvc = global.partnerManagersService;
      const list = (global.__ampliState && global.__ampliState.partnerManagers) || [];
      if (editMgr && mgrSvc) {
        const m = mgrSvc.listForParent(list, { partner_id: editingPartnerId }).find(function (x) {
          return String(x.id) === String(editMgr.getAttribute("data-pc-mgr-edit"));
        });
        if (m) fillPartnerManagerForm(m.kind, m);
        return;
      }
      if (tog && typeof global.togglePartnerManager === "function") {
        await global.togglePartnerManager(tog.getAttribute("data-pc-mgr-toggle"));
        refreshManagerPanels();
        return;
      }
      if (del && typeof global.deletePartnerManager === "function") {
        await global.deletePartnerManager(del.getAttribute("data-pc-mgr-del"));
        refreshManagerPanels();
        refreshTable(_lastCtx || {});
      }
    });
    host.addEventListener("input", function (e) {
      if (e.target && e.target.id === "pcPageHistSearch") {
        _pageHistSearch = e.target.value || "";
        const partner = currentPagePartner();
        const section = host.querySelector("#pcPageHistSearch") && host.querySelector("#pcPageHistSearch").closest("section");
        if (partner && section) {
          const next = document.createElement("div");
          next.innerHTML = renderHistoryBlock(partner, _pageOptions || {});
          section.replaceWith(next.firstChild);
          const input = document.getElementById("pcPageHistSearch");
          if (input) {
            input.focus();
            const n = input.value.length;
            input.setSelectionRange(n, n);
          }
        }
        return;
      }
      if (e.target && e.target.getAttribute("data-pc-mgr-search")) refreshManagerPanels();
    });
    host.addEventListener("change", function (e) {
      const alvo = e.target;
      const mesSel = !!(alvo && alvo.hasAttribute("data-pc-caderneta-mes-sel"));
      const anoSel = !!(alvo && alvo.hasAttribute("data-pc-caderneta-ano"));
      if (!mesSel && !anoSel) return;
      const atual = mesCadernetaAtual();
      const mes = mesSel ? alvo.value : atual.slice(5, 7);
      const ano = anoSel ? alvo.value : atual.slice(0, 4);
      if (!/^\d{2}$/.test(mes) || !/^\d{4}$/.test(ano)) return;
      _cadernetaMes = ano + "-" + mes;
      _pageTab = "caderneta";
      redesenharPaginaParceiro();
    });
  }

  function currentPagePartner() {
    const getFn = global.GetPartner || (svc() && svc().GetPartner);
    if (getFn && _pagePartnerId) {
      const fromOpts = _pageOptions && _pageOptions.state;
      const live = getFn(fromOpts || _lastState, _pagePartnerId);
      if (live) return live;
      if (fromOpts && _lastState) {
        const alt = getFn(_lastState, _pagePartnerId);
        if (alt) return alt;
      }
    }
    return (_pageOptions && _pageOptions.partner) || null;
  }

  function closePartnerPage() {
    _pagePartnerId = "";
    _pageOptions = null;
    _pageHistSearch = "";
    _pageTab = "dados";
    _cadernetaMes = "";
    const page = document.getElementById("pcPartnerPage");
    if (page && page.parentElement && page.parentElement.id === "partnerCadastroRoot") page.remove();
    const root = document.getElementById("partnerCadastroRoot");
    if (!root) return;
    Array.prototype.forEach.call(root.children, function (el) {
      el.classList.remove("pc-page-hidden");
    });
  }

  function openPartnerPage(partner, options) {
    const normFn = global.normalizePartnerRecord || (svc() && svc().normalizePartnerRecord);
    const p = normFn ? normFn(partner || {}) : partner || {};
    if (!p || !p.id) return;
    options = options || {};
    options.partner = p;
    const mesmo = String(_pagePartnerId || "") === String(p.id);
    if (!mesmo) {
      _pageHistSearch = "";
      _cadernetaMes = "";
      _pageTab = options.tab === "caderneta" ? "caderneta" : "dados";
    } else if (options.tab === "caderneta" || options.tab === "dados") {
      _pageTab = options.tab;
    }
    _pagePartnerId = p.id;
    _pageOptions = options;
    editingPartnerId = p.id;
    const mount = options.mount || document.getElementById("partnerCadastroRoot");
    if (!mount) return;
    if (!options.mount) {
      Array.prototype.forEach.call(mount.children, function (el) {
        if (el.id !== "pcPartnerPage") el.classList.add("pc-page-hidden");
      });
    }
    let page = mount.querySelector("#pcPartnerPage");
    if (!page) {
      page = document.createElement("div");
      page.id = "pcPartnerPage";
      mount.appendChild(page);
    }
    page.classList.remove("pc-page-hidden");
    page.innerHTML = renderPartnerPageHtml(p, options);
    bindPartnerPage(page);
  }

  function openPartnerPageById(id) {
    const getFn = global.GetPartner || (svc() && svc().GetPartner);
    const partner = getFn ? getFn(_lastState, id) : null;
    if (partner) openPartnerPage(partner);
  }

  function partnersCadastroRender(stateLike, ctx) {
    injectStylesOnce();
    bindGlobalOnce();
    hideLegacyTable();
    _lastState = stateLike || { partners: [] };
    _lastCtx = ctx || {};
    const root = resolveMountRoot();
    if (!root) return;

    const keepId = _pagePartnerId;
    const keepOpts = _pageOptions;
    syncFiltersFromDom();
    const list = getFilteredList();
    root.innerHTML = renderShell(list, ctx || {});
    bindRootEvents(root, ctx || {});
    if (keepId && !(keepOpts && keepOpts.mount)) {
      const getFn = global.GetPartner || (svc() && svc().GetPartner);
      const partner = getFn ? getFn(_lastState, keepId) : null;
      if (partner && partnerCategoryOf(partner) === _category) openPartnerPage(partner, keepOpts || {});
      else _pagePartnerId = "";
    }
  }

  function partnersCadastroOpenCreate() {
    editingPartnerId = null;
    const meta = categoryMeta();
    openModal({ tipo: meta.defaultTipo || "LOCALIZADOR", status: "ATIVO", perfil: {} }, "create", _lastCtx || {});
  }

  function partnersCadastroSetCategory(id) {
    const resolve = svc() && svc().resolvePartnerCategoryId;
    const next = resolve ? resolve(id) : id || "localizadores";
    if (next !== _category) {
      _pagePartnerId = "";
      _pageOptions = null;
      _pageHistSearch = "";
      _pageTab = "dados";
      _cadernetaMes = "";
    }
    _category = next;
    _filters.tipo = "";
    _filters.search = "";
  }

  function partnersCadastroOpenEdit(partner, opts) {
    try {
      if (!partner) {
        alert("Não foi possível carregar os dados deste parceiro para edição. Atualize a lista e tente de novo.");
        return;
      }
      const normFn = global.normalizePartnerRecord || (svc() && svc().normalizePartnerRecord);
      const p = normFn ? normFn(partner) : partner;
      if (!p || (p.id == null && !p.nome)) {
        alert("Não foi possível carregar os dados deste parceiro para edição. Atualize a lista e tente de novo.");
        return;
      }
      editingPartnerId = p.id || null;
      const mode = opts && opts.tab === "resumo" ? "detalhes" : "edit";
      openModal(p, mode, _lastCtx || {});
      if (opts && opts.tab) {
        setTimeout(function () {
          setActiveTab(opts.tab);
        }, 0);
      }
    } catch (err) {
      console.error("partnersCadastroOpenEdit", err);
      alert("Não foi possível abrir a edição deste parceiro. Atualize a página e tente de novo.");
    }
  }

  function partnersCadastroUiInit() {
    injectStylesOnce();
    bindGlobalOnce();
    ensureModalShell();
    ensurePartnerManagerModal();
  }

  global.openPartnerDetailPage = openPartnerPage;
  global.partnersCadastroRefreshPagina = function () {
    if (!_pagePartnerId) return;
    redesenharPaginaParceiro();
  };
  global.partnersCadastroRender = partnersCadastroRender;
  global.partnersCadastroOpenCreate = partnersCadastroOpenCreate;
  global.partnersCadastroSetCategory = partnersCadastroSetCategory;
  global.partnersCadastroOpenEdit = partnersCadastroOpenEdit;
  global.partnersCadastroSubmit = partnersCadastroSubmit;
  global.partnersCadastroUiInit = partnersCadastroUiInit;
  global.partnersCadastroEditingId = function () {
    return editingPartnerId;
  };
})(typeof window !== "undefined" ? window : globalThis);
