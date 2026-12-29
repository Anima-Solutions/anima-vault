import assert from "node:assert/strict";
import { before, test } from "node:test";
import * as openpgp from "../../webroot/js/vendor/openpgp.js";
import { buildItems } from "../../webroot/js/items.js";
import { encryptItems } from "../../webroot/js/crypto.js";
import { stripIdentity } from "./helpers.mjs";

const access = { id: "11111111-1111-4111-8111-111111111111", type: "access", label: "Hospedagem", required: true };
const answers = {
  url: "https://painel.exemplo.com", username: "dona@exemplo.com", password: "S3nh@ secreta", note: "Token no celular",
};
let people, metadata, context;

before(async () => {
  const generate = (options) => openpgp.generateKey({ userIDs: [{ name: "Pessoa", email: "p@example.com" }], format: "object", ...options });
  [people, metadata] = [
    [await generate({ type: "rsa", rsaBits: 2048 }), await generate({ type: "ecc", curve: "curve25519Legacy" })],
    await generate({ type: "ecc", curve: "curve25519Legacy" }),
  ];
  context = {
    recipients: people.map(({ publicKey }, i) => ({ user_id: `pessoa-${i}`, armored_key: stripIdentity(publicKey) })),
    metadata_key: { id: "chave", armored_key: stripIdentity(metadata.publicKey) },
    resource_types: { access: "tipo-acesso" },
  };
});

async function decrypt(armoredMessage, { privateKey }) {
  const { data } = await openpgp.decrypt({
    message: await openpgp.readMessage({ armoredMessage }), decryptionKeys: privateKey,
  });
  return JSON.parse(data);
}

test("FORM-20 o corpo do envio leva as respostas só como mensagens OpenPGP", async () => {
  const items = await encryptItems(buildItems({ blocks: [access] }, { [access.id]: answers }), context);

  for (const message of items.flatMap((item) => [item.metadata, ...item.secrets.map(({ data }) => data)])) {
    assert.match(message, /^-----BEGIN PGP MESSAGE-----\n\n[A-Za-z0-9+/=\n]+-----END PGP MESSAGE-----\n$/);
  }
  const body = JSON.stringify(items);
  for (const answer of [...Object.values(answers), access.label]) assert.ok(!body.includes(answer), answer);
  assert.deepEqual(Object.keys(items[0]).sort(), ["block_id", "metadata", "secrets"]);
});

test("FORM-25 o Acesso leva nome do bloco, URL, usuário, senha e observação, legíveis por cada pessoa da pasta", async () => {
  const [item] = await encryptItems(buildItems({ blocks: [access] }, { [access.id]: answers }), context);

  assert.equal(item.block_id, access.id);
  assert.deepEqual(await decrypt(item.metadata, metadata), {
    object_type: "PASSBOLT_RESOURCE_METADATA", resource_type_id: "tipo-acesso", name: "Hospedagem",
    username: answers.username, uris: [answers.url],
  });
  assert.deepEqual(item.secrets.map(({ user_id }) => user_id), ["pessoa-0", "pessoa-1"]);
  for (const [i, person] of people.entries()) {
    assert.deepEqual(await decrypt(item.secrets[i].data, person), {
      object_type: "PASSBOLT_SECRET_DATA", password: answers.password, description: answers.note,
    });
  }
});

test("FORM-25 campos vazios do Acesso são omitidos e a senha vazia vira texto vazio", () => {
  const [item] = buildItems({ blocks: [access] }, { [access.id]: { url: "", username: "ana", password: "", note: "" } }, new Date());

  assert.deepEqual(item.metadata, { object_type: "PASSBOLT_RESOURCE_METADATA", name: "Hospedagem", username: "ana" });
  assert.deepEqual(item.secret, { object_type: "PASSBOLT_SECRET_DATA", password: "" });
});
