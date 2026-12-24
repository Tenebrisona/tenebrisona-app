export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  visibility: string;
}

/** Os quadros que levam uma parte do lugar antigo ao novo, com a origem no canto de cima, à esquerda. */
export function morphFrames(from: Place, to: Place): { move: Keyframe[]; fade: Keyframe[] | null } {
  const scale = `scale(${from.width / to.width}, ${from.height / to.height})`;
  return {
    move: [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) ${scale}` }, { transform: 'none' }],
    fade: from.opacity === to.opacity ? null : [
      { opacity: from.opacity, visibility: from.visibility },
      { opacity: to.opacity, visibility: to.visibility },
    ],
  };
}
