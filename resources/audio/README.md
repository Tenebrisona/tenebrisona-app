# Música do menu

O app procura aqui `menu-theme.ogg` ou `menu-theme.mp3`. O arquivo tem dono e não entra no Git: sem ele, o menu fica em silêncio e nada mais muda. Com ele aqui, `npm run dist:win` o inclui no instalador.

A versão usada saiu da gravação original, guardada em `source/` (também fora do Git), com ajuste de volume e sem as pontas: o silêncio do começo e o fim, em que a música some:

```text
ffmpeg -ss 0.58 -to 175 -i "source/Call of Cthulhu.mp3" -map 0:a -map_metadata -1 -af volume=-4.81dB -ar 48000 -c:a libvorbis -q:a 6 menu-theme.ogg
```

O original mede -13,2 LUFS com pico de +0,8 dBTP. O resultado fica perto de -18 LUFS e -4 dBTP. A emenda da repetição é feita pelo app, em `src/audio/MenuMusic.ts`.
