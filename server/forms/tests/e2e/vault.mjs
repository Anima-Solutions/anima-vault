/**
 * Prepara o Vault descartável como as pessoas fariam pela extensão: ativa as contas, entra com GPGAuth,
 * liga os metadados criptografados e cria a pasta do cliente. Também lê os itens como a extensão lê.
 */
import { readFileSync } from "node:fs";
import * as openpgp from "openpgp";

const invitations = new URL("../../../../dist/forms-e2e/", import.meta.url);

export class Person {
  constructor(request, name) {
    this.request = request;
    this.name = name;
  }

  async call(method, path, data) {
    const cookies = (await this.request.storageState()).cookies;
    const csrf = cookies.find(({ name }) => name === "csrfToken")?.value;
    const response = await this.request.fetch(path, {
      method, data, headers: { Accept: "application/json", ...(csrf ? { "X-CSRF-Token": decodeURIComponent(csrf) } : {}) },
    });
    const json = await response.json();
    if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${JSON.stringify(json).slice(0, 600)}`);
    return json.body;
  }

  async activate() {
    const [, id, token] = readFileSync(new URL(`${this.name}.txt`, invitations), "utf8")
      .match(/setup\/start\/([0-9a-f-]{36})\/([0-9a-f-]{36})/);
    this.id = id;
    this.key = await generateKey(this.name);
    await this.request.get("/auth/login");
    await this.call("POST", `/setup/complete/${id}.json`, {
      authentication_token: { token }, gpgkey: { armored_key: this.key.publicKey.armor() },
    });
  }

  async logIn() {
    const keyid = this.key.publicKey.getFingerprint().toUpperCase();
    const stage1 = await this.logInStage({ keyid });
    const encrypted = decodeURIComponent(stage1.headers()["x-gpgauth-user-auth-token"].replaceAll("\\", "").replaceAll("+", " "));
    await this.logInStage({ keyid, user_token_result: await this.decryptText(encrypted) });
  }

  async logInStage(gpg_auth) {
    const { cookies } = await this.request.storageState();
    const csrf = decodeURIComponent(cookies.find(({ name }) => name === "csrfToken").value);
    return this.request.post("/auth/login.json", { data: { gpg_auth }, headers: { "X-CSRF-Token": csrf } });
  }

  async decryptText(armoredMessage, privateKey = this.key.privateKey) {
    const message = await openpgp.readMessage({ armoredMessage });
    return (await openpgp.decrypt({ message, decryptionKeys: privateKey })).data;
  }

  /** Ativa os metadados criptografados com uma chave compartilhada nova, como o painel de administração. */
  async enableEncryptedMetadata(people) {
    const key = await generateKey("metadados");
    const { fingerprint: serverFingerprint, keydata } = await this.call("GET", "/auth/verify.json");
    const serverKey = await openpgp.readKey({ armoredKey: keydata });
    const content = JSON.stringify({
      object_type: "PASSBOLT_METADATA_PRIVATE_KEY",
      domain: "http://127.0.0.1:18080",
      fingerprint: key.publicKey.getFingerprint().toUpperCase(),
      armored_key: key.privateKey.armor(),
      passphrase: "",
    });
    const share = async (user_id, encryptionKeys) => ({
      user_id,
      data: await openpgp.encrypt({
        message: await openpgp.createMessage({ text: content }), encryptionKeys, signingKeys: this.key.privateKey,
      }),
    });
    if (serverFingerprint.toUpperCase() !== serverKey.getFingerprint().toUpperCase()) throw new Error("chave do servidor");
    await this.call("POST", "/metadata/keys.json", {
      fingerprint: key.publicKey.getFingerprint().toUpperCase(),
      armored_key: key.publicKey.armor(),
      metadata_private_keys: [
        await share(null, serverKey),
        ...await Promise.all(people.map((person) => share(person.id, person.key.publicKey))),
      ],
    });
    const kinds = ["resources", "folders", "tags", "comments"];
    await this.call("POST", "/metadata/types/settings.json", {
      default_resource_types: "v5", default_folder_type: "v4", default_tag_type: "v4", default_comment_type: "v4",
      ...Object.fromEntries(kinds.map((kind) => [`allow_creation_of_v5_${kind}`, kind === "resources"])),
      ...Object.fromEntries(kinds.map((kind) => [`allow_creation_of_v4_${kind}`, kind !== "resources"])),
      allow_v5_v4_downgrade: false, allow_v4_v5_upgrade: false,
    });
    return key.privateKey;
  }

  /** Cria uma pasta e a compartilha com leitura. */
  async createFolder(name, readers = []) {
    const { id } = await this.call("POST", "/folders.json", { name });
    if (readers.length) {
      await this.call("PUT", `/share/folder/${id}.json`, {
        permissions: readers.map((person) => ({
          aco: "Folder", aco_foreign_key: id, aro: "User", aro_foreign_key: person.id, type: 1, is_new: true,
        })),
      });
    }
    return id;
  }

  /** Itens da pasta, descriptografados com a chave desta pessoa. */
  async readFolder(folderId, metadataKey) {
    const resources = await this.call("GET", `/resources.json?filter[has-parent][]=${folderId}&contain[secret]=1`);
    return Promise.all(resources.map(async ({ metadata, secrets, resource_type_id }) => ({
      resource_type_id,
      metadata: JSON.parse(await this.decryptText(metadata, metadataKey)),
      secret: JSON.parse(await this.decryptText(secrets[0].data)),
    })));
  }
}

function generateKey(name) {
  return openpgp.generateKey({
    type: "ecc", curve: "curve25519Legacy", userIDs: [{ name, email: `${name}@example.com` }], format: "object",
  });
}
