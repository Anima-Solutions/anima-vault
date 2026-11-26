#!/usr/bin/env node
/**
 * Aplica as regras de marca (brand/strings.json) aos textos de i18n do upstream.
 *
 * Alvos (nos forks):
 *   styleguide  src/locales/<lang>/common.json            textos da UI (todas as línguas)
 *   extensão    src/all/locales/<lang>/common.json         textos do background da extensão
 *   extensão    src/all/_locales/<lang>/messages.json      nome e descrição na loja e no navegador
 *
 * QUANDO RODA: só no EMPACOTAMENTO, depois dos testes e antes do webpack (scripts/build.sh e CI).
 * Os resultados NUNCA são commitados:
 *   - os testes do upstream renderizam a UI em en-UK e conferem textos com "passbolt";
 *   - o Crowdin reescreve esses arquivos a cada release, então commitá-los geraria conflito em todo rebase.
 * O CI confere que src/locales e src/all/{locales,_locales} estão idênticos aos da tag do upstream.
 *
 * Só VALORES mudam. As chaves do i18next são o texto em inglês e precisam bater com o código.
 *
 * Uso: node scripts/brand-strings.mjs [--check]
 *   --check  não escreve; falha se houver texto com a marca antiga (para o CI).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const config = JSON.parse(readFileSync(join(ROOT, "anima.config.json"), "utf8"));
const rules = JSON.parse(readFileSync(join(ROOT, "brand/strings.json"), "utf8"));
const STYLEGUIDE = resolve(ROOT, process.env.ANIMA_STYLEGUIDE_DIR ?? config.paths.styleguide);
const EXTENSION = resolve(ROOT, process.env.ANIMA_EXTENSION_DIR ?? config.paths.extension);

const exact = new Map(
  Object.entries(rules.exact)
    .filter(([k]) => !k.startsWith("$"))
    .map(([k, v]) => [k.toLowerCase(), v]),
);
const replacements = rules.replace.map((r) => ({ re: new RegExp(r.pattern, r.flags), with: r.with }));

/** Aplica as regras a um valor de tradução. */
function brand(value, lang) {
  const e = exact.get(value.trim().toLowerCase());
  if (e) {
    return e[lang] ?? e["*"];
  }
  return replacements.reduce((v, r) => v.replace(r.re, r.with), value);
}

let changedFiles = 0;
let changedValues = 0;
const changed = [];

function writeJson(file, before, after) {
  const text = `${JSON.stringify(after, null, 2)}${before.endsWith("\n") ? "\n" : ""}`;
  if (text === before) {
    return;
  }
  changedFiles++;
  changed.push(relative(ROOT, file));
  if (!CHECK) {
    writeFileSync(file, text);
  }
}

// 1. Textos de i18n (common.json).
for (const base of [join(STYLEGUIDE, "src/locales"), join(EXTENSION, "src/all/locales")]) {
  if (!existsSync(base)) {
    throw new Error(`pasta de locales não encontrada: ${base}`);
  }
  for (const lang of readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const file = join(base, lang, "common.json");
    if (!existsSync(file)) {
      continue;
    }
    const before = readFileSync(file, "utf8");
    const data = JSON.parse(before);
    for (const [key, value] of Object.entries(data)) {
      if (typeof value !== "string") {
        continue;
      }
      const next = brand(value, lang);
      if (next !== value) {
        data[key] = next;
        changedValues++;
      }
    }
    writeJson(file, before, data);
  }
}

// 2. Nome e descrição da extensão (_locales/<lang>/messages.json).
const store = rules.extensionStore;
const storeDir = join(EXTENSION, "src/all/_locales");
for (const lang of readdirSync(storeDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const file = join(storeDir, lang, "messages.json");
  const before = readFileSync(file, "utf8");
  const data = JSON.parse(before);
  const texts = store[lang] ?? store.en;
  for (const field of ["appName", "appDescription"]) {
    if (data[field] && data[field].message !== texts[field]) {
      data[field].message = texts[field];
      changedValues++;
    }
  }
  writeJson(file, before, data);
}

if (CHECK && changedFiles) {
  console.error(`✘ textos de marca desatualizados em ${changedFiles} arquivo(s) (rode sem --check):\n  ${changed.join("\n  ")}`);
  process.exit(1);
}
console.log(`✔ marca "${rules.productName}": ${changedValues} texto(s) em ${changedFiles} arquivo(s) ${CHECK ? "a atualizar" : "atualizado(s)"}.`);
