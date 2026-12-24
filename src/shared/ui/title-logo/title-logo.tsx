import { useEffect, useId, useRef } from 'react';
import type { Scene } from '../abyss/scene';
import './title-logo.css';

type TitleLogoProps = {
  scene: Scene;
  isReduced: boolean;
};

const TITLE = 'Tenebrisona';
/** O "o" é a órbita do olho: a letra fica só para o seu lugar na palavra ser medido. */
const [BEFORE_EYE, AFTER_EYE] = ['Tenebris', 'na'];
/** Quanto a íris anda, em unidades do seu desenho. */
const GAZE_X = 5;
const GAZE_Y = 4;
/** Entreaberto em repouso; aberto com o olho do eclipse, ou quando uma opção é apontada. */
const RESTING_LID = 0.42;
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
  const heatRef = useRef<HTMLSpanElement>(null);
  const eyeRef = useRef<SVGSVGElement>(null);
  const gleamRef = useRef<HTMLSpanElement>(null);
  const displacementRef = useRef<SVGFEDisplacementMapElement>(null);

  // Abertura e paralaxe, no relógio da cena
  useEffect(() => {
    const title = titleRef.current!;
    const gleam = gleamRef.current!;
    const heat = heatRef.current!;
    const lids = eyeRef.current!.querySelector<SVGGElement>('.title-eye-lids')!;
    const iris = eyeRef.current!.querySelector<SVGGElement>('.title-eye-iris')!;
    const displacement = displacementRef.current!;
    let isSettled = false;
    let floating = 0;

    return scene.subscribe(({ intro, pointer, gaze, iris: wakefulness, focus, pulse, dt, time }) => {
      const opening = Math.max(0, intro.gleam * 1.6 - 0.6);
      const lid = Math.min(1, opening) * Math.min(1, RESTING_LID + Math.max(wakefulness, focus) * 0.7);
      lids.setAttribute('transform', `scale(1 ${lid.toFixed(3)})`);
      // A pupila não se achata com as pálpebras
      iris.setAttribute('transform', `scale(1 ${(1 / Math.max(lid, 0.05)).toFixed(3)}) translate(${(gaze.x * GAZE_X).toFixed(2)} ${(gaze.y * GAZE_Y).toFixed(2)})`);
      // As letras chegam em brasa e esfriam; depois, a brasa só acompanha a música
      const burning = Math.min(1, intro.title * 1.5) * (1 - intro.gleam) ** 1.5;
      heat.style.opacity = Math.max(burning, 0.2 + 0.55 * pulse).toFixed(3);

      if (dt === 0) floating = 0;
      if (isSettled && dt > 0) {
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
  }, [scene, filterId]);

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
      <span className="title-shadow" aria-hidden="true">{TITLE}</span>
      <span ref={heatRef} className="title-heat" aria-hidden="true">{TITLE}</span>
      <span className="title-ink" aria-hidden="true">{TITLE}</span>
      <span className="title-orbit" aria-hidden="true">
        {BEFORE_EYE}
        <span className="title-eye-place">
          o
          <svg ref={eyeRef} className="title-eye" viewBox="-20 -20 40 40">
            <clipPath id={`${filterId}-lids`}>
              <path d="M-19 0Q0 -23 19 0Q0 23 -19 0Z" />
            </clipPath>
            <radialGradient id={`${filterId}-iris`}>
              <stop offset="15%" stopColor="#ffd884" />
              <stop offset="60%" stopColor="#cf7d2a" />
              <stop offset="100%" stopColor="#5a230c" />
            </radialGradient>
            <g className="title-eye-lids">
              <g clipPath={`url(#${CSS.escape(filterId)}-lids)`}>
                <rect className="title-eye-white" x="-20" y="-20" width="40" height="40" />
                <g className="title-eye-iris">
                  <circle r="13" fill={`url(#${CSS.escape(filterId)}-iris)`} />
                  <ellipse className="title-eye-pupil" rx="1.9" ry="8.6" />
                </g>
              </g>
            </g>
          </svg>
        </span>
        {AFTER_EYE}
      </span>
      <span ref={gleamRef} className="title-gleam" aria-hidden="true">{TITLE}</span>
    </h1>
  );
}
