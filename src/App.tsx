import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import Balatro from './shared/ui/balatro/balatro.tsx';
import KeeperConsole from './shared/ui/keeper-console/keeper-console.tsx';
import TitleLogo from './shared/ui/title-logo/title-logo.tsx';
import Investigations from './features/investigations/index.tsx'; 
import { useInvestigationStore } from './features/investigations/investigation.store.ts';
import Library from './features/liber-azathoth/index.tsx';
import Soundboard from './features/soundboard/index.tsx';
import { AssetPlayer } from './audio/AssetPlayer.ts';
import { usePlayingIds } from './audio/usePlayingIds.ts';
import { useAudioStore } from './state/audio.store.ts';
import {
  GiMagnifyingGlass,
  GiSecretBook,
  GiGearHammer
} from 'react-icons/gi';
import './App.css';

type ModuleId = 'investigations' | 'library' | 'settings';

function App() {
// Guarda o estado global. null = Menu Principal
  const [activeModule, setActiveModule] = useState<ModuleId | null>(null);
  const activeInvestigation = useInvestigationStore((s) => s.activeInvestigation);
  const closeInvestigation = () => useInvestigationStore.getState().setActive(null);
  const setAssets = useAudioStore((s) => s.setAssets);
  const isAnythingPlaying = usePlayingIds().size > 0;

  useEffect(() => {
    window.api.getAllAssets().then(setAssets);
  }, [setAssets]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Com um modal aberto, Esc fecha só o modal
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setActiveModule(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const consoleItems = [
    {
      id: 'investigations',
      icon: <GiMagnifyingGlass />,
      label: 'Investigações',
      description: 'Campanhas e one-shots',
      onClick: () => setActiveModule('investigations'),
    },
    {
      id: 'library',
      icon: <GiSecretBook />,
      label: 'Liber Azathoth',
      description: 'Sua biblioteca de sons',
      onClick: () => setActiveModule('library'),
    },
    {
      id: 'settings',
      icon: <GiGearHammer />,
      label: 'Configurações',
      description: 'Ajustes do aplicativo',
      onClick: () => setActiveModule('settings'),
    },
  ];

  const reduceMotion = useReducedMotion() ?? false;
  const isMainMenu = activeModule === null;

  return (
    <div 
      className="app"
      onClick={() => setActiveModule(null)} 
      // Sem isto, soltar um arquivo fora da biblioteca troca a página do app pelo arquivo
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <Balatro 
        isRotate={false} 
        mouseInteraction={false} 
        pixelFilter={10000} 
        color1="#0d1b1e" 
        color2="#c0a080" 
        color3="#2f4f4f"
        spinSpeed={3}
        isPaused={reduceMotion}
      />
      <div className="app-veil" />

      {/* --- LOGO TENEBRISONA (MENU PRINCIPAL) --- */}
      <AnimatePresence>
        {isMainMenu && (
          <motion.div
            className="home-title"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <TitleLogo />
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* --- HUD DO MÓDULO --- */}
      <AnimatePresence>
        {!isMainMenu && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: reduceMotion ? 0 : 0.25, ease: 'easeOut' }}
            style={{
              position: 'absolute',
              top: '1rem',
              left: '2rem',
              right: '2rem',
              bottom: '5.25rem',
              backgroundColor: 'rgba(26, 22, 20, 0.95)',
              border: '2px solid #4a3b2c',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 20px 40px rgba(0,0,0,0.8)',
              zIndex: 10
            }}
            onClick={(e) => e.stopPropagation()} 
          >
            <div className="module-panel">
              {activeModule === 'investigations' && (activeInvestigation ? (
                <>
                  <button onClick={closeInvestigation}>← Investigações</button>
                  <h2>{activeInvestigation.title}</h2>
                  <Soundboard />
                </>
              ) : (
                <Investigations />
              ))}
              {activeModule === 'library' && <Library />}
              {activeModule === 'settings' && (
                <>
                  <h2>Configurações</h2>
                  <p>Ainda não há ajustes nesta versão.</p>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* O som continua ao trocar de tela, então o controle fica sempre à mão */}
      {isAnythingPlaying && (
        <button
          className="stop-all"
          onClick={(e) => {
            e.stopPropagation();
            AssetPlayer.stopAll();
          }}
        >
          ■ Parar tudo
        </button>
      )}

      {/* --- CONSOLE DO GUARDIÃO --- */}
      <div className={`app-console ${isMainMenu ? 'is-home' : 'is-module'}`}>
        <div onClick={(e) => e.stopPropagation()}>
          <KeeperConsole items={consoleItems} activeId={activeModule} />
        </div>
      </div>
    </div>
  )
}

export default App
