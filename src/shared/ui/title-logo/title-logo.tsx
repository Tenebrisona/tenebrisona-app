import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import type { Scene } from '../abyss/scene';
import { copyInto, titleGlow } from './title-glow';
import './title-logo.css';

type TitleLogoProps = {
  scene: Scene;
  isReduced: boolean;
};

const TITLE = 'Tenebrisona';
/** Em alturas da letra, como no CSS. */
const LETTER_SPACING = 0.04;
/** Flutuando, a letra tem o dobro do tamanho; veja title-logo.css. */
const FLOAT_SCALE = 2;
const MAX_DISPLACEMENT = 90;
const PARALLAX_PX = 7;
/** A respiração: sobe e desce devagar e inclina em outro ritmo, para o ciclo não se repetir à vista. */
const FLOAT_PX = 5;
const FLOAT_SECONDS = 8.5;
const TILT_DEG = 0.5;
const TILT_SECONDS = 13.7;
const FLOAT_EASE_IN_SECONDS = 4;
const CANDLE_MIN_MS = 8000;
const CANDLE_MAX_MS = 13000;

export default function TitleLogo({ scene, isReduced }: TitleLogoProps) {
  const filterId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shadowRef = useRef<HTMLCanvasElement>(null);
  const heatRef = useRef<HTMLCanvasElement>(null);
  const gleamRef = useRef<HTMLSpanElement>(null);
  const displacementRef = useRef<SVGFEDisplacementMapElement>(null);

  // Abertura e paralaxe, no relógio da cena. Antes da primeira pintura, para as letras já nascerem apagadas
  useLayoutEffect(() => {
    const title = titleRef.current!;
    const gleam = gleamRef.current!;
    const heat = heatRef.current!;
    const displacement = displacementRef.current!;
    let isSettled = scene.frame.intro.title >= 1 && scene.frame.intro.gleam >= 1;
    let floating = 0;
    let cast = '';

    return scene.subscribe(({ intro, pointer, palette, pulse, dt, time }) => {
      // As letras chegam em brasa e esfriam; depois, a brasa só acompanha a música
      const burning = Math.min(1, intro.title * 1.5) * (1 - intro.gleam) ** 1.5;
      heat.style.opacity = Math.max(burning, 0.2 + 0.55 * pulse).toFixed(3);
      // A cor do eclipse nas letras. Em degraus, para só redesenhá-las enquanto a cor muda
      const eclipse = `rgb(${palette.rim.map((value, i) => Math.round((value * 0.6 + palette.glow[i] * 0.4) / 16) * 16).join(' ')})`;
      if (eclipse !== cast) title.style.setProperty('--eclipse-light', (cast = eclipse));

      if (dt === 0) floating = 0;
      // Já ao voltar ao menu, antes da primeira pintura: mudar de tamanho depois redesenharia as letras
      if (isSettled && !isReduced) {
        // Desenhado no dobro do tamanho e reduzido à metade, o texto continua nítido em posição fracionada e inclinado
        title.classList.add('is-afloat');
        floating = Math.min(1, floating + dt / FLOAT_EASE_IN_SECONDS);
        const x = pointer.x * PARALLAX_PX;
        const y = pointer.y * PARALLAX_PX * 0.6 + Math.sin((time / FLOAT_SECONDS) * Math.PI * 2) * FLOAT_PX * floating;
        const tilt = Math.sin((time / TILT_SECONDS) * Math.PI * 2) * TILT_DEG * floating;
        title.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(0.5)`;
      }

      if (isSettled) return;
      const { title: progress, gleam: light } = intro;
      if (progress < 1) {
        // A névoa abre do centro para as pontas enquanto a tinta assenta nas letras
        displacement.setAttribute('scale', String(MAX_DISPLACEMENT * (1 - progress) ** 2));
        const edge = progress * 135;
        title.style.filter = `url(#${CSS.escape(filterId)})`;
        title.style.maskImage = `radial-gradient(ellipse 60% 160% at 50% 50%, #000 ${edge - 45}%, transparent ${edge}%)`;
        title.style.opacity = String(Math.min(1, progress * 1.6));
      } else {
        // Sem filtro nem máscara, o texto volta à nitidez total
        title.style.filter = title.style.maskImage = title.style.opacity = '';
      }
      gleam.style.opacity = light > 0 && light < 1 ? '1' : '';
      gleam.style.backgroundPosition = `${120 - 140 * light}% 0`;
      if (progress >= 1 && light >= 1) {
        isSettled = true;
        gleam.style.opacity = gleam.style.backgroundPosition = '';
      }
    });
  }, [scene, filterId, isReduced]);

  // Antes da primeira pintura, para o letreiro já voltar com a sombra
  useLayoutEffect(() => {
    const title = titleRef.current!;
    let isGone = false;
    let drawn = 0;
    const draw = () => {
      const { fontSize, fontFamily } = getComputedStyle(title);
      const em = parseFloat(fontSize) / (title.classList.contains('is-afloat') ? FLOAT_SCALE : 1);
      if (isGone || em === drawn) return;
      drawn = em;
      const { shadow, heat } = titleGlow({ text: TITLE, family: fontFamily, em, spacing: LETTER_SPACING });
      copyInto(shadowRef.current!, shadow);
      copyInto(heatRef.current!, heat);
    };
    const { fontSize, fontFamily } = getComputedStyle(title);
    const font = `${fontSize} ${fontFamily}`;
    const observer = new ResizeObserver(draw);
    const start = () => {
      if (isGone) return;
      draw();
      observer.observe(title);
    };
    // Sem a fonte, o desenho guardado seria o de outra letra
    if (document.fonts.check(font, TITLE)) start();
    else void document.fonts.load(font, TITLE).then(start, start);
    return () => {
      isGone = true;
      observer.disconnect();
    };
  }, []);

  // Com movimento reduzido a cena não corre: o letreiro volta ao lugar e ao tamanho natural
  useEffect(() => {
    if (!isReduced) return;
    titleRef.current!.classList.remove('is-afloat');
    titleRef.current!.style.transform = '';
  }, [isReduced]);

  // De tempos em tempos, a luz de uma vela passa pelas letras
  useEffect(() => {
    if (isReduced) return;
    let timer = 0;
    let candle: Animation | undefined;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!document.hidden) {
          const isLeftward = Math.random() < 0.35;
          candle = gleamRef.current?.animate(
            {
              backgroundPosition: isLeftward ? ['-20% 0', '120% 0'] : ['120% 0', '-20% 0'],
              opacity: [0, 0.85, 0.6, 0.8, 0],
            },
            { duration: 3000 + Math.random() * 1500, easing: 'ease-in-out' },
          );
        }
        schedule();
      }, CANDLE_MIN_MS + Math.random() * (CANDLE_MAX_MS - CANDLE_MIN_MS));
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      candle?.cancel();
    };
  }, [isReduced]);

  return (
    <h1 ref={titleRef} className="title-logo" aria-label={TITLE}>
      <svg className="title-filter" aria-hidden="true">
        <filter id={filterId} x="-10%" y="-40%" width="120%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.011 0.026" numOctaves="2" seed="7" />
          <feDisplacementMap ref={displacementRef} in="SourceGraphic" scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <span className="title-shadow" aria-hidden="true">
        {TITLE}
        <canvas ref={shadowRef} className="title-glow" />
      </span>
      <span className="title-heat" aria-hidden="true">
        {TITLE}
        <canvas ref={heatRef} className="title-glow" />
      </span>
      <span className="title-ink" aria-hidden="true">{TITLE}</span>
      <span className="title-cast" aria-hidden="true">{TITLE}</span>
      <span ref={gleamRef} className="title-gleam" aria-hidden="true">{TITLE}</span>
    </h1>
  );
}
