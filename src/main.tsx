import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/assets/styles/global.css'
import App from './App.tsx'
import CrashBoundary from './CrashScreen.tsx'
import { loadLocale } from './state/locale.store.ts'
import { useMenuStore } from './state/menu.store.ts'
import { initMotion } from './state/motion.store.ts'
import { initVolume } from './state/volume.store.ts'

// A preferência de movimento decide se a abertura toca, e o idioma, o primeiro texto: precisam chegar antes
await Promise.all([initMotion(), initVolume(), loadLocale(), useMenuStore.getState().load()])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
)
