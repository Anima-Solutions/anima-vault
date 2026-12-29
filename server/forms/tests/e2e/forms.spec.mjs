import { expect, test } from "@playwright/test";
import { Person } from "./vault.mjs";

const vault = {};

test.beforeAll(async ({ playwright }) => {
  const people = await Promise.all(["ada", "betty"].map(async (name) =>
    new Person(await playwright.request.newContext({ baseURL: "http://127.0.0.1:18080" }), name)));
  for (const person of people) {
    await person.activate();
    await person.logIn();
  }
  [vault.ada, vault.betty] = people;
  vault.metadataKey = await vault.ada.enableEncryptedMetadata(people);
});

/** Página da equipe com a sessão de Ada. */
async function teamPage(browser, path = "/forms") {
  const context = await browser.newContext({ storageState: await vault.ada.request.storageState() });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

test("FORM-25 do formulário montado pela equipe ao item na pasta, sem resposta legível na rede", async ({ browser }) => {
  const folderId = await vault.ada.createFolder("Cliente Um", [vault.betty]);
  const team = await teamPage(browser);
  await team.getByLabel("Pasta do cliente").selectOption({ label: "Cliente Um" });
  await team.getByLabel("Nome do formulário").fill("Acessos do site");
  await team.getByRole("button", { name: "Adicionar Acesso" }).click();
  await team.getByLabel("Nome do acesso").fill("Hospedagem");
  await team.getByRole("button", { name: "Gerar link" }).click();
  const link = await team.getByLabel("Link para o cliente").inputValue();
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:18080\/forms\/r#[\w-]{43}$/);

  // Cliente: navegador sem sessão nem extensão.
  const client = await (await browser.newContext()).newPage();
  const sent = [];
  client.on("request", (request) => sent.push(request.url() + (request.postData() ?? "")));
  await client.goto(link);
  await expect(client.getByRole("heading", { name: "Acessos do site" })).toBeVisible();
  await client.getByLabel("Endereço (URL)").fill("https://painel.exemplo.com");
  await client.getByLabel("Usuário ou e-mail").fill("dona@exemplo.com");
  await client.getByLabel("Senha").fill("S3nh@-do-cliente");
  await client.getByLabel("Observação").fill("Token no celular");
  await client.getByRole("button", { name: "Enviar" }).click();
  await expect(client.getByRole("heading", { name: "Respostas recebidas" })).toBeVisible();

  expect(sent.some((text) => text.includes("BEGIN PGP MESSAGE"))).toBe(true);
  for (const answer of ["painel.exemplo", "dona@exemplo", "S3nh@", "Token no"]) {
    expect(sent.filter((text) => decodeURIComponent(text).includes(answer))).toEqual([]);
  }
  for (const person of [vault.ada, vault.betty]) {
    const [item, ...others] = await person.readFolder(folderId, vault.metadataKey);
    expect(others).toEqual([]);
    expect(item.metadata).toEqual({
      object_type: "PASSBOLT_RESOURCE_METADATA", resource_type_id: item.resource_type_id,
      name: "Hospedagem", username: "dona@exemplo.com", uris: ["https://painel.exemplo.com"],
    });
    expect(item.secret).toEqual({
      object_type: "PASSBOLT_SECRET_DATA", password: "S3nh@-do-cliente", description: "Token no celular",
    });
  }
});
