import { BLOCK_TYPES } from "./blocks.js";
import { el, field, group } from "./dom.js";
import { addBlock, applyTemplate, moveBlock, removeBlock, updateBlock } from "./editor.js";
import { STATES } from "./states.js";
import { TEMPLATES } from "./templates.js";

const LABELS = { access: "Nome do acesso", heading: "Título" };

/** Editor de um formulário: blocos, rascunho, link e revogação. */
export function editorPage(root, { api, folders, form }) {
  const status = el("p", { className: "status", role: "status" });
  let dragged = null;
  render();

  function render() {
    // Depois do link gerado nada muda: o cliente pode já estar respondendo.
    const locked = Boolean(form.state) && form.state !== "draft";
    const folder = el("select", { onchange: () => { form.folder_id = folder.value; }, disabled: form.id !== null },
      folders.map(({ id, path }) => el("option", { value: id, selected: id === form.folder_id }, path)));
    const name = el("input", { type: "text", maxLength: 100, value: form.name, oninput: () => { form.name = name.value; } });

    root.replaceChildren(
      el("p", {}, el("a", { href: "/forms" }, "Todos os formulários")),
      el("h1", {}, form.id ? form.name || "Formulário sem nome" : "Novo formulário"),
      locked ? el("p", { className: "lead" }, `Estado: ${STATES[form.state]}`) : "",
      form.link ? linkBox() : "",
      form.id ? "" : templates(),
      el("fieldset", { className: "plain", disabled: locked },
        field("Pasta do cliente", folder).node,
        field("Nome do formulário", name).node,
        el("div", { className: "blocks" }, form.blocks.map((block, index) => blockCard(block, index, locked))),
        locked ? null : editorActions()),
      status,
    );
  }

  function templates() {
    return group("Começar com um modelo", [el("div", { className: "actions" }, TEMPLATES.map((template) =>
      el("button", {
        type: "button",
        onclick: () => {
          if (form.blocks.length && !window.confirm("Trocar os blocos atuais pelos do modelo?")) return;
          form.blocks = applyTemplate(template);
          render();
        },
      }, template.name)))]).node;
  }

  function editorActions() {
    const add = (type) => {
      form.blocks = addBlock(form.blocks, type);
      render();
      card(form.blocks.at(-1).id).querySelector("input").focus();
    };
    return [
      group("Adicionar bloco", [el("div", { className: "actions" }, BLOCK_TYPES.map(({ type, name }) =>
        el("button", { type: "button", onclick: () => add(type) }, name)))]).node,
      el("div", { className: "actions" },
        el("button", { type: "button", onclick: () => run(save, "Rascunho salvo.") }, "Salvar rascunho"),
        el("button", { type: "button", className: "primary", onclick: () => run(generateLink, "Link gerado. Copie e envie ao cliente.") },
          "Gerar link")),
    ];
  }

  function linkBox() {
    const input = el("input", { type: "text", readOnly: true, value: form.link });
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(form.link);
        status.textContent = "Link copiado.";
      } catch {
        input.select();
        status.textContent = "O navegador não deixou copiar. O link está selecionado: use Ctrl+C.";
      }
    };
    const revoke = () => {
      if (window.confirm("Revogar o link? O cliente não vai mais conseguir responder.")) run(revokeLink, "Link revogado.");
    };
    return el("section", { className: "card" },
      field("Link para o cliente", input).node,
      el("div", { className: "actions" },
        el("button", { type: "button", className: "primary", onclick: copy }, "Copiar link"),
        el("button", { type: "button", className: "danger", onclick: revoke }, "Revogar link")));
  }

  function blockCard(block, index, locked) {
    const change = (changes) => { form.blocks = updateBlock(form.blocks, block.id, changes); };
    const label = el("input", { type: "text", maxLength: 255, value: block.label, oninput: () => change({ label: label.value }) });
    const help = el("textarea", { rows: 2, maxLength: 1000, value: block.help, oninput: () => change({ help: help.value }) });
    const required = el("input", { type: "checkbox", checked: block.required, onchange: () => change({ required: required.checked }) });
    const options = el("textarea", {
      rows: 4,
      value: block.options?.join("\n"),
      oninput: () => change({ options: options.value === "" ? [] : options.value.split("\n") }),
    });
    const { name } = BLOCK_TYPES.find(({ type }) => type === block.type);
    const move = (to) => {
      form.blocks = moveBlock(form.blocks, block.id, to);
      render();
      const buttons = card(block.id).querySelectorAll(".tools button:not(:disabled)");
      buttons[to > index && buttons.length > 2 ? 1 : 0].focus();
    };
    return el("section", {
      className: "card",
      ariaLabel: `${name} ${index + 1}`,
      "data-block": block.id,
      ondragover: (event) => { if (dragged) event.preventDefault(); },
      ondrop: (event) => {
        event.preventDefault();
        form.blocks = moveBlock(form.blocks, dragged, index);
        render();
      },
    },
    el("div", { className: "tools" },
      el("h2", { draggable: !locked, ondragstart: () => { dragged = block.id; }, ondragend: () => { dragged = null; } }, name),
      el("button", { type: "button", ariaLabel: "Mover para cima", disabled: index === 0, onclick: () => move(index - 1) }, "↑"),
      el("button", { type: "button", ariaLabel: "Mover para baixo", disabled: index === form.blocks.length - 1, onclick: () => move(index + 1) }, "↓"),
      el("button", { type: "button", onclick: () => { form.blocks = removeBlock(form.blocks, block.id); render(); } }, "Remover")),
    field(LABELS[block.type] ?? "Pergunta", label).node,
    field(block.type === "heading" ? "Instrução" : "Ajuda", help).node,
    block.type === "choice" ? field("Opções, uma por linha", options).node : null,
    block.type === "heading" ? null : el("label", { className: "option" }, required, "Obrigatória"));
  }

  let running = false;

  function card(id) {
    return root.querySelector(`[data-block="${id}"]`);
  }

  /** Faz a chamada e mostra na tela o resultado ou o motivo da recusa, sem perder o que foi digitado. */
  async function run(action, done) {
    if (running) return; // um clique duplo criaria dois formulários, cada um com seu link
    running = true;
    status.textContent = "";
    status.classList.remove("error");
    try {
      await action();
      render();
      status.textContent = done;
    } catch (error) {
      status.classList.add("error");
      status.textContent = error.status ? error.message : "Sem conexão com o Vault. Tente de novo.";
    } finally {
      running = false;
    }
  }

  async function save() {
    const { id, folder_id, name, blocks } = form;
    form = id
      ? await api("PUT", `/forms/${id}.json`, { name, blocks })
      : await api("POST", "/forms.json", { folder_id, name, blocks });
    window.history.replaceState(null, "", `/forms#${form.id}`);
  }

  async function generateLink() {
    await save();
    form = await api("POST", `/forms/${form.id}/link.json`, {});
  }

  async function revokeLink() {
    form = await api("POST", `/forms/${form.id}/revoke.json`, {});
  }
}
