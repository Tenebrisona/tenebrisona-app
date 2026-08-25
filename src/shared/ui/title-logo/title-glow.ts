interface Shadow {
  y: number;
  blur: number;
  color: string;
}

export interface Lettering {
  text: string;
  family: string;
  /** Altura da letra, em pixels, no tamanho em que se vê. */
  em: number;
  /** Espaço entre as letras, em alturas da letra. */
  spacing: number;
}

export interface TitleGlow {
  shadow: HTMLCanvasElement;
  heat: HTMLCanvasElement;
}

/** Quanto o desenho passa da letra em cada lado, em alturas dela, para o borrão caber inteiro. É o `inset` do CSS. */
export const GLOW_MARGIN = 1.5;

/** Em alturas da letra. O primeiro fica por cima, como em `text-shadow`. */
const SHADOW: Shadow[] = [
  { y: 0.04, blur: 0.12, color: 'rgba(4, 10, 11, 0.9)' },
  { y: 0.08, blur: 0.4, color: 'rgba(4, 10, 11, 0.7)' },
  { y: 0.1, blur: 0.9, color: 'rgba(4, 10, 11, 0.6)' },
];

/** O calor do eclipse em volta das letras. */
const HEAT: Shadow[] = [
  { y: 0, blur: 0.05, color: 'rgba(255, 214, 150, 0.9)' },
  { y: 0, blur: 0.2, color: 'rgba(226, 158, 80, 0.6)' },
  { y: 0, blur: 0.6, color: 'rgba(92, 190, 160, 0.5)' },
];

function draw({ text, family, em, spacing }: Lettering, shadows: Shadow[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const style = () => {
    context.font = `${em}px ${family}`;
    context.letterSpacing = `${em * spacing}px`;
  };
  style();
  const { width, fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text);
  canvas.width = Math.ceil(width + 2 * GLOW_MARGIN * em);
  canvas.height = Math.ceil((1 + 2 * GLOW_MARGIN) * em);
  // Mudar o tamanho apaga também o estilo
  style();
  // A letra fica fora do quadro, e só a sombra dela cai dentro
  const away = canvas.width * 2;
  const baseline = GLOW_MARGIN * em + (em - ascent - descent) / 2 + ascent;
  for (const { y, blur, color } of [...shadows].reverse()) {
    context.shadowColor = color;
    context.shadowBlur = blur * em;
    context.shadowOffsetX = away;
    context.shadowOffsetY = y * em;
    context.fillText(text, GLOW_MARGIN * em - away, baseline);
  }
  return canvas;
}

let last: { key: string; glow: TitleGlow } | null = null;

/**
 * A sombra e o calor do letreiro, já borrados. Em `text-shadow`, borrões deste tamanho são refeitos a cada
 * vez que o letreiro volta à tela ou muda de escala, e param a página por quase um segundo. Aqui são feitos
 * uma vez por tamanho, e ficam guardados enquanto o app está aberto.
 */
export function titleGlow(lettering: Lettering): TitleGlow {
  const key = JSON.stringify(lettering);
  if (last?.key !== key) last = { key, glow: { shadow: draw(lettering, SHADOW), heat: draw(lettering, HEAT) } };
  return last.glow;
}

export function copyInto(target: HTMLCanvasElement, source: HTMLCanvasElement): void {
  target.width = source.width;
  target.height = source.height;
  target.getContext('2d')!.drawImage(source, 0, 0);
}
