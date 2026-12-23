import { motion } from 'motion/react';
import type { CSSProperties, FocusEvent, ReactNode } from 'react';
import SoundWave from './sound-wave';
import './keeper-console.css';

export type ConsoleItemData = {
  id: string;
  icon: ReactNode;
  /** Movimento do ícone quando a opção é apontada. */
  iconEffect: 'lens' | 'clasp' | 'gear';
  label: string;
  description: string;
  onClick: () => void;
};

type KeeperConsoleProps = {
  items: ConsoleItemData[];
  /** null no menu principal; nos módulos, o console vira uma barra de ícones. */
  activeId: string | null;
  isReduced: boolean;
  /** As linhas ficam frouxas até a abertura terminar. */
  isSlack: boolean;
  /** Opção apontada pelo cursor ou pelo foco, ou null. */
  onHighlight: (id: string | null) => void;
};

export default function KeeperConsole({ items, activeId, isReduced, isSlack, onHighlight }: KeeperConsoleProps) {
  const isMain = activeId === null;
  const transition = isReduced
    ? { duration: 0 }
    : ({ type: 'spring', stiffness: 150, damping: 24 } as const);

  const handleFocus = (e: FocusEvent<HTMLButtonElement>, id: string) => {
    if (e.currentTarget.matches(':focus-visible')) onHighlight(id);
  };

  return (
    <motion.nav
      layout
      transition={transition}
      className={`console-panel ${isMain ? 'is-main' : 'is-dock'}`}
      style={{ borderRadius: 6 }}
      aria-label="Console do Guardião"
    >
      {items.map((item, index) => (
        <motion.button
          key={item.id}
          id={`console-${item.id}`}
          layout="position"
          transition={transition}
          type="button"
          className="console-item"
          onClick={item.onClick}
          onPointerEnter={() => onHighlight(item.id)}
          onPointerLeave={() => onHighlight(null)}
          onFocus={(e) => handleFocus(e, item.id)}
          onBlur={() => onHighlight(null)}
          aria-label={isMain ? undefined : item.label}
          aria-current={item.id === activeId ? 'page' : undefined}
        >
          <span
            className="console-content"
            style={{ '--item-in': `var(--console-item-${index}, 1)` } as CSSProperties}
          >
            <span className={`console-icon is-${item.iconEffect}`} aria-hidden="true">{item.icon}</span>
            {isMain && (
              <span className="console-text">
                <span className="console-label">{item.label}</span>
                <span className="console-description">{item.description}</span>
              </span>
            )}
            <SoundWave isReduced={isReduced} isSlack={isSlack} />
          </span>
          {!isMain && <span className="console-tooltip" aria-hidden="true">{item.label}</span>}
        </motion.button>
      ))}
    </motion.nav>
  );
}
