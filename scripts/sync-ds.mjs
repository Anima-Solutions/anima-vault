#!/usr/bin/env node
/**
 * Sincroniza os tokens, as fontes e os logos do Ânima Design System para o fork do styleguide.
 *
 * - Baixa o tarball EXATO da versão em anima.config.json (`npm pack`, sem instalar a árvore de
 *   dependências do DS). Precisa de NODE_AUTH_TOKEN no ambiente (leitura do GitHub Packages).
 * - Não interpreta o styles.css (Tailwind): usa só os exports `tokens.css`, `fonts/*` e `brand/*`.
 * - Escreve apenas em pastas do fork reservadas para arquivos gerados:
 *     <styleguide>/src/less/anima/ds/   (tokens.css, fonts.less, VERSION)
 *     <styleguide>/src/fonts/anima/     (woff2 + OFL.txt)
 *     ./brand/ds/                       (SVGs da marca, entrada do gerador de assets)
 *
 * Uso: node scripts/sync-ds.mjs [--check]
 *   --check  não escreve nada; falha se os arquivos gerados estiverem desatualizados (para o CI).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(readFileSync(join(ROOT, "anima.config.json"), "utf8"));
const CHECK = process.argv.includes("--check");
const STYLEGUIDE = resolve(ROOT, process.env.ANIMA_STYLEGUIDE_DIR ?? config.paths.styleguide);
const { package: DS_PACKAGE, version: DS_VERSION } = config.designSystem;

/** Tokens que o mapeamento do Vault (src/less/anima/colors.less) consome. Se o DS renomear algum, o sync falha. */
const REQUIRED_TOKENS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground",
  "surface", "surface-foreground", "primary", "primary-foreground", "primary-active",
  "contrast", "contrast-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground",
  "accent", "accent-foreground", "destructive", "destructive-foreground", "success", "success-foreground",
  "warning", "warning-foreground", "info", "info-foreground", "border", "input", "ring",
  "brand-primary", "brand-secondary", "brand-black", "brand-white",
  "radius-sm", "radius-md", "radius-lg", "radius-xl", "radius-2xl", "radius-3xl", "radius-4xl",
  "shadow-sm", "shadow-md", "shadow-lg", "font-sans",
];

const fail = (msg) => {
  console.error(`✘ ${msg}`);
  process.exit(1);
};

if (!existsSync(join(STYLEGUIDE, "src/less/themes"))) fail(`styleguide não encontrado em ${STYLEGUIDE}`);
if (!process.env.NODE_AUTH_TOKEN) fail("defina NODE_AUTH_TOKEN (token de leitura do GitHub Packages)");

// 1. Baixa e extrai o pacote.
const work = mkdtempSync(join(tmpdir(), "anima-ds-"));
try {
  execFileSync("npm", ["pack", `${DS_PACKAGE}@${DS_VERSION}`, "--ignore-scripts", "--silent", "--pack-destination", work, "--userconfig", join(ROOT, ".npmrc")], { stdio: ["ignore", "pipe", "inherit"] });
  const tgz = readdirSync(work).find((f) => f.endsWith(".tgz"));
  if (!tgz) fail("npm pack não gerou o tarball");
  execFileSync("tar", ["xzf", join(work, tgz), "-C", work]);
  const dist = join(work, "package/dist");
  const pkg = JSON.parse(readFileSync(join(work, "package/package.json"), "utf8"));
  if (pkg.version !== DS_VERSION) fail(`versão baixada ${pkg.version} ≠ ${DS_VERSION}`);

  const outputs = new Map(); // caminho absoluto -> conteúdo (string | Buffer)
  const header = `/* GERADO por anima-vault/scripts/sync-ds.mjs a partir de ${DS_PACKAGE}@${DS_VERSION}. Não edite. */\n`;

  // 2. tokens.css: o Vault é só-escuro, então o bloco `.dark` passa a valer na raiz.
  //    Ele vem depois do bloco claro no arquivo, então, com a mesma especificidade, os valores escuros vencem.
  let tokens = readFileSync(join(dist, "tokens.css"), "utf8");
  // `.dark {` isolado (o bloco `:root,\n.dark {` de derivados já vale para os dois temas).
  const DARK_BLOCK = /(?<!,\n)^\.dark \{$/gm;
  const darkBlocks = tokens.match(DARK_BLOCK) ?? [];
  if (darkBlocks.length !== 1) fail(`esperava exatamente 1 bloco ".dark {" no tokens.css, achei ${darkBlocks.length}`);
  tokens = tokens.replace(DARK_BLOCK, ":root { /* .dark do DS, promovido a :root (Vault só-escuro) */");
  if (/@import|@theme|@apply|@utility|@custom-variant/.test(tokens.replace(/\/\*[\s\S]*?\*\//g, ""))) fail("tokens.css contém sintaxe que não é CSS puro");

  const declared = new Set([...tokens.matchAll(/^\s*--([a-z0-9-]+)\s*:/gm)].map((m) => m[1]));
  const missing = REQUIRED_TOKENS.filter((t) => !declared.has(t));
  if (missing.length) fail(`tokens ausentes no DS ${DS_VERSION}: ${missing.join(", ")}`);

  // 3. Colisão: nenhum token do DS pode ter o nome de uma custom property do Passbolt.
  const passboltVars = collectPassboltCustomProperties(STYLEGUIDE);
  const collisions = [...declared].filter((t) => passboltVars.has(t));
  if (collisions.length) fail(`tokens do DS colidem com variáveis do Passbolt: ${collisions.join(", ")}`);

  const dsOut = join(STYLEGUIDE, "src/less/anima/ds");
  outputs.set(join(dsOut, "tokens.css"), header + tokens);
  outputs.set(join(dsOut, "VERSION"), `${DS_PACKAGE}@${DS_VERSION}\n`);

  // 4. Fontes: woff2 + licença no fork, e um @font-face em LESS usando a variável @fonts do Passbolt.
  const fontsIn = join(dist, "fonts");
  const fontsOut = join(STYLEGUIDE, "src/fonts/anima");
  for (const f of readdirSync(fontsIn).filter((f) => f.endsWith(".woff2") || f === "OFL.txt")) {
    outputs.set(join(fontsOut, f), readFileSync(join(fontsIn, f)));
  }
  // URL relativa ao próprio fonts.less (src/less/anima/ds/ → src/fonts/anima/); o LESS a reescreve para cada
  // entrada de tema. A variável @fonts do Passbolt não serve aqui: ela é relativa a src/less/<pasta>/.
  const fontUrl = relative(dsOut, fontsOut).split("\\").join("/");
  const fontCss = readFileSync(join(fontsIn, "inter.css"), "utf8").replace(/url\(\.\/([^)]+)\)/g, `url('${fontUrl}/$1')`);
  if (!fontCss.includes(`${fontUrl}/`)) fail("fonts/inter.css não tem url(./...) no formato esperado");
  outputs.set(join(dsOut, "fonts.less"), header.replace("/*", "//").replace(" */", "") + fontCss);

  // 5. Logos: só para o gerador de assets do repositório de orquestração.
  const brandIn = join(dist, "brand");
  const brandOut = join(ROOT, "brand/ds");
  for (const f of walk(brandIn)) outputs.set(join(brandOut, relative(brandIn, f)), readFileSync(f));

  // 6. Escreve (ou confere, no modo --check).
  const stale = [];
  for (const [file, content] of outputs) {
    const current = existsSync(file) ? readFileSync(file) : null;
    const same = current !== null && Buffer.compare(current, Buffer.from(content)) === 0;
    if (same) continue;
    stale.push(relative(ROOT, file));
    if (!CHECK) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
  }
  if (CHECK && stale.length) fail(`arquivos gerados desatualizados (rode sem --check):\n  ${stale.join("\n  ")}`);
  console.log(`✔ ${DS_PACKAGE}@${DS_VERSION}: ${declared.size} tokens, ${stale.length} arquivo(s) ${CHECK ? "a atualizar" : "atualizado(s)"}, sem colisões.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

/** Custom properties declaradas pelo Passbolt (LESS e estilos inline em JS), fora da pasta anima/. */
function collectPassboltCustomProperties(styleguide) {
  const names = new Set();
  const dirs = ["src/less", "src/react-extension", "src/react-quickaccess", "src/react-web-integration", "src/shared"];
  for (const d of dirs) {
    for (const f of walk(join(styleguide, d))) {
      if (f.includes(`${join("src", "less", "anima")}`) || !/\.(less|css|js)$/.test(f) || /\.test\.js$/.test(f)) continue;
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:^|[\s{;"'])--([A-Za-z0-9-]+)\s*["']?\s*:/gm)) names.add(m[1]);
    }
  }
  return names;
}

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}
