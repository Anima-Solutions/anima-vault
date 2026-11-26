#!/usr/bin/env bash
# Gera os assets da marca do Ânima Vault (lockup temporário, ícones, favicons e logos).
#
#   brand/vault/                         lockup "Ânima Vault" (TEMPORÁRIO, até o logo oficial no DS)
#   <styleguide>/src/img/logo/*          ícones da extensão e logos (mesmos nomes do upstream)
#   <styleguide>/src/img/svg/logo.svg    logo do cabeçalho (componente SVGR)
#   server/overlay/webroot/*             favicons e logos do servidor (copiados pela imagem derivada)
#   <styleguide>/src/img/illustrations/* "fixe a extensão" (estático), passphrase_intro e email (mesmos nomes)
#
# Pré-requisito: scripts/sync-ds.mjs já rodou (usa os tokens, a fonte e os SVGs sincronizados).
# Roda num container descartável com limite de memória: nada é instalado na máquina.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STYLEGUIDE="$(cd "$ROOT/$(node -p "require('$ROOT/anima.config.json').paths.styleguide")" && pwd)"
IMAGE="anima-vault-assets:local"

docker build -q -t "$IMAGE" "$ROOT/tools/assets" >/dev/null
run() {
  docker run --rm --memory=2g --cpus=2 -u "$(id -u):$(id -g)" \
    -v "$ROOT":/work -v "$STYLEGUIDE":/sg -w /work/tools/assets "$IMAGE" "$@"
}

run python3 make_lockup.py /work/brand/ds/solucoes/hub-branco.svg /work/brand/ds/solucoes/hub-preto.svg \
  /sg/src/fonts/anima/inter-latin-opsz-normal.woff2 /work/brand/vault
run python3 make_icons.py /sg/src/less/anima/ds/tokens.css /sg/src/fonts/anima/inter-latin-opsz-normal.woff2 \
  /work/brand/ds /sg /work/server/overlay

# Ilustrações. A recoloração parte sempre do original da tag do upstream (idempotente).
SG_TAG="$(node -p "require('$ROOT/anima.config.json').upstream.styleguide")"
mkdir -p "$ROOT/.cache/upstream"
git -C "$STYLEGUIDE" show "$SG_TAG:src/img/illustrations/passphrase_intro.svg" > "$ROOT/.cache/upstream/passphrase_intro.svg"
[[ -d "$ROOT/node_modules/@phosphor-icons/core/assets" ]] || { echo "✘ rode npm ci no anima-vault (Phosphor)" >&2; exit 1; }
run python3 make_illustrations.py /sg/src/less/anima/ds/tokens.css /sg/src/fonts/anima/inter-latin-opsz-normal.woff2 \
  /work/brand/ds /work/node_modules/@phosphor-icons/core/assets /sg /work/.cache/upstream/passphrase_intro.svg
