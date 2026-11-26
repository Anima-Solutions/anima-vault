#!/usr/bin/env node
/**
 * Marca no servidor: traduções (.po) e layout dos e-mails. Roda DENTRO do build da imagem (server/Dockerfile),
 * sobre os arquivos da imagem oficial do Passbolt. Nada é editado num container em execução.
 *
 *   resources/locales/<lang>/*.po              regras de brand/strings.json aplicadas aos msgstr
 *                                              (msgstr vazio = o texto em inglês, que também recebe a marca)
 *   templates/layout/email/html/default.php    fonte e cores do botão
 *   templates/element/Email/module/button.php  cores do botão
 *
 * Cada troca nos templates precisa casar EXATAMENTE uma vez: se o upstream mudar o arquivo, o build falha
 * (em vez de gerar um e-mail meio Passbolt, meio Ânima).
 *
 * Uso: node brand-server.mjs <raiz-upstream> <saída> <strings.json> <tokens.css>
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadBrand } from "./lib/brand.mjs";

const [src, out, stringsPath, tokensPath] = process.argv.slice(2);
if (!tokensPath) {
  console.error("uso: brand-server.mjs <raiz-upstream> <saída> <strings.json> <tokens.css>");
  process.exit(2);
}
const { brand } = loadBrand(stringsPath);

function save(rel, text) {
  const file = join(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// ------------------------------------------------------------------ tokens
const tokens = {};
for (const [, name, value] of readFileSync(tokensPath, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
  tokens[name] = value.trim(); // o último vence: o bloco escuro (promovido a :root) vem depois
}
const color = (name) => {
  let v = tokens[name];
  for (let i = 0; i < 10 && /^var\(--/.test(v ?? ""); i++) {
    v = tokens[v.slice(6, -1)];
  }
  if (!/^#[0-9a-f]{6}$/i.test(v ?? "")) {
    throw new Error(`token --${name} não é um hexadecimal resolvível: ${v}`);
  }
  return v;
};
const BUTTON_BG = color("brand-black");
const BUTTON_FG = color("brand-primary");
const FONT = "Inter, Helvetica, Arial, sans-serif"; // e-mail não carrega webfont de forma confiável: Inter só se instalada

// ------------------------------------------------------------------ .po
const unescape = (s) => s.replace(/\\(["\\nt])/g, (_, c) => ({ n: "\n", t: "\t" })[c] ?? c);
const escape = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t");

/** Separa um .po em entradas (blocos separados por linha em branco) e marca os msgstr. */
function brandPo(text, lang) {
  let changed = 0;
  const blocks = text.split(/\n\n/).map((block) => {
    const lines = block.split("\n");
    const fields = {}; // chave → { start, end, value }
    let current = null;
    lines.forEach((line, i) => {
      const m = line.match(/^(msgid|msgid_plural|msgstr(?:\[\d+\])?|msgctxt) "(.*)"$/);
      if (m) {
        current = m[1];
        fields[current] = { start: i, end: i, value: unescape(m[2]) };
      } else if (current && /^"(.*)"$/.test(line)) {
        fields[current].end = i;
        fields[current].value += unescape(line.slice(1, -1));
      } else {
        current = null;
      }
    });
    if (!fields.msgid || fields.msgid.value === "") {
      return block; // cabeçalho
    }
    const replacements = [];
    for (const [key, f] of Object.entries(fields)) {
      if (!key.startsWith("msgstr")) {
        continue;
      }
      const plural = key.match(/\[(\d+)\]/)?.[1];
      const source = f.value !== "" ? f.value : plural && plural !== "0" && fields.msgid_plural ? fields.msgid_plural.value : fields.msgid.value;
      const next = brand(source, lang);
      if (next !== source) {
        replacements.push({ f, line: `${key} "${escape(next)}"` });
      }
    }
    if (!replacements.length) {
      return block;
    }
    changed += replacements.length;
    for (const { f, line } of replacements.sort((a, b) => b.f.start - a.f.start)) {
      lines.splice(f.start, f.end - f.start + 1, line);
    }
    return lines.join("\n");
  });
  return { text: blocks.join("\n\n"), changed };
}

let poChanged = 0;
const localesDir = join(src, "resources/locales");
for (const dir of readdirSync(localesDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const lang = dir.name.replace("_", "-"); // pt_BR → pt-BR (mesma convenção de brand/strings.json)
  for (const file of readdirSync(join(localesDir, dir.name)).filter((f) => f.endsWith(".po"))) {
    const { text, changed } = brandPo(readFileSync(join(localesDir, dir.name, file), "utf8"), lang);
    poChanged += changed;
    save(join("resources/locales", dir.name, file), text);
  }
}

// ------------------------------------------------------------------ templates de e-mail
function patch(rel, swaps) {
  let text = readFileSync(join(src, rel), "utf8");
  for (const [from, to] of swaps) {
    const count = text.split(from).length - 1;
    if (count !== 1) {
      throw new Error(`${rel}: esperava 1 ocorrência de ${JSON.stringify(from)}, achei ${count}. O upstream mudou: revise server/README.md.`);
    }
    text = text.replace(from, to);
  }
  // A fonte aparece várias vezes; troca todas, mas exige que exista.
  if (!text.includes("font-family:Helvetica") && !text.includes("font-family: Helvetica")) {
    throw new Error(`${rel}: fonte Helvetica não encontrada`);
  }
  text = text.replaceAll("font-family:Helvetica", `font-family:${FONT}`).replaceAll("font-family: Helvetica", `font-family: ${FONT}`);
  save(rel, text);
}

patch("templates/layout/email/html/default.php", [
  [".emailButton{background-color:#2894DF; color:#FFFFFF;", `.emailButton{background-color:${BUTTON_BG}; color:${BUTTON_FG};`],
  [".buttonContent{color:#FFFFFF;", `.buttonContent{color:${BUTTON_FG};`],
  [".buttonContent a{color:#FFFFFF;", `.buttonContent a{color:${BUTTON_FG};`],
]);
patch("templates/element/Email/module/button.php", [
  ["background-color: #2894DF;color: #FFFFFF;", `background-color: ${BUTTON_BG};color: ${BUTTON_FG};`],
  ["color: #FFFFFF;font-family: Helvetica;", `color: ${BUTTON_FG};font-family: Helvetica;`],
  ["color: #FFFFFF;display: block;", `color: ${BUTTON_FG};display: block;`],
]);

console.log(`✔ servidor: ${poChanged} tradução(ões) com a marca; e-mails com botão ${BUTTON_BG}/${BUTTON_FG} e fonte Inter.`);
