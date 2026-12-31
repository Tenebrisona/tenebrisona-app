# Desenvolvimento

[English](development.md) · **Português (Brasil)**

Como rodar, mudar e testar o Tenebrisona a partir do código. As regras de um PR estão no [guia de contribuição](../CONTRIBUTING.pt-BR.md).

## Ambiente

O ambiente principal é o Windows 11. Você precisa de:

- [Git](https://git-scm.com)
- [Node.js](https://nodejs.org) 24.15 ou mais recente da linha 24 (confira com `node -v`)

No PowerShell:

```powershell
git clone https://github.com/Tenebrisona/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

O `npm run dev` sobe a interface em `http://localhost:6767` e abre a janela do app. Na primeira execução, o Electron baixa o próprio binário, o que pode levar alguns minutos.

Não é preciso criar `.env`, banco de dados ou conta em nenhum serviço.

O `.npmrc` do projeto usa `ignore-scripts=true`. Mantenha assim: as dependências já trazem binários prontos, e sem isso o npm tentaria compilar o `better-sqlite3` e pediria o Visual Studio.

## Durante o desenvolvimento

- Mudanças em `src/` aparecem na janela sozinhas. Mudanças em `electron/` exigem parar e rodar `npm run dev` de novo.
- Na janela do app, `F12` abre o DevTools e `Ctrl+R` recarrega.
- Fechar a janela não encerra o Vite. Use `Ctrl+C` no terminal.
- Depois de um `git pull` que altere o `package-lock.json`, rode `npm ci` de novo.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app em desenvolvimento |
| `npm run typecheck` | Checa os tipos do renderer e do Electron |
| `npm run lint` | Roda o ESLint |
| `npm run test` | Roda os testes uma vez |
| `npx vitest run caminho/do/arquivo.test.ts` | Roda um teste só |
| `npm run e2e` | Testa o app de verdade, em pastas de dados temporárias, sem som e com várias suítes ao mesmo tempo. Pode ficar com o `npm run dev` aberto |
| `node e2e/screens.mjs <pasta>` | Captura todas as telas em 800x600 e 1280x720, e as principais em 1920x1080. Rode `npm run transpile:electron` antes |
| `node e2e/docs-screens.mjs <idioma>` | Refaz as imagens dos guias em `docs/assets/screens/`, em `pt-BR` ou `en-US`. A demonstração animada usa o FFmpeg |
| `npm run build` | Checa os tipos da interface e gera o bundle em `dist-react/` |
| `npm run transpile:electron` | Compila `electron/` para `dist-electron/` |
| `npm run dist:win` | Gera o instalador e a versão portátil para Windows em `dist/` |

Antes de cada commit de código, rode `typecheck`, `lint`, `test` e `build`.

Há também `dist:linux`, que gera um AppImage, e `dist:mac` (Apple Silicon), ainda não testado.

## Dados locais

O banco `tenebrisona.db` fica em `%APPDATA%\Tenebrisona`. Até a versão 0.0.0, ficava em `%APPDATA%\tenebrisona-app`; na primeira abertura, o app copia tudo de lá. Para fazer backup, feche o app e copie a pasta. Para começar do zero, feche o app e renomeie as duas pastas. Os áudios importados continuam onde estão, a não ser que você ligue a cópia em Configurações.

## Extras

Nada aqui é necessário para usar o que já funciona.

- **Importar de um link:** instale o [yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/Installation) e o [FFmpeg](https://ffmpeg.org/download.html) e deixe os dois no `PATH`.
- **Sons gravados e música do menu:** ficam fora do Git. Veja [resources/audio](../resources/audio/README.pt-BR.md). Sem eles, o app usa o sintetizador e o menu fica mudo.
- **Spotify:** a integração ainda não existe. O plano está no [ADR 0003](adr/0003-spotify-and-local-audio.pt-BR.md).

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `Port 6767 is already in use` | Outra execução ficou aberta. Encerre-a com `Ctrl+C` no terminal dela, ou escolha outra porta: `$env:TENEBRISONA_PORT = 6768` |
| O PowerShell diz que a execução de scripts foi desabilitada | Use `npm.cmd` no lugar de `npm`, ou o Prompt de Comando |
| `npm ci` falha com `node-gyp rebuild` ou `find VS` | Sua cópia não tem o `.npmrc` do projeto. Rode `git pull` e `npm ci` de novo. Não é preciso instalar o Visual Studio |
| `npm ci` avisa `EPERM` ao apagar `node_modules` | Algum programa está usando a pasta. Feche o app, o editor e outros terminais, e rode de novo |
| `'npm-run-all' não é reconhecido` | O `npm ci` não terminou. Resolva o erro dele primeiro |
| O download do Electron falha | Confira a conexão ou o proxy e rode `npm run dev` de novo |
| `dist:win` falha ao criar link simbólico | Ative o Modo de Desenvolvedor do Windows ou use um terminal de administrador |
| O app diz que não conseguiu abrir o banco de dados | Siga a mensagem: Configurações > Sistema & Sobre restaura as cópias de `backups/`. As cópias `tenebrisona.db.vN.bak`, feitas antes de cada atualização do banco, ficam na mesma pasta |
| O app não abre uma segunda janela | É esperado: só uma cópia roda por vez, e a segunda traz a primeira para a frente |
