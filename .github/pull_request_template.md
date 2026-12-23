## O que muda e por quê



## Invariantes (marque o que se aplica; detalhes no `CLAUDE.md`)

- [ ] Só o `AudioEngine` cria `AudioContext`; o áudio local passa por um barramento
- [ ] Regras do jogo e transições de estado ficam em `src/state/`
- [ ] Canal IPC novo tem tipo, preload e handler no mesmo commit, e o handler valida os dados
- [ ] Disco, SQLite e processos externos só em `electron/`
- [ ] Arquivos de áudio originais não são alterados; nenhum segredo, banco, áudio ou PDF no commit

## Checagens

- [ ] `npm run typecheck`, `lint`, `test` e `build`
- [ ] `npm run e2e` (diga em qual sistema)
- [ ] `docs/status.md` atualizado, se o bloco de trabalho terminou

## Só para mudanças de interface

- [ ] Capturas em 800x600 e 1280x720
- [ ] Detector de interface rodado em `src/`
- [ ] Teste manual no Windows (diga o que foi conferido)

## O que não foi verificado

