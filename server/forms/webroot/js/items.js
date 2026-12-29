/**
 * Transforma as respostas em itens do Vault (formato v5), ainda legíveis: só existem na memória do navegador.
 * Cada item: { block_id, use, metadata, secret }.
 */
export function buildItems(form, values) {
  return form.blocks
    .filter((block) => block.type === "access" && isFilled(values[block.id]))
    .map((block) => accessItem(block, values[block.id]));
}

function isFilled(access) {
  return Object.values(access ?? {}).some((value) => value !== "");
}

function accessItem(block, { url, username, password, note }) {
  return {
    block_id: block.id,
    use: "access",
    metadata: {
      object_type: "PASSBOLT_RESOURCE_METADATA",
      name: block.label,
      ...(username ? { username } : {}),
      ...(url ? { uris: [url] } : {}),
    },
    secret: {
      object_type: "PASSBOLT_SECRET_DATA",
      password: password ?? "",
      ...(note ? { description: note } : {}),
    },
  };
}
