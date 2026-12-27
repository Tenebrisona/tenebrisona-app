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
- As imagens base são fixas. Ao mudar o Node, atualize `.nvmrc` e `Dockerfile.ci` juntos; o `validate-devops.mjs` acusa a diferença.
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
| `release-package.yml` | tag `v*` ou manual | Pacotes de Linux e Windows, por 7 dias, e release em rascunho na tag |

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

1. Atualize `version` no `package.json`. O nome dos arquivos vem dele, não da tag.
2. Faça o merge na `main` com o CI verde.
3. Crie e envie a tag: `git tag v0.1.0` e `git push origin v0.1.0`.
4. Baixe o instalador do rascunho, confira o `SHA256SUMS.txt` e siga a lista abaixo.
5. Publique o rascunho à mão no GitHub.

Sem certificado, o Windows mostra o aviso do SmartScreen. Isso é esperado.

### Música do menu na primeira release

A primeira release pública deve sair com a música do menu. Os pacotes feitos pelo GitHub saem sem ela, porque o arquivo não está no Git. Por isso:

1. Confira se os termos do [canal Terra Fantasy](https://www.youtube.com/@terrafantasy) continuam permitindo. Eles estão no [README dos áudios](../resources/audio/README.pt-BR.md#termos-da-música).
2. Ponha o `menu-theme.ogg` e a pasta `native/` em `resources/audio/`, como diz o [README de lá](../resources/audio/README.pt-BR.md).
3. Rode `npm run dist:win` nessa máquina e troque os arquivos de Windows do rascunho pelos que saíram em `dist/`.
4. Refaça o `SHA256SUMS.txt` e tire das notas da release a frase que diz que os pacotes saem sem música e sem gravações.

### Conferir no Windows

- [ ] O instalador e a versão portátil abrem.
- [ ] Um banco da versão anterior abre com os dados, depois de uma cópia de segurança.
- [ ] Importar um áudio, tocar em cada barramento e usar **Parar tudo**.
- [ ] O microfone funciona na voz do Guardião.
- [ ] O Preparo e o Ao Vivo cabem em 800x600.
- [ ] Fechar e reabrir mantém a sessão.

## Só o dono do repositório pode fazer

- **Dependabot:** ligar as atualizações de segurança em *Settings*.
- **Certificado:** cadastrar `CSC_LINK` e `CSC_KEY_PASSWORD` nos segredos do Actions. Sem eles, o pacote sai sem assinatura.
