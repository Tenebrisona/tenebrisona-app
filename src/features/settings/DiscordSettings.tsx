import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  PiArrowSquareOutBold, PiCheckCircleFill, PiCopyBold, PiHourglassMediumFill, PiKeyFill, PiPlugsConnectedFill, PiPowerBold, PiSignInBold, PiSignOutBold,
  PiTrashFill, PiWarningFill
} from 'react-icons/pi'
import {
  connectDiscord, disconnectDiscord, joinDiscord, leaveDiscord, saveDiscordSettings, saveDiscordToken, useDiscordStore
} from '../../state/discord.store'
import type { DiscordSettings as Choices } from '../../state/discord.store'
import { EXTERNAL_LINKS } from '../../shared/external-links'
import { t } from '../../shared/i18n'
import type { MessageKey } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { DISCORD_TOKEN_MAX_LENGTH, isBotTokenShape } from '../../shared/types/discord.types'
import type { DiscordStatus } from '../../shared/types/discord.types'
import Modal from '../../shared/ui/modal/modal'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import Check from './Check'

type Note = { kind: 'success' | 'error'; key: MessageKey & (`discord.${string}` | 'settings.changeNotSaved') }

/** The bot that plays the app in a call. Its token only goes in: the screen knows if there is one, and nothing else. */
export default function DiscordSettings() {
  useLocale()
  const {
    status, hasEncoderFailed, discordStreamVolume, discordIncludeLiveVoice, discordMuteLocalTable, discordAutoConnect, discordLastGuildId, discordLastChannelId
  } = useDiscordStore()
  const [note, setNote] = useState<Note | null>(null)
  const [isChanging, setIsChanging] = useState(false)
  const [isRemoving, setIsRemoving] = useState(false)
  const { state, error, hasToken } = status
  const isOffline = state === 'off' || state === 'error'
  const isOnline = !isOffline && state !== 'connecting'

  const attempt = async (doing: Promise<unknown>, failed: Note['key'], done?: Note['key']): Promise<boolean> => {
    setNote(null)
    try {
      await doing
      if (done) setNote({ kind: 'success', key: done })
      return true
    } catch (cause) {
      // The message of a refused token never has it inside
      console.error('[Settings]', cause)
      setNote({ kind: 'error', key: failed })
      return false
    }
  }
  const command = (doing: Promise<unknown>) => void attempt(doing, 'discord.commandFailed')
  const save = (change: Partial<Choices>) => void attempt(saveDiscordSettings(change), 'settings.changeNotSaved')

  const saveToken = async (token: string): Promise<boolean> => {
    if (!isBotTokenShape(token)) {
      setNote({ kind: 'error', key: 'discord.tokenInvalid' })
      return false
    }
    if (!(await attempt(saveDiscordToken(token), 'discord.tokenNotSaved'))) return false
    setIsChanging(false)
    command(connectDiscord())
    return true
  }
  const copyInvite = async () => {
    if ((await window.api.copyDiscordInviteUrl()) === null) throw new Error('The bot is offline')
  }

  return (
    <section aria-labelledby="settings-discord" className="settings-discord">
      <h3 id="settings-discord">{t('discord.title')}</h3>
      <p className="hint">{t('discord.intro')}</p>
      <Indicator status={status} />
      {error && <p className="message is-error" role="alert">{t(`discord.error_${error}`)}</p>}
      {hasEncoderFailed && <p className="message is-error" role="alert">{t('discord.encoderFailed')}</p>}
      {status.isMuted && <p className="message is-warning" role="alert">{t('discord.muted')}</p>}

      {(!hasToken || isChanging) && <TokenField onSave={saveToken} />}
      <div className="settings-buttons">
        {hasToken && isOffline && (
          <button type="button" className={discordLastChannelId ? '' : 'is-primary'} onClick={() => command(connectDiscord())}>
            <PiPlugsConnectedFill aria-hidden="true" />{t('discord.connect')}
          </button>
        )}
        {hasToken && isOffline && discordLastChannelId && (
          <button type="button" className="is-primary" onClick={() => command(joinDiscord(discordLastGuildId, discordLastChannelId))}>
            <PiSignInBold aria-hidden="true" />{t('discord.rejoin')}
          </button>
        )}
        {!isOffline && (
          <button type="button" onClick={() => command(disconnectDiscord())}>
            <PiPowerBold aria-hidden="true" />{t('discord.disconnect')}
          </button>
        )}
        {isOnline && (
          <button type="button" onClick={() => void attempt(copyInvite(), 'discord.inviteFailed', 'discord.inviteCopied')}>
            <PiCopyBold aria-hidden="true" />{t('discord.invite')}
          </button>
        )}
        {hasToken && (
          <>
            <button type="button" data-ui-sound="small" aria-expanded={isChanging} onClick={() => setIsChanging(!isChanging)}>
              <PiKeyFill aria-hidden="true" />{t('discord.changeToken')}
            </button>
            <button type="button" data-ui-sound="small" className="is-quiet is-danger" onClick={() => setIsRemoving(true)}>
              <PiTrashFill aria-hidden="true" />{t('discord.removeToken')}
            </button>
          </>
        )}
      </div>

      {isOnline && <ChannelPicker status={status} lastGuildId={discordLastGuildId} lastChannelId={discordLastChannelId} onCommand={command} />}
      {note && <p className={`message is-${note.kind}`} role={note.kind === 'error' ? 'alert' : 'status'}>{t(note.key as 'discord.tokenInvalid')}</p>}

      <VolumeSlider
        label={t('discord.volume')}
        caption={t('discord.volume')}
        value={discordStreamVolume}
        onChange={(volume) => save({ discordStreamVolume: volume })}
      />
      <Check
        id="settings-discord-voice"
        label={t('discord.liveVoice')}
        description={t('discord.liveVoiceHint')}
        checked={discordIncludeLiveVoice}
        onChange={(checked) => save({ discordIncludeLiveVoice: checked })}
      />
      <Check
        id="settings-discord-mute"
        label={t('discord.muteTable')}
        description={t('discord.muteTableHint')}
        checked={discordMuteLocalTable}
        onChange={(checked) => save({ discordMuteLocalTable: checked })}
      />
      <Check
        id="settings-discord-auto"
        label={t('discord.autoConnect')}
        description={t('discord.autoConnectHint')}
        checked={discordAutoConnect}
        onChange={(checked) => save({ discordAutoConnect: checked })}
      />
      <details>
        <summary>{t('discord.guide')}</summary>
        <ol className="hint">
          <li>{t('discord.step1')}</li>
          <li>{t('discord.step2')}</li>
          <li>{t('discord.step3')}</li>
        </ol>
        <button type="button" onClick={() => void attempt(window.api.openExternalUrl(EXTERNAL_LINKS.discordDevelopers), 'discord.portalFailed')}>
          <PiArrowSquareOutBold aria-hidden="true" />{t('discord.portal')}
        </button>
      </details>

      {isRemoving && (
        <Modal title={t('discord.removeTitle')} onClose={() => setIsRemoving(false)}>
          <p>{t('discord.removeText')}</p>
          <div className="actions">
            <button type="button" data-ui-sound="small" onClick={() => setIsRemoving(false)}>{t('common.cancel')}</button>
            <button
              type="button"
              data-ui-sound="small"
              className="is-danger"
              onClick={() => {
                setIsRemoving(false)
                setIsChanging(false)
                void attempt(saveDiscordToken(null), 'discord.tokenNotRemoved')
              }}
            >
              {t('discord.removeToken')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

/** False means that nothing was saved, and what was typed stays. */
function TokenField({ onSave }: { onSave: (token: string) => Promise<boolean> }) {
  useLocale()
  const id = useId()
  const [token, setToken] = useState('')
  const isSaving = useRef(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!token.trim() || isSaving.current) return
    isSaving.current = true
    try {
      if (await onSave(token.trim())) setToken('')
    } finally {
      isSaving.current = false
    }
  }

  return (
    <form className="settings-key" onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label htmlFor={id}>{t('discord.token')}</label>
        <input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={DISCORD_TOKEN_MAX_LENGTH}
          aria-describedby={`${id}-hint`}
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </div>
      <button type="submit" className="is-primary" aria-disabled={!token.trim()}>{t('discord.saveToken')}</button>
      <p id={`${id}-hint`} className="hint">{t('discord.tokenHint')}</p>
    </form>
  )
}

type ChannelPickerProps = {
  status: DiscordStatus
  lastGuildId: string
  lastChannelId: string
  onCommand: (doing: Promise<unknown>) => void
}

function ChannelPicker({ status: { state, guilds, current }, lastGuildId, lastChannelId, onCommand }: ChannelPickerProps) {
  useLocale()
  /** What was chosen here. Until then, it follows the bot, or the last channel. */
  const [guildId, setGuildId] = useState<string | null>(null)
  const [channelId, setChannelId] = useState<string | null>(null)
  if (guilds.length === 0) return <p className="hint" role="status">{t('discord.noGuilds')}</p>

  const guild = [guildId, current?.guildId, lastGuildId].map((wanted) => guilds.find(({ id }) => id === wanted)).find(Boolean) ?? guilds[0]
  const allowed = guild.channels.filter(({ canStream }) => canStream)
  const channel = [channelId, current?.channelId, lastChannelId].map((wanted) => allowed.find(({ id }) => id === wanted)).find(Boolean) ?? allowed[0]
  const isThere = current !== null && current.channelId === channel?.id

  return (
    <>
      <label className="field">
        <span>{t('discord.guild')}</span>
        <select
          value={guild.id}
          onChange={(e) => {
            setGuildId(e.target.value)
            setChannelId(null)
          }}
        >
          {guilds.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="field">
        <span>{t('discord.channel')}</span>
        <select value={channel?.id ?? ''} disabled={!channel} onChange={(e) => setChannelId(e.target.value)}>
          {!channel && <option value="">{t('discord.noChannels')}</option>}
          {guild.channels.map(({ id, name, isStage, canStream }) => (
            <option key={id} value={id} disabled={!canStream}>
              {canStream ? (isStage ? t('discord.stage', { name }) : name) : t('discord.notAllowed', { name })}
            </option>
          ))}
        </select>
      </label>
      <div className="settings-buttons">
        <button type="button" className="is-primary" aria-disabled={!channel || isThere} onClick={() => channel && !isThere && onCommand(joinDiscord(guild.id, channel.id))}>
          <PiSignInBold aria-hidden="true" />{t('discord.join')}
        </button>
        {state !== 'ready' && (
          <button type="button" onClick={() => onCommand(leaveDiscord())}>
            <PiSignOutBold aria-hidden="true" />{t('discord.leave')}
          </button>
        )}
      </div>
    </>
  )
}

/** Each state has its icon and its words. */
function Indicator({ status: { state, bot, current, pingMs } }: { status: DiscordStatus }) {
  const channel = current?.channelName ?? ''
  const [Icon, text] = {
    off: [PiPowerBold, t('discord.stateOff')],
    connecting: [PiHourglassMediumFill, t('discord.stateConnecting')],
    ready: [PiPlugsConnectedFill, t('discord.stateReady', { name: bot?.name ?? '' })],
    joining: [PiHourglassMediumFill, t('discord.stateJoining', { channel })],
    streaming: [PiCheckCircleFill, t('discord.stateStreaming', { channel })],
    reconnecting: [PiWarningFill, t('discord.stateReconnecting')],
    error: [PiWarningFill, t('discord.stateError')]
  }[state] as [typeof PiPowerBold, string]
  const tone = { streaming: 'connected', reconnecting: 'failed', error: 'failed' }[state as string] ?? state
  return (
    <div className={`settings-indicator is-${tone}`}>
      {bot?.avatar ? <img src={bot.avatar} alt="" width={24} height={24} /> : <Icon aria-hidden="true" />}
      <span role="status">{text}</span>
      {/* Outside of the status, or a screen reader would say it every few seconds */}
      {pingMs !== null && <small className="numeric">{t('discord.statePing', { ms: Math.round(pingMs) })}</small>}
    </div>
  )
}
