/**
 * Datas brasileiras independentes do locale do processo.
 * TZ=UTC node scripts/test-datas-br.cjs
 */
"use strict";

const assert = require("assert");
const api = require("../public/datas-br.js");
const periodo = require("../public/periodo-filtro.js");

assert.strictEqual(api.formatDate("2026-12-16"), "16/12/2026");
assert.strictEqual(api.formatDate("2026-01-05"), "05/01/2026");
assert.strictEqual(api.parseDate("16/12/2026"), "2026-12-16");
assert.strictEqual(api.parseDate("12/16/2026"), null);
assert.strictEqual(api.parseDate("31/02/2026"), null);
assert.strictEqual(api.parseDate("2026-12-16"), "2026-12-16");

// 2026-12-16 02:00 UTC = 2026-12-15 23:00 em Recife (UTC-3)
assert.strictEqual(api.formatDate("2026-12-16T02:00:00.000Z"), "15/12/2026");
assert.strictEqual(api.formatDateTime("2026-12-16T02:00:00.000Z"), "15/12/2026 23:00");
assert.strictEqual(api.formatTime("2026-12-16T02:05:00.000Z"), "23:05");
assert.strictEqual(api.ymd("2026-12-16T02:00:00.000Z"), "2026-12-15");

// Data de calendário gravada não pode deslocar o dia
assert.strictEqual(api.ymd("2026-12-16"), "2026-12-16");
assert.strictEqual(api.formatDateTime("2026-12-16"), "16/12/2026");

assert.strictEqual(api.parseDateTime("16/12/2026 08:30"), "2026-12-16T08:30");
assert.strictEqual(api.maskDate("16122026"), "16/12/2026");
assert.strictEqual(api.formatMonth("2026-12"), "12/2026");
assert.strictEqual(api.parseMonth("12/2026"), "2026-12");

assert.strictEqual(periodo.format("2026-12-16"), "16/12/2026");
assert.strictEqual(periodo.parse("16/12/2026"), "2026-12-16");
assert.ok(periodo.inRange("2026-12-16", "2026-12-16", "2026-12-16"));

// Diárias: diferença de calendário permanece a mesma após formatar
const entrada = "2026-12-01T12:00:00.000Z";
const saida = "2026-12-04T12:00:00.000Z";
const days = Math.round((new Date(saida) - new Date(entrada)) / 86400000);
assert.strictEqual(days, 3);
assert.strictEqual(api.formatDate(entrada), "01/12/2026");
assert.strictEqual(api.formatDate(saida), "04/12/2026");

console.log("ok — datas-br");
