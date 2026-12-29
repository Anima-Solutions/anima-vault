/** Cria um elemento. Texto entra sempre como texto, nunca como HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name in node && name !== "list") node[name] = value;
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

let lastId = 0;
export const newId = () => `campo-${++lastId}`;

const requiredMark = (required) => (required ? el("span", { className: "required" }, " (obrigatório)") : null);

/** Rótulo, ajuda, campo e erro ligados entre si para leitores de tela. `showError("")` limpa o erro. */
export function field(label, input, { help = "", required = false } = {}) {
  input.id ||= newId();
  return describe(input, help, (helpNode, error) => el("div", { className: "field" },
    el("label", { htmlFor: input.id }, label, requiredMark(required)), helpNode, input, error), () => input);
}

/** Grupo de campos com um título: Acesso, sim/não e escolha única. */
export function group(label, children, { help = "", required = false, className = "field" } = {}) {
  const node = el("fieldset", { className });
  return describe(node, help, (helpNode, error) => {
    node.append(el("legend", {}, label, requiredMark(required)), ...[helpNode].filter(Boolean), ...children, error);
    return node;
  }, () => node.querySelector("input"));
}

function describe(target, help, build, focusTarget) {
  const id = newId();
  const helpNode = help ? el("p", { className: "help", id: `${id}-ajuda` }, help) : null;
  const error = el("p", { className: "error", id: `${id}-erro`, hidden: true });
  const node = build(helpNode, error);
  target.setAttribute("aria-describedby", [helpNode?.id, error.id].filter(Boolean).join(" "));
  return {
    node,
    focus: () => focusTarget().focus(),
    showError(message) {
      error.textContent = message;
      error.hidden = !message;
      if (message) target.setAttribute("aria-invalid", "true");
      else target.removeAttribute("aria-invalid");
    },
  };
}
