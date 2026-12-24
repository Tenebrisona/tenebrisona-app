import { motion } from 'motion/react';
import type { CSSProperties, FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { t } from '../../i18n';
import { useLocale } from '../../i18n/use-locale';
import type { Mood } from '../abyss/scene';
import Seal from '../seal/seal';
import type { SealFigure } from '../seal/seal';
import SoundWave from './sound-wave';
import './keeper-console.css';

export type ConsoleItemData = {
  id: string;
  icon: ReactNode;
  /** Movimento do ícone quando a opção é apontada. */
  iconEffect: 'lens' | 'cover' | 'dial' | 'vortex';
  /** O desenho do selo, um para cada opção. */
  figure: SealFigure;
  /** A luz do selo. */
  aura: Mood;
  label: string;
  description: string;
  /** O que pede atenção lá dentro; mostra o selo "!". */
  alert?: string | null;
  /** Só no menu principal. */
  isHomeOnly?: boolean;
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

/** As setas percorrem os selos em círculo; o Tab continua passando por todas. */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const keys = [...e.currentTarget.querySelectorAll('button')];
  const at = keys.indexOf(document.activeElement as HTMLButtonElement);
  if (at === -1) return;
  e.preventDefault();
  keys[(at + step + keys.length) % keys.length].focus();
}

export default function KeeperConsole({ items, activeId, isReduced, isSlack, onHighlight }: KeeperConsoleProps) {
  const locale = useLocale();
  const isMain = activeId === null;
  const transition = isReduced
    ? { duration: 0 }
    : ({ type: 'spring', stiffness: 150, damping: 24 } as const);

  const handleFocus = (e: FocusEvent<HTMLButtonElement>, id: string) => {
    if (e.currentTarget.matches(':focus-visible')) onHighlight(id);
  };

  return (
    <nav className={`console-panel ${isMain ? 'is-main' : 'is-dock'}`} aria-label={t('home.console')} onKeyDown={moveFocus}>
      {items.filter(({ isHomeOnly }) => isMain || !isHomeOnly).map((item, index) => (
        <motion.button
          key={item.id}
          id={`console-${item.id}`}
          layout="position"
          transition={transition}
          type="button"
          className={`console-item seal-button is-${item.aura}`}
          data-ui-sound="key"
          style={{ '--item-in': `var(--console-item-${index}, 1)` } as CSSProperties}
          onClick={item.onClick}
          onPointerEnter={() => onHighlight(item.id)}
          onPointerLeave={() => onHighlight(null)}
          onFocus={(e) => handleFocus(e, item.id)}
          onBlur={() => onHighlight(null)}
          aria-label={isMain ? undefined : [item.label, item.alert].filter(Boolean).join('. ')}
          aria-current={item.id === activeId ? 'page' : undefined}
        >
          <Seal
            figure={item.figure}
            icon={<span className={`console-icon is-${item.iconEffect}`}>{item.icon}</span>}
            isSmall={!isMain}
            badge={item.alert && <span className="console-alert">!</span>}
          />
          {isMain && (
            // Outro idioma é outro texto: ele se desfaz e volta escrito de novo
            <span key={locale} className="console-text">
              <span className="console-label">{item.label}</span>{' '}
              <span className="console-description">{item.description}</span>
            </span>
          )}
          <SoundWave isReduced={isReduced} isSlack={isSlack} />
          {item.alert && isMain && <span className="visually-hidden"> {item.alert}</span>}
          {!isMain && <span className="console-tooltip" aria-hidden="true">{item.label}</span>}
        </motion.button>
      ))}
    </nav>
  );
}
