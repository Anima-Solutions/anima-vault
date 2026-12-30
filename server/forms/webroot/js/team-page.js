import { el } from "./dom.js";
import { editorPage } from "./editor-page.js";
import { listPage } from "./list-page.js";

/** Área da equipe. O endereço diz o que abrir: /forms lista, /forms#novo cria, /forms#<id> abre um formulário. */
export async function teamPage(root, { api }) {
  const id = window.location.hash.slice(1);
  try {
    const folders = await api("GET", "/forms/folders.json");
    if (!folders.length) return showProblem("Você ainda não pode criar formulários", "Peça permissão de edição na pasta do cliente no Vault.");
    if (!id) return listPage(root, { api, folders, forms: await api("GET", "/forms/list.json") });
    const form = id === "novo" ? { id: null, folder_id: folders[0].id, name: "", blocks: [] } : await api("GET", `/forms/${id}.json`);
    editorPage(root, { api, folders, form });
  } catch (error) {
    showProblem("Não foi possível abrir", error.status ? error.message : "Sem conexão com o Vault. Recarregue a página.");
  }

  function showProblem(title, text) {
    root.replaceChildren(el("h1", {}, title), el("p", { className: "lead" }, text));
  }
}
