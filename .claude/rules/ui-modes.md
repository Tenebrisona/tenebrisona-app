---
paths:
  - "src/features/**"
  - "src/App.tsx"
---

# Interface: Preparo e Ao Vivo

- **Preparo** tem edição, testes e configuração. **Ao Vivo** tem só disparo, play/pause e medidores.
- Ao Vivo desmonta os painéis de edição. Desmontar não pode deixar som, timer ou microfone ativo.
- Botões do Ao Vivo são grandes, têm atalho de teclado e mostram claramente o que está tocando.
- Ações destrutivas não aparecem no Ao Vivo.
- Componentes enviam eventos e exibem estado. Regras do jogo ficam em `src/state/`.
- Textos da interface em português.
