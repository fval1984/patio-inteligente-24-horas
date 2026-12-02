/**
 * Abre o Olho de Águia e lê um print autorizado da consulta.
 * Não acessa arquivos do outro aplicativo.
 * A câmera fica dentro da tela inicial; o teste ADB não encontrou atalho direto.
 */
(function olhoDeAguiaModule(global) {
  "use strict";

  const PACOTE = "com.olhodeaguia";
  const COMPONENTE = "com.olhodeaguia/com.olhodeaguia.MainActivity";
  const CHAVE_ID = "ampliguard-olho-dispositivo-id";
  const CHAVE_OK = "ampliguard-olho-dispositivo";
  const CHAVE_RASCUNHO = "ampliguard-olho-rascunho";
  const CHAVE_CONSULTA = "ampliguard-olho-consulta";
  const VALIDADE_MS = 30 * 60 * 1000;

  function fold(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function digitos(value) {
    let d = String(value || "").replace(/\D/g, "");
    if (d.length > 11 && d.startsWith("55")) d = d.slice(-11);
    return d;
  }

  function placaDe(value) {
    const bruto = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(bruto)) return bruto;
    if (/^[A-Z]{3}[0-9]{4}$/.test(bruto)) return bruto;
    return "";
  }

  function rotulo(linha) {
    const nomes =
      "placa|marca\\s*\\/\\s*modelo|marca|modelo|cor|financeira|banco|institui[cç][aã]o(?:\\s+financeira)?|escrit[oó]rio|assessoria|advocacia|telefone|celular|whatsapp|fone";
    const comValor = String(linha || "").match(new RegExp("^\\s*(" + nomes + ")\\s*[:\\-–]\\s*(.*)$", "i"));
    const sozinho = String(linha || "").match(new RegExp("^\\s*(" + nomes + ")\\s*$", "i"));
    const m = comValor || (sozinho ? [sozinho[0], sozinho[1], ""] : null);
    if (!m) return null;
    const chave = fold(m[1]);
    let campo = "";
    if (chave === "placa") campo = "placa";
    else if (chave.indexOf("marca") === 0 && chave.indexOf("modelo") >= 0) campo = "marcaModelo";
    else if (chave === "marca") campo = "marca";
    else if (chave === "modelo") campo = "modelo";
    else if (chave === "cor") campo = "cor";
    else if (chave === "financeira" || chave === "banco" || chave.indexOf("institui") === 0) campo = "financeira";
    else if (chave === "escritorio" || chave === "assessoria" || chave === "advocacia") campo = "escritorio";
    else campo = "telefone";
    return { campo, valor: String(m[2] || "").trim() };
  }

  function dividirMarcaModelo(valor) {
    const texto = String(valor || "").trim();
    const barra = texto.split(/\s*\/\s*/);
    if (barra.length >= 2 && barra[0] && barra[1]) {
      return { marca: barra[0].trim(), modelo: barra.slice(1).join(" / ").trim() };
    }
    const partes = texto.split(/\s+/);
    if (partes.length >= 2) return { marca: partes[0], modelo: partes.slice(1).join(" ") };
    return { marca: texto, modelo: "" };
  }

  function lerTexto(texto) {
    const linhas = String(texto || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const saida = { placa: "", marca: "", modelo: "", cor: "", financeira: "", escritorio: "", telefone: "" };
    for (let i = 0; i < linhas.length; i += 1) {
      const item = rotulo(linhas[i]);
      if (!item) continue;
      let valor = item.valor;
      if (!valor && linhas[i + 1] && !rotulo(linhas[i + 1])) {
        valor = linhas[i + 1];
        i += 1;
      }
      if (!valor) continue;
      if (item.campo === "placa") saida.placa = placaDe(valor) || saida.placa;
      else if (item.campo === "marcaModelo") {
        const partes = dividirMarcaModelo(valor);
        if (!saida.marca) saida.marca = partes.marca;
        if (!saida.modelo) saida.modelo = partes.modelo;
      } else if (item.campo === "telefone") {
        const tel = valor.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4}/);
        if (tel && !saida.telefone) saida.telefone = tel[0];
      } else if (!saida[item.campo]) saida[item.campo] = valor.replace(/\s+/g, " ").trim();
    }
    if (!saida.placa) {
      const achadas = [];
      const todas = String(texto || "").toUpperCase().match(/[A-Z]{3}\s*-?\s*[0-9][A-Z0-9][0-9]{2}|[A-Z]{3}\s*-?\s*[0-9]{4}/g) || [];
      todas.forEach((item) => {
        const placa = placaDe(item);
        if (placa && achadas.indexOf(placa) < 0) achadas.push(placa);
      });
      if (achadas.length === 1) saida.placa = achadas[0];
    }
    return saida;
  }

  function casarCadastro(nome, telefone, lista) {
    const itens = Array.isArray(lista) ? lista : [];
    const alvo = fold(nome);
    const tel = digitos(telefone);
    const mesmoTelefone = (item) => {
      if (tel.length < 8) return false;
      return [item && item.telefone, item && item.whatsapp].some((valor) => {
        const atual = digitos(valor);
        return atual.length >= 8 && (atual.endsWith(tel) || tel.endsWith(atual));
      });
    };
    const exatos = itens.filter((item) => alvo && fold(item && item.nome) === alvo);
    if (exatos.length === 1) return String(exatos[0].id);
    const porTelefone = itens.filter(mesmoTelefone);
    if (porTelefone.length === 1) return String(porTelefone[0].id);
    if (alvo.length >= 4) {
      const parciais = itens.filter((item) => {
        const nomeItem = fold(item && item.nome);
        return nomeItem.length >= 4 && alvo.indexOf(nomeItem) >= 0;
      });
      if (parciais.length === 1) return String(parciais[0].id);
    }
    return "";
  }

  function android() {
    return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");
  }

  function idDispositivo() {
    try {
      let id = localStorage.getItem(CHAVE_ID);
      if (!id) {
        id = global.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
        localStorage.setItem(CHAVE_ID, id);
      }
      return id;
    } catch (_e) {
      return "";
    }
  }

  function dispositivoAutorizado() {
    try {
      return !!idDispositivo() && localStorage.getItem(CHAVE_OK) === idDispositivo();
    } catch (_e) {
      return false;
    }
  }

  function autorizarDispositivo() {
    try {
      localStorage.setItem(CHAVE_OK, idDispositivo());
    } catch (_e) {
      /* o botão continua disponível nesta sessão */
    }
  }

  function lerRascunho() {
    try {
      const bruto = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO) || "null");
      if (!bruto || !bruto.em || Date.now() - Number(bruto.em) > VALIDADE_MS) return null;
      return bruto;
    } catch (_e) {
      return null;
    }
  }

  function gravarRascunho(dados, aguardando) {
    try {
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({ em: Date.now(), aguardando: !!aguardando, dados: dados || {} }));
    } catch (_e) {
      /* a página aberta conserva os campos */
    }
  }

  function limparRascunho() {
    try {
      sessionStorage.removeItem(CHAVE_RASCUNHO);
    } catch (_e) {
      /* segue sem rascunho */
    }
  }

  function abrirAplicativo() {
    const intent =
      "intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;component=" +
      COMPONENTE +
      ";package=" +
      PACOTE +
      ";end";
    global.location.href = intent;
  }

  async function textoDaImagem(file) {
    if (typeof global.TextDetector === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        const blocos = await new global.TextDetector().detect(bitmap);
        if (bitmap.close) bitmap.close();
        const texto = (blocos || [])
          .map((b) => b.rawValue || "")
          .filter(Boolean)
          .join("\n");
        if (texto.trim().length > 8) return texto;
      } catch (_e) {
        /* tenta o leitor local em seguida */
      }
    }
    if (!global.Tesseract) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Não foi possível carregar o reconhecimento de texto. Envie o print novamente quando houver internet."));
        document.head.appendChild(script);
      });
    }
    const resultado = await global.Tesseract.recognize(file, "por");
    return (resultado && resultado.data && resultado.data.text) || "";
  }

  function lerConsulta() {
    try {
      const bruto = JSON.parse(sessionStorage.getItem(CHAVE_CONSULTA) || "null");
      if (!bruto || !bruto.em || Date.now() - Number(bruto.em) > VALIDADE_MS) return null;
      return bruto;
    } catch (_e) {
      return null;
    }
  }

  function gravarConsulta(aguardando) {
    try {
      sessionStorage.setItem(CHAVE_CONSULTA, JSON.stringify({ em: Date.now(), aguardando: !!aguardando }));
    } catch (_e) {
      /* a página aberta segue o fluxo */
    }
  }

  function limparConsulta() {
    try {
      sessionStorage.removeItem(CHAVE_CONSULTA);
    } catch (_e) {
      /* segue sem marca de espera */
    }
  }

  function ligarConsulta(opcoes) {
    const botao = document.getElementById("olhoDeAguiaConsultaBtn");
    const arquivo = document.getElementById("olhoDeAguiaConsultaArquivo");
    if (!botao || !arquivo || botao.dataset.olhoLigado === "1") return;
    botao.dataset.olhoLigado = "1";
    const ctx = opcoes || {};

    function aviso(texto) {
      if (typeof ctx.aviso === "function") ctx.aviso(texto || "");
    }

    function podeMostrar() {
      if (!android()) return false;
      if (dispositivoAutorizado()) return true;
      return typeof ctx.ehAdmin === "function" && ctx.ehAdmin();
    }

    function atualizarConsulta() {
      const mostra = podeMostrar();
      botao.classList.toggle("hidden", !mostra);
      if (!mostra) {
        aviso("");
        return;
      }
      const marca = lerConsulta();
      if (marca && marca.aguardando) {
        aviso("Volte do Olho de Águia e toque de novo no botão para importar o print da consulta.");
      }
    }

    async function importar(file) {
      botao.disabled = true;
      aviso("Lendo o print da consulta…");
      try {
        const texto = await textoDaImagem(file);
        const lido = lerTexto(texto);
        const ret = typeof ctx.aoLer === "function" ? ctx.aoLer(lido) : null;
        limparConsulta();
        aviso(ret && ret.mensagem ? ret.mensagem : "Consulta importada. Confira os dados antes de salvar.");
      } catch (err) {
        aviso(err && err.message ? err.message : "Não foi possível ler o print.");
      } finally {
        botao.disabled = false;
        arquivo.value = "";
      }
    }

    botao.addEventListener("click", () => {
      if (!podeMostrar()) return;
      if (!dispositivoAutorizado()) autorizarDispositivo();
      const marca = lerConsulta();
      if (marca && marca.aguardando) {
        arquivo.click();
        return;
      }
      gravarConsulta(true);
      aviso("O Olho de Águia vai abrir. Faça a consulta na câmera e volte com um print da tela.");
      abrirAplicativo();
    });
    arquivo.addEventListener("change", () => {
      const file = arquivo.files && arquivo.files[0];
      if (file) importar(file);
    });
    arquivo.addEventListener("cancel", () => {
      limparConsulta();
      aviso("Print não importado. Toque em Olho de Águia para abrir o aplicativo de novo.");
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") atualizarConsulta();
    });
    api.atualizarConsulta = atualizarConsulta;
    atualizarConsulta();
  }

  function ligar(opcoes) {
    const botao = document.getElementById("olhoDeAguiaBtn");
    const status = document.getElementById("olhoDeAguiaStatus");
    const arquivo = document.getElementById("olhoDeAguiaArquivo");
    const form = document.getElementById("vehicleForm");
    if (!botao || !arquivo || !form || botao.dataset.olhoLigado === "1") return;
    botao.dataset.olhoLigado = "1";
    const ctx = opcoes || {};

    function aviso(texto) {
      if (!status) return;
      status.textContent = texto || "";
      status.classList.toggle("hidden", !texto);
    }

    function podeMostrar() {
      if (!android()) return false;
      if (dispositivoAutorizado()) return true;
      return typeof ctx.ehAdmin === "function" && ctx.ehAdmin();
    }

    function atualizar() {
      const mostra = podeMostrar();
      botao.classList.toggle("hidden", !mostra);
      if (!mostra) {
        aviso("");
        return;
      }
      const rascunho = lerRascunho();
      if (rascunho && rascunho.aguardando) {
        aviso("Volte do Olho de Águia e toque de novo no botão para importar o print da consulta.");
      }
    }

    function coletar() {
      const dados = {};
      form.querySelectorAll("input, select, textarea").forEach((el) => {
        if (el.type === "file") return;
        if (el.type === "radio") {
          if (el.checked && el.name) dados["radio:" + el.name] = el.value;
          return;
        }
        if (el.id) dados[el.id] = el.value;
      });
      return dados;
    }

    function aplicarRascunho() {
      const rascunho = lerRascunho();
      if (!rascunho || !rascunho.dados) return;
      Object.keys(rascunho.dados).forEach((chave) => {
        const valor = rascunho.dados[chave];
        if (chave.indexOf("radio:") === 0) {
          const nome = chave.slice(6);
          const radio = form.querySelector('input[type="radio"][name="' + nome + '"][value="' + valor + '"]');
          if (radio) radio.checked = true;
          return;
        }
        const el = document.getElementById(chave);
        if (el && valor != null) el.value = valor;
      });
      if (typeof ctx.aposPlaca === "function") ctx.aposPlaca();
      atualizar();
    }

    function preencherVazio(id, valor) {
      const el = document.getElementById(id);
      if (!el || !String(valor || "").trim() || String(el.value || "").trim()) return false;
      el.value = valor;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }

    async function importar(file) {
      botao.disabled = true;
      aviso("Lendo o print da consulta…");
      try {
        const texto = await textoDaImagem(file);
        const lido = lerTexto(texto);
        const financeiras = typeof ctx.financeiras === "function" ? ctx.financeiras() : [];
        const escritorios = typeof ctx.escritorios === "function" ? ctx.escritorios() : [];
        const financeiraId = casarCadastro(lido.financeira, lido.telefone, financeiras);
        const escritorioId = casarCadastro(lido.escritorio, lido.telefone, escritorios);
        const preenchidos = [];
        if (preencherVazio("vehiclePlate", lido.placa)) preenchidos.push("placa");
        if (preencherVazio("vehicleBrand", lido.marca)) preenchidos.push("marca");
        if (preencherVazio("vehicleModel", lido.modelo)) preenchidos.push("modelo");
        if (preencherVazio("vehicleColor", lido.cor)) preenchidos.push("cor");
        const fin = document.getElementById("vehicleFinanceira");
        if (financeiraId && fin && !String(fin.value || "").trim() && [...fin.options].some((o) => o.value === financeiraId)) {
          fin.value = financeiraId;
          fin.dispatchEvent(new Event("change", { bubbles: true }));
          preenchidos.push("financeira");
        }
        const esc = document.getElementById("vehicleAdvocacyOfficeId");
        if (escritorioId && esc && !String(esc.value || "").trim() && typeof ctx.definirEscritorio === "function") {
          ctx.definirEscritorio(escritorioId);
          preenchidos.push("escritório");
        }
        if (typeof ctx.aposPlaca === "function") ctx.aposPlaca();
        const faltas = [];
        if (lido.financeira && !financeiraId) faltas.push("financeira");
        if (lido.escritorio && !escritorioId) faltas.push("escritório");
        gravarRascunho(coletar(), false);
        if (!preenchidos.length && !faltas.length) {
          aviso("Não identifiquei placa, marca, modelo, cor, financeira ou escritório neste print. Preencha o que faltar manualmente.");
          return;
        }
        const partes = [];
        if (preenchidos.length) partes.push("Preenchido: " + preenchidos.join(", ") + ".");
        if (faltas.length) partes.push(faltas.join(" e ") + " lido sem cadastro correspondente. Escolha na lista.");
        partes.push("Confira antes de salvar.");
        aviso(partes.join(" "));
      } catch (err) {
        aviso(err && err.message ? err.message : "Não foi possível ler o print.");
      } finally {
        botao.disabled = false;
        arquivo.value = "";
      }
    }

    botao.addEventListener("click", () => {
      if (!podeMostrar()) return;
      if (!dispositivoAutorizado()) autorizarDispositivo();
      const rascunho = lerRascunho();
      if (rascunho && rascunho.aguardando) {
        arquivo.click();
        return;
      }
      gravarRascunho(coletar(), true);
      aviso("O Olho de Águia vai abrir. Faça a consulta e volte com um print da tela.");
      abrirAplicativo();
    });
    arquivo.addEventListener("change", () => {
      const file = arquivo.files && arquivo.files[0];
      if (file) importar(file);
    });
    arquivo.addEventListener("cancel", () => {
      const rascunho = lerRascunho();
      if (rascunho) gravarRascunho(rascunho.dados, false);
      aviso("Print não importado. Os dados já digitados continuam no formulário.");
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") atualizar();
    });
    api.atualizar = atualizar;
    api.restaurarRascunho = aplicarRascunho;
    atualizar();
  }

  const api = {
    lerTexto,
    casarCadastro,
    placaDe,
    android,
    dispositivoAutorizado,
    autorizarDispositivo,
    abrirAplicativo,
    ligar,
    ligarConsulta,
    atualizarConsulta() {},
    atualizar() {},
    restaurarRascunho() {},
    limparRascunho,
    pacote: PACOTE,
  };
  global.olhoDeAguia = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
