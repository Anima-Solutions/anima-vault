import { el, field, group } from "./dom.js";
import { BLOCK_TYPES } from "./blocks.js";
import { addBlock, updateBlock } from "./editor.js";

const STATES = {
  waiting: "Aguardando a resposta do cliente",
  submitted: "Respondido",
  expired: "Vencido",
  revoked: "Revogado",
};
const LABELS = { access: "Nome do acesso", heading: "Título" };

/** Área da equipe: monta o formulário e gera o link. `api` é a função request de api.js. */
export async function teamPage(root, { api }) {
  const folders = await api("GET", "/forms/folders.json");
  let form = { id: null, folder_id: folders[0]?.id, name: "", blocks: [], link: null };

  render();

  function render() {
    // Depois do link gerado nada muda: o cliente pode já estar respondendo.
    const locked = Boolean(form.state) && form.state !== "draft";
    const folder = el("select", { onchange: () => { form.folder_id = folder.value; }, disabled: form.id !== null },
      folders.map(({ id, path }) => el("option", { value: id, selected: id === form.folder_id }, path)));
    const name = el("input", { type: "text", maxLength: 100, value: form.name, oninput: () => { form.name = name.value; } });

    root.replaceChildren(
      el("h1", {}, form.id ? form.name || "Formulário sem nome" : "Novo formulário"),
      locked ? el("p", { className: "lead" }, STATES[form.state]) : "",
      form.link ? linkBox() : "",
      el("fieldset", { className: "plain", disabled: locked },
        field("Pasta do cliente", folder).node,
        field("Nome do formulário", name).node,
        el("div", { className: "blocks" }, form.blocks.map(blockCard)),
        locked ? null : editorActions()),
    );
  }

  function editorActions() {
    return [
      group("Adicionar bloco", [el("div", { className: "actions" }, BLOCK_TYPES.map(({ type, name }) =>
        el("button", { type: "button", onclick: () => { form.blocks = addBlock(form.blocks, type); render(); } }, name)))]).node,
      el("div", { className: "actions" },
        el("button", { type: "button", onclick: save }, "Salvar rascunho"),
        el("button", { type: "button", className: "primary", onclick: generateLink }, "Gerar link")),
    ];
  }

  function linkBox() {
    return el("section", { className: "card" },
      field("Link para o cliente", el("input", { type: "text", readOnly: true, value: form.link })).node,
      el("div", { className: "actions" },
        el("button", { type: "button", className: "danger", onclick: revoke }, "Revogar link")));
  }

  function blockCard(block) {
    const change = (changes) => { form.blocks = updateBlock(form.blocks, block.id, changes); };
    const label = el("input", { type: "text", maxLength: 255, value: block.label, oninput: () => change({ label: label.value }) });
    const help = el("textarea", { rows: 2, maxLength: 1000, value: block.help, oninput: () => change({ help: help.value }) });
    const required = el("input", { type: "checkbox", checked: block.required, onchange: () => change({ required: required.checked }) });
    const options = el("textarea", {
      rows: 4, value: block.options?.join("\n"), oninput: () => change({ options: options.value.split("\n") }),
    });
    const { name } = BLOCK_TYPES.find(({ type }) => type === block.type);
    return el("section", { className: "card", ariaLabel: name },
      el("h2", {}, name),
      field(LABELS[block.type] ?? "Pergunta", label).node,
      field(block.type === "heading" ? "Instrução" : "Ajuda", help).node,
      block.type === "choice" ? field("Opções, uma por linha", options).node : null,
      block.type === "heading" ? null : el("label", { className: "option" }, required, "Obrigatória"));
  }

  async function save() {
    const { id, folder_id, name, blocks } = form;
    form = id
      ? await api("PUT", `/forms/${id}.json`, { name, blocks })
      : await api("POST", "/forms.json", { folder_id, name, blocks });
    render();
  }

  async function revoke() {
    if (!window.confirm("Revogar o link? O cliente não vai mais conseguir responder.")) return;
    form = await api("POST", `/forms/${form.id}/revoke.json`, {});
    render();
  }

  async function generateLink() {
    await save();
    form = await api("POST", `/forms/${form.id}/link.json`, {});
    render();
  }
}
