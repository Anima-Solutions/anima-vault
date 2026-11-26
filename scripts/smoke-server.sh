#!/usr/bin/env bash
# Teste de fumaça da imagem do servidor: sobe app + MariaDB descartáveis (server/compose.smoke.yml),
# espera o healthcheck e confere o que o navegador recebe. Derruba tudo no fim.
#
# Uso: scripts/smoke-server.sh [imagem]   (padrão: ghcr.io/anima-solutions/anima-vault:local)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export ANIMA_VAULT_IMAGE="${1:-ghcr.io/anima-solutions/anima-vault:local}"
COMPOSE=(docker compose -f "$ROOT/server/compose.smoke.yml")
URL="http://127.0.0.1:18080"
trap '"${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1' EXIT
fail() { echo "✘ $*" >&2; "${COMPOSE[@]}" logs --tail=40 app >&2; exit 1; }

"${COMPOSE[@]}" up -d --quiet-pull
echo "… aguardando o servidor (instalação inicial e chaves GPG)"
# (sem "curl | grep -q": com pipefail, o grep fecha o pipe cedo e o curl "falha")
health() { [[ "$(curl -fsS "$URL/healthcheck/status.json" 2>/dev/null)" == *'"body":"OK"'* ]]; }
for _ in $(seq 1 90); do health && break; sleep 2; done
health || fail "healthcheck não respondeu OK"

# A instalação do upstream não roda sozinha sem admin: instala o banco para servir as páginas.
"${COMPOSE[@]}" exec -T app su -s /bin/bash -c "/usr/share/php/passbolt/bin/cake passbolt install --no-admin --quiet" www-data >/dev/null 2>&1 || true

html="$(curl -fsS "$URL/auth/login")" || fail "/auth/login não respondeu"
grep -q "<title>Ânima Vault | Gerenciador de senhas da Ânima</title>" <<<"$html" || fail "título da página não é o da marca"
# O CSS do tema é escolhido em JS (stylesheet.js); todas as pastas de tema têm o CSS Ânima.
for theme in default midgar; do
  [[ "$(curl -fsS "$URL/css/themes/$theme/api_authentication.min.css")" == *"Inter Variable"* ]] || fail "CSS do tema $theme não é o Ânima"
done
curl -fsS "$URL/fonts/anima/inter-latin-opsz-normal.woff2" -o /dev/null || fail "Inter não é servida"
diff <(curl -fsS "$URL/favicon.ico") "$ROOT/server/overlay/webroot/favicon.ico" >/dev/null || fail "favicon do upstream"
diff <(curl -fsS "$URL/img/logo/logo.png") "$ROOT/server/overlay/webroot/img/logo/logo.png" >/dev/null || fail "logo dos e-mails do upstream"
visible="$(sed -e 's/<[^>]*>/ /g' <<<"$html" | grep -io '[^ ]*passbolt[^ ]*' | sort -u || true)"
echo "✔ servidor de pé: título, tema, fonte, favicon e logo conferidos"
[[ -z "$visible" ]] || echo "  (ocorrências de 'passbolt' no texto da página, para revisar: $(tr '\n' ' ' <<<"$visible"))"
