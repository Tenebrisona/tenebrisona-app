# Handoff: wt/devops-infra

> Registro de uma branch já integrada. O runbook atual é o [devops.md](../devops.pt-BR.md).

Commits, sobre `68d3b74`: `chore` (`.gitattributes`, `.editorconfig`, `.nvmrc`), `build` (`scripts/devops/`), `build` (Docker e devcontainer), `ci` (`.github/`) e `docs`. Runbook em [devops.md](../devops.pt-BR.md); motivos no [ADR 0004](../adr/0004-docker-and-ci.pt-BR.md).

## Patches em arquivos bloqueados

Os patches 1 a 4 foram aplicados na integração. O 5 está pendente, porque muda o lockfile.

1. **`e2e/driver.mjs`, em `spawnApp`** (sem ele, o `e2e-linux` não tem WebGL). Trocar `'--use-fake-device-for-media-stream'],` por:
   ```js
   '--use-fake-device-for-media-stream',
   // Without a GPU, Chromium only draws WebGL in software when told to
   ...(process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : [])],
   ```
2. **`package.json`, em `scripts`:** `"devops:env": "node scripts/devops/verify-env.mjs"`, `"devops:hygiene": "node scripts/devops/check-repo-hygiene.mjs"`, `"devops:validate": "node scripts/devops/validate-devops.mjs"`. O `engines` já está certo.
3. **`.gitignore`, em "Dados locais":** `*.db.*.bak`. As cópias `tenebrisona.db.vN.bak` hoje não são ignoradas.
4. **`docs/status.md`:** citar `docs/devops.md`. Os nomes `check (ubuntu-latest)` e `check (windows-latest)` não mudaram.
5. **Cobertura:** não há provider. Instalar `@vitest/coverage-v8@^5.1.2` (muda o lockfile) e trocar o passo de teste do `ci.yml` por `npm run test -- --coverage`. Veja antes a branch `wt/coverage`, que não analisei.

## Conferido

- `typecheck`, `lint`, `test` e `build` com código 0 no Windows; os mesmos, mais `transpile:electron`, no contêiner Linux.
- Imagens `e2e` e `dist-win` construídas. Pacotes gerados, mas **não abertos**: AppImage, instalador e portátil por Wine.
- E2E em Linux com o patch 1: 76 de 85, código 1. As 9 falhas estão no `devops.md`.
- Scripts de `scripts/devops/` com código 0; a higiene sai com 1 em repositório temporário com casos ruins.
- `.gitattributes` não reescreve nenhum arquivo do índice.

## Pendente

- Nenhum workflow rodou no GitHub. `gh`, `actionlint`, `hadolint` e `yamllint` não estão na máquina.
- O gitleaks nunca varreu o histórico: a primeira execução pode acusar falso positivo.
- `docker compose run` e o devcontainer não foram abertos; as imagens rodaram com `docker run`, com os mesmos limites.
- Ações do dono no GitHub: veja o fim do `devops.md`.

Decisões reversíveis: `build` continua dentro de `check`; CodeQL ficou de fora; `npm audit` bloqueia a partir de `high`.
