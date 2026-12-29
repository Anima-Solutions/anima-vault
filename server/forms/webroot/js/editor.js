/** Mudanças na lista de blocos do formulário. Cada função devolve uma lista nova. */
export function addBlock(blocks, type) {
  return [...blocks, withId({ type, label: "", help: "", required: false, ...(type === "choice" ? { options: [] } : {}) })];
}

export function updateBlock(blocks, id, changes) {
  return blocks.map((block) => (block.id === id ? { ...block, ...changes } : block));
}

export function removeBlock(blocks, id) {
  return blocks.filter((block) => block.id !== id);
}

/** Leva o bloco para a posição `index`, limitada às pontas da lista. */
export function moveBlock(blocks, id, index) {
  const others = removeBlock(blocks, id);
  const target = Math.max(0, Math.min(index, others.length));
  return [...others.slice(0, target), blocks.find((block) => block.id === id), ...others.slice(target)];
}

export const applyTemplate = ({ blocks }) => blocks.map(withId);

function withId(block) {
  return { id: crypto.randomUUID(), ...block };
}
