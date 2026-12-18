#!/usr/bin/env bash
# [anima] Backup diário do Ânima Vault (cron em anima_vps02). Mesmo formato do backup do Passbolt em anima_vps01.
# Copiado para /srv/stacks/anima-vault/backup.sh (chmod 700).
set -euo pipefail
STACK=/srv/stacks/anima-vault
DATA=/srv/appdata/anima-vault
DEST=/srv/backups/anima-vault
KEEP_DAYS=14
OUT="$DEST/$(date +%Y-%m-%d_%H%M)"

umask 077
mkdir -p "$OUT"
cd "$STACK"
# 1. Banco
docker compose exec -T db sh -c 'mariadb-dump -u root -p"$MARIADB_ROOT_PASSWORD" --single-transaction passbolt' \
  | gzip > "$OUT/passbolt-db.sql.gz"
# 2. Chaves do servidor (GPG, JWT) e configuração
tar -czf "$OUT/anima-vault-keys.tar.gz" -C "$DATA" gpg jwt -C "$STACK" .env compose.yml
# 3. Retenção
find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
echo "$(date '+%F %T') Backup OK: $OUT"
