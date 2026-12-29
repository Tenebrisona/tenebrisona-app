# Acessibilidade

[English](accessibility.md) · **Português (Brasil)**

O Tenebrisona deve servir a todo Guardião, também em uma sala escura e barulhenta. A meta é a [WCAG 2.2](https://www.w3.org/TR/WCAG22/), nível AA. Ninguém auditou o app contra ela ainda, e por isso esta página também diz o que não sabemos.

## O que o app faz

- **Teclado.** Tudo pode ser alcançado sem mouse, e o foco está sempre visível. As teclas estão em [Atalhos e ajuda](guide/shortcuts-and-help.pt-BR.md).
- **Atalhos que não atrapalham.** Em **Configurações > Biblioteca & Atalhos > Atalhos do teclado**, letras e números podem exigir `Alt` ou ser desligados. Isso ajuda quem dita.
- **A cor nunca está sozinha.** Um estado também tem um texto, um ícone ou uma forma. A meta de contraste é 4,5:1 nos textos e 3:1 nos controles.
- **Menos movimento.** O app segue os efeitos de animação do Windows. **Configurações > Sistema & Sobre > Animações** também pode reduzi-los só no app.
- **Dois idiomas.** Toda a interface existe em inglês e em português do Brasil.

## Limites conhecidos

- **Leitores de tela.** O Preparo e o Ao Vivo nunca foram testados à mão com Narrador, NVDA ou JAWS. A lista longa do Liber Azathoth só mantém na página as linhas perto da vista, e o modo de leitura do Narrador pode não acompanhá-la.
- **Temas de contraste do Windows.** O app não tem estilos próprios para eles, e eles não foram testados.
- **Nomes longos no Ao Vivo.** Terminam em reticências. O nome inteiro está na dica.
- **Movimento 3D dos sons.** Só convence com fones. Em caixas de som, o que resta é a passagem de um lado para o outro.
- **Testes automáticos.** Medem o contraste dos textos sobre as capas, mas nenhuma ferramenta procura problemas de acessibilidade nas outras telas.

## Conte um problema

Use o [formulário de acessibilidade](https://github.com/Tenebrisona/tenebrisona-app/issues/new?template=accessibility.yml), em português ou inglês. Diga qual tecnologia assistiva você usa e o que não conseguiu fazer. Um problema que impede alguém de conduzir uma sessão vem antes dos outros.

## Ao mudar a interface

1. Use a tela só com o teclado, a partir de 800x600.
2. Veja-a com as animações reduzidas.
3. Dê um nome a todo botão que só tem ícone, e um texto a todo estado que tem cor.
4. Diga no pull request o que você conferiu, e com qual leitor de tela, se usou algum.

As regras visuais estão no [DESIGN.pt-BR.md](../DESIGN.pt-BR.md).
