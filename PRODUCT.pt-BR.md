# Product

[English](PRODUCT.md) · **Português (Brasil)**

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

O Guardião de uma mesa de *Call of Cthulhu* (7ª edição): narra, interpreta e controla o som sozinho, à noite, com pouca luz, olhando mais para os jogadores do que para a tela. Antes da sessão ele prepara sons e fichas com calma; durante a sessão tem um ou dois segundos por ação. Os jogadores ouvem o app, mas não o usam.

## Product Purpose

Sonoplastia que segue o estado do jogo: a sanidade da mesa, o Mythos Meter e os surtos mudam a trilha sem ajuste manual. Deu certo quando o Guardião dispara o som ou registra a perda sem interromper a narração.

## Positioning

Não é um soundboard genérico: conhece as regras de sanidade do Livro do Guardião (perda de 5 ou mais, um quinto no dia, Tabela VII) e deforma o som de acordo com elas.

## Operating Context

- App desktop Electron, Windows 11; a janela vai de 800×600 a tela cheia.
- Dois momentos: **Preparo** (importar, cortar, montar playlists e cenas, cadastrar fichas) e **Ao Vivo** (disparar, ajustar volume, registrar sanidade, mudar a tensão).
- A mesa é ruidosa e escura; mouse, teclado e às vezes tela de toque.

## Capabilities and Constraints

- Módulos: Investigações, Liber Azathoth (biblioteca), Sessão (soundboard, playlists, cenas, sanidade, surtos, Mythos Meter, Forçar a Rolagem, voz) e Linha do tempo.
- Tudo é local: SQLite e arquivos do computador. O arquivo original nunca é alterado; corte, volume, BPM e tom são metadados.
- Um só `AudioContext`; regras do jogo em `src/state/`; a tela envia eventos e mostra estado.
- Sanidade é em pontos, nunca em porcentagem. Os termos são os do jogo em português: Guardião, investigador, surto, perícia Mythos.
- Todo texto existe em português do Brasil e em inglês.

## Brand Commitments

- Nome e letreiro `TENEBRISONA` na tela inicial, com a fonte Aon Cari Celtic.
- IM Fell English para títulos.
- Terror cósmico de arquivo e grimório: petróleo, couro, bronze, âmbar e osso.
- Recusas do dono do produto: painel SaaS genérico, neon, vidro decorativo, textinhos acima de títulos, grades de cartões idênticos.

## Evidence on Hand

- Requisitos em `docs/product/`, decisões em `docs/adr/`, estado em `docs/status.pt-BR.md`.
- Não há pesquisa com usuários, métricas de uso nem depoimentos: não invente.

## Product Principles

1. Ao vivo, o olho acha e a mão acerta: estado óbvio, alvo grande, nada se move sob o cursor.
2. O estado que muda o som está sempre visível: tensão, Vácuo, sanidade, cicatriz, microfone.
3. Nada destrutivo ao vivo; no Preparo, o que apaga pede confirmação e diz o que se perde.
4. A regra do jogo é do livro, não da interface.
5. Atmosfera no fundo e nos títulos; clareza nos controles.

## Accessibility & Inclusion

- WCAG 2.2 AA: texto 4.5:1, controles 3:1, foco sempre visível, tudo pelo teclado, estado nunca só por cor.
- Movimento reduzido: automático pelo sistema ou escolhido em Configurações.
