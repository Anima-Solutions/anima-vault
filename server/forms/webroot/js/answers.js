import { ACCESS_LIMITS, ANSWERS_LIMIT, LIMITS } from "./blocks.js";

const REQUIRED = "Preencha este campo.";

/**
 * Confere as respostas antes de criptografar: depois disso o servidor não consegue mais ler nada.
 * Devolve uma mensagem por campo, com a chave `<bloco>` ou `<bloco>.<campo do Acesso>`; a chave "" vale para o todo.
 */
export function validateAnswers(blocks, values) {
  const errors = {};
  let total = 0;
  for (const block of blocks) {
    const value = values[block.id];
    if (block.type === "access") {
      validateAccess(block, value, errors);
    } else if (block.type !== "heading") {
      const message = checkAnswer(block, value);
      if (message) errors[block.id] = message;
      total += String(value ?? "").length;
    }
  }
  if (total > ANSWERS_LIMIT) errors[""] = `As respostas somam mais de ${ANSWERS_LIMIT} caracteres. Reduza os textos longos.`;
  else if (!Object.keys(errors).length && !blocks.some(({ id }) => isAnswered(values[id]))) {
    errors[""] = "Preencha ao menos uma resposta.";
  }
  return errors;
}

/** Se há algo a gravar para o valor de um bloco. */
export function isAnswered(value) {
  if (value !== null && typeof value === "object") return Object.values(value).some((part) => part !== "");
  return value !== undefined && value !== null && value !== "";
}

/** Endereço completo, com https:// quando o cliente não digitou o protocolo; nulo se não for um endereço da web. */
export function parseUrl(text) {
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const { protocol, hostname } = new URL(full);
    return /^https?:$/.test(protocol) && hostname.includes(".") && !/\s/.test(text) ? full : null;
  } catch {
    return null;
  }
}

/** Número digitado no padrão brasileiro (1.234,56) ou com ponto decimal; nulo se não puder ser guardado sem perda. */
export function parseNumber(text) {
  const grouped = /^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text); // 1.500 é mil e quinhentos; 1.5 e 0.500 são decimais
  const normal = (grouped ? text.replaceAll(".", "") : text).replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(normal)) return null;
  const digits = normal.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length <= 15 ? Number(normal) : null;
}

function validateAccess(block, value, errors) {
  for (const [name, limit] of Object.entries(ACCESS_LIMITS)) {
    if (value[name].length > limit) errors[`${block.id}.${name}`] = tooLong(limit);
  }
  const urlError = value.url && checkUrl(value.url, ACCESS_LIMITS.url);
  if (urlError) errors[`${block.id}.url`] = urlError;
  if (block.required && !value.password) errors[`${block.id}.password`] = REQUIRED;
}

function checkAnswer({ type, required, options }, value) {
  if (!isAnswered(value)) return required ? REQUIRED : null;
  if (value.length > LIMITS[type]) return tooLong(LIMITS[type]);
  if (type === "url") return checkUrl(value, LIMITS.url);
  if (type === "number" && parseNumber(value) === null) return "Digite um número válido, com até 15 dígitos.";
  if (type === "choice" && !options.includes(value)) return "Escolha uma das opções.";
  return null;
}

/** O limite vale para o endereço que será gravado, já com o protocolo. */
function checkUrl(text, limit) {
  const url = parseUrl(text);
  if (!url) return "Digite um endereço válido, como https://exemplo.com.";
  return url.length > limit ? tooLong(limit) : null;
}

function tooLong(limit) {
  return `Use no máximo ${limit} caracteres.`;
}
