import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { Mood, Scene } from '../abyss/scene';
import { LINES, SEALS, STARS, linePath, lineTo, skyAt, starsOf } from './constellation';

type ConsoleConstellationProps = {
  /** A constelação anda no relógio da cena, e por isso também para debaixo de um módulo. */
  scene: Scene;
  /** Posição do selo apontado na fila, ou null. */
  pointed: number | null;
  aura: Mood | null;
};

const STILL = skyAt(0);

/** A parte da abertura em que a peça chega, junto com o selo dela. */
const arrives = (step: number) => ({ '--item-in': `var(--console-item-${step}, 1)` }) as CSSProperties;

/** Um lugar do céu, em pixels, para a propriedade `translate`. */
const translate = (x: number, y: number) => `calc(var(--pitch) * ${(x / 100).toFixed(5)}) calc(var(--pitch) * ${(y / 100).toFixed(5)})`;

/**
 * Os selos são as estrelas maiores de uma constelação. As pequenas flutuam e levam as linhas com
 * elas, e de tempos em tempos uma luz percorre o caminho todo e acende cada uma. Com um selo
 * apontado, a cor dele corre pelas linhas a partir das estrelas vizinhas.
 */
export default function ConsoleConstellation({ scene, pointed, aura }: ConsoleConstellationProps) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const near: number[] = pointed === null ? [] : starsOf(pointed);

  useEffect(() => {
    const box = boxRef.current!;
    const lines = box.querySelectorAll('.constellation-line');
    const lights = box.querySelectorAll('.constellation-light path');
    const stars = box.querySelectorAll<HTMLElement>('.constellation-star');
    const flares = box.querySelectorAll<HTMLElement>('.constellation-flare');
    const spark = box.querySelector<HTMLElement>('.constellation-spark')!;
    return scene.subscribe(({ time, intro }) => {
      const sky = skyAt(time);
      LINES.forEach((line, i) => lines[i].setAttribute('d', linePath(sky, line)));
      SEALS.forEach((_, i) => starsOf(i).forEach((star, side) => lights[i * 2 + side].setAttribute('d', linePath(sky, lineTo(star, i)))));
      sky.stars.forEach(({ x, y }, i) => {
        stars[i].style.translate = translate(x, y);
        flares[i].style.opacity = sky.flares[i].toFixed(3);
      });
      spark.style.translate = translate(sky.spark.x, sky.spark.y);
      spark.style.rotate = `${sky.spark.angle.toFixed(4)}rad`;
      spark.style.opacity = (intro.dockItems[3] === 1 ? sky.spark.power : 0).toFixed(3);
    });
  }, [scene]);

  return (
    <span ref={boxRef} className={`console-constellation ${pointed === null ? '' : 'is-pointed'} ${aura ? `is-${aura}` : ''}`} data-morph="arc" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        {LINES.map((line, i) => (
          <path key={i} className={`constellation-line ${line.isFar ? 'is-far' : ''}`} style={arrives(line.step)} pathLength={1} d={linePath(STILL, line)} />
        ))}
        {SEALS.map((_, i) => (
          <g key={i} className={`constellation-light ${i === pointed ? 'is-lit' : ''}`}>
            {starsOf(i).map((star) => (
              <path key={star} pathLength={1} d={linePath(STILL, lineTo(star, i))} />
            ))}
          </g>
        ))}
      </svg>
      <span className="constellation-path">
        <span className="constellation-spark" />
      </span>
      {STARS.map(({ size, step }, i) => (
        <span
          key={i}
          className={`constellation-star ${near.includes(i) ? 'is-lit' : ''}`}
          style={{ ...arrives(step), '--size': size, '--beat': `${3.4 + ((i * 1.7) % 2.3)}s` } as CSSProperties}
        >
          <span className="constellation-flare" />
        </span>
      ))}
    </span>
  );
}
