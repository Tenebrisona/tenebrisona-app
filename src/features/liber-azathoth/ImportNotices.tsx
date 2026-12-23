import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset } from '../../shared/types/investigation.types'
import Notice from './Notice'
import { TYPE_LABELS, listNames } from './sounds'
import type { ImportReport } from './import.store'

const FORMATS = Object.keys(AUDIO_MIME_TYPES).map((extension) => extension.slice(1).toUpperCase()).join(', ')

type ImportNoticesProps = {
  report: ImportReport
  onDismiss: (part: keyof ImportReport) => void
  /** Also dismisses the message, which has done its job. */
  onShow: (part: 'added' | 'repeated', asset: Asset) => void
}

export default function ImportNotices({ report, onDismiss, onShow }: ImportNoticesProps) {
  const { added, repeated, tooLong, unsupported, failed } = report
  const titles = (assets: Asset[]) => listNames(assets.map(({ title }) => title))
  const show = (part: 'added' | 'repeated', asset: Asset) => (
    <button
      type="button"
      className="is-quiet"
      aria-label={`Mostrar ${asset.title} na lista`}
      onClick={() => onShow(part, asset)}
    >
      Mostrar na lista
    </button>
  )

  return (
    <>
      {/* Always in the page, or a screen reader misses the first message */}
      <div className="library-notices" role="status">
        {added.length > 0 && (
          <Notice tone="is-success" onClose={() => onDismiss('added')}>
            {added.length === 1 ? 'Importado' : `${added.length} sons importados`} como {TYPE_LABELS[added[0].type]}:{' '}
            {titles(added)}. {show('added', added[0])}
          </Notice>
        )}
        {repeated.length > 0 && (
          <Notice onClose={() => onDismiss('repeated')}>
            Já na biblioteca, nada mudou: {titles(repeated)}. {show('repeated', repeated[0])}
          </Notice>
        )}
      </div>
      {tooLong.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('tooLong')}>
          Passa de 10 minutos: {listNames(tooLong)}. Efeitos e vozes ficam na memória para tocar na hora. Importe como
          Música ou Ambiente, que não têm limite.
        </Notice>
      )}
      {unsupported.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('unsupported')}>
          Não foi possível importar: {listNames(unsupported)}. Formatos aceitos: {FORMATS}.
        </Notice>
      )}
      {failed.length > 0 && (
        <Notice tone="is-error" onClose={() => onDismiss('failed')}>
          A importação falhou: {listNames(failed)}. Confira se os arquivos ainda estão no lugar e abrem em outro programa, e
          tente de novo.
        </Notice>
      )}
    </>
  )
}
