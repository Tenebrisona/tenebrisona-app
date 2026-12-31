import { useEffect } from 'react'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { SessionAudio } from '../../audio/SessionAudio'
import type { SessionSoundState } from '../../audio/SessionAudio'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { useChaseStore } from '../../state/chase.store'
import { useMythosStore } from '../../state/mythos.store'
import { activeBouts, awayIds, dyingOnes, hasGroupScar, silentBouts, undecidedMinds } from '../../state/group-sanity'
import { followPhones } from '../../state/phone-link'
import { createVttLink, publishSession } from '../../state/vtt-link'
import { useVttStore } from '../../state/vtt.store'
import { endChase, leaveChase, startChase } from '../chase/chase-control'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { chaseEvents, groupEvents, tensionEvents } from './recorder'
import { importStrangers } from '../investigations/import-party'
import { togglePlaylist } from '../soundboard/playlist-playback'
import { playScene, stopScene, strikeSting } from '../soundboard/scene-player'
import { changeSoundVolume, fireEffect, fromAfar, toggleLoop } from '../soundboard/sound-control'
import { whisperTo } from '../whispers/whisper-control'
import { stopEverything } from './stop-everything'
import { closeInterrupted, setPaused } from './session-mode'
import { stageOf } from './vtt-stage'
import { t } from '../../shared/i18n'
import type { RecordedEvent } from './recorder'

function soundState(): SessionSoundState {
  const { investigators, groupThreshold, losses } = useInvestigatorsStore.getState()
  const { level, isVacuum, isPushing, lastPush } = useMythosStore.getState()
  return {
    threshold: groupThreshold,
    isScarred: hasGroupScar(investigators),
    bouts: activeBouts(investigators),
    silentBouts: silentBouts(investigators),
    losses,
    away: awayIds(investigators),
    undecided: undecidedMinds(investigators),
    dying: dyingOnes(investigators),
    dead: new Set(investigators.filter(({ status }) => status === 'dead').map(({ id }) => id)),
    level,
    isVacuum,
    isPushing,
    lastPush,
    chase: useChaseStore.getState()
  }
}

/** Ties the state of the game to the sound and to the timeline while the session screen is open. */
export function useSession(investigationId: number): void {
  useEffect(() => {
    const record = (events: RecordedEvent[]) => {
      for (const { type, payload, at } of events) useSessionLogStore.getState().addEntry(investigationId, type, payload, at)
    }
    void closeInterrupted(investigationId)
    const { activeInvestigation } = useInvestigationStore.getState()
    if (activeInvestigation) useChaseStore.getState().dispatch({ type: 'style_set', style: activeInvestigation.chase_style })
    SessionAudio.enter(soundState())
    const unsubscribe = [
      useInvestigatorsStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState(), { isUndo: state.lastUndone !== null && state.lastUndone !== previous.lastUndone })
        record(groupEvents(previous, state))
      }),
      useMythosStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState())
        record(tensionEvents(previous, state))
      }),
      useChaseStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState())
        record(chaseEvents(previous, state))
      }),
      window.api.onVttEvent(createVttLink({
        playScene,
        stopScene,
        strikeSting,
        togglePlaylist,
        nextTrack: () => PlaylistPlayer.next(),
        toggleLoop: (asset) => fromAfar(asset, toggleLoop(asset)),
        setLoopVolume: (asset, volume) => fromAfar(asset, changeSoundVolume(asset, volume), t('sounds.volumeFailed', { title: asset.title })),
        fireEffect: (asset) => fromAfar(asset, fireEffect(asset)),
        whisper: (investigator, cue) => void whisperTo(investigator, cue),
        importStrangers: () => void importStrangers(investigationId),
        stopAll: stopEverything,
        followsCombat: () => useVttStore.getState().autoCombatMythos,
        startChase,
        endChase,
        followsChase: () => useVttStore.getState().autoChase,
        setPaused
      })),
      followPhones(({ id, name }, text) => record([{ type: 'letter_received', payload: { investigatorId: id, name, text } }])),
      publishSession(window.api.publishVttState, stageOf({ id: investigationId, title: activeInvestigation?.title ?? '' }))
    ]
    return () => {
      unsubscribe.forEach((stop) => stop())
      leaveChase()
      useMythosStore.getState().dispatch({ type: 'screen_left' })
      SessionAudio.leave()
      void useSessionLogStore.getState().flush()
    }
  }, [investigationId])
}
