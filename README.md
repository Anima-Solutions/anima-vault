# Ânima Vault

Gerenciador de senhas da Ânima: o [Passbolt Community Edition](https://github.com/passbolt) com a marca Ânima Vault.

O fork da interface é **só visual**. Criptografia, autenticação, chamadas de API e lógica de negócio são as do Passbolt, sem alteração.

A imagem do servidor acrescenta um plugin próprio, **Forms** (`server/forms/`), em `/forms`: a equipe monta um formulário, o cliente responde por um link de uso único e os acessos entram criptografados na pasta dele. O plugin usa os serviços do Passbolt e não altera nenhum arquivo dele.

Este repositório é a **orquestração**. Ele fixa as versões, gera os assets da marca, aplica os textos, monta a extensão e a imagem do servidor e descreve o deploy. O código da interface fica nos forks:

| Repositório | O que é |
|---|---|
| [anima-vault-styleguide](https://github.com/Anima-Solutions/anima-vault-styleguide) | Fork do `passbolt_styleguide`: tema, ícones, ilustrações e componentes React. Ver `README-ANIMA.md` |
| [anima-vault-extension](https://github.com/Anima-Solutions/anima-vault-extension) | Fork do `passbolt_browser_extension`: manifests e empacotamento. Ver `README-ANIMA.md` |
| servidor | Imagem oficial `passbolt/passbolt` (CE) + camada visual + plugin Forms (`server/Dockerfile`). A API não tem fork |

## Estrutura

```
anima.config.json   versões fixadas: DS, tags do upstream, commits dos forks, imagem base por digest
brand/              logos, mapa de ícones (icons.json) e regras de texto da marca (strings.json)
scripts/            sync do DS, ícones, assets, textos, build da extensão e da imagem, teste de fumaça
tools/assets/       geradores de logos, favicons e ilustrações (Python, em container)
server/             Dockerfile da imagem, overlay do webroot, compose do teste de fumaça e plugin Forms (forms/)
deploy/             compose de produção, modelo do .env, backup e roteiro de migração
.github/workflows/  CI: testes, pacotes da extensão e publicação da imagem no GHCR
docs/               mapa de marca, contrato de tokens do DS e linha de base dos testes
```

## Como montar

Os forks ficam ao lado deste repositório, nos caminhos de `anima.config.json` (`../anima-vault-src/...`). Tudo pesado roda em container, com limite de memória.

```bash
npm ci                     # ícones Phosphor, openpgp.js do plugin Forms e ferramentas de teste
scripts/build.sh           # testes do upstream + zips Chrome/Firefox em dist/
scripts/build-server.sh    # imagem do servidor (local)
scripts/smoke-server.sh    # sobe a imagem com MariaDB descartável e confere a marca
scripts/test-forms.sh all  # testes do plugin Forms: PHP, módulos JS e fluxo no navegador
```

Quando o DS muda, rode `scripts/sync-ds.mjs` (precisa de `NODE_AUTH_TOKEN` com `read:packages` no shell; o token nunca entra no repositório). Para os assets, rode `scripts/build-assets.sh`; para os ícones, `npm run build:icons`.

## CI

O workflow `build` roda a cada push na `main`. Ele monta exatamente o que `anima.config.json` fixa, roda os testes do upstream (critério: zero falhas), guarda os zips da extensão como artefato e publica `ghcr.io/anima-solutions/anima-vault:<api>-<commit>` e `:<api>`. O único secret é `DS_PACKAGES_TOKEN`, só de leitura.

## Licença e marca

O código é distribuído sob a **AGPL-3.0** (`LICENSE`), como o Passbolt. Por isso este repositório e os forks são públicos: eles são a oferta do código-fonte que o rodapé do Ânima Vault aponta (AGPL §13).

"Passbolt" é marca registrada da Passbolt SA. Este projeto não é afiliado à Passbolt e mantém apenas a atribuição legal.
A marca, os logos e o nome **Ânima Vault** (`brand/`, `server/overlay/`) são da Ânima e **não** são licenciados pela AGPL. A fonte Inter é distribuída sob a SIL OFL 1.1.
