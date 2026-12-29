# DevOps: CI, contêineres e release

[English](devops.md) · **Português (Brasil)**

O desenvolvimento diário continua no Windows, com `npm run dev`. Nada aqui é necessário para usar o app. Os motivos estão no [ADR 0004](adr/0004-docker-and-ci.pt-BR.md).

## Diagnóstico local

| Comando | O que faz | Código de saída |
|---|---|---|
| `node scripts/devops/verify-env.mjs` | Confere Node, dependências e ferramentas opcionais. Não mostra variáveis nem segredos | 1 se faltar algo obrigatório |
| `node scripts/devops/check-repo-hygiene.mjs` | Procura `.env`, bancos, certificados, áudio acima de 1 MB e segredos no índice do Git | 1 se achar algo, 2 se o Git falhar |
| `node scripts/devops/validate-devops.mjs` | Valida JSON, YAML, `.gitattributes` e o compose, e lista o que não validou | 1 se houver erro |

## Contêineres

Precisa do Docker ligado. O código é copiado para a imagem; só o resultado volta, em `dist/docker/`. Nenhuma porta é publicada.

```text
docker compose --profile checks run --rm --build checks
docker compose --profile e2e run --rm --build e2e
docker compose --profile build-linux run --rm --build build-linux
docker compose --profile build-win run --rm --build build-win
```

- `checks`: tipos, lint, testes e build no Linux.
- `e2e`: o app real em uma tela virtual, com log e capturas em `dist/docker/e2e`.
- `build-linux` e `build-win`: AppImage e instalador para Windows, este por Wine e sem assinatura. Para distribuir, prefira o do GitHub Actions, gerado no Windows.
- Cada contêiner usa até 2 CPUs e 4 GB. O build da imagem não tem esse limite: não o rode enquanto mede o desempenho do app.
- As imagens base são fixas. Ao mudar o Node, atualize `.nvmrc`, `Dockerfile.ci` e `Dockerfile.archivist` juntos; o `validate-devops.mjs` acusa a diferença.
- O `.devcontainer/` serve para checagens e testes. A janela e o som do app são do Windows.

## E2E em paralelo

`npm run e2e` prepara o app uma vez e roda várias suítes ao mesmo tempo, cada uma com seu Electron, sua porta e sua pasta temporária. O log de cada uma fica em `.cache/e2e-logs/`.

| Medida em 23/12/2026 (i5-9300H, 8 threads, 32 GB) | Tempo |
|---|---|
| Uma por vez, 23 suítes | 1.509 s |
| 4 ao mesmo tempo, 26 suítes (3 novas) | 857 s |

- A suíte `loops` levou 791 s nessa rodada e define o tempo total: mais suítes ao mesmo tempo não ajudam enquanto ela não for dividida.
- O som é gerado em tempo real. Com o processador cheio, `loops` pode acusar buracos de milissegundos que somem quando ela roda sozinha: na rodada acima, dois testes falharam assim e passaram na repetição. Antes de investigar, rode `npm run e2e -- loops`.
- `--retries=1` repete uma suíte que falhou e informa isso no resumo.

## GitHub Actions

| Workflow | Quando | O que faz |
|---|---|---|
| `ci.yml` | PR e `main` | Checagens em Linux e Windows |
| `security.yml` | PR, `main` e segundas-feiras | `npm audit` e busca de segredos no histórico |
| `release-package.yml` | `main`, tag `v*` ou manual | Publica uma release quando a `main` recebe uma versão nova. Na tag, um rascunho. À mão, só os pacotes, por 7 dias |

O job `e2e-linux` saiu do `ci.yml` em 24/12/2026, porque ainda falhava. Os E2E no Linux rodam só à mão, com `docker compose --profile e2e run --rm --build e2e`. Para trazer o job de volta, recupere-o do histórico do arquivo depois de várias execuções verdes no contêiner.

### E2E em Linux

Medido em 23/12/2026 no contêiner, com 2 CPUs, em 16 minutos: 76 de 85 testes passam, com a opção `--enable-unsafe-swiftshader` no `e2e/driver.mjs`. Sem ela não há WebGL, e os testes que não aceitam avisos na página falham. As 9 falhas:

| Arquivo | Testes | O que se viu |
|---|---|---|
| `cockpit` | 5 | Em 800x600, o texto de dois botões passa 1 px da altura. Nos outros, a regra está em um estado diferente do esperado; pode ser efeito da primeira falha |
| `navigation` | 3 | O fundo desenha menos quadros que o mínimo do teste, e um aviso de WebGL perdido sobra para o teste seguinte |
| `database` | 1 | O botão "Investigações" não respondeu em 10 s |

As causas não foram investigadas.

Em 26/12/2026, fora do Docker, num contêiner Ubuntu com 4 CPUs, as 41 suítes passaram. O Electron não abre como root: rode com um usuário comum e `xvfb-run -a npm run e2e`. A saída de som ali é de 44,1 kHz, e `loops` e `long-loops` escrevem os seus arquivos na taxa que o app usa. `waveform` precisa do `ffmpeg`, porque o Electron de Linux não grava AAC. Falta repetir no contêiner do projeto.

## Release

O pull request que muda o que as pessoas usam já traz a versão nova:

1. `npm version minor --no-git-tag-version` para uma novidade, ou `patch` para uma correção. Ele muda o `package.json` e o `package-lock.json`.
2. O texto da versão no topo do `CHANGELOG.md` e do `CHANGELOG.pt-BR.md`, como `## [0.2.0] - 2027-01-31`. Os testes falham sem ele.

Depois do merge, o `release-package.yml` vê que a versão nunca foi publicada, roda as checagens, monta os pacotes, cria a tag e publica a release, com as notas tiradas dos dois arquivos de mudanças. Em seguida, manda o [tenebrisona.com](https://tenebrisona.com) se publicar de novo. Isso usa o segredo `SITE_TOKEN`: um [token fine-grained](https://github.com/settings/personal-access-tokens/new) da organização, só para o `tenebrisona-web`, com **Actions: Read and write**. Sem ele, ou quando ele vence, a release sai do mesmo jeito, e o site depende do agendamento dele, que o GitHub pode atrasar por horas. Sem versão nova, como numa mudança só de documentos, nada é publicado.

Ninguém abre esses instaladores antes de eles serem publicados: siga a lista abaixo antes do merge, com `npm run dist:win`.

### Como o app se atualiza

O app instalado lê o `latest.yml` (Windows) ou o `latest-linux.yml` (AppImage) da última release, baixa o pacote indicado ali e confere o SHA-512, com o [electron-updater](https://www.electron.build/auto-update). O `.blockmap` permite baixar só o que mudou. O workflow publica esses arquivos junto com os pacotes, e para se uma lista apontar para um pacote que não está lá. Não os renomeie nem apague numa release publicada.

Sem certificado de assinatura, a conferência prova que o pacote é o da release, não quem o fez: quem pode publicar neste repositório pode atualizar todas as cópias. Mantenha a verificação em duas etapas nas contas com esse acesso.

### A primeira release

Enquanto não houver uma release publicada, um merge não publica nada. A primeira é feita à mão:

1. Crie e envie a tag: `git tag v0.1.0` e `git push origin v0.1.0`. O workflow monta um rascunho.
2. Baixe o instalador do rascunho, confira o `SHA256SUMS.txt` e siga a lista abaixo.
3. Publique o rascunho à mão no GitHub. Daí em diante, as releases são automáticas.

Sem certificado, o Windows mostra o aviso do SmartScreen. Isso é esperado.

### Aviso no Discord

No fim, o workflow anuncia a versão no servidor da comunidade, com o [Archivist](../integrations/discord-archivist/README.pt-BR.md): as notas em `#changelog` e um convite em `#announcements`. Ele precisa de dois segredos deste repositório:

- `DISCORD_BOT_TOKEN`: o token do bot, do [Discord Developer Portal](https://discord.com/developers/applications).
- `DISCORD_GUILD_ID`: o id do servidor.

Eles são opcionais. Sem eles, ou se o Discord falhar, a release sai do mesmo jeito e a execução mostra um aviso. Para anunciar à mão, defina as duas variáveis e rode `npm run archivist:announce -- --tag v0.2.0`. Ele não repete o que já está lá.

Com o [piloto automático](../integrations/discord-archivist/README.pt-BR.md#piloto-automático) ligado, o bot confere 20 minutos depois e publica o que faltar.

### Música do menu e gravações

Os arquivos ficam no repositório privado [tenebrisona-audio](https://github.com/Tenebrisona/tenebrisona-audio), porque as licenças permitem os sons dentro do app, mas não os arquivos soltos. Ele precisa continuar privado. O workflow os copia para `resources/audio/` e para se faltar algum: nenhuma release sai com menos sons.

- Ele os lê com o segredo `AUDIO_TOKEN` deste repositório: um [token fine-grained](https://github.com/settings/personal-access-tokens/new) da organização, só para o `tenebrisona-audio`, com **Contents: Read-only**. Quando ele vence, os pacotes falham até haver um novo.
- Para trocar um som, envie o arquivo para aquele repositório com o mesmo nome, como diz o [README dos áudios](../resources/audio/README.pt-BR.md).
- Antes da primeira release, confira se os [termos da música](../resources/audio/README.pt-BR.md#termos-da-música) continuam permitindo.

### Conferir no Windows

- [ ] O instalador e a versão portátil abrem.
- [ ] Um banco da versão anterior abre com os dados, depois de uma cópia de segurança.
- [ ] Importar um áudio, tocar em cada barramento e usar **Parar tudo**.
- [ ] O microfone funciona na voz do Guardião.
- [ ] O Preparo e o Ao Vivo cabem em 800x600.
- [ ] Fechar e reabrir mantém a sessão.

## O bot da comunidade na nuvem

O `Dockerfile.archivist` roda o [Archivist](../integrations/discord-archivist/README.pt-BR.md) dia e noite. Usa a mesma imagem do Node que o `Dockerfile.ci`, roda sem root, não abre portas e guarda a memória em `/data`.

```powershell
docker build -f Dockerfile.archivist -t tenebrisona-archivist .
docker run -d --name archivist --restart unless-stopped --env-file ../archivist.env -v archivist-data:/data tenebrisona-archivist
```

- É um processo que fica conectado, e não um site: não use um Web Service HTTP que hiberna sem visitas. Rode uma cópia só.
- A lista de arquivos de `src/` e `scripts/` no Dockerfile precisa acompanhar o que o bot importa. Um teste do bot compara as duas.
- As variáveis e os passos para Railway, Fly.io e um servidor com `systemd` estão no [README do bot](../integrations/discord-archivist/README.pt-BR.md#rodar-dia-e-noite).

## Só o dono do repositório pode fazer

- **Dependabot:** ligar as atualizações de segurança em *Settings*.
- **Certificado:** cadastrar `CSC_LINK` e `CSC_KEY_PASSWORD` nos segredos do Actions. Sem eles, o pacote sai sem assinatura.
