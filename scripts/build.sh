#!/usr/bin/env bash
# Build completo do Ânima Vault: styleguide (fork) → extensão (fork) → pacotes Chrome e Firefox.
#
#   1. Conferências: forks limpos e nos commits de anima.config.json (forks.*.commit), locales iguais aos da tag do upstream, tokens do DS e ícones em dia.
#   2. Styleguide: npm ci, lint, testes do upstream e webpack.
#   3. Extensão: troca node_modules/passbolt-styleguide pelo fork (npm pack), lint e testes do upstream.
#   4. Marca nos textos (brand-strings.mjs): só agora, depois dos testes.
#   5. Reempacota o styleguide (com os textos da marca) e gera os zips da extensão para Chrome MV3 e Firefox.
#   6. Restaura os locales dos forks (o git nunca vê os textos da marca).
#
# Saída: dist/anima-vault-<versão>-{chrome,firefox}.zip e dist/passbolt-styleguide-<versão>.tgz (para a imagem do servidor).
#
# Tudo roda em containers node:24 com limite de memória e CPU, UM repositório por vez (rodar sem limite já derrubou o WSL).
#
# Uso: scripts/build.sh [--skip-tests] [--allow-dirty]
#   --skip-tests   pula lint e testes (só para iterar localmente; nunca para um pacote distribuído)
#   --allow-dirty  aceita forks com mudanças não commitadas ou fora dos commits fixados
set -euo pipefail

SKIP_TESTS=0
ALLOW_DIRTY=0
for arg in "$@"; do
  case "$arg" in
    --skip-tests) SKIP_TESTS=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    *) echo "argumento desconhecido: $arg" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cfg() { node -p "require('$ROOT/anima.config.json').$1"; }
SG="$(cd "$ROOT/$(cfg paths.styleguide)" && pwd)"
EXT="$(cd "$ROOT/$(cfg paths.extension)" && pwd)"
SG_TAG="$(cfg upstream.styleguide)"
EXT_TAG="$(cfg upstream.extension)"
DIST="$ROOT/dist"
NODE_IMAGE="node:24"
# Até 4 CPUs (o runner do GitHub pode ter menos, e o docker recusa --cpus acima do que existe).
CPUS=$(nproc); (( CPUS > 4 )) && CPUS=4
LIMITS=(--memory=6g --cpus="$CPUS")

step() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }
in_node() { # in_node <dir> <comando>
  local dir="$1"; shift
  docker run --rm "${LIMITS[@]}" -u "$(id -u):$(id -g)" -e HOME=/tmp -e TZ=UTC -e CI=true \
    -v "$dir":/w -v "$DIST":/dist -w /w "$NODE_IMAGE" bash -c "$*"
}
restore_locales() {
  git -C "$SG" checkout -q -- src/locales
  git -C "$EXT" checkout -q -- src/all/locales src/all/_locales src/chrome-mv3/manifest.json src/firefox/manifest.json
}
install_styleguide() { # empacota o fork e o põe no lugar de node_modules/passbolt-styleguide da extensão
  rm -f "$DIST"/passbolt-styleguide-*.tgz
  in_node "$SG" "npm pack --silent --pack-destination /dist >/dev/null"
  local tgz; tgz="$(ls "$DIST"/passbolt-styleguide-*.tgz)"
  rm -rf "$EXT/node_modules/passbolt-styleguide"
  mkdir -p "$EXT/node_modules/passbolt-styleguide"
  tar -xzf "$tgz" -C "$EXT/node_modules/passbolt-styleguide" --strip-components=1
}

# ------------------------------------------------------------------ 1. conferências
step "Conferências"
mkdir -p "$DIST"
for repo in "$SG" "$EXT"; do
  if [[ $ALLOW_DIRTY -eq 0 && -n "$(git -C "$repo" status --porcelain)" ]]; then
    echo "✘ $repo tem mudanças não commitadas (use --allow-dirty para iterar)" >&2; exit 1
  fi
done
for fork in styleguide extension; do
  dir="$SG"; [[ $fork == extension ]] && dir="$EXT"
  pinned="$(cfg "forks.$fork.commit")"; head="$(git -C "$dir" rev-parse HEAD)"
  if [[ "$head" != "$pinned" ]]; then
    msg="$fork está em ${head:0:9}, mas anima.config.json fixa ${pinned:0:9} (atualize forks.$fork.commit)"
    if [[ $ALLOW_DIRTY -eq 0 ]]; then echo "✘ $msg" >&2; exit 1; else echo "⚠ $msg"; fi
  fi
done
git -C "$SG" diff --quiet "$SG_TAG" -- src/locales \
  || { echo "✘ styleguide: src/locales difere da tag $SG_TAG (a marca nos textos não pode ser commitada)" >&2; exit 1; }
git -C "$EXT" diff --quiet "$EXT_TAG" -- src/all/locales src/all/_locales \
  || { echo "✘ extensão: locales diferem da tag $EXT_TAG" >&2; exit 1; }
node "$ROOT/scripts/build-icons.mjs" --check
if [[ -n "${NODE_AUTH_TOKEN:-}" ]]; then
  node "$ROOT/scripts/sync-ds.mjs" --check
elif [[ -n "${CI:-}" ]]; then
  echo "✘ NODE_AUTH_TOKEN ausente: no CI a conferência dos tokens do DS é obrigatória (secret DS_PACKAGES_TOKEN)" >&2; exit 1
else
  echo "⚠ NODE_AUTH_TOKEN ausente: conferência dos tokens do DS pulada (o CI sempre confere)"
fi
trap restore_locales EXIT

# ------------------------------------------------------------------ 2. styleguide
step "Styleguide: dependências, testes e build"
in_node "$SG" "npm ci --no-audit --no-fund --loglevel=error"
if [[ $SKIP_TESTS -eq 0 ]]; then
  in_node "$SG" "npx eslint src config/anima --max-warnings 0 && npx jest --no-cache --runInBand --silent ./src"
fi
in_node "$SG" "npx webpack --stats=errors-warnings"

# ------------------------------------------------------------------ 3. extensão
step "Extensão: dependências, styleguide do fork e testes"
in_node "$EXT" "npm ci --no-audit --no-fund --loglevel=error"
install_styleguide
if [[ $SKIP_TESTS -eq 0 ]]; then
  in_node "$EXT" "npm run --silent lint && npx jest --no-cache --runInBand --silent ./src/all/ ./src/chrome-mv3/ ./src/chrome/ ./src/safari/"
fi

# ------------------------------------------------------------------ 4. marca nos textos
step "Textos da marca (só no empacotamento)"
node "$ROOT/scripts/brand-strings.mjs"

# ------------------------------------------------------------------ 5. pacotes
step "Pacotes"
install_styleguide # de novo, agora com src/locales da marca
VERSION="$(node -p "require('$EXT/package.json').version")"
# Versão publicada: <upstream>.<revisão> (as lojas exigem um número maior a cada envio). Só no empacotamento;
# o manifest volta ao do upstream no trap, como os textos da marca.
REVISION="$(cfg release.extensionRevision)"
[[ "$REVISION" =~ ^[1-9][0-9]*$ ]] || { echo "✘ release.extensionRevision inválido: $REVISION" >&2; exit 1; }
FULL_VERSION="$VERSION.$REVISION"
for m in "$EXT/src/chrome-mv3/manifest.json" "$EXT/src/firefox/manifest.json"; do
  node -e '
    const fs = require("fs"); const [file, from, to] = process.argv.slice(1);
    const s = fs.readFileSync(file, "utf8"); const old = `"version": "${from}"`;
    if (s.split(old).length !== 2) { console.error(`✘ ${file}: "version": "${from}" não encontrado uma única vez`); process.exit(1); }
    fs.writeFileSync(file, s.replace(old, `"version": "${to}"`));' "$m" "$VERSION" "$FULL_VERSION"
done
for target in chromium-mv3:chrome firefox:firefox; do
  config="${target%%:*}"; name="${target##*:}"
  rm -rf "$EXT/dist/$config"
  in_node "$EXT" "npx webpack --stats=errors-warnings --config webpack.$config.config.js"
  zip="$(ls "$EXT/dist/$config"/passbolt-*.zip | head -1)"
  unzip -p "$zip" manifest.json | grep -q "\"version\": \"$FULL_VERSION\"" \
    || { echo "✘ $name: o manifest do pacote não tem a versão $FULL_VERSION" >&2; exit 1; }
  cp "$zip" "$DIST/anima-vault-$FULL_VERSION-$name.zip"
done

# ------------------------------------------------------------------ 6. resumo (os locales voltam no trap)
step "Pronto"
( cd "$DIST" && sha256sum anima-vault-"$FULL_VERSION"-*.zip passbolt-styleguide-*.tgz )
