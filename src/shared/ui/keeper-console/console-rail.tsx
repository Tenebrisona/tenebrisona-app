import { useId, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { Mood } from '../abyss/scene';
import { BEADS, DRAWN_PITCH, RAIL_SAG, alongRail, beadPlaces, degreePaths, linePath, pointAt, railCurve } from './rail-geometry';
import type { RailSize } from './rail-geometry';

type ConsoleRailProps = {
  isMain: boolean;
  /** Posição do selo apontado na fila, ou null. */
  pointed: number | null;
  aura: Mood | null;
};

/**
 * O trilho graduado em que os selos estão presos. Com um selo apontado, a luz dele corre pelo
 * trilho, e as contas deslizam para perto. Na dock, as contas se recolhem ao meio: na volta ao
 * menu, elas se espalham de novo.
 */
export default function ConsoleRail({ isMain, pointed, aura }: ConsoleRailProps) {
  const metalId = useId();
  const railRef = useRef<HTMLSpanElement>(null);
  const sizeRef = useRef<RailSize | null>(null);
  const placesRef = useRef<number[]>(BEADS);

  const placeBeads = (places: number[]) => {
    const size = sizeRef.current;
    if (!size) return;
    const curve = railCurve(size);
    railRef.current!.querySelectorAll<SVGGElement>('.rail-bead').forEach((bead, i) => {
      const { x, y, angle } = pointAt(curve, alongRail(curve, places[i] * size.pitch));
      bead.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(4)}rad) scale(${(size.pitch / DRAWN_PITCH).toFixed(3)})`;
    });
  };

  useLayoutEffect(() => {
    const rail = railRef.current!;
    const metal = rail.querySelector('linearGradient')!;
    const draw = (selector: string, path: string) => rail.querySelectorAll(selector).forEach((node) => node.setAttribute('d', path));
    // `contentRect` não conta o transform da viagem entre o menu e a dock
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const size = { width, pitch: height / RAIL_SAG };
      sizeRef.current = size;
      metal.setAttribute('x1', String(-width / 2));
      metal.setAttribute('x2', String(width / 2));
      const curve = railCurve(size);
      const { fine, long } = degreePaths(curve, size);
      draw('.rail-line', linePath(curve));
      draw('.rail-fine', fine);
      draw('.rail-long', long);
      placeBeads(placesRef.current);
    });
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    placesRef.current = isMain ? beadPlaces(pointed) : BEADS.map((bead) => bead * 0.4);
    placeBeads(placesRef.current);
  }, [isMain, pointed]);

  return (
    <span
      ref={railRef}
      className={`console-rail ${pointed === null ? '' : 'is-lit'} ${aura ? `is-${aura}` : ''}`}
      data-morph="arc"
      // Sem selo apontado, a luz se apaga onde está, e a próxima sai dali
      style={pointed === null ? undefined : ({ '--light-at': pointed - 1.5 } as CSSProperties)}
      aria-hidden="true"
    >
      <svg>
        <defs>
          {/* Latão escovado: faixas claras e escuras ao longo do metal, que some nas pontas */}
          <linearGradient id={metalId} gradientUnits="userSpaceOnUse">
            {[[0, 0], [0.13, 0.9, 'dim'], [0.24, 1], [0.31, 1, 'bright'], [0.38, 1], [0.46, 1, 'dim'], [0.52, 1, 'bright'], [0.6, 1], [0.68, 1, 'dim'], [0.75, 1, 'bright'], [0.87, 0.9, 'dim'], [1, 0]].map(
              ([offset, opacity, shade]) => (
                <stop key={offset} offset={offset} stopOpacity={opacity} stopColor={`var(--color-brass${shade ? `-${shade}` : ''})`} />
              ),
            )}
          </linearGradient>
        </defs>
        <g stroke={`url(#${CSS.escape(metalId)})`}>
          <path className="rail-fine" />
          <path className="rail-long" />
          <path className="rail-line" />
        </g>
        {BEADS.map((bead) => (
          <g key={bead} className="rail-bead">
            <path d="M0 -8V13" />
            <circle r="4.5" />
            <circle className="is-shine" cx="-1.2" cy="-1.5" r="1.3" />
          </g>
        ))}
      </svg>
      <svg className="rail-light">
        <path className="rail-fine" />
        <path className="rail-long" />
        <path className="rail-line" />
      </svg>
    </span>
  );
}
