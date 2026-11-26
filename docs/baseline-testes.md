# Linha de base dos testes do upstream

Critério do fork: **zero falhas** nos testes unitários do upstream, no styleguide e na extensão, depois de aplicar a camada Ânima.

| Data | Repositório | Tag | Passaram | Falharam | Skip | Todo | Tempo |
|---|---|---|---|---|---|---|---|
| 2026-11-26 | passbolt_styleguide | v5.18.2 | 8745 | **0** | 6 | 11 | 127 s |
| 2026-11-26 | passbolt_browser_extension | v5.18.1 | 5092 | **0** | 23 | 2 | 128 s |

## Como rodar (sem travar a máquina)

Rode **um repositório por vez**, num container com limite de memória e CPU e com o Jest em `--runInBand` (o mesmo modo do CI do upstream):

```bash
docker run --rm --memory=4g --cpus=4 -u "$(id -u):$(id -g)" -e HOME=/tmp -e TZ=UTC \
  -v "$PWD":/w -w /w node:24 \
  bash -c 'npm ci --ignore-scripts --no-audit --no-fund && npx jest --no-cache --runInBand --silent ./src'
```

> Lição aprendida (2026-11-26): rodar os dois repositórios em paralelo, sem limite, abriu cerca de 22 workers do Jest, esgotou a RAM do WSL (15 GB) e derrubou a VM. Também gerou **20 falhas falsas** (timeouts e asserções fora de ordem), que desapareceram com `--runInBand`. Uma falha nos testes só conta se for reproduzida nessas condições.
