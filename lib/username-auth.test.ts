import assert from "node:assert/strict";
import { isValidUsername, pickAuthUserForUsername, usernameFromAuthEmail, usernameRejection } from "./username-auth.ts";

assert.equal(usernameRejection(""), "Informe o usuário.");
assert.match(usernameRejection("maria@empresa.com") || "", /não identifica o login/);
assert.equal(usernameRejection("joao"), null);
assert.equal(isValidUsername("maria.pista"), true);
assert.equal(isValidUsername("ab"), false);
assert.equal(usernameFromAuthEmail("Joao@gestor.invalid"), "joao");
assert.equal(usernameFromAuthEmail("Fernando@Empresa.com"), "fernando");

const principal = { id: "adm", email: "fernando@empresa.com", created_at: "2024-01-01" };
const pista = { id: "pista", email: "joao@gestor.invalid", created_at: "2025-01-01" };
const sameName = { id: "outro", email: "joao@outra.com", created_at: "2023-01-01" };

assert.equal(pickAuthUserForUsername("fernando", [principal]).user?.id, "adm");
assert.equal(pickAuthUserForUsername("joao", [pista, sameName]).user?.id, "pista");
assert.equal(pickAuthUserForUsername("joao", [pista, sameName], "outro").user?.id, "outro");
assert.equal(pickAuthUserForUsername("ana", [principal, pista]).user, null);
assert.equal(
  pickAuthUserForUsername("ana", [
    { id: "a", email: "ana@a.com" },
    { id: "b", email: "ana@b.com" },
  ]).ambiguous,
  true
);

console.log("username-auth.test.ts ok");
