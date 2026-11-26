/**
 * Regras de marca de brand/strings.json, compartilhadas por brand-strings.mjs (UI) e brand-po.mjs (servidor).
 */
import { readFileSync } from "node:fs";

export function loadBrand(rulesPath) {
  const rules = JSON.parse(readFileSync(rulesPath, "utf8"));
  const exact = new Map(
    Object.entries(rules.exact)
      .filter(([k]) => !k.startsWith("$"))
      .map(([k, v]) => [k.toLowerCase(), v]),
  );
  const replacements = rules.replace.map((r) => ({ re: new RegExp(r.pattern, r.flags), with: r.with }));

  /** Aplica as regras a um texto traduzido. `lang` escolhe a variante das regras exatas ("*" = padrão). */
  function brand(value, lang) {
    const e = exact.get(value.trim().toLowerCase());
    if (e) {
      return e[lang] ?? e["*"];
    }
    return replacements.reduce((v, r) => v.replace(r.re, r.with), value);
  }

  return { rules, brand };
}
