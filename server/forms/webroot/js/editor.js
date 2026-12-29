/** Mudanças na lista de blocos do formulário. Cada função devolve uma lista nova. */
export function addBlock(blocks, type) {
  return [...blocks, {
    id: crypto.randomUUID(), type, label: "", help: "", required: false, ...(type === "choice" ? { options: ["", ""] } : {}),
  }];
}

export function updateBlock(blocks, id, changes) {
  return blocks.map((block) => (block.id === id ? { ...block, ...changes } : block));
}
