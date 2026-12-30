/** Tipos de bloco, na ordem em que o editor oferece. */
export const BLOCK_TYPES = [
  { type: "access", name: "Acesso" },
  { type: "short_text", name: "Texto curto" },
  { type: "long_text", name: "Texto longo" },
  { type: "password", name: "Senha" },
  { type: "url", name: "URL" },
  { type: "number", name: "Número" },
  { type: "yes_no", name: "Sim/não" },
  { type: "choice", name: "Escolha única" },
  { type: "heading", name: "Título ou instrução" },
];

/** Tamanho máximo de cada resposta, em caracteres. */
export const LIMITS = { short_text: 255, long_text: 10000, password: 4096, url: 1024, number: 40 };
export const ACCESS_LIMITS = { url: 1024, username: 255, password: 4096, note: 10000 };

/** Soma das respostas fora dos Acessos: limite do Vault por item. */
export const ANSWERS_LIMIT = 50000;
