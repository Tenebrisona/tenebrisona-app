import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ECLIPSE } from '../abyss/scene';
import type { Scene } from '../abyss/scene';
import { HIDING_SEALS, Tentacle } from './tentacle';
import { createSimpleTentacleRenderer, createTentacleRenderer } from './tentacle-renderer';
import type { Hole, TentacleRenderer } from './tentacle-renderer';

type ConsoleTentacleProps = {
  scene: Scene;
  isReduced: boolean;
  /** Posição do selo apontado na fila, ou null. */
  pointed: number | null;
};

/** O selo muda de tamanho numa mola do CSS; depois deste tempo ela já parou. */
const SEAL_SETTLES_MS = 700;

/**
 * O braço da criatura do eclipse que segura os selos. É uma tela só, na frente do console: onde ele
 * passa por trás de um selo, o desenho tem um furo do tamanho do selo. Anda no relógio da cena, e
 * por isso também para durante a troca de telas e debaixo de um módulo.
 */
export default function ConsoleTentacle({ scene, isReduced, pointed }: ConsoleTentacleProps) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const [tentacle] = useState(() => new Tentacle());
  const drawRef = useRef(() => {});
  const movingUntilRef = useRef(0);
  // Muda quando o contexto WebGL volta, para montar o desenho de novo
  const [contextVersion, setContextVersion] = useState(0);

  useLayoutEffect(() => {
    const box = boxRef.current!;
    const panel = box.parentElement!;
    let seals: HTMLElement[] = [];
    let scales = [1, 1, 1, 1];
    let eclipse = { x: 0, y: 0 };

    // Sem WebGL, o mesmo braço em desenho simples
    let detailed: TentacleRenderer | null = null;
    try {
      detailed = createTentacleRenderer();
    } catch (error) {
      console.warn('WebGL unavailable, using the simple tentacle', error);
    }
    let renderer = detailed ?? createSimpleTentacleRenderer();

    // Só com o console no menu: na dock os selos estão em outro lugar, e ninguém vê o braço.
    // As medidas são de offset*, que não conta o transform da viagem entre os dois
    const place = () => {
      if (!panel.classList.contains('is-main')) return;
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = box;
      seals = [...panel.querySelectorAll<HTMLElement>('.console-body')];
      tentacle.place(
        seals.map((seal) => {
          const button = seal.offsetParent as HTMLElement;
          const r = seal.offsetWidth / 2;
          return { x: button.offsetLeft + seal.offsetLeft + r - left, y: button.offsetTop + seal.offsetTop + r - top, r };
        }),
        width,
      );
      const stage = box.closest('.app-stage')!.getBoundingClientRect();
      eclipse = { x: width / 2, y: stage.top + stage.height * ECLIPSE.top - box.getBoundingClientRect().top };
      renderer.resize(width, height);
    };

    const draw = (dt: number) => {
      if (tentacle.seals.length === 0) return;
      const { intro, palette, pointer, pulse } = scene.frame;
      if (performance.now() < movingUntilRef.current) scales = seals.map((seal) => Number(getComputedStyle(seal.firstElementChild!).scale) || 1);
      tentacle.step({ dt, reach: intro.reach, pulse, pointer });
      const holes = HIDING_SEALS.map((i): Hole => {
        const { x, y, r } = tentacle.seals[i];
        const solid = intro.dockItems[i];
        // Um pouco menor que o aro, para não sobrar um fio de fundo. Na abertura, o selo cresce até o tamanho dele
        return [x, y, r * 0.985 * scales[i] * (0.55 + 0.45 * solid), solid];
      });
      renderer.draw(tentacle, { palette, eclipse, corona: intro.corona, pulse, holes });
    };
    drawRef.current = () => draw(0);

    const show = (next: TentacleRenderer) => {
      renderer.canvas.remove();
      renderer = next;
      box.append(next.canvas);
      place();
    };
    show(renderer);

    // O desenho simples fica até o contexto voltar. O canvas perdido sai da página, mas não é destruído
    const handleContextLost = (e: Event) => {
      e.preventDefault(); // Permite que o contexto seja restaurado
      show(createSimpleTentacleRenderer());
      draw(0);
    };
    const handleContextRestored = () => setContextVersion((version) => version + 1);
    detailed?.canvas.addEventListener('webglcontextlost', handleContextLost);
    detailed?.canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const unsubscribe = scene.subscribe((frame) => draw(frame.dt));
    // Mudar o tamanho apaga o canvas; o desenho imediato evita uma piscada
    const observer = new ResizeObserver(() => {
      place();
      draw(0);
    });
    observer.observe(box);
    observer.observe(panel);
    return () => {
      detailed?.canvas.removeEventListener('webglcontextlost', handleContextLost);
      detailed?.canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      observer.disconnect();
      unsubscribe();
      renderer.canvas.remove();
      detailed?.destroy();
    };
  }, [scene, tentacle, contextVersion]);

  useEffect(() => {
    tentacle.point(pointed);
    // O furo acompanha o selo enquanto ele cresce ou recua
    movingUntilRef.current = performance.now() + SEAL_SETTLES_MS;
    if (!isReduced) return;
    // A cena está parada: só esta mudança pede um desenho
    tentacle.settle();
    drawRef.current();
  }, [tentacle, pointed, isReduced]);

  return <span ref={boxRef} className="console-tentacle" data-morph="arc" aria-hidden="true" />;
}
