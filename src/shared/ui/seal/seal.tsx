import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { degreePath, runePath, starTips } from './seal-geometry';
import './seal.css';

type SealProps = {
  icon: ReactNode;
  /** Onde o anel de runas começa no alfabeto, para dois selos vizinhos não serem iguais. */
  seed?: number;
  /** Sem a faixa de runas nem os graus, que não se leem em tamanho pequeno. Continuam na página, para aparecer aos poucos quando o selo cresce. */
  isSmall?: boolean;
  /** Um aro mais nobre, com os pontos cardeais para fora dele. */
  isLead?: boolean;
  /** Aviso no canto do selo, que se move com ele. */
  badge?: ReactNode;
};

const RUNE_COUNT = 18;
const DEGREES = degreePath(72, 6, 45.2, 48.4);
const CARDINALS = starTips(4, 1).map(([x, y]) => {
  // Uma ponta de lança em cada direção: sai do aro e volta
  const at = (radius: number, side: number) => `${(x * radius - y * side).toFixed(2)} ${(y * radius + x * side).toFixed(2)}`;
  return `M${at(54.5, 0)}L${at(48.5, 2.6)}L${at(45.4, 0)}L${at(48.5, -2.6)}Z`;
}).join('');

/**
 * Selo de um botão `.seal-button`: um medalhão com aro de latão fundido, um prato de obsidiana
 * com um anel de runas e o ícone. Todos são iguais por dentro; apontado, as runas acendem e
 * giram. Ao clicar, o prato afunda dentro do aro e solta um anel de luz.
 */
export default function Seal({ icon, seed = 0, isSmall = false, isLead = false, badge }: SealProps) {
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
        <path d={DEGREES} />
        {isLead && <path className="seal-cardinals" d={CARDINALS} />}
      </svg>
      <span className="seal-core">
        <span className="seal-plate" />
        <svg className="seal-runes" viewBox="-50 -50 100 100"><path d={runePath(RUNE_COUNT, seed)} /></svg>
        <svg className="seal-lines" viewBox="-50 -50 100 100">
          <circle className="seal-circle" />
        </svg>
        <span className="seal-icon">{icon}</span>
      </span>
      <span ref={burstRef} className="seal-burst" />
      {badge}
    </span>
  );
}
