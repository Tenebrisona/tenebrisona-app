import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/assets/styles/global.css'
import App from './App.tsx'
import { initMotion } from './state/motion.store.ts'
import { initVolume } from './state/volume.store.ts'

// A preferência de movimento decide se a abertura toca, então precisa chegar antes dela
await Promise.all([initMotion(), initVolume()])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
