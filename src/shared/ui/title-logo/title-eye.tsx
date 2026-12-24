import { useEffect, useId, useRef } from 'react';
import type { Scene } from '../abyss/scene';
import { eyelids, fibresPath, slitPath } from './title-eye-shapes';

/** Quanto a íris e o brilho da córnea andam. O brilho anda menos: a diferença é o que dá fundo ao olho. */
const GAZE_X = 4.6;
const GAZE_Y = 3.4;
const GLINT_SHARE = 0.32;
/** Entreaberto em repouso; aberto com o olho do eclipse, ou quando uma opção é apontada. */
const RESTING_LID = 0.5;
const FOCUS_LID = 1;
const IRIS_RADIUS = 14;
const PUPIL_HEIGHT = 11;

const FIBRES = [fibresPath(66, 4, 13, 0), fibresPath(52, 6, 13.4, 11), fibresPath(32, 3, 8.5, 5)];
/** Larguras: somadas, clareiam aos poucos para longe da pálpebra. */
const SHADOWS = [13, 11, 9, 7, 5, 3];
const RESTING = eyelids(RESTING_LID);

/** O olho encravado no "o" do letreiro: uma cavidade no osso, o globo, a íris e as pálpebras. */
export default function TitleEye({ scene }: { scene: Scene }) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const find = (name: string) => svgRef.current!.querySelector<SVGElement>(`.title-eye-${name}`)!;
    const [opening, upper, lower] = ['opening', 'upper', 'lower'].map(find);
    // A borda de cima também faz a sombra no globo: traços largos, um dentro do outro
    const shadows = [...svgRef.current!.querySelectorAll<SVGElement>('.title-eye-shadow')];
    const [iris, pupil, glint, ember, rims] = ['iris', 'pupil', 'glint', 'ember', 'rims'].map(find);
    // A maioria dos quadros não muda nada aqui: só se escreve o que mudou
    const written = new Map<SVGElement, string>();
    const write = (node: SVGElement, name: string, value: string) => {
      if (written.get(node) === value) return;
      written.set(node, value);
      node.setAttribute(name, value);
    };

    return scene.subscribe(({ intro, gaze, lid, iris: light, focus, pulse, time }) => {
      const awake = Math.max(lid * Math.min(1, light * 2), focus);
      const arrival = Math.max(0, intro.gleam * 1.6 - 0.6);
      const open = Math.min(1, arrival * (RESTING_LID + (FOCUS_LID - RESTING_LID) * Math.min(1, awake * 1.2)));
      const paths = eyelids(Number(open.toFixed(2)));
      write(opening, 'd', paths.opening);
      write(upper, 'd', paths.upper);
      write(lower, 'd', paths.lower);
      // De todo aberto, as bordas somem na cavidade
      write(rims, 'opacity', (1 - 0.9 * open).toFixed(2));
      for (const shadow of shadows) write(shadow, 'd', paths.upper);

      const [x, y] = [gaze.x * GAZE_X, gaze.y * GAZE_Y];
      write(iris, 'transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      write(glint, 'transform', `translate(${(x * GLINT_SHARE).toFixed(1)} ${(y * GLINT_SHARE).toFixed(1)})`);
      // Mais luz fecha a fenda; o despertar a abre. A respiração é lenta e pequena
      const width = 2.1 + 0.75 * awake + 0.18 * Math.sin(time * 0.9) - 0.5 * pulse;
      write(pupil, 'd', slitPath(Number(width.toFixed(1)), PUPIL_HEIGHT));
      write(ember, 'opacity', (0.55 + 0.25 * awake + 0.2 * pulse).toFixed(1));
    });
  }, [scene]);

  const url = (name: string) => `url(#${id}-${name})`;
  return (
    <svg ref={svgRef} className="title-eye" viewBox="-20 -20 40 40">
      <defs>
        {/* A cavidade: funda no meio, e some antes da borda da letra */}
        <radialGradient id={`${id}-socket`}>
          <stop offset="55%" className="title-eye-dark" />
          <stop offset="88%" className="title-eye-dark" stopOpacity="0.9" />
          <stop offset="100%" className="title-eye-dark" stopOpacity="0" />
        </radialGradient>
        {/* A curva do globo por baixo da pele: clara no alto, e escura em toda a volta */}
        <radialGradient id={`${id}-lid`} cx="46%" cy="24%" r="78%">
          <stop offset="0%" className="title-eye-skin-light" />
          <stop offset="38%" className="title-eye-skin" />
          <stop offset="100%" className="title-eye-skin-dark" />
        </radialGradient>
        <radialGradient id={`${id}-vignette`}>
          <stop offset="62%" className="title-eye-dark" stopOpacity="0" />
          <stop offset="88%" className="title-eye-dark" stopOpacity="0.88" />
          <stop offset="100%" className="title-eye-dark" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-ember`}>
          <stop offset="25%" stopColor="#fff0bf" />
          <stop offset="55%" stopColor="#ffc25e" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#f0912c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-ball`} gradientUnits="userSpaceOnUse" cx="0" cy="1" r="18">
          <stop offset="35%" stopColor="#3a2413" />
          <stop offset="72%" stopColor="#1a0d07" />
          <stop offset="100%" stopColor="#040201" />
        </radialGradient>
        <radialGradient id={`${id}-iris`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={IRIS_RADIUS}>
          <stop offset="12%" stopColor="#ffd27a" />
          <stop offset="42%" stopColor="#d98a2f" />
          <stop offset="72%" stopColor="#8a4316" />
          <stop offset="90%" stopColor="#2c1006" />
          <stop offset="100%" stopColor="#0b0402" />
        </radialGradient>
        <clipPath id={`${id}-opening`}>
          <path className="title-eye-opening" d={RESTING.opening} />
        </clipPath>
      </defs>
      <circle r="19.5" fill={url('socket')} />
      <circle className="title-eye-lid" r="18" fill={url('lid')} />
      <g clipPath={url('opening')}>
        <circle r="18" fill={url('ball')} />
        <g className="title-eye-iris">
          <circle r={IRIS_RADIUS} fill={url('iris')} />
          <path className="title-eye-fibres is-dark" d={FIBRES[1]} />
          <path className="title-eye-fibres" d={FIBRES[0]} />
          <ellipse className="title-eye-ember" rx="5.6" ry="12.4" fill={url('ember')} />
          <path className="title-eye-fibres is-ember" d={FIBRES[2]} />
          <circle className="title-eye-limbus" r={IRIS_RADIUS - 0.6} />
          <path className="title-eye-pupil" d={slitPath(2.1, PUPIL_HEIGHT)} />
        </g>
        {SHADOWS.map((width) => <path key={width} className="title-eye-shadow" d={RESTING.upper} strokeWidth={width} />)}
        <g className="title-eye-glint">
          <path d="M-6.4 -3.4Q-5.6 -6 -2.8 -6.6Q-2.4 -5 -3.4 -3.9Q-4.6 -2.9 -6.4 -3.4Z" />
          <circle cx="4.2" cy="4.6" r="0.8" opacity="0.4" />
        </g>
      </g>
      <g className="title-eye-rims">
        <path className="title-eye-lower" d={RESTING.lower} />
        <path className="title-eye-upper" d={RESTING.upper} />
      </g>
      <circle r="20" fill={url('vignette')} />
    </svg>
  );
}
