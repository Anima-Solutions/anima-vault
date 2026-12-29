# syntax=docker/dockerfile:1
# Imagem SÓ de teste do plugin Forms: a API do Passbolt (tag do upstream) com as dependências de desenvolvimento.
# Montada por scripts/test-forms.sh. O plugin entra por volume, então mudar o código não refaz a imagem.
ARG PASSBOLT_IMAGE
FROM ${PASSBOLT_IMAGE} AS upstream

FROM composer:2 AS vendor
WORKDIR /app
COPY api/ ./
# O vendor de produção já vem na imagem oficial: o composer só baixa o que falta (PHPUnit e fábricas).
COPY --from=upstream /usr/share/php/passbolt/vendor ./vendor
RUN composer install --no-scripts --no-interaction --no-progress --ignore-platform-reqs --prefer-dist

FROM ${PASSBOLT_IMAGE}
WORKDIR /app
COPY --from=vendor /app /app
RUN cp config/app.default.php config/app.php && mkdir -p tmp logs && chmod -R 777 tmp logs \
 && rm -rf /root/.gnupg
ENTRYPOINT []
