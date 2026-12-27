# Como contribuir com o Tenebrisona

[English](CONTRIBUTING.md) · **Português (Brasil)**

Obrigado por ajudar. Não é preciso programar: relatos de uma mesa real, traduções, sound design e documentação valem tanto quanto. Ao participar, você concorda com o [Código de Conduta](CODE_OF_CONDUCT.pt-BR.md).

- **Dúvida ou ideia inicial:** [Discussions](https://github.com/Tenebrisona/tenebrisona-app/discussions).
- **Problema ou proposta definida:** [Issues](https://github.com/Tenebrisona/tenebrisona-app/issues). Procure por `good first issue` e `help wanted`.
- **Vulnerabilidade:** [em particular](.github/SECURITY.pt-BR.md), nunca em uma issue.

Antes de uma mudança grande, abra uma issue, para ninguém trabalhar à toa.

## O que esperar

- **Para onde o projeto vai:** o [roadmap](docs/product/vision-and-roadmap.pt-BR.md) e o [status](docs/status.pt-BR.md), com o que falta e o que ainda precisa de teste em uma mesa real.
- **O que mais ajuda agora:** testes com celulares, Foundry, canal do Discord e leitores de tela de verdade. Nenhum deles exige código.
- **Quando vem a resposta:** o projeto é mantido no tempo livre. Espere uma primeira resposta em cerca de uma semana. Depois de duas semanas de silêncio, comente de novo: foi esquecimento, não recusa.
- **O que pode ser recusado:** o que contraria os [princípios](docs/product/vision-and-roadmap.pt-BR.md#princípios), como uma distração no modo Ao Vivo ou uma mudança nos arquivos originais. Dizemos o motivo.

## Ambiente

O ambiente principal é o Windows 11. Com Git e Node.js 24.15 ou mais recente da linha 24:

```powershell
git clone https://github.com/<seu-usuario>/tenebrisona-app.git
cd tenebrisona-app
npm ci
npm run dev
```

Mantenha `ignore-scripts=true` no `.npmrc`: as dependências já trazem binários prontos. As gravações de áudio não estão no repositório; sem elas, o app toca os sintetizadores, e isso é esperado. Comandos, dados locais e problemas comuns estão em [docs/development.pt-BR.md](docs/development.pt-BR.md).

## Arquitetura

| Pasta | O que guarda |
|---|---|
| `electron/` | Processo principal: janela, handlers IPC, SQLite, arquivos, rede |
| `src/audio/` | O `AudioEngine`, os barramentos e os efeitos |
| `src/state/` | Regras do jogo e estado compartilhado |
| `src/features/` | Uma pasta por módulo do produto |
| `src/shared/` | Tipos, peças de interface e textos |

Os motivos estão em [docs/adr/](docs/adr). Issues e PRs podem ser em português ou inglês; código e commits, em inglês.

## Regras que toda mudança respeita

1. **Um só `AudioContext`.** Só `src/audio/AudioEngine.ts` o cria, e o áudio local passa por um dos barramentos.
2. **Regras do jogo ficam em `src/state/`**, puras e testadas. Componentes nunca comparam valores de Sanidade.
3. **O IPC tem um contrato validado.** Um canal novo exige o tipo em `src/shared/types/ipc.ts`, o preload e um handler no mesmo commit. O handler desconfia dos dados.
4. **Disco, SQLite e processos externos só em `electron/`.** Segredos nunca chegam ao renderer.
5. **Todo texto visível existe em `pt-BR` e `en-US`**, em `src/shared/i18n/`.
6. **A interface segue o [DESIGN.pt-BR.md](DESIGN.pt-BR.md)**, cabe em 800x600, funciona pelo teclado e nunca mostra um estado só pela cor. Veja [Acessibilidade](docs/accessibility.pt-BR.md).
7. **Arquivos de áudio originais nunca são alterados.**
8. **Todo documento tem duas versões:** `X.md` em inglês e `X.pt-BR.md` em português. Mude as duas. Se você só fala um dos idiomas, diga no PR, e alguém ajuda com o outro.

## Antes do pull request

```text
npm run typecheck
npm run lint
npm run test
npm run build
npm run e2e -- home voice    só as suítes que você tocou
```

- Trabalhe em uma branch e abra o PR para a `main`. O CI precisa passar em Linux e Windows.
- Use [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `feat(audio): ...`, `fix(ui): ...`, `docs: ...`. Um assunto por commit.
- Diga o que conferiu e o que não conseguiu conferir.
- Assine os commits com a sua identidade, sem assinaturas automáticas de ferramentas de IA. Você responde pelo que envia.

**Nunca envie** segredos, `.env`, bancos, PDFs de livros nem textos copiados deles. Áudios, fontes e imagens precisam de uma licença que permita redistribuir, com a origem indicada no PR.

As contribuições entram sob a licença do projeto, [Apache-2.0](LICENSE).

> O `package.json` mantém `"private": true` de propósito. Ele só impede publicar no npm por engano e não muda a licença do código.
