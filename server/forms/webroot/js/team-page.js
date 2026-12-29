import { editorPage } from "./editor-page.js";

/** Área da equipe. O endereço guarda o formulário aberto: /forms#<id>. */
export async function teamPage(root, { api }) {
  const id = window.location.hash.slice(1);
  const folders = await api("GET", "/forms/folders.json");
  const form = id ? await api("GET", `/forms/${id}.json`) : { id: null, folder_id: folders[0]?.id, name: "", blocks: [] };
  editorPage(root, { api, folders, form });
}
