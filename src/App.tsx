import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import Abyss from './shared/ui/abyss/abyss.tsx';
import { Scene } from './shared/ui/abyss/scene.ts';
import type { Mood } from './shared/ui/abyss/scene.ts';
import KeeperConsole from './shared/ui/keeper-console/keeper-console.tsx';
import type { ConsoleItemData } from './shared/ui/keeper-console/keeper-console.tsx';
import { introVars } from './shared/ui/keeper-console/intro-vars.ts';
import PlaqueButton from './shared/ui/plaque-button/plaque-button.tsx';
import TitleLogo from './shared/ui/title-logo/title-logo.tsx';
import { useLastInput } from './shared/ui/use-last-input.ts';
import { t } from './shared/i18n';
import { useLocale } from './shared/i18n/use-locale.ts';
import FilmGrain from './features/home/FilmGrain.tsx';
import HomeCorners from './features/home/HomeCorners.tsx';
import { pickInvestigation } from './features/home/resume.ts';
import { useAppInfo } from './features/home/useAppInfo.ts';
import Investigations from './features/investigations/index.tsx';
import { useInvestigationStore } from './features/investigations/investigation.store.ts';
import { openInvestigation } from './features/investigations/open-investigation.ts';
import Library from './features/liber-azathoth/index.tsx';
import DatabaseAlert from './shared/ui/database-alert/database-alert.tsx';
import type { DatabaseFailure } from './shared/types/ipc.ts';
import Settings from './features/settings/index.tsx';
import Session from './features/session/index.tsx';
import { changeSessionMode } from './features/session/session-mode.ts';
import { followLobby } from './features/session/vtt-lobby.ts';
import { stopEverything } from './features/session/stop-everything.ts';
import { followVtt } from './state/vtt.store.ts';
import { followWhispers, isWhisperPlaying, leaveWhisperRoom, useWhisperStore } from './state/whisper.store.ts';
import { PlaylistPlayer } from './audio/PlaylistPlayer.ts';
import { AudioEngine } from './audio/AudioEngine.ts';
import { followAudioDevices } from './audio/audio-devices.ts';
import { followDiscord } from './audio/follow-discord.ts';
import { loadDiscord } from './state/discord.store';
import { loadAudioDevices } from './audio/audio-devices.store.ts';
import { MenuMusic } from './audio/MenuMusic.ts';
import { NativeSounds } from './audio/NativeSounds.ts';
import { StingerPools } from './audio/StingerPools.ts';
import { Submix } from './audio/Submix.ts';
import { VoiceDucking } from './audio/VoiceDucking.ts';
import { loadVoiceDucking, useVoiceDuckingStore } from './audio/voice-ducking.store.ts';
import { VoiceModulator } from './audio/VoiceModulator.ts';
import { useIsPlaying } from './audio/usePlayingIds.ts';
import { useMenuAudio } from './audio/useMenuAudio.ts';
import { useChaseStore } from './state/chase.store.ts';
import { useMythosStore } from './state/mythos.store.ts';
import { useAudioStore } from './state/audio.store.ts';
import { flushInvestigators } from './state/investigators.store.ts';
import { loadLocale } from './state/locale.store.ts';
import { useMenuStore } from './state/menu.store.ts';
import { recoverVolume, resetSubmixSession, useVolumeStore } from './state/volume.store.ts';
import type { VolumeState } from './state/volume.store.ts';
import { loadMotionPreference, selectIsReduced, useMotionStore } from './state/motion.store.ts';
import {
  GiEclipse,
  GiEvilBook,
  GiGearHammer,
  GiMagnifyingGlass,
  GiPlainSquare,
  GiPortal
} from 'react-icons/gi';
import { saveEverything } from './save-everything.ts';
import './App.css';

type ModuleId = 'investigations' | 'library' | 'settings';

/** A luz de cada opção: a do seu selo e a que o eclipse ganha com ela. */
const MOODS = {
  investigations: 'lantern',
  library: 'depths',
  settings: 'astral',
  quit: 'dusk',
} as const satisfies Record<string, Mood>;

const moodOf = (id: string | null): Mood => (MOODS as Record<string, Mood>)[id ?? ''] ?? 'calm';

// A abertura completa toca uma vez por janela; recarregar a página usa a versão curta
const INTRO_SEEN_KEY = 'intro-seen';
const { setEngine, setFps } = useMotionStore.getState();

function closeInvestigation() {
  changeSessionMode('prep');
  // Its buttons live in the investigation; the loops have theirs in every one
  PlaylistPlayer.stop();
  leaveWhisperRoom();
  useInvestigationStore.getState().setActive(null);
}

function App() {
  useLocale();
// Guarda o estado global. null = Menu Principal
  const [activeModule, setActiveModule] = useState<ModuleId | null>(null);
  /** O Liber abre já filtrado quando um aviso de arquivo ausente leva até ele. */
  const [showsMissing, setShowsMissing] = useState(false);
  const activeInvestigation = useInvestigationStore((s) => s.activeInvestigation);
  const isInInvestigation = activeModule === 'investigations' && activeInvestigation !== null;
  const { version, hasMenuMusic } = useAppInfo();
  // Só depois de ler o banco: antes, dizer que não há investigação seria um palpite
  const [areInvestigationsKnown, setAreInvestigationsKnown] = useState(false);
  const investigations = useInvestigationStore((s) => s.investigations);
  const lastInvestigationId = useMenuStore((s) => s.lastInvestigationId);
  const resume = areInvestigationsKnown ? pickInvestigation(investigations, lastInvestigationId) : undefined;
  const hasGrain = useMenuStore((s) => s.analogGrainEnabled);
  const isSoundMissing = useAudioStore((s) => s.assets.some(({ missing_flag }) => missing_flag === 1));
  const hasNativeProblem = useSyncExternalStore(NativeSounds.subscribeProblems, () => NativeSounds.getProblems().size > 0);
  const hasStingerProblem = useSyncExternalStore(StingerPools.subscribeProblems, () => StingerPools.getProblems().size > 0);
  const loadAssets = useAudioStore((s) => s.loadAssets);
  const [databaseFailure, setDatabaseFailure] = useState<DatabaseFailure | null>(null);
  const isPushing = useMythosStore((s) => s.isPushing);
  const isWhispering = useWhisperStore(isWhisperPlaying);
  const isChasing = useChaseStore((s) => s.isActive);
  // O suspense de uma rolagem, a perseguição e um sussurro também são som, mas não vêm da biblioteca
  const isAnythingPlaying = useIsPlaying() || isPushing || isWhispering || isChasing;
  const isMicOpen = useSyncExternalStore(VoiceModulator.subscribe, () => ['starting', 'on'].includes(VoiceModulator.getState().mic));
  const isLive = useAudioStore((s) => s.sessionMode === 'live') && isInInvestigation;
  // Nem com uma investigação em pausa atrás do menu, nem onde se testam sons e voz
  useMenuAudio({
    isWanted: activeInvestigation === null && activeModule !== 'library' && !isAnythingPlaying && !isMicOpen,
    isLive,
  });

  const isReduced = useMotionStore(selectIsReduced);
  const [scene] = useState(() => new Scene({ isQuick: sessionStorage.getItem(INTRO_SEEN_KEY) !== null }));
  const [isIntroPlaying, setIsIntroPlaying] = useState(!isReduced);
  const stageRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  /** Para onde o foco volta quando o módulo fecha: o controle que o abriu. */
  const openerId = useRef('');
  const panelRef = useRef<HTMLElement>(null);
  const { giveFocus, holdHover } = useLastInput(stageRef);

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

  // O eclipse pulsa com a música do menu
  useEffect(() => scene.setPulse(MenuMusic.getLevel), [scene]);

  // A mesa virtual pede uma investigação de qualquer tela
  useEffect(() => {
    if (!areInvestigationsKnown) return;
    return followLobby({
      publish: window.api.publishVttLobby,
      onEvent: window.api.onVttEvent,
      open: async (investigation) => {
        const { activeInvestigation: open } = useInvestigationStore.getState();
        if (open?.id !== investigation.id) {
          if (!(await flushInvestigators())) return;
          // Ela sai da tela antes que os investigadores mudem: a linha do tempo dela não pode ver os da outra
          if (open) flushSync(closeInvestigation);
          if (!(await openInvestigation(investigation))) return;
        }
        openerId.current = 'console-investigations';
        setActiveModule('investigations');
      },
    });
  }, [areInvestigationsKnown]);

  const openModule = (id: ModuleId, opener = `console-${id}`) => {
    openerId.current = opener;
    setShowsMissing(false);
    setActiveModule(id);
  };

  /** O mesmo caminho da lista: com um investigador por salvar, reler o banco perderia a mudança. */
  const continueInvestigation = async (): Promise<'opened' | 'pending'> => {
    if (!resume) return 'opened';
    // Quem voltou ao menu sem encerrar a encontra como a deixou
    if (useInvestigationStore.getState().activeInvestigation?.id !== resume.id) {
      if (!(await openInvestigation(resume))) return 'pending';
    }
    openModule('investigations', 'home-continue');
    return 'opened';
  };

  // Venha da lista ou do "Continuar", a que abre é a próxima a continuar
  useEffect(() => useInvestigationStore.subscribe(({ activeInvestigation: now }, { activeInvestigation: before }) => {
    if (!now || now.id === before?.id || now.id === useMenuStore.getState().lastInvestigationId) return;
    useMenuStore.getState().save({ lastInvestigationId: now.id })
      .catch((error: unknown) => console.error('Could not save the last investigation', error));
  }), []);

  // Quem encerra ou troca de investigação não encontra um mudo esquecido. Uma ida ao menu ou ao Liber não encerra nada
  useEffect(() => useInvestigationStore.subscribe(({ activeInvestigation: now }, { activeInvestigation: before }) => {
    if (now?.id !== before?.id) resetSubmixSession();
  }), []);

  // Enquanto a abertura toca, o console sobe com ela e qualquer clique ou tecla só a acelera.
  // Antes da primeira pintura: depois dela, o console piscaria inteiro. O estilo inicial vem no JSX, e sai com a abertura
  useLayoutEffect(() => {
    if (!isIntroPlaying) return;
    const node = stageRef.current!;
    const unsubscribe = scene.subscribe(({ intro }) => {
      for (const [name, value] of Object.entries(introVars(intro))) node.style.setProperty(name, value);
    });
    const skip = () => scene.skipIntro();
    window.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', skip);
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', skip);
    };
  }, [scene, isIntroPlaying]);

  // Fora do estado do React: arrastar o volume renderizaria a tela inteira a cada passo
  useEffect(() => {
    const apply = (volume: VolumeState) => {
      AudioEngine.setMasterVolume(volume.master);
      VoiceModulator.setVolume(volume.voice);
      Submix.apply(volume);
    };
    apply(useVolumeStore.getState());
    return useVolumeStore.subscribe(apply);
  }, []);

  useEffect(() => {
    VoiceDucking.apply(useVoiceDuckingStore.getState());
    void loadVoiceDucking();
    return useVoiceDuckingStore.subscribe(VoiceDucking.apply);
  }, []);

  useEffect(followVtt, []);
  useEffect(followWhispers, []);
  useEffect(followAudioDevices, []);
  useEffect(followDiscord, []);

  useEffect(() => window.api.onBeforeClose(saveEverything), []);

  // Também com o menu na tela: a sessão continua até o Guardião encerrar
  const sessionMode = useAudioStore((s) => s.sessionMode);
  useEffect(() => {
    window.api.keepAwake(sessionMode === 'live')
      .catch((error: unknown) => console.error('Could not keep the screen on', error));
  }, [sessionMode]);

  const loadData = useCallback(async () => {
    const failure = await window.api.checkDatabase();
    setDatabaseFailure(failure);
    if (failure === null) {
      try {
        useInvestigationStore.getState().setInvestigations(await window.api.getInvestigations());
        setAreInvestigationsKnown(true);
      } catch (error) {
        console.error('Could not list the investigations', error);
      }
    }
    await loadAssets();
    return failure === null;
  }, [loadAssets]);

  // Um botão que some leva o foco com ele: quem usa o teclado continua na tela que ficou
  const focusView = () => {
    giveFocus(panelRef.current ?? consoleRef.current?.querySelector<HTMLElement>('button'));
  };

  const retryDatabase = async () => {
    try {
      if (!(await loadData())) return;
      focusView();
      await Promise.all([
        recoverVolume(), loadMotionPreference(), loadVoiceDucking(), loadAudioDevices(), loadLocale(), loadDiscord(), useMenuStore.getState().load(),
      ]);
    } catch (error) {
      console.error('Could not check the database', error);
    }
  };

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

  const consoleItems: ConsoleItemData[] = [
    {
      id: 'investigations',
      aura: MOODS.investigations,
      icon: <GiMagnifyingGlass />,
      iconEffect: 'lens',
      label: t('home.investigations'),
      onClick: () => openModule('investigations'),
    },
    {
      id: 'library',
      aura: MOODS.library,
      icon: <GiEvilBook />,
      iconEffect: 'cover',
      label: t('home.library'),
      alert: isSoundMissing ? t('home.libraryMissing') : hasNativeProblem || hasStingerProblem ? t('home.libraryProblem') : null,
      onClick: () => openModule('library'),
    },
    {
      id: 'settings',
      aura: MOODS.settings,
      icon: <GiGearHammer />,
      iconEffect: 'dial',
      label: t('home.settings'),
      onClick: () => openModule('settings'),
    },
    {
      id: 'quit',
      aura: MOODS.quit,
      icon: <GiPortal />,
      iconEffect: 'vortex',
      label: t('home.quit'),
      isHomeOnly: true,
      onClick: () => void window.api.quitApp(),
    },
  ];

  const isMainMenu = activeModule === null;

  // Nos módulos, a cor do fundo acompanha o que está aberto
  const setHighlight = (id: string | null) => {
    scene.setMood(moodOf(id ?? activeModule));
    // O olho encara a opção, também a escolhida pelo teclado, longe do cursor. O botão já está no lugar
    // final quando recebe o foco: na troca de tela, só o desenho do selo ainda está a caminho
    const box = id === null ? null : document.getElementById(`console-${id}`)?.getBoundingClientRect();
    scene.lookAt(box ? { x: box.x + box.width / 2, y: box.y + box.height / 3 } : null);
  };

  // Antes do efeito que devolve o foco: a opção que o recebe acende a luz dela por cima desta
  useLayoutEffect(() => {
    scene.setMood(moodOf(activeModule));
    scene.lookAt(null);
  }, [scene, activeModule]);

  // O cursor ficou onde estava, e a tela mudou debaixo dele: até ele andar, não aponta nada
  const wasMainMenu = useRef(isMainMenu);
  useLayoutEffect(() => {
    if (wasMainMenu.current !== isMainMenu) holdHover();
    wasMainMenu.current = isMainMenu;
  }, [isMainMenu, holdHover]);

  // Todo módulo cobre o fundo, então ele para e deixa a GPU livre
  useEffect(() => scene.setCovered(!isMainMenu), [scene, isMainMenu]);

  // Abrir um módulo leva o foco para ele, e voltar devolve o foco à opção de onde se saiu
  const previousModule = useRef<ModuleId | null>(null);
  useLayoutEffect(() => {
    const previous = previousModule.current;
    previousModule.current = activeModule;
    if (activeModule === null) {
      // O "Continuar" que abriu some quando a investigação deixa de existir
      if (previous) giveFocus(document.getElementById(openerId.current) ?? document.getElementById(`console-${previous}`));
    } else if (!panelRef.current?.contains(document.activeElement)) {
      giveFocus(panelRef.current);
    }
  }, [activeModule, isInInvestigation, giveFocus]);

  return (
    <MotionConfig reducedMotion={isReduced ? 'always' : 'never'}>
    <div
      className="app"
      // Sem isto, soltar um arquivo fora da biblioteca troca a página do app pelo arquivo
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <Abyss scene={scene} isCovered={!isMainMenu} onEngineChange={setEngine} />
      {hasGrain && <FilmGrain isCovered={!isMainMenu} />}
      <div className={`app-dim ${isMainMenu ? '' : 'is-on'}`} />

      {databaseFailure && (
        <DatabaseAlert failure={databaseFailure} isOpenByDefault={isMainMenu} onRetry={retryDatabase} />
      )}

      <div
        ref={stageRef}
        className={`app-stage ${isMainMenu ? 'is-home' : ''}`}
        style={isIntroPlaying ? introVars(scene.frame.intro) : undefined}
      >
      {/* O som continua ao trocar de tela, então o controle fica sempre à mão e vem antes do conteúdo no Tab */}
      {isAnythingPlaying && (
        <PlaqueButton
          className="stop-all is-dusk"
          icon={<GiPlainSquare />}
          onClick={() => {
            stopEverything();
            focusView();
          }}
        >
          <span className="plaque-label">{t('common.stopAll')}</span>
        </PlaqueButton>
      )}

      {/* --- LOGO TENEBRISONA (MENU PRINCIPAL) --- */}
      {/* O letreiro só se esconde: criado de novo a cada volta, ele seria desenhado bem no meio da troca.
          `transform` inteiro, e não `scale`: só assim quem anima é o compositor, sem redesenhar a cada quadro */}
      <motion.main
        className="home-title"
        inert={!isMainMenu}
        // A primeira entrada é da abertura
        initial={false}
        animate={isMainMenu
          ? {
              visibility: 'visible',
              opacity: 1,
              transform: 'scale(1)',
              transition: { duration: isReduced ? 0 : 0.45, delay: isReduced ? 0 : 0.14, ease: [0.2, 0.7, 0.2, 1], visibility: { duration: 0 } },
            }
          : {
              opacity: 0,
              transform: 'scale(0.95)',
              transition: { duration: isReduced ? 0 : 0.2, ease: 'easeOut' },
              transitionEnd: { visibility: 'hidden' },
            }}
      >
        <TitleLogo scene={scene} isReduced={isReduced} />
      </motion.main>
      
      {/* --- HUD DO MÓDULO --- */}
      <AnimatePresence>
        {!isMainMenu && (
          <motion.div
            key="module"
            className="module-frame"
            initial={{ opacity: 0, transform: 'translateY(28px) scale(0.97)' }}
            animate={{
              opacity: 1,
              transform: 'translateY(0px) scale(1)',
              transition: { duration: isReduced ? 0 : 0.36, delay: isReduced ? 0 : 0.14, ease: [0.2, 0.7, 0.2, 1] },
            }}
            exit={{ opacity: 0, transform: 'translateY(20px) scale(0.98)', transition: { duration: isReduced ? 0 : 0.2, ease: 'easeIn' } }}
          >
            <main ref={panelRef} className="module-panel" tabIndex={-1}>
              {activeModule === 'investigations' && (activeInvestigation ? (
                <Session
                  investigation={activeInvestigation}
                  onClose={closeInvestigation}
                  onExit={() => setActiveModule(null)}
                  onOpenLibrary={() => openModule('library')}
                  onFindMissing={() => {
                    openModule('library');
                    setShowsMissing(true);
                  }}
                />
              ) : (
                <Investigations />
              ))}
              {activeModule === 'library' && <Library showsMissing={showsMissing} />}
              {activeModule === 'settings' && (
                <Settings databaseFailure={databaseFailure} hasMenuMusic={hasMenuMusic} />
              )}
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ao lado do console, não rola com o conteúdo. A sessão tem o seu */}
      {!isMainMenu && !isInInvestigation && (
        <PlaqueButton className="back-to-menu" icon={<GiEclipse />} onClick={() => setActiveModule(null)}>
          <span className="plaque-label">{t('common.mainMenu')}</span>
        </PlaqueButton>
      )}

      {/* --- CONSOLE DO GUARDIÃO --- */}
      <div
        ref={consoleRef}
        className={`app-console ${isMainMenu ? 'is-home' : 'is-module'}`}
        inert={isIntroPlaying}
      >
        <div>
          <KeeperConsole
            scene={scene}
            items={consoleItems}
            activeId={activeModule}
            isReduced={isReduced}
            onHighlight={setHighlight}
          />
        </div>
      </div>

      {/* --- CANTOS DA TELA INICIAL --- */}
      {isMainMenu && (
        <HomeCorners
          version={version}
          hasMenuMusic={hasMenuMusic}
          resume={resume}
          isInert={isIntroPlaying}
          onContinue={continueInvestigation}
        />
      )}
      </div>
    </div>
    </MotionConfig>
  )
}

export default App
