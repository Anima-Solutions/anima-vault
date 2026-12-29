#!/usr/bin/env bash
# Testes do plugin Forms (server/forms), uma suíte por vez, em containers com limite de memória.
#   php  serviços e rotas contra um MariaDB descartável, na API do upstream (server/forms/tests/Dockerfile)
#   js   módulos das páginas, com node --test
#   e2e  fluxo no navegador contra a imagem do servidor, montada na hora (server/compose.smoke.yml)
#
# Uso: scripts/test-forms.sh php|js|e2e|all
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FORMS="$ROOT/server/forms"
cfg() { node -p "require('$ROOT/anima.config.json').$1"; }

run_php() {
  local ctx="$ROOT/dist/forms-test-context" net="anima-forms-test-$$" base image
  base="$(cfg upstream.serverImage)"
  # A imagem de teste só muda com a base, a tag da API ou o Dockerfile dela.
  image="anima-forms-test:$( { echo "$base $(cfg upstream.api)"; cat "$FORMS/tests/Dockerfile"; } | sha256sum | cut -c1-12)"
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    rm -rf "$ctx" && mkdir -p "$ctx/api"
    git -C "$ROOT/$(cfg paths.api)" archive "$(cfg upstream.api)" | tar -x -C "$ctx/api"
    cp "$FORMS/tests/Dockerfile" "$ctx/"
    docker build -q --build-arg PASSBOLT_IMAGE="$base" -t "$image" "$ctx" >/dev/null
  fi

  docker network create "$net" >/dev/null
  # shellcheck disable=SC2064
  trap "docker rm -f '$net-db' >/dev/null 2>&1; docker network rm '$net' >/dev/null 2>&1 || true" EXIT
  docker run -d --name "$net-db" --network "$net" --memory=1g --tmpfs /var/lib/mysql \
    -e MARIADB_ROOT_PASSWORD=test -e MARIADB_DATABASE=test -e MARIADB_USER=test -e MARIADB_PASSWORD=test \
    mariadb:11.4 >/dev/null
  for _ in $(seq 1 60); do
    docker exec "$net-db" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1 && break; sleep 1
  done

  local plugin=/app/plugins/Anima/Forms mounts=()
  for dir in src templates tests; do mounts+=(-v "$FORMS/$dir:$plugin/$dir:ro"); done
  mounts+=(-v "$FORMS/config/plugins.php:/app/config/plugins.php:ro")
  for file in "$FORMS"/config/Migrations/*.php; do
    mounts+=(-v "$file:/app/config/Migrations/$(basename "$file"):ro")
  done
  docker run --rm --network "$net" --memory=2g "${mounts[@]}" \
    -e DEBUG=true -e SECURITY_SALT=forms-tests-only-0123456789abcdef0123456789abcdef \
    -e DATASOURCES_TEST_HOST="$net-db" -e DATASOURCES_TEST_USERNAME=test \
    -e DATASOURCES_TEST_PASSWORD=test -e DATASOURCES_TEST_DATABASE=test \
    -e DATASOURCES_DEFAULT_HOST="$net-db" -e DATASOURCES_DEFAULT_USERNAME=test \
    -e DATASOURCES_DEFAULT_PASSWORD=test -e DATASOURCES_DEFAULT_DATABASE=test \
    -e PASSBOLT_GPG_SERVER_KEY_PUBLIC=/app/config/gpg/unsecure.key \
    -e PASSBOLT_GPG_SERVER_KEY_PRIVATE=/app/config/gpg/unsecure_private.key \
    -e PASSBOLT_GPG_SERVER_KEY_FINGERPRINT=2FC8945833C51946E937F9FED47B0811573EE67E \
    "$image" vendor/bin/phpunit -c "$plugin/tests/phpunit.xml" --testdox "$@"
}

run_js() {
  mkdir -p "$FORMS/webroot/js/vendor"
  cp "$ROOT/node_modules/openpgp/dist/openpgp.min.mjs" "$FORMS/webroot/js/vendor/openpgp.js"
  docker run --rm --memory=2g --user "$(id -u):$(id -g)" -e TZ=UTC -v "$ROOT:/w:ro" -w /w node:24 \
    node --test --test-reporter=spec "server/forms/tests/js/*.test.mjs"
}

run_e2e() {
  "$ROOT/scripts/build-server.sh" >&2
  local compose=(docker compose -p anima-forms-e2e -f "$ROOT/server/compose.smoke.yml") version
  export ANIMA_VAULT_IMAGE; ANIMA_VAULT_IMAGE="$(cat "$ROOT/dist/image-tag")"
  # shellcheck disable=SC2064
  trap "docker compose -p anima-forms-e2e -f '$ROOT/server/compose.smoke.yml' down -v >/dev/null 2>&1 || true" EXIT
  "${compose[@]}" up -d --quiet-pull >&2
  for _ in $(seq 1 90); do
    [[ "$(curl -fsS http://127.0.0.1:18080/healthcheck/status.json 2>/dev/null)" == *'"body":"OK"'* ]] && break; sleep 2
  done
  local cake=("${compose[@]}" exec -T app su -s /bin/bash www-data -c)
  "${cake[@]}" "/usr/share/php/passbolt/bin/cake passbolt install --no-admin --quiet" >/dev/null 2>&1 || true
  local people="$ROOT/dist/forms-e2e"
  rm -rf "$people" && mkdir -p "$people"
  for person in ada:admin betty:user; do
    "${cake[@]}" "/usr/share/php/passbolt/bin/cake passbolt register_user -u ${person%:*}@example.com -f ${person%:*} -l Teste -r ${person#*:}" \
      > "$people/${person%:*}.txt"
  done
  version="$(node -p "require('$ROOT/node_modules/@playwright/test/package.json').version")"
  # --network host: a página precisa de um contexto seguro (127.0.0.1) para usar a criptografia do navegador.
  docker run --rm --init --ipc=host --memory=3g --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI \
    -v "$ROOT:/w" -w /w "mcr.microsoft.com/playwright:v$version-noble" \
    node node_modules/@playwright/test/cli.js test -c server/forms/tests/e2e "$@"
}

suite="${1:-}"; shift || true
case "$suite" in
  php|js|e2e) "run_$suite" "$@" ;;
  all) "$0" php; "$0" js; "$0" e2e ;;
  *) echo "Uso: scripts/test-forms.sh php|js|e2e|all" >&2; exit 2 ;;
esac
