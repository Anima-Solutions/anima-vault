#!/usr/bin/env node
/**
 * Troca os ícones da UI (Lucide, em <styleguide>/src/img/svg/) pelos equivalentes Phosphor no peso bold, como no DS.
 *
 * - O mapeamento fica em brand/icons.json. TODO arquivo do upstream precisa estar em "map" ou em "keep":
 *   um ícone novo numa release do upstream faz o script falhar, para alguém decidir o equivalente.
 * - Os arquivos mantêm o MESMO nome, a mesma largura e a mesma altura (o layout do upstream não muda).
 *   Só o viewBox passa a ser o 256×256 do Phosphor.
 * - Cor: fill="var(--icon-color)", a mesma variável que os SVGs do upstream usam no stroke.
 * - Estado preenchido (favorito, pasta selecionada…): quando o upstream usa var(--icon-background-color),
 *   a versão "fill" do Phosphor entra por baixo nessa cor. O CSS do upstream continua controlando o estado.
 * - Os SVGs viram componentes React via SVGR. Nos testes do upstream eles são mocks (test/mocks/svg.js),
 *   então a troca não altera nenhum teste.
 *
 * Uso: node scripts/build-icons.mjs [--check]
 *   --check  não escreve; falha se algum ícone gerado estiver desatualizado ou se faltar mapeamento.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const config = JSON.parse(readFileSync(join(ROOT, "anima.config.json"), "utf8"));
const rules = JSON.parse(readFileSync(join(ROOT, "brand/icons.json"), "utf8"));
const STYLEGUIDE = resolve(ROOT, process.env.ANIMA_STYLEGUIDE_DIR ?? config.paths.styleguide);
const SVG_DIR = join(STYLEGUIDE, "src/img/svg");

// O pacote não exporta ./package.json: a pasta é resolvida a partir de node_modules do anima-vault.
const PHOSPHOR_DIR = join(ROOT, "node_modules/@phosphor-icons/core");
if (!existsSync(PHOSPHOR_DIR)) {
  throw new Error("@phosphor-icons/core não instalado: rode npm ci no anima-vault");
}
const PHOSPHOR = join(PHOSPHOR_DIR, "assets");
const PHOSPHOR_VERSION = JSON.parse(readFileSync(join(PHOSPHOR_DIR, "package.json"), "utf8")).version;

const HEADER = `<!--
  GERADO por anima-vault/scripts/build-icons.mjs a partir de brand/icons.json. Não edite à mão.
  Ícone: Phosphor Icons v${PHOSPHOR_VERSION} (MIT), https://phosphoricons.com
-->
`;

function phosphorPaths(name, weight) {
  const file = join(PHOSPHOR, weight, `${name}-${weight}.svg`);
  if (!existsSync(file)) {
    throw new Error(`ícone Phosphor inexistente: ${name} (${weight})`);
  }
  const svg = readFileSync(file, "utf8");
  if (!/viewBox="0 0 256 256"/.test(svg)) {
    throw new Error(`viewBox inesperado em ${file}`);
  }
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);
  if (!paths.length || /<(circle|rect|line|polyline|polygon|ellipse)\b/.test(svg)) {
    throw new Error(`formato inesperado em ${file} (esperado só <path>)`);
  }
  return paths;
}

/** Atributos do <svg> do upstream que precisam ser preservados. */
function rootAttrs(upstreamSvg, file) {
  const tag = upstreamSvg.match(/<svg\b[^>]*>/)?.[0];
  if (!tag) {
    throw new Error(`sem <svg> em ${file}`);
  }
  const attr = (n) => tag.match(new RegExp(`\\s${n}="([^"]+)"`))?.[1];
  const vb = attr("viewBox")?.split(/\s+/).map(Number);
  const width = attr("width") ?? vb?.[2];
  const height = attr("height") ?? vb?.[3];
  if (!width || !height) {
    throw new Error(`sem largura/altura em ${file}`);
  }
  return { width, height, className: attr("class") };
}

function render(entry, upstreamSvg, file) {
  const { icon, fill } = typeof entry === "string" ? { icon: entry, fill: false } : entry;
  const { width, height, className } = rootAttrs(upstreamSvg, file);
  const cls = className ? ` class="${className}"` : "";
  const layers = [];
  if (fill) {
    for (const d of phosphorPaths(icon, "fill")) {
      layers.push(`  <path fill="var(--icon-background-color)" d="${d}"/>`);
    }
  }
  for (const d of phosphorPaths(icon, "bold")) {
    layers.push(`  <path fill="var(--icon-color)" d="${d}"/>`);
  }
  return `${HEADER}<svg xmlns="http://www.w3.org/2000/svg"${cls} width="${width}" height="${height}" viewBox="0 0 256 256" fill="none">\n${layers.join("\n")}\n</svg>\n`;
}

const files = readdirSync(SVG_DIR).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
const keep = new Set(rules.keep);
const unmapped = files.filter((f) => !(f in rules.map) && !keep.has(f));
const stale = Object.keys(rules.map).filter((f) => !files.includes(f));
if (unmapped.length) {
  console.error(`✘ ícones do upstream sem decisão em brand/icons.json (adicione em "map" ou "keep"):\n  ${unmapped.join("\n  ")}`);
  process.exit(1);
}
if (stale.length) {
  console.warn(`⚠ mapeados mas inexistentes no upstream (podem ser removidos de brand/icons.json): ${stale.join(", ")}`);
}

let changed = 0;
for (const [name, entry] of Object.entries(rules.map)) {
  if (stale.includes(name)) {
    continue;
  }
  const file = join(SVG_DIR, `${name}.svg`);
  const current = readFileSync(file, "utf8");
  // Largura/altura vêm do original do upstream: no arquivo já gerado elas foram preservadas.
  const next = render(entry, current, file);
  if (next !== current) {
    changed++;
    if (!CHECK) {
      writeFileSync(file, next);
    }
  }
}

if (CHECK && changed) {
  console.error(`✘ ${changed} ícone(s) desatualizado(s) (rode sem --check)`);
  process.exit(1);
}
console.log(`✔ ícones Phosphor bold: ${Object.keys(rules.map).length - stale.length} mapeados, ${keep.size} mantidos, ${changed} ${CHECK ? "a atualizar" : "atualizado(s)"}.`);
