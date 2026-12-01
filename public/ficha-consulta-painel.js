(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.fichaConsultaPainel = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function waHref(phone) {
    let d = String(phone || "").replace(/\D/g, "");
    if (d.length < 10) return "";
    if (!d.startsWith("55")) d = "55" + d;
    return "https://wa.me/" + d;
  }

  function tituloEvento(tipo) {
    const t = String(tipo || "");
    const map = {
      REGISTRADO: "Veículo registrado",
      REGISTRO_CONCLUIDO_CR: "Registro complementar",
      LIBERACAO_SOLICITADA: "Liberação solicitada",
      LIBERACAO_CONFIRMADA: "Liberação confirmada",
      REMOCAO_SOLICITADA: "Remoção solicitada",
      REMOVIDO: "Veículo removido",
      REMOCAO_DESFEITA: "Remoção desfeita",
      RESPONSAVEL_TROCADO: "Responsável pelo pagamento definido",
      NOTA_FISCAL: "Nota fiscal",
      FATURAMENTO_CONCLUIDO: "Cobrança registrada",
      COBRANCA_REALIZADA: "Cobrança realizada",
      ACORDO: "Acordo com o responsável pelo pagamento",
      PAGAMENTO_RECEBIDO: "Pagamento recebido",
    };
    return map[t] || t.replaceAll("_", " ").toLowerCase();
  }

  function papelEtapa(papel) {
    const map = {
      solicitante: "VSL",
      confirmador: "VSC",
      responsavelFinanceiro: "RPP",
      removeu: "VRP",
    };
    return map[papel] || "";
  }

  function linhasContato(contatos, papel) {
    return (contatos || []).filter((row) => String(row.papel || "") === papel);
  }

  function blocoContato(rotulo, rows) {
    if (!rows.length) return `<p class="notice vif-linha">Sem registro de ${esc(rotulo)}.</p>`;
    return rows
      .map((row) => {
        const quando = row.registrado_em || "";
        const tel = row.telefone ? ` · ${row.telefone}` : "";
        const tipo = String(row.contato_tipo || "").toUpperCase() === "AVULSO" ? "Avulso" : "Cadastrado";
        return `<p class="vif-linha"><strong>${esc(row.nome || "—")}</strong> · ${esc(tipo)}${esc(tel)}${
          quando ? ` · ${esc(quando)}` : ""
        }</p>`;
      })
      .join("");
  }

  function numeroNota(vehicle, events) {
    const coluna = String(vehicle.nfse_numero || "").trim();
    if (coluna) return coluna;
    const ultimo = [...(events || [])].reverse().find((evt) => evt.tipo === "NOTA_FISCAL" && /Número\s+\S+/.test(evt.descricao || ""));
    const match = String(ultimo?.descricao || "").match(/Número\s+([^\s.]+)/);
    return match ? match[1] : "";
  }

  function acordoAtual(vehicle, events) {
    const coluna = String(vehicle.ficha_acordo || "").trim();
    if (coluna) return coluna;
    const ultimo = [...(events || [])].reverse().find((evt) => evt.tipo === "ACORDO");
    return String(ultimo?.descricao || "")
      .replace(/^Acordo com o responsável pelo pagamento:\s*/i, "")
      .trim();
  }

  function cobrancaAtual(vehicle, events) {
    const coluna = String(vehicle.cobranca_status || "").toUpperCase();
    if (coluna === "REALIZADA" || coluna === "PENDENTE") return coluna;
    const feita = (events || []).some((evt) => evt.tipo === "COBRANCA_REALIZADA" || evt.tipo === "FATURAMENTO_CONCLUIDO");
    return feita ? "REALIZADA" : "PENDENTE";
  }

  function nfAtual(vehicle) {
    const st = String(vehicle.nfse_status || "NAO_SOLICITADA").toUpperCase();
    if (st === "EMITIDA") return "EMITIDA";
    if (st === "PENDENTE") return "PENDENTE";
    return "NAO_SE_APLICA";
  }

  function html(model) {
    const vehicle = model.vehicle || {};
    const events = Array.isArray(model.events) ? model.events : [];
    const contatos = Array.isArray(model.contatos) ? model.contatos : [];
    const linhas = Array.isArray(model.linhas) ? model.linhas : [];
    const quando = model.formatarData || ((v) => v || "—");
    const dinheiro = model.formatarValor || ((v) => String(v));
    const esconder = model.esconderValores === true;
    const podeOperar = model.podeOperar === true;
    const podeFinanceiro = model.podeFinanceiro === true;
    const proxima = model.proximaAcao;
    const rppTel = String(model.telefoneRpp || "").trim();
    const wa = waHref(rppTel);

    const resumoFinanceiro = esconder
      ? ""
      : linhas.length
        ? linhas
            .map(
              (linha) =>
                `<p class="vif-linha"><strong>${esc(linha.rpp)}</strong> · ${esc(linha.situacao)} · saldo ${esc(
                  dinheiro(linha.saldo)
                )}</p>`
            )
            .join("")
        : `<p class="notice vif-linha">Sem cobrança vinculada a este registro.</p>`;

    const acao =
      podeOperar && proxima
        ? `<button type="button" class="patio-prio-btn" data-action="${esc(proxima.action)}" data-id="${esc(
            vehicle.id
          )}">${esc(proxima.label)}</button>`
        : "";

    const operacionais = [
      ["solicitante", "VSL — quem solicitou", "LIBERACAO_SOLICITADA"],
      ["confirmador", "VSC — quem confirmou", "LIBERACAO_CONFIRMADA"],
      ["removeu", "VRP — quem removeu", "REMOVIDO"],
    ]
      .map(([papel, rotulo, tipo]) => {
        const rows = linhasContato(contatos, papel).map((row) => ({
          ...row,
          registrado_em: quando(row.registrado_em),
        }));
        const fallback = rows.length
          ? ""
          : events
              .filter((evt) => evt.tipo === tipo)
              .map(
                (evt) =>
                  `<p class="vif-linha"><strong>${esc(evt.responsavel || "—")}</strong> · ${esc(quando(evt.data_evento))}${
                    evt.descricao ? ` — ${esc(evt.descricao)}` : ""
                  }</p>`
              )
              .join("");
        return `<div class="vif-bloco"><p class="vif-rotulo">${rotulo}</p>${rows.length ? blocoContato(rotulo, rows) : fallback || `<p class="notice vif-linha">Sem registro de ${esc(rotulo)}.</p>`}</div>`;
      })
      .join("");

    const rppRows = linhasContato(contatos, "responsavelFinanceiro");
    const rppHtml = esconder
      ? `<p class="notice vif-linha">Valores não são exibidos neste perfil.</p>`
      : linhas
          .map((linha) => {
            const tel = linha.telefone || rppTel;
            const link = waHref(tel);
            return `<div class="vif-bloco">
              <p class="vif-linha"><strong>${esc(linha.rpp)}</strong>${linha.modalidade ? ` · ${esc(linha.modalidade)}` : ""}</p>
              <p class="notice vif-linha">Telefone: ${esc(tel || "—")}</p>
              <p class="notice vif-linha">Serviço ${esc(dinheiro(linha.servico))} · desconto ${esc(dinheiro(linha.desconto))} · acordado ${esc(
                dinheiro(linha.faturado)
              )}</p>
              <p class="notice vif-linha">Vencimento ${esc(linha.vencimento || "—")} · recebido ${esc(dinheiro(linha.recebido))} · saldo ${esc(
                dinheiro(linha.saldo)
              )}</p>
              <p class="vif-linha">Pagamento: <strong>${esc(linha.situacao)}</strong></p>
              <div class="vif-ops-actions">
                ${
                  link
                    ? `<a class="secondary vif-link" href="${esc(link)}" target="_blank" rel="noopener">WhatsApp do responsável</a>`
                    : ""
                }
                <button type="button" class="secondary" data-action="abrir_caderneta" data-id="${esc(vehicle.id)}" data-receivable="${esc(
                  linha.id
                )}">Caderneta do RPP</button>
              </div>
            </div>`;
          })
          .join("") ||
        `<p class="notice vif-linha">O responsável pelo pagamento aparece aqui depois da liberação. Pode ser cadastrado ou avulso.</p>${
          rppRows.length ? blocoContato("RPP", rppRows.map((row) => ({ ...row, registrado_em: quando(row.registrado_em) }))) : ""
        }`;

    const nf = nfAtual(vehicle);
    const cobranca = cobrancaAtual(vehicle, events);
    const numero = numeroNota(vehicle, events);
    const acordo = acordoAtual(vehicle, events);
    const dataNf = String(model.dataNota || "");
    const historicoCobranca = events
      .filter((evt) => ["COBRANCA_REALIZADA", "FATURAMENTO_CONCLUIDO", "NOTA_FISCAL", "ACORDO"].includes(evt.tipo))
      .map(
        (evt) =>
          `<li><strong>${esc(tituloEvento(evt.tipo))}</strong> — ${esc(evt.descricao || "")}<time>${esc(
            quando(evt.data_evento)
          )} · ${esc(evt.responsavel || "—")}</time></li>`
      )
      .join("");

    const geral = [];
    if (!events.some((evt) => evt.tipo === "REGISTRADO" || evt.tipo === "REGISTRO_CONCLUIDO_CR")) {
      geral.push({
        tipo: "REGISTRADO",
        descricao: "Veículo registrado.",
        data_evento: vehicle.data_entrada,
        responsavel: "—",
      });
    }
    events.forEach((evt) => geral.push(evt));
    const historicoGeral = geral.length
      ? `<ol class="vif-timeline">${geral
          .map((evt) => {
            const extra = (contatos || [])
              .filter((row) => String(row.event_id || "") === String(evt.id || ""))
              .map((row) => {
                const etapa = papelEtapa(row.papel);
                const tel = row.telefone ? ` · ${row.telefone}` : "";
                return `${etapa ? etapa + " · " : ""}${row.nome || ""}${tel}`;
              })
              .filter(Boolean)
              .join(" · ");
            const texto = [evt.descricao || "", extra].filter(Boolean).join(" — ");
            return `<li><strong>${esc(tituloEvento(evt.tipo))}</strong>${texto ? ` — ${esc(texto)}` : ""}<time>${esc(
              quando(evt.data_evento)
            )} · ${esc(evt.responsavel || "—")}</time></li>`;
          })
          .join("")}</ol>`
      : `<p class="notice vif-linha">Ainda não há acontecimentos registrados.</p>`;

    return `<div class="vif-ops">
      <section class="vif-resumo">
        <h2>Situação</h2>
        ${resumoFinanceiro}
        <div class="vif-ops-actions">
          ${acao}
          ${
            wa && !esconder
              ? `<a class="secondary vif-link" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`
              : ""
          }
        </div>
      </section>
      <details class="vif-fold">
        <summary>Histórico operacional</summary>
        <div class="vif-fold-body">
          ${operacionais}
          ${acao ? `<div class="vif-ops-actions">${acao}</div>` : ""}
        </div>
      </details>
      <details class="vif-fold">
        <summary>Responsável pelo pagamento</summary>
        <div class="vif-fold-body">${rppHtml}</div>
      </details>
      <details class="vif-fold">
        <summary>Nota fiscal e cobrança</summary>
        <div class="vif-fold-body">
          ${
            esconder
              ? `<p class="notice vif-linha">Nota, cobrança e valores não são exibidos neste perfil.</p>`
              : `<div class="vif-form">
            <label>Nota fiscal
              <select data-ficha-nf ${podeFinanceiro ? "" : "disabled"}>
                <option value="NAO_SE_APLICA"${nf === "NAO_SE_APLICA" ? " selected" : ""}>Não se aplica</option>
                <option value="PENDENTE"${nf === "PENDENTE" ? " selected" : ""}>Pendente</option>
                <option value="EMITIDA"${nf === "EMITIDA" ? " selected" : ""}>Emitida</option>
              </select>
            </label>
            <label>Número<input data-ficha-nf-numero value="${esc(numero)}" ${podeFinanceiro ? "" : "disabled"} /></label>
            <label>Data<input type="date" data-ficha-nf-data value="${esc(dataNf)}" ${podeFinanceiro ? "" : "disabled"} /></label>
            <label>Cobrança
              <select data-ficha-cobranca ${podeFinanceiro ? "" : "disabled"}>
                <option value="PENDENTE"${cobranca !== "REALIZADA" ? " selected" : ""}>Pendente</option>
                <option value="REALIZADA"${cobranca === "REALIZADA" ? " selected" : ""}>Realizada</option>
              </select>
            </label>
            <p class="notice vif-linha">Última cobrança: ${esc(
              quando(vehicle.cobranca_em || [...events].reverse().find((evt) => evt.tipo === "COBRANCA_REALIZADA" || evt.tipo === "FATURAMENTO_CONCLUIDO")?.data_evento) || "—"
            )}</p>
            <p class="notice vif-linha">Pagamento: <strong>${esc(linhas[0] ? linhas.map((l) => l.situacao).join(" · ") : "Em aberto")}</strong>. O valor entra no Caixa só depois da confirmação do recebimento na caderneta.</p>
            <label>Observações e acordos<textarea data-ficha-acordo ${podeFinanceiro ? "" : "disabled"}>${esc(acordo)}</textarea></label>
            ${
              podeFinanceiro
                ? `<button type="button" data-action="ficha_guardar" data-id="${esc(vehicle.id)}">Guardar na ficha</button>`
                : ""
            }
            ${
              podeOperar
                ? `<button type="button" class="secondary" data-action="nfse" data-id="${esc(vehicle.id)}">Texto da NFSe</button>`
                : ""
            }
          </div>`
          }
          ${historicoCobranca ? `<ol class="vif-timeline">${historicoCobranca}</ol>` : `<p class="notice vif-linha">Sem cobranças registradas nesta ficha.</p>`}
        </div>
      </details>
      <details class="vif-fold">
        <summary>Histórico geral</summary>
        <div class="vif-fold-body">${historicoGeral}</div>
      </details>
    </div>`;
  }

  function ler(root) {
    const box = root && root.querySelector ? root : null;
    if (!box) return null;
    return {
      nf: box.querySelector("[data-ficha-nf]")?.value || "NAO_SE_APLICA",
      numero: String(box.querySelector("[data-ficha-nf-numero]")?.value || "").trim(),
      data: box.querySelector("[data-ficha-nf-data]")?.value || "",
      cobranca: box.querySelector("[data-ficha-cobranca]")?.value || "PENDENTE",
      acordo: String(box.querySelector("[data-ficha-acordo]")?.value || "").trim(),
    };
  }

  return { html, ler, waHref, numeroNota, acordoAtual, cobrancaAtual, nfAtual };
});
