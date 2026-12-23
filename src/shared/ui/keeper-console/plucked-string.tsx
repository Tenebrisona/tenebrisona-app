import { useEffect, useRef } from 'react';
import { createFrameLoop } from '../abyss/frame-loop';
import { pluckVelocity, stepString, swing } from './string-physics';
import type { StringState } from './string-physics';

type PluckedStringProps = {
  isReduced: boolean;
  /** Frouxa durante a abertura; ao esticar, vibra até ficar reta. */
  isSlack: boolean;
};

const HEIGHT = 32;
const SLACK_PX = 9;
const PLUCK_PX = 5;
const MAX_PULL_PX = 3.5;
const RESTING_SWING_PX = 0.08;

/**
 * Corda sob cada opção. O cursor a puxa e a dedilha ao entrar e ao sair do botão
 * em que ela está; o foco do teclado a dedilha no meio.
 */
export default function PluckedString({ isReduced, isSlack }: PluckedStringProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const stateRef = useRef<StringState>({ offset: isSlack ? SLACK_PX : 0, velocity: 0 });

  useEffect(() => {
    const svg = svgRef.current!;
    const host = svg.closest('button')!;
    const paths = svg.querySelectorAll('path');
    const slack = isSlack && !isReduced ? SLACK_PX : 0;
    let rest = slack;
    let grip = 50; // Onde a corda é puxada, de 0 a 100

    const draw = () => {
      const { offset } = stateRef.current;
      // O ponto de controle de uma Bézier quadrática fica ao dobro da altura da curva
      const d = `M0 ${HEIGHT / 2} Q ${grip} ${HEIGHT / 2 + offset * 2} 100 ${HEIGHT / 2}`;
      paths.forEach((path) => path.setAttribute('d', d));
      const energy = isSlack ? 0 : Math.min(1, swing(stateRef.current, rest) / PLUCK_PX);
      svg.style.setProperty('--string-glow', energy.toFixed(3));
    };

    if (isReduced) {
      stateRef.current = { offset: 0, velocity: 0 };
      draw();
      return;
    }

    const loop = createFrameLoop((dt) => {
      stateRef.current = stepString(stateRef.current, rest, dt);
      if (swing(stateRef.current, rest) < RESTING_SWING_PX) {
        stateRef.current = { offset: rest, velocity: 0 };
        loop.stop();
      }
      draw();
    });

    const pullToward = (e: PointerEvent) => {
      const box = svg.getBoundingClientRect();
      grip = Math.min(88, Math.max(12, ((e.clientX - box.left) / box.width) * 100));
      const distance = e.clientY - (box.top + box.height / 2);
      rest = Math.min(MAX_PULL_PX, Math.max(-MAX_PULL_PX, distance * 0.12));
      loop.start();
    };
    const pluck = (direction: number) => {
      stateRef.current.velocity += direction * pluckVelocity(PLUCK_PX);
      loop.start();
    };
    const handleEnter = (e: PointerEvent) => {
      pullToward(e);
      pluck(Math.sign(rest) || 1);
    };
    const release = () => {
      rest = slack;
      loop.start();
    };
    const handleFocus = () => {
      if (!host.matches(':focus-visible')) return;
      grip = 50;
      pluck(1);
    };

    host.addEventListener('pointerenter', handleEnter);
    host.addEventListener('pointermove', pullToward);
    host.addEventListener('pointerleave', release);
    host.addEventListener('focus', handleFocus);
    draw();
    loop.start();
    return () => {
      loop.stop();
      host.removeEventListener('pointerenter', handleEnter);
      host.removeEventListener('pointermove', pullToward);
      host.removeEventListener('pointerleave', release);
      host.removeEventListener('focus', handleFocus);
    };
  }, [isReduced, isSlack]);

  return (
    <svg
      ref={svgRef}
      className="console-string"
      viewBox={`0 0 100 ${HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="string-halo is-wide" />
      <path className="string-halo" />
      <path className="string-line" />
    </svg>
  );
}
