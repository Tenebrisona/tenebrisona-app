import { Component, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { VoiceModulator } from './audio/VoiceModulator'
import { stopEverything } from './features/session/stop-everything'
import { saveChanges, saveEverything } from './save-everything'
import { t } from './shared/i18n'
import './CrashScreen.css'

type CrashBoundaryProps = { children: ReactNode }

/** Without it, an error while drawing leaves an empty window, and the sound goes on with no button to stop it. */
export default class CrashBoundary extends Component<CrashBoundaryProps, { error: unknown; hasCrashed: boolean }> {
  state = { error: null, hasCrashed: false }

  static getDerivedStateFromError(error: unknown) {
    return { error, hasCrashed: true }
  }

  render() {
    if (!this.state.hasCrashed) return this.props.children
    return <CrashScreen error={this.state.error} onBack={() => this.setState({ error: null, hasCrashed: false })} />
  }
}

/** The name of the user is in the paths of a stack, and a screenshot of this goes to someone. */
const hideUser = (text: string) => text.replace(/([\\/](?:Users|home)[\\/])[^\\/:\n]+/gi, '$1~')

type CrashScreenProps = {
  error: unknown
  /** Draws the app again. The sound does not stop. */
  onBack: () => void
}

function CrashScreen({ error, onBack }: CrashScreenProps) {
  const backRef = useRef<HTMLButtonElement>(null)
  const [isUnsaved, setIsUnsaved] = useState(false)

  useEffect(() => {
    backRef.current?.focus()
    void saveChanges().then((isSaved) => setIsUnsaved(!isSaved))
    // The app is not there to answer when the window closes
    return window.api.onBeforeClose(saveEverything)
  }, [])

  const stop = () => {
    stopEverything()
    VoiceModulator.stop()
  }
  const reload = async () => {
    if (await saveChanges()) window.location.reload()
    else setIsUnsaved(true)
  }

  return (
    <main className="crash-screen">
      <h1 className="has-rule">{t('system.crashTitle')}</h1>
      <p role="alert">{t(isUnsaved ? 'system.crashUnsaved' : 'system.crashText')}</p>
      <div className="crash-screen-actions">
        <button type="button" className="is-primary" ref={backRef} onClick={onBack}>{t('system.unsavedBack')}</button>
        <button type="button" onClick={stop}>{t('common.stopAll')}</button>
        <button type="button" onClick={() => void reload()}>{t('system.crashReload')}</button>
      </div>
      <details>
        <summary>{t('system.crashDetails')}</summary>
        <pre>{hideUser(error instanceof Error ? error.stack ?? error.message : String(error))}</pre>
      </details>
    </main>
  )
}
