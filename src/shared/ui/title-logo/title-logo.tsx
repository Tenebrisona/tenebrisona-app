import type { CSSProperties } from 'react';
import './title-logo.css';

const LETTERS = [...'Tenebrisona'];

export default function TitleLogo() {
  return (
    <h1 className="title-logo" aria-label="Tenebrisona">
      {LETTERS.map((letter, index) => (
        <span
          key={index}
          className="title-letter"
          style={{ '--i': index } as CSSProperties}
          aria-hidden="true"
        >
          <span className="title-glyph">{letter}</span>
        </span>
      ))}
    </h1>
  );
}
