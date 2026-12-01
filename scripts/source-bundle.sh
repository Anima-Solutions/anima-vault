#!/usr/bin/env bash
# Pacote do código-fonte correspondente (AGPL-3.0 §13) de uma versão do Ânima Vault.
#
# Junta, nos commits EXATOS do build (os de anima.config.json):
#   anima-vault/                  este repositório (scripts de build, marca, Dockerfile, deploy)
#   anima-vault-src/passbolt_styleguide/          fork do styleguide
#   anima-vault-src/passbolt_browser_extension/   fork da extensão
# (a mesma estrutura de pastas de anima.config.json: dá para rodar os scripts direto do pacote)
# e um LEIA-ME com as versões e como montar. O servidor PHP não é modificado: a imagem parte da
# imagem oficial do Passbolt CE (fonte em github.com/passbolt/passbolt_api, na tag indicada).
#
# Saída: dist/anima-vault-codigo-fonte-<api>-<commit>.zip
# Publicação: o arquivo vai para a pasta restrita ao domínio da Ânima, apontada pelo link
# "Código-fonte (AGPL)" do rodapé (ver deploy/MIGRACAO.md, "A cada versão").
#
# Uso: scripts/source-bundle.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cfg() { node -p "require('$ROOT/anima.config.json').$1"; }
SG="$(cd "$ROOT/$(cfg paths.styleguide)" && pwd)"
EXT="$(cd "$ROOT/$(cfg paths.extension)" && pwd)"
SG_COMMIT="$(cfg forks.styleguide.commit)"
EXT_COMMIT="$(cfg forks.extension.commit)"
API_TAG="$(cfg upstream.api)"
COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
NAME="anima-vault-codigo-fonte-${API_TAG#v}-${COMMIT:0:7}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/$NAME" "$ROOT/dist"

git -C "$ROOT" archive --format=tar --prefix=anima-vault/ "$COMMIT" | tar -x -C "$WORK/$NAME"
git -C "$SG" archive --format=tar --prefix=anima-vault-src/passbolt_styleguide/ "$SG_COMMIT" | tar -x -C "$WORK/$NAME"
git -C "$EXT" archive --format=tar --prefix=anima-vault-src/passbolt_browser_extension/ "$EXT_COMMIT" | tar -x -C "$WORK/$NAME"

cat > "$WORK/$NAME/LEIA-ME.txt" <<EOF
Ânima Vault: código-fonte correspondente (AGPL-3.0)

O Ânima Vault é o Passbolt Community Edition com uma camada visual da Ânima.
Este pacote contém o código-fonte completo da versão modificada, nos commits usados no build:

  anima-vault/                                  orquestração (marca, scripts de build, Dockerfile)     commit ${COMMIT}
  anima-vault-src/passbolt_styleguide/          interface (fork de passbolt/passbolt_styleguide)       commit ${SG_COMMIT}
  anima-vault-src/passbolt_browser_extension/   extensão (fork de passbolt/passbolt_browser_extension) commit ${EXT_COMMIT}

Servidor: imagem oficial $(cfg upstream.serverImage)
(código PHP sem modificações; fonte em https://github.com/passbolt/passbolt_api, tag ${API_TAG}).

Como montar: veja anima-vault/scripts/build.sh (extensão) e anima-vault/scripts/build-server.sh (imagem).
As pastas já estão na estrutura que anima-vault/anima.config.json espera.

Licença: AGPL-3.0 (arquivo LICENSE em cada fork). "Passbolt" é marca registrada da Passbolt SA.
A marca, os logos e o nome Ânima Vault pertencem à Ânima e não são licenciados pela AGPL.
EOF

rm -f "$ROOT/dist/$NAME.zip"
if command -v zip >/dev/null; then
  ( cd "$WORK" && zip -qr -X "$ROOT/dist/$NAME.zip" "$NAME" )
else
  ( cd "$WORK" && python3 -m zipfile -c "$ROOT/dist/$NAME.zip" "$NAME" )
fi
echo "$ROOT/dist/$NAME.zip"
ls -lh "$ROOT/dist/$NAME.zip" | awk '{print "✔ " $5}'
