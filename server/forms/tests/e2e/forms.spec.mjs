import { test as base, expect } from "@playwright/test";
import { Person } from "./vault.mjs";

const vault = {};

// Cada teste chega por um IP, como clientes diferentes atrás do proxy: o limite de requisições é por IP.
let lastIp = 0;
const test = base.extend({
  extraHTTPHeaders: async ({}, use) => use({ "X-Real-IP": `10.0.0.${++lastIp}` }),
});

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
async function teamPage(browser, path = "/forms#novo") {
  const context = await browser.newContext({ storageState: await vault.ada.request.storageState() });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

const accessBlock = (label) => ({ id: crypto.randomUUID(), type: "access", label, help: "", required: true });

/** Cria o formulário e o link pela API, para os testes que não são sobre o editor. */
async function publish(folder_id, blocks, name = "Acessos") {
  const { id } = await vault.ada.call("POST", "/forms.json", { folder_id, name, blocks });
  const { link } = await vault.ada.call("POST", `/forms/${id}/link.json`, {});
  return { id, link, token: link.split("#")[1] };
}

test("FORM-25 do formulário montado pela equipe ao item na pasta, sem resposta legível na rede", async ({ browser }) => {
  const folderId = await vault.ada.createFolder("Cliente Um", [vault.betty]);
  const team = await teamPage(browser);
  await team.getByLabel("Pasta do cliente").selectOption({ label: "Cliente Um" });
  await team.getByLabel("Nome do formulário").fill("Acessos do site");
  await team.getByRole("button", { name: "Acesso" }).click();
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

test("FORM-29 de vários envios simultâneos do mesmo link, só um é gravado", async ({ browser, playwright }) => {
  const folderId = await vault.ada.createFolder("Cliente Simultâneo", [vault.betty]);
  const { token } = await publish(folderId, [accessBlock("Hospedagem")]);
  const client = await (await browser.newContext()).newPage();
  let body;
  await client.route("**/forms/public/submit.json", (route) => { body = route.request().postDataJSON(); return route.abort(); });
  await client.goto(`/forms/r#${token}`);
  await client.getByLabel("Senha").fill("simultânea");
  await client.getByRole("button", { name: "Enviar" }).click();
  await expect.poll(() => body).toBeTruthy();

  // Um visitante por envio: requisições da mesma sessão esperariam umas pelas outras.
  const visitors = await Promise.all(Array.from({ length: 6 }, async () => {
    const visitor = new Person(await playwright.request.newContext({
      baseURL: "http://127.0.0.1:18080", extraHTTPHeaders: { "X-Real-IP": `10.0.0.${++lastIp}` },
    }), "visitante");
    await visitor.request.get("/forms/r");
    return visitor;
  }));
  const results = await Promise.all(visitors.map((visitor) =>
    visitor.call("POST", "/forms/public/submit.json", { ...body, submission_id: crypto.randomUUID() })
      .then(() => 200, (error) => Number(error.message.match(/: (\d{3}) /)[1]))));

  expect(results.sort()).toEqual([200, 410, 410, 410, 410, 410]);
  expect(await vault.ada.readFolder(folderId, vault.metadataKey)).toHaveLength(1);
});

test("FORM-40 se a resposta do servidor se perde, tentar de novo confirma sem repetir itens", async ({ browser }) => {
  const folderId = await vault.ada.createFolder("Cliente Conexão");
  const { link } = await publish(folderId, [accessBlock("Hospedagem")]);
  const client = await (await browser.newContext()).newPage();
  let lost = false;
  await client.route("**/forms/public/submit.json", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch(); // o servidor grava, mas o navegador não recebe a resposta
    return route.abort("connectionreset");
  });
  await client.goto(link);
  await client.getByLabel("Senha").fill("uma vez");
  await client.getByRole("button", { name: "Enviar" }).click();
  await client.getByRole("button", { name: "Tentar de novo" }).click();

  await expect(client.getByRole("heading", { name: "Respostas recebidas" })).toBeVisible();
  expect(await vault.ada.readFolder(folderId, vault.metadataKey)).toHaveLength(1);
  await client.goto("about:blank");
  await client.goto(link);
  await expect(client.getByRole("main")).toHaveText("Este formulário já foi respondido");
});

test("FORM-03 sem sessão, /forms leva ao login do Vault", async ({ page }) => {
  await page.goto("/forms");
  await expect(page).toHaveURL(/\/auth\/login\?redirect=%2Fforms$/);
  await expect(page.locator("#team")).toHaveCount(0);
});

test("FORM-12 o link copiado abre o formulário em outro navegador", async ({ browser }) => {
  await vault.ada.createFolder("Cliente Copiar");
  const team = await teamPage(browser);
  await team.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await team.getByLabel("Pasta do cliente").selectOption({ label: "Cliente Copiar" });
  await team.getByRole("button", { name: "Redes sociais" }).click();
  await team.getByLabel("Nome do formulário").fill("Redes da loja");
  await team.getByRole("button", { name: "Gerar link" }).click();
  await team.getByRole("button", { name: "Copiar link" }).click();
  await expect(team.getByText("Link copiado.")).toBeVisible();

  const client = await (await browser.newContext()).newPage();
  await client.goto(await team.evaluate(() => navigator.clipboard.readText()));
  await expect(client.getByRole("heading", { name: "Redes da loja" })).toBeVisible();
  await expect(client.getByRole("group", { name: "Instagram" })).toBeVisible();
});

test("FORM-42 duplicar pela lista cria só um rascunho na pasta escolhida", async ({ browser }) => {
  const origin = await vault.ada.createFolder("Cliente Origem");
  await vault.ada.createFolder("Cliente Destino");
  await publish(origin, [accessBlock("Hospedagem")], "Para duplicar");
  const team = await teamPage(browser, "/forms");
  const rows = team.getByRole("row", { name: /Para duplicar/ });
  await rows.getByRole("button", { name: "Duplicar" }).click();
  await team.getByLabel("Pasta do novo rascunho").selectOption({ label: "Cliente Destino" });
  await team.getByRole("button", { name: "Criar rascunho" }).click();
  await expect(team.getByLabel("Nome do acesso")).toHaveValue("Hospedagem");

  await team.getByRole("link", { name: "Todos os formulários" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Cliente Destino" })).toContainText("Rascunho");
  await expect(rows.filter({ hasText: "Cliente Origem" })).toContainText("Aguardando");
});

test("FORM-38 as páginas públicas respondem 429 depois de 30 requisições por minuto do mesmo IP", async ({ request, playwright }) => {
  const status = async (call) => (await call).status();
  const post = async (path) => {
    const csrf = (await request.storageState()).cookies.find(({ name }) => name === "csrfToken").value;
    return status(request.post(path, { data: { token: "x" }, headers: { "X-CSRF-Token": decodeURIComponent(csrf) } }));
  };
  const page = () => status(request.get("/forms/r"));
  const [opened, refused] = [[], []];
  for (let i = 0; i < 15; i++) opened.push(await page(), await post("/forms/public/open.json"));
  for (const again of [page, () => post("/forms/public/open.json"), () => post("/forms/public/submit.json")]) refused.push(await again());
  expect(opened).toEqual(Array(15).fill([200, 410]).flat());
  expect(refused).toEqual([429, 429, 429]);

  // Outro IP e a área da equipe não são afetados.
  const other = await playwright.request.newContext({ extraHTTPHeaders: { "X-Real-IP": "10.0.1.1" } });
  expect(await status(other.get("http://127.0.0.1:18080/forms/r"))).toBe(200);
  expect(await status(request.get("/auth/login"))).toBe(200);
});

test("FORM-38 requisições simultâneas do mesmo IP também param em 30", async ({ request }) => {
  const responses = await Promise.all(Array.from({ length: 80 }, () => request.get("/forms/r")));
  expect(responses.filter((response) => response.status() === 200)).toHaveLength(30);
  expect(responses.filter((response) => response.status() === 429)).toHaveLength(50);
});

const LONG = "Painel-administrativo-com-um-nome-muito-comprido-e-sem-nenhum-espaço-para-quebrar-a-linha";
const everyBlock = () => ["access", "short_text", "long_text", "password", "url", "number", "yes_no", "choice", "heading"]
  .map((type) => ({
    id: crypto.randomUUID(), type, label: `${LONG} ${type}`, help: `Ajuda ${LONG}`, required: false,
    ...(type === "choice" ? { options: [LONG, "Outra"] } : {}),
  }));

/** Nenhuma rolagem horizontal e todos os controles inteiros dentro da janela. */
async function expectFits(page) {
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const outside = [...document.querySelectorAll("button, input, textarea, select, a, h1, h2, label, legend")]
      .filter((node) => { const box = node.getBoundingClientRect(); return box.left < 0 || box.right > width + 0.5; });
    return { scroll: document.documentElement.scrollWidth - width, outside: outside.map((node) => node.outerHTML.slice(0, 80)) };
  });
  expect(overflow).toEqual({ scroll: 0, outside: [] });
}

test("FORM-09 em 1024 px o editor mostra todos os controles sem rolagem horizontal", async ({ browser }) => {
  const folder_id = await vault.ada.createFolder("Cliente com um nome de pasta bem comprido para testar a largura da tela");
  const { id } = await vault.ada.call("POST", "/forms.json", { folder_id, name: LONG, blocks: everyBlock() });
  const team = await teamPage(browser, `/forms#${id}`);
  for (const width of [1024, 1440]) {
    await team.setViewportSize({ width, height: 768 });
    await expect(team.getByRole("button", { name: "Remover" })).toHaveCount(9);
    await expectFits(team);
  }
  await team.setViewportSize({ width: 1024, height: 768 });
  await team.getByRole("button", { name: "Gerar link" }).click();
  await expect(team.getByRole("button", { name: "Revogar link" })).toBeVisible();
  await expectFits(team);
  await team.goto("about:blank");
  await team.goto("/forms");
  await expect(team.getByRole("table")).toBeVisible();
  await expectFits(team);
  for (const button of await team.getByRole("button", { name: "Duplicar" }).all()) {
    expect((await button.boundingBox()).height).toBeLessThan(50); // rótulo em uma linha só
  }
});

test("FORM-15 em 360 px o cliente preenche e envia todos os blocos sem rolagem horizontal", async ({ browser }) => {
  const folderId = await vault.ada.createFolder("Cliente Celular");
  const { link } = await publish(folderId, everyBlock(), LONG);
  const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  const client = await context.newPage();
  await client.goto(link);
  await expect(client.getByRole("button", { name: "Enviar" })).toBeVisible();
  await expectFits(client);

  await client.getByLabel(`${LONG} url`).fill("nada");
  await client.getByRole("button", { name: "Enviar" }).tap();
  await expect(client.getByText("Digite um endereço válido")).toBeVisible();
  await expectFits(client);

  await client.getByLabel(`${LONG} url`).fill("loja.com");
  await client.getByLabel(LONG, { exact: true }).tap();
  await client.getByLabel("Senha", { exact: true }).fill("pelo celular");
  await client.getByRole("button", { name: "Enviar" }).tap();
  await expect(client.getByRole("heading", { name: "Respostas recebidas" })).toBeVisible();
  await expectFits(client);
  expect(await vault.ada.readFolder(folderId, vault.metadataKey)).toHaveLength(2);
});
