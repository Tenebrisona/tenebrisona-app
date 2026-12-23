import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import './keeper-console.css';

export type ConsoleItemData = {
  id: string;
  icon: ReactNode;
  label: string;
  description: string;
  onClick: () => void;
};

type KeeperConsoleProps = {
  items: ConsoleItemData[];
  /** null no menu principal; nos módulos, o console vira uma barra de ícones. */
  activeId: string | null;
};

export default function KeeperConsole({ items, activeId }: KeeperConsoleProps) {
  const reduceMotion = useReducedMotion();
  const isMain = activeId === null;
  const transition = reduceMotion
    ? { duration: 0 }
    : ({ type: 'spring', stiffness: 260, damping: 30 } as const);

  return (
    <motion.nav
      layout
      transition={transition}
      className={`console-panel ${isMain ? 'is-main' : 'is-dock'}`}
      style={{ borderRadius: 6 }}
      aria-label="Console do Guardião"
    >
      {items.map((item) => (
        <motion.button
          key={item.id}
          layout="position"
          transition={transition}
          type="button"
          className="console-item"
          onClick={item.onClick}
          aria-label={isMain ? undefined : item.label}
          aria-current={item.id === activeId ? 'page' : undefined}
        >
          <span className="console-icon" aria-hidden="true">{item.icon}</span>
          {isMain ? (
            <span className="console-text">
              <span className="console-label">{item.label}</span>
              <span className="console-description">{item.description}</span>
            </span>
          ) : (
            <span className="console-tooltip" aria-hidden="true">{item.label}</span>
          )}
          <PluckedString />
        </motion.button>
      ))}
    </motion.nav>
  );
}

/** Corda sob cada opção: vibra quando a opção recebe o cursor ou o foco. */
function PluckedString() {
  return (
    <svg className="console-string" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 6 C 9 -1, 16 -1, 25 6 S 41 13, 50 6 S 66 -1, 75 6 S 91 13, 100 6" />
    </svg>
  );
}
