<!-- English or Portuguese. Guide: CONTRIBUTING.md
     Português ou inglês. Guia: CONTRIBUTING.pt-BR.md -->

## What changes and why / O que muda e por quê



## Rules / Regras

- [ ] Only `AudioEngine` creates an `AudioContext`; local audio goes through a bus / Só o `AudioEngine` cria `AudioContext`; o áudio local passa por um barramento
- [ ] Game rules and state transitions stay in `src/state/` / Regras do jogo e transições de estado ficam em `src/state/`
- [ ] A new IPC channel has type, preload and handler in the same commit, and the handler validates the data / Canal IPC novo tem tipo, preload e handler no mesmo commit, e o handler valida os dados
- [ ] Disk, SQLite and external processes only in `electron/` / Disco, SQLite e processos externos só em `electron/`
- [ ] Visible texts and documents in English and `pt-BR` / Textos visíveis e documentos em inglês e `pt-BR`
- [ ] Original audio unchanged; no secret, database, PDF or material without a compatible license / Áudio original intacto; nenhum segredo, banco, PDF ou material sem licença compatível

## Checks / Checagens

- [ ] `npm run typecheck`, `lint`, `test`, `build`
- [ ] `npm run e2e` (say on which system / diga em qual sistema)
- [ ] `docs/status.md` and `docs/status.pt-BR.md` updated, if a block of work ended / atualizados, se o bloco de trabalho terminou

## Interface changes only / Só para mudanças de interface

- [ ] Captures at 800x600 and 1280x720 / Capturas em 800x600 e 1280x720
- [ ] Interface detector run on `src/` / Detector de interface rodado em `src/`
- [ ] Manual test on Windows (say what was checked) / Teste manual no Windows (diga o que foi conferido)

## Not checked / O que não foi verificado

