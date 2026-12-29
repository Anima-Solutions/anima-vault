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

/** Rótulo, campo e ajuda ligados entre si para leitores de tela. */
export function field(label, input, { help = "", required = false } = {}) {
  input.id ||= `campo-${++lastId}`;
  const helpNode = help ? el("p", { className: "help", id: `${input.id}-ajuda` }, help) : null;
  if (helpNode) input.setAttribute("aria-describedby", helpNode.id);
  return el("div", { className: "field" },
    el("label", { htmlFor: input.id }, label, required ? el("span", { className: "required" }, " (obrigatório)") : null),
    helpNode,
    input);
}
