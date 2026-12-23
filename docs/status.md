# Status

Atualize ao encerrar cada bloco de trabalho: o que funciona, o que está quebrado e a próxima tarefa.

**Última atualização:** 2026-12-23, após a atualização das dependências (auditoria do npm sem vulnerabilidades).

## Módulos

| Módulo | Estado |
|---|---|
| 1.1 Investigações | Parcial: cria, lista e abre no Soundboard. Tela provisória, sem edição, painel de investigadores ou exportação |
| 1.2 Liber Azathoth | Parcial: importa arquivos locais, muda tipo e volume, remove. Sem corte, BPM/tom ou download |
| 1.3 Soundboard | Parcial: loops, one-shots e ducking. Faltam tags, playlists, sequenciador, atalhos e os modos Preparo e Ao Vivo |
| 2.1 Voz | Sem rota. Distorção e eco; `pitchShift` e `bubbleRate` são ignorados |
| 2.2 Sanidade | Stub. Sem sussurros, desafinação real ou recuperação traumática |
| 2.3 Mythos Meter | Stub. Muda volumes, sem drone nem batimentos |
| 2.4 Surtos | Stub. Sorteia, mas não toca nada; a tabela difere da Tabela VII |
| 2.5 Push the Roll | Só o estado, sem botão nem som |

## Interface

- A tela inicial se adapta ao tamanho da janela, funciona pelo teclado (Tab, Enter e Esc) e respeita a opção do sistema de reduzir movimento.
- Cores e fontes ficam em variáveis no início de `src/shared/assets/styles/global.css`. As telas dos módulos ainda têm valores próprios e a fonte Courier New.
- Configurações mostra só um aviso de que ainda não há ajustes.

## Problemas conhecidos

- A timeline é salva em lotes de 10 eventos ou ao sair do Soundboard. Fechar o app antes disso perde os últimos.
- Se o arquivo original for movido ou apagado, o som deixa de tocar; é preciso importar de novo.
- Loops são transmitidos por um elemento de mídia e podem ter uma pequena emenda ao recomeçar.
- A sanidade alterada no painel não vai para o banco.
- `SanityDistortion` e `MythosScheduler` já têm ganhos próprios em série, mas nenhuma tela os usa, então isso ainda não foi testado ao ouvido.
- Não há análise de BPM e tom. O serviço antigo nunca funcionou e foi removido; o módulo 1.2 ainda precisa dela.
- O microfone continua aberto ao entrar no modo Ao Vivo.

## Próxima tarefa

Passo 2 do [roadmap](product/vision-and-roadmap.md): FSM de sanidade e surtos, com testes.
