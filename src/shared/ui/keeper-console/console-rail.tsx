import { useId, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { ECLIPSE } from '../abyss/scene';
import type { Mood, Scene } from '../abyss/scene';
import { BEADS, DRAWN_PITCH, RAIL_SAG, RING_RADIUS, alongRest, beadPlaces, curveAt, degreePaths, linePath, pointAt, restCurve } from './rail-geometry';
import type { RailSize, Ring } from './rail-geometry';

type ConsoleRailProps = {
  scene: Scene;
  isMain: boolean;
  /** Posição do selo apontado na fila, ou null. */
  pointed: number | null;
  aura: Mood | null;
};

/** O anel chega girando, como um instrumento que procura a posição. */
const RING_SPIN = -1.1;

/**
 * O trilho graduado em que os selos estão presos. Na abertura ele nasce como um anel em volta do
 * eclipse, que se abre no alto, se desenrola e desce até o lugar. Com um selo apontado, a luz dele
 * corre pelo trilho, e as contas deslizam para perto. Na dock, as contas se recolhem ao meio: na
 * volta ao menu, elas se espalham de novo.
 */
export default function ConsoleRail({ scene, isMain, pointed, aura }: ConsoleRailProps) {
  const metalId = useId();
  const railRef = useRef<HTMLSpanElement>(null);
  const sizeRef = useRef<RailSize | null>(null);
  const placesRef = useRef<number[]>(BEADS);

  const placeBeads = (places: number[]) => {
    const size = sizeRef.current;
    if (!size) return;
    const rest = restCurve(size);
    railRef.current!.querySelectorAll<SVGGElement>('.rail-bead').forEach((bead, i) => {
      const { x, y, angle } = pointAt(rest, alongRest(size, places[i]));
      bead.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(4)}rad) scale(${(size.pitch / DRAWN_PITCH).toFixed(3)})`;
    });
  };

  useLayoutEffect(() => {
    const rail = railRef.current!;
    const lines = rail.querySelectorAll('.rail-line');
    const fines = rail.querySelectorAll('.rail-fine');
    const longs = rail.querySelectorAll('.rail-long');
    const metal = rail.querySelector('linearGradient')!;
    let ring: Ring | null = null;
    let drawn = '';

    const draw = () => {
      const size = sizeRef.current;
      if (!size) return;
      const { ring: share, unroll } = scene.frame.intro;
      const key = `${share} ${unroll}`;
      if (key === drawn) return;
      drawn = key;
      let curve = restCurve(size);
      if (unroll < 1) {
        // Medido uma vez: durante a abertura nada muda de lugar, a não ser que a janela mude de tamanho
        if (!ring) {
          const stage = rail.closest('.app-stage')!.getBoundingClientRect();
          ring = { y: stage.top + stage.height * ECLIPSE.top - rail.getBoundingClientRect().top, radius: stage.height * ECLIPSE.radius * RING_RADIUS };
        }
        curve = curveAt(size, ring, unroll, RING_SPIN * (1 - share) ** 2);
      }
      const line = linePath(curve, share);
      const { fine, long } = degreePaths(curve, size, share);
      lines.forEach((path) => path.setAttribute('d', line));
      fines.forEach((path) => path.setAttribute('d', fine));
      longs.forEach((path) => path.setAttribute('d', long));
    };

    // `contentRect` não conta o transform da viagem entre o menu e a dock
    const observer = new ResizeObserver(([{ contentRect }]) => {
      sizeRef.current = { width: contentRect.width, pitch: contentRect.height / RAIL_SAG };
      metal.setAttribute('x1', String(-contentRect.width / 2));
      metal.setAttribute('x2', String(contentRect.width / 2));
      ring = null;
      drawn = '';
      draw();
      placeBeads(placesRef.current);
    });
    observer.observe(rail);
    const unsubscribe = scene.subscribe(draw);
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [scene]);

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
