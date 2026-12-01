/**
 * Laudo de vistoria de entrada — formulário no modelo aprovado (uma folha A4).
 * Não altera vistorias antigas: elas continuam nas modalidades Leve, Pesados, Tratores e Motos.
 */
(function vehicleEntryInspectionLaudoModule(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.vehicleEntryInspectionLaudo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function vehicleEntryInspectionLaudoFactory() {
  "use strict";

  const CLASSES = [
    { id: "BOM", label: "BOM" },
    { id: "REGULAR", label: "REGULAR" },
    { id: "DANIFICADO", label: "DANIFICADO" },
    { id: "SEM_TESTE", label: "S/TESTE" },
    { id: "AUSENTE", label: "AUSENTE" },
  ];

  const COL_LEFT = [
    ["A - DIANTEIRA", [
      ["laudo_a_capo", "Capô"],
      ["laudo_a_parachoque", "Para-choque"],
      ["laudo_a_parabrisa", "Para-brisa"],
      ["laudo_a_limpador", "Limp. de para-brisa"],
      ["laudo_a_farois", "Faróis"],
      ["laudo_a_farois_aux", "Faróis aux. (qtd.)"],
      ["laudo_a_lanternas", "Lanternas"],
      ["laudo_a_teto", "Teto"],
      ["laudo_a_saia", "Saia"],
      ["laudo_a_grade", "Grade"],
    ]],
    ["B - LATERAL DIREITA", [
      ["laudo_b_paralama_diant", "Paralama dianteiro"],
      ["laudo_b_paralama_tras", "Paralama traseiro"],
      ["laudo_b_porta_diant", "Porta dianteira"],
      ["laudo_b_porta_tras", "Porta traseira"],
      ["laudo_b_macaneta", "Maçaneta"],
      ["laudo_b_retrovisor", "Retrovisor Elét. / Man."],
      ["laudo_b_vidros", "Vidros Elét. / Man."],
      ["laudo_b_frisos", "Frisos"],
    ]],
    ["C - LATERAL ESQUERDA", [
      ["laudo_c_paralama_diant", "Paralama dianteiro"],
      ["laudo_c_paralama_tras", "Paralama traseiro"],
      ["laudo_c_porta_diant", "Porta dianteira"],
      ["laudo_c_porta_tras", "Porta traseira"],
      ["laudo_c_macaneta", "Maçaneta"],
      ["laudo_c_retrovisor", "Retrovisor Elét. / Man."],
      ["laudo_c_vidros", "Vidros Elét. / Man."],
      ["laudo_c_frisos", "Frisos"],
    ]],
    ["D - TRASEIRA", [
      ["laudo_d_capo", "Capô"],
      ["laudo_d_saia", "Saia"],
    ]],
  ];

  const COL_MID_GRID = [
    ["E - INTERIOR", [
      ["laudo_e_assoalho", "Assoalho"],
      ["laudo_e_tapetes", "Tapetes"],
      ["laudo_e_macanetas", "Maçanetas"],
      ["laudo_e_painel", "Painel/Console"],
      ["laudo_e_bancos_diant", "Bancos dianteiros"],
      ["laudo_e_banco_tras", "Banco traseiro"],
      ["laudo_e_revestimentos", "Revestimentos"],
      ["laudo_e_porta_luvas", "Porta-luvas"],
      ["laudo_e_parasol", "Para-sol"],
      ["laudo_e_acendedor", "Acendedor de cig."],
      ["laudo_e_retrovisor", "Retrovisor interno"],
      ["laudo_e_encosto", "Encosto de cabeça"],
    ]],
    ["F - EQUIP. OBRIGATÓRIOS", [
      ["laudo_f_cintos", "Cintos de segurança"],
      ["laudo_f_macaco", "Macaco"],
      ["laudo_f_chave_roda", "Chave de roda"],
      ["laudo_f_triangulo", "Triângulo"],
      ["laudo_f_extintor", "Extintor"],
    ]],
  ];

  const COL_RIGHT_GRID = [
    ["H - MECÂNICA", [
      ["laudo_h_motor", "Motor"],
      ["laudo_h_ignicao", "Ignição eletrônica"],
      ["laudo_h_injecao", "Injeção elet./carburador"],
      ["laudo_h_radiador", "Radiador"],
      ["laudo_h_arranque", "Motor de arranque"],
      ["laudo_h_diferencial", "Diferencial"],
      ["laudo_h_cambio", "Câmbio - tipo"],
      ["laudo_h_freios", "Freios: ABS"],
      ["laudo_h_ar", "Ar-condicionado"],
      ["laudo_h_direcao", "Direção hidráulica"],
      ["laudo_h_embreagem", "Embreagem"],
      ["laudo_h_buzina", "Buzina"],
      ["laudo_h_alarme", "Alarme"],
      ["laudo_h_bateria", "Bateria"],
    ]],
  ];

  const WHEELS = [
    ["estepe", "Estepe"],
    ["dd", "Diant. Dir."],
    ["de", "Diant. Esq."],
    ["td", "Tras. Dir."],
    ["te", "Tras. Esq."],
  ];

  const YN = [
    ["laudo_chave_ignicao", "Possui chave de ignição?"],
    ["laudo_chave_reserva", "Possui chave reserva?"],
    ["laudo_manual", "Possui manual?"],
    ["laudo_funcionando", "Veículo funcionando?"],
    ["laudo_documentos", "Possui documentos?"],
  ];

  function classifyItems() {
    const items = [];
    [COL_LEFT, COL_MID_GRID, COL_RIGHT_GRID].forEach((col) => {
      col.forEach((sec) => {
        sec[1].forEach((row) => {
          items.push({ key: row[0], label: row[1], category: sec[0], kind: "classify" });
        });
      });
    });
    return items;
  }

  function requiredChoices() {
    const items = [
      { key: "laudo_km", label: "Km", kind: "number", required: true },
    ];
    YN.forEach((row) => items.push({ key: row[0], label: row[1], kind: "choice", required: true }));
    items.push(
      { key: "laudo_nivel", label: "Nível de combustível", kind: "choice", required: true },
      { key: "laudo_hibrido", label: "Híbrido", kind: "choice", required: true },
      { key: "laudo_eletrico", label: "Elétrico", kind: "choice", required: true },
      { key: "laudo_runflat", label: "Reparador Run Flat?", kind: "choice", required: true }
    );
    WHEELS.forEach((w) => {
      items.push({ key: "laudo_rod_" + w[0], label: w[1] + " — roda", kind: "choice", required: true });
      items.push({ key: "laudo_pneu_estado_" + w[0], label: w[1] + " — pneu", kind: "choice", required: true });
    });
    return items;
  }

  function getVariantConfig() {
    const checklist = classifyItems().concat(requiredChoices());
    return {
      id: "LAUDO",
      label: "Laudo de vistoria de entrada",
      shortLabel: "Laudo",
      description: "Comprovante visual da vistoria de entrada.",
      cards: [{ id: "laudo", title: "LAUDO", blocks: [{ items: checklist }] }],
      checklist,
      classifyKeys: classifyItems().map((it) => it.key),
      cardCount: 1,
      itemCount: classifyItems().length,
    };
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function extra(draft, key) {
    return String((draft && draft.formExtras && draft.formExtras[key]) || "");
  }

  function selectedClass(draft, key) {
    return String((draft && draft.classifications && draft.classifications[key]) || "");
  }

  function ynButtons(key, current, readOnly) {
    return ["SIM", "NAO"]
      .map((value) => {
        const label = value === "SIM" ? "Sim" : "Não";
        const on = current === value;
        if (readOnly) {
          return `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${label}</span>`;
        }
        return `<button type="button" class="vei-choice-btn vei-laudo-tick${on ? " active" : ""}" data-extra-key="${esc(key)}" data-choice="${value}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${label}</button>`;
      })
      .join("");
  }

  function toggleBox(key, label, draft, readOnly) {
    const on = extra(draft, key) === "1";
    if (readOnly) return `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${esc(label)}</span>`;
    return `<button type="button" class="vei-laudo-tick${on ? " active" : ""}" data-laudo-toggle="1" data-extra-key="${esc(key)}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${esc(label)}</button>`;
  }

  function classTable(sections, draft, readOnly) {
    let body = `<tr class="vei-laudo-head"><th></th>${CLASSES.map((c) => `<th><span>${c.label}</span></th>`).join("")}</tr>`;
    sections.forEach((sec) => {
      body += `<tr class="vei-laudo-sec"><td colspan="6">${esc(sec[0])}</td></tr>`;
      sec[1].forEach((row) => {
        const current = selectedClass(draft, row[0]);
        const cells = CLASSES.map((c) => {
          const on = current === c.id;
          if (readOnly) {
            return `<td><span class="vei-laudo-cell${on ? " is-on" : ""}" aria-label="${esc(c.label)}">${on ? "✓" : ""}</span></td>`;
          }
          return `<td><button type="button" class="vei-class-btn vei-laudo-cell${on ? " active" : ""}" data-item="${esc(row[0])}" data-class="${c.id}" aria-label="${esc(row[1])} ${esc(c.label)}" aria-pressed="${on ? "true" : "false"}">${on ? "✓" : ""}</button></td>`;
        }).join("");
        body += `<tr class="vei-item" data-item-key="${esc(row[0])}"><td>${esc(row[1])}</td>${cells}</tr>`;
      });
    });
    return `<table class="vei-laudo-grid">${body}</table>`;
  }

  function wheelsBlock(draft, readOnly) {
    let html = `<p class="vei-laudo-sec-title">G - RODAS E PNEUS (RUN FLAT?)</p>`;
    WHEELS.forEach((w) => {
      const rod = extra(draft, "laudo_rod_" + w[0]);
      const estado = extra(draft, "laudo_pneu_estado_" + w[0]);
      const marca = extra(draft, "laudo_pneu_marca_" + w[0]);
      html += `<div class="vei-laudo-wheel"><div class="vei-laudo-wheel-line"><strong>${esc(w[1])}</strong>`;
      ["LIGA", "FERRO", "AUSENTE"].forEach((value) => {
        const label = value === "LIGA" ? "Liga" : value === "FERRO" ? "Ferro" : "Ausente";
        const on = rod === value;
        if (readOnly) html += `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${label}</span>`;
        else {
          html += `<button type="button" class="vei-choice-btn vei-laudo-tick${on ? " active" : ""}" data-extra-key="laudo_rod_${w[0]}" data-choice="${value}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${label}</button>`;
        }
      });
      html += `</div><div class="vei-laudo-wheel-line"><span>Marca/Tipo:</span>`;
      if (readOnly) html += `<span class="vei-laudo-line">${esc(marca || " ")}</span>`;
      else html += `<input class="vei-text-field vei-laudo-line" data-extra-key="laudo_pneu_marca_${w[0]}" value="${esc(marca)}" />`;
      ["BOM", "RUIM"].forEach((value) => {
        const label = value === "BOM" ? "Bom" : "Ruim";
        const on = estado === value;
        if (readOnly) html += `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${label}</span>`;
        else {
          html += `<button type="button" class="vei-choice-btn vei-laudo-tick${on ? " active" : ""}" data-extra-key="laudo_pneu_estado_${w[0]}" data-choice="${value}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${label}</button>`;
        }
      });
      html += `</div></div>`;
    });
    html += `<div class="vei-laudo-wheel-line"><strong>Reparador Run Flat?</strong> ${ynButtons("laudo_runflat", extra(draft, "laudo_runflat"), readOnly)}</div>`;
    return html;
  }

  function accessoriesBlock(draft, readOnly) {
    const text = (key) => {
      const val = extra(draft, key);
      if (readOnly) return `<span class="vei-laudo-line">${esc(val || " ")}</span>`;
      return `<input class="vei-text-field vei-laudo-line" data-extra-key="${esc(key)}" value="${esc(val)}" />`;
    };
    const nivelOpts = [
      ["R", "R"],
      ["1/4", "1/4"],
      ["1/2", "1/2"],
      ["3/4", "3/4"],
      ["C", "C"],
    ];
    return (
      `<p class="vei-laudo-sec-title">I - ACESSÓRIOS</p>` +
      `<div class="vei-laudo-acc">${toggleBox("laudo_ac_radio", "Rádio", draft, readOnly)} ${toggleBox("laudo_ac_fitas", "T. fitas", draft, readOnly)} ${toggleBox("laudo_ac_cd", "CD", draft, readOnly)} ${toggleBox("laudo_ac_dvd", "DVD", draft, readOnly)} ${toggleBox("laudo_ac_lcd", "LCD", draft, readOnly)}</div>` +
      `<div class="vei-laudo-field"><span>Marca:</span>${text("laudo_ac_marca")}</div>` +
      `<div class="vei-laudo-field"><span>Modelo:</span>${text("laudo_ac_modelo")}</div>` +
      `<div class="vei-laudo-acc">${toggleBox("laudo_ac_antena_int", "Antena interna", draft, readOnly)} ${toggleBox("laudo_ac_antena_ext", "Antena externa", draft, readOnly)}</div>` +
      `<div class="vei-laudo-field"><span>Alto-falantes portas dianteiras Qtd:</span>${text("laudo_ac_qtd_diant")}</div>` +
      `<div class="vei-laudo-field"><span>Alto-falantes portas traseiras Qtd:</span>${text("laudo_ac_qtd_tras")}</div>` +
      `<div class="vei-laudo-field"><span>Alto-falantes tampão/painel Qtd:</span>${text("laudo_ac_qtd_tampao")}</div>` +
      `<div class="vei-laudo-acc">${["TURBO", "ASPIRADO", "REBAIXADO"].map((value) => {
        const label = value === "TURBO" ? "Turbo" : value === "ASPIRADO" ? "Aspirado" : "Rebaixado";
        const on = extra(draft, "laudo_ac_preparo") === value;
        if (readOnly) return `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${label}</span>`;
        return `<button type="button" class="vei-choice-btn vei-laudo-tick${on ? " active" : ""}" data-extra-key="laudo_ac_preparo" data-choice="${value}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${label}</button>`;
      }).join(" ")}</div>` +
      `<div class="vei-laudo-field"><span>Kit gás — Desc.:</span>${text("laudo_ac_kit_gas")}</div>` +
      `<div class="vei-laudo-field"><span>Cabo carregador (híbr./elét.)</span> ${ynButtons("laudo_ac_cabo", extra(draft, "laudo_ac_cabo"), readOnly)}</div>` +
      `<div class="vei-laudo-field"><span>Bateria/Marca:</span>${text("laudo_ac_bateria_marca")}</div>` +
      `<span class="vei-laudo-nivel-src" hidden>${nivelOpts.length}</span>`
    );
  }

  function sheetStyles() {
    return `
.vei-laudo-sheet{box-sizing:border-box;width:100%;max-width:794px;margin:0 auto;background:#fff;color:#16382c;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.2}
.vei-laudo-sheet *{box-sizing:border-box}
.vei-laudo-logo{display:block;width:168px;height:auto;margin:0 auto 2px}
.vei-laudo-kicker{margin:0;text-align:center;font-size:10px;letter-spacing:.08em;font-weight:700;color:#1e7a45}
.vei-laudo-title{margin:1px 0 8px;text-align:center;font-size:13px;letter-spacing:.04em;font-weight:800}
.vei-laudo-box{border:1.5px solid #b7c6bc;border-radius:12px;padding:8px 10px;background:#fff}
.vei-laudo-top{display:grid;grid-template-columns:1.05fr .95fr;gap:8px;margin-bottom:8px}
.vei-laudo-km{display:flex;align-items:center;gap:8px;font-weight:800;font-size:13px;margin:0 0 6px}
.vei-laudo-km input,.vei-laudo-line{border:0;border-bottom:1px solid #8ea396;background:transparent;color:#16382c;font:inherit;min-width:0;width:100%;padding:1px 2px}
.vei-laudo-km input{max-width:140px}
.vei-laudo-q{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:2px 0}
.vei-laudo-q strong{font-weight:700}
.vei-laudo-fuel{text-align:center}
.vei-laudo-fuel h3{margin:0 0 6px;font-size:15px}
.vei-laudo-fuel-types,.vei-laudo-acc,.vei-laudo-yn{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
.vei-laudo-fuel-types{justify-content:center;font-weight:800}
.vei-laudo-fuel-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin:4px 0 8px;text-align:center;font-weight:800}
.vei-laudo-nivel{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:4px 0 8px;font-weight:800;text-align:center}
.vei-laudo-motor{margin-top:6px;padding-top:6px;border-top:1px solid #d5e0d8}
.vei-laudo-cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;align-items:start}
.vei-laudo-col{border:1.5px solid #b7c6bc;border-radius:12px;padding:4px 6px 8px}
.vei-laudo-grid{width:100%;border-collapse:collapse}
.vei-laudo-grid td,.vei-laudo-grid th{border-bottom:1px solid #e1ebe4;padding:1px 2px;vertical-align:middle}
.vei-laudo-grid td:first-child{text-align:left;white-space:nowrap;padding-right:6px}
.vei-laudo-grid td:not(:first-child),.vei-laudo-head th:not(:first-child){width:16px;text-align:center}
.vei-laudo-head th{height:62px;border:0;vertical-align:bottom;font-weight:800;color:#1e7a45}
.vei-laudo-head span{writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;font-size:8px;letter-spacing:.04em}
.vei-laudo-sec td,.vei-laudo-sec-title{font-weight:800;color:#1e7a45;background:#f4f8f5;letter-spacing:.02em}
.vei-laudo-sec-title{margin:6px 0 2px;padding:2px 4px;border-radius:6px}
.vei-laudo-sheet .vei-laudo-cell{display:block;width:100%;height:16px;border:0 !important;background:transparent !important;color:#fff !important;font-weight:800 !important;cursor:pointer;border-radius:2px;padding:0 !important;box-shadow:none !important;min-height:0 !important}
.vei-laudo-sheet .vei-laudo-cell.active,.vei-laudo-sheet .vei-laudo-cell.is-on{background:#1e7a45 !important}
.vei-laudo-sheet .vei-laudo-tick{border:0 !important;background:transparent !important;color:#16382c !important;font:inherit !important;font-weight:700 !important;padding:0 !important;box-shadow:none !important;min-height:0 !important;cursor:pointer}
.vei-laudo-sheet .vei-laudo-tick.active,.vei-laudo-sheet .vei-laudo-tick.is-on{color:#1e7a45 !important}
.vei-laudo-sheet .vei-laudo-actions button{background:#1e7a45 !important;color:#fff !important;border:0 !important;border-radius:8px !important;padding:8px 12px !important;font-weight:700 !important}
.vei-laudo-sheet .vei-laudo-actions button.secondary{background:#e7f0ea !important;color:#16382c !important}
.vei-laudo-field,.vei-laudo-wheel-line{display:flex;flex-wrap:nowrap;gap:4px 6px;align-items:center;margin:2px 0}
.vei-laudo-wheel-line .vei-laudo-line{flex:1;width:auto}
.vei-laudo-field span,.vei-laudo-wheel-line span{white-space:nowrap}
.vei-laudo-obs{margin-top:8px}
.vei-laudo-obs p{margin:0 0 4px;font-weight:800}
.vei-laudo-obs textarea{width:100%;min-height:52px;border:0;resize:vertical;font:inherit;color:#16382c;background:transparent}
.vei-laudo-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.vei-laudo-note{margin:8px 0 0;color:#4d6a5c;font-size:12px}
@media (max-width:860px){
  .vei-laudo-sheet{max-width:none;font-size:14px}
  .vei-laudo-top,.vei-laudo-cols{grid-template-columns:1fr}
  .vei-laudo-cell{height:32px}
  .vei-laudo-tick{min-height:32px}
  .vei-laudo-km input{max-width:none;flex:1}
}
@media print{
  .vei-laudo-sheet{max-width:none;font-size:9px}
  .vei-laudo-top{grid-template-columns:1.05fr .95fr !important}
  .vei-laudo-grid td:first-child{white-space:nowrap !important}
  .vei-laudo-cols{grid-template-columns:1fr 1fr 1fr !important}
  .vei-laudo-cell{height:12px}
  .vei-laudo-actions,.vei-laudo-note,.vei-no-print{display:none !important}
  .vei-laudo-obs textarea{min-height:36px}
}
.vei-doc-export-mode .vei-laudo-actions,.vei-doc-export-mode .vei-laudo-note,.vei-doc-export-mode .vei-no-print{display:none !important}
`;
  }

  function renderSheet(draft, opts) {
    const readOnly = !!(opts && opts.readOnly);
    const rootId = opts && opts.forPrint ? ' id="veiPrintDocument"' : "";
    const km = extra(draft, "laudo_km");
    const obs = extra(draft, "laudo_obs") || String((draft && draft.generalNotes) || "");
    const nivel = extra(draft, "laudo_nivel");
    const questions = YN.map((row) => `<div class="vei-laudo-q"><strong>${esc(row[1])}</strong><span class="vei-laudo-yn">${ynButtons(row[0], extra(draft, row[0]), readOnly)}</span></div>`).join("");
    const nivelHtml = ["R", "1/4", "1/2", "3/4", "C"].map((value) => {
      const on = nivel === value;
      if (readOnly) return `<span class="vei-laudo-tick${on ? " is-on" : ""}">${on ? "☑" : "☐"} ${esc(value)}</span>`;
      return `<button type="button" class="vei-choice-btn vei-laudo-tick${on ? " active" : ""}" data-extra-key="laudo_nivel" data-choice="${esc(value)}" aria-pressed="${on ? "true" : "false"}">${on ? "☑" : "☐"} ${esc(value)}</button>`;
    }).join("");
    const obsField = readOnly
      ? `<div class="vei-laudo-line" style="min-height:36px;white-space:pre-wrap">${esc(obs)}</div>`
      : `<textarea class="vei-text-field" data-extra-key="laudo_obs">${esc(obs)}</textarea>`;
    const actions = readOnly
      ? ""
      : `<div class="vei-laudo-actions vei-no-print"><button type="button" id="veiSaveDraftBtn">Salvar</button><button type="button" id="veiFinalizeBtn">${esc((opts && opts.finalizeLabel) || "Finalizar vistoria")}</button><button type="button" class="secondary" id="veiPrintBtn">Imprimir</button><button type="button" class="secondary" id="veiPdfBtn">Baixar PDF</button></div><p class="vei-laudo-note vei-no-print" id="veiMissingWarn"></p>`;
    return `<div class="vei-laudo-sheet vei-print-root"${rootId}><style>${sheetStyles()}</style>
      <img class="vei-laudo-logo" alt="AMPLIGUARD" src="/assets/ampliguard-logo-official.png?v=20261109qr1" onerror="this.onerror=null;this.src='/assets/ampliguard-marca.png?v=20260917logo2'" />
      <p class="vei-laudo-kicker">PÁTIO DE GUARDA DE VEÍCULOS</p>
      <h2 class="vei-laudo-title">LAUDO DE VISTORIA DE ENTRADA</h2>
      <div class="vei-laudo-top">
        <div class="vei-laudo-box">
          <label class="vei-laudo-km">Km ${readOnly ? `<span class="vei-laudo-line">${esc(km || " ")}</span>` : `<input class="vei-text-field" data-extra-key="laudo_km" inputmode="numeric" value="${esc(km)}" />`}</label>
          ${questions}
        </div>
        <div class="vei-laudo-box vei-laudo-fuel">
          <h3>Combustível</h3>
          <div class="vei-laudo-fuel-grid"><div>GASOLINA<div>${toggleBox("laudo_comb_gasolina", "", draft, readOnly)}</div></div><div>ÁLCOOL<div>${toggleBox("laudo_comb_alcool", "", draft, readOnly)}</div></div><div>FLEX<div>${toggleBox("laudo_comb_flex", "", draft, readOnly)}</div></div></div>
          <div class="vei-laudo-nivel">${nivelHtml}</div>
          <div class="vei-laudo-motor"><h3>Motor</h3><div class="vei-laudo-fuel-types"><span>Híbrido</span> ${ynButtons("laudo_hibrido", extra(draft, "laudo_hibrido"), readOnly)} <span>Elétrico</span> ${ynButtons("laudo_eletrico", extra(draft, "laudo_eletrico"), readOnly)}</div></div>
        </div>
      </div>
      <div class="vei-laudo-cols">
        <div class="vei-laudo-col">${classTable(COL_LEFT, draft, readOnly)}</div>
        <div class="vei-laudo-col">${classTable(COL_MID_GRID, draft, readOnly)}${wheelsBlock(draft, readOnly)}</div>
        <div class="vei-laudo-col">${classTable(COL_RIGHT_GRID, draft, readOnly)}${accessoriesBlock(draft, readOnly)}</div>
      </div>
      <div class="vei-laudo-box vei-laudo-obs"><p>OBS:</p>${obsField}</div>
      ${actions}
    </div>`;
  }

  return {
    CLASSES,
    getVariantConfig,
    classifyKeys: classifyItems().map((it) => it.key),
    renderSheet,
    sheetStyles,
  };
});
