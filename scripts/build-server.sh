#!/usr/bin/env bash
# Monta a imagem do servidor Ânima Vault (server/Dockerfile) e roda os testes rápidos dela. NÃO publica.
#
# Pré-requisito: scripts/build.sh já rodou (gera dist/passbolt-styleguide-*.tgz, com os textos da marca).
# Saída: imagem local <image.name>:<api>-<commit> e <image.name>:local; o nome completo vai para dist/image-tag
#
# Uso: scripts/build-server.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cfg() { node -p "require('$ROOT/anima.config.json').$1"; }
SG="$(cd "$ROOT/$(cfg paths.styleguide)" && pwd)"
API="$(cd "$ROOT/$(cfg paths.api)" && pwd)"
API_TAG="$(cfg upstream.api)"
BASE="$(cfg upstream.serverImage)"
NAME="$(cfg image.name)"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
TAG="$NAME:${API_TAG#v}-$COMMIT"
CTX="$ROOT/dist/server-context"

TGZ="$(ls "$ROOT"/dist/passbolt-styleguide-*.tgz 2>/dev/null | head -1 || true)"
[[ -n "$TGZ" ]] || { echo "✘ dist/passbolt-styleguide-*.tgz não existe: rode scripts/build.sh antes" >&2; exit 1; }
[[ "$BASE" == *@sha256:* ]] || { echo "✘ upstream.serverImage precisa estar fixada por digest" >&2; exit 1; }

# ------------------------------------------------------------------ contexto
rm -rf "$CTX"
mkdir -p "$CTX/tools/lib" "$CTX/overlay"
cp "$TGZ" "$CTX/styleguide.tgz"
git -C "$API" show "$API_TAG:scripts/copy-styleguide.js" > "$CTX/copy-styleguide.js"
cp "$ROOT/scripts/brand-server.mjs" "$CTX/tools/"
cp "$ROOT/scripts/lib/brand.mjs" "$CTX/tools/lib/"
cp "$ROOT/brand/strings.json" "$CTX/tools/"
cp "$SG/src/less/anima/ds/tokens.css" "$CTX/tools/"
cp -r "$ROOT/server/overlay/webroot" "$CTX/overlay/"
mkdir "$CTX/forms"
cp -r "$ROOT"/server/forms/{config,src,templates,webroot} "$CTX/forms/"
mkdir -p "$CTX/forms/webroot/js/vendor"
cp "$ROOT/node_modules/openpgp/dist/openpgp.min.mjs" "$CTX/forms/webroot/js/vendor/openpgp.js"
cp "$SG/src/less/anima/ds/tokens.css" "$CTX/forms/webroot/"

# ------------------------------------------------------------------ build
docker build -f "$ROOT/server/Dockerfile" \
  --build-arg PASSBOLT_IMAGE="$BASE" --build-arg ANIMA_VERSION="${API_TAG#v}-$COMMIT" \
  -t "$TAG" -t "$NAME:local" "$CTX"

# ------------------------------------------------------------------ testes rápidos (sem banco)
docker run --rm --memory=1g --entrypoint bash "$TAG" -c '
set -e
cd /usr/share/php/passbolt
fail() { echo "✘ $*" >&2; exit 1; }
# Arquivos da marca no lugar
grep -q "Inter Variable" webroot/css/themes/default/api_main.min.css || fail "tema Ânima ausente no CSS do servidor"
grep -q "Inter Variable" webroot/css/themes/midgar/api_main.min.css  || fail "tema Ânima ausente no midgar"
test -f webroot/fonts/anima/inter-latin-opsz-normal.woff2          || fail "Inter ausente"
grep -q "Ânima Vault" webroot/favicon.svg 2>/dev/null || grep -q "GERADO" webroot/favicon.svg || fail "favicon do upstream"
grep -q "nima Vault" webroot/locales/pt-BR/common.json             || fail "locales da UI sem a marca"
grep -q "#11141b" templates/element/Email/module/button.php         || fail "botão de e-mail sem a cor da marca"
# Plugin Forms no lugar e com PHP válido
test -f webroot/anima-forms/js/vendor/openpgp.js && test -f webroot/anima-forms/tokens.css || fail "arquivos do plugin Forms ausentes"
find plugins/Anima /etc/passbolt/plugins.php /etc/passbolt/Migrations/*_Anima* -name "*.php" -print0 | xargs -0 -n1 php -l >/dev/null || fail "PHP inválido no plugin Forms"
# PHP e traduções válidos
php -l templates/layout/email/html/default.php >/dev/null
php -l templates/element/Email/module/button.php >/dev/null
php -r "
require \"vendor/autoload.php\";
\$p = new Cake\I18n\Parser\PoFileParser();
foreach (glob(\"resources/locales/*/*.po\") as \$f) { \$n = count(\$p->parse(\$f)); if (\$n < 10) { fwrite(STDERR, \"po vazio: \$f\n\"); exit(1); } }
\$m = \$p->parse(\"resources/locales/pt_BR/default.po\");
if ((\$m[\"Log in to Passbolt\"][\"_context\"][\"\"] ?? \"\") !== \"Fazer login no Ânima Vault\") { fwrite(STDERR, \"pt_BR sem a marca\n\"); exit(1); }
"
echo "✔ imagem: tema, fonte, favicons, traduções e e-mails conferidos"
'
echo "$TAG" > "$ROOT/dist/image-tag"
echo "✔ $TAG"
