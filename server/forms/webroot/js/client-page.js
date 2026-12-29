import { validateAnswers } from "./answers.js";
import { encryptItems } from "./crypto.js";
import { el } from "./dom.js";
import { renderBlock } from "./fields.js";
import { buildItems } from "./items.js";

const MAX_REENCRYPTIONS = 3;

/**
 * Página do cliente. `api` é a função request de api.js.
 */
export async function clientPage(root, { token, api }) {
  const form = await api("POST", "/forms/public/open.json", { token });
  // O relógio do cliente pode estar errado: a data vem do servidor, mais o tempo com a página aberta.
  const openedAt = performance.now();
  const serverNow = () => new Date(Date.parse(form.now) + performance.now() - openedAt);

  // O mesmo em toda nova tentativa: o servidor reconhece um envio que já gravou.
  const submissionId = crypto.randomUUID();

  const blocks = form.blocks.map((block) => ({ id: block.id, ...renderBlock(block) }));
  const fields = Object.assign({}, ...blocks.map((block) => block.fields));
  const status = el("p", { className: "error", role: "alert", hidden: true });
  const submit = el("button", { type: "submit", className: "primary" }, "Enviar");

  root.replaceChildren(
    el("h1", {}, form.name),
    el("p", { className: "lead" }, "As respostas são criptografadas neste navegador antes do envio."),
    el("form", { noValidate: true, onsubmit: send }, blocks.map(({ node }) => node), status, submit),
  );

  async function send(event) {
    event.preventDefault();
    const values = Object.fromEntries(blocks.map(({ id, read }) => [id, read()]));
    if (!showErrors(validateAnswers(form.blocks, values))) return;
    submit.disabled = true;
    await submitEncrypted(buildItems(form, values, serverNow()));
    root.replaceChildren(
      el("h1", {}, "Respostas recebidas"),
      el("p", { className: "lead" }, "Tudo certo. Você já pode fechar esta página."),
    );
  }

  /** Se as pessoas da pasta ou a chave de metadados mudaram, criptografa de novo para as atuais e reenvia. */
  async function submitEncrypted(items) {
    for (let attempt = 1; ; attempt++) {
      try {
        await api("POST", "/forms/public/submit.json", {
          token, submission_id: submissionId, metadata_key_id: form.metadata_key.id, items: await encryptItems(items, form),
        });
        return;
      } catch (error) {
        if (error.status !== 409 || attempt > MAX_REENCRYPTIONS) throw error;
        Object.assign(form, error.body);
      }
    }
  }

  /** Mostra os erros nos campos e leva o foco ao primeiro. Devolve true se não há erro. */
  function showErrors(errors) {
    for (const [key, control] of Object.entries(fields)) control.showError(errors[key] ?? "");
    const invalid = Object.keys(fields).filter((key) => errors[key]);
    showStatus(errors[""] ?? (invalid.length ? "Confira os campos indicados." : ""));
    if (invalid.length) fields[invalid[0]].focus();
    return Object.keys(errors).length === 0;
  }

  function showStatus(message) {
    status.textContent = message;
    status.hidden = !message;
  }
}
