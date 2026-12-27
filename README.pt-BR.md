<div align="center">

<img src="docs/assets/logo.png" alt="" width="128">

# Tenebrisona

**Mesa de som, música adaptativa e estúdio de voz para *Call of Cthulhu* 7ª Edição. Livre, gratuito e de código aberto.**

### [tenebrisona.com](https://tenebrisona.com)

[![CI](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml)
[![Security](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml)
[![Última versão](https://img.shields.io/github/v/release/Tenebrisona/tenebrisona-app?label=vers%C3%A3o)](https://github.com/Tenebrisona/tenebrisona-app/releases)
[![Licença: Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue)](LICENSE)
![Plataforma: Windows 11, Linux experimental](https://img.shields.io/badge/plataforma-Windows%2011%20%7C%20Linux%20(experimental)-555)

[English](README.md) · **Português (Brasil)**

[Baixar](#download-grátis) · [Funcionalidades](#funcionalidades) · [Rodar do código](#rodar-do-código-fonte) · [Contribuir](#como-contribuir)

</div>

O Guardião narra; o app cuida de trilhas, efeitos e tensão. O Tenebrisona conhece as regras de Sanidade do jogo: quando um investigador quebra, a música quebra junto. Tudo roda no seu computador, sem conta, em português e inglês.

## Funcionalidades

**As regras mudam o som**

- **Sanidade do Grupo:** conforme a mesa enlouquece, a música desafina, ecoa, falha e afunda, em tempo real.
- **Os 10 surtos da Tabela VII:** cada um tem os seus sons e a sua deformação da trilha, até o Guardião encerrar.
- **Mythos Meter e Vácuo:** três níveis de tensão, e uma tecla para derrubar tudo a quase silêncio.
- **Forçar a Rolagem:** segure para subir o suspense, solte para o alívio ou o desastre.
- **Maestro de Perseguição:** uma trilha que acelera e se aproxima conforme a distância, em quatro terrenos.

**Uma mesa de som para um Guardião ocupado**

- **Cenas Contínuas com stems:** camadas que seguem o Mythos Meter, e músicas que trocam no compasso, com crossfade harmônico.
- **Modulador de voz ao vivo com roteamento duplo:** fale como um Profundo ou por um rádio de 1920, com a mesa e o fone do Guardião em aparelhos diferentes.
- **Fones privados na rede local:** o jogador lê um QR Code, e só ele ouve os sussurros e surtos do seu investigador.
- **Transmissão no Discord:** um bot seu toca a sessão em um canal de voz.
- **Ponte com o Foundry VTT:** Sanidade, rolagens forçadas, combate e cenas do sistema CoC7 chegam ao app. Veja o [guia do módulo](integrations/foundry-tenebrisona/README.md).

Os arquivos de áudio originais nunca são alterados: corte, volume, BPM e tom são só metadados. O que já foi conferido, e o que ainda precisa de uma mesa real, está em [docs/status.md](docs/status.md). A integração com o Spotify está planejada e ainda não existe.

## Download grátis

O Tenebrisona é gratuito e não tem versão paga. Baixe em **[tenebrisona.com](https://tenebrisona.com)** ou em **[GitHub Releases](https://github.com/Tenebrisona/tenebrisona-app/releases)**. Se a página de releases ainda estiver vazia, a primeira versão pública não saiu: [rode do código-fonte](#rodar-do-código-fonte).

> [!NOTE]
> **Windows SmartScreen:** o instalador não tem certificado de assinatura, que é pago, e o Windows pode avisar que o editor é desconhecido. Baixe só dos endereços acima, compare o arquivo com o `SHA256SUMS.txt` da release e escolha **Mais informações > Executar assim mesmo**.

Os pacotes gerados pelo GitHub usam sons sintetizados, porque a licença de algumas gravações não permite colocá-las no repositório. O AppImage para Linux não foi testado à mão, e não há pacote oficial para macOS.

## Rodar do código-fonte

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

## Como contribuir

Guardiões, jogadores, tradutores, sound designers e programadores são bem-vindos.

- Comece pelo [CONTRIBUTING.md](CONTRIBUTING.md#português) e pelo [Código de Conduta](CODE_OF_CONDUCT.md).
- Tire dúvidas e traga ideias nas [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- Avise de problemas nas [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues), e de vulnerabilidades [em particular](.github/SECURITY.md).

## Licença e aviso legal

O código está sob a [Apache License 2.0](LICENSE). Fontes, ícones e sons de terceiros mantêm as próprias licenças, listadas no app em Configurações > Créditos.

O Tenebrisona é um software livre e gratuito, feito por fãs para a comunidade. Não é publicado, endossado nem afiliado à Chaosium Inc. *Call of Cthulhu* é marca registrada da Chaosium Inc. O app não inclui o texto dos livros e não os substitui.
