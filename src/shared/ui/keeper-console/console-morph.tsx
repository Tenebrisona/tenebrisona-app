import { Component, createRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { morphFrames } from './morph-frames';
import type { Place } from './morph-frames';

type ConsoleMorphProps = {
  isMain: boolean;
  isReduced: boolean;
  label: string;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
};

const MORPH = 'console-morph';
const MOVE = { id: MORPH, duration: 440, easing: 'cubic-bezier(0.3, 0, 0.15, 1)' };
/** O que some sai logo; o que chega espera os selos abrirem espaço. */
const LEAVE = { id: MORPH, duration: 180, easing: 'ease-out' };
const ARRIVE = { id: MORPH, duration: 260, delay: 180, easing: 'ease-out', fill: 'backwards' } as const;

const partsOf = (nav: HTMLElement) => nav.querySelectorAll<HTMLElement>('[data-morph]');

function placeOf(part: HTMLElement): Place {
  const { x, y, width, height } = part.getBoundingClientRect();
  const { opacity, visibility } = getComputedStyle(part);
  return { x, y, width, height, opacity: Number(opacity), visibility };
}

/**
 * A barra do console, que leva cada parte marcada com `data-morph` do lugar antigo ao novo quando
 * o menu vira a dock, e de volta. O layout muda de uma vez, e só o desenho se atrasa: o alvo do
 * clique, a dica e as medidas já são os finais desde o primeiro quadro. Interrompida, a ida
 * continua de onde está.
 *
 * É uma classe porque só `getSnapshotBeforeUpdate` lê a página antes de o React mudá-la.
 */
export default class ConsoleMorph extends Component<ConsoleMorphProps> {
  private readonly nav = createRef<HTMLElement>();

  getSnapshotBeforeUpdate(previous: ConsoleMorphProps): Map<string, Place> | null {
    if (previous.isMain === this.props.isMain || this.props.isReduced) return null;
    return new Map([...partsOf(this.nav.current!)].map((part) => [part.dataset.morph!, placeOf(part)]));
  }

  componentDidUpdate(_props: ConsoleMorphProps, _state: unknown, before: Map<string, Place> | null) {
    if (!before) return;
    const parts = [...partsOf(this.nav.current!)];
    for (const part of parts) {
      for (const animation of part.getAnimations()) if (animation.id === MORPH) animation.cancel();
    }
    // Primeiro todas as medidas, e só depois as animações: intercaladas, cada uma refaria o layout
    const moves = parts.map((part) => ({ part, from: before.get(part.dataset.morph!), to: placeOf(part) }));
    for (const { part, from, to } of moves) {
      if (!from) continue;
      const { move, fade } = morphFrames(from, to);
      part.animate(move, MOVE);
      if (fade) part.animate(fade, to.opacity > from.opacity ? ARRIVE : LEAVE);
    }
  }

  render() {
    const { isMain, label, onKeyDown, children } = this.props;
    return (
      <nav ref={this.nav} className={`console-panel ${isMain ? 'is-main' : 'is-dock'}`} aria-label={label} onKeyDown={onKeyDown}>
        {children}
      </nav>
    );
  }
}
