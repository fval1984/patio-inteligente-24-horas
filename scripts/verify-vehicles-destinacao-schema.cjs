/**
 * Contrato app ↔ banco: destinação / responsável pela restituição.
 * node scripts/verify-vehicles-destinacao-schema.cjs
 *
 * Campos usados em public/app.html no save/load da ficha.
 */
"use strict";

const assert = require("assert");

const APP_COLUMNS = ["destinacao", "restituicao_responsavel_nome"];
const ALLOWED_DESTINACAO = new Set([null, "RESTITUICAO", "LEILAO"]);

function normalizeDestinacao(raw) {
  const v = String(raw || "")
    .trim()
    .toUpperCase();
  if (v === "RESTITUICAO" || v === "LEILAO") return v;
  return null;
}

function destinacaoPatchFromUi(ui, existing) {
  const dest =
    normalizeDestinacao(ui && ui.destinacao) ||
    normalizeDestinacao(existing && existing.destinacao);
  const nomeUi = String((ui && ui.restituicaoResponsavel) || "").trim();
  const nomeExist = String((existing && existing.restituicao_responsavel_nome) || "").trim();
  const patch = {};
  if (dest) patch.destinacao = dest;
  if (dest === "RESTITUICAO") {
    patch.restituicao_responsavel_nome = nomeUi || nomeExist;
  } else if (dest === "LEILAO") {
    patch.restituicao_responsavel_nome = nomeExist || null;
  }
  return patch;
}

assert.deepStrictEqual(APP_COLUMNS, ["destinacao", "restituicao_responsavel_nome"]);
assert.strictEqual(normalizeDestinacao("restituicao"), "RESTITUICAO");
assert.strictEqual(normalizeDestinacao("LEILAO"), "LEILAO");
assert.strictEqual(normalizeDestinacao(""), null);
assert.ok(ALLOWED_DESTINACAO.has(normalizeDestinacao("LEILAO")));

const patchRest = destinacaoPatchFromUi(
  { destinacao: "RESTITUICAO", restituicaoResponsavel: "Maria Silva" },
  {}
);
assert.strictEqual(patchRest.destinacao, "RESTITUICAO");
assert.strictEqual(patchRest.restituicao_responsavel_nome, "Maria Silva");

const patchLeilao = destinacaoPatchFromUi({ destinacao: "LEILAO", restituicaoResponsavel: "" }, {});
assert.strictEqual(patchLeilao.destinacao, "LEILAO");

console.log("ok — contrato destinacao / restituicao_responsavel_nome");
