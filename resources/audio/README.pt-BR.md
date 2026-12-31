# Música do menu

[English](README.md) · **Português (Brasil)**

O app procura aqui `menu-theme.ogg` ou `menu-theme.mp3`. O arquivo tem dono e não entra no Git: sem ele, o menu fica em silêncio e nada mais muda. Com ele aqui, `npm run dist:win` o inclui no instalador.

A versão usada saiu da gravação original, guardada em `source/` (também fora do Git), com ajuste de volume e sem as pontas: o silêncio do começo e o fim, em que a música some:

```text
ffmpeg -ss 0.58 -to 175 -i "source/Call of Cthulhu.mp3" -map 0:a -map_metadata -1 -af volume=-4.81dB -ar 48000 -c:a libvorbis -q:a 6 menu-theme.ogg
```

O original mede -13,2 LUFS com pico de +0,8 dBTP. O resultado fica perto de -18 LUFS e -4 dBTP. A emenda da repetição é feita pelo app, em `src/audio/MenuMusic.ts`.

**A primeira release pública deve sair com esta música.** Veja [Release](../../docs/devops.pt-BR.md#release).

## Termos da música

"Call of Cthulhu" é de Steven Settinger (Terra Fantasy). Em 27/12/2026, a descrição do [canal dele](https://www.youtube.com/@terrafantasy) permitia o uso grátis em projetos não comerciais, com o nome dele e o link do canal como crédito. O uso comercial precisa ser combinado com ele.

- O crédito está em Configurações → Créditos, com o link. Não o remova enquanto a música estiver no app.
- A licença Apache-2.0 do projeto não cobre a música. Quem vender uma versão do app precisa tirá-la ou pedir ao compositor.
- O arquivo fica fora do Git, porque os termos falam de usar a música em um projeto, e não de distribuir o arquivo sozinho.

# Sons do app

A pasta `native/` guarda as gravações dos sons base, uma por slot, com o nome dele: `native/mythos.level2_drone.ogg`. Em `native/stingers/` ficam os 38 stings do app, três para cada surto e para cada choque de Sanidade, e cinco para o Desmaio: `native/stingers/phobia_01.ogg`. Em `native/phone/` ficam os 5 sons que o Guardião manda ao celular. Sem um arquivo, o app toca o sintetizador daquele slot.

- `src/shared/native-recordings.ts`: o volume e as fontes de cada slot.
- `src/shared/app-stingers.ts`: os stings, com o momento de cada um no surto e o volume de cada lista.
- `src/shared/sound-sources.ts`: título, autor, licença e endereço de cada fonte. O que é CC BY aparece com link em Configurações → Créditos, e isso é exigência da licença.

Os arquivos ficam fora do Git: a licença do Mixkit permite usar os sons dentro do app, mas não distribuí-los soltos. `npm run dist:win` os inclui no instalador. `TENEBRISONA_NATIVE_SOUNDS` troca a pasta ao rodar pelo código; um caminho que não existe desliga as gravações.

Os sons da perseguição (`chase.*`) usam só fontes CC0. `native/chase.pulse_loop.ogg` é o de A pé, e os outros terrenos levam o nome no fim: `.vehicle`, `.underground` e `.cosmic`. A fuga (`chase.escape_relief`) é a mesma em todos.

Os outros saem do pacote de áudio v4: `design_layers_v4.py` monta as camadas, `master_pack.py` masteriza e `contextual_validator.py --strict` confere. Para trocar um:

- Ogg Vorbis a 48 kHz. O volume final é limitado por slot em `src/audio/native-sound-slots.ts`.
- Um loop começa com uma cópia dos seus últimos 10 ms, que o app usa para emendar o fim no começo.
- Se a fonte mudou, atualize as três tabelas acima.
