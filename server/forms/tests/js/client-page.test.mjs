import assert from "node:assert/strict";
import { test } from "node:test";
import { button, labelled, root, type, until } from "./dom.mjs";
import { block, decrypt, metadata, openForm, person } from "./fixtures.mjs";
import { clientPage } from "../../webroot/js/client-page.js";

/** Abre a página com um servidor simulado que guarda os envios. */
async function open(blocks) {
  const main = root();
  const sent = [];
  await clientPage(main, {
    token: "t",
    api: async (method, path, data) => {
      if (path.endsWith("open.json")) return openForm(blocks);
      sent.push(data);
      return null;
    },
  });
  return { main, sent };
}

const QUESTIONS = [
  block("heading", "Dados da loja", { help: "Leva dois minutos" }),
  block("short_text", "Empresa", { required: true }),
  block("url", "Site"),
  block("yes_no", "Tem blog?"),
  block("choice", "Plano", { options: ["Básico", "Completo"] }),
];

test("FORM-18 o envio com erro indica o campo, leva o foco a ele e não sai do navegador", async () => {
  const { main, sent } = await open(QUESTIONS);
  type(labelled(main, "Site"), "nada");
  button(main, "Enviar").click();

  const company = labelled(main, "Empresa");
  const error = (input) => document.getElementById(input.getAttribute("aria-describedby").split(" ").at(-1));
  assert.equal(company.getAttribute("aria-invalid"), "true");
  assert.equal(error(company).textContent, "Preencha este campo.");
  assert.equal(error(company).hidden, false);
  assert.match(error(labelled(main, "Site")).textContent, /endereço válido/);
  assert.equal(document.activeElement, company);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(sent, []);

  type(company, "Loja");
  type(labelled(main, "Site"), "loja.com");
  button(main, "Enviar").click();
  await until(() => main.textContent.includes("Respostas recebidas"));
  assert.equal(sent.length, 1);
});

test("FORM-26 o item de respostas sai criptografado com cada pergunta e a data de São Paulo", async () => {
  const { main, sent } = await open(QUESTIONS);
  type(labelled(main, "Empresa"), "Loja");
  labelled(main, "Não").click();
  labelled(main, "Completo").click();
  button(main, "Enviar").click();
  await until(() => sent.length === 1);

  const [item, ...others] = sent[0].items;
  assert.deepEqual(others, []);
  assert.equal(item.block_id, null);
  const open_ = await decrypt(item.metadata, metadata);
  assert.equal(open_.name, "Formulário: Acessos do site - 29/12/2026");
  assert.equal(open_.resource_type_id, "tipo-respostas");
  assert.deepEqual(open_.custom_fields.map(({ metadata_key }) => metadata_key), ["Empresa", "Tem blog?", "Plano"]);
  const secret = await decrypt(item.secrets[0].data, person);
  assert.deepEqual(secret.custom_fields.map(({ secret_value }) => secret_value), ["Loja", false, "Completo"]);
});
