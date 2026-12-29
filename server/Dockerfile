# syntax=docker/dockerfile:1
# Imagem do servidor Ânima Vault: a imagem OFICIAL do Passbolt CE + camada visual + plugin Forms (server/forms).
# Nenhum arquivo PHP do Passbolt muda: o plugin é registrado por /etc/passbolt/plugins.php.
#
# Montada por scripts/build-server.sh, que prepara o contexto (dist/server-context/):
#   styleguide.tgz         build do fork do styleguide, com os textos da marca (scripts/build.sh)
#   copy-styleguide.js     script da PRÓPRIA API (tag do upstream) que define o que vai para o webroot
#   tools/                 brand-server.mjs, lib/brand.mjs, strings.json, tokens.css
#   overlay/webroot/       favicons e logos do servidor (scripts/build-assets.sh)
#   forms/                 plugin Forms, com openpgp.js e tokens.css já no webroot dele
#
# A imagem base é fixada por digest (PASSBOLT_IMAGE vem de anima.config.json).
ARG PASSBOLT_IMAGE
ARG NODE_IMAGE=node:24-slim

FROM ${PASSBOLT_IMAGE} AS upstream

# ---------------------------------------------------------------- camada visual
FROM ${NODE_IMAGE} AS assets
WORKDIR /build
# 1. webroot: o mesmo copy-styleguide.js que o Passbolt usa no build oficial, apontado para o fork.
COPY styleguide.tgz copy-styleguide.js ./
RUN mkdir -p node_modules/passbolt-styleguide \
 && tar -xzf styleguide.tgz -C node_modules/passbolt-styleguide --strip-components=1 \
 && node copy-styleguide.js \
 && test -f webroot/css/themes/default/api_main.min.css \
 && test -d webroot/fonts/anima
# 2. Traduções e e-mails, a partir dos arquivos da imagem oficial.
COPY --from=upstream /usr/share/php/passbolt/resources/locales /upstream/resources/locales
COPY --from=upstream /usr/share/php/passbolt/templates/layout/email/html/default.php /upstream/templates/layout/email/html/default.php
COPY --from=upstream /usr/share/php/passbolt/templates/element/Email/module/button.php /upstream/templates/element/Email/module/button.php
COPY tools/ /tools/
RUN node /tools/brand-server.mjs /upstream /out /tools/strings.json /tools/tokens.css \
 && mv webroot /out/webroot
# 3. Favicons e logos por último (vencem o que veio do styleguide).
COPY overlay/webroot/ /out/webroot/

# ---------------------------------------------------------------- imagem final
FROM ${PASSBOLT_IMAGE}
ARG ANIMA_VERSION=dev
LABEL org.opencontainers.image.title="Ânima Vault" \
      org.opencontainers.image.description="Passbolt CE com a marca Ânima Vault (camada visual e formulários de acesso)" \
      org.opencontainers.image.source="https://github.com/Anima-Solutions/anima-vault" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${ANIMA_VERSION}"
# Padrões da marca (env do próprio Passbolt; o compose ainda pode sobrescrever).
# Título da aba: "<PASSBOLT_META_TITLE> | <PASSBOLT_META_DESCRIPTION>".
ENV PASSBOLT_META_TITLE="Ânima Vault" \
    PASSBOLT_META_DESCRIPTION="Gerenciador de senhas da Ânima" \
    EMAIL_DEFAULT_FROM_NAME="Ânima Vault"
COPY --from=assets /out/webroot/ /usr/share/php/passbolt/webroot/
COPY --from=assets /out/resources/ /usr/share/php/passbolt/resources/
COPY --from=assets /out/templates/ /usr/share/php/passbolt/templates/
# Plugin Forms: código, páginas, registro e migração (executada pelo "passbolt migrate" que a imagem roda ao iniciar).
COPY forms/src/ /usr/share/php/passbolt/plugins/Anima/Forms/src/
COPY forms/templates/ /usr/share/php/passbolt/plugins/Anima/Forms/templates/
COPY forms/webroot/ /usr/share/php/passbolt/webroot/anima-forms/
COPY --chown=root:www-data forms/config/plugins.php /etc/passbolt/plugins.php
COPY --chown=root:www-data forms/config/Migrations/ /etc/passbolt/Migrations/
