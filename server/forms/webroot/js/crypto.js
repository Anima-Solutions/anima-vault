import * as openpgp from "./vendor/openpgp.js";

const { aes256 } = openpgp.enums.symmetric;
const { sha256 } = openpgp.enums.hash;
const { uncompressed } = openpgp.enums.compression;
const { encryptCommunication, encryptStorage } = openpgp.enums.keyFlags;

/**
 * Único lugar que monta o que sai do navegador: cada item vira mensagens OpenPGP, uma por pessoa da pasta.
 */
export async function encryptItems(items, context) {
  const metadataKey = await readKey(context.metadata_key.armored_key);
  const recipients = await Promise.all(context.recipients.map(async ({ user_id, armored_key }) =>
    ({ user_id, key: await readKey(armored_key) })));

  return Promise.all(items.map(async ({ block_id, use, metadata, secret }) => ({
    block_id,
    metadata: await encrypt({ ...metadata, resource_type_id: context.resource_types[use] }, metadataKey),
    secrets: await Promise.all(recipients.map(async ({ user_id, key }) =>
      ({ user_id, data: await encrypt(secret, key) }))),
  })));
}

async function encrypt(content, key) {
  return openpgp.encrypt({
    message: await openpgp.createMessage({ text: JSON.stringify(content) }),
    encryptionKeys: key,
  });
}

/**
 * O servidor tira nome e e-mail das chaves, e o OpenPGP.js recusa chave sem identidade ao escolher a subchave
 * e as preferências. As duas escolhas são feitas aqui. O servidor só envia chaves em uso.
 */
async function readKey(armoredKey) {
  const key = await openpgp.readKey({ armoredKey });
  const encryptionKey = key.subkeys.filter(canEncrypt).at(-1) ?? key;
  key.getEncryptionKey = async () => encryptionKey;
  key.getPrimarySelfSignature = async () => ({
    preferredSymmetricAlgorithms: [aes256],
    preferredHashAlgorithms: [sha256],
    preferredCompressionAlgorithms: [uncompressed],
    preferredCipherSuites: [],
    features: [1],
  });
  return key;
}

function canEncrypt({ bindingSignatures, revocationSignatures }) {
  const flags = bindingSignatures.at(-1)?.keyFlags?.[0] ?? 0;
  return revocationSignatures.length === 0 && (flags & (encryptCommunication | encryptStorage)) !== 0;
}
