# Tenebrisona Archivist

[English](README.md) · **Português (Brasil)**

O bot da comunidade do Tenebrisona no Discord. Ele anuncia as versões, cuida dos fóruns e deixa as ferramentas de *Call of Cthulhu* à mão. Usa as bibliotecas do Discord que o app já tem, então não acrescenta nenhuma dependência.

> [!NOTE]
> O bot que toca a trilha da sua mesa em estéreo é outro, e mora dentro do app: **Configurações > Discord**. Este é do servidor da comunidade.

## Comandos

Ele responde em português ou inglês, conforme o idioma de quem chama.

### Para todos

| Comando | O que faz |
|---|---|
| `/download` | Links oficiais, e como conferir o arquivo com o `SHA256SUMS.txt` |
| `/manual` | Abre um capítulo do manual do Guardião no site |
| `/diagnose` | Descobre, passo a passo, por que a mesa ficou muda |
| `/voice-recipe` | Uma voz para o Criador de Vozes: um `.json` para importar, os controles e como interpretá-la |
| `/pack-check` | O que conferir antes de publicar um pacote ou uma voz |
| `/roles` | Botões para escolher idioma e avisos |
| `/roll` | Rola 1D100 contra uma perícia. Uma falha pode ser forçada uma vez, por quem rolou |
| `/bout` | Rola um surto de loucura e diz como encená-lo com o app |
| `/sanity` | Como soa um valor de Sanidade, e o que uma perda faria |
| `/phobia` e `/mania` | Sorteiam uma, com o som que combina com ela |

As listas de fobias e manias, e os textos dos surtos, são nossos: as tabelas do livro pertencem à Chaosium.

### Para a equipe

Exigem o cargo `Maintainer` ou `Tenebrisona Archivist`, ou a permissão Gerenciar Mensagens.

| Comando | O que faz |
|---|---|
| `/announce` | Aviso oficial: um formulário, uma prévia que só você vê e, então, **Publicar**, **Publicar + Crosspost** ou **Cancelar** |
| `/news` | O mesmo, para devlog, destaque da comunidade, *Call of Cthulhu* ou áudio aberto |
| `/playtest` | Agenda um evento na Arkham Table e convida o servidor |
| **Approve · Sound Alchemist** | Na primeira mensagem de um tópico de `#packs-and-voices`, em **Apps**: confere a licença e o arquivo, dá o cargo a quem criou, marca o tópico e avisa os dois salões |

O Discord só mostra estes comandos a quem pode Gerenciar Mensagens. Se os seus mantenedores não podem, libere-os para o cargo em **Configurações do servidor > Integrações**.

## O que ele faz sozinho

- **Fóruns:** recebe cada tópico novo com o que ajuda a respondê-lo. Um pedido de ajuda ganha um botão que o marca como resolvido, para quem o abriu e para a equipe.
- **GitHub e site:** a cada 15 minutos, procura versões, merges e issues que pedem ajuda, e avisa em `#github-feed`. Uma `good first issue` também vai para `#open-source-dev`, e um pacote ou voz nova ganha um tópico em `#packs-and-voices`.
- **Arquivo Selado** (`--with-reactions`): uma mensagem com cinco 🕯️ em `#session-tales` ou `#soundcraft-and-scenes` é guardada em `#sealed-archive`, ou em `#keepers-lounge` se aquele canal não existir.
- **Chegadas** (`--with-members`): dá `Keeper` às pessoas e `Automaton` aos bots, e anota em `#server-logs`.

Na primeira vez que olha o GitHub, ele só anota o que já existe. Nada antigo é publicado.

## Configurar e rodar

1. No [Discord Developer Portal](https://discord.com/developers/applications), abra a aplicação. Em **Bot**, escolha **Reset Token** e copie o token. Ele nunca vai para o Git.
2. Convide o bot, com o id da sua aplicação no lugar de `SEU_APP_ID`:
   `https://discord.com/oauth2/authorize?client_id=SEU_APP_ID&permissions=2269692917050432&scope=bot%20applications.commands`
3. Em **Configurações do servidor > Cargos**, deixe o cargo do bot acima dos que ele entrega: `Keeper`, `Automaton`, `Sound Alchemist`, idiomas e avisos.
4. Na raiz do projeto, depois de um `npm ci`:

```powershell
$env:DISCORD_BOT_TOKEN = "seu_token"
npm run archivist
```

O bot funciona enquanto essa janela estiver aberta. Rode uma cópia por vez, ou os avisos saem em dobro.

### Opções

Coloque-as depois de `--`, como em `npm run archivist -- --with-members`.

| Opção | O que faz |
|---|---|
| `--post-roles-panel` | Publica e fixa os botões de cargos em `#welcome-and-rules`. Só é preciso uma vez |
| `--with-members` | Liga as chegadas. Exige **Server Members Intent** no portal, em **Bot** |
| `--with-reactions` | Liga o Arquivo Selado |
| `--no-github` | Desliga os avisos do GitHub e do site |
| `--poll-minutes=30` | Muda o intervalo entre as consultas ao GitHub. O mínimo é 10 |

### Variáveis

| Variável | Para que serve |
|---|---|
| `DISCORD_BOT_TOKEN` | Obrigatória |
| `DISCORD_GUILD_ID` | Limita a preparação a um servidor. Sem ela, o bot prepara todos em que está, e manda os avisos do GitHub para o primeiro |
| `GITHUB_TOKEN` | Opcional. Sem ela, o GitHub aceita 60 pedidos por hora, o bastante para o intervalo padrão |

## Anunciar uma versão

O workflow de release faz isso sozinho, como em [DevOps](../../docs/devops.pt-BR.md#aviso-no-discord). À mão, com `DISCORD_BOT_TOKEN` e `DISCORD_GUILD_ID` definidas:

```powershell
npm run archivist:announce -- --tag v0.1.0 --dry-run
npm run archivist:announce -- --tag v0.1.0
```

O primeiro comando só mostra o que seria enviado. O segundo publica as notas dos dois changelogs em `#changelog` e um convite em `#announcements`, e manda os dois para os servidores que seguem esses canais. Rodar de novo não repete o que já está lá.

## Limites

- Canais e cargos são achados pelo nome. Renomear um no Discord desliga o que depende dele, e o bot avisa no terminal.
- Sem a **Message Content Intent**, o Arquivo Selado mostra só o autor e o link, sem trecho.
- O que já foi publicado fica em `.cache/archivist-state.json`. Sem esse arquivo, o bot recomeça a partir de agora.
- Os testes usam um Discord falso. Veja no [status](../../docs/status.pt-BR.md) o que foi conferido no de verdade.

## Onde está cada coisa

- `index.mjs`: o bot que fica conectado.
- `cli.mjs`: o aviso de release, sem conexão que fique aberta.
- `lib/bot.mjs`: os comandos, e quem responde a cada evento.
- `lib/`: um arquivo por assunto, com os testes ao lado. Rode-os com `npx vitest run integrations/discord-archivist`.

As vozes, os seus limites e as regras de Sanidade vêm do código do próprio app, em `src/`.
