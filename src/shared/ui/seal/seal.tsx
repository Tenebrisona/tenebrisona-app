import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { degreePath, runePath, starPath, starTips } from './seal-geometry';
import './seal.css';

export type SealFigure = 'heptagram' | 'octagram' | 'orbits' | 'gate' | 'triangle' | 'hexagram' | 'square';

type SealProps = {
  figure: SealFigure;
  icon: ReactNode;
  /** Sem a faixa de runas, que não se lê em tamanho pequeno. */
  isSmall?: boolean;
  /** Um aro mais nobre, com os pontos cardeais para fora dele. */
  isLead?: boolean;
  /** Aviso no canto do selo, que se move com ele. */
  badge?: ReactNode;
};

type Figure = {
  lines: string[];
  /** Onde a luz se junta: as pontas da estrela, ou os astros. */
  nodes?: [number, number][];
  seed: number;
};

/** Raio das figuras grandes, por dentro das runas. As pequenas vão quase até o aro. */
const R = 32.5;

const FIGURES: Record<SealFigure, Figure> = {
  heptagram: { lines: [starPath(7, 3, R)], nodes: starTips(7, R), seed: 0 },
  octagram: { lines: [starPath(8, 3, R)], nodes: starTips(8, R), seed: 3 },
  // Três órbitas inclinadas, cada uma com o seu astro
  orbits: {
    lines: ['M-32.5 0A32.5 13 0 1 0 32.5 0A32.5 13 0 1 0 -32.5 0', 'M-16.25 -28.15A32.5 13 60 1 0 16.25 28.15A32.5 13 60 1 0 -16.25 -28.15', 'M16.25 -28.15A32.5 13 120 1 0 -16.25 28.15A32.5 13 120 1 0 16.25 -28.15'],
    nodes: [[-32.5, 0], [16.25, 28.15], [16.25, -28.15]],
    seed: 5,
  },
  // Um vão entre dois arcos que não se tocam
  gate: { lines: ['M-8 -31.5A32.5 32.5 0 0 0 -8 31.5', 'M8 -31.5A32.5 32.5 0 0 1 8 31.5', starPath(4, 1, R)], nodes: starTips(4, R), seed: 7 },
  triangle: { lines: [starPath(3, 1, 39)], seed: 1 },
  hexagram: { lines: [starPath(6, 2, 39)], seed: 2 },
  square: { lines: [starPath(8, 2, 39)], seed: 4 },
};

const RUNE_COUNT = 18;
const DEGREES = degreePath(72, 6, 45.2, 48.4);
const CARDINALS = starTips(4, 1).map(([x, y]) => {
  // Uma ponta de lança em cada direção: sai do aro e volta
  const at = (radius: number, side: number) => `${(x * radius - y * side).toFixed(2)} ${(y * radius + x * side).toFixed(2)}`;
  return `M${at(54.5, 0)}L${at(48.5, 2.6)}L${at(45.4, 0)}L${at(48.5, -2.6)}Z`;
}).join('');

/**
 * Selo de um botão `.seal-button`: um medalhão com aro de latão fundido e um prato de obsidiana.
 * Adormecido, a figura é só um risco de latão; apontado, ela se traça de luz e gira contra as
 * runas. Ao clicar, o prato afunda dentro do aro e solta um anel de luz.
 */
export default function Seal({ figure, icon, isSmall = false, isLead = false, badge }: SealProps) {
  const { lines, nodes = [], seed } = FIGURES[figure];
  const burstRef = useRef<HTMLSpanElement>(null);

  // O clique vale para o mouse, o Enter e o Espaço. Pelo CSS, o anel sairia também ao só passar por cima
  useEffect(() => {
    const burst = burstRef.current!;
    const button = burst.closest('.seal-button');
    const release = () => {
      if (button?.getAttribute('aria-disabled') === 'true' || document.documentElement.dataset.motion === 'reduced') return;
      burst.animate(
        [{ opacity: 0.9, transform: 'scale(0.88)' }, { opacity: 0, transform: 'scale(1.4)' }],
        { duration: 560, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
    };
    button?.addEventListener('click', release);
    return () => button?.removeEventListener('click', release);
  }, []);

  return (
    <span className={`seal ${isSmall ? 'is-small' : ''} ${isLead ? 'is-lead' : ''}`} aria-hidden="true">
      <span className="seal-aura" />
      <span className="seal-rim" />
      <svg className="seal-marks" viewBox="-50 -50 100 100">
        {!isSmall && <path d={DEGREES} />}
        {isLead && !isSmall && <path className="seal-cardinals" d={CARDINALS} />}
      </svg>
      <span className="seal-core">
        <span className="seal-plate" />
        {!isSmall && <svg className="seal-runes" viewBox="-50 -50 100 100"><path d={runePath(RUNE_COUNT, seed)} /></svg>}
        <svg className="seal-lines" viewBox="-50 -50 100 100">
          {!isSmall && <circle className="seal-circle" r="34.4" />}
          <g className="seal-figure">
            {!isSmall && <circle className="seal-circle is-inner" r="21.5" />}
            {lines.map((d) => <path key={d} d={d} />)}
            {/* A mesma figura, de luz: o traço corre por ela */}
            {lines.map((d) => <path key={`${d} lit`} className="is-lit" d={d} pathLength={1} />)}
            {!isSmall && nodes.map(([x, y]) => <circle key={`${x} ${y}`} className="seal-node" cx={x} cy={y} r="1.9" />)}
          </g>
        </svg>
        <span className="seal-sheen" />
        <span className="seal-icon">{icon}</span>
      </span>
      <span ref={burstRef} className="seal-burst" />
      {badge}
    </span>
  );
}
