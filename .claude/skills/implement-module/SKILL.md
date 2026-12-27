---
name: implement-module
description: Checklist para implementar ou completar um módulo ou efeito do Tenebrisona (itens 1.1 a 2.5 do produto).
---

# Implementar um módulo

1. **Escopo.** Leia o item em `docs/product/`, o estado em `docs/status.pt-BR.md` e os ADRs citados. Escreva os critérios de aceite em até 5 linhas.
2. **Contrato.** Defina os tipos em `src/shared/types/`. Se houver canal IPC, escreva tipo, preload e handler juntos, com validação no handler.
3. **Estado.** Escreva o teste e depois a transição em `src/state/`.
4. **Áudio.** Implemente em `src/audio/`, com ganho próprio, rampas e limpeza de nós.
5. **Interface.** Monte em `src/features/<módulo>/`, nos modos Preparo e Ao Vivo. Confirme que há rota até a tela.
6. **De ponta a ponta.** Siga o caminho clique, estado, IPC, banco e som. Código que ninguém chama não conta como pronto.
7. **Verificação.** Rode `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build`. Abra `npm run dev` e use a função.
8. **Revisão.** Chame `qa-reviewer` com a lista de arquivos alterados e corrija o que for confirmado.
9. **Registro.** Atualize `docs/status.pt-BR.md`. Se mudou uma decisão de arquitetura, atualize ou crie um ADR. Todo documento tem duas versões, `X.md` (inglês) e `X.pt-BR.md`: mude as duas.
10. **Commit.** Conventional Commits, um assunto por commit.
