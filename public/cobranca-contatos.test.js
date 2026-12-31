/**
 * Busca e cópia de contatos do faturamento.
 * Executar: node public/cobranca-contatos.test.js
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const sandbox = {
  console,
  globalThis: null,
  __ampliState: {
    partners: [
      {
        id: "p1",
        nome: "Banco Aurora S.A.",
        nome_fantasia: "Aurora",
        cpf: "12.345.678/0001-90",
        tipo: "INSTITUICAO_FINANCEIRA",
        telefone: "(81) 98888-1111",
        email: "banco@aurora.test",
        endereco: "Rua do Sol",
        numero: "100",
        complemento: "Sala 2",
        bairro: "Boa Vista",
        cidade: "Recife",
        estado: "PE",
        cep: "50000-000",
        status: "ATIVO",
      },
      {
        id: "p2",
        nome: "Localiza Já",
        cpf: "11122233344",
        tipo: "LOCALIZADOR",
        whatsapp: "81977776666",
        status: "INATIVO",
      },
    ],
    advocacyOffices: [
      {
        id: "o1",
        name: "Silva Advocacia",
        trade_name: "Silva",
        cnpj: "98.765.432/0001-10",
        phone: "8133334444",
        email: "contato@silva.test",
        address: "Av. Conde",
        city: "Olinda",
        state: "PE",
        active: true,
      },
    ],
    partnerManagers: [
      { id: "m1", name: "Carla Gestora", cpf: "55566677788", phone: "81966665555", email: "carla@test", partner_id: "p1", status: "ATIVO" },
    ],
    advocacyOfficeManagers: [
      { id: "g1", name: "Paulo Gestor", cpf: "99988877766", whatsapp: "81955554444", office_id: "o1", active: true },
    ],
    financeContacts: [
      { id: "f1", tipo: "FORNECEDOR", nome: "Peças Norte", documento: "11222333000144", telefone: "8132221100", email: "pecas@norte.test", ativo: true },
      { id: "f2", tipo: "CLIENTE", nome: "Cliente Avulso Base", documento: "12312312312", telefone: "81911110000", ativo: true },
    ],
    towDrivers: [],
  },
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "cobranca-service.js"), "utf8"), sandbox);

const svc = sandbox.cobrancaService;
assert.ok(svc.billingContactCatalog, "catálogo de faturamento exportado");

const catalog = svc.billingContactCatalog();
assert.equal(catalog.some((c) => c.key === "partner:p2"), false, "parceiro inativo fora da busca");
assert.ok(catalog.some((c) => c.nome === "Banco Aurora S.A."));
assert.ok(catalog.some((c) => c.nome === "Silva Advocacia"));
assert.ok(catalog.some((c) => c.nome === "Carla Gestora"));
assert.ok(catalog.some((c) => c.nome === "Paulo Gestor"));
assert.ok(catalog.some((c) => c.nome === "Peças Norte"));
assert.ok(catalog.some((c) => c.nome === "Cliente Avulso Base"));

assert.ok(svc.searchBillingContacts("aurora").some((c) => c.nome === "Banco Aurora S.A."));
assert.equal(svc.searchBillingContacts("Silva").find((c) => c.kind === "advocacy_office").nomeFantasia, "Silva");
assert.equal(svc.searchBillingContacts("12345678000190")[0].nome, "Banco Aurora S.A.");
assert.equal(svc.searchBillingContacts("988881111")[0].nome, "Banco Aurora S.A.");
assert.equal(svc.searchBillingContacts("Peças")[0].tipoLabel, "Fornecedor");
assert.equal(svc.searchBillingContacts("zzz-inexistente").length, 0);

const origem = svc.billingContactByKey("partner:p1");
const copia = svc.snapshotBillingContact(origem);
copia.nome = "Nome só do documento";
copia.endereco = "Rua editada";
assert.equal(sandbox.__ampliState.partners[0].nome, "Banco Aurora S.A.");
assert.equal(sandbox.__ampliState.partners[0].endereco, "Rua do Sol");
assert.equal(svc.billingContactByKey("partner:p1").nome, "Banco Aurora S.A.");
assert.equal(copia.cidade, "Recife");
assert.equal(svc.formatBillingContato(copia.telefone, copia.email), "(81) 98888-1111 · banco@aurora.test");

const escritorio = svc.billingContactByKey("advocacy_office:o1");
assert.equal(escritorio.endereco, "Av. Conde");
assert.equal(escritorio.cidade, "Olinda");

console.log("cobranca-contatos.test.js ok");
