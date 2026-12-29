import assert from "node:assert/strict";
import { test } from "node:test";
import { button, labelled, root, type, until } from "./dom.mjs";
import { ApiError } from "../../webroot/js/api.js";
import { teamPage } from "../../webroot/js/team-page.js";

/** Servidor simulado: guarda o formulário e devolve o que recebeu, como a API faz. */
function server() {
  const calls = [];
  let form = null;
  window.history.replaceState(null, "", "#novo");
  const api = async (method, path, data) => {
    calls.push({ method, path, data });
    if (path === "/forms/folders.json") return [{ id: "pasta-1", path: "Cliente Um" }];
    if (method === "GET") return structuredClone(form);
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
  await until(() => main.textContent.includes("Aguardando"));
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

const names = (main) => [...main.querySelectorAll(".blocks section")].map((card) => labelled(card, "Nome do acesso").value);
const tool = (main, index, label) => {
  const card = main.querySelectorAll(".blocks section")[index];
  return card.querySelector(`button[aria-label="${label}"]`) ?? button(card, label);
};

/** Editor com três Acessos: A, B e C. */
async function threeBlocks() {
  const main = root();
  const backend = server();
  await teamPage(main, backend);
  for (const [i, label] of ["A", "B", "C"].entries()) {
    button(main, "Acesso").click();
    type(labelled(main.querySelectorAll(".blocks section")[i], "Nome do acesso"), label);
  }
  return { main, ...backend };
}

test("FORM-04 cada modelo pronto preenche o editor com blocos editáveis", async () => {
  const main = root();
  const { api, saved } = server();
  await teamPage(main, { api });
  window.confirm = () => true;
  const count = () => main.querySelectorAll(".blocks section").length;
  for (const [name, blocks] of [["Site e hospedagem", 5], ["Redes sociais", 6], ["Anúncios e métricas", 5], ["Em branco", 0]]) {
    button(main, name).click();
    assert.equal(count(), blocks, name);
  }
  button(main, "Site e hospedagem").click();
  const label = labelled(main, "Nome do acesso");
  assert.equal(label.value, "Painel do site");
  assert.ok([...main.querySelectorAll(".blocks input, .blocks textarea")].every((input) => !input.matches(":disabled")));
  type(label, "WordPress");
  button(main, "Salvar rascunho").click();
  await until(saved);
  assert.equal(saved().blocks[0].label, "WordPress");
  assert.equal(new Set(saved().blocks.map(({ id }) => id)).size, 5);
});

test("FORM-06 mover, remover e salvar mostra a nova ordem ao reabrir", async () => {
  const { main, api, saved } = await threeBlocks();
  tool(main, 0, "Mover para baixo").click();
  assert.deepEqual(names(main), ["B", "A", "C"]);
  assert.equal(document.activeElement.getAttribute("aria-label"), "Mover para baixo");
  tool(main, 2, "Mover para cima").click();
  assert.deepEqual(names(main), ["B", "C", "A"]);
  tool(main, 0, "Remover").click();
  assert.deepEqual(names(main), ["C", "A"]);
  assert.ok(tool(main, 0, "Mover para cima").disabled);
  assert.ok(tool(main, 1, "Mover para baixo").disabled);
  button(main, "Salvar rascunho").click();
  await until(() => main.textContent.includes("Rascunho salvo."));

  assert.equal(window.location.hash, `#${saved().id}`);
  const reopened = root();
  await teamPage(reopened, { api });
  assert.deepEqual(names(reopened), ["C", "A"]);
});

test("FORM-06 arrastar um bloco sobre outro o leva para aquela posição", async () => {
  const { main } = await threeBlocks();
  const cards = main.querySelectorAll(".blocks section");
  cards[2].querySelector("h2").dispatchEvent(new window.Event("dragstart", { bubbles: true }));
  cards[0].dispatchEvent(new window.Event("drop", { bubbles: true, cancelable: true }));
  assert.deepEqual(names(main), ["C", "A", "B"]);
});

test("FORM-08 a recusa ao gerar o link aparece na tela e mantém o que foi digitado", async () => {
  const main = root();
  const { api } = server();
  await teamPage(main, { api: async (method, path, data) => {
    if (path.endsWith("/link.json")) throw new ApiError(400, null, "Dê um nome ao formulário.");
    return api(method, path, data);
  } });
  button(main, "Acesso").click();
  type(labelled(main, "Nome do acesso"), "Hospedagem");
  button(main, "Gerar link").click();
  await until(() => main.textContent.includes("Dê um nome ao formulário."));
  assert.equal(labelled(main, "Nome do acesso").value, "Hospedagem");
});

test("FORM-12 Copiar link copia o endereço completo e confirma na tela", async () => {
  const { main } = await published();
  const copied = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true, value: { clipboard: { writeText: async (text) => { copied.push(text); } } },
  });
  button(main, "Copiar link").click();
  await until(() => main.textContent.includes("Link copiado."));
  assert.deepEqual(copied, ["http://127.0.0.1/forms/r#t"]);
});

/** Lista com os formulários dados e duas pastas. */
async function listPage(forms) {
  const main = root();
  const calls = [];
  window.history.replaceState(null, "", "#");
  await teamPage(main, { api: async (method, path, data) => {
    calls.push({ method, path, data });
    if (path === "/forms/list.json") return forms;
    if (path === "/forms/folders.json") return [{ id: "p1", path: "Cliente Um" }, { id: "p2", path: "Clientes / Dois" }];
    return { id: "copia", folder_id: "p2", name: "Site", blocks: [], state: "draft", link: null };
  } });
  return { main, calls };
}

test("FORM-35 a lista mostra nome, pasta, data e estado de cada formulário", async () => {
  const states = { draft: "Rascunho", waiting: "Aguardando", submitted: "Respondido", expired: "Vencido", revoked: "Revogado" };
  const { main } = await listPage(Object.keys(states).map((state, i) => ({
    id: `f${i}`, name: `Form ${i}`, folder: "Clientes / Um", created: "2026-12-30T01:30:00+00:00", state,
  })));
  const rows = [...main.querySelectorAll("tbody tr")].map((row) => [...row.cells].slice(0, 4).map((cell) => cell.textContent));
  assert.deepEqual(rows, Object.values(states).map((state, i) => [`Form ${i}`, "Clientes / Um", "29/12/2026", state]));
  assert.equal(main.querySelector("tbody a").getAttribute("href"), "/forms#f0");
});

test("FORM-36 sem formulários, a lista mostra o estado vazio com a ação de criar", async () => {
  const { main } = await listPage([]);
  assert.match(main.textContent, /Nenhum formulário ainda/);
  assert.equal(main.querySelectorAll("table").length, 0);
  assert.equal([...main.querySelectorAll("a")].find((a) => a.textContent === "Criar formulário").getAttribute("href"), "/forms#novo");
});

test("FORM-42 Duplicar pede a pasta e abre o rascunho criado nela", async () => {
  const { main, calls } = await listPage([
    { id: "f1", name: "Site", folder: "Cliente Um", created: "2026-12-29T12:00:00+00:00", state: "submitted" },
  ]);
  button(main, "Duplicar").click();
  type(labelled(main, "Pasta do novo rascunho"), "p2");
  button(main, "Criar rascunho").click();
  await until(() => window.location.hash === "#copia");

  assert.deepEqual(calls.find(({ method }) => method === "POST"), { method: "POST", path: "/forms/f1/duplicate.json", data: { folder_id: "p2" } });
});

test("FORM-10 um clique duplo em Gerar link cria um único formulário e um único link", async () => {
  const main = root();
  const { api, calls, saved } = server();
  await teamPage(main, { api });
  button(main, "Acesso").click();
  type(labelled(main, "Nome do acesso"), "Hospedagem");
  const generate = button(main, "Gerar link");
  generate.click();
  generate.click();
  await until(() => saved()?.state === "waiting");
  assert.deepEqual(calls.filter(({ method }) => method === "POST").map(({ path }) => path), ["/forms.json", "/forms/form-1/link.json"]);
});
