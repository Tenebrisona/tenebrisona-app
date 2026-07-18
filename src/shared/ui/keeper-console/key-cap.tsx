import type { ReactNode } from 'react';
import './key-cap.css';

type KeyCapProps = {
  children: ReactNode;
};

/**
 * O corpo de uma tecla física, dentro de um botão `.key-button`: o chanfro, que fica
 * parado, e a face, que desce sobre ele. Quem se move é o corpo; o botão não sai do
 * lugar, para o alvo não fugir do cursor.
 */
export default function KeyCap({ children }: KeyCapProps) {
  return (
    <span className="key-cap">
      <span className="key-base" />
      <span className="key-face">
        {children}
        <span className="key-sheen" />
      </span>
    </span>
  );
}
