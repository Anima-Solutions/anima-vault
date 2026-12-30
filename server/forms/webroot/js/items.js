import { isAnswered, parseAccessUrl, parseNumber, parseUrl } from "./answers.js";

/** Tipo do campo personalizado e valor gravado, por tipo de bloco. */
const FIELDS = {
  short_text: ["text", String],
  long_text: ["text", String],
  choice: ["text", String],
  password: ["password", String],
  url: ["uri", parseUrl],
  number: ["number", parseNumber],
  yes_no: ["boolean", Boolean],
};

/**
 * Transforma as respostas conferidas em itens do Vault (formato v5), ainda legíveis: só existem na memória
 * do navegador. Cada item: { block_id, use, metadata, secret }. `now` é a hora do servidor.
 */
export function buildItems(form, values, now) {
  const answered = form.blocks.filter(({ id }) => isAnswered(values[id]));
  const answers = answered.filter(({ type }) => type in FIELDS);
  return [
    ...answered.filter(({ type }) => type === "access").map((block) => accessItem(block, values[block.id])),
    ...(answers.length ? [answersItem(form.name, answers, values, now)] : []),
  ];
}

function accessItem(block, { url, username, password, note }) {
  return {
    block_id: block.id,
    use: "access",
    metadata: {
      object_type: "PASSBOLT_RESOURCE_METADATA",
      name: block.label,
      ...(username ? { username } : {}),
      ...(url ? { uris: [parseAccessUrl(url)] } : {}),
    },
    secret: {
      object_type: "PASSBOLT_SECRET_DATA",
      password,
      ...(note ? { description: note } : {}),
    },
  };
}

function answersItem(name, blocks, values, now) {
  const date = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo",
  }).format(now);
  // O mesmo id liga a pergunta, nos metadados, à resposta, no segredo.
  const fields = blocks.map((block) => {
    const [type, convert] = FIELDS[block.type];
    return { id: crypto.randomUUID(), type, question: block.label, answer: convert(values[block.id]) };
  });
  return {
    block_id: null,
    use: "answers",
    metadata: {
      object_type: "PASSBOLT_RESOURCE_METADATA",
      name: `Formulário: ${name} - ${date}`,
      custom_fields: fields.map(({ id, type, question }) => ({ id, type, metadata_key: question })),
    },
    secret: {
      object_type: "PASSBOLT_SECRET_DATA",
      custom_fields: fields.map(({ id, type, answer }) => ({ id, type, secret_value: answer })),
    },
  };
}
