# 0004. Docker só para testes e pacotes, não para publicar o app

[English](0004-docker-and-ci.md) · **Português (Brasil)**

**Status:** aceito. O E2E em Linux ainda não passa inteiro

## Contexto

O Tenebrisona é um app desktop: não há servidor para publicar. Mesmo assim, faltava um jeito repetível de testar em Linux e de gerar pacotes sem depender de uma máquina. O repositório era privado, então cada minuto do GitHub Actions contava, e o Windows gasta mais.

## Decisão

- **Docker para checagens, E2E em Linux e pacotes.** Nenhum contêiner serve a interface ou publica porta. O desenvolvimento continua no Windows.
- **O código é copiado para a imagem, não montado.** Assim, `node_modules` e builds do Linux nunca substituem os do Windows.
- **Imagem do electron-builder em `ghcr.io`,** com tag e digest fixos. A do Docker Hub não é usada. O sufixo `27.0.0-alpha.2` é da imagem; o electron-builder usado é o 26 do lockfile.
- **No contêiner, o sandbox do Chromium fica desligado** por `ELECTRON_DISABLE_SANDBOX`, porque ligá-lo exigiria mais privilégios. O isolamento é do próprio contêiner, sem `privileged` e com usuário comum. No GitHub Actions, o sandbox fica ligado.
- **Actions só em versões que rodam em Node 24.**
- **O instalador oficial sai do Windows do GitHub Actions.** O feito com Wine serve para conferência.
- **Sem CodeQL nem revisão de dependências:** em repositório privado exigem o GitHub Code Security. Ficam o `npm audit` e o gitleaks.

**Atualização de 26/12/2026:** o repositório agora é público (`Tenebrisona/tenebrisona-app`). Os minutos dos runners comuns do Actions deixam de contar, e o CodeQL e a revisão de dependências ficam disponíveis sem custo. Ligá-los é uma decisão à parte.

**Atualização de 27/12/2026:** o CodeQL está ligado, com a configuração padrão do GitHub. A revisão de dependências continua desligada.

## Consequências

- O E2E em Linux não deve ser obrigatório até se provar estável.
- As versões fixas não se atualizam sozinhas: Node, imagem do electron-builder e gitleaks precisam de revisão manual.
- Wine e Linux não substituem o teste manual no Windows, sobretudo de som, microfone e instalação.
