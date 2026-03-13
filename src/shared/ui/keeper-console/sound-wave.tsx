import { useEffect, useRef } from 'react';
import { createFrameLoop } from '../abyss/frame-loop';
import { stepString, swing } from './string-physics';
import type { StringState } from './string-physics';
import { BURST_PX, MURMUR_PX, fadeLoudness, wavePath } from './waveform';

type SoundWaveProps = {
  isReduced: boolean;
  /** Frouxa durante a abertura; ao esticar, a linha soa e fica reta. */
  isSlack: boolean;
};

const HEIGHT = 32;
const SLACK_PX = 9;
const SILENCE_PX = 0.06;
const CREST_SPACING_PX = 24;
const MIN_CYCLES = 2;

/**
 * Linha sob cada opção: reta em silêncio, vira uma onda sonora quando o botão em
 * que ela está recebe o cursor ou o foco do teclado. A onda é mais forte perto do cursor.
 */
export default function SoundWave({ isReduced, isSlack }: SoundWaveProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tensionRef = useRef<StringState>({ offset: isSlack ? SLACK_PX : 0, velocity: 0 });

  useEffect(() => {
    const svg = svgRef.current!;
    const host = svg.closest('button')!;
    const paths = svg.querySelectorAll('path');
    const slack = isSlack && !isReduced ? SLACK_PX : 0;
    // A linha curta da barra de ícones leva menos cristas. A largura muda depois da montagem
    const countCycles = () => Math.max(MIN_CYCLES, Math.round(svg.clientWidth / CREST_SPACING_PX));
    let cycles = countCycles();
    let time = 0;
    let focus = 0.5;
    let focusTarget = 0.5;
    let murmur = 0;
    // Ao terminar a abertura, a corda que estica também soa
    let loudness = !isSlack && tensionRef.current.offset > SILENCE_PX ? BURST_PX : 0;

    const draw = () => {
      const d = wavePath(HEIGHT / 2, { loudness, sag: tensionRef.current.offset, time, focus, cycles });
      paths.forEach((path) => path.setAttribute('d', d));
      svg.style.setProperty('--wave-glow', Math.min(1, loudness / BURST_PX).toFixed(3));
    };

    if (isReduced) {
      tensionRef.current = { offset: 0, velocity: 0 };
      draw();
      return;
    }

    const loop = createFrameLoop((dt) => {
      time += dt;
      focus = fadeLoudness(focus, focusTarget, dt * 3);
      loudness = fadeLoudness(loudness, murmur, dt);
      tensionRef.current = stepString(tensionRef.current, slack, dt);
      const isTense = swing(tensionRef.current, slack) < SILENCE_PX;
      if (isTense) tensionRef.current = { offset: slack, velocity: 0 };
      if (isTense && murmur === 0 && loudness < SILENCE_PX) {
        loudness = 0;
        loop.stop();
      }
      draw();
    });

    const sound = () => {
      cycles = countCycles();
      murmur = MURMUR_PX;
      loudness = BURST_PX;
      loop.start();
    };
    const hush = () => {
      murmur = 0;
    };
    const followPointer = (e: PointerEvent) => {
      const box = svg.getBoundingClientRect();
      focusTarget = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    };
    const handleEnter = (e: PointerEvent) => {
      followPointer(e);
      sound();
    };
    // Sair com o cursor não cala a opção que ainda tem o foco do teclado, nem o contrário
    const handleLeave = () => {
      if (!host.matches(':focus-visible')) hush();
    };
    const handleFocus = () => {
      if (!host.matches(':focus-visible')) return;
      focusTarget = 0.5;
      sound();
    };
    const handleBlur = () => {
      if (!host.matches(':hover')) hush();
    };

    host.addEventListener('pointerenter', handleEnter);
    host.addEventListener('pointermove', followPointer);
    host.addEventListener('pointerleave', handleLeave);
    host.addEventListener('focus', handleFocus);
    host.addEventListener('blur', handleBlur);
    draw();
    loop.start();
    return () => {
      loop.stop();
      host.removeEventListener('pointerenter', handleEnter);
      host.removeEventListener('pointermove', followPointer);
      host.removeEventListener('pointerleave', handleLeave);
      host.removeEventListener('focus', handleFocus);
      host.removeEventListener('blur', handleBlur);
    };
  }, [isReduced, isSlack]);

  return (
    <svg
      ref={svgRef}
      className="console-wave"
      viewBox={`0 0 100 ${HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="wave-halo is-wide" />
      <path className="wave-halo" />
      <path className="wave-line" />
    </svg>
  );
}
