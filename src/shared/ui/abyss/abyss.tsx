import { useEffect, useRef, useState } from 'react';
import { createDustRenderer } from './dust-renderer';
import { createFallbackRenderer } from './fallback-renderer';
import { createFluidRenderer } from './fluid-renderer';
import type { BackgroundRenderer } from './fluid-renderer';
import type { Scene } from './scene';
import './abyss.css';

/** Por que o fundo completo não está em uso. A tela que mostra isso escreve o texto, no idioma do momento. */
export type WebglProblem = 'refused' | 'lost';

type AbyssProps = {
  scene: Scene;
  /** Com algo por cima, as animações do CSS também param. */
  isCovered: boolean;
  /** `detail` é o nome da placa de vídeo ou, no modo 2D, um WebglProblem. */
  onEngineChange: (engine: 'webgl' | 'canvas2d', detail: string) => void;
};

/** Fundo da tela: fluido em WebGL (ou o reserva em Canvas 2D), poeira e véus. */
export default function Abyss({ scene, isCovered, onEngineChange }: AbyssProps) {
  const fluidRef = useRef<HTMLDivElement>(null);
  const dustRef = useRef<HTMLDivElement>(null);
  // Muda quando o contexto WebGL volta, para montar o fluido de novo
  const [contextVersion, setContextVersion] = useState(0);

  useEffect(() => {
    const container = fluidRef.current;
    if (!container) return;

    let fluid: ReturnType<typeof createFluidRenderer>;
    try {
      fluid = createFluidRenderer();
    } catch (error) {
      console.warn('WebGL unavailable, using the 2D background', error);
      onEngineChange('canvas2d', 'refused' satisfies WebglProblem);
      return mountRenderer(container, scene, createFallbackRenderer());
    }

    onEngineChange('webgl', fluid.gpuName);
    const { canvas } = fluid;
    let unmount = mountRenderer(container, scene, fluid);

    // O fundo reserva fica até o contexto voltar. O canvas perdido sai da página, mas não é destruído.
    const handleContextLost = (e: Event) => {
      e.preventDefault(); // Permite que o contexto seja restaurado
      console.warn('WebGL context lost, using the 2D background');
      onEngineChange('canvas2d', 'lost' satisfies WebglProblem);
      unmount();
      unmount = mountRenderer(container, scene, createFallbackRenderer());
    };
    const handleContextRestored = () => setContextVersion((version) => version + 1);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      unmount();
      fluid.destroy();
    };
  }, [scene, onEngineChange, contextVersion]);

  useEffect(() => {
    if (dustRef.current) return mountRenderer(dustRef.current, scene, createDustRenderer());
  }, [scene]);

  return (
    <div className={`abyss ${isCovered ? 'is-covered' : ''}`} aria-hidden="true">
      <div ref={fluidRef} className="abyss-layer" />
      <div className="abyss-mist" />
      <div ref={dustRef} className="abyss-layer" />
      <div className="abyss-shade" />
      <div className="abyss-vignette" />
    </div>
  );
}

/** Põe o canvas na página e o redesenha a cada quadro da cena e mudança de tamanho. */
function mountRenderer(container: HTMLElement, scene: Scene, renderer: BackgroundRenderer): () => void {
  const resize = () => renderer.resize(container.offsetWidth, container.offsetHeight);
  resize();
  container.appendChild(renderer.canvas);
  const unsubscribe = scene.subscribe((frame) => renderer.draw(frame));

  // Mudar o tamanho apaga o canvas; o desenho imediato evita uma piscada
  const observer = new ResizeObserver(() => {
    resize();
    renderer.draw(scene.frame);
  });
  observer.observe(container);

  return () => {
    observer.disconnect();
    unsubscribe();
    renderer.canvas.remove();
  };
}
