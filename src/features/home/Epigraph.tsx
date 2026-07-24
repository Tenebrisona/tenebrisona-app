import { useLayoutEffect, useRef } from 'react'
import { t } from '../../shared/i18n'
import type { Scene } from '../../shared/ui/abyss/scene'

/** The words in the dark, before anything is seen. Only atmosphere, so screen readers do not hear it. */
export default function Epigraph({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => scene.subscribe(({ intro: { epigraph, stars } }) => {
    const { style } = ref.current!
    style.opacity = String(epigraph)
    style.letterSpacing = `${0.06 + 0.05 * stars}em`
  }), [scene])

  return <p ref={ref} className="home-epigraph" aria-hidden="true">{t('home.epigraph')}</p>
}
