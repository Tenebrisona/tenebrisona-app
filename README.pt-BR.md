<div align="center">

<p align="center"><img src="docs/assets/og-image.png" alt="Tenebrisona" width="800"></p>

**A mesa de som que enlouquece junto com os seus jogadores.**

Música adaptativa, efeitos e estúdio de voz para *Call of Cthulhu* 7ª Edição.<br>
Grátis, de código aberto e sem rituais sombrios envolvidos (provavelmente).

### [tenebrisona.com](https://tenebrisona.com) · [Discord](https://tenebrisona.com/discord)

[![CI](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/ci.yml)
[![Security](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/Tenebrisona/tenebrisona-app/actions/workflows/security.yml)
[![Última versão](https://img.shields.io/github/v/release/Tenebrisona/tenebrisona-app?label=vers%C3%A3o)](https://github.com/Tenebrisona/tenebrisona-app/releases)
[![Licença: Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue)](LICENSE)
![Plataforma: Windows 11, Linux experimental](https://img.shields.io/badge/plataforma-Windows%2011%20%7C%20Linux%20(experimental)-555)
![Rituais: nenhum (provavelmente)](https://img.shields.io/badge/rituais%20sombrios-nenhum%20(provavelmente)-5b2a2a)

[English](README.md) · **Português (Brasil)**

[Download](#download) · [Veja](#veja) · [Funcionalidades](#funcionalidades) · [Guia de uso](docs/guide/README.pt-BR.md) · [Rodar do código](#rodar-do-código-fonte) · [Contribuir](#como-contribuir)

</div>

## O que é isto?

É sexta à noite. Você é o Guardião. Tem um monstro para dublar, quatro jogadores para assustar, um livro aberto na página errada e um site de vídeos prestes a tocar propaganda de seguro de carro no meio do ritual.

O Tenebrisona cuida do som, para você cuidar da desgraça. É um app de computador que conhece as regras de Sanidade do jogo: **quando um investigador quebra, a música quebra junto.** Você registra a perda; a trilha desafina, ecoa, falha e afunda sozinha.

Ele começou como um projetinho para deixar as minhas sessões mais imersivas. Saiu do controle, como acontece com quem lê um livro a mais.

Tudo roda no seu computador, sem conta e sem assinatura, em português e inglês.

## Veja

<div align="center">

<img src="docs/assets/screens/pt-BR/demo.webp" alt="Ao Vivo indo de uma cena calma ao Presságio, a uma perseguição, ao Encontro e ao Vácuo" width="860">

*Uma noite normal em Arkham, de "que casa bonita" até "CORRE".*

</div>

| Prepare com café | Conduza no escuro |
|---|---|
| ![Aba Cenas do Preparo](docs/assets/screens/pt-BR/prep-scenes.webp) | ![Modo Ao Vivo](docs/assets/screens/pt-BR/live.webp) |
| O **Preparo** tem tudo: fichas, playlists, cenas, vozes. | O **Ao Vivo** tem só o que a cena pede, em botões grandes. |
| ![Liber Azathoth, a biblioteca de sons](docs/assets/screens/pt-BR/library.webp) | ![Um surto em curso no Ao Vivo](docs/assets/screens/pt-BR/live-bout.webp) |
| O **Liber Azathoth** guarda os seus sons. Pode ler sem medo. | Um **surto**, com o seu próprio som. Com um pouco de medo. |

## Funcionalidades

### As regras mudam o som

| | |
|---|---|
| 🧠 **Sanidade do grupo** | Abaixo de 50, a música desafina. Abaixo de 20, falha e sussurra. Abaixo de 10, você a ouve do fundo de alguma coisa. |
| 🌀 **Os 10 surtos** | Cada resultado da Tabela VII tem os seus sons e o seu jeito de estragar a música, até você encerrar. |
| 🌘 **Mythos Meter** | Três níveis de tensão: Investigação, Presságio e Encontro. Ou, na língua dos jogadores: "hm", "gente?" e "deixa eu ver a minha ficha". |
| 🕳️ **Vácuo** | Uma tecla derruba tudo a quase silêncio. Ninguém na mesa respira. |
| 🎲 **Forçar a Rolagem** | Segure enquanto os dados rolam, e um coração acelera. Solte para o alívio, ou para a outra coisa. |
| 🏃 **Maestro de Perseguição** | A música acelera conforme a distância diminui: a pé, de carro de 1920, no subterrâneo ou onde a geometria desistiu. |

### Uma mesa de som para um Guardião ocupado

| | |
|---|---|
| 🌧️ **Cenas** | Chuva, música, vento e um rangido de vez em quando, em um botão só. As camadas podem seguir o Mythos Meter. |
| 🎼 **Playlists comportadas** | As faixas trocam no compasso, e tons que brigam são suavizados. A única dissonância é de propósito. |
| 🐟 **Vozes ao vivo** | Fale como um Profundo, um Shoggoth ou um rádio de 1920. A sua garganta agradece. |
| 🎧 **Duas saídas** | A mesa ouve um aparelho, e você ouve outro. |
| 📱 **Sussurros em particular** | O jogador lê um QR code, e só ele ouve os passos. Os outros assistem à cara dele. |
| 💬 **Discord** | Um bot seu toca a sessão no canal de voz, em estéreo. |
| 🗺️ **Foundry VTT** | Sanidade, rolagens forçadas, combate e perseguições do CoC7 chegam sozinhos ao app. [Guia do módulo](integrations/foundry-tenebrisona/README.pt-BR.md). |
| ↩️ **Desfazer** | `Ctrl+Z` devolve a Sanidade. Na vida real, ainda não. |

<details>
<summary><b>Como um ponto de Sanidade perdido vira som?</b></summary>
<br>

```mermaid
flowchart LR
    A["O Guardião registra a perda"] --> R["Regras da 7ª Edição"]
    F["Foundry VTT"] --> R
    R -->|"nova Sanidade do grupo"| M["A música se deforma"]
    R -->|"5 ou mais, e INT passou"| B["Surto"]
    R -->|"um quinto em um dia"| S["Cicatriz Sonora"]
    M --> T(["Caixas da mesa"])
    B --> T
    S --> T
    B -.->|"em particular"| P(["Celular de um jogador"])
```

As regras ficam separadas da interface e têm testes próprios. Os motivos estão nas [decisões de arquitetura](docs/README.pt-BR.md#decisões-de-arquitetura).

</details>

> [!NOTE]
> **O que ainda precisa de uma mesa real:** celulares, Discord e Foundry foram testados com simulações, e ainda não em uma sessão de verdade. A lista honesta está em [docs/status.pt-BR.md](docs/status.pt-BR.md). O Spotify está planejado e ainda não existe.

## Download

O Tenebrisona é grátis. Não há versão paga, e não aceitamos almas. Baixe em **[tenebrisona.com](https://tenebrisona.com)** ou em **[GitHub Releases](https://github.com/Tenebrisona/tenebrisona-app/releases)**.

Se a página de releases estiver vazia, as estrelas ainda não se alinharam e a primeira versão pública não saiu: [rode do código-fonte](#rodar-do-código-fonte).

<details>
<summary><b>O Windows diz que o editor é desconhecido. É o culto?</b></summary>
<br>

Não. O certificado de assinatura é pago, e o instalador não tem um, então o Windows SmartScreen avisa. Baixe só dos endereços acima, compare o arquivo com o `SHA256SUMS.txt` da release e escolha **Mais informações > Executar assim mesmo**.

</details>

<details>
<summary><b>E no Linux e no macOS?</b></summary>
<br>

Há um AppImage para Linux, ainda não testado à mão. O macOS não tem pacote oficial. Os pacotes gerados pelo GitHub usam sons sintetizados, porque a licença de algumas gravações não permite colocá-las no repositório.

</details>

## Os seus primeiros cinco minutos

1. Abra o **Liber Azathoth** e arraste um som. Chuva é um clássico.
2. Em **Investigações**, crie uma e abra-a.
3. Cadastre os investigadores, com a Sanidade. Não se apegue.
4. Passe para o **Ao Vivo**, aperte o seu som e depois `W`.
5. Tire 6 pontos de Sanidade de alguém. Escute.

O [guia ilustrado](docs/guide/README.pt-BR.md) continua daí:

| [Primeiro som](docs/guide/first-sound.pt-BR.md) | [Preparar a noite](docs/guide/prepare-the-night.pt-BR.md) | [Conduzir ao vivo](docs/guide/live-session.pt-BR.md) |
|---|---|---|
| **[Vozes e saídas](docs/guide/voices-and-outputs.pt-BR.md)** | **[Celulares, Discord, Foundry](docs/guide/online-table.pt-BR.md)** | **[Atalhos e ajuda](docs/guide/shortcuts-and-help.pt-BR.md)** |

## Rodar do código-fonte

Você precisa de [Git](https://git-scm.com) e [Node.js](https://nodejs.org) 24.15 ou mais recente da linha 24. O ambiente principal é o Windows 11.

```powershell
git clone https://github.com/Tenebrisona/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

Este círculo de invocação tem quatro linhas, e nenhum giz. A primeira execução baixa o Electron, o que pode levar alguns minutos. Não é preciso `.env`, banco de dados nem conta.

Comandos, dados locais e problemas comuns estão em [docs/development.pt-BR.md](docs/development.pt-BR.md).

**Feito com** Electron, React 19, TypeScript, Web Audio API, Zustand e SQLite.

## Perguntas do outro lado

<details>
<summary><b>Preciso entender de música ou de som?</b></summary>
<br>

Não. Se você consegue apertar `W` quando algo ruim está para acontecer, você é o sonoplasta.

</details>

<details>
<summary><b>Vem com música?</b></summary>
<br>

Vem com sons próprios para a tensão, os surtos e as perseguições. Músicas, ambientes e efeitos são por sua conta: use só o que você tem o direito de usar. Os seus arquivos originais nunca são alterados.

</details>

<details>
<summary><b>Funciona com outros jogos?</b></summary>
<br>

Mesa de som, cenas, playlists e vozes servem para qualquer um. As regras de Sanidade são as de *Call of Cthulhu* 7ª Edição. Em um jogo fofo de fazendinha, o Mythos Meter pode gerar perguntas.

</details>

<details>
<summary><b>Substitui o livro de regras?</b></summary>
<br>

Não. Ele não traz nenhum texto dos livros, e você precisa deles para jogar.

</details>

<details>
<summary><b>Para onde vão os meus dados?</b></summary>
<br>

Para lugar nenhum. Investigações, fichas e sons ficam no seu computador. O app usa a internet para buscar capas de sons, com palavras dos títulos, para perguntar ao GitHub se há versão nova quando abre (dá para desligar em Configurações), e para o que você ligar, como o Discord.

</details>

<details>
<summary><b>É assombrado?</b></summary>
<br>

Todos os barulhos conhecidos estão [documentados](docs/README.pt-BR.md). Se ouvir um que não está, abra uma [issue](https://github.com/Tenebrisona/tenebrisona-app/issues), de fora da casa.

</details>

## Como contribuir

Guardiões, jogadores, tradutores, sound designers e programadores são bem-vindos. Cultistas também, se escreverem testes.

- Comece pelo [guia de contribuição](CONTRIBUTING.pt-BR.md) e pelo [Código de Conduta](CODE_OF_CONDUCT.pt-BR.md).
- Tire dúvidas e traga ideias nas [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- Avise de problemas nas [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues), e de vulnerabilidades [em particular](.github/SECURITY.pt-BR.md).
- Veja para onde ele vai no [roadmap](docs/product/vision-and-roadmap.pt-BR.md), e o que funciona para quem em [Acessibilidade](docs/accessibility.pt-BR.md).
- Todo o resto está no [índice da documentação](docs/README.pt-BR.md).

Se o app assustou alguém da sua mesa, uma ⭐ ajuda outros Guardiões a encontrá-lo.

## Licença e aviso legal

O código está sob a [Apache License 2.0](LICENSE). Fontes, ícones e sons de terceiros mantêm as próprias licenças, listadas no app em **Configurações > Sistema & Sobre > Créditos**. A música do menu é "Call of Cthulhu", de Steven Settinger ([Terra Fantasy](https://www.youtube.com/@terrafantasy)), usada com crédito nos termos dele para projetos não comerciais.

O Tenebrisona é um software livre e gratuito, feito por fãs para a comunidade. Não é publicado, endossado nem afiliado à Chaosium Inc. *Call of Cthulhu* é marca registrada da Chaosium Inc. O app não inclui o texto dos livros e não os substitui.

<div align="center">
<br>
<sub>Nenhum investigador foi ferido no desenvolvimento deste software. Vários foram feridos nos testes.</sub>
</div>
