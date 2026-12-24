import type { ReactNode } from 'react';
import { runePath, starPath } from './seal-geometry';
import './seal.css';

export type SealFigure = 'heptagram' | 'octagram' | 'orbits' | 'gate' | 'triangle' | 'hexagram' | 'square';

type SealProps = {
  figure: SealFigure;
  icon: ReactNode;
  /** Sem a faixa de runas, que não se lê em tamanho pequeno. */
  isSmall?: boolean;
  /** Aviso no canto do selo, que se move com ele. */
  badge?: ReactNode;
};

const FIGURES: Record<SealFigure, { lines: string[]; dots?: [number, number][]; seed: number }> = {
  heptagram: { lines: [starPath(7, 3, 37.5)], seed: 0 },
  octagram: { lines: [starPath(8, 3, 37.5)], seed: 3 },
  // Três órbitas inclinadas, cada uma com o seu astro
  orbits: {
    lines: ['M-37 0A37 15 0 1 0 37 0A37 15 0 1 0 -37 0', 'M-18.5 -32A37 15 60 1 0 18.5 32A37 15 60 1 0 -18.5 -32', 'M18.5 -32A37 15 120 1 0 -18.5 32A37 15 120 1 0 18.5 -32'],
    dots: [[-37, 0], [18.5, 32], [18.5, -32]],
    seed: 5,
  },
  // Um vão entre dois arcos que não se tocam
  gate: { lines: ['M-9 -36A37 37 0 0 0 -9 36', 'M9 -36A37 37 0 0 1 9 36', starPath(4, 1, 37)], seed: 7 },
  triangle: { lines: [starPath(3, 1, 43)], seed: 1 },
  hexagram: { lines: [starPath(6, 2, 43)], seed: 2 },
  square: { lines: [starPath(8, 2, 43)], seed: 4 },
};

const RUNE_COUNT = 24;

/**
 * Selo de um botão `.seal-button`: um portal escuro num círculo de runas. Adormecido, é
 * só um risco de latão; apontado, a figura se traça de luz, as runas giram e o portal acende.
 */
export default function Seal({ figure, icon, isSmall = false, badge }: SealProps) {
  const { lines, dots = [], seed } = FIGURES[figure];
  return (
    <span className={`seal ${isSmall ? 'is-small' : ''}`} aria-hidden="true">
      <span className="seal-aura" />
      <svg className="seal-lines" viewBox="-50 -50 100 100">
        <circle className="seal-portal" r="47" />
        <circle className="seal-circle" r="47" />
        {!isSmall && (
          <>
            <circle className="seal-circle is-inner" r="38.5" />
            <g className="seal-runes"><path d={runePath(RUNE_COUNT, seed)} /></g>
          </>
        )}
        <g className="seal-figure">
          {lines.map((d) => <path key={d} d={d} />)}
          {/* A mesma figura, de luz: o traço corre por ela */}
          {lines.map((d) => <path key={`${d} lit`} className="is-lit" d={d} pathLength={1} />)}
          {dots.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="2.4" />)}
        </g>
        <circle className="seal-burst" r="47" />
      </svg>
      <span className="seal-icon">{icon}</span>
      {badge}
    </span>
  );
}
