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
