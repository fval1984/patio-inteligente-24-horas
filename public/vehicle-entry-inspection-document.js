/**
 * Impressão e PDF da Vistoria Eletrônica — somente apresentação (read-only).
 * Não altera vistoria, banco ou fluxos existentes.
 */
(function vehicleEntryInspectionDocumentModule(global) {
  "use strict";

  const LOGO_SRC = "/assets/ampliguard-marca.png?v=20260917logo2";
  const PHOTO_GRID_COLUMNS = 3;
  const A4_WIDTH_PX = 794;
  const A4_HEIGHT_PX = 1123;
  const PRINT_MARGIN_PX = 45;
  const CANVAS_MAX_SIDE = 16384;

  /** Descrições padronizadas em português para o registro fotográfico (impressão/PDF). */
  const PHOTO_LABEL_PT = {
    front: "Frente",
    diag_front_left: "Diagonal dianteira esquerda",
    diag_front_right: "Diagonal dianteira direita",
    side_left: "Lateral esquerda",
    side_right: "Lateral direita",
    rear: "Traseira",
    diag_rear_left: "Diagonal traseira esquerda",
    diag_rear_right: "Diagonal traseira direita",
    roof: "Teto",
    plate: "Placa",
    odometer: "Hodômetro",
    dashboard_on: "Painel de instrumentos com o veículo ligado",
    battery: "Bateria",
    spare: "Estepe",
    jack_tools: "Chave de rodas e triângulo",
    seats_front: "Bancos dianteiros",
    seats_rear: "Bancos traseiros",
    chassis: "Chassi",
    engine: "Motor",
    wheel_fl: "Roda dianteira esquerda",
    wheel_fr: "Roda dianteira direita",
    wheel_rl: "Roda traseira esquerda",
    wheel_rr: "Roda traseira direita",
    interior_front: "Interior dianteiro",
    interior_rear: "Interior traseiro",
    trunk: "Porta-malas",
  };

  const PHOTO_LABEL_ALIASES = {
    Dianteira: "Frente",
    "Dianteira diagonal esquerda": "Diagonal dianteira esquerda",
    "Dianteira diagonal direita": "Diagonal dianteira direita",
    "Odômetro / Quilometragem": "Hodômetro",
    Odômetro: "Hodômetro",
    "Chassi / Número do chassi": "Chassi",
    "Painel": "Painel de instrumentos com o veículo ligado",
    dashboard: "Painel de instrumentos com o veículo ligado",
  };

  let _stylesInjected = false;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDateTime(iso) {
    if (!iso) return "—";
    try {
      if (global.datasBr) return global.datasBr.formatDateTime(iso);
      return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Recife", hour12: false, dateStyle: "short", timeStyle: "short" });
    } catch (e) {
      return String(iso);
    }
  }

  function knownPhotoKeys() {
    const keys = new Set(Object.keys(PHOTO_LABEL_PT));
    const slots =
      global.vehicleEntryInspectionPhotosMobile?.getStandardSlots?.() ||
      global.vehicleEntryInspectionPhotosMobile?.STANDARD_SLOTS ||
      global.vehicleEntryInspectionChecklist?.LEVE_PHOTO_SLOTS ||
      [];
    slots.forEach((s) => {
      if (s?.key) keys.add(s.key);
    });
    return keys;
  }

  function checklistItemLabel(itemKey) {
    if (!itemKey) return null;
    const mod = global.vehicleEntryInspectionChecklist;
    if (!mod) return null;
    const variants = ["LEVE", "PESADOS", "TRATORES", "MOTOS"];
    for (let i = 0; i < variants.length; i++) {
      const cfg = mod.getVariantConfig ? mod.getVariantConfig(variants[i]) : null;
      const found = (cfg?.checklist || []).find((it) => it.key === itemKey);
      if (found?.label) return found.label;
    }
    const legacy = (mod.CHECKLIST || []).find((it) => it.key === itemKey);
    return legacy?.label || null;
  }

  function slotLabelForKey(key) {
    if (!key) return null;
    if (PHOTO_LABEL_PT[key]) return PHOTO_LABEL_PT[key];
    const slots =
      global.vehicleEntryInspectionPhotosMobile?.STANDARD_SLOTS ||
      global.vehicleEntryInspectionChecklist?.LEVE_PHOTO_SLOTS ||
      [];
    const found = slots.find((s) => s.key === key);
    if (found?.label) {
      return PHOTO_LABEL_ALIASES[found.label] || found.label;
    }
    return checklistItemLabel(key);
  }

  function extractKnownPhotoKey(raw) {
    if (raw == null) return null;
    const s = String(raw).trim();
    if (!s) return null;
    if (PHOTO_LABEL_PT[s]) return s;
    const file = (s.split(/[\\/]/).pop() || s).replace(/\.(jpe?g|png|webp|gif|heic|bmp)$/i, "");
    const noTs = file.replace(/^\d+_/, "");
    if (PHOTO_LABEL_PT[noTs]) return noTs;
    const avariaItem = s.match(/avaria_item_([a-z0-9_]+)/i) || noTs.match(/^avaria_item_(.+)$/i);
    if (avariaItem) return avariaItem[1];
    const keys = knownPhotoKeys();
    const list = Array.from(keys);
    for (let i = 0; i < list.length; i++) {
      const key = list[i];
      if (!key) continue;
      if (noTs === key) return key;
      if (new RegExp(`(?:^|[_./-])${key}(?:[_./-]|\\.|$)`, "i").test(s)) return key;
    }
    if (/^[a-z]+(_[a-z0-9]+)+$/i.test(noTs) && noTs !== "avaria_extra") return noTs;
    return null;
  }

  function inferPhotoType(type, fallbackLabel, photo) {
    const blobs = [
      type,
      photo?.photo_type,
      photo?.type,
      fallbackLabel,
      photo?.photo_label,
      photo?.label,
      photo?.file_name,
      photo?.storage_path,
      photo?.item_key,
    ];
    for (let i = 0; i < blobs.length; i++) {
      const key = extractKnownPhotoKey(blobs[i]);
      if (key && key !== "avaria_extra") return key;
    }
    return null;
  }

  function isGenericPhotoCaption(str) {
    const s = String(str || "").trim();
    if (!s) return true;
    if (/^fotos?$/i.test(s)) return true;
    if (/^foto adicional de avaria\s*\d*$/i.test(s)) return true;
    if (/^avaria extra\s*\d*$/i.test(s)) return true;
    if (/\.(jpe?g|png|webp|gif|heic|bmp)$/i.test(s)) return true;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
    return false;
  }

  function isTechnicalPhotoLabel(str) {
    if (isGenericPhotoCaption(str)) return true;
    const s = String(str || "").trim();
    if (PHOTO_LABEL_PT[s]) return true;
    if (/^[a-z]+(_[a-z0-9]+)+$/i.test(s)) return true;
    return false;
  }

  function resolveStandardPhotoLabel(type, fallbackLabel, photo) {
    const inferred = inferPhotoType(type, fallbackLabel, photo);
    const fromKey = slotLabelForKey(inferred);
    if (fromKey) return fromKey;
    const fb = String(fallbackLabel || photo?.photo_label || photo?.label || "").trim();
    if (fb && PHOTO_LABEL_ALIASES[fb]) return PHOTO_LABEL_ALIASES[fb];
    if (fb && !isTechnicalPhotoLabel(fb) && !isGenericPhotoCaption(fb)) return fb;
    const fromFile = slotLabelForKey(extractKnownPhotoKey(photo?.file_name || photo?.storage_path));
    if (fromFile) return fromFile;
    if (inferred) return inferred.replace(/_/g, " ");
    return fb && !isGenericPhotoCaption(fb) ? fb : slotLabelForKey(type) || "Item fotografado";
  }

  function formatDamagePhotoLabel(photo, damage) {
    const inferred = inferPhotoType(photo?.photo_type || photo?.type, photo?.photo_label || photo?.label, photo);
    const rawLabel = String(photo?.photo_label || photo?.label || "").trim();
    let desc = "";
    if (rawLabel && !isTechnicalPhotoLabel(rawLabel) && !isGenericPhotoCaption(rawLabel)) {
      desc = rawLabel;
    } else if (damage?.area_label && !isTechnicalPhotoLabel(damage.area_label)) {
      desc = String(damage.area_label).trim();
    } else if (photo?.item_key && checklistItemLabel(photo.item_key)) {
      desc = checklistItemLabel(photo.item_key);
    } else if (inferred && checklistItemLabel(inferred)) {
      desc = checklistItemLabel(inferred);
    } else if (inferred && slotLabelForKey(inferred) && inferred !== "avaria_extra") {
      desc = slotLabelForKey(inferred);
    } else if (damage?.description) {
      desc = String(damage.description).trim();
    }
    desc = String(desc || "")
      .replace(/^avaria\s*[—\-:]+\s*/i, "")
      .replace(/\s*—\s*danificado$/i, "")
      .trim();
    if (desc) {
      if (/^avaria(\s*[—\-:]|$)/i.test(desc)) {
        return desc.charAt(0).toUpperCase() + desc.slice(1);
      }
      return /danificado/i.test(desc) ? desc : `Avaria — ${desc}`;
    }
    return "Avaria";
  }

  function classificationLabel(id) {
    const map = {
      BOM: "BOM",
      REGULAR: "REGULAR",
      DANIFICADO: "DANIFICADO",
      SEM_TESTE: "SEM TESTE",
      INEXISTENTE: "INEXISTENTE",
      SEM_ACESSO_TRANCADO: "SEM ACESSO – VEÍCULO TRANCADO",
    };
    return map[id] || id || "—";
  }

  function pdfFileName(vehicle, inspection) {
    const placa = String(vehicle?.placa || "")
      .replace(/\W+/g, "")
      .toUpperCase();
    const d = inspection?.completed_at ? new Date(inspection.completed_at) : new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const datePart = `${dd}-${mm}-${yyyy}`;
    if (placa) return `Vistoria_${placa}_${datePart}.pdf`;
    const num = inspection?.inspection_number || inspection?.id || "doc";
    return `Vistoria_${num}_${datePart}.pdf`;
  }

  function documentCssRules() {
    return `
      .vei-doc { color: #111; font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.35; }
      .vei-doc-header { text-align: center; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 2px solid #1e293b; break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-header img.vei-doc-logo { max-width: 460px; max-height: 84px; width: auto; height: auto; object-fit: contain; margin: 0 auto 10px; display: block; background: transparent; }
      .vei-doc-title { margin: 0; font-size: 16pt; letter-spacing: 0.06em; text-transform: uppercase; color: #0f172a; }
      .vei-doc-subtitle { margin: 4px 0 0; font-size: 10pt; color: #475569; }
      .vei-doc-section { margin: 16px 0 18px; break-inside: auto; page-break-inside: auto; }
      .vei-doc-section h3 { margin: 0 0 8px; font-size: 11pt; text-transform: uppercase; letter-spacing: 0.05em; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; break-after: avoid; page-break-after: avoid; }
      .vei-doc-section h4 { margin: 12px 0 6px; font-size: 10pt; text-transform: uppercase; color: #334155; break-after: avoid; page-break-after: avoid; }
      .vei-doc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 14px; margin-bottom: 4px; }
      .vei-doc-grid .vei-doc-field span { display: block; font-size: 8pt; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
      .vei-doc-grid .vei-doc-field strong { font-size: 10pt; color: #0f172a; word-break: break-word; }
      .vei-doc-table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 6px; }
      .vei-doc-table th, .vei-doc-table td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; }
      .vei-doc-table th { background: #f1f5f9; text-align: left; font-weight: 700; }
      .vei-doc-table td.cls { font-weight: 700; white-space: nowrap; }
      .vei-doc-table thead { display: table-header-group; }
      .vei-doc-table tr { break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-checklist-cat { margin-top: 10px; break-inside: auto; page-break-inside: auto; }
      .vei-doc-card {
        border: 1.5px solid #94a3b8; margin: 0 0 12px; break-inside: auto; page-break-inside: auto;
      }
      .vei-doc-card-title {
        margin: 0; padding: 6px 8px; font-size: 10pt; font-weight: 800; text-transform: uppercase;
        letter-spacing: 0.05em; background: #e2e8f0; border-bottom: 1.5px solid #94a3b8;
        break-after: avoid; page-break-after: avoid;
      }
      .vei-doc-block-title {
        margin: 0; padding: 5px 8px 3px; font-size: 8.5pt; font-weight: 700; text-transform: uppercase;
        color: #475569; border-top: 1px solid #e2e8f0;
      }
      .vei-doc-check-table th.vei-doc-cls-h, .vei-doc-check-table td.vei-doc-cls-cell {
        width: 28px; text-align: center; padding: 3px 2px;
      }
      .vei-doc-check-table td.vei-doc-cls-cell.on {
        font-weight: 900; background: #fef3c7;
      }
      .vei-doc-damage { border: 1px solid #fecaca; background: #fff7f7; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-damage strong { display: block; margin-bottom: 4px; }
      .vei-doc-notes { white-space: pre-wrap; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px; }
      .vei-doc-diagram { text-align: center; margin: 8px 0; break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-diagram-stack { position: relative; width: 100%; max-width: 800px; margin: 0 auto; }
      .vei-doc-diagram-stack img.vei-doc-diagram-img { width: 100%; height: auto; display: block; }
      .vei-doc-diagram-stack svg.vei-doc-diagram-markers { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
      .vei-doc-diagram svg { max-width: 100%; height: auto; }
      .vei-doc-photo-grid { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; }
      .vei-doc-photo-row {
        display: grid; grid-template-columns: repeat(${PHOTO_GRID_COLUMNS}, minmax(0, 1fr)); gap: 10px 12px;
        break-inside: avoid; page-break-inside: avoid; break-after: auto;
      }
      .vei-doc-photo-cell { break-inside: avoid; page-break-inside: avoid; text-align: center; min-width: 0; }
      .vei-doc-photo-label { margin: 0 0 4px; font-size: 8pt; font-weight: 700; line-height: 1.2; min-height: 2.4em; display: flex; align-items: flex-end; justify-content: center; break-after: avoid; page-break-after: avoid; }
      .vei-doc-photo-group { margin: 10px 0 14px; break-inside: avoid; page-break-inside: avoid; border: 1px solid #e2e8f0; padding: 8px; }
      .vei-doc-photo-group h5 { margin: 0 0 4px; font-size: 9.5pt; }
      .vei-doc-photo-group p { margin: 0 0 8px; font-size: 8.5pt; color: #334155; }
      .vei-doc-photo-frame { width: 100%; height: auto; aspect-ratio: 4 / 3; max-width: none; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 4px; overflow: hidden; background: #f8fafc; display: flex; align-items: center; justify-content: center; }
      .vei-doc-photo-frame img { width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; object-position: center; display: block; }
      .vei-doc-photo-empty { font-size: 8pt; color: #94a3b8; padding: 8px; }
      .vei-doc-photos-removed { margin: 0; padding: 12px 14px; border: 1px dashed #cbd5e1; border-radius: 8px; background: #f8fafc; color: #475569; font-size: 11pt; font-weight: 600; }
      .vei-doc-withdrawal { margin-top: 20px; padding-top: 14px; border-top: 2px solid #1e293b; break-inside: avoid-page; page-break-inside: avoid; }
      .vei-doc-withdrawal p { margin: 0 0 14px; text-align: justify; }
      .vei-doc-field-line { margin: 12px 0; }
      .vei-doc-field-line label { display: block; font-weight: 700; margin-bottom: 6px; }
      .vei-doc-line { border-bottom: 1px solid #334155; min-height: 28px; }
      .vei-doc-sign-line { border-bottom: 1px solid #334155; min-height: 48px; margin-top: 8px; }
      .vei-doc-edit .vei-doc-cls-cell { padding: 2px; vertical-align: middle; }
      .vei-doc-edit .vei-class-btn.vei-doc-class-btn {
        width: 26px; height: 26px; min-width: 26px; padding: 0; margin: 0 auto; display: flex;
        align-items: center; justify-content: center; border: 1px solid #cbd5e1; border-radius: 4px;
        background: #fff; font-weight: 800; font-size: 9pt; cursor: pointer; line-height: 1;
      }
      .vei-doc-edit .vei-class-btn.vei-doc-class-btn.active {
        background: #fef3c7; border-color: #f59e0b; box-shadow: inset 0 0 0 1px #f59e0b;
      }
      .vei-doc-edit .vei-doc-inline-field {
        width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 4px;
        padding: 4px 6px; font-size: 9pt;
      }
      .vei-choice-btn {
        display: inline-block; margin: 0 4px 4px 0; padding: 2px 8px; border: 1px solid #cbd5e1;
        border-radius: 2px; background: #fff; font-size: 8pt; font-weight: 700; font-family: inherit;
      }
      .vei-choice-btn.active { background: #fef08a; border-color: #ca8a04; }
      .vei-doc-fuel-wrap { text-align: center; margin: 8px 0 10px; break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-fuel-wrap .vei-fuel-gauge { width: 100%; max-width: 360px; height: auto; display: block; margin: 0 auto; }
      .vei-fuel-x line { stroke: #dc2626; }
      .vei-doc-edit .vei-doc-notes-edit {
        width: 100%; box-sizing: border-box; min-height: 88px; border: 1px solid #cbd5e1;
        border-radius: 6px; padding: 8px 10px; font-family: inherit; font-size: 10pt; resize: vertical;
      }
      .vei-doc-edit .vei-item-pending td.vei-td-label { background: #fff7ed; }
      .vei-doc-export-mode {
        width: ${A4_WIDTH_PX}px !important;
        max-width: ${A4_WIDTH_PX}px !important;
        height: auto !important;
        max-height: none !important;
        overflow: visible !important;
        background: #fff !important;
      }
    `;
  }

  function getPrintStylesheet() {
    return `
      @page { size: A4 portrait; margin: 12mm; }
      html, body {
        margin: 0; padding: 0;
        background: #fff !important;
        color: #111 !important;
        height: auto !important;
        max-height: none !important;
        overflow: visible !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      ${documentCssRules()}
      .vei-doc { width: 100%; max-width: 100%; overflow: visible !important; }
      .vei-doc-photo-grid { display: flex; flex-direction: column; gap: 12px; }
      .vei-doc-photo-row {
        display: grid; grid-template-columns: repeat(${PHOTO_GRID_COLUMNS}, minmax(0, 1fr)); gap: 10px 12px;
        break-inside: avoid; page-break-inside: avoid;
      }
      .vei-doc-photo-cell { break-inside: avoid; page-break-inside: avoid; }
      .vei-doc-photo-frame { width: 100%; height: auto; aspect-ratio: 4 / 3; max-width: none; }
      .vei-doc-photo-frame img { width: 100%; height: 100%; object-fit: contain; object-position: center; }
      .vei-doc-section > h3, .vei-doc-section > h4 { break-after: avoid; page-break-after: avoid; }
      .vei-doc-table tr, .vei-doc-damage, .vei-doc-header, .vei-doc-withdrawal { break-inside: avoid; page-break-inside: avoid; }
      img { max-width: 100%; page-break-inside: avoid; break-inside: avoid; }
    `;
  }

  function injectStylesOnce() {
    if (_stylesInjected) return;
    _stylesInjected = true;
    if (document.getElementById("veiDocumentStyles")) return;
    const style = document.createElement("style");
    style.id = "veiDocumentStyles";
    style.textContent =
      documentCssRules() +
      `
      @media screen and (max-width: 720px) {
        .vei-doc-photo-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
    `;
    document.head.appendChild(style);
  }

  async function waitForImages(container, timeoutMs) {
    if (!container) return;
    const imgs = [...container.querySelectorAll("img")];
    const timeout = timeoutMs || 12000;
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            const done = () => resolve();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
            setTimeout(done, timeout);
          })
      )
    );
  }

  function partnerName(ctx, id) {
    if (typeof ctx?.partnerName === "function") return ctx.partnerName(ctx, id);
    const p = (ctx?.partners || []).find((x) => x.id === id);
    return p?.nome || "—";
  }

  function metaField(label, value) {
    const v = value == null || value === "" ? "—" : value;
    return `<div class="vei-doc-field"><span>${esc(label)}</span><strong>${esc(v)}</strong></div>`;
  }

  function destinacaoVehicleGrid(vehicle) {
    const destRaw = String(vehicle?.destinacao || "").toUpperCase();
    let html = "";
    if (destRaw === "RESTITUICAO") {
      html += metaField("Destinação", "Restituição");
      html += metaField("Responsável pela restituição", vehicle?.restituicao_responsavel_nome || "—");
    } else if (destRaw === "LEILAO") {
      html += metaField("Destinação", "Leilão");
    }
    return html;
  }

  function classificationShort(id) {
    const map = { BOM: "B", REGULAR: "R", DANIFICADO: "D", SEM_TESTE: "S", INEXISTENTE: "I", SEM_ACESSO_TRANCADO: "SA" };
    return map[id] || "";
  }

  function choiceLabelFor(choices, value) {
    if (!value) return "";
    const found = (choices || []).find((ch) => (ch.value || ch) === value);
    return found ? found.label || found : value;
  }

  function renderDocItemExtras(it, formExtras, editable) {
    let html = "";
    if (it.choiceKey && it.choices && it.choices.length) {
      const sel = formExtras[it.choiceKey] || "";
      html += `<tr><td colspan="6"><em>${esc(it.choiceLabel || "Tipo")}:</em> `;
      if (editable) {
        (it.choices || []).forEach((ch) => {
          const value = ch.value || ch;
          const label = ch.label || ch;
          const on = sel === value;
        html += `<button type="button" class="vei-choice-btn${on ? " active" : ""}" data-extra-key="${esc(it.choiceKey)}" data-choice="${esc(value)}">${esc(label)}</button> `;
        });
      } else {
        html += esc(choiceLabelFor(it.choices, sel) || "—");
      }
      html += "</td></tr>";
    }
    if (it.numberKey) {
      const qVal = formExtras[it.numberKey] || "";
      html += `<tr class="vei-qty-row"><td colspan="6"><em>${esc(it.numberLabel || "Quantidade")}:</em> `;
      if (editable) {
        html += `<input type="number" min="0" step="1" class="vei-number-field vei-doc-inline-field" data-extra-key="${esc(it.numberKey)}" value="${esc(qVal)}" style="max-width:120px;display:inline-block"/>`;
      } else {
        html += esc(qVal || "—");
      }
      html += "</td></tr>";
    }
    if (it.textKey) {
      const triggerVal = formExtras[it.key] || formExtras[it.choiceKey] || "";
      if (it.textWhen && triggerVal !== it.textWhen) {
        /* campo condicional oculto */
      } else {
        const val = formExtras[it.textKey] || "";
        html += `<tr class="vei-text-row"><td colspan="6"><em>${esc(it.textLabel || "")}:</em> `;
        if (editable) {
          html += `<input type="text" class="vei-text-field vei-doc-inline-field" data-extra-key="${esc(it.textKey)}" value="${esc(val)}" placeholder="${esc(it.textPlaceholder || "")}" style="max-width:280px"/>`;
        } else {
          html += esc(val || "—");
        }
        html += "</td></tr>";
      }
    }
    if (it.textKey2) {
      const val = formExtras[it.textKey2] || "";
      html += `<tr class="vei-text-row"><td colspan="6"><em>${esc(it.textLabel2 || "")}:</em> `;
      if (editable) {
        html += `<input type="text" class="vei-text-field vei-doc-inline-field" data-extra-key="${esc(it.textKey2)}" value="${esc(val)}" placeholder="${esc(it.textPlaceholder2 || "")}" style="max-width:280px"/>`;
      } else {
        html += esc(val || "—");
      }
      html += "</td></tr>";
    }
    return html;
  }

  function renderDocChoiceRow(it, formExtras, editable) {
    const sel = formExtras[it.key] || "";
    const opts = it.choices || it.options || [];
    let html = `<tr><td colspan="6"><strong>${esc(it.label)}:</strong> `;
    if (editable) {
      opts.forEach((ch) => {
        const value = ch.value || ch;
        const label = ch.label || ch;
        const on = sel === value;
        html += `<button type="button" class="vei-choice-btn${on ? " active" : ""}" data-extra-key="${esc(it.key)}" data-choice="${esc(value)}">${esc(label)}</button> `;
      });
    } else {
      html += esc(choiceLabelFor(opts, sel) || "—");
    }
    html += "</td></tr>";
    return html;
  }

  function renderDocNumberRow(it, formExtras, editable) {
    const val = formExtras[it.key] || "";
    let html = `<tr><td colspan="6"><strong>${esc(it.label)}:</strong> `;
    if (editable) {
      html += `<input type="text" inputmode="numeric" pattern="[0-9]*" class="vei-number-field vei-doc-inline-field" data-extra-key="${esc(it.key)}" value="${esc(val)}" style="max-width:140px;display:inline-block"/>`;
    } else {
      html += esc(val || "—");
    }
    html += "</td></tr>";
    return html;
  }

  function renderDocFuelGauge(formExtras, helpers) {
    const checklist = helpers?.vehicleEntryInspectionChecklist || global.vehicleEntryInspectionChecklist;
    const mark = formExtras?.ini_fuel_gauge;
    if (!checklist?.renderFuelGaugeSvg) return "";
    return (
      '<div class="vei-doc-fuel-wrap">' +
      checklist.renderFuelGaugeSvg(mark, { readOnly: true }) +
      "</div>"
    );
  }

  function renderDocClassifyRow(it, draft, helpers, editable) {
    const classifications = helpers.CLASSIFICATIONS || [
      { id: "BOM", label: "Bom" },
      { id: "REGULAR", label: "Regular" },
      { id: "DANIFICADO", label: "Danificada" },
      { id: "SEM_TESTE", label: "Sem Teste" },
      { id: "INEXISTENTE", label: "Inexistente" },
    ];
    const classShort = helpers.CLASS_SHORT || classificationShort;
    const allowed = Array.isArray(it.classIds) && it.classIds.length ? it.classIds : classifications.map((c) => c.id);
    const sel = draft.classifications?.[it.key];
    const locked = !!(it.interiorAccess && String(draft.formExtras?.ini_trancado || "").toUpperCase() === "SIM");
    if (locked || sel === "SEM_ACESSO_TRANCADO") {
      return (
        `<tr class="vei-item vei-item-locked" data-item-key="${esc(it.key)}">` +
        `<td class="vei-td-label">${esc(it.label)}</td>` +
        `<td class="vei-doc-cls-cell" colspan="5" style="text-align:left;font-weight:700">SEM ACESSO – VEÍCULO TRANCADO</td>` +
        `</tr>`
      );
    }
    let html = `<tr class="vei-item${editable && !sel ? " vei-item-pending" : ""}" data-item-key="${esc(it.key)}">`;
    html += `<td class="vei-td-label">${esc(it.label)}</td>`;
    classifications.forEach((c) => {
      const clsId = c.id || c;
      const short = typeof classShort === "function" ? classShort(clsId) : classShort[clsId] || classificationShort(clsId);
      const on = sel === clsId;
      if (!allowed.includes(clsId)) {
        html += '<td class="vei-doc-cls-cell"></td>';
        return;
      }
      if (!editable) {
        html += `<td class="vei-doc-cls-cell${on ? " on" : ""}">${on ? esc(short) : ""}</td>`;
        return;
      }
      html +=
        `<td class="vei-doc-cls-cell${on ? " on" : ""}">` +
        `<button type="button" class="vei-class-btn vei-doc-class-btn${on ? " active" : ""}" data-class="${esc(clsId)}" data-item="${esc(it.key)}" aria-label="${esc(c.label || clsId)}" title="${esc(c.label || clsId)}">` +
        `<span class="vei-class-btn-label" aria-hidden="true">${esc(short)}</span>` +
        `</button></td>`;
    });
    html += "</tr>";
    return html;
  }

  function renderDocBlockItems(block, draft, helpers, editable) {
    const formExtras = draft.formExtras || {};
    let html = "";
    if (block.fuelGauge) html += renderDocFuelGauge(formExtras, helpers);
    if (block.textFields?.length) {
      html += '<table class="vei-doc-table"><tbody>';
      block.textFields.forEach((tf) => {
        const val = formExtras[tf.key] || "";
        html += `<tr><td><strong>${esc(tf.label)}</strong></td><td>`;
        if (editable) {
          html += `<input type="text" class="vei-text-field vei-doc-inline-field" data-extra-key="${esc(tf.key)}" value="${esc(val)}" placeholder="${esc(tf.placeholder || "")}"/>`;
        } else {
          html += esc(val || "—");
        }
        html += "</td></tr>";
      });
      html += "</tbody></table>";
    }
    const items = block.items || [];
    if (!items.length) return html;
    html += '<table class="vei-doc-table vei-doc-check-table"><thead><tr><th>Item</th>';
    ["B", "R", "D", "S", "I"].forEach((h) => {
      html += `<th class="vei-doc-cls-h">${h}</th>`;
    });
    html += "</tr></thead><tbody>";
    items.forEach((it) => {
      const kind = it.kind || "classify";
      if (kind === "text") {
        const val = formExtras[it.key] || "";
        html += `<tr><td colspan="6"><strong>${esc(it.label)}:</strong> `;
        if (editable) {
          html += `<input type="text" class="vei-text-field vei-doc-inline-field" data-extra-key="${esc(it.key)}" value="${esc(val)}" placeholder="${esc(it.placeholder || "")}" style="max-width:280px"/>`;
        } else {
          html += esc(val || "—");
        }
        html += "</td></tr>";
        return;
      }
      if (kind === "number") {
        html += renderDocNumberRow(it, formExtras, editable);
        return;
      }
      if (kind === "choice" || kind === "pick") {
        html += renderDocChoiceRow(it, formExtras, editable);
        html += renderDocItemExtras(it, formExtras, editable);
        return;
      }
      if (kind !== "classify") return;
      if (it.requiresCalotas && String(formExtras.calota_possui || "").toUpperCase() !== "SIM") {
        return;
      }
      html += renderDocClassifyRow(it, draft, helpers, editable);
      html += renderDocItemExtras(it, formExtras, editable);
    });
    html += "</tbody></table>";
    return html;
  }

  function buildChecklistSection(helpers, draft, detailItems) {
    const variant = draft?.inspectionVariant || "LEVE";
    const cfg = helpers.getVariantConfig ? helpers.getVariantConfig(variant) : null;
    const cards = cfg?.cards || helpers.INSPECTION_CARDS || [];
    const checklist = cfg?.checklist || helpers.CHECKLIST || [];
    const formExtras = draft.formExtras || {};

    let html =
      '<p class="vei-doc-legend" style="margin:0 0 10px;font-size:8.5pt;text-align:center;border:1px solid #cbd5e1;padding:6px;background:#f8fafc">' +
      "<strong>Legenda:</strong> B — Bom · R — Regular · D — Danificado · S — Sem Teste · I — Inexistente · SA — Sem acesso – veículo trancado</p>";
    if (String(formExtras.ini_trancado || "").toUpperCase() === "SIM") {
      html +=
        '<p class="vei-doc-locked-banner" style="margin:0 0 10px;padding:8px;background:#fff7ed;border:1px solid #fdba74;font-weight:700">VEÍCULO TRANCADO: SIM</p>';
    }
    if (String(formExtras.calota_possui || "").toUpperCase() === "NAO") {
      html +=
        '<p style="margin:0 0 10px;padding:8px;background:#f8fafc;border:1px solid #cbd5e1;font-weight:700">CALOTAS: INEXISTENTE</p>';
    }

    cards.forEach((card, cardIdx) => {
      html += `<div class="vei-doc-card">`;
      html += `<h4 class="vei-doc-card-title">${esc(cardIdx + 1)}. ${esc(card.title)}</h4>`;
      card.blocks.forEach((block, blockIdx) => {
        if (block.title) {
          html += `<h5 class="vei-doc-block-title">${esc(block.title)}</h5>`;
        } else if (blockIdx > 0 && card.blocks.length > 1) {
          html += `<h5 class="vei-doc-block-title">Bloco ${blockIdx + 1}</h5>`;
        }
        html += renderDocBlockItems(block, draft, helpers, false);
      });
      html += "</div>";
    });

    const knownKeys = new Set(checklist.filter((it) => it.kind === "classify").map((it) => it.key));
    const legacy = (detailItems || []).filter((it) => it.item_key && !knownKeys.has(it.item_key));
    if (legacy.length) {
      html += `<div class="vei-doc-card"><h4 class="vei-doc-card-title">Itens (registro anterior)</h4>`;
      html += '<table class="vei-doc-table"><thead><tr><th>Item</th><th>Categoria</th><th>Classificação</th></tr></thead><tbody>';
      legacy.forEach((it) => {
        html += `<tr><td>${esc(it.item_label || it.item_key)}</td><td>${esc(it.category || "—")}</td><td class="cls">${esc(classificationLabel(it.classification))}</td></tr>`;
      });
      html += "</tbody></table></div>";
    }

    return html;
  }

  function buildChecklistSectionEditable(helpers, draft) {
    const variant = draft?.inspectionVariant || "LEVE";
    const cfg = helpers.getVariantConfig ? helpers.getVariantConfig(variant) : null;
    const cards = cfg?.cards || helpers.INSPECTION_CARDS || [];
    const formExtras = draft.formExtras || {};
    const classifications = helpers.CLASSIFICATIONS || [
      { id: "BOM", label: "Bom" },
      { id: "REGULAR", label: "Regular" },
      { id: "DANIFICADO", label: "Danificado" },
      { id: "SEM_TESTE", label: "Sem teste" },
      { id: "INEXISTENTE", label: "Inexistente" },
    ];
    const classShort = helpers.CLASS_SHORT || classificationShort;

    let html =
      '<p class="vei-doc-legend" style="margin:0 0 10px;font-size:8.5pt;text-align:center;border:1px solid #cbd5e1;padding:6px;background:#f8fafc">' +
      "<strong>Legenda:</strong> B — Bom · R — Regular · D — Danificado · S — Sem Teste · I — Inexistente · SA — Sem acesso – veículo trancado</p>";

    cards.forEach((card, cardIdx) => {
      html += `<div class="vei-doc-card">`;
      html += `<h4 class="vei-doc-card-title">${esc(cardIdx + 1)}. ${esc(card.title)}</h4>`;
      card.blocks.forEach((block, blockIdx) => {
        if (block.title) {
          html += `<h5 class="vei-doc-block-title">${esc(block.title)}</h5>`;
        } else if (blockIdx > 0 && card.blocks.length > 1) {
          html += `<h5 class="vei-doc-block-title">Bloco ${blockIdx + 1}</h5>`;
        }
        html += renderDocBlockItems(block, draft, helpers, true);
      });
      html += "</div>";
    });

    return html;
  }

  function itemKeyFromDamagePhoto(p) {
    if (p?.item_key) return String(p.item_key);
    const type = String(p?.photo_type || p?.type || "");
    const m = type.match(/^avaria_item_(.+)$/i);
    return m ? m[1] : "";
  }

  function buildGroupedItemDamagePhotosHtml(photos, draft) {
    const groups = new Map();
    (photos || []).forEach((p) => {
      const key = itemKeyFromDamagePhoto(p);
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    if (!groups.size) return "";
    let html = '<section class="vei-doc-section"><h3>Fotos dos itens danificados</h3>';
    groups.forEach((list, key) => {
      const label =
        (draft && global.vehicleEntryInspection?.labelForItemKey?.(draft, key)) ||
        checklistItemLabel(key) ||
        key;
      html += '<div class="vei-doc-photo-group">';
      html += `<h5>ITEM: ${esc(String(label).toUpperCase())}</h5>`;
      html += "<p>STATUS: DANIFICADO</p>";
      html += buildPhotoGrid(
        list.map((p, idx) => ({
          label: `Foto ${idx + 1}`,
          url: p.url,
        }))
      );
      html += "</div>";
    });
    html += "</section>";
    return html;
  }

  function buildItemDamagePhotosSection(detail, draft) {
    const photos = (detail?.photos || []).filter((p) => {
      const type = String(p.photo_type || "");
      if (type === "avaria_extra" || /^avaria_extra/i.test(type)) return false;
      return type.startsWith("avaria_item_") || p.item_key || p.photo_category === "ITEM_DANIFICADO";
    });
    return buildGroupedItemDamagePhotosHtml(photos, draft);
  }

  function buildDamagesSection(draft, photosByDamage) {
    if (!draft.damages?.length) {
      return '<p style="margin:0;color:#64748b">Nenhuma avaria registrada no checklist.</p>';
    }
    return draft.damages
      .map((d, idx) => {
        const linked = photosByDamage[d.id] || photosByDamage[idx] || [];
        const photoHtml = linked.length
          ? buildPhotoGrid(linked.map((p) => ({ label: formatDamagePhotoLabel(p, d), url: p.url })))
          : d.photoPreview
            ? buildPhotoGrid([{ label: formatDamagePhotoLabel({ label: d.area_label }, d), url: d.photoPreview }])
            : "";
        return (
          `<div class="vei-doc-damage">` +
          `<strong>AVARIA — ${esc(String(d.area_label || d.item_key || "Área").replace(/^avaria\s*[—\-]\s*/i, ""))}</strong>` +
          (d.severity ? `<div><em>Gravidade:</em> ${esc(d.severity)}</div>` : "") +
          (d.description ? `<div><em>Descrição:</em> ${esc(d.description)}</div>` : "") +
          (d.notes ? `<div><em>Observação:</em> ${esc(d.notes)}</div>` : "") +
          photoHtml +
          `</div>`
        );
      })
      .join("");
  }

  function isUsablePhotoUrl(url) {
    const u = String(url || "").trim();
    return /^https?:/i.test(u) || u.indexOf("data:") === 0;
  }

  function photosRemovedNotice() {
    return '<p class="vei-doc-photos-removed">Fotos removidas</p>';
  }

  function renderPhotoCell(label, url) {
    const img = isUsablePhotoUrl(url)
      ? `<img src="${esc(url)}" alt="${esc(label)}" crossorigin="anonymous" loading="eager" onerror="this.parentNode.innerHTML='<span class=\\'vei-doc-photo-empty\\'>Fotos removidas</span>'"/>`
      : `<span class="vei-doc-photo-empty">Fotos removidas</span>`;
    return (
      `<div class="vei-doc-photo-cell">` +
      `<p class="vei-doc-photo-label">${esc(label)}</p>` +
      `<div class="vei-doc-photo-frame">${img}</div>` +
      `</div>`
    );
  }

  function buildPhotoGrid(cells) {
    const usable = (cells || []).filter((c) => isUsablePhotoUrl(c && c.url));
    if (!usable.length) return "";
    const rows = [];
    for (let i = 0; i < usable.length; i += PHOTO_GRID_COLUMNS) {
      const slice = usable.slice(i, i + PHOTO_GRID_COLUMNS);
      rows.push(
        `<div class="vei-doc-photo-row">${slice.map((c) => renderPhotoCell(c.label, c.url)).join("")}</div>`
      );
    }
    return `<div class="vei-doc-photo-grid">${rows.join("")}</div>`;
  }

  function organizePhotos(photos, damages) {
    const standardOrder = global.vehicleEntryInspectionPhotosMobile?.STANDARD_SLOTS || [];
    const standardKeys = new Set([...Object.keys(PHOTO_LABEL_PT), ...standardOrder.map((s) => s.key)]);

    const standard = [];
    const extraDamage = [];
    const checklistDamage = [];
    const other = [];

    (photos || []).forEach((p) => {
      const entry = {
        url: p.url || "",
        label: p.photo_label || p.file_name || "",
        type: p.photo_type || "",
        damage_id: p.damage_id || null,
        photo_label: p.photo_label || "",
        file_name: p.file_name || "",
        storage_path: p.storage_path || "",
        item_key: p.item_key || "",
        photo_type: p.photo_type || "",
      };
      if (entry.type === "avaria_extra" || /^avaria_extra/i.test(entry.type)) {
        extraDamage.push({ ...entry, label: formatDamagePhotoLabel(entry) });
      } else if (
        entry.damage_id ||
        String(entry.type || "").startsWith("avaria_item_") ||
        entry.item_key
      ) {
        checklistDamage.push(entry);
      } else {
        const inferredType = inferPhotoType(entry.type, entry.label, entry);
        if (inferredType && (standardKeys.has(inferredType) || PHOTO_LABEL_PT[inferredType])) {
          standard.push({
            ...entry,
            type: inferredType,
            label: resolveStandardPhotoLabel(inferredType, entry.label, entry),
            order: standardOrder.findIndex((s) => s.key === inferredType),
          });
        } else {
          other.push({ ...entry, label: resolveStandardPhotoLabel(entry.type, entry.label, entry) });
        }
      }
    });

    standard.sort((a, b) => (a.order < 0 ? 999 : a.order) - (b.order < 0 ? 999 : b.order));

    const photosByDamage = {};
    const photosByItem = {};
    checklistDamage.forEach((p) => {
      const itemKey = itemKeyFromDamagePhoto(p);
      const key = itemKey || p.damage_id || "item";
      const damage = (damages || []).find((d) => d.id === p.damage_id || d.item_key === itemKey);
      const labeled = { ...p, label: formatDamagePhotoLabel(p, damage) };
      if (!photosByDamage[p.damage_id || key]) photosByDamage[p.damage_id || key] = [];
      if (p.damage_id) photosByDamage[p.damage_id].push(labeled);
      if (!photosByItem[key]) photosByItem[key] = [];
      photosByItem[key].push(labeled);
    });

    (damages || []).forEach((d, idx) => {
      if (!photosByDamage[d.id] && d.photoPreview) {
        photosByDamage[d.id || idx] = [
          { url: d.photoPreview, label: formatDamagePhotoLabel({ label: d.area_label }, d) },
        ];
      }
    });

    return { standard, extraDamage, other, photosByDamage };
  }

  /** Fotos para a tela de consulta (sem wrapper de seção do PDF). */
  function buildViewPhotosHtml(detail) {
    injectStylesOnce();
    const { standard, extraDamage, other } = organizePhotos(detail?.photos, detail?.damages);
    let html = "";
    const standardHtml = buildPhotoGrid(standard);
    if (standardHtml) html += standardHtml;
    const otherHtml = buildPhotoGrid(other);
    if (otherHtml) {
      html +=
        '<p class="vei-doc-subsection-title" style="margin:12px 0 6px;font-size:11px;font-weight:700;color:#475569">Outras fotografias</p>' +
        otherHtml;
    }
    const itemPhotos = (detail?.photos || []).filter((p) => {
      const type = String(p.photo_type || "");
      if (type === "avaria_extra" || /^avaria_extra/i.test(type)) return false;
      if (!isUsablePhotoUrl(p.url)) return false;
      return type.startsWith("avaria_item_") || p.item_key || p.photo_category === "ITEM_DANIFICADO";
    });
    if (itemPhotos.length) {
      html += buildGroupedItemDamagePhotosHtml(itemPhotos, null);
    }
    const extraHtml = buildPhotoGrid(extraDamage);
    if (extraHtml) {
      html +=
        '<p class="vei-doc-subsection-title" style="margin:12px 0 6px;font-size:11px;font-weight:700;color:#475569">Fotos adicionais de avarias</p>' +
        extraHtml;
    }
    return html || photosRemovedNotice();
  }

  function buildPrintHtml(options) {
    injectStylesOnce();
    const { vehicle, ctx, inspection, detail, draft, helpers } = options;
    const h = helpers || {};
    const fmt = h.fmtDateTime || fmtDateTime;
    const rDiagram = h.renderDiagramForPrint || h.renderDiagram;

    const titleNum = inspection?.inspection_number ? ` nº ${inspection.inspection_number}` : "";
    const { standard, extraDamage, other, photosByDamage } = organizePhotos(detail?.photos, detail?.damages);

    const normalizedDraft = {
      ...draft,
      inspectionVariant: draft.inspectionVariant || inspection?.inspection_variant || "LEVE",
      formExtras: draft.formExtras || inspection?.form_extras || {},
      diagramMarkers:
        global.vehicleEntryInspection?.normalizeDiagramMarkers?.(draft.diagramMarkers) ||
        draft.diagramMarkers ||
        [],
    };

    const rpfNome =
      vehicle?.responsavel_financeiro_nome || partnerName(ctx, vehicle?.responsavel_financeiro_id);
    const leiloeiro = partnerName(ctx, vehicle?.leiloeiro_id);

    let vehicleGrid =
      metaField("Placa", vehicle?.placa) +
      metaField("Marca", vehicle?.marca) +
      metaField("Modelo", vehicle?.modelo) +
      metaField("Ano", vehicle?.ano) +
      metaField("Cor", vehicle?.cor) +
      metaField("Chassi", vehicle?.chassi) +
      metaField("Data de entrada", fmt(vehicle?.data_entrada)) +
      metaField("Data de saída", vehicle?.data_saida ? fmt(vehicle?.data_saida) : "—") +
      metaField("RPV (localizador)", partnerName(ctx, vehicle?.localizador_id)) +
      metaField("RPF (responsável financeiro)", rpfNome) +
      metaField("Leiloeiro", leiloeiro !== "—" ? leiloeiro : null) +
      destinacaoVehicleGrid(vehicle);

    if (vehicle?.vistoria_km) vehicleGrid += metaField("Quilometragem (cadastro LV)", vehicle.vistoria_km);
    if (vehicle?.observacoes) vehicleGrid += metaField("Observações do veículo", vehicle.observacoes);

    const variantLabel = h.getVariantConfig
      ? h.getVariantConfig(normalizedDraft.inspectionVariant).label
      : normalizedDraft.inspectionVariant || "Leve";

    const inspGrid =
      metaField("Nº da vistoria", inspection?.inspection_number) +
      metaField("Tipo de vistoria", variantLabel) +
      metaField("ID da vistoria", inspection?.id) +
      metaField("Data da vistoria", fmt(inspection?.completed_at)) +
      metaField("Responsável pela vistoria", inspection?.completed_by_name) +
      metaField("Tipo", inspection?.inspection_type || "ENTRADA") +
      metaField("Status", "CONCLUÍDA") +
      (String(normalizedDraft.formExtras?.ini_trancado || "").toUpperCase() === "SIM"
        ? metaField("Veículo trancado", "SIM")
        : "");

    const checklistHtml = buildChecklistSection(h, normalizedDraft, detail?.items);
    const damagesHtml = buildDamagesSection(normalizedDraft, photosByDamage);

    const diagramHtml =
      typeof rDiagram === "function"
        ? `<div class="vei-doc-diagram">${rDiagram(normalizedDraft, true)}</div>`
        : "";

    const standardPhotosHtml = buildPhotoGrid(standard);
    const extraPhotosHtml = buildPhotoGrid(extraDamage);
    const otherPhotosHtml = buildPhotoGrid(other);
    const itemPhotosHtml = buildItemDamagePhotosSection(detail, normalizedDraft);
    const photoSectionHtml =
      standardPhotosHtml || otherPhotosHtml || extraPhotosHtml || itemPhotosHtml
        ? `${standardPhotosHtml || otherPhotosHtml ? `<section class="vei-doc-section"><h3>Registro fotográfico</h3>${standardPhotosHtml}${otherPhotosHtml ? `<h4 style="margin-top:12px">Outras fotografias</h4>${otherPhotosHtml}` : ""}</section>` : ""}${itemPhotosHtml}${extraPhotosHtml ? `<section class="vei-doc-section"><h3>Fotos adicionais de avarias</h3>${extraPhotosHtml}</section>` : ""}`
        : `<section class="vei-doc-section"><h3>Registro fotográfico</h3>${photosRemovedNotice()}</section>`;

    return (
      `<div class="vei-doc vei-print-root" id="veiPrintDocument">` +
      `<header class="vei-doc-header">` +
      `<img class="vei-doc-logo" src="${LOGO_SRC}" alt="AMPLIGUARD"/>` +
      `<h2 class="vei-doc-title">Vistoria Eletrônica</h2>` +
      `<p class="vei-doc-subtitle">Vistoria de entrada${esc(titleNum)} · ${esc(fmt(inspection?.completed_at))}</p>` +
      `</header>` +
      `<section class="vei-doc-section"><h3>Identificação da vistoria</h3><div class="vei-doc-grid">${inspGrid}</div></section>` +
      `<section class="vei-doc-section"><h3>Identificação do veículo</h3><div class="vei-doc-grid">${vehicleGrid}</div></section>` +
      `<section class="vei-doc-section vei-doc-section-checklist"><h3>Itens da vistoria</h3>${checklistHtml}</section>` +
      (typeof rDiagram === "function"
        ? `<section class="vei-doc-section"><h3>Diagrama de avarias — 4 vistas</h3>${diagramHtml}</section>`
        : "") +
      `<section class="vei-doc-section"><h3>Avarias registradas</h3>${damagesHtml}</section>` +
      (normalizedDraft.generalNotes
        ? `<section class="vei-doc-section"><h3>Observações gerais da vistoria</h3><div class="vei-doc-notes">${esc(normalizedDraft.generalNotes)}</div></section>`
        : "") +
      photoSectionHtml +
      `<section class="vei-doc-section vei-doc-withdrawal">` +
      `<h3>Termo de retirada do veículo</h3>` +
      `<p>Declaro, para os devidos fins, que estou retirando o veículo identificado nesta vistoria, responsabilizando-me pelo recebimento do veículo na data abaixo indicada.</p>` +
      `<div class="vei-doc-field-line"><label>Nome completo:</label><div class="vei-doc-line">${
        String(vehicle?.destinacao || "").toUpperCase() === "RESTITUICAO"
          ? esc(vehicle?.restituicao_responsavel_nome || "")
          : ""
      }</div></div>` +
      `<div class="vei-doc-field-line"><label>CPF:</label><div class="vei-doc-line"></div></div>` +
      `<div class="vei-doc-field-line"><label>Data da retirada:</label><div class="vei-doc-line">____ / ____ / ______</div></div>` +
      `<div class="vei-doc-field-line"><label>Assinatura do responsável:</label><div class="vei-doc-sign-line"></div></div>` +
      `</section>` +
      `</div>`
    );
  }

  function buildEditablePrintHtml(options) {
    injectStylesOnce();
    const { vehicle, ctx, inspection, detail, draft, helpers, diagramHtml, mobilePhotosHtml, itemDamagePhotosHtml, finalizeLabel } =
      options;
    const h = helpers || {};
    const fmt = h.fmtDateTime || fmtDateTime;

    const titleNum = inspection?.inspection_number ? ` nº ${inspection.inspection_number}` : "";
    const { standard, extraDamage, other, photosByDamage } = organizePhotos(detail?.photos, detail?.damages);

    const normalizedDraft = {
      ...draft,
      inspectionVariant: draft.inspectionVariant || inspection?.inspection_variant || "LEVE",
      formExtras: draft.formExtras || inspection?.form_extras || {},
      diagramMarkers:
        global.vehicleEntryInspection?.normalizeDiagramMarkers?.(draft.diagramMarkers) ||
        draft.diagramMarkers ||
        [],
    };

    const rpfNome =
      vehicle?.responsavel_financeiro_nome || partnerName(ctx, vehicle?.responsavel_financeiro_id);
    const leiloeiro = partnerName(ctx, vehicle?.leiloeiro_id);

    let vehicleGrid =
      metaField("Placa", vehicle?.placa) +
      metaField("Marca", vehicle?.marca) +
      metaField("Modelo", vehicle?.modelo) +
      metaField("Ano", vehicle?.ano) +
      metaField("Cor", vehicle?.cor) +
      metaField("Chassi", vehicle?.chassi) +
      metaField("Data de entrada", fmt(vehicle?.data_entrada)) +
      metaField("Data de saída", vehicle?.data_saida ? fmt(vehicle?.data_saida) : "—") +
      metaField("RPV (localizador)", partnerName(ctx, vehicle?.localizador_id)) +
      metaField("RPF (responsável financeiro)", rpfNome) +
      metaField("Leiloeiro", leiloeiro !== "—" ? leiloeiro : null) +
      destinacaoVehicleGrid(vehicle);

    if (vehicle?.vistoria_km) vehicleGrid += metaField("Quilometragem (cadastro LV)", vehicle.vistoria_km);
    if (vehicle?.observacoes) vehicleGrid += metaField("Observações do veículo", vehicle.observacoes);

    const variantLabel = h.getVariantConfig
      ? h.getVariantConfig(normalizedDraft.inspectionVariant).label
      : normalizedDraft.inspectionVariant || "Leve";

    const inspGrid =
      metaField("Nº da vistoria", inspection?.inspection_number) +
      metaField("Tipo de vistoria", variantLabel) +
      metaField("ID da vistoria", inspection?.id) +
      metaField("Data da vistoria", fmt(inspection?.completed_at)) +
      metaField("Responsável pela vistoria", inspection?.completed_by_name) +
      metaField("Tipo", inspection?.inspection_type || "ENTRADA") +
      metaField("Status", "CONCLUÍDA") +
      (String(normalizedDraft.formExtras?.ini_trancado || "").toUpperCase() === "SIM"
        ? metaField("Veículo trancado", "SIM")
        : "");

    const checklistHtml = `<div id="veiDocChecklistHost">${buildChecklistSectionEditable(h, normalizedDraft)}</div>`;
    const damagesHtml = buildDamagesSection(normalizedDraft, photosByDamage);

    const diagramSection =
      diagramHtml != null
        ? `<section class="vei-doc-section"><h3>Diagrama de avarias — 4 vistas</h3><div class="vei-doc-diagram" id="veiDocDiagramHost">${diagramHtml}</div></section>`
        : "";

    const standardPhotosHtml = buildPhotoGrid(standard);
    const extraPhotosHtml = buildPhotoGrid(extraDamage);
    const otherPhotosHtml = buildPhotoGrid(other);

    const notesVal = normalizedDraft.generalNotes || "";

    return (
      `<div class="vei-doc vei-doc-edit vei-print-root" id="veiPrintDocument">` +
      `<header class="vei-doc-header">` +
      `<img class="vei-doc-logo" src="${LOGO_SRC}" alt="AMPLIGUARD"/>` +
      `<h2 class="vei-doc-title">Vistoria Eletrônica</h2>` +
      `<p class="vei-doc-subtitle">Editar vistoria de entrada${esc(titleNum)} · ${esc(fmt(inspection?.completed_at))}</p>` +
      `</header>` +
      `<section class="vei-doc-section"><h3>Identificação da vistoria</h3><div class="vei-doc-grid">${inspGrid}</div></section>` +
      `<section class="vei-doc-section"><h3>Identificação do veículo</h3><div class="vei-doc-grid">${vehicleGrid}</div></section>` +
      `<section class="vei-doc-section vei-doc-section-checklist"><h3>Itens da vistoria</h3>${checklistHtml}</section>` +
      diagramSection +
      `<section class="vei-doc-section"><h3>Avarias registradas</h3>${damagesHtml}</section>` +
      `<section class="vei-doc-section"><h3>Observações gerais da vistoria</h3>` +
      `<textarea class="vei-doc-notes-edit vei-notes" id="veiGeneralNotes" placeholder="Informações adicionais…">${esc(notesVal)}</textarea></section>` +
      (mobilePhotosHtml
        ? `<section class="vei-doc-section"><h3>Registro fotográfico</h3><div id="veiDocMobilePhotosHost">${mobilePhotosHtml}</div></section>`
        : `<section class="vei-doc-section"><h3>Registro fotográfico</h3>${standardPhotosHtml || otherPhotosHtml ? `${standardPhotosHtml}${otherPhotosHtml ? `<h4 style="margin-top:12px">Outras fotografias</h4>${otherPhotosHtml}` : ""}` : photosRemovedNotice()}</section>`) +
      (itemDamagePhotosHtml
        ? `<section class="vei-doc-section"><h3>Fotos dos itens danificados e fotos adicionais de avarias</h3><div id="veiDocItemDamagePhotosHost">${itemDamagePhotosHtml}</div></section>`
        : buildItemDamagePhotosSection(detail, normalizedDraft) +
          (extraPhotosHtml
            ? `<section class="vei-doc-section"><h3>Fotos adicionais de avarias</h3>${extraPhotosHtml}</section>`
            : "")) +
      `<section class="vei-doc-section vei-doc-withdrawal">` +
      `<h3>Termo de retirada do veículo</h3>` +
      `<p>Declaro, para os devidos fins, que estou retirando o veículo identificado nesta vistoria, responsabilizando-me pelo recebimento do veículo na data abaixo indicada.</p>` +
      `<div class="vei-doc-field-line"><label>Nome completo:</label><div class="vei-doc-line">${
        String(vehicle?.destinacao || "").toUpperCase() === "RESTITUICAO"
          ? esc(vehicle?.restituicao_responsavel_nome || "")
          : ""
      }</div></div>` +
      `<div class="vei-doc-field-line"><label>CPF:</label><div class="vei-doc-line"></div></div>` +
      `<div class="vei-doc-field-line"><label>Data da retirada:</label><div class="vei-doc-line">____ / ____ / ______</div></div>` +
      `<div class="vei-doc-field-line"><label>Assinatura do responsável:</label><div class="vei-doc-sign-line"></div></div>` +
      `</section>` +
      `</div>` +
      '<div class="vei-actions vei-no-print">' +
      `<button type="button" id="veiFinalizeBtn">${esc(finalizeLabel || "Salvar vistoria")}</button>` +
      '<button type="button" class="secondary" id="veiModalCloseInner">Cancelar</button>' +
      "</div>"
    );
  }

  async function printDocument(sourceRoot, inspection) {
    const root = sourceRoot || document.getElementById("veiPrintDocument") || document.querySelector(".vei-print-root");
    if (!root) {
      alert("Documento da vistoria não encontrado.");
      return;
    }

    await waitForImages(root);

    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.title = "Impressão da vistoria";
    iframe.style.cssText =
      "position:fixed;left:-9999px;top:0;width:210mm;min-height:297mm;height:auto;border:0;opacity:0;pointer-events:none;z-index:-1;overflow:visible;";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      iframe.remove();
      alert("Não foi possível preparar a impressão.");
      return;
    }

    const title = `Vistoria ${inspection?.inspection_number || ""}`.trim();

    doc.open();
    doc.write("<!DOCTYPE html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">");
    doc.write(`<title>${esc(title || "Vistoria Eletrônica")}</title>`);
    doc.write(`<style>${getPrintStylesheet()}</style>`);
    doc.write("</head><body>");
    doc.write(root.outerHTML);
    doc.write("</body></html>");
    doc.close();

    await waitForImages(doc.body);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const laudoSheet = doc.querySelector(".vei-laudo-sheet");
    if (laudoSheet) {
      const pageH = Math.round(((297 - 12) * 96) / 25.4);
      if (laudoSheet.scrollHeight > pageH) laudoSheet.style.zoom = String(pageH / laudoSheet.scrollHeight);
    }

    const cleanup = () => {
      try {
        iframe.remove();
      } catch (e) {
        /* ignore */
      }
    };

    win.addEventListener("afterprint", cleanup, { once: true });
    setTimeout(cleanup, 120000);

    win.focus();
    win.print();
  }

  async function prepareCaptureRoot(sourceRoot) {
    await waitForImages(sourceRoot);

    const host = document.createElement("div");
    host.id = "veiPdfCaptureHost";
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = [
      "position:fixed",
      "left:-20000px",
      "top:0",
      `width:${A4_WIDTH_PX}px`,
      "height:auto",
      "max-height:none",
      "overflow:visible",
      "background:#fff",
      "z-index:-1",
      "pointer-events:none",
    ].join(";");

    const clone = sourceRoot.cloneNode(true);
    clone.id = "veiPdfCaptureClone";
    clone.classList.add("vei-doc-export-mode");
    host.appendChild(clone);
    document.body.appendChild(host);

    await waitForImages(host);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    return { host, root: clone };
  }

  async function captureDocumentCanvas(root, html2canvas) {
    const w = Math.max(1, Math.ceil(root.scrollWidth || root.offsetWidth || A4_WIDTH_PX));
    const h = Math.max(1, Math.ceil(root.scrollHeight || root.offsetHeight || 1));
    let scale = Math.min(2, (global.devicePixelRatio || 1) * 1.5);
    const cap = CANVAS_MAX_SIDE / Math.max(w, h, 1);
    if (scale > cap) scale = Math.max(0.4, cap);

    const baseOpts = {
      backgroundColor: "#ffffff",
      useCORS: true,
      allowTaint: false,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    };

    if (h * scale <= CANVAS_MAX_SIDE) {
      return html2canvas(root, {
        ...baseOpts,
        scale,
        width: w,
        height: h,
        windowWidth: w,
        windowHeight: h,
        onclone(clonedDoc) {
          const el = clonedDoc.getElementById(root.id) || clonedDoc.querySelector(".vei-doc-export-mode");
          if (!el || !el.style) return;
          el.style.overflow = "visible";
          el.style.height = "auto";
          el.style.maxHeight = "none";
        },
      });
    }

    const blocks = root.querySelectorAll(":scope > header, :scope > section");
    if (!blocks.length) {
      scale = CANVAS_MAX_SIDE / h;
      return html2canvas(root, {
        ...baseOpts,
        scale,
        width: w,
        height: h,
        windowWidth: w,
        windowHeight: h,
      });
    }

    const canvases = [];
    for (const block of blocks) {
      const bh = Math.max(1, block.scrollHeight || block.offsetHeight);
      const bw = Math.max(1, block.scrollWidth || block.offsetWidth || w);
      let blockScale = scale;
      if (bh * blockScale > CANVAS_MAX_SIDE) {
        blockScale = CANVAS_MAX_SIDE / bh;
      }
      const c = await html2canvas(block, {
        ...baseOpts,
        scale: blockScale,
        width: bw,
        height: bh,
        windowWidth: bw,
        windowHeight: bh,
      });
      canvases.push(c);
    }

    const stitched = document.createElement("canvas");
    stitched.width = Math.max(...canvases.map((c) => c.width));
    stitched.height = canvases.reduce((sum, c) => sum + c.height, 0);
    const ctx = stitched.getContext("2d");
    if (!ctx) throw new Error("Falha ao compor canvas do PDF.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, stitched.width, stitched.height);
    let y = 0;
    canvases.forEach((c) => {
      ctx.drawImage(c, 0, y);
      y += c.height;
    });
    return stitched;
  }

  function mergeAlignedAtomRanges(atomRanges, yTol) {
    const tol = yTol == null ? 12 : yTol;
    const sorted = (atomRanges || [])
      .map((a) => ({ top: Number(a.top), bottom: Number(a.bottom) }))
      .filter((a) => Number.isFinite(a.top) && Number.isFinite(a.bottom) && a.bottom > a.top)
      .sort((a, b) => a.top - b.top || a.bottom - b.bottom);
    const out = [];
    sorted.forEach((a) => {
      const prev = out[out.length - 1];
      if (prev && Math.abs(a.top - prev.top) <= tol) {
        prev.top = Math.min(prev.top, a.top);
        prev.bottom = Math.max(prev.bottom, a.bottom);
      } else {
        out.push({ top: a.top, bottom: a.bottom });
      }
    });
    return out;
  }

  function computeSafePageCuts(atomRanges, pageHeight, totalHeight, minKeep) {
    const keep = minKeep == null ? 24 : minKeep;
    const height = Math.max(1, Number(pageHeight) || 1);
    const total = Math.max(0, Number(totalHeight) || 0);
    const atoms = mergeAlignedAtomRanges(atomRanges);
    const cuts = [0];
    if (total <= height) return cuts;
    let pageStart = 0;
    let guard = 0;
    while (total - pageStart > height + 1 && guard < 80) {
      guard += 1;
      const idealEnd = Math.min(pageStart + height, total);
      let cut = idealEnd;
      for (let i = 0; i < atoms.length; i++) {
        const top = atoms[i].top;
        const bottom = atoms[i].bottom;
        if (bottom <= pageStart + 1) continue;
        if (top >= idealEnd - 1) continue;
        const straddles = top < idealEnd && bottom > idealEnd;
        if (!straddles) continue;
        const atomH = bottom - top;
        if (atomH <= height && top > pageStart + 2) {
          cut = Math.min(cut, top);
        }
      }
      if (cut <= pageStart + Math.min(keep, 8)) cut = idealEnd;
      if (cut <= pageStart) cut = Math.min(pageStart + height, total);
      if (cut >= total) break;
      cuts.push(cut);
      pageStart = cut;
    }
    return cuts;
  }

  function collectAtomRanges(root, scaleY) {
    if (!root || typeof root.getBoundingClientRect !== "function") return [];
    const rootRect = root.getBoundingClientRect();
    const scale = Number(scaleY) || 1;
    const toY = (el, edge) => {
      const r = el.getBoundingClientRect();
      const y = edge === "bottom" ? r.bottom : r.top;
      return (y - rootRect.top) * scale;
    };
    const nodes = [
      ...root.querySelectorAll(
        ".vei-doc-header, .vei-doc-card, .vei-doc-photo-row, .vei-doc-photo-cell, .vei-doc-damage, .vei-doc-diagram, .vei-doc-notes, .vei-doc-withdrawal, .vei-doc-grid, .vei-doc-section > h3, .vei-doc-section > h4"
      ),
    ];
    const ranges = nodes
      .map((el) => ({
        el,
        glueNext: /^(H3|H4)$/.test(el.tagName),
        top: toY(el, "top"),
        bottom: toY(el, "bottom"),
      }))
      .filter((a) => Number.isFinite(a.top) && Number.isFinite(a.bottom) && a.bottom > a.top)
      .sort((a, b) => a.top - b.top || a.bottom - b.bottom);

    const out = [];
    const used = new Set();
    for (let i = 0; i < ranges.length; i++) {
      if (used.has(i)) continue;
      const a = ranges[i];
      if (a.glueNext) {
        let nextIdx = -1;
        for (let j = i + 1; j < ranges.length; j++) {
          if (used.has(j) || ranges[j].glueNext) continue;
          if (ranges[j].top >= a.top - 2) {
            nextIdx = j;
            break;
          }
        }
        if (nextIdx >= 0 && ranges[nextIdx].top - a.bottom < 96) {
          out.push({ top: a.top, bottom: Math.max(a.bottom, ranges[nextIdx].bottom) });
          used.add(nextIdx);
          continue;
        }
      }
      out.push({ top: a.top, bottom: a.bottom });
    }
    return out;
  }

  async function downloadPdf(ctx, vehicle, inspection, detail) {
    const sourceRoot =
      document.getElementById("veiPrintDocument") || document.querySelector(".vei-print-root");
    if (!sourceRoot) {
      alert("Documento da vistoria não encontrado.");
      return;
    }

    const loadJsPdf = ctx?.loadJsPdf || global.loadJsPdf;
    const loadHtml2Canvas = ctx?.loadHtml2Canvas || global.loadHtml2Canvas;
    if (!loadJsPdf || !loadHtml2Canvas) {
      alert("Recursos de PDF indisponíveis. Atualize a página e tente novamente.");
      return;
    }

    const btn = document.getElementById("veiPdfBtn");
    const prev = btn?.textContent;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "A gerar PDF…";
    }

    let captureHost = null;
    try {
      await loadJsPdf();
      const jsPdfCtor = global.jspdf?.jsPDF;
      if (!jsPdfCtor) throw new Error("jsPDF indisponível");
      const html2canvas = await loadHtml2Canvas();

      const prepared = await prepareCaptureRoot(sourceRoot);
      captureHost = prepared.host;
      const captureRoot = prepared.root;

      const canvas = await captureDocumentCanvas(captureRoot, html2canvas);

      const doc = new jsPdfCtor({ unit: "pt", format: "a4", orientation: "portrait" });
      if (sourceRoot.querySelector?.(".vei-laudo-sheet") || sourceRoot.classList?.contains("vei-laudo-sheet")) {
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const margin = (6 / 25.4) * 72;
        const innerW = pageW - margin * 2;
        const innerH = pageH - margin * 2;
        const ratio = Math.min(innerW / canvas.width, innerH / canvas.height);
        const drawW = canvas.width * ratio;
        const drawH = canvas.height * ratio;
        doc.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", margin + (innerW - drawW) / 2, margin, drawW, drawH);
        doc.save(pdfFileName(vehicle, inspection));
        return;
      }
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const marginMm = 12;
      const margin = (marginMm / 25.4) * 72;
      const innerW = pageW - margin * 2;
      const innerH = pageH - margin * 2;
      const pxPerPt = canvas.width / innerW;
      const pageSlicePx = Math.max(1, Math.floor(innerH * pxPerPt));
      const scaleY = canvas.height / Math.max(1, captureRoot.scrollHeight || captureRoot.offsetHeight || 1);
      const atomRanges = collectAtomRanges(captureRoot, scaleY);
      const cuts = computeSafePageCuts(atomRanges, pageSlicePx, canvas.height, Math.round(pageSlicePx * 0.08));
      const pageCanvas = document.createElement("canvas");
      const pageCtx = pageCanvas.getContext("2d");
      if (!pageCtx) throw new Error("Falha ao preparar PDF.");

      pageCanvas.width = canvas.width;
      const slices = [];
      for (let i = 0; i < cuts.length; i++) {
        let start = Math.max(0, Math.floor(cuts[i]));
        const rawEnd = Math.min(canvas.height, Math.ceil(i + 1 < cuts.length ? cuts[i + 1] : canvas.height));
        while (rawEnd - start > pageSlicePx + 1) {
          slices.push({ start, end: start + pageSlicePx });
          start += pageSlicePx;
        }
        if (rawEnd > start) slices.push({ start, end: rawEnd });
      }
      if (!slices.length) slices.push({ start: 0, end: canvas.height });
      const totalPages = slices.length;

      for (let pageIndex = 0; pageIndex < slices.length; pageIndex++) {
        const sliceH = slices[pageIndex].end - slices[pageIndex].start;
        const offsetY = slices[pageIndex].start;
        pageCanvas.height = sliceH;
        pageCtx.fillStyle = "#ffffff";
        pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        pageCtx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);

        const drawW = innerW;
        const drawH = Math.min(sliceH / pxPerPt, innerH);
        const drawX = margin;
        const drawY = margin;

        if (pageIndex > 0) doc.addPage();
        doc.addImage(pageCanvas.toDataURL("image/jpeg", 0.92), "JPEG", drawX, drawY, drawW, Math.min(drawH, innerH));

        doc.setFontSize(8);
        doc.setTextColor(100);
        const footer = `Página ${pageIndex + 1} de ${totalPages} · Vistoria nº ${inspection?.inspection_number || "—"}`;
        doc.text(footer, pageW / 2, pageH - 14, { align: "center" });
      }

      doc.save(pdfFileName(vehicle, inspection));
    } catch (e) {
      console.error("vei pdf", e);
      alert("Não foi possível gerar o PDF. Tente imprimir ou use outro navegador.");
    } finally {
      captureHost?.remove();
      if (btn) {
        btn.disabled = false;
        btn.textContent = prev || "Baixar PDF";
      }
    }
  }

  global.vehicleEntryInspectionDocument = {
    injectStylesOnce,
    buildPrintHtml,
    buildEditablePrintHtml,
    buildChecklistSectionEditable,
    buildViewPhotosHtml,
    printDocument,
    downloadPdf,
    pdfFileName,
    inferPhotoType,
    resolveStandardPhotoLabel,
    formatDamagePhotoLabel,
    computeSafePageCuts,
    collectAtomRanges,
    mergeAlignedAtomRanges,
    buildPhotoGrid,
    PHOTO_GRID_COLUMNS,
  };
})(typeof window !== "undefined" ? window : globalThis);
