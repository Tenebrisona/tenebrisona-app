import { useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { t } from '../../i18n';
import { useLocale } from '../../i18n/use-locale';
import type { Mood, Scene } from '../abyss/scene';
import Seal from '../seal/seal';
import ConsoleMorph from './console-morph';
import ConsoleTentacle from './console-tentacle';
import './keeper-console.css';

export type ConsoleItemData = {
  id: string;
  icon: ReactNode;
  /** Movimento do ícone quando a opção é apontada. */
  iconEffect: 'lens' | 'cover' | 'dial' | 'vortex';
  /** A luz do selo. */
  aura: Mood;
  label: string;
  /** O que pede atenção lá dentro; mostra o selo "!". */
  alert?: string | null;
  /** Só no menu principal. */
  isHomeOnly?: boolean;
  onClick: () => void;
};

type KeeperConsoleProps = {
  /** A cena do fundo: o tentáculo que segura os selos anda no relógio e na luz dela. */
  scene: Scene;
  items: ConsoleItemData[];
  /** null no menu principal; nos módulos, o console vira uma barra de ícones. */
  activeId: string | null;
  isReduced: boolean;
  /** Opção apontada pelo cursor ou pelo foco, ou null. */
  onHighlight: (id: string | null) => void;
};

/** As setas percorrem os selos em círculo; o Tab continua passando por todas. */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const keys = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([inert])')];
  const at = keys.indexOf(document.activeElement as HTMLElement);
  if (at === -1) return;
  e.preventDefault();
  keys[(at + step + keys.length) % keys.length].focus();
}

export default function KeeperConsole({ scene, items, activeId, isReduced, onHighlight }: KeeperConsoleProps) {
  const locale = useLocale();
  const isMain = activeId === null;
  // Só vale na tela em que foi apontado: na volta ao menu, um cursor parado não acende o tentáculo
  const [pointed, setPointed] = useState<{ id: string | null; screen: string | null }>({ id: null, screen: null });
  const at = isMain && pointed.screen === activeId ? items.findIndex(({ id }) => id === pointed.id) : -1;

  const highlight = (id: string | null) => {
    if (id !== pointed.id || activeId !== pointed.screen) setPointed({ id, screen: activeId });
    onHighlight(id);
  };

  const handleFocus = (e: FocusEvent<HTMLButtonElement>, id: string) => {
    if (e.currentTarget.matches(':focus-visible')) highlight(id);
  };

  /** O cursor e o foco podem estar em selos diferentes: quando um sai, vale o outro. */
  const release = (button: HTMLButtonElement, other: ':hover:not([data-still] *)' | ':focus-visible') => {
    const left = button.parentElement?.querySelector(`.console-item${other}`);
    highlight(left ? left.id.replace('console-', '') : null);
  };

  return (
    <ConsoleMorph isMain={isMain} isReduced={isReduced} label={t('home.console')} onKeyDown={moveFocus}>
      <span className="console-floor" data-morph="floor" aria-hidden="true" />
      {items.map((item, index) => {
        const isAway = !isMain && item.isHomeOnly === true;
        // Selo e nome num corpo só: os dois encolhem e crescem juntos, e o botão nunca tem transform
        const body = (
          <span className="console-body" data-morph={item.id}>
            <Seal
              icon={<span className={`console-icon is-${item.iconEffect}`}>{item.icon}</span>}
              seed={index * 3}
              isSmall={!isMain}
              badge={item.alert && <span className="console-alert">!</span>}
            />
            {/* Outro idioma é outro texto: ele se desfaz e volta escrito de novo */}
            <span key={locale} className="console-text">
              <span className="console-label">{item.label}</span>
            </span>
          </span>
        );
        return (
          <button
            key={item.id}
            id={`console-${item.id}`}
            type="button"
            // Nos módulos não há saída a um clique perdido: fica só o lugar de onde o selo sai e para onde volta.
            // O botão é o mesmo, e não outro elemento: recriado, o selo e o nome dele piscariam na troca
            inert={isAway}
            className={`console-item seal-button is-${item.aura} ${isAway ? 'is-away' : ''}`}
            style={{ '--item-in': `var(--console-item-${index}, 1)` } as CSSProperties}
            data-ui-sound="key"
            onClick={item.onClick}
            // E não ao entrar: uma tela nova debaixo do cursor parado também dispara a entrada
            onPointerMove={() => highlight(item.id)}
            onPointerLeave={(e) => release(e.currentTarget, ':focus-visible')}
            onFocus={(e) => handleFocus(e, item.id)}
            onBlur={(e) => release(e.currentTarget, ':hover:not([data-still] *)')}
            aria-label={isMain ? undefined : [item.label, item.alert].filter(Boolean).join('. ')}
            aria-current={item.id === activeId ? 'page' : undefined}
          >
            {body}
            {item.alert && isMain && <span className="visually-hidden"> {item.alert}</span>}
            {!isMain && <span className="console-tooltip" aria-hidden="true">{item.label}</span>}
          </button>
        );
      })}
      <ConsoleTentacle scene={scene} isReduced={isReduced} pointed={at === -1 ? null : at} />
    </ConsoleMorph>
  );
}
