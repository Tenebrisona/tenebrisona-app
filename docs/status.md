# Status

Atualize ao encerrar cada bloco de trabalho: o que funciona, o que está quebrado e a próxima tarefa.

**Última atualização:** 2026-12-23, após a abertura cinematográfica.

## Módulos

| Módulo | Estado |
|---|---|
| 1.1 Investigações | Parcial: cria, edita, busca, filtra, arquiva, exclui e abre no Soundboard. Faltam o painel de investigadores, a leitura da timeline e a exportação |
| 1.2 Liber Azathoth | Parcial: importa arquivos locais, muda tipo e volume, remove. Sem corte, BPM/tom ou download |
| 1.3 Soundboard | Parcial: loops, one-shots e ducking. Faltam tags, playlists, sequenciador, atalhos e os modos Preparo e Ao Vivo |
| 2.1 Voz | Sem rota. Distorção e eco; `pitchShift` e `bubbleRate` são ignorados |
| 2.2 Sanidade | Stub. Sem sussurros, desafinação real ou recuperação traumática |
| 2.3 Mythos Meter | Stub. Muda volumes, sem drone nem batimentos |
| 2.4 Surtos | Stub. Sorteia, mas não toca nada; a tabela difere da Tabela VII |
| 2.5 Push the Roll | Só o estado, sem botão nem som |

## Interface

- A tela inicial se adapta ao tamanho da janela e funciona pelo teclado (Tab, Enter e Esc). A abertura dura 3,1 s, qualquer clique ou tecla a acelera, e recarregar a página usa a versão curta.
- Movimento: Configurações oferece Automático (padrão, segue o sistema), Completas e Reduzidas. Com os efeitos de animação do Windows desligados, o Automático deixa a tela parada. O CSS deve usar `data-motion` no `<html>`, não `prefers-reduced-motion`, para a escolha valer.
- Fundo (`src/shared/ui/abyss/`): `Scene` é o único relógio da abertura, do fluido, da poeira e do título. Sem WebGL, ou se o contexto se perder, entra o fundo em Canvas 2D.
- Cores e fontes ficam em variáveis no início de `src/shared/assets/styles/global.css`. As telas dos módulos ainda têm valores próprios e a fonte Courier New.
- Modais usam `src/shared/ui/modal/`, sobre o `<dialog>` nativo. Com um modal aberto, Esc fecha só o modal.
- Configurações também mostra o motor gráfico em uso e os quadros por segundo. Ainda não tem áudio nem Spotify.

## Problemas conhecidos

- As fichas de investigação resumem os investigadores do banco, mas ainda não há tela para cadastrá-los.
- A timeline é salva em lotes de 10 eventos ou ao sair do Soundboard. Fechar o app antes disso perde os últimos.
- Se o arquivo original for movido ou apagado, o som deixa de tocar; é preciso importar de novo.
- Loops são transmitidos por um elemento de mídia e podem ter uma pequena emenda ao recomeçar.
- A sanidade alterada no painel não vai para o banco.
- `SanityDistortion` e `MythosScheduler` já têm ganhos próprios em série, mas nenhuma tela os usa, então isso ainda não foi testado ao ouvido.
- Não há análise de BPM e tom. O serviço antigo nunca funcionou e foi removido; o módulo 1.2 ainda precisa dela.
- O microfone continua aberto ao entrar no modo Ao Vivo.

## Próxima tarefa

Passo 2 do [roadmap](product/vision-and-roadmap.md): FSM de sanidade e surtos, com testes.
