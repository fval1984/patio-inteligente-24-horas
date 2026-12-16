/**
 * Datas e horários no padrão brasileiro, independentes do idioma do navegador.
 * Fuso das operações locais: America/Recife.
 * Armazenamento interno permanece YYYY-MM-DD / ISO.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.datasBr = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const TZ = "America/Recife";
  const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const MONTHS = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function validYmd(y, m, d) {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function isCalendarYmd(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "").trim());
  }

  function partsInRecife(date) {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const bag = {};
    fmt.formatToParts(date).forEach((p) => {
      if (p.type !== "literal") bag[p.type] = p.value;
    });
    return {
      year: Number(bag.year),
      month: Number(bag.month),
      day: Number(bag.day),
      hour: Number(bag.hour),
      minute: Number(bag.minute),
      second: Number(bag.second),
    };
  }

  function ymdFromDate(date) {
    const p = partsInRecife(date);
    return p.year + "-" + pad(p.month) + "-" + pad(p.day);
  }

  function todayYmd(now) {
    const d = now instanceof Date ? now : now ? new Date(now) : new Date();
    if (Number.isNaN(d.getTime())) return ymdFromDate(new Date());
    return ymdFromDate(d);
  }

  function ymd(value) {
    if (value == null || value === "") return "";
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return "";
      return ymdFromDate(value);
    }
    const s = String(value).trim();
    if (!s) return "";
    if (isCalendarYmd(s)) return s;
    const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (br) {
      const d = Number(br[1]);
      const m = Number(br[2]);
      const y = Number(br[3]);
      return validYmd(y, m, d) ? y + "-" + pad(m) + "-" + pad(d) : "";
    }
    const prefix = s.match(/^(\d{4}-\d{2}-\d{2})/);
    const dt = new Date(s.includes("T") || s.includes(" ") ? s : prefix ? prefix[1] + "T12:00:00" : s);
    if (Number.isNaN(dt.getTime())) return prefix ? prefix[1] : "";
    if (prefix && !s.includes("T") && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) && s.length <= 10) return prefix[1];
    return ymdFromDate(dt);
  }

  function parseDate(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    let y;
    let m;
    let d;
    if (iso) {
      y = Number(iso[1]);
      m = Number(iso[2]);
      d = Number(iso[3]);
    } else if (br) {
      d = Number(br[1]);
      m = Number(br[2]);
      y = Number(br[3]);
    } else {
      return null;
    }
    if (!validYmd(y, m, d)) return null;
    return y + "-" + pad(m) + "-" + pad(d);
  }

  function parseDateTime(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const iso = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
    if (iso) {
      const day = parseDate(iso[1]);
      if (!day) return null;
      const hh = Number(iso[2]);
      const mm = Number(iso[3]);
      if (hh > 23 || mm > 59) return null;
      return day + "T" + pad(hh) + ":" + pad(mm);
    }
    const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2}))?$/);
    if (!br) return null;
    const day = parseDate(br[1] + "/" + br[2] + "/" + br[3]);
    if (!day) return null;
    const hh = br[4] == null ? 0 : Number(br[4]);
    const mm = br[5] == null ? 0 : Number(br[5]);
    if (hh > 23 || mm > 59) return null;
    return day + "T" + pad(hh) + ":" + pad(mm);
  }

  function formatDate(value) {
    if (value == null || value === "") return "-";
    const day = ymd(value);
    if (!day) return "-";
    const [y, m, d] = day.split("-");
    return d + "/" + m + "/" + y;
  }

  function formatTime(value) {
    if (value == null || value === "") return "";
    if (typeof value === "string" && /^\d{2}:\d{2}/.test(value.trim()) && value.trim().length <= 8) {
      return value.trim().slice(0, 5);
    }
    const dt = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(dt.getTime())) return "";
    const p = partsInRecife(dt);
    return pad(p.hour) + ":" + pad(p.minute);
  }

  function formatDateTime(value) {
    if (value == null || value === "") return "-";
    const s = String(value).trim();
    if (isCalendarYmd(s)) return formatDate(s);
    const local = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
    if (local && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
      return formatDate(local[1]) + " " + local[2] + ":" + local[3];
    }
    const dt = value instanceof Date ? value : new Date(s);
    if (Number.isNaN(dt.getTime())) return "-";
    return formatDate(dt) + " " + formatTime(dt);
  }

  function formatMonth(value) {
    const s = String(value || "").trim();
    const m = s.match(/^(\d{4})-(\d{2})$/);
    if (m) return m[2] + "/" + m[1];
    const br = s.match(/^(\d{2})\/(\d{4})$/);
    if (br) return br[1] + "/" + br[2];
    return "";
  }

  function parseMonth(value) {
    const s = String(value || "").trim();
    const iso = s.match(/^(\d{4})-(\d{2})$/);
    if (iso && Number(iso[2]) >= 1 && Number(iso[2]) <= 12) return iso[1] + "-" + iso[2];
    const br = s.match(/^(\d{2})\/(\d{4})$/);
    if (br && Number(br[1]) >= 1 && Number(br[1]) <= 12) return br[2] + "-" + br[1];
    return s ? null : "";
  }

  function maskDate(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 8);
    if (d.length <= 2) return d;
    if (d.length <= 4) return d.slice(0, 2) + "/" + d.slice(2);
    return d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
  }

  function maskDateTime(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 12);
    const date = maskDate(d.slice(0, 8));
    if (d.length <= 8) return date;
    const time = d.slice(8);
    if (time.length <= 2) return date + " " + time;
    return date + " " + time.slice(0, 2) + ":" + time.slice(2);
  }

  function maskMonth(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 6);
    if (d.length <= 2) return d;
    return d.slice(0, 2) + "/" + d.slice(2);
  }

  function nativeValue(input) {
    return HTMLInputElement.prototype ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(input) : input.value;
  }

  function setNativeValue(input, value) {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (desc && desc.set) desc.set.call(input, value);
    else input.value = value;
  }

  function viewText(input) {
    const raw = nativeValue(input);
    if (!raw) return "";
    if (input.type === "month") return formatMonth(raw);
    if (input.type === "datetime-local") {
      const parsed = parseDateTime(raw);
      if (!parsed) return "";
      return formatDate(parsed.slice(0, 10)) + " " + parsed.slice(11, 16);
    }
    return formatDate(raw);
  }

  function applyViewToNative(input, view) {
    const typed = String(view.value || "").trim();
    if (!typed) {
      setNativeValue(input, "");
      return true;
    }
    if (input.type === "month") {
      const parsed = parseMonth(typed);
      if (parsed == null) return false;
      setNativeValue(input, parsed);
      return true;
    }
    if (input.type === "datetime-local") {
      const parsed = parseDateTime(typed);
      if (parsed == null) return false;
      setNativeValue(input, parsed);
      return true;
    }
    const parsed = parseDate(typed);
    if (parsed == null) return false;
    setNativeValue(input, parsed);
    return true;
  }

  let openPop = null;

  function closePop() {
    if (openPop && openPop.parentNode) openPop.parentNode.removeChild(openPop);
    openPop = null;
  }

  function daysInMonth(y, m) {
    return new Date(y, m, 0).getDate();
  }

  function mondayIndex(y, m, d) {
    const wd = new Date(y, m - 1, d).getDay();
    return wd === 0 ? 6 : wd - 1;
  }

  function openCalendar(input, view) {
    closePop();
    const wrap = input.closest(".ag-data-wrap") || input.parentNode;
    const pop = document.createElement("div");
    pop.className = "ag-data-cal";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Calendário");
    const current = nativeValue(input);
    let y;
    let m;
    if (input.type === "month" && /^\d{4}-\d{2}$/.test(current)) {
      y = Number(current.slice(0, 4));
      m = Number(current.slice(5, 7));
    } else if (/^\d{4}-\d{2}-\d{2}/.test(current)) {
      y = Number(current.slice(0, 4));
      m = Number(current.slice(5, 7));
    } else {
      const today = todayYmd();
      y = Number(today.slice(0, 4));
      m = Number(today.slice(5, 7));
    }
    let hour = "00";
    let minute = "00";
    if (input.type === "datetime-local") {
      const tm = String(current).match(/T(\d{2}):(\d{2})/);
      if (tm) {
        hour = tm[1];
        minute = tm[2];
      } else {
        const p = partsInRecife(new Date());
        hour = pad(p.hour);
        minute = pad(p.minute);
      }
    }

    function commit(day) {
      if (input.type === "month") {
        setNativeValue(input, y + "-" + pad(m));
      } else if (input.type === "datetime-local") {
        setNativeValue(input, y + "-" + pad(m) + "-" + pad(day) + "T" + hour + ":" + minute);
      } else {
        setNativeValue(input, y + "-" + pad(m) + "-" + pad(day));
      }
      view.value = viewText(input);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      closePop();
    }

    function render() {
      const selected = nativeValue(input);
      let html =
        '<div class="ag-data-cal-head">' +
        '<button type="button" data-nav="-1" aria-label="Mês anterior">‹</button>' +
        "<strong>" +
        MONTHS[m - 1] +
        " de " +
        y +
        "</strong>" +
        '<button type="button" data-nav="1" aria-label="Próximo mês">›</button>' +
        "</div>";
      if (input.type === "month") {
        html += '<div class="ag-data-cal-months">';
        MONTHS.forEach((name, idx) => {
          const mm = pad(idx + 1);
          const on = selected === y + "-" + mm ? " is-selected" : "";
          html += '<button type="button" class="ag-data-cal-month' + on + '" data-month="' + mm + '">' + name.slice(0, 3) + "</button>";
        });
        html += "</div>";
      } else {
        html += '<div class="ag-data-cal-week">' + WEEKDAYS.map((w) => "<span>" + w + "</span>").join("") + "</div>";
        html += '<div class="ag-data-cal-grid">';
        const first = mondayIndex(y, m, 1);
        const total = daysInMonth(y, m);
        for (let i = 0; i < first; i++) html += "<span></span>";
        for (let d = 1; d <= total; d++) {
          const ymdDay = y + "-" + pad(m) + "-" + pad(d);
          const on = String(selected).slice(0, 10) === ymdDay ? " is-selected" : "";
          html += '<button type="button" class="ag-data-cal-day' + on + '" data-day="' + d + '">' + d + "</button>";
        }
        html += "</div>";
        if (input.type === "datetime-local") {
          html +=
            '<div class="ag-data-cal-time"><label>Hora <input data-hour type="text" inputmode="numeric" maxlength="2" value="' +
            hour +
            '" /></label><span>:</span><label>Min <input data-minute type="text" inputmode="numeric" maxlength="2" value="' +
            minute +
            '" /></label></div>';
        }
      }
      html +=
        '<div class="ag-data-cal-foot"><button type="button" data-today>Hoje</button><button type="button" data-clear>Limpar</button></div>';
      pop.innerHTML = html;
    }

    pop.addEventListener("click", (ev) => {
      const t = ev.target.closest("button");
      if (!t) return;
      ev.preventDefault();
      if (t.hasAttribute("data-nav")) {
        m += Number(t.getAttribute("data-nav"));
        if (m < 1) {
          m = 12;
          y -= 1;
        } else if (m > 12) {
          m = 1;
          y += 1;
        }
        render();
        return;
      }
      if (t.dataset.month) {
        m = Number(t.dataset.month);
        commit(1);
        return;
      }
      if (t.dataset.day) {
        const h = pop.querySelector("[data-hour]");
        const mi = pop.querySelector("[data-minute]");
        if (h) hour = pad(Math.min(23, Math.max(0, Number(h.value) || 0)));
        if (mi) minute = pad(Math.min(59, Math.max(0, Number(mi.value) || 0)));
        commit(Number(t.dataset.day));
        return;
      }
      if (t.hasAttribute("data-today")) {
        const today = todayYmd();
        y = Number(today.slice(0, 4));
        m = Number(today.slice(5, 7));
        const p = partsInRecife(new Date());
        hour = pad(p.hour);
        minute = pad(p.minute);
        if (input.type === "month") commit(1);
        else commit(Number(today.slice(8, 10)));
        return;
      }
      if (t.hasAttribute("data-clear")) {
        setNativeValue(input, "");
        view.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        closePop();
      }
    });

    render();
    document.body.appendChild(pop);
    openPop = pop;
    const rect = (wrap.getBoundingClientRect && wrap.getBoundingClientRect()) || input.getBoundingClientRect();
    const top = rect.bottom + window.scrollY + 4;
    const left = Math.min(rect.left + window.scrollX, window.scrollX + window.innerWidth - 280);
    pop.style.top = top + "px";
    pop.style.left = Math.max(8, left) + "px";
  }

  function syncView(input, view) {
    if (!input || !view || input === view) return;
    if (document.activeElement === view) {
      if (view.disabled !== input.disabled) view.disabled = input.disabled;
      if (view.readOnly !== input.readOnly) view.readOnly = input.readOnly;
      if (view.required !== input.required) view.required = input.required;
      return;
    }
    const next = viewText(input);
    if (view.value !== next) view.value = next;
    if (view.disabled !== input.disabled) view.disabled = input.disabled;
    if (view.readOnly !== input.readOnly) view.readOnly = input.readOnly;
    if (view.required !== input.required) view.required = input.required;
  }

  function enhanceInput(input) {
    if (!input || input.dataset.agDataBr === "1") return;
    const type = input.getAttribute("type");
    if (type !== "date" && type !== "datetime-local" && type !== "month") return;
    if (input.closest(".ag-data-wrap")) return;
    input.dataset.agDataBr = "1";
    const wrap = document.createElement("span");
    wrap.className = "ag-data-wrap";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.classList.add("ag-data-native");
    const view = document.createElement("input");
    view.type = "text";
    view.className = "ag-data-view";
    view.autocomplete = "off";
    view.inputMode = "numeric";
    view.spellcheck = false;
    view.setAttribute("aria-label", input.getAttribute("aria-label") || input.getAttribute("title") || "Data");
    view.placeholder = type === "month" ? "MM/AAAA" : type === "datetime-local" ? "DD/MM/AAAA HH:mm" : "DD/MM/AAAA";
    view.maxLength = type === "month" ? 7 : type === "datetime-local" ? 16 : 10;
    wrap.appendChild(view);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ag-data-calbtn";
    btn.tabIndex = -1;
    btn.setAttribute("aria-label", "Abrir calendário");
    btn.textContent = "▾";
    wrap.appendChild(btn);

    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    Object.defineProperty(input, "value", {
      configurable: true,
      get() {
        return desc.get.call(input);
      },
      set(v) {
        desc.set.call(input, v);
        syncView(input, view);
      },
    });

    view.addEventListener("input", () => {
      const masked = type === "month" ? maskMonth(view.value) : type === "datetime-local" ? maskDateTime(view.value) : maskDate(view.value);
      if (masked !== view.value) view.value = masked;
      if (applyViewToNative(input, view)) {
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    view.addEventListener("change", () => {
      if (!applyViewToNative(input, view)) view.value = viewText(input);
      else input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    view.addEventListener("blur", () => {
      if (!applyViewToNative(input, view)) view.value = viewText(input);
      else view.value = viewText(input);
    });
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (input.disabled || input.readOnly) return;
      openCalendar(input, view);
    });
    view.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" || ev.key === "F4") {
        ev.preventDefault();
        openCalendar(input, view);
      }
    });
    input.addEventListener("change", () => syncView(input, view));
    input.addEventListener("input", () => syncView(input, view));
    syncView(input, view);
  }

  function enhance(rootNode) {
    const scope = rootNode && rootNode.querySelectorAll ? rootNode : document;
    scope.querySelectorAll('input[type="date"], input[type="datetime-local"], input[type="month"]').forEach(enhanceInput);
  }

  function start() {
    if (typeof document === "undefined") return;
    enhance(document);
    let observing = true;
    const obs = new MutationObserver((records) => {
      if (!observing) return;
      observing = false;
      try {
        records.forEach((rec) => {
          rec.addedNodes.forEach((node) => {
            if (!node || node.nodeType !== 1) return;
            if (node.classList && (node.classList.contains("ag-data-view") || node.classList.contains("ag-data-calbtn") || node.classList.contains("ag-data-wrap"))) return;
            if (node.matches && node.matches('input[type="date"], input[type="datetime-local"], input[type="month"]')) enhanceInput(node);
            else enhance(node);
          });
          if (rec.type === "attributes" && rec.target && rec.target.matches && rec.target.matches("input")) {
            if (rec.target.classList.contains("ag-data-view")) return;
            const wrap = rec.target.closest && rec.target.closest(".ag-data-wrap");
            const view = wrap && wrap.querySelector(".ag-data-view");
            if (rec.attributeName === "type") {
              rec.target.dataset.agDataBr = "";
              if (wrap) {
                rec.target.classList.remove("ag-data-native");
                wrap.parentNode.insertBefore(rec.target, wrap);
                wrap.remove();
              }
              enhanceInput(rec.target);
              return;
            }
            if (view) {
              const type = rec.target.getAttribute("type");
              const placeholder = type === "month" ? "MM/AAAA" : type === "datetime-local" ? "DD/MM/AAAA HH:mm" : "DD/MM/AAAA";
              const maxLength = type === "month" ? 7 : type === "datetime-local" ? 16 : 10;
              if (view.placeholder !== placeholder) view.placeholder = placeholder;
              if (view.maxLength !== maxLength) view.maxLength = maxLength;
              syncView(rec.target, view);
            } else {
              enhanceInput(rec.target);
            }
          }
        });
      } finally {
        observing = true;
      }
    });
    obs.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["type", "disabled", "readonly", "required"],
    });
    document.addEventListener("click", (ev) => {
      if (!openPop) return;
      if (openPop.contains(ev.target)) return;
      if (ev.target.closest && ev.target.closest(".ag-data-wrap")) return;
      closePop();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closePop();
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }

  return {
    TZ,
    todayYmd,
    ymd,
    parseDate,
    parseDateTime,
    formatDate,
    formatTime,
    formatDateTime,
    formatMonth,
    parseMonth,
    maskDate,
    maskDateTime,
    enhance,
    enhanceInput,
  };
});
