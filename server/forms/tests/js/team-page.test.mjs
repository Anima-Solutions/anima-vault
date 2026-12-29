import assert from "node:assert/strict";
import { test } from "node:test";
import { button, labelled, root, type, until } from "./dom.mjs";
import { teamPage } from "../../webroot/js/team-page.js";

/** Servidor simulado: guarda o formulário e devolve o que recebeu, como a API faz. */
function server() {
  const calls = [];
  let form = null;
  const api = async (method, path, data) => {
    calls.push({ method, path, data });
    if (path === "/forms/folders.json") return [{ id: "pasta-1", path: "Cliente Um" }];
    if (path.endsWith("/link.json")) return (form = { ...form, state: "waiting", link: "http://127.0.0.1/forms/r#t" });
    if (path.endsWith("/revoke.json")) return (form = { ...form, state: "revoked", link: null });
    return (form = { id: "form-1", state: "draft", link: null, ...form, ...data });
  };
  return { api, calls, saved: () => form };
}

test("FORM-05 o editor oferece os nove blocos e cada um entra no formulário", async () => {
  const main = root();
  const { api, saved } = server();
  await teamPage(main, { api });
  const names = ["Acesso", "Texto curto", "Texto longo", "Senha", "URL", "Número", "Sim/não", "Escolha única", "Título ou instrução"];
  for (const name of names) button(main, name).click();
  assert.deepEqual([...main.querySelectorAll(".blocks h2")].map((node) => node.textContent), names);

  button(main, "Salvar rascunho").click();
  await until(saved);
  assert.deepEqual(saved().blocks.map((block) => block.type), [
    "access", "short_text", "long_text", "password", "url", "number", "yes_no", "choice", "heading",
  ]);
});

test("FORM-07 marcar Obrigatória e salvar grava a pergunta como obrigatória", async () => {
  const main = root();
  const { api, saved } = server();
  await teamPage(main, { api });
  button(main, "Texto curto").click();
  type(labelled(main, "Pergunta"), "Empresa");
  labelled(main, "Obrigatória").click();
  button(main, "Salvar rascunho").click();
  await until(saved);

  assert.equal(saved().blocks[0].label, "Empresa");
  assert.equal(saved().blocks[0].required, true);
});

/** Editor com um formulário de um bloco e o link já gerado. */
async function published() {
  const main = root();
  const backend = server();
  await teamPage(main, backend);
  type(labelled(main, "Nome do formulário"), "Site");
  button(main, "Acesso").click();
  type(labelled(main, "Nome do acesso"), "Hospedagem");
  button(main, "Gerar link").click();
  await until(() => main.textContent.includes("Aguardando a resposta"));
  return { main, ...backend };
}

test("FORM-13 com o link ativo o editor trava os blocos", async () => {
  const { main } = await published();
  assert.ok(labelled(main, "Nome do acesso").matches(":disabled"));
  assert.ok(labelled(main, "Nome do formulário").matches(":disabled"));
  assert.throws(() => button(main, "Salvar rascunho"));
});

test("FORM-37 revogar pede confirmação e mostra o estado revogado", async () => {
  const { main, calls } = await published();
  const answers = [false, true];
  window.confirm = () => answers.shift();
  button(main, "Revogar link").click();
  assert.ok(!calls.some(({ path }) => path.endsWith("/revoke.json")));

  button(main, "Revogar link").click();
  await until(() => main.textContent.includes("Revogado"));
  assert.throws(() => labelled(main, "Link para o cliente"));
});
