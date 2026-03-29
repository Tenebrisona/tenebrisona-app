import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import Abyss from './shared/ui/abyss/abyss.tsx';
import { Scene } from './shared/ui/abyss/scene.ts';
import type { Mood } from './shared/ui/abyss/scene.ts';
import KeeperConsole from './shared/ui/keeper-console/keeper-console.tsx';
import TitleLogo from './shared/ui/title-logo/title-logo.tsx';
import Investigations from './features/investigations/index.tsx'; 
import { useInvestigationStore } from './features/investigations/investigation.store.ts';
import { useSessionLogStore } from './features/investigations/session-log.store.ts';
import Library from './features/liber-azathoth/index.tsx';
import DatabaseAlert from './shared/ui/database-alert/database-alert.tsx';
import type { DatabaseFailure } from './shared/types/ipc.ts';
import Settings from './features/settings/index.tsx';
import Session from './features/session/index.tsx';
import { changeSessionMode } from './features/session/session-mode.ts';
import { AssetPlayer } from './audio/AssetPlayer.ts';
import { PlaylistPlayer } from './audio/PlaylistPlayer.ts';
import { AudioEngine } from './audio/AudioEngine.ts';
import { usePlayingIds } from './audio/usePlayingIds.ts';
import { useAudioStore } from './state/audio.store.ts';
import { flushInvestigators } from './state/investigators.store.ts';
import { useVolumeStore } from './state/volume.store.ts';
import { selectIsReduced, useMotionStore } from './state/motion.store.ts';
import {
  GiMagnifyingGlass,
  GiSecretBook,
  GiGearHammer
} from 'react-icons/gi';
import './App.css';

type ModuleId = 'investigations' | 'library' | 'settings';

const MOODS: Record<string, Mood> = {
  investigations: 'lantern',
  library: 'depths',
  settings: 'ember',
};

// A abertura completa toca uma vez por janela; recarregar a página usa a versão curta
const INTRO_SEEN_KEY = 'intro-seen';
const { setEngine, setFps } = useMotionStore.getState();

function App() {
// Guarda o estado global. null = Menu Principal
  const [activeModule, setActiveModule] = useState<ModuleId | null>(null);
  const activeInvestigation = useInvestigationStore((s) => s.activeInvestigation);
  const closeInvestigation = () => {
    changeSessionMode('prep');
    // Its buttons live in the investigation; the loops have theirs in every one
    PlaylistPlayer.stop();
    useInvestigationStore.getState().setActive(null);
  };
  const isInInvestigation = activeModule === 'investigations' && activeInvestigation !== null;
  const loadAssets = useAudioStore((s) => s.loadAssets);
  const [databaseFailure, setDatabaseFailure] = useState<DatabaseFailure | null>(null);
  const isAnythingPlaying = usePlayingIds().size > 0;

  const isReduced = useMotionStore(selectIsReduced);
  const [scene] = useState(() => new Scene({ isQuick: sessionStorage.getItem(INTRO_SEEN_KEY) !== null }));
  const [isIntroPlaying, setIsIntroPlaying] = useState(!isReduced);
  const consoleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const detach = scene.attach({
      isReduced,
      onFps: setFps,
      onIntroEnd: () => {
        sessionStorage.setItem(INTRO_SEEN_KEY, '1');
        setIsIntroPlaying(false);
      },
    });
    return () => {
      detach();
      setFps(null);
    };
  }, [scene, isReduced]);

  // Enquanto a abertura toca, o console sobe com ela e qualquer clique ou tecla só a acelera
  useEffect(() => {
    if (!isIntroPlaying) return;
    const node = consoleRef.current!;
    const unsubscribe = scene.subscribe(({ intro }) => {
      node.style.setProperty('--console-in', String(intro.dock));
      intro.dockItems.forEach((value, i) => node.style.setProperty(`--console-item-${i}`, String(value)));
    });
    const skip = () => scene.skipIntro();
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', skip);
      node.removeAttribute('style');
    };
  }, [scene, isIntroPlaying]);

  const masterVolume = useVolumeStore((s) => s.master);
  useEffect(() => AudioEngine.setMasterVolume(masterVolume), [masterVolume]);

  useEffect(() => window.api.onBeforeClose(async () => {
    changeSessionMode('prep');
    const results = await Promise.all([useSessionLogStore.getState().flush(), flushInvestigators()]);
    return results.every(Boolean);
  }), []);

  const loadData = useCallback(async () => {
    setDatabaseFailure(await window.api.checkDatabase());
    await loadAssets();
  }, [loadAssets]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- it only sets the state after the answer arrives
  useEffect(() => void loadData(), [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Com um modal aberto, Esc fecha só o modal. Durante o jogo, sair é só pelos botões
      if (e.key !== 'Escape' || isInInvestigation || document.querySelector('dialog[open]')) return;
      setActiveModule(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInInvestigation]);

  const consoleItems = [
    {
      id: 'investigations',
      icon: <GiMagnifyingGlass />,
      iconEffect: 'lens' as const,
      label: 'Investigações',
      description: 'Campanhas e one-shots',
      onClick: () => setActiveModule('investigations'),
    },
    {
      id: 'library',
      icon: <GiSecretBook />,
      iconEffect: 'clasp' as const,
      label: 'Liber Azathoth',
      description: 'Sua biblioteca de sons',
      onClick: () => setActiveModule('library'),
    },
    {
      id: 'settings',
      icon: <GiGearHammer />,
      iconEffect: 'gear' as const,
      label: 'Configurações',
      description: 'Ajustes do aplicativo',
      onClick: () => setActiveModule('settings'),
    },
  ];

  const isMainMenu = activeModule === null;

  // Nos módulos, a cor do fundo acompanha o que está aberto
  const setHighlight = (id: string | null) => scene.setMood(MOODS[id ?? activeModule ?? ''] ?? 'calm');

  useEffect(() => {
    scene.setMood(MOODS[activeModule ?? ''] ?? 'calm');
  }, [scene, activeModule]);

  // Os módulos cobrem o fundo, então ele para e deixa a GPU livre. Configurações mede os quadros dele
  const isSceneCovered = activeModule !== null && activeModule !== 'settings';
  useEffect(() => scene.setCovered(isSceneCovered), [scene, isSceneCovered]);

  return (
    <MotionConfig reducedMotion={isReduced ? 'always' : 'never'}>
    <div
      className="app"
      // Sem isto, soltar um arquivo fora da biblioteca troca a página do app pelo arquivo
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <Abyss scene={scene} isCovered={isSceneCovered} onEngineChange={setEngine} />
      <div className={`app-dim ${isMainMenu ? '' : 'is-on'}`} />

      {/* --- LOGO TENEBRISONA (MENU PRINCIPAL) --- */}
      <AnimatePresence>
        {isMainMenu && (
          <motion.div
            key="title"
            className="home-title"
            // A primeira entrada é da abertura; nas voltas, o título emerge da névoa em meio segundo
            initial={isIntroPlaying ? false : { opacity: 0, scale: 0.94, filter: 'blur(14px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
            exit={{ opacity: 0, scale: 0.9, filter: 'blur(14px)' }}
            transition={{ duration: isReduced ? 0 : 0.55, ease: [0.3, 0, 0.2, 1] }}
          >
            <TitleLogo scene={scene} isReduced={isReduced} />
            <div className="abyss-mist-front" />
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* --- HUD DO MÓDULO --- */}
      <AnimatePresence>
        {!isMainMenu && (
          <motion.div
            key="module"
            className="module-frame"
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: isReduced ? 0 : 0.45, delay: isReduced ? 0 : 0.18, ease: [0.2, 0.7, 0.2, 1] } }}
            exit={{ opacity: 0, y: 20, scale: 0.98, transition: { duration: isReduced ? 0 : 0.25, ease: 'easeIn' } }}
          >
            <div className="module-panel">
              {!isInInvestigation && (
                <nav className="module-bar" aria-label="Navegação do módulo">
                  <button className="module-exit" onClick={() => setActiveModule(null)}>Menu principal</button>
                </nav>
              )}
              {activeModule === 'investigations' && (activeInvestigation ? (
                <Session
                  investigation={activeInvestigation}
                  onClose={closeInvestigation}
                  onExit={() => setActiveModule(null)}
                  onOpenLibrary={() => setActiveModule('library')}
                />
              ) : (
                <Investigations />
              ))}
              {activeModule === 'library' && <Library />}
              {activeModule === 'settings' && <Settings />}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {databaseFailure && <DatabaseAlert failure={databaseFailure} onRetry={() => void loadData()} />}

      {/* O som continua ao trocar de tela, então o controle fica sempre à mão */}
      {isAnythingPlaying && (
        <button
          className="stop-all"
          onClick={() => AssetPlayer.stopAll()}
        >
          ■ Parar tudo
        </button>
      )}

      {/* --- CONSOLE DO GUARDIÃO --- */}
      <div
        ref={consoleRef}
        className={`app-console ${isMainMenu ? 'is-home' : 'is-module'}`}
        inert={isIntroPlaying}
      >
        <div>
          <KeeperConsole
            items={consoleItems}
            activeId={activeModule}
            isReduced={isReduced}
            isSlack={isIntroPlaying}
            onHighlight={setHighlight}
          />
        </div>
      </div>
    </div>
    </MotionConfig>
  )
}

export default App
