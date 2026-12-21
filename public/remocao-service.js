/**
 * Remoção — regras do módulo do prestador de reboque.
 * Não grava financeiro, não lê veículos do pátio e não emite pelo CNPJ da empresa.
 */
(function remocaoServiceModule(root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.remocaoService = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function remocaoFactory() {
  "use strict";

  const STATUS = {
    AGUARDANDO_ACEITE: "AGUARDANDO_ACEITE",
    DEVOLVIDO_CORRECAO: "DEVOLVIDO_CORRECAO",
    APROVADO_AGUARDANDO_FISCAL: "APROVADO_AGUARDANDO_FISCAL",
    DOCUMENTO_EMITIDO: "DOCUMENTO_EMITIDO",
    DOCUMENTO_CANCELADO: "DOCUMENTO_CANCELADO",
  };

  const STATUS_LABEL = {
    AGUARDANDO_ACEITE: "Aguardando aceite",
    DEVOLVIDO_CORRECAO: "Devolvido para correção",
    APROVADO_AGUARDANDO_FISCAL: "Aprovado — aguardando emissão fiscal",
    DOCUMENTO_EMITIDO: "Documento fiscal emitido",
    DOCUMENTO_CANCELADO: "Documento fiscal cancelado",
  };

  const EDITAVEL = {
    AGUARDANDO_ACEITE: true,
    DEVOLVIDO_CORRECAO: true,
  };

  const EMITIVEL = {
    APROVADO_AGUARDANDO_FISCAL: true,
    DOCUMENTO_CANCELADO: true,
  };

  /** CNPJs já usados nos documentos da empresa. A remoção nunca emite por eles. */
  const CNPJS_EMPRESA = ["57936119000198", "17402374000136"];

  function digits(v) {
    return String(v == null ? "" : v).replace(/\D/g, "");
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function statusLabel(status) {
    return STATUS_LABEL[String(status || "").toUpperCase()] || "—";
  }

  function isPrincipal(actor) {
    return String(actor && actor.role ? actor.role : "").toUpperCase() === "ADM";
  }

  function isPrestador(actor) {
    return String(actor && actor.role ? actor.role : "").toUpperCase() === "PRESTADOR_REMOCAO";
  }

  function owns(actor, servico) {
    return !!(actor && servico && String(actor.userId || "") && String(actor.userId) === String(servico.prestador_user_id || ""));
  }

  function roundMoney(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return 0;
    return Math.round(x * 100) / 100;
  }

  function parseMoney(v) {
    if (typeof v === "number") return roundMoney(v);
    let s = String(v == null ? "" : v).trim();
    if (!s) return 0;
    s = s.replace(/[^\d,.-]/g, "");
    if (s.indexOf(",") >= 0 && s.indexOf(".") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if (s.indexOf(",") >= 0) s = s.replace(",", ".");
    const n = Number(s);
    return Number.isFinite(n) ? roundMoney(n) : 0;
  }

  function formatMoney(v) {
    return roundMoney(parseMoney(v)).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function textoLimpo(v) {
    return String(v == null ? "" : v).trim();
  }

  function formatValorDescricao(v) {
    return formatMoney(v).replace(/\u00a0/g, " ").replace(/\s+/g, " ").replace(/^R\$\s?/, "").trim();
  }

  function pagamentoDescricao(cadastro) {
    const p = cadastro || {};
    return {
      user_id: textoLimpo(p.user_id),
      favorecido: textoLimpo(p.favorecido),
      documento_rotulo: textoLimpo(p.documento_rotulo) || "CNPJ",
      documento: textoLimpo(p.documento),
      banco: textoLimpo(p.banco),
      agencia: textoLimpo(p.agencia),
      conta: textoLimpo(p.conta),
      pix_rotulo: textoLimpo(p.pix_rotulo) || "PIX (CPF)",
      pix: textoLimpo(p.pix).replace(/\.$/, ""),
    };
  }

  function validatePagamento(input) {
    const value = pagamentoDescricao(input);
    const errors = [];
    if (value.favorecido.length < 3) errors.push("Informe o nome do favorecido.");
    if (!value.documento) errors.push("Informe o documento do favorecido.");
    if (!value.banco) errors.push("Informe o banco.");
    if (!value.agencia) errors.push("Informe a agência.");
    if (!value.conta) errors.push("Informe a conta corrente.");
    if (!value.pix) errors.push("Informe a chave PIX.");
    return { ok: errors.length === 0, errors: errors, value: value };
  }

  function cadastroDoPrestador(cadastro, prestadorUserId) {
    const id = textoLimpo(prestadorUserId);
    if (!id || !cadastro || textoLimpo(cadastro.user_id) !== id) return null;
    return cadastro;
  }

  const PAGAMENTO_NOTA_FIXO =
    "Dados para pagamento: Rostan Alexsandro de Albuquerque. CNPJ: 17.402.374/0001-36. Banco do Brasil (001). Agência: 5740-1. Conta Corrente: 44.928-8. PIX (CPF): 031.996.354-31.";

  function mascaraDataLivre(v) {
    const d = String(v == null ? "" : v).replace(/\D/g, "").slice(0, 8);
    if (d.length <= 2) return d;
    if (d.length <= 4) return d.slice(0, 2) + "/" + d.slice(2);
    return d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
  }

  function valorDescricaoLivre(v) {
    const s = String(v == null ? "" : v).trim();
    if (!s || !/\d/.test(s)) return "";
    return formatValorDescricao(s);
  }

  function descricaoNotaFiscal(campos) {
    const c = campos || {};
    return (
      "Serviço de transporte de veículo automotor por reboque (guincho). " +
      "Veículo: " + (textoLimpo(c.veiculo) || "[VEÍCULO]") + ". " +
      "Placa: " + (textoLimpo(c.placa).toUpperCase() || "[PLACA]") + ". " +
      "Data: " + (mascaraDataLivre(c.data) || "[DATA]") + ". " +
      "Origem: " + (textoLimpo(c.origem) || "[ORIGEM]") + ". " +
      "Destino: " + (textoLimpo(c.destino) || "[DESTINO]") + ". " +
      "Valor total: R$ " + (valorDescricaoLivre(c.valor) || "[VALOR]") + ". " +
      PAGAMENTO_NOTA_FIXO
    );
  }

  function descricaoServico(servico, cadastro) {
    const row = servico || {};
    const proprio = cadastroDoPrestador(cadastro, row.prestador_user_id);
    if (!proprio) {
      return { ok: false, error: "Cadastre os dados para pagamento deste prestador." };
    }
    const check = validatePagamento(proprio);
    if (!check.ok) {
      return { ok: false, error: "Cadastre os dados para pagamento deste prestador." };
    }
    const p = check.value;
    const texto = [
      "Serviço de transporte de veículo automotor por reboque (guincho).",
      "",
      "Veículo: " + textoLimpo(row.marca_modelo),
      "Placa: " + textoLimpo(row.placa),
      "Data: " + formatDateBr(row.data_servico),
      "Origem: " + textoLimpo(row.origem),
      "Destino: " + textoLimpo(row.destino),
      "Valor total: R$ " + formatValorDescricao(row.valor) + ".",
      "",
      "Dados para pagamento:",
      p.favorecido,
      p.documento_rotulo + ": " + p.documento,
      p.banco,
      "Agência: " + p.agencia,
      "Conta Corrente: " + p.conta,
      p.pix_rotulo + ": " + p.pix + ".",
    ].join("\n");
    return { ok: true, texto: texto };
  }

  function formatCnpj(v) {
    const d = digits(v).slice(0, 14);
    if (d.length !== 14) return String(v || "").trim();
    return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  }

  function cnpjValido(v) {
    const d = digits(v);
    if (d.length !== 14) return false;
    if (/^(\d)\1+$/.test(d)) return false;
    function calc(base) {
      let sum = 0;
      let pos = base.length - 7;
      for (let i = 0; i < base.length; i++) {
        sum += Number(base[i]) * pos;
        pos -= 1;
        if (pos < 2) pos = 9;
      }
      const mod = sum % 11;
      return mod < 2 ? 0 : 11 - mod;
    }
    const d1 = calc(d.slice(0, 12));
    const d2 = calc(d.slice(0, 12) + String(d1));
    return d === d.slice(0, 12) + String(d1) + String(d2);
  }

  function cnpjEmpresa(v) {
    return CNPJS_EMPRESA.indexOf(digits(v)) >= 0;
  }

  function normalizePlate(v) {
    return String(v || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  }

  function normalizeContratante(v) {
    return String(v || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("pt-BR");
  }

  function formatDateBr(iso) {
    const s = String(iso || "").slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s || "—";
    return m[3] + "/" + m[2] + "/" + m[1];
  }

  function formatDateTimeBr(iso) {
    const s = String(iso || "");
    if (!s) return "—";
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return "—";
    const p = function (n) {
      return String(n).padStart(2, "0");
    };
    return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function displayLogin(emailOrLogin) {
    const s = String(emailOrLogin || "").trim();
    if (!s) return "";
    const m = s.match(/^([a-z0-9._-]+)@gestor\.(local|invalid)$/i);
    if (m) return m[1];
    return s;
  }

  function impactosFinanceiros() {
    return {
      entradas: false,
      saidas: false,
      caixa: false,
      faturamento: false,
      dashboard: false,
      relatorios: false,
    };
  }

  function validateServico(input) {
    const src = input || {};
    const errors = [];
    const data = String(src.data_servico || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) errors.push("Informe a data do serviço.");
    const placa = normalizePlate(src.placa);
    if (placa.length < 7) errors.push("Informe a placa do veículo.");
    const marca = String(src.marca_modelo || "").trim();
    if (!marca) errors.push("Informe a marca e o modelo.");
    const contratante = String(src.contratante || "").trim().replace(/\s+/g, " ");
    if (!contratante) errors.push("Informe o contratante do serviço.");
    const origem = String(src.origem || "").trim();
    if (!origem) errors.push("Informe o local de origem.");
    const destino = String(src.destino || "").trim();
    if (!destino) errors.push("Informe o local de destino.");
    const valor = parseMoney(src.valor);
    if (!(valor > 0)) errors.push("Informe o valor da remoção.");
    const observacoes = String(src.observacoes || "").trim();
    return {
      ok: errors.length === 0,
      errors: errors,
      value: {
        data_servico: data,
        placa: placa,
        marca_modelo: marca,
        contratante: contratante,
        origem: origem,
        destino: destino,
        valor: valor,
        observacoes: observacoes,
      },
    };
  }

  function validateEmitente(input) {
    const src = input || {};
    const errors = [];
    const cnpj = digits(src.cnpj);
    if (!cnpjValido(cnpj)) errors.push("Informe um CNPJ válido do prestador.");
    else if (cnpjEmpresa(cnpj)) errors.push("O documento fiscal da remoção não pode sair pelo CNPJ da empresa. Use o CNPJ do prestador.");
    const razao = String(src.razao_social || "").trim().replace(/\s+/g, " ");
    if (razao.length < 3) errors.push("Informe a razão social do prestador.");
    if (/ampliguard/i.test(razao)) errors.push("A razão social do emitente é a do prestador.");
    return {
      ok: errors.length === 0,
      errors: errors,
      value: {
        cnpj: formatCnpj(cnpj),
        razao_social: razao,
        nome_fantasia: String(src.nome_fantasia || "").trim(),
        inscricao_municipal: String(src.inscricao_municipal || "").trim(),
        municipio: String(src.municipio || "").trim(),
        uf: String(src.uf || "").trim().toUpperCase().slice(0, 2),
        endereco: String(src.endereco || "").trim(),
        cep: digits(src.cep).slice(0, 8),
        email_fiscal: String(src.email_fiscal || "").trim(),
        telefone: String(src.telefone || "").trim(),
        banco: String(src.banco || "").trim(),
        agencia: String(src.agencia || "").trim(),
        conta: String(src.conta || "").trim(),
        pix: String(src.pix || "").trim(),
        serie_nfse: String(src.serie_nfse || "1").trim() || "1",
        serie_cupom: String(src.serie_cupom || "1").trim() || "1",
        ambiente: String(src.ambiente || "HOMOLOGACAO").toUpperCase() === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO",
      },
    };
  }

  function documentoAtivo(documento) {
    return String(documento && documento.status ? documento.status : "").toUpperCase() === "EMITIDO";
  }

  function canEdit(actor, servico) {
    return isPrestador(actor) && owns(actor, servico) && !!EDITAVEL[servico && servico.status];
  }

  function canAccept(actor, servico) {
    return isPrincipal(actor) && String(servico && servico.status) === STATUS.AGUARDANDO_ACEITE;
  }

  function canReturn(actor, servico) {
    return canAccept(actor, servico);
  }

  function canReopen(actor, servico, documento) {
    if (!isPrincipal(actor) || !servico) return false;
    if (documentoAtivo(documento) || String(servico.status) === STATUS.DOCUMENTO_EMITIDO) return false;
    return (
      String(servico.status) === STATUS.APROVADO_AGUARDANDO_FISCAL ||
      String(servico.status) === STATUS.DOCUMENTO_CANCELADO
    );
  }

  function canEmit(actor, servico) {
    if (!servico || !EMITIVEL[servico.status]) return false;
    if (isPrincipal(actor)) return true;
    return isPrestador(actor) && owns(actor, servico);
  }

  function canCancel(actor, servico, documento) {
    if (!documentoAtivo(documento) || String(servico && servico.status) !== STATUS.DOCUMENTO_EMITIDO) return false;
    if (isPrincipal(actor)) return true;
    return isPrestador(actor) && owns(actor, servico);
  }

  function aceitePatch(actor, nowIso) {
    if (!isPrincipal(actor)) return { ok: false, error: "Somente o usuário principal dá o aceite." };
    if (!actor.userId) return { ok: false, error: "Não foi possível identificar o usuário do aceite." };
    if (!nowIso) return { ok: false, error: "Não foi possível registrar a data e a hora do aceite." };
    return {
      ok: true,
      patch: {
        status: STATUS.APROVADO_AGUARDANDO_FISCAL,
        aceite_em: nowIso,
        aceite_user_id: actor.userId,
        aceite_nome: String(actor.nome || "").trim(),
      },
    };
  }

  function devolucaoPatch(actor, motivo, nowIso) {
    if (!isPrincipal(actor)) return { ok: false, error: "Somente o usuário principal devolve o registro." };
    const texto = String(motivo || "").trim();
    if (texto.length < 3) return { ok: false, error: "Descreva o que precisa ser corrigido." };
    return {
      ok: true,
      patch: {
        status: STATUS.DEVOLVIDO_CORRECAO,
        devolucao_motivo: texto,
        devolvido_em: nowIso || new Date().toISOString(),
      },
    };
  }

  function reopenPatch(actor, motivo, nowIso) {
    if (!isPrincipal(actor)) return { ok: false, error: "Somente o usuário principal reabre o registro." };
    const texto = String(motivo || "").trim() || "Reaberto para correção pelo usuário principal.";
    return {
      ok: true,
      patch: {
        status: STATUS.DEVOLVIDO_CORRECAO,
        devolucao_motivo: texto,
        devolvido_em: nowIso || new Date().toISOString(),
      },
    };
  }

  function resubmitStatus(servico) {
    if (String(servico && servico.status) === STATUS.DEVOLVIDO_CORRECAO) return STATUS.AGUARDANDO_ACEITE;
    return STATUS.AGUARDANDO_ACEITE;
  }

  function filterServicos(rows, filters) {
    const f = filters || {};
    const de = String(f.de || "").slice(0, 10);
    const ate = String(f.ate || "").slice(0, 10);
    const placa = normalizePlate(f.placa);
    const contratante = normalizeContratante(f.contratante);
    const prestadorId = String(f.prestadorId || "");
    const status = String(f.status || "").toUpperCase();
    return (rows || []).filter(function (row) {
      const data = String(row.data_servico || "").slice(0, 10);
      if (de && data < de) return false;
      if (ate && data > ate) return false;
      if (placa && normalizePlate(row.placa).indexOf(placa) < 0) return false;
      if (contratante && normalizeContratante(row.contratante).indexOf(contratante) < 0) return false;
      if (prestadorId && String(row.prestador_user_id || "") !== prestadorId) return false;
      if (status && String(row.status || "").toUpperCase() !== status) return false;
      return true;
    });
  }

  function summarize(rows) {
    let total = 0;
    (rows || []).forEach(function (row) {
      total += parseMoney(row.valor);
    });
    return { quantidade: (rows || []).length, valorTotal: roundMoney(total) };
  }

  function eligibleForJoint(actor, servicos) {
    const lista = servicos || [];
    if (!lista.length) return { ok: false, error: "Selecione ao menos um serviço aprovado." };
    const contratante = normalizeContratante(lista[0].contratante);
    const prestador = String(lista[0].prestador_user_id || "");
    for (let i = 0; i < lista.length; i++) {
      const row = lista[i];
      if (!canEmit(actor, row)) {
        return { ok: false, error: "O serviço da placa " + (row.placa || "—") + " ainda não pode ser emitido." };
      }
      if (normalizeContratante(row.contratante) !== contratante) {
        return { ok: false, error: "A nota conjunta só reúne serviços do mesmo contratante." };
      }
      if (String(row.prestador_user_id || "") !== prestador) {
        return { ok: false, error: "A nota conjunta só reúne serviços do mesmo prestador." };
      }
    }
    return { ok: true, prestadorUserId: prestador, contratante: lista[0].contratante };
  }

  function pagamentoTexto(emitente) {
    const e = emitente || {};
    const partes = [];
    if (e.banco) partes.push("Banco: " + e.banco);
    if (e.agencia) partes.push("Agência: " + e.agencia);
    if (e.conta) partes.push("Conta: " + e.conta);
    if (e.pix) partes.push("PIX: " + e.pix);
    if (!partes.length) return "";
    return "Dados para pagamento do prestador: " + partes.join(". ") + ".";
  }

  function linhaServico(servico) {
    const obs = String(servico.observacoes || "").trim();
    return (
      "Veículo: " +
      (servico.marca_modelo || "—") +
      ". Placa: " +
      (servico.placa || "—") +
      ". Data: " +
      formatDateBr(servico.data_servico) +
      ". Origem: " +
      (servico.origem || "—") +
      ". Destino: " +
      (servico.destino || "—") +
      ". Valor: " +
      formatMoney(servico.valor) +
      (obs ? ". Obs.: " + obs : "") +
      "."
    );
  }

  function buildTexto(snapshot) {
    const e = snapshot.emitente || {};
    const servicos = snapshot.servicos || [];
    const tipo = snapshot.tipo === "CUPOM" ? "Cupom fiscal de serviço de remoção" : "Nota fiscal de serviço de remoção";
    const linhas = servicos.map(linhaServico).join(" ");
    const pago = pagamentoTexto(e);
    return [
      tipo + " nº " + snapshot.numero + " série " + snapshot.serie + ".",
      "Emitente: " + (e.razao_social || "—") + ". CNPJ: " + (e.cnpj || "—") + ".",
      e.municipio ? "Município: " + e.municipio + (e.uf ? "/" + e.uf : "") + "." : "",
      "Contratante: " + (snapshot.contratante || "—") + ".",
      linhas,
      "Valor total: " + formatMoney(snapshot.valorTotal) + ".",
      pago,
      "Documento emitido pelo CNPJ do prestador.",
    ]
      .filter(Boolean)
      .join(" ");
  }

  function documentoUsaCnpjEmpresa(texto) {
    const bruto = String(texto || "");
    const somente = digits(bruto);
    for (let i = 0; i < CNPJS_EMPRESA.length; i++) {
      if (somente.indexOf(CNPJS_EMPRESA[i]) >= 0) return true;
      if (bruto.indexOf(formatCnpj(CNPJS_EMPRESA[i])) >= 0) return true;
    }
    return false;
  }

  function buildSnapshot(opts) {
    const o = opts || {};
    const emitenteCheck = validateEmitente(o.emitente || {});
    if (!emitenteCheck.ok) return { ok: false, error: emitenteCheck.errors[0] };
    const conjunto = eligibleForJoint(o.actor, o.servicos || []);
    if (!conjunto.ok) return { ok: false, error: conjunto.error };
    const tipo = String(o.tipo || "NFSE").toUpperCase() === "CUPOM" ? "CUPOM" : "NFSE";
    const numero = String(o.numero || "").trim();
    if (!numero) return { ok: false, error: "Não foi possível numerar o documento." };
    const servicos = (o.servicos || []).map(function (row) {
      return {
        id: row.id,
        data_servico: row.data_servico,
        placa: row.placa,
        marca_modelo: row.marca_modelo,
        origem: row.origem,
        destino: row.destino,
        valor: parseMoney(row.valor),
        observacoes: row.observacoes || "",
      };
    });
    const snapshot = {
      tipo: tipo,
      numero: numero,
      serie: String(o.serie || "1"),
      emitidoEm: o.emitidoEm || new Date().toISOString(),
      emitidoNome: String(o.emitidoNome || ""),
      emitente: emitenteCheck.value,
      contratante: conjunto.contratante,
      servicos: servicos,
      valorTotal: summarize(servicos).valorTotal,
    };
    snapshot.texto = buildTexto(snapshot);
    if (documentoUsaCnpjEmpresa(snapshot.texto)) {
      return { ok: false, error: "O documento citaria o CNPJ da empresa. A emissão foi bloqueada." };
    }
    return { ok: true, snapshot: snapshot };
  }

  function renderDocumentoHtml(snapshot, extras) {
    const doc = snapshot || {};
    const extra = extras || {};
    const e = doc.emitente || {};
    const cupom = doc.tipo === "CUPOM";
    const titulo = cupom ? "Cupom fiscal de serviço" : "Nota fiscal de serviço";
    const linhas = (doc.servicos || [])
      .map(function (row) {
        return (
          "<tr><td>" +
          escapeHtml(formatDateBr(row.data_servico)) +
          "</td><td>" +
          escapeHtml(row.placa) +
          "</td><td>" +
          escapeHtml(row.marca_modelo) +
          "</td><td>" +
          escapeHtml(row.origem) +
          " → " +
          escapeHtml(row.destino) +
          "</td><td class='num'>" +
          escapeHtml(formatMoney(row.valor)) +
          "</td></tr>"
        );
      })
      .join("");
    const cancelado = extra.cancelado
      ? "<p class='cancelado'>DOCUMENTO CANCELADO em " +
        escapeHtml(formatDateTimeBr(extra.canceladoEm)) +
        (extra.motivo ? " — " + escapeHtml(extra.motivo) : "") +
        "</p>"
      : "";
    const pago = pagamentoTexto(e);
    return (
      "<!DOCTYPE html><html lang='pt-BR'><head><meta charset='utf-8'><title>" +
      escapeHtml(titulo + " " + (doc.numero || "")) +
      "</title><style>" +
      "body{font-family:Georgia,serif;color:#172033;margin:0;padding:24px;background:#fff}" +
      (cupom ? "body{max-width:320px;font-family:ui-monospace,monospace;font-size:12px}" : "body{max-width:800px}") +
      "h1{font-size:18px;margin:0 0 4px}p{margin:4px 0}.muted{color:#526072}.num{text-align:right;white-space:nowrap}" +
      "table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border-bottom:1px solid #d5dde6;padding:6px 4px;text-align:left;vertical-align:top;font-size:13px}" +
      ".total{font-weight:700;margin-top:12px}.cancelado{border:1px solid #9f1239;color:#9f1239;padding:8px;font-weight:700}" +
      "@media print{body{padding:0}}" +
      "</style></head><body>" +
      cancelado +
      "<p class='muted'>" +
      escapeHtml(e.ambiente === "PRODUCAO" ? "Produção" : "Homologação") +
      "</p><h1>" +
      escapeHtml(titulo) +
      "</h1><p>Nº " +
      escapeHtml(doc.numero || "") +
      " · Série " +
      escapeHtml(doc.serie || "") +
      "</p><p><strong>" +
      escapeHtml(e.razao_social || "") +
      "</strong><br>CNPJ " +
      escapeHtml(e.cnpj || "") +
      (e.inscricao_municipal ? "<br>Inscrição municipal " + escapeHtml(e.inscricao_municipal) : "") +
      (e.endereco ? "<br>" + escapeHtml(e.endereco) : "") +
      (e.municipio ? "<br>" + escapeHtml(e.municipio + (e.uf ? "/" + e.uf : "")) : "") +
      "</p><p>Contratante: <strong>" +
      escapeHtml(doc.contratante || "") +
      "</strong></p><table><thead><tr><th>Data</th><th>Placa</th><th>Veículo</th><th>Percurso</th><th>Valor</th></tr></thead><tbody>" +
      linhas +
      "</tbody></table><p class='total'>Total " +
      escapeHtml(formatMoney(doc.valorTotal)) +
      "</p>" +
      (pago ? "<p>" + escapeHtml(pago) + "</p>" : "") +
      "<p class='muted'>Emitido em " +
      escapeHtml(formatDateTimeBr(doc.emitidoEm)) +
      (doc.emitidoNome ? " por " + escapeHtml(doc.emitidoNome) : "") +
      ". Documento do prestador, sem vínculo com o financeiro da empresa.</p></body></html>"
    );
  }

  return {
    STATUS: STATUS,
    STATUS_LABEL: STATUS_LABEL,
    CNPJS_EMPRESA: CNPJS_EMPRESA,
    digits: digits,
    escapeHtml: escapeHtml,
    statusLabel: statusLabel,
    isPrincipal: isPrincipal,
    isPrestador: isPrestador,
    parseMoney: parseMoney,
    formatMoney: formatMoney,
    formatValorDescricao: formatValorDescricao,
    validatePagamento: validatePagamento,
    cadastroDoPrestador: cadastroDoPrestador,
    descricaoServico: descricaoServico,
    descricaoNotaFiscal: descricaoNotaFiscal,
    mascaraDataLivre: mascaraDataLivre,
    formatCnpj: formatCnpj,
    cnpjValido: cnpjValido,
    cnpjEmpresa: cnpjEmpresa,
    normalizePlate: normalizePlate,
    formatDateBr: formatDateBr,
    formatDateTimeBr: formatDateTimeBr,
    displayLogin: displayLogin,
    impactosFinanceiros: impactosFinanceiros,
    validateServico: validateServico,
    validateEmitente: validateEmitente,
    documentoAtivo: documentoAtivo,
    canEdit: canEdit,
    canAccept: canAccept,
    canReturn: canReturn,
    canReopen: canReopen,
    canEmit: canEmit,
    canCancel: canCancel,
    aceitePatch: aceitePatch,
    devolucaoPatch: devolucaoPatch,
    reopenPatch: reopenPatch,
    resubmitStatus: resubmitStatus,
    filterServicos: filterServicos,
    summarize: summarize,
    eligibleForJoint: eligibleForJoint,
    documentoUsaCnpjEmpresa: documentoUsaCnpjEmpresa,
    buildSnapshot: buildSnapshot,
    buildTexto: buildTexto,
    renderDocumentoHtml: renderDocumentoHtml,
  };
});
