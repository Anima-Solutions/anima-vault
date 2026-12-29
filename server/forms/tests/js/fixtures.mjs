import * as openpgp from "../../webroot/js/vendor/openpgp.js";
import { stripIdentity } from "./helpers.mjs";

export const generate = (options) => openpgp.generateKey({ userIDs: [{ name: "Pessoa", email: "p@example.com" }], format: "object", ...options });

export const person = await generate({ type: "ecc", curve: "curve25519Legacy" });
export const metadata = await generate({ type: "ecc", curve: "curve25519Legacy" });

export const block = (type, label, extra = {}) =>
  ({ id: crypto.randomUUID(), type, label, help: "", required: false, ...extra });

/** Resposta de /forms/public/open.json. */
export const openForm = (blocks, extra = {}) => ({
  name: "Acessos do site",
  blocks,
  now: "2026-12-30T01:30:00+00:00",
  recipients: [{ user_id: "ada", armored_key: stripIdentity(person.publicKey) }],
  metadata_key: { id: "chave", armored_key: stripIdentity(metadata.publicKey) },
  resource_types: { access: "tipo-acesso", answers: "tipo-respostas" },
  ...extra,
});

export async function decrypt(armoredMessage, { privateKey }) {
  const { data } = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage }), decryptionKeys: privateKey,
  });
  return JSON.parse(data);
}
