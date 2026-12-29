import { el, field } from "./dom.js";
import { addBlock, updateBlock } from "./editor.js";

/** Área da equipe: monta o formulário e gera o link. `api` é a função request de api.js. */
export async function teamPage(root, { api }) {
  const folders = await api("GET", "/forms/folders.json");
  let form = { id: null, folder_id: folders[0]?.id, name: "", blocks: [], link: null };

  render();

  function render() {
    const folder = el("select", { onchange: () => { form.folder_id = folder.value; }, disabled: form.id !== null },
      folders.map(({ id, path }) => el("option", { value: id, selected: id === form.folder_id }, path)));
    const name = el("input", { type: "text", maxLength: 100, value: form.name, oninput: () => { form.name = name.value; } });

    root.replaceChildren(
      el("h1", {}, "Novo formulário"),
      field("Pasta do cliente", folder),
      field("Nome do formulário", name),
      el("div", { className: "blocks" }, form.blocks.map(blockCard)),
      el("div", { className: "actions" },
        el("button", { type: "button", onclick: () => { form.blocks = addBlock(form.blocks, "access"); render(); } },
          "Adicionar Acesso"),
        el("button", { type: "button", onclick: save }, "Salvar rascunho"),
        el("button", { type: "button", className: "primary", onclick: generateLink }, "Gerar link")),
      form.link ? field("Link para o cliente", el("input", { type: "text", readOnly: true, value: form.link })) : "",
    );
  }

  function blockCard(block) {
    const label = el("input", {
      type: "text", maxLength: 255, value: block.label,
      oninput: () => { form.blocks = updateBlock(form.blocks, block.id, { label: label.value }); },
    });
    return el("section", { className: "card" }, field("Nome do acesso", label));
  }

  async function save() {
    const { id, folder_id, name, blocks } = form;
    form = id
      ? await api("PUT", `/forms/${id}.json`, { name, blocks })
      : await api("POST", "/forms.json", { folder_id, name, blocks });
    render();
  }

  async function generateLink() {
    await save();
    form = await api("POST", `/forms/${form.id}/link.json`, {});
    render();
  }
}
