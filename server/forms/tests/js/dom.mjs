import { JSDOM } from "jsdom";

const { window } = new JSDOM("<!doctype html><main></main>", { url: "http://127.0.0.1/" });
// O jsdom não implementa WebCrypto: as páginas usam o do Node, com a mesma interface do navegador.
Object.defineProperty(window, "crypto", { value: globalThis.crypto });
Object.assign(globalThis, { window, document: window.document });

export const root = () => {
  document.body.replaceChildren(document.createElement("main"));
  return document.querySelector("main");
};

/** Campo pelo texto do rótulo, como uma pessoa encontra. */
export function labelled(scope, text) {
  const label = [...scope.querySelectorAll("label")].find((node) => node.textContent.startsWith(text));
  if (!label) throw new Error(`Rótulo não encontrado: ${text}`);
  return label.control;
}

export function button(scope, text) {
  const found = [...scope.querySelectorAll("button")].find((node) => node.textContent === text);
  if (!found) throw new Error(`Botão não encontrado: ${text}`);
  return found;
}

export function type(input, value) {
  input.value = value;
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
}

/** Espera o DOM chegar ao estado pedido. */
export async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Não aconteceu: ${check}`);
}
