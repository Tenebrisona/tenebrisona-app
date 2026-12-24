import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** Marca o palco enquanto o cursor está parado sobre uma tela que acabou de chegar. O CSS lê em `:hover`. */
const STILL = 'data-still';

/**
 * O que a pessoa usou por último, para uma troca de tela não acender nada sozinha: devolver o foco
 * depois de um clique não desenha o anel, e o cursor parado não aponta o que apareceu debaixo dele.
 */
export function useLastInput(stage: RefObject<HTMLElement | null>) {
  const isKeyboard = useRef(false);
  const pointer = useRef({ x: NaN, y: NaN });

  useEffect(() => {
    const listening = new AbortController();
    const options = { capture: true, passive: true, signal: listening.signal };
    const follow = ({ screenX: x, screenY: y }: PointerEvent) => {
      if (x === pointer.current.x && y === pointer.current.y) return;
      pointer.current = { x, y };
      stage.current?.removeAttribute(STILL);
    };
    window.addEventListener('pointermove', follow, options);
    window.addEventListener('pointerdown', (e) => {
      isKeyboard.current = false;
      follow(e);
    }, options);
    window.addEventListener('keydown', () => {
      isKeyboard.current = true;
    }, options);
    return () => listening.abort();
  }, [stage]);

  /** Dá o foco. O anel só aparece para quem está no teclado. */
  const giveFocus = useCallback((node: HTMLElement | null | undefined) => node?.focus({ focusVisible: isKeyboard.current }), []);
  /** Até o cursor andar, o que está debaixo dele não conta como apontado. */
  const holdHover = useCallback(() => stage.current?.setAttribute(STILL, ''), [stage]);
  return { giveFocus, holdHover };
}
