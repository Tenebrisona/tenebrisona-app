import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset } from '../../shared/types/investigation.types'
import Notice from './Notice'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { ASSET_TYPES, listNames, typeLabel } from '../../shared/sounds'
import type { ImportReport } from './import.store'

const FORMATS = Object.keys(AUDIO_MIME_TYPES).map((extension) => extension.slice(1).toUpperCase()).join(', ')

type ImportNoticesProps = {
  report: ImportReport
  onDismiss: (part: keyof ImportReport) => void
  /** Also dismisses the message, which has done its job. */
  onShow: (part: 'added' | 'repeated', asset: Asset) => void
}

export default function ImportNotices({ report, onDismiss, onShow }: ImportNoticesProps) {
  useLocale()
  const { added, repeated, tooLong, unsupported, failed } = report
  const titles = (assets: Asset[]) => listNames(assets.map(({ title }) => title))
  const show = (part: 'added' | 'repeated', asset: Asset) => (
    <button
      type="button"
      className="is-quiet"
      aria-label={t('library.showOf', { title: asset.title })}
      onClick={() => onShow(part, asset)}
    >
      {t('library.show')}
    </button>
  )

  return (
    <>
      {/* Always in the page, or a screen reader misses the first message */}
      <div className="library-notices" role="status">
        {added.length > 0 && (
          <Notice tone="is-success" onClose={() => onDismiss('added')}>
            {added.every(({ type }) => type === added[0].type) ? (
              t(added.length === 1 ? 'library.imported_one' : 'library.imported_other', { count: added.length, type: typeLabel(added[0].type), names: titles(added) })
            ) : (
              <>
                {t('library.import.mixed', { count: added.length })}{' '}
                {ASSET_TYPES.map((type) => ({ type, assets: added.filter((asset) => asset.type === type) })).map(({ type, assets }) => assets.length > 0 && (
                  <span key={type} className="import-group">{t('library.import.group', { type: typeLabel(type), count: assets.length, names: titles(assets) })}</span>
                ))}
              </>
            )}{' '}
            {show('added', added[0])}
          </Notice>
        )}
        {repeated.length > 0 && (
          <Notice onClose={() => onDismiss('repeated')}>
            {t('library.repeated', { names: titles(repeated) })} {show('repeated', repeated[0])}
          </Notice>
        )}
      </div>
      {tooLong.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('tooLong')}>
          {t('library.tooLong', { names: listNames(tooLong) })}
        </Notice>
      )}
      {unsupported.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('unsupported')}>
          {t('library.unsupported', { names: listNames(unsupported), formats: FORMATS })}
        </Notice>
      )}
      {failed.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('failed')}>
          {t('library.importFailed', { names: listNames(failed) })}
        </Notice>
      )}
    </>
  )
}
