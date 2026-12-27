<!-- English or Portuguese / Português ou inglês. Guide: CONTRIBUTING.md -->

## What changes and why / O que muda e por quê



## Invariantes / Rules (see `CONTRIBUTING.md`)

- [ ] Só o `AudioEngine` cria `AudioContext`; o áudio local passa por um barramento
- [ ] Regras do jogo e transições de estado ficam em `src/state/`
- [ ] Canal IPC novo tem tipo, preload e handler no mesmo commit, e o handler valida os dados
- [ ] Disco, SQLite e processos externos só em `electron/`
- [ ] Texto visível em `pt-BR` e `en-US`
- [ ] Arquivos de áudio originais não são alterados; nenhum segredo, banco, PDF ou material sem licença compatível no commit

## Checagens / Checks

- [ ] `npm run typecheck`, `lint`, `test` e `build`
- [ ] `npm run e2e` (diga em qual sistema / say on which system)
- [ ] `docs/status.md` atualizado, se o bloco de trabalho terminou

## Só para mudanças de interface / Interface changes only

- [ ] Capturas em 800x600 e 1280x720
- [ ] Detector de interface rodado em `src/`
- [ ] Teste manual no Windows (diga o que foi conferido)

## O que não foi verificado / Not checked

