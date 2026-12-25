import type { CSSProperties } from 'react';
import type { Mood } from '../abyss/scene';

type ConsoleConstellationProps = {
  /** Posição do selo apontado na fila, ou null. */
  pointed: number | null;
  aura: Mood | null;
};

type Point = { x: number; y: number };

/** Em centésimos da distância entre dois selos, a partir do meio da fila e do centro dos selos mais baixos. */
const SEALS: Point[] = [{ x: -150, y: -14 }, { x: -50, y: 0 }, { x: 50, y: -14 }, { x: 150, y: 0 }];

/** `size` é o tamanho da estrela, e `step` o selo com que ela chega na abertura. */
const STARS: (Point & { size: number; step: number })[] = [
  { x: -238, y: -30, size: 0.6, step: 0 },
  { x: -193, y: 3, size: 0.8, step: 0 },
  { x: -101, y: -27, size: 1.1, step: 1 },
  { x: 1, y: 13, size: 1, step: 2 },
  { x: 99, y: -29, size: 0.9, step: 3 },
  { x: 192, y: -24, size: 0.85, step: 3 },
  { x: 236, y: 4, size: 0.55, step: 3 },
];

/** A fila inteira, da esquerda para a direita: as estrelas pelo número delas, e os selos entre elas. */
const LINES: { from: Point; to: Point; step: number }[] = [
  { from: STARS[0], to: STARS[1], step: 0 },
  { from: STARS[1], to: SEALS[0], step: 0 },
  { from: SEALS[0], to: STARS[2], step: 1 },
  { from: STARS[2], to: SEALS[1], step: 1 },
  { from: SEALS[1], to: STARS[3], step: 2 },
  { from: STARS[3], to: SEALS[2], step: 2 },
  { from: SEALS[2], to: STARS[4], step: 3 },
  { from: STARS[4], to: SEALS[3], step: 3 },
  { from: SEALS[3], to: STARS[5], step: 3 },
  { from: STARS[5], to: STARS[6], step: 3 },
];

/** As estrelas dos dois lados de um selo. */
const starsOf = (seal: number) => [seal + 1, seal + 2];

/** A linha para um pouco antes de cada estrela. No selo não precisa: ela passa por trás dele. */
function linePath(from: Point, to: Point): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
  const gap = (point: Point) => ('size' in point ? 6 : 0);
  return `M${from.x + dx * gap(from)} ${from.y + dy * gap(from)}L${to.x - dx * gap(to)} ${to.y - dy * gap(to)}`;
}

/** A parte da abertura em que a peça chega, junto com o selo dela. */
const arrives = (step: number) => ({ '--item-in': `var(--console-item-${step}, 1)` }) as CSSProperties;

/**
 * Os selos são as estrelas maiores de uma constelação. Com um deles apontado, a luz dele corre
 * pelas linhas a partir das estrelas vizinhas, que se acendem. Tudo é CSS: parado, nada é
 * repintado, e o brilho das estrelas muda só na opacidade.
 */
export default function ConsoleConstellation({ pointed, aura }: ConsoleConstellationProps) {
  const near = pointed === null ? [] : starsOf(pointed);
  return (
    <span className={`console-constellation ${aura ? `is-${aura}` : ''}`} data-morph="arc" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        {LINES.map(({ from, to, step }, i) => (
          <path key={i} className={`constellation-line ${i === 0 || i === LINES.length - 1 ? 'is-far' : ''}`} style={arrives(step)} pathLength={1} d={linePath(from, to)} />
        ))}
        {SEALS.map((seal, i) => (
          <g key={i} className={`constellation-light ${i === pointed ? 'is-lit' : ''}`}>
            {starsOf(i).map((star) => (
              <path key={star} pathLength={1} d={linePath(STARS[star], seal)} />
            ))}
          </g>
        ))}
      </svg>
      {STARS.map(({ x, y, size, step }, i) => (
        <span
          key={i}
          className={`constellation-star ${near.includes(i) ? 'is-lit' : ''}`}
          style={{ ...arrives(step), '--x': x / 100, '--y': y / 100, '--size': size, '--beat': `${3.4 + ((i * 1.7) % 2.3)}s` } as CSSProperties}
        />
      ))}
    </span>
  );
}
