# Migração: Passbolt (vps_anima02) → Ânima Vault (vps_anima01)

Origem: `passbolt/passbolt:latest-ce` (**5.17.0**), MariaDB 10.11, `passbolt.impulsebpo.com`, stack em `/srv/stacks/passbolt`.
Destino: `ghcr.io/anima-solutions/anima-vault:5.18.0-…` (upgrade 5.17 → 5.18; as migrações rodam na subida), MariaDB 11.4, `vault.animahub.ai`, stack em `/srv/stacks/anima-vault`.

As chaves GPG e JWT do servidor são **as mesmas**: a impressão digital do servidor não muda e os segredos continuam decifráveis.
Cada fase só roda depois de confirmada. Nenhum segredo passa pela máquina local em texto: o `.env` novo é montado na própria VPS.

## Pré-requisitos
- DNS `vault.animahub.ai` → IP da vps_anima01 (A/AAAA), propagado.
- Remetente do e-mail (`MAIL_FROM`) num domínio verificado no Resend.
- Token *classic* só com `read:packages` para a VPS baixar a imagem (`docker login ghcr.io` digitado na própria VPS).
- Digest da imagem (resumo do workflow `build`).

## Fase 1: backup atual (vps_anima02, sem parada)
```bash
ssh vps_anima02 '/srv/stacks/passbolt/backup.sh && ls -la "$(ls -d /srv/backups/passbolt/20* | tail -1)"'
ssh vps_anima02 'D=$(ls -d /srv/backups/passbolt/20* | tail -1); gzip -t $D/passbolt-db.sql.gz && tar -tzf $D/passbolt-keys.tar.gz'
```

## Fase 2: corte (vps_anima02, **início da parada**)
```bash
ssh vps_anima02 'docker stop passbolt && /srv/stacks/passbolt/backup.sh'   # banco congelado; o db continua de pé para o dump
ssh vps_anima01 'install -d -m 700 /root/anima-vault-migracao'
scp -3 "vps_anima02:$(ssh vps_anima02 'ls -d /srv/backups/passbolt/20* | tail -1')/*" vps_anima01:/root/anima-vault-migracao/
ssh vps_anima01 'cd /root/anima-vault-migracao && sha256sum * ' ; ssh vps_anima02 'cd "$(ls -d /srv/backups/passbolt/20* | tail -1)" && sha256sum *'
```
Volta atrás nesta fase: `ssh vps_anima02 'docker start passbolt'`.

## Fase 3: destino (vps_anima01)
```bash
# 3.1 Pastas, compose e backup
ssh vps_anima01 'install -d -m 755 /srv/stacks/anima-vault /srv/appdata/anima-vault && install -d -m 700 /srv/backups/anima-vault'
scp deploy/compose.yml vps_anima01:/srv/stacks/anima-vault/compose.yml
scp deploy/backup.sh   vps_anima01:/srv/stacks/anima-vault/backup.sh

# 3.2 Chaves do servidor (preserva dono e permissões) e .env novo, montado na VPS
ssh vps_anima01 'set -e; M=/root/anima-vault-migracao; cd $M
  tar -xzpf passbolt-keys.tar.gz --numeric-owner -C $M
  cp -a $M/gpg $M/jwt /srv/appdata/anima-vault/
  set -a; . $M/.env; set +a
  umask 077; cat > /srv/stacks/anima-vault/.env <<EOF
COMPOSE_PROJECT_NAME=anima-vault
DOMAIN=vault.animahub.ai
ANIMA_VAULT_IMAGE=<imagem@digest>
MAIL_FROM=<remetente>
DB_PASS=$(openssl rand -hex 24)
DB_ROOT_PASS=$(openssl rand -hex 24)
RESEND_API_KEY=$RESEND_API_KEY
EOF
  chmod 700 /srv/stacks/anima-vault/backup.sh'

# 3.3 Banco: sobe só o MariaDB e importa o dump
ssh vps_anima01 'cd /srv/stacks/anima-vault && docker compose up -d db && docker compose exec -T db sh -c "until healthcheck.sh --connect --innodb_initialized; do sleep 2; done"
  zcat /root/anima-vault-migracao/passbolt-db.sql.gz | docker compose exec -T db sh -c "mariadb -u passbolt -p\"\$MARIADB_PASSWORD\" passbolt"'

# 3.4 Imagem e aplicação (o login no GHCR é digitado por você: ! ssh -t vps_anima01 docker login ghcr.io)
ssh vps_anima01 'cd /srv/stacks/anima-vault && docker compose pull app && docker compose up -d app'
ssh vps_anima01 'docker exec anima-vault-app su -s /bin/bash -c "bin/cake passbolt healthcheck" www-data'
```
3.5 Nginx Proxy Manager: *Proxy Host* `vault.animahub.ai` → `anima-vault-app:80`, Let's Encrypt, *Force SSL*, *Websockets*.
3.6 Teste de e-mail: `docker exec anima-vault-app su -s /bin/bash -c "bin/cake passbolt send_test_email --recipient=<e-mail>" www-data`.
3.7 Backup diário: `crontab` com `15 3 * * * /srv/stacks/anima-vault/backup.sh >> /srv/backups/anima-vault/backup.log 2>&1`.

## Fase 4: usuários
A extensão fica presa ao domínio, então cada pessoa instala a extensão Ânima Vault e usa **"Recuperar conta"** em `https://vault.animahub.ai`, com o kit de recuperação (chave privada) e a frase-senha de sempre.
Depois que todos migrarem: redirecionar `passbolt.impulsebpo.com` → `vault.animahub.ai` no proxy da vps_anima02 e desligar a stack antiga (os dados ficam em `/srv/backups/passbolt`).

## Volta atrás
Até a Fase 4, o servidor antigo continua intacto: `ssh vps_anima02 'docker start passbolt'`. O que for criado no Ânima Vault depois do corte não volta para ele.

## A cada versão: código-fonte (AGPL-3.0 §13)
O Ânima Vault é uma versão modificada de um programa AGPL usado pela rede, então todo usuário precisa conseguir baixar o código-fonte completo. O link **"Código-fonte (AGPL)"** do rodapé aponta para uma pasta do Google Drive **restrita ao domínio da Ânima** (leitura).
1. No workflow `build` que gerou a imagem do deploy, baixe o artefato `anima-vault-codigo-fonte` (zip de `scripts/source-bundle.sh`, com o `anima-vault` e os dois forks nos commits do build).
2. Envie o zip para a pasta, **sem apagar os anteriores**: quem usa uma versão antiga ainda tem direito ao código dela.
3. Faça isso **antes** de trocar a imagem em produção.

Distribuição da extensão: como o código só fica disponível para a Ânima, a extensão deve ser publicada como item **privado da organização** (restrito ao domínio do Workspace) na Chrome Web Store. Um item **não listado** pode ser baixado por qualquer pessoa com o link, e aí o código precisaria ser público.
