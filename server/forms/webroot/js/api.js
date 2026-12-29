/** Resposta do servidor diferente de 2xx. */
export class ApiError extends Error {
  constructor(status, body, message) {
    super(message || `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

/** Chama a API do Vault com a proteção CSRF do Passbolt e devolve o corpo da resposta. */
export async function request(method, path, data) {
  const csrf = document.cookie.match(/(?:^|; )csrfToken=([^;]*)/)?.[1];
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(csrf ? { "X-CSRF-Token": decodeURIComponent(csrf) } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, json.body, json.header?.message);
  return json.body;
}
