import { el, field } from "./dom.js";
import { STATES } from "./states.js";

const date = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo",
});

/** Lista dos formulários das pastas que a pessoa pode editar. */
export function listPage(root, { api, folders, forms }) {
  const create = el("a", { className: "button primary", href: "/forms#novo" }, "Criar formulário");
  const duplicating = el("div");
  const heading = el("h1", {}, "Formulários de acesso");
  if (!forms.length) {
    root.replaceChildren(heading,
      el("div", { className: "card empty" },
        el("h2", {}, "Nenhum formulário ainda"),
        el("p", { className: "help" }, "Monte um formulário, envie o link ao cliente e receba os acessos na pasta dele."),
        create));
    return;
  }
  root.replaceChildren(
    el("div", { className: "bar" }, heading, create),
    duplicating,
    el("div", { className: "scroll" }, el("table", {},
      el("thead", {}, el("tr", {}, ["Nome", "Pasta", "Criado em", "Estado", "Ações"].map((title) => el("th", { scope: "col" }, title)))),
      el("tbody", {}, forms.map(row)))),
  );

  function row(form) {
    return el("tr", {},
      el("td", {}, el("a", { href: `/forms#${form.id}` }, form.name || "Formulário sem nome")),
      el("td", {}, form.folder),
      el("td", {}, date.format(new Date(form.created))),
      el("td", {}, el("span", { className: `state ${form.state}` }, STATES[form.state])),
      el("td", {}, el("button", { type: "button", onclick: () => askFolder(form) }, "Duplicar")));
  }

  function askFolder(form) {
    const folder = el("select", {}, folders.map(({ id, path }) => el("option", { value: id }, path)));
    const status = el("p", { className: "error", role: "alert", hidden: true });
    const duplicate = async () => {
      try {
        const copy = await api("POST", `/forms/${form.id}/duplicate.json`, { folder_id: folder.value });
        window.location.hash = copy.id;
      } catch (error) {
        status.textContent = error.status ? error.message : "Sem conexão com o Vault. Tente de novo.";
        status.hidden = false;
      }
    };
    duplicating.replaceChildren(el("section", { className: "card" },
      el("h2", {}, `Duplicar “${form.name || "Formulário sem nome"}”`),
      el("p", { className: "help" }, "Cria um rascunho com o mesmo nome e os mesmos blocos, sem link."),
      field("Pasta do novo rascunho", folder).node,
      el("div", { className: "actions" },
        el("button", { type: "button", className: "primary", onclick: duplicate }, "Criar rascunho"),
        el("button", { type: "button", onclick: () => duplicating.replaceChildren() }, "Cancelar")),
      status));
    folder.focus();
  }
}
