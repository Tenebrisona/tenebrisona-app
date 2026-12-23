# Tenebrisona

App desktop de sonoplastia para sessões de *Call of Cthulhu*. O Guardião narra; o app cuida de trilhas, efeitos, tensão e da reação sonora à sanidade dos investigadores.

O projeto está em desenvolvimento inicial. Veja em [docs/status.md](docs/status.md) o que já funciona.

## Rodar no Windows 11

Requer [Node.js](https://nodejs.org) 22.12 ou mais recente.

```powershell
npm ci
npm run dev
```

Na primeira execução, o Electron baixa o próprio binário, o que pode levar alguns minutos.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app em desenvolvimento |
| `npm run typecheck` | Checa os tipos do renderer e do Electron |
| `npm run lint` | Roda o ESLint |
| `npm run test` | Roda os testes |
| `npm run build` | Gera o bundle da interface |
| `npm run dist:win` | Gera o instalador para Windows em `dist/` |

## Documentação

- [Visão e roadmap](docs/product/vision-and-roadmap.md)
- [Módulos principais](docs/product/core-modules.md)
- [Mecânicas de Call of Cthulhu](docs/product/cthulhu-mechanics.md)
- [Decisões de arquitetura](docs/adr)

## Licença

Veja [LICENSE](LICENSE). *Call of Cthulhu* é marca da Chaosium Inc.; este projeto não é oficial.
