# Tenebrisona Archivist

[English](README.md) · **Português (Brasil)**

O bot da comunidade do Tenebrisona no Discord. Ele anuncia as versões, cuida dos fóruns e deixa as ferramentas de *Call of Cthulhu* à mão. Usa as bibliotecas do Discord que o app já tem, então não acrescenta nenhuma dependência.

> [!NOTE]
> O bot que toca a trilha da sua mesa em estéreo é outro, e mora dentro do app: **Configurações > Mesa Conectada > Discord**. Este é do servidor da comunidade.

## Comandos

Ele responde em português ou inglês, conforme o idioma de quem chama.

### Para todos

Estes são globais: funcionam no servidor da comunidade, em qualquer outro que tenha o bot, em mensagens privadas e para quem adiciona o bot à própria conta.

| Comando | O que faz |
|---|---|
| `/download` | Links oficiais, e como conferir o arquivo com o `SHA256SUMS.txt` |
| `/manual` | Abre um capítulo do manual do Guardião no site |
| `/diagnose` | Descobre, passo a passo, por que a mesa ficou muda |
| `/voice-recipe` | Uma voz para o Criador de Vozes: um `.json` para importar, os controles e como interpretá-la |
| `/roll` | Rola 1D100 contra uma perícia. Uma falha pode ser forçada uma vez, por quem rolou |
| `/bout` | Rola um surto de loucura e diz como encená-lo com o app |
| `/sanity` | Como soa um valor de Sanidade, e o que uma perda faria |
| `/phobia` e `/mania` | Sorteiam uma, com o som que combina com ela |

As listas de fobias e manias, e os textos dos surtos, são nossos: as tabelas do livro pertencem à Chaosium.

### No servidor da comunidade

Estes só existem no servidor de `DISCORD_GUILD_ID`. Os quatro primeiros são para todos. Os outros exigem o cargo `Maintainer` ou `Tenebrisona Archivist`, ou a permissão Gerenciar Mensagens.

| Comando | O que faz |
|---|---|
| `/pack-check` | O que conferir antes de publicar um pacote ou uma voz |
| `/roles` | Botões para escolher idioma e avisos |
| `/table` | Abre uma mesa no salão do idioma dela, com botões para sentar, sair e encerrar, fila de espera e um tópico para conversar |
| **Denunciar à equipe** | Em qualquer mensagem, em **Apps**: avisa a equipe em particular, em `#server-logs` |
| `/announce` | Aviso oficial: um formulário, uma prévia que só você vê e, então, **Publicar**, **Publicar + Crosspost** ou **Cancelar** |
| `/news` | O mesmo, para devlog, destaque da comunidade, *Call of Cthulhu* ou áudio aberto |
| `/playtest` | Agenda um evento na Arkham Table e convida o servidor. O bot lembra, abre e encerra sozinho |
| `/track` | Liga um tópico dos fóruns a uma issue do GitHub |
| **Criar issue no GitHub** | Em qualquer mensagem, em **Apps**: dá um link para o formulário de defeito já preenchido. Nada é enviado até você enviar o formulário |
| `/health` | Mostra o que impede o bot de trabalhar no servidor, com um botão que conserta o que der |
| **Approve · Sound Alchemist** | Na primeira mensagem de um tópico de `#packs-and-voices`, em **Apps**: confere a licença e o arquivo, dá o cargo a quem criou, marca o tópico e avisa os dois salões |

O Discord só mostra estes comandos a quem pode Gerenciar Mensagens. Se os seus mantenedores não podem, libere-os para o cargo em **Configurações do servidor > Integrações**.

## O que ele faz sozinho

Tudo isto acontece só no servidor de `DISCORD_GUILD_ID`. Em qualquer outro, o bot nunca mexe em cargos, tópicos ou canais.

- **Fóruns:** recebe cada tópico novo com o que ajuda a respondê-lo. Quando o título parece um problema conhecido, um botão mostra o que tentar. Um pedido de ajuda ganha um botão que o marca como resolvido, para quem o abriu e para a equipe.
- **Tópicos sem resposta:** depois de um dia, um pedido de ajuda ou um defeito que ninguém respondeu vai para a equipe em `#server-logs`. Um que teve resposta e ficou 5 dias quieto recebe uma pergunta, e fecha 3 dias depois se ninguém escrever. Um tópico sem resposta nunca é fechado.
- **Do defeito à versão:** em um tópico ligado com `/track`, o bot avisa quando a issue for corrigida. Quando sai a versão com a correção, ele chama quem abriu e marca o tópico como resolvido.
- **Playtests:** uma hora antes, lembra quem escolheu esse aviso. Abre o evento na hora, encerra no fim e pergunta em `#session-tales` como foi a noite.
- **Mesas:** uma hora antes, chama o Guardião e os jogadores. Quando alguém sai, o primeiro da fila ganha o lugar e é avisado. O cartão se encerra 6 horas depois do início.
- **A própria saúde:** a cada 5 minutos, confere as suas permissões, os cargos e as tags, e avisa em `#server-logs` quando algo quebra e quando volta.
- **GitHub e site:** a cada 15 minutos, procura versões, merges e issues que pedem ajuda, e avisa em `#github-feed`. Uma `good first issue` também vai para `#open-source-dev`, e um pacote ou voz nova ganha um tópico em `#packs-and-voices`.
- **Arquivo Selado** (`--with-reactions`): uma mensagem com cinco 🕯️ em `#session-tales` ou `#soundcraft-and-scenes` é guardada em `#sealed-archive`, ou em `#keepers-lounge` se aquele canal não existir.
- **Chegadas** (`--with-members`): dá `Keeper` às pessoas e `Automaton` aos bots, e anota em `#server-logs`. Com 8 chegadas em 5 minutos, avisa a equipe, com um botão que pausa os convites por 1 hora. O botão exige Gerenciar Servidor.

Na primeira vez que olha o GitHub, ele só anota o que já existe. Nada antigo é publicado.

### Piloto automático

Com `--autopilot` (`ARCHIVIST_AUTOPILOT=1`), o bot também cuida do servidor:

- **Consertos:** abre para si os canais onde trabalha, e cria os cargos que as pessoas escolhem e as tags dos fóruns quando faltam. Ele nunca muda o que outra pessoa ou cargo pode fazer, e nunca apaga nada.
- **Versões:** 20 minutos depois que uma versão sai, confere o anúncio e publica o que o workflow não publicou. Uma versão com mais de 7 dias fica como está.
- **Painel:** uma mensagem fixada em `#welcome-and-rules` com a última versão, os próximos eventos e as mesas com lugar. Ela é editada, então não chama ninguém.
- **A semana:** às segundas, às 15:00 UTC (meio-dia em Brasília), um resumo em cada salão. Uma semana sem novidades não tem mensagem.
- **A cena da semana:** às quintas, às 15:00 UTC (meio-dia em Brasília), um lugar e uma regra em `#soundcraft-and-scenes`, para quem quiser montar uma cena. São 91 até uma se repetir.
- **AutoMod:** liga duas regras do Discord, contra spam e contra mais de 6 menções em uma mensagem, com aviso em `#server-logs`. O Discord as aplica mesmo com o bot desligado. Se o servidor já tem uma regra do mesmo tipo, o bot não mexe nela.
- Ele também liga o `--post-roles-panel` e o `--ensure-channels`.

## Configurar e rodar

1. No [Discord Developer Portal](https://discord.com/developers/applications), abra a aplicação. Em **Bot**, escolha **Reset Token** e copie o token. Ele nunca vai para o Git.
2. Convide o bot, com o id da sua aplicação no lugar de `SEU_APP_ID`:
   `https://discord.com/oauth2/authorize?client_id=SEU_APP_ID&permissions=2269727276788800&scope=bot%20applications.commands`
   Para o `--ensure-channels`, use `permissions=2269795996265552`, que acrescenta Gerenciar Canais e tópicos privados.
   Para o piloto automático, use `permissions=2269795996396656`, que também acrescenta Gerenciar Servidor, para o AutoMod, e Mencionar Todos. O Discord pede esta última para chamar um cargo fechado a menções: o bot só chama o cargo do aviso, e nunca `@everyone`.
   Se o bot já está no servidor, abra o link de novo: as permissões são atualizadas, e nada se perde.
3. No portal, em **Installation**, deixe **User Install** e **Guild Install** ligados. Sem os dois, o Discord recusa os comandos globais.
4. Em **Configurações do servidor > Cargos**, deixe o cargo do bot acima dos que ele entrega: `Keeper`, `Automaton`, `Sound Alchemist`, idiomas e avisos.
5. Na raiz do projeto, depois de um `npm ci`:

```powershell
$env:DISCORD_BOT_TOKEN = "seu_token"
$env:DISCORD_GUILD_ID = "id_do_servidor"
npm run archivist
```

O bot funciona enquanto essa janela estiver aberta. Para deixá-lo ligado dia e noite, veja [Rodar dia e noite](#rodar-dia-e-noite). Rode uma cópia por vez, ou os avisos saem em dobro.

### Opções

Coloque-as depois de `--`, como em `npm run archivist -- --with-members`. Na nuvem, use a variável com o valor `1`. Se as duas existirem, vale a opção.

| Opção | Variável | O que faz |
|---|---|---|
| `--post-roles-panel` | `ARCHIVIST_POST_ROLES_PANEL` | Publica e fixa os botões de cargos em `#welcome-and-rules`. Só é preciso uma vez |
| `--with-members` | `ARCHIVIST_MEMBERS_INTENT` | Liga as chegadas. Exige **Server Members Intent** no portal, em **Bot** |
| `--with-reactions` | `ARCHIVIST_REACTIONS_INTENT` | Liga o Arquivo Selado |
| `--ensure-channels` | `ARCHIVIST_ENSURE_CHANNELS` | Cria o `#sealed-archive` na categoria `🏛️ THE VOID ARCHIVES`, com as permissões dela e só para leitura, se o canal não existir |
| `--autopilot` | `ARCHIVIST_AUTOPILOT` | Liga o [piloto automático](#piloto-automático) |
| `--no-github` | `ARCHIVIST_NO_GITHUB` | Desliga os avisos do GitHub e do site |
| `--poll-minutes=30` | `ARCHIVIST_POLL_MINUTES=30` | Muda o intervalo entre as consultas ao GitHub. O mínimo é 10 |

### Variáveis

| Variável | Para que serve |
|---|---|
| `DISCORD_BOT_TOKEN` | Obrigatória |
| `DISCORD_GUILD_ID` | O servidor da comunidade. Sem ela, só os comandos globais funcionam, e tudo o que é da comunidade fica desligado |
| `GITHUB_TOKEN` | Opcional. Sem ela, o GitHub aceita 60 pedidos por hora, o bastante para o intervalo padrão |
| `ARCHIVIST_STATE_PATH` | Onde guardar o que já foi publicado. O padrão é `.cache/archivist-state.json` |

## Rodar dia e noite

O bot mantém uma conexão aberta com o Discord e não abre nenhuma porta. Ele precisa de uma máquina sempre ligada, de um disco para a memória e de **uma cópia só** rodando. Não use um plano de hospedagem de sites que hiberna sem visitas (um Web Service HTTP gratuito, por exemplo): ele dormiria, e o bot sairia do ar.

O `Dockerfile.archivist`, na raiz do projeto, tem só o que o bot precisa. A memória fica em `/data` e, ao parar, ele grava o que está pendente antes de sair.

Ponha o token no painel do serviço, ou em um arquivo fora do projeto que só você possa ler. As variáveis abaixo vão no mesmo lugar:

```text
DISCORD_BOT_TOKEN=seu_token
DISCORD_GUILD_ID=id_do_servidor
ARCHIVIST_MEMBERS_INTENT=1
ARCHIVIST_REACTIONS_INTENT=1
ARCHIVIST_AUTOPILOT=1
```

### Docker

Em qualquer máquina com Docker, com as variáveis em `archivist.env`, na pasta acima do projeto:

```powershell
docker build -f Dockerfile.archivist -t tenebrisona-archivist .
docker run -d --name archivist --restart unless-stopped --env-file ../archivist.env -v archivist-data:/data tenebrisona-archivist
docker logs -f archivist
```

Para atualizar, monte de novo, rode `docker rm -f archivist` e repita o segundo comando. A memória continua no volume.

### Railway

1. Crie um serviço a partir do repositório, e acrescente um volume em `/data`.
2. Em **Variables**, ponha as de cima, `RAILWAY_DOCKERFILE_PATH=Dockerfile.archivist` e `RAILWAY_RUN_UID=0`. O Railway monta o volume como root, e sem a última o bot não consegue gravar.
3. Deixe uma réplica, **Serverless** desligado e nenhum domínio público.

### Fly.io

Crie o `fly.toml` fora do Git, sem `http_service`, para que nada ponha a máquina para dormir:

```toml
app = "nome-do-seu-app"
primary_region = "gru"

[build]
  dockerfile = "Dockerfile.archivist"

[mounts]
  source = "archivist_data"
  destination = "/data"
```

Depois, crie o app e o volume, defina as variáveis com `fly secrets set` e rode `fly deploy --ha=false`, que mantém uma máquina só.

### Um servidor com systemd

Com o Node 24, o projeto em `/opt/tenebrisona-app`, um `npm ci --omit=dev` feito ali e um usuário chamado `archivist`, crie `/etc/systemd/system/archivist.service`:

```ini
[Unit]
Description=Tenebrisona Archivist
Wants=network-online.target
After=network-online.target

[Service]
User=archivist
WorkingDirectory=/opt/tenebrisona-app
EnvironmentFile=/etc/archivist.env
Environment=NODE_ENV=production ARCHIVIST_STATE_PATH=/var/lib/archivist/archivist-state.json
StateDirectory=archivist
ExecStart=/usr/bin/node integrations/discord-archivist/index.mjs
Restart=always
RestartSec=30

[Install]
WantedBy=multi-user.target
```

Proteja as variáveis com `chmod 600 /etc/archivist.env`, ligue com `systemctl enable --now archivist` e leia as mensagens com `journalctl -u archivist -f`.

## Anunciar uma versão

O workflow de release faz isso sozinho, como em [DevOps](../../docs/devops.pt-BR.md#aviso-no-discord). À mão, com `DISCORD_BOT_TOKEN` e `DISCORD_GUILD_ID` definidas:

```powershell
npm run archivist:announce -- --tag v0.1.0 --dry-run
npm run archivist:announce -- --tag v0.1.0
```

O primeiro comando só mostra o que seria enviado. O segundo publica as notas dos dois changelogs em `#changelog` e um convite em `#announcements`, e manda os dois para os servidores que seguem esses canais. Rodar de novo não repete o que já está lá.

## Limites

- Canais e cargos são achados pelo nome. Renomear um no Discord desliga o que depende dele, e o bot avisa em `#server-logs` e no `/health`.
- Com a **Message Content Intent** ligada no portal, em **Bot**, o Arquivo Selado mostra um trecho de até 600 caracteres. Sem ela, o Discord entrega a mensagem vazia, e o bot mostra só o autor e o link.
- O bot não guarda texto de mensagens nem nome de pessoas. Dos tópicos que acompanha, guarda o id e as datas; da semana, os links; de uma mesa aberta, o que está no cartão e os ids de quem senta nela, até encerrar; de uma denúncia, o id da mensagem e o de quem a fez, para não repeti-la.
- As denúncias só funcionam enquanto o `#server-logs` estiver fechado para quem não é da equipe.
- O que já foi publicado fica no arquivo de `ARCHIVIST_STATE_PATH`. Sem esse arquivo, o bot recomeça a partir de agora.
- Os testes usam um Discord falso. Veja no [status](../../docs/status.pt-BR.md) o que foi conferido no de verdade.

## Onde está cada coisa

- `index.mjs`: o bot que fica conectado.
- `cli.mjs`: o aviso de release, sem conexão que fique aberta.
- `lib/commands.mjs`: quais comandos são globais, e quais são só da comunidade.
- `lib/bot.mjs`: quem responde a cada evento.
- `lib/rounds.mjs`: o que é feito a cada 5 minutos. `lib/health.mjs`, `care.mjs`, `bridge.mjs`, `almanac.mjs`, `tables.mjs`, `ritual.mjs` e `wards.mjs` são as partes.
- `lib/`: um arquivo por assunto, com os testes ao lado. Rode-os com `npx vitest run integrations/discord-archivist`.

As vozes, os seus limites e as regras de Sanidade vêm do código do próprio app, em `src/`.
