# Música do menu

O app procura aqui `menu-theme.ogg` ou `menu-theme.mp3`. O arquivo tem dono e não entra no Git: sem ele, o menu fica em silêncio e nada mais muda. Com ele aqui, `npm run dist:win` o inclui no instalador.

A versão usada saiu da gravação original, guardada em `source/` (também fora do Git), com ajuste de volume e sem as pontas: o silêncio do começo e o fim, em que a música some:

```text
ffmpeg -ss 0.58 -to 175 -i "source/Call of Cthulhu.mp3" -map 0:a -map_metadata -1 -af volume=-4.81dB -ar 48000 -c:a libvorbis -q:a 6 menu-theme.ogg
```

O original mede -13,2 LUFS com pico de +0,8 dBTP. O resultado fica perto de -18 LUFS e -4 dBTP. A emenda da repetição é feita pelo app, em `src/audio/MenuMusic.ts`.

# Sons do app

A pasta `native/` guarda as gravações dos sons base, uma por slot, com o nome dele: `native/mythos.level2_drone.ogg`. A lista, os autores e as licenças estão em `src/shared/native-recordings.ts`. Sem um arquivo, o app toca o sintetizador daquele slot.

Elas também ficam fora do Git: a licença do Pixabay permite usar os sons dentro do app, mas não distribuir os arquivos soltos. `npm run dist:win` as inclui no instalador. `TENEBRISONA_NATIVE_SOUNDS` troca a pasta ao rodar pelo código; um caminho que não existe desliga as gravações.

Os arquivos saem do pacote de áudio com `build.py`, guardado junto dele. Para trocar um:

- Ogg Vorbis a 48 kHz. O volume final é limitado por slot em `src/audio/native-sound-slots.ts`.
- Um loop começa com uma cópia dos seus últimos 10 ms, que o app usa para emendar o fim no começo.
- `push.tension_loop` e `madness.amnesia_void` têm uma entrada que toca uma vez. O ponto de volta é `loop_start`, em `native-recordings.ts`, e muda junto com o arquivo.
