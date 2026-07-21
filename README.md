# Tenebrisona

App desktop de sonoplastia para sessões de *Call of Cthulhu*. O Guardião narra; o app cuida de trilhas, efeitos, tensão e da reação sonora à sanidade dos investigadores.

Todos os módulos funcionam, menos a integração com o Spotify. Veja em [docs/status.md](docs/status.md) o que já foi conferido e o que falta.

## Começar

O ambiente principal é o Windows 11. Você precisa de:

- [Git](https://git-scm.com)
- [Node.js](https://nodejs.org) 22.22.2 ou mais recente da linha 22, ou 24.15 ou mais recente da linha 24 (confira com `node -v`)

No PowerShell:

```powershell
git clone https://github.com/Jeraross/Tenebrisona.git
cd Tenebrisona
npm ci
npm run dev
```

O `npm run dev` sobe a interface em `http://localhost:6767` e abre a janela do app. Na primeira execução, o Electron baixa o próprio binário, o que pode levar alguns minutos.

Não é preciso criar `.env`, banco de dados ou conta em nenhum serviço.

### Primeiro som

1. Em **Liber Azathoth**, importe um arquivo de áudio (`mp3`, `wav`, `ogg`, `oga`, `opus`, `flac`, `m4a`, `aac` ou `webm`) e escolha o tipo.
2. Em **Investigações**, crie uma investigação e abra-a.
3. Na aba **Sons** do Preparo, toque o som. **Parar tudo** interrompe todos os sons, em qualquer tela.
4. Cadastre os investigadores e passe para o **Ao Vivo**, que reúne o que a sessão pede. Os atalhos de teclado estão em **Configurações**.

Efeitos e vozes podem ter até 10 minutos; músicas e ambientes não têm limite. O app guarda só o caminho do arquivo. Se você mover ou apagar o original, será preciso importá-lo de novo.

### Durante o desenvolvimento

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
| `npm run build` | Checa os tipos da interface e gera o bundle em `dist-react/` |
| `npm run transpile:electron` | Compila `electron/` para `dist-electron/` |
| `npm run dist:win` | Gera o instalador e a versão portátil para Windows em `dist/` |

Antes de cada commit de código, rode `typecheck`, `lint`, `test` e `build`.

Há também `dist:linux`, que gera um AppImage, e `dist:mac` (Apple Silicon), ainda não testado.

## Configuração extra

Nada aqui é necessário para usar o que já funciona.

### Dados locais

O banco `tenebrisona.db` fica em `%APPDATA%\Tenebrisona`. Até a versão 0.0.0, ficava em `%APPDATA%\tenebrisona-app`; na primeira abertura, o app copia tudo de lá. Para fazer backup, feche o app e copie a pasta. Para começar do zero, feche o app e renomeie as duas pastas. Os áudios importados continuam onde estão, a não ser que você ligue a cópia em Configurações.

### Spotify

A integração ainda não existe. O plano está no [ADR 0003](docs/adr/0003-spotify-and-local-audio.md): login com PKCE, sem client secret, e tokens só no processo principal.

### Download de áudio

O serviço de download existe, mas nenhuma tela o usa ainda. Para trabalhar nele, instale o [yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/Installation) e o [FFmpeg](https://ffmpeg.org/download.html) e deixe os dois no `PATH`.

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
| O app diz que não conseguiu abrir o banco de dados | Feche o app e siga a mensagem. As cópias `tenebrisona.db.vN.bak`, feitas antes de cada atualização do banco, ficam na mesma pasta |
| O app não abre uma segunda janela | É esperado: só uma cópia roda por vez, e a segunda traz a primeira para a frente |

## Documentação

- [Visão e roadmap](docs/product/vision-and-roadmap.md)
- [Módulos principais](docs/product/core-modules.md)
- [Mecânicas de Call of Cthulhu](docs/product/cthulhu-mechanics.md)
- [Decisões de arquitetura](docs/adr)

## Licença

Veja [LICENSE](LICENSE). *Call of Cthulhu* é marca da Chaosium Inc.; este projeto não é oficial.
