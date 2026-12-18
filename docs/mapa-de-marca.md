# Ânima Vault: mapa dos pontos de marca (passo 2)

Base: **Passbolt CE v5.17.0**, a versão em produção no `anima_vps01`. É o pacote `passbolt-ce-server 5.17.0-1` dentro da imagem `passbolt/passbolt:latest-ce`.
Os clones de trabalho ficam em `~/Trabalho/Anima/anima-vault-src/<repo>`, com o remote `upstream` e a branch `anima/v5.x` criada a partir da tag `v5.17.0`.

Legenda da estratégia:
- **[ASSET]**: substituir o arquivo, sem mudar código. Conflito só se o upstream mexer no mesmo arquivo.
- **[NOVO]**: arquivo novo do fork. Nunca conflita.
- **[GERADO]**: gerado por script no build a partir do upstream. Fica fora do diff.
- **[PATCH]**: edição em arquivo do upstream. Precisa ser mínima e documentada.
- **[NÃO TOCAR]**: tem "passbolt" no nome, mas é funcional (protocolo, detecção, compatibilidade).

---

## 1. Design system (`@anima-solutions/design-system@2026.11.1`)

O que o pacote publicado contém de fato:

| Export | Conteúdo | Dá para usar no fork? |
|---|---|---|
| `.` (`dist/index.js`) | Componentes React (shadcn + Base UI) e `AnimaLogo`/`SolutionLogo` | **Não**, pela regra de usar só tokens. Do `logo-art.js` só daria para tirar os paths SVG. |
| `./styles.css` | **Fonte Tailwind v4**, não é CSS compilado. Tem `@import "tailwindcss"`, `tw-animate-css`, `./shadcn.css`, `@fontsource-variable/inter/opsz.css`, `@theme`, `@utility`, `@apply` | **Não diretamente.** Exigiria Tailwind, tw-animate e fontsource no build da extensão. Os **valores** estão em blocos `:root` / `.dark` de CSS puro e dá para extraí-los. |
| `./shadcn.css` | Keyframes e custom variants do shadcn | Não |
| Fonte | Vem por dependência, `@fontsource-variable/inter` (Inter Variable com eixo `opsz`; em tamanhos grandes ela vira a "Inter Display"). Licença **OFL**, então pode ser empacotada. | Sim. O woff2 fica empacotado no fork. |

**Conclusão:** o pacote **não exporta tokens separados**. Proposta:

1. **Curto prazo (este fork):** um script `scripts/sync-ds-tokens.mjs` no repositório de orquestração.
   - Lê `dist/styles.css` do pacote, usando o token do shell, só na máquina de quem atualiza.
   - Extrai os blocos `.dark` e `:root`, o `@theme` (raios, sombras) e as `@utility type-*`.
   - Grava `theme/anima-tokens.less`, versionado no fork do styleguide, com um cabeçalho dizendo de qual versão do DS ele saiu.
   - **O build da extensão não depende do pacote nem do registry privado.** O CI não precisa de token de npm.
2. **No DS (recomendado):** adicionar estes exports, reaproveitáveis em qualquer projeto que não seja Tailwind:
   - `./tokens.css`: CSS vars puras, sem `@import`.
   - `./tokens.json`: formato W3C/Style Dictionary.
   - `./fonts/*`

   Aí o script passa a consumir esses arquivos em vez de fazer parse do `styles.css`. É uma mudança pequena no `scripts/build-lib.mjs` do DS.

**Storybook MCP do DS** (`designsystem.animahub.ai/mcp`, `@storybook/mcp`). Ele serve `manifests/components.json` (48 entradas) e `docs.json`, que também existem localmente em `anima-design-system/storybook-static/manifests/`.
- **Não é fonte de tokens.** As entradas `fundamentos-*` (cores, tipografia, raios, iconografia) não têm descrição, só stories. A fonte de verdade dos valores continua sendo `dist/styles.css`.
- **Serve de referência de uso semântico** para o mapeamento:
  - variantes do `Button`: `default` para a ação principal, `contrast`, `secondary`/`outline`/`ghost`, `destructive`. Elas viram os botões primário, secundário e de perigo do Passbolt;
  - `AuthScreen` / `páginas-login`: logo empilhado, card centralizado e fundo com o brilho da marca. É a referência visual para login, setup e recover;
  - `Input`/`Field`, `Badge`, `Table`, `Sidebar`: referência para os estados (hover, focus, disabled).

Valores do tema escuro (`.dark`) que vão ser mapeados:

| Token DS | Valor |
|---|---|
| `--background` (brand-black) | `#11141b` |
| `--foreground` (brand-white) | `#f7faff` |
| `--card` | `#171b23` |
| `--popover` | `#1b1f28` |
| `--surface` | `#1d222b` |
| `--secondary` | `#242933` |
| `--muted` | `#20252e` |
| `--muted-fg` | `#9aa1af` |
| `--accent` | `#282d38` |
| `--primary` | `#c5fe59` (texto em `#11141b`) |
| `--brand-secondary` | `#8f7df8` |
| `--destructive` | `#e84a45` |
| `--success` | `#3fcb6e` |
| `--warning` | `#f5a524` |
| `--info` | `#4c7dff` |
| `--border` | `rgb(247 250 255 / .06)` |
| `--input` | `rgb(247 250 255 / .08)` |
| `--ring` | primária |

Raios: 6, 8, 10, 12 (botões, inputs), 16, 20 e 28 px (cards, dialogs). Sombras: `sm`, `md`, `lg`. Tipografia: `type-h1` a `type-label` (14 px no corpo, peso 500 nos títulos).

> Atenção: o primário é verde-limão com texto escuro. O Passbolt assume texto branco no botão primário (`--Primary-button-Primary-button-text`). O mapeamento precisa inverter isso e conferir o contraste dos links, já que o Passbolt usa a cor primária como cor de link.

---

## 2. Styleguide (`passbolt_styleguide`)

### 2.1 Cores e tema

Arquitetura do Passbolt: cada tema é uma pasta `src/less/themes/<tema>/` com 8 entradas (`ext_app`, `ext_authentication`, `ext_quickaccess`, `ext_in_form_cta`, `ext_in_form_menu`, `api_main`, `api_authentication`, `api_reports`). Cada entrada importa duas camadas de cor:

| Camada | Arquivo do Midgar (base escura) | Tamanho | Papel |
|---|---|---|---|
| CSS custom properties semânticas | `abstractions/color_variables_midgar.less` | 213 linhas, cerca de 200 vars (`--Palette-*`, `--Primary-button-*`, `--Passbolt-logo-*`…) | É a camada usada pelos componentes novos |
| Variáveis LESS legadas | `abstractions/colors_migdar.less` (com o typo "migdar" do upstream) | 483 linhas | LESS antigo, cores fixas |

| Ponto | Arquivo | Estratégia |
|---|---|---|
| Tokens Ânima | `src/less/abstractions/anima/anima-tokens.less` | **[GERADO]** pelo script de sync, versionado |
| Mapeamento DS → vars do Passbolt | `src/less/abstractions/anima/color_variables_anima.less` (copiado do Midgar e reescrito apontando para os tokens) e `colors_anima.less` (vars LESS) | **[NOVO]** |
| Tema `anima` | `src/less/themes/anima/*.less`, 8 arquivos, cópia do Midgar trocando só os 2 imports de cor | **[NOVO]** |
| Registro do tema no build | `config/webpack.less.js`: `THEMES = [...]` | **[PATCH]**, 1 linha (acrescentar `"anima"`) |
| Raio, sombra e tipografia | `src/less/abstractions/anima/overrides.less`, importado ao fim de cada entrada do tema `anima`. Sobrescreve `border-radius`, `box-shadow` e a escala de fontes dos seletores base (`base/buttons.less`, `form.less`, `dialog.less`…) | **[NOVO]**. É CSS de sobreposição, sem editar os arquivos base. |
| Já existe no upstream | `themes/custom/` e `colors_custom.sample.less`, um esqueleto de tema customizado para o Storybook | Serve de referência; não vou usar |

**Só modo escuro:** em vez de mexer nas whitelists de tema (`stylesheet.js` e `userSettings.js` da extensão), o build da extensão **copia o CSS do tema `anima` para as 4 pastas de tema** (`default`, `midgar`, `solarized_*`). Assim qualquer preferência salva, ou a preferência do SO, cai no tema Ânima. Opcional: esconder o seletor de tema em Configurações → Aparência (`DisplayUserTheme`) via CSS no `overrides.less`. Ver as decisões.

### 2.2 Tipografia

| Ponto | Arquivo | Estratégia |
|---|---|---|
| `@font-face` Open Sans (fonte da UI), Inconsolata (código), Obfuscation (máscara de senha), Passbolt-logo | `src/less/base/typography.less` | **Não editar.** O `overrides.less` declara `@font-face 'Inter Variable'` e redefine `font-family` no `body` e nos seletores base. Inconsolata e Obfuscation continuam (são funcionais). |
| Arquivo da fonte | `src/fonts/inter-variable-opsz.woff2` | **[NOVO]**, copiado do `@fontsource-variable/inter` pelo script de sync |
| Firefox: as fontes vão **em base64 dentro do CSS** | `src/less/plugin/firefox/fonts_base64.less` (165 KB) | **[NOVO]** `anima/fonts_base64.less`, gerado pelo script |
| Cópia das fontes para a extensão | `passbolt_browser_extension/webpack.common.config.js`, glob `{opensans-…,obfuscation…,inconsolata…}` | **[PATCH]**, 1 linha (+ `inter-variable-opsz.woff2`) |

### 2.3 Logo e ícones

| Ponto | Arquivo | Uso | Estratégia |
|---|---|---|---|
| Logo principal (SVGR) | `src/img/svg/logo.svg`, com fill `#D40101` e `var(--icon-color)` | Importado em **15 componentes**: Header do app, quickaccess, setup, login, recover, MFA, triage, feedback… | **[ASSET]**: substituir pelo "Logotipo Inline Branco". Trocar um arquivo cobre os 15 componentes. |
| Logo "passbolt" alternativo | `src/img/svg/passbolt.svg` | Não está importado em código (só em stories) | **[ASSET]** |
| Texto oculto do logo | `components/Common/Navigation/Header/Logo.js`: `title="Passbolt logo"`, `<h1><span>Passbolt</span></h1>` | Leitor de tela e SEO | **[PATCH]**, 2 strings |
| Logos raster | `src/img/logo/logo.svg`, `logo_white.svg`, `logo.png`, `logo_white@2x.png`, `*_legacy.svg` | CSS `@logourl` e cópia para a extensão | **[ASSET]** |
| Ícones da extensão | `src/img/logo/icon-{16,19,32,48,64,128}.png`, `icon-168_framed.png`, `icon-90.jpg`, `icon-32-signout.png`, `icon-32-badge-{1..5,5+}.png`, `icon-{without-badge,inactive,badge-*}.svg` | Barra do navegador, contador de sugestões, estado desconectado | **[ASSET]**: gerar todos a partir do "Simbolo Branco.svg" com um script (precisa de rasterizador, ver as decisões) |
| Fonte "Passbolt-logo" | `src/fonts/passbolt-logo-Regular.otf` | Logotipo legado em CSS | Deixar de referenciar no `overrides.less`. Não copiar para a extensão (já não é copiada). |
| Miniaturas dos temas | `src/img/themes/*.svg` | Seletor de tema | Irrelevante se o seletor for escondido |

### 2.4 Ilustrações

| Arquivo | Conteúdo | Estratégia |
|---|---|---|
| `src/img/illustrations/pin_passbolt.gif` | **GIF mostrando o ícone do Passbolt** na barra do navegador, usado no passo "fixe a extensão" | **[ASSET]**: precisa de um novo GIF, PNG ou SVG com o ícone Ânima |
| `wave-pin_my_extension.svg`, `passphrase_intro.svg` | Ilustrações do setup, com cores do Passbolt | **[ASSET]**: recolorir |
| `email.png`, `birds*`, `nest*`, `password_management1_850.png`, `cloud_*` | Ilustrações genéricas e de marketing do Passbolt | **[ASSET]** ou neutralizar |

### 2.5 Nome do produto (strings)

- A UI passa por i18n (`<Trans>`/`t()`). Em `src/locales/<lang>/common.json`, **75 de 2094 chaves** em inglês citam "passbolt". O pt-BR tem 2037 chaves, 70 delas com "Passbolt", e cerca de 57 sem tradução, que caem no inglês.
- Exemplos: "Welcome to passbolt!", "You sign in to passbolt…", "Passbolt API Status", **"Upgrade to Passbolt Pro"** (teasers de recursos Pro no admin do CE), "Allows Google and Passbolt API to…".
- **Estratégia [GERADO]:** não editar os JSON de locale, porque o Crowdin reescreve esses arquivos a cada release e isso viraria conflito garantido.
  - Um script no build (`scripts/brand-locales.mjs`) aplica `theme/brand-strings.json`: um mapa de substituições, sensível a contexto, com uma lista de exceções.
  - Ele roda sobre `src/locales/{pt-BR,en-UK}` do styleguide e `src/all/locales` da extensão.
  - Também preenche as chaves pt-BR que faltam com traduções nossas.
  - "Passbolt" vira "Ânima Vault". "Passbolt Pro" e "passbolt.com" ficam com tratamento específico (ver as decisões).
- **Links para passbolt.com** em código: Footer (`CREDITS_URL = …/terms`), help (`/docs`, cerca de 100 ocorrências), `ce-to-pro`, `pricing`, `contact`, `blog`, `InstallExtension.js` (lojas AMO e Edge). As URLs de documentação são úteis e não são "marca". Ver as decisões.

### 2.6 [NÃO TOCAR] no styleguide

Classe `passbolt` no `<html>`, usada na detecção (`ExtBootstrap*.js`). Mensagens de porta `passbolt.*`. Parâmetro `?passbolt=` em `InsertAppIframe`. MIME `application/passbolt` (kit da conta). Classes CSS `passbolt-*`. Cabeçalhos de copyright e licença dos arquivos (exigidos pela AGPL).

---

## 3. Extensão (`passbolt_browser_extension`)

| Ponto | Arquivo | Estratégia |
|---|---|---|
| Dependência do styleguide | `package.json`: `"passbolt-styleguide": "^5.17.0"` | **[PATCH]**: apontar para o nosso fork, via `github:Anima-Solutions/<fork>#<tag>` ou publicado no GitHub Packages como `@anima-solutions/passbolt-styleguide` com alias npm. Isso não é dependência nova, é a mesma substituída. |
| Nome e descrição (lojas e UI do navegador) | `src/all/_locales/{en,pt,…}/messages.json`, chaves `appName`/`appDescription` (pt hoje: "Passbolt - Gerenciador de senhas open source") | **[GERADO]**: sobrescrever no build, ou [ASSET] em `en` e `pt` com remoção dos demais idiomas |
| Manifests | `src/{chrome-mv3,chrome,firefox,safari,all}/manifest.json`: `short_name: "passbolt"`, `action.default_title: "Passbolt Quickaccess"`, `commands.passbolt-open.description` | **[PATCH]**, 3 strings por manifest (só `chrome-mv3` e `firefox` são relevantes) |
| **ID do Firefox** | `src/firefox/manifest.json` → `browser_specific_settings.gecko.id: "passbolt@passbolt.com"` | **[PATCH] obrigatório.** Vira, por exemplo, `vault@animahub.ai`. Sem isso a AMO recusa a assinatura. |
| Ícones | `webpack.common.config.js` copia de `styleguide/src/img/logo` | Vêm do styleguide ([ASSET] lá) |
| Temas | `webpack.common.config.js`, linhas 92–99: copia `build/css/themes/{default,midgar,solarized_*}` | **[PATCH]**: copiar `themes/anima` para as 4 pastas de destino |
| Fontes | mesmo arquivo, linhas 100–103 | **[PATCH]**, 1 glob |
| Ilustrações e logo | mesmo arquivo: `pin_passbolt.gif`, `logo.svg`, `logo_white.svg` | Os nomes continuam; o conteúdo vem do styleguide |
| Regex da loja pós-instalação | `background_page/controller/extension/onExtensionInstalledController.js:187`: `(chromewebstore\|addons.mozilla.org)/…/passbolt` | Decidir; ver as decisões. Hoje abre o onboarding quando a instalação vem da loja oficial. |
| [NÃO TOCAR] | Whitelists de tema (`stylesheet.js:152`, `userSettings.js:139`), mensagens `passbolt.*`, `host_permissions`, CSP | — |

A CSP de `extension_pages` já exige `font-src 'self'`, o que confirma que a fonte tem de ir empacotada. Nada de CDN.

---

## 4. Servidor (`passbolt_api`, imagem `passbolt/passbolt`)

O servidor **também embute o build do styleguide**: `webroot/js/app/api-*.js` (setup, recover, triage, MFA, feedback) e `webroot/css/themes/*/api_*.min.css`. Login e setup no servidor mostram o logo e as cores vindos desses bundles. Por isso o tema do styleguide também precisa chegar ao servidor.

| Ponto | Caminho no container (`/usr/share/php/passbolt/…`) | Estratégia |
|---|---|---|
| Favicons | `webroot/favicon.{ico,svg,png}`, `favicon_{32,57,76,96,128,192,228}.png`, `apple-touch-icon*.png` (5) | **[ASSET]**, gerados do símbolo |
| Logos | `webroot/img/logo/{logo.svg,logo_white.svg,logo.png,logo@2x.png,logo_white.png,icon-20*.png,icon-48.png}` | **[ASSET]** |
| **Logo dos e-mails** | `templates/layout/email/html/default.php:167` → `{fullBaseUrl}/img/logo/logo.png` (160 px) | Sai do `webroot/img/logo/logo.png`. Atenção: o e-mail tem **fundo branco**, então aqui vai o logo **preto**. |
| Ilustração | `webroot/img/illustrations/email.png` | **[ASSET]** |
| CSS de tema do servidor | `webroot/css/themes/{default,midgar,solarized_*}/api_*.min.css` | Do build do styleguide: tema `anima` copiado para as 4 pastas |
| Bundles JS | `webroot/js/app/api-*.js` | Do build do styleguide. **Precisam ser da mesma versão da imagem.** |
| Layout do e-mail (cores inline `#2894DF`, `#F5F5F5`, `#404040`, `#888`; logo; rodapé) | `templates/layout/email/html/default.php`, `templates/layout/email/text/default.php`, `plugins/PassboltCe/EmailDigest/templates/layout/email/html/digest.php` | **[PATCH]** como override montado (3 arquivos) |
| Templates de e-mail (91 arquivos) | `templates/email/html/{LU,AD,AN,GM}/*` e `plugins/*/templates/email/html/*` | **Não sobrescrever um por um.** O texto vem de `__()`, então a marca e o pt-BR se resolvem pelo `.po`. Só o layout muda. |
| Strings do servidor e assuntos dos e-mails | `resources/locales/pt_BR/default.po` (2544 msgids, 83 msgstr com "Passbolt") | **[GERADO]**: o mesmo `brand-strings.json` aplicado ao `.po` |
| Título da aba | `config/default.php` → `PASSBOLT_META_TITLE` (padrão "Passbolt") e `PASSBOLT_META_DESCRIPTION` | **Só env**, sem código: `PASSBOLT_META_TITLE="Ânima Vault"` |
| `meta keywords` "Passbolt, password manager…" | `templates/element/Header/meta.php:20` | Override (1 arquivo) ou ignorar, porque `robots` já é `noindex` |
| Remetente | Compose: `EMAIL_DEFAULT_FROM_NAME: Passbolt` | **Só env**: `Ânima Vault` |
| Idioma padrão | Configuração da organização (Admin → Internacionalização) | **Banco de dados, sem código**: pt-BR |
| [NÃO TOCAR] | `<html class="passbolt …">` (a extensão detecta o servidor por isso), healthcheck, templates do WebInstaller (não é usado, porque o setup já foi feito) | — |

---

## 5. Infraestrutura: o que existe hoje (`anima_vps01`, só leitura)

```
/srv/stacks/passbolt/{docker-compose.yml,.env,backup.sh,sql/}
/srv/appdata/passbolt/db                   -> mariadb:10.11  /var/lib/mysql
/srv/appdata/passbolt/passbolt/gpg         -> /etc/passbolt/gpg   (chaves do servidor)
/srv/appdata/passbolt/passbolt/jwt         -> /etc/passbolt/jwt
/srv/backups/passbolt/2026-11-2{2..5}_0315 (backup diário já existe)
container_name: passbolt / passbolt-db  (fora do padrão ${COMPOSE_PROJECT_NAME}-<serviço>)
image: passbolt/passbolt:latest-ce       (sem versão fixa: risco de upgrade involuntário)
rede: anima_npm_shared_network           (no anima_vps02 ela se chama anima_proxymanager_shared_network)
```

No `anima_vps02` ainda não existe nada de Passbolt. O NPM é o `anima-proxy-manager-app` (2.16.0).

---

## 6. Decisões que preciso de você

1. **Versão-alvo.** Produção está em **5.17.0**, mas o upstream já tem **5.18.x** (styleguide 5.18.2, extensão 5.18.1, api 5.18.0). Já que vamos migrar de servidor e trocar a extensão, sugiro **fazer o fork já em v5.18.x** e subir o VPS novo direto nessa versão. A migração do banco roda sozinha no boot da imagem nova, a partir do backup da 5.17.0. A alternativa é migrar em 5.17.0 e só depois rodar o primeiro "update do fork".
2. **Servidor: bind mounts ou imagem derivada.**
   - **Bind mounts:** não há imagem para construir nem registry. Em compensação são cerca de 25 arquivos e pastas montados. Os bundles `js/app` e o CSS precisam bater com a versão da imagem, e o risco de esquecer um mount no upgrade é real.
   - **Imagem derivada** `FROM passbolt/passbolt:<ver>-ce` + `COPY`, publicada em `ghcr.io/anima-solutions/anima-vault-server:<ver>-anima.N`: a versão do styleguide e a do servidor andam travadas juntas, e o rollback é trocar a tag. Exige um CI que construa a imagem, e o servidor precisa de token de leitura do GHCR, que você já previu.
   - **Recomendo a imagem derivada.**
3. **Links para passbolt.com.**
   - Manter os links da documentação (`/docs`), porque são úteis e não são logo.
   - Remover ou neutralizar via strings: `ce-to-pro`, `pricing`, `contact`, `blog` e o **"Upgrade to Passbolt Pro"**.
   - O Footer: ver o item 4.
4. **AGPL.** A extensão e o servidor modificados serão distribuídos e usados em rede, então a §13 exige oferecer o código-fonte da versão modificada aos usuários. Sugiro:
   - trocar o "Termos/Créditos" do rodapé por um link discreto "Baseado no Passbolt (AGPL-3.0) · Código-fonte" apontando para os nossos forks. Isso é aviso legal, não mistura de marca;
   - manter os forks **públicos**, ou garantir acesso a todos os usuários.

   Os assets da marca Ânima no repositório recebem uma nota de que **não** estão sob AGPL.
5. **Links para os apps mobile (App Store e Play) e "Transferir para o celular".** Apontam para o app oficial "Passbolt", e o mobile está fora de escopo. Manter (funciona com o nosso servidor, mas mostra a marca Passbolt) ou esconder via CSS?
6. **Seletor de tema.** Esconder (só existe o tema escuro Ânima) ou deixar, já que qualquer opção dá no mesmo tema?
7. **Rasterizador para gerar ícones e favicons a partir do SVG.** Nada instalado aqui (`rsvg-convert`, `inkscape` e `magick` estão ausentes). Opções, todas **fora** do build da extensão:
   - `sudo apt install librsvg2-bin icoutils` na sua máquina;
   - um container Docker descartável (`docker run --rm … librsvg`) no script;
   - **ou** `sharp` como devDependency **só do repositório de orquestração**.

   Recomendo o container, porque não instala nada.
8. **GIF "fixe a extensão"** (`pin_passbolt.gif`). Você tem um designer para refazer, ou eu faço uma versão estática (SVG) com o ícone Ânima?
9. **Logo "Ânima Vault".** O DS tem `SolutionLogo` para apollo, eros, hub, oraculo, theia, docs e design-system, mas **não para vault**. Nos SVGs locais só existe o "Logotipo Ânima". Uso o "Logotipo Inline Branco" + o texto "Vault" em Inter, ou vocês criam o lockup oficial "Ânima Vault" no DS (o ideal, porque fica reaproveitável)?
10. **`COMPOSE_PROJECT_NAME` no VPS novo.** Sugiro `anima-vault`, com containers `anima-vault-app` e `anima-vault-db` e pastas `/srv/{stacks,appdata,backups}/anima-vault`. Confirma?
11. **Nomes dos forks no GitHub:** `Anima-Solutions/anima-vault-styleguide`, `anima-vault-extension` e `anima-vault-api`? O fork do `passbolt_api` só será necessário se você preferir rastrear os overrides de template no próprio fork. Com a imagem derivada, eles podem morar no `anima-vault` (orquestração) junto com o `Dockerfile`, e eu não criaria o fork do api.

---

## 7. Impacto na migração dos usuários (antecipando o passo 6)

- **Domínio novo (`vault.animahub.ai`) + extensão nova = todo usuário passa por "recuperar conta" uma vez.**
  1. Instala a extensão Ânima Vault.
  2. Acessa o domínio novo e escolhe "recuperar conta".
  3. Recebe o e-mail.
  4. Envia o **kit de recuperação (chave privada)** e digita a passphrase.

  O kit continua válido, porque o banco e as chaves dos usuários são os mesmos.
- **As chaves GPG do servidor precisam ser migradas idênticas** (`/srv/appdata/passbolt/passbolt/gpg`). Se não forem, todas as extensões acusam troca de chave do servidor.
- **Não deixar as duas extensões instaladas ao mesmo tempo.** Ambas injetam scripts em `*://*/*` e detectam `html.passbolt`. Via política do Workspace dá para forçar a instalação da nossa e bloquear o ID oficial (`didegimhafipceonhjepacocaffmoppf`).
- **O MFA (TOTP) continua**, porque está no banco. O `APP_FULL_BASE_URL` muda, então links antigos nos e-mails param de funcionar.
