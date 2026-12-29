import { ACCESS_LIMITS, LIMITS } from "./blocks.js";
import { el, field, group, newId } from "./dom.js";

/**
 * Desenha um bloco para o cliente responder.
 * Devolve { node, read, fields }: `fields` tem um controle de erro por chave de validateAnswers.
 */
export function renderBlock(block) {
  const { id, type, label, help, required } = block;
  if (type === "heading") {
    return { node: el("section", { className: "heading" }, el("h2", {}, label), help ? el("p", { className: "help" }, help) : null), read: () => null, fields: {} };
  }
  if (type === "access") return renderAccess(block);
  if (type === "yes_no") return radios(block, [["Sim", true], ["Não", false]]);
  if (type === "choice") return radios(block, block.options.map((option) => [option, option]));

  const input = INPUTS[type]();
  input.maxLength = LIMITS[type];
  const control = field(label, input, { help, required });
  return { node: control.node, read: () => (type === "password" ? input.value : input.value.trim()), fields: { [id]: control } };
}

const text = (props) => el("input", { type: "text", autocomplete: "off", ...props });
const INPUTS = {
  short_text: () => text(),
  long_text: () => el("textarea", { rows: 4 }),
  password: () => text({ type: "password", autocomplete: "new-password" }),
  url: () => text({ inputMode: "url", placeholder: "https://" }),
  number: () => text({ inputMode: "decimal" }),
};

function renderAccess({ id, label, help, required }) {
  const inputs = {
    url: INPUTS.url(), username: text(), password: INPUTS.password(), note: el("textarea", { rows: 2 }),
  };
  for (const [name, input] of Object.entries(inputs)) input.maxLength = ACCESS_LIMITS[name];
  const controls = {
    url: field("Endereço (URL)", inputs.url),
    username: field("Usuário ou e-mail", inputs.username),
    password: field("Senha", inputs.password, { required }),
    note: field("Observação", inputs.note),
  };
  const { node } = group(label, Object.values(controls).map((control) => control.node), { help, className: "card" });
  return {
    node,
    read: () => Object.fromEntries(Object.entries(inputs).map(([name, input]) =>
      [name, name === "password" ? input.value : input.value.trim()])),
    fields: Object.fromEntries(Object.entries(controls).map(([name, control]) => [`${id}.${name}`, control])),
  };
}

function radios({ id, label, help, required }, options) {
  const name = newId();
  const inputs = options.map(() => el("input", { type: "radio", name }));
  const control = group(label, options.map(([text], i) => el("label", { className: "option" }, inputs[i], text)), { help, required });
  return {
    node: control.node,
    read: () => options[inputs.findIndex(({ checked }) => checked)]?.[1] ?? null,
    fields: { [id]: control },
  };
}
