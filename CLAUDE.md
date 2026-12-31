# Tenebrisona

App desktop de sonoplastia para sessões de *Call of Cthulhu*: Electron, React 19, TypeScript, Web Audio API, Zustand e SQLite (`better-sqlite3`). O ambiente principal é o Windows 11 nativo. Responda e documente em português; código e commits em inglês.

## Onde está o quê

- `PRODUCT.pt-BR.md` e `DESIGN.pt-BR.md`: para quem é o app e o contrato visual. Leia antes de mexer em telas.
- `docs/status.pt-BR.md`: o que funciona, o que está quebrado e a próxima tarefa. **Leia antes de começar.**
- `docs/README.pt-BR.md`: índice de toda a documentação.
- `docs/guide/`: tutoriais de uso, com imagens de `docs/assets/screens/`.
- `docs/development.pt-BR.md`: ambiente, comandos e problemas comuns.
- `docs/product/`: requisitos dos módulos 1.1 a 2.6, regras do jogo e decisões de comportamento (`app-decisions`).
- `docs/adr/`: decisões de arquitetura e seus motivos.
- `docs/archive/`: originais. Não edite e não use como referência atual.

```text
electron/
  main/         janela, ciclo de vida e handlers IPC (main/ipc/)
  preload/      implementa o contrato TenebrisonaAPI
  services/     SQLite (services/db/), yt-dlp
src/
  audio/        AudioEngine, barramentos e efeitos
  state/        estado do jogo e stores compartilhados
  features/     um diretório por módulo do produto
  shared/       types/, ui/, assets/
```

## Comandos

```text
npm run dev                  Vite (porta 6767) e Electron juntos
npm run typecheck            tipos do renderer, do Vite e do Electron
npm run lint                 ESLint
npm run test                 Vitest, uma execução
npm run e2e                  abre o app real por CDP (e2e/), com dados temporários, várias suítes ao mesmo tempo
npm run e2e -- home voice    só essas suítes; --jobs=N, --serial, --fail-fast, --retries=N, --list
node e2e/screens.mjs <pasta> captura todas as telas do app
node e2e/docs-screens.mjs <idioma>  refaz as imagens dos tutoriais (pt-BR ou en-US)
npm run build                tipos e bundle do renderer
npm run transpile:electron   compila electron/ para dist-electron/
npm run dist:win             instalador para Windows
```

Rode um teste só com `npx vitest run caminho/do/arquivo.test.ts`, e uma suíte E2E só com `node --test e2e/undo.e2e.mjs` (antes, `npm run transpile:electron`).

Antes de cada commit de código, rode `typecheck`, `lint`, `test` e `build`. O `build` sozinho não checa os tipos de `electron/`.

## Invariantes

1. **Um só `AudioContext`.** Apenas `src/audio/AudioEngine.ts` o cria. O áudio local passa por `ambientBus`, `sfxBus`, `voiceBus` ou `madnessBus`.
2. **Regras do jogo ficam em `src/state/`.** Componentes não comparam valores de sanidade, nível do Mythos ou surtos.
3. **Spotify e áudio local nunca tocam juntos.** É exigência da política do Spotify (ADR 0003).
4. **Disco, SQLite e processos externos só em `electron/`.** O renderer usa `window.api`.
5. **O IPC tem um contrato.** Um canal novo exige, no mesmo commit: tipo em `src/shared/types/ipc.ts`, implementação no preload e handler em `electron/main/ipc/`.
6. **Dados do renderer não são confiáveis.** Valide no handler. Nunca monte SQL com chaves recebidas.
7. **Arquivos de áudio originais nunca são alterados.** Corte, volume, BPM e tom são metadados.
8. **Tokens ficam no processo principal.** Nada de segredos no renderer ou no Git.

## Convenções

- Uma feature pode importar de `audio/`, `state/` e `shared/`. Entre features, evite; as exceções atuais são `useSessionLog`, a investigação aberta (`investigations/investigation.store.ts`) e `psychological`, que usa peças de `native-sounds`; `session` monta as telas das outras.
- `shared/` não importa de nenhuma outra pasta de `src/`.
- Todo documento tem duas versões: `X.md` em inglês e `X.pt-BR.md` em português, com o seletor de idioma no topo. Mude as duas no mesmo commit; `npm run test` confere os pares e os links. Ficam só em português `CLAUDE.md`, `.claude/` e `docs/archive/`.
- Texto visível sai de `src/shared/i18n/` (`t`, `tn`), nos dois idiomas, e o componente chama `useLocale()`. Em constante ou store, guarde a chave, não o texto.
- Em `electron/`, imports relativos terminam em `.js` (ESM com `nodenext`), e `__dirname` não existe. O preload é CommonJS (`.cts`).
- Tipos usados pelos dois lados ficam em `src/shared/types/` e também importam com `.js`.
- Não crie pastas ou abstrações para código que ainda não existe.
- O nome do arquivo no import deve ter a mesma caixa do disco. O Windows aceita diferenças; o build em Linux não.

## Ambiente

- O terminal pode ser PowerShell. Use comandos `npm` e `git` simples, sem `jq`, `sed` ou sintaxe de Bash nos scripts do projeto.
- O `better-sqlite3` 13 traz binários N-API que servem para o Electron e para o Node. Não precisa de recompilação, e os testes podem abrir um banco `:memory:`.
- O `.npmrc` desliga os scripts de instalação. Sem isso, o npm tenta compilar o `better-sqlite3` e exige Visual Studio, mesmo com o binário pronto no pacote. Se uma dependência nova precisar de script, rode `npm rebuild <pacote> --ignore-scripts=false`.
- O TypeScript fica na linha 6.0 até o `typescript-eslint` aceitar a 7, e `@types/node` acompanha o Node 24 do Electron.
- Os `overrides` do `package.json` trocam dependências vulneráveis ou obsoletas do `electron-builder` 26. Ao atualizá-lo, tente removê-los, rode `npm ci` e `npm audit` e gere o instalador.
- O Electron baixa o próprio binário na primeira execução, não no `npm ci`.
- `.env*`, lockfiles e `.git/` são protegidos por `.claude/hooks/protect-files.mjs`. Peça ao usuário para editar o `.env`.
- `TENEBRISONA_PORT` troca a porta 6767, para rodar duas cópias do projeto ao mesmo tempo.
- O banco fica em `app.getPath('userData')`, fora do repositório.

## Git

- Conventional Commits: `feat`, `fix`, `refactor`, `docs`, `test`, `build`, `chore`. Escopos comuns: `audio`, `state`, `ipc`, `db`, `spotify`, `ui`.
- Um commit, um assunto. Mover arquivos e mudar comportamento são commits separados.
- Trabalhe em branch e abra PR para `main`.
- **O merge publica.** Um PR com `feat` ou `fix` do app traz a versão nova (`npm version minor|patch --no-git-tag-version`) e o texto dela nos dois `CHANGELOG`. Na `main`, uma versão nunca publicada vira release sozinha, depois da primeira. Veja `docs/devops.pt-BR.md`.
- **Regra inviolável de autoria:** Todos os commits e PRs pertencem exclusivamente ao mantenedor configurado no Git local (`git config user.name` / `user.email`). Jamais adicione `Co-Authored-By: Claude`, rodapés de IA ou `--author` customizado. O hook `.claude/hooks/protect-authorship.mjs` bloqueia.
- `Tenebrisona/tenebrisona-app` é um projeto público e open-source (Apache-2.0): tudo o que entra no Git, inclusive no histórico, fica visível para todos. Nunca versione segredos, `.env`, bancos, PDFs de livros nem áudios, fontes ou imagens sem licença compatível.
- O `"private": true` do `package.json` só impede publicar no npm por engano. Não o remova.

## Trabalho em paralelo

- Defina primeiro os contratos em `src/shared/types/`, a API do `AudioEngine` e os eventos da FSM. Depois, `src/audio/`, `src/state/` e `electron/services/` podem avançar em worktrees separados.
- `claude --worktree <nome>` parte da `main` remota. Faça merge do que o worktree precisa antes de criá-lo e rode `npm ci` dentro dele.
- Use `repo-explorer` para procurar, `qa-reviewer` antes de commitar áudio, estado ou IPC, e `design-director` para julgar telas e surtos pelas imagens, lado a lado.
- Ao terminar um bloco de trabalho, atualize `docs/status.pt-BR.md` e `docs/status.md`.
