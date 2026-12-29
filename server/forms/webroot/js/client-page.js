import { el, field } from "./dom.js";
import { buildItems } from "./items.js";
import { encryptItems } from "./crypto.js";

/**
 * Página do cliente. `api` é a função request de api.js.
 */
export async function clientPage(root, { token, api }) {
  const form = await api("POST", "/forms/public/open.json", { token });
  const blocks = form.blocks.map((block) => ({ block, ...accessBlock(block) }));
  const submit = el("button", { type: "submit", className: "primary" }, "Enviar");

  root.replaceChildren(
    el("h1", {}, form.name),
    el("p", { className: "lead" }, "As respostas são criptografadas neste navegador antes do envio."),
    el("form", { noValidate: true, onsubmit: send }, blocks.map(({ node }) => node), submit),
  );

  async function send(event) {
    event.preventDefault();
    submit.disabled = true;
    const values = Object.fromEntries(blocks.map(({ block, read }) => [block.id, read()]));
    await api("POST", "/forms/public/submit.json", {
      token,
      submission_id: crypto.randomUUID(),
      metadata_key_id: form.metadata_key.id,
      items: await encryptItems(buildItems(form, values), form),
    });
    root.replaceChildren(
      el("h1", {}, "Respostas recebidas"),
      el("p", { className: "lead" }, "Tudo certo. Você já pode fechar esta página."),
    );
  }
}

function accessBlock(block) {
  const inputs = {
    url: el("input", { type: "url", maxLength: 1024, autocomplete: "off", placeholder: "https://" }),
    username: el("input", { type: "text", maxLength: 255, autocomplete: "off" }),
    password: el("input", { type: "password", maxLength: 4096, autocomplete: "new-password" }),
    note: el("textarea", { rows: 2, maxLength: 10000 }),
  };
  const node = el("fieldset", { className: "card" },
    el("legend", {}, block.label, block.required ? el("span", { className: "required" }, " (obrigatório)") : null),
    block.help ? el("p", { className: "help" }, block.help) : null,
    field("Endereço (URL)", inputs.url),
    field("Usuário ou e-mail", inputs.username),
    field("Senha", inputs.password),
    field("Observação", inputs.note));
  return {
    node,
    read: () => Object.fromEntries(Object.entries(inputs).map(([name, input]) =>
      [name, name === "password" ? input.value : input.value.trim()])),
  };
}
