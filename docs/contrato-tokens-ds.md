# Contrato: exports de tokens do `@anima-solutions/design-system`

Este é o pedido para a equipe do DS. Descreve o que o Ânima Vault (fork do Passbolt) vai consumir, e serve para qualquer projeto que **não** use Tailwind.
O fork **só começa a consumir tokens quando estes exports forem publicados**. Ele não lê nem extrai nada do `styles.css`.

## 1. `package.json`: novos `exports`

```jsonc
"exports": {
  ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
  "./styles.css": "./dist/styles.css",
  "./tokens.css": "./dist/tokens.css",          // novo
  "./tokens.json": "./dist/tokens.json",        // novo
  "./fonts/*": "./dist/fonts/*",                // novo
  "./brand/*": "./dist/brand/*",                // novo
  "./package.json": "./package.json"
}
```

## 2. `dist/tokens.css`

Regras:
- **CSS puro.** Nada de `@import`, `@theme`, `@apply`, `@utility` ou `@custom-variant`. Precisa ser legível por LESS, PostCSS ou um `<link>` comum.
- **Prefixo `--anima-`** em todos os tokens. O Passbolt e outros consumidores já usam nomes como `--success`, `--warning` e `--icon-color`, e o prefixo evita colisão.
  - O `styles.css` pode continuar com os nomes curtos do shadcn, apontando para os prefixados (`--primary: var(--anima-primary)`). Assim há uma fonte única.
- **Escopo dos temas:**
  - `:root` traz os tokens **independentes de tema** (paleta, raios, sombras, tipografia) e o **tema claro**.
  - O tema escuro vem num seletor duplo, `.dark, [data-anima-theme="dark"]`, para quem não controla a classe do `<html>`.
  - Opcional: um arquivo `tokens-dark.css` com o tema escuro direto em `:root`, para consumidores só-escuro como o Vault.
- **Valores resolvidos** sempre que possível. Hex, `rgb()` e `px` são aceitos. Evitar `color-mix()`, porque o LESS não o avalia. Se um token derivado for necessário (`--primary-active`), publicar o valor final já calculado por tema.
- **Cabeçalho** com nome e versão do pacote:

  ```css
  /* @anima-solutions/design-system 2026.12.x — tokens */
  ```

Lista mínima de que o Vault precisa (o nome final é decisão de vocês, mas mantenham estes papéis):

| Grupo | Tokens |
|---|---|
| Paleta | `--anima-brand-primary`, `--anima-brand-secondary`, `--anima-brand-black`, `--anima-brand-white` |
| Superfícies | `--anima-background`, `--anima-foreground`, `--anima-card`, `--anima-card-foreground`, `--anima-popover`, `--anima-popover-foreground`, `--anima-surface`, `--anima-surface-foreground` |
| Ações | `--anima-primary`, `--anima-primary-foreground`, `--anima-primary-active`, `--anima-secondary`, `--anima-secondary-foreground`, `--anima-contrast`, `--anima-contrast-foreground`, `--anima-accent`, `--anima-accent-foreground` |
| Texto auxiliar | `--anima-muted`, `--anima-muted-foreground` |
| Status | `--anima-destructive`, `--anima-success`, `--anima-warning`, `--anima-info`, cada um com o seu `-foreground` |
| Linhas e foco | `--anima-border`, `--anima-input`, `--anima-ring` |
| Link | **novo:** `--anima-link` e `--anima-link-hover`. Hoje o DS não define cor de link, e o Passbolt usa muitos links. Sobre fundo escuro, a primária verde-limão funciona como link? Ou deve ser a `brand-secondary` `#8f7df8`? Decisão de vocês. |
| Raios | `--anima-radius-sm` … `--anima-radius-4xl` (6, 8, 10, 12, 16, 20, 28 px) |
| Sombras | `--anima-shadow-xs`, `-sm`, `-md`, `-lg` |
| Tipografia | `--anima-font-sans` (família com fallbacks) e `--anima-font-mono` (se houver), mais a escala: `--anima-text-{display,h1,h2,h3,metric,body,body-sm,caption,label}-{size,weight,line-height,letter-spacing}` |
| Espaçamento | Se o DS tiver escala própria, `--anima-space-*`. Se usa só a escala do Tailwind, documentar isso e não exportar. |
| Decorativos | `--anima-glow` e `--anima-panel-gradient` (gradientes já resolvidos) |

## 3. `dist/tokens.json`

Os mesmos valores em [W3C Design Tokens (DTCG)](https://design-tokens.github.io/community-group/format/): `$value` e `$type`, com grupos `color`, `radius`, `shadow`, `typography` e modos `light`/`dark`. É gerado da mesma fonte do `tokens.css`, nunca escrito à mão em paralelo.

## 4. `dist/fonts/`

- `inter-variable-opsz.woff2`: Inter Variable com os eixos `wght` + `opsz`, o que produz a "Inter Display" em tamanhos grandes. Pode vir em subset latin + latin-ext, cobrindo pt-BR.
- `inter-variable-opsz-italic.woff2`, se o DS usar itálico.
- `OFL.txt`: a licença da Inter. É obrigatória para redistribuir a fonte dentro da extensão.
- `fonts.css` (opcional): `@font-face` com `url()` relativa, sem CDN.

## 5. `dist/brand/`

SVGs oficiais, otimizados (SVGO), **sem texto vivo**: tudo em paths, sem depender de fonte.

| Arquivo | Uso no Vault |
|---|---|
| `anima-symbol.svg` (`currentColor`) | Ícone da extensão, favicons, avatar |
| `anima-inline-white.svg` / `anima-inline-black.svg` | Cabeçalho do app (fundo escuro) e e-mails (fundo branco) |
| `anima-stacked-white.svg` / `anima-stacked-black.svg` | Telas de login e setup |
| `solutions/vault-*.svg` | **Pendente:** o lockup oficial "Ânima Vault". Enquanto não existir, o Vault usa um lockup temporário (logotipo inline + "Vault" em Inter, convertido em paths no fork). |

## 6. Ícones: migração para Phosphor

O Vault vai trocar os ícones do Passbolt, hoje baseados no Lucide (cerca de 140 em uso), pelos do Phosphor **depois** que o DS migrar. Para isso, o fork precisa saber:
- o **peso** padrão (`regular`, `light`, `bold`, `fill`, `duotone`?) e se existe uma regra por contexto (por exemplo, `fill` para estado ativo);
- o **tamanho** e a **grade** padrão;
- se o pacote vai reexportar os SVGs brutos (por exemplo `./icons/<nome>-<peso>.svg`) ou se o fork deve usar `@phosphor-icons/core` direto. A segunda opção é uma dependência nova **só de desenvolvimento, no repositório de orquestração**, nunca no build da extensão.

## 7. Storybook MCP

Preencher a descrição das páginas `Fundamentos/*` com as regras de uso: qual token usar em cada caso, as combinações de texto sobre fundo e o contraste mínimo. Hoje elas só têm stories, e o MCP devolve descrição vazia.
