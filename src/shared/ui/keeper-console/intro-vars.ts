import type { CSSProperties } from 'react';
import type { IntroPose } from '../abyss/intro-timeline';

/** O que o CSS do console e dos cantos lê da abertura: a mesma conta no primeiro desenho e em cada quadro. */
export function introVars({ dock, dockItems }: Pick<IntroPose, 'dock' | 'dockItems'>): CSSProperties {
  return Object.fromEntries([
    ['--console-in', String(dock)],
    ...dockItems.map((value, i) => [`--console-item-${i}`, String(value)]),
  ]);
}
