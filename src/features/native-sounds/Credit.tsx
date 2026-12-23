import type { AssetCredit } from '../../shared/types/investigation.types'

/** Who made a sound of a pack, and under which license. The address is only text: the app does not open pages. */
export default function Credit({ credit: { author, license, source_url, pack_name } }: { credit: AssetCredit }) {
  return (
    <dl className="native-credit">
      <div><dt>Autoria</dt><dd>{author}</dd></div>
      <div><dt>Licença</dt><dd>{license}</dd></div>
      <div><dt>Pacote</dt><dd>{pack_name}</dd></div>
      <div><dt>Origem</dt><dd>{source_url}</dd></div>
    </dl>
  )
}
