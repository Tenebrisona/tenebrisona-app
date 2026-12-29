import { copyFile, mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { app, ipcMain } from 'electron'
import { resolveAudioFile } from '../../services/audio-file.service.js'
import { AssetRepo } from '../../services/db/repositories/asset.repo.js'
import { NativeSoundRepo } from '../../services/db/repositories/native-sound.repo.js'
import { PsychologicalRepo } from '../../services/db/repositories/psychological.repo.js'
import { VoicePresetRepo } from '../../services/db/repositories/voice-preset.repo.js'
import { discardFreshCopies, findSameFile, isInside, prepareFile } from '../../services/library-files.service.js'
import type { PreparedFile } from '../../services/library-files.service.js'
import { defaultNativeSound, packVolume, parseManifest } from '../../../src/shared/native-sounds.js'
import type { CheckedManifest, PackEntry, PackProblem } from '../../../src/shared/native-sounds.js'
import { defaultBoutEffect, MAX_STINGERS_PER_POOL } from '../../../src/shared/psychological.js'
import type { Asset } from '../../../src/shared/types/investigation.types.js'
import type { PackExportResult, PackImportResult } from '../../../src/shared/types/ipc.js'
import { asFileName, choosePath } from './dialogs.js'
import { libraryFolder } from './library-files.ipc.js'
import { checkPack, MAX_PACK_LENGTH, PACK_LISTS, PACK_SOUND_FIELDS, refusePack } from './pack-manifest.js'
import type { CheckedPack, PackManifestV2, PackSound } from './pack-manifest.js'
import { readSettings } from './settings.ipc.js'
import { voiceData } from './voice-preset.ipc.js'
import { t } from '../../../src/shared/i18n/index.js'

const MANIFEST = 'manifest.json'
/** Inside the folder of the pack. */
const SOUNDS = 'sounds'

/** Version 1 has only slots, and is written by hand. Version 2 is what the app exports. */
type Manifest = { version: 1; checked: CheckedManifest } | { version: 2; checked: CheckedPack }

async function readManifest(path: string): Promise<Manifest> {
  // A character takes up to 4 bytes. A huge file is refused before it goes to memory.
  if ((await stat(path)).size > MAX_PACK_LENGTH * 4) return { version: 2, checked: refusePack(t('nativeSounds.manifest.tooLarge')) }
  const text = await readFile(path, 'utf8')
  try {
    // Some Windows editors put a mark at the start of the file
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (typeof value === 'object' && value !== null && 'version' in value && value.version === 2) {
      return { version: 2, checked: checkPack(value as Record<string, unknown>) }
    }
  } catch {
    // The other check says what is wrong
  }
  return { version: 1, checked: parseManifest(text) }
}

/** The path of an entry on the disk, or the reason why it cannot be used. */
async function locateFile(folder: string, file: string): Promise<{ path: string } | { reason: string }> {
  try {
    // Resolves the links, which could lead out of the folder
    const path = await resolveAudioFile(join(folder, file))
    return isInside(folder, path) ? { path } : { reason: t('system.linkOutside') }
  } catch (error) {
    const isMissing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return { reason: t(isMissing ? 'system.notInPack' : 'system.packOpenFailed', { file }) }
  }
}

const importOptions = () => ({ folder: libraryFolder(), copy: readSettings().copyImportsToLibrary })
const syntheticSlots = () => NativeSoundRepo.getAll().filter(({ mode }) => mode === 'synthetic').map(({ slot_id }) => slot_id)
const titleOf = (file: string): string => basename(file, extname(file)).trim().slice(0, 200) || t('system.packSound')

/** Links one file to its slot. A sound that was already in the library keeps its cut, its type and its volume. */
function linkEntry(pack_name: string, entry: PackEntry, { path, size }: PreparedFile): PackImportResult['mapped'][number] {
  const { slot_id, start_ms, end_ms, license, source_url, author } = entry
  const existing = AssetRepo.getByPath(path)
  // The type is how the library tells what repeats
  const { id } = existing ?? AssetRepo.create({ title: titleOf(entry.file), type: entry.loop ? 'ambience' : 'sfx', file_path: path, file_size: size, is_native_only: 1 })
  if (existing) AssetRepo.saveFileChecks([{ id, file_path: existing.file_path!, size }])
  else AssetRepo.update(id, { start_ms, end_ms })
  AssetRepo.setCredit(id, { pack_name, license, source_url, author })
  NativeSoundRepo.update(slot_id, {
    // `enabled` stays: a slot that starts off, such as level 1, only plays if the Keeper turns it on
    mode: 'custom', custom_asset_id: id, volume: packVolume(entry)
  })
  return { slot_id, asset: AssetRepo.getById(id)!, isNew: !existing }
}

async function importV1(folder: string, { pack_name, entries, problems: refused }: CheckedManifest): Promise<PackImportResult> {
  const options = importOptions()
  const ready: { entry: PackEntry; file: PreparedFile }[] = []
  try {
    for (const entry of entries) {
      const located = await locateFile(folder, entry.file)
      if ('path' in located) ready.push({ entry, file: await prepareFile(located.path, options) })
      else refused.push({ index: entry.index, slot_id: entry.slot_id, reason: located.reason })
    }
    const mapped = AssetRepo.transaction(() => ready.map(({ entry, file }) => linkEntry(pack_name!, entry, file)))
    return {
      pack_name,
      mapped,
      assets: mapped.map(({ asset }) => asset),
      adjusted: 0,
      bouts: 0,
      stingers: 0,
      voices: 0,
      refused: refused.sort((a, b) => (a.index ?? -1) - (b.index ?? -1)),
      synthetic: syntheticSlots()
    }
  } catch (error) {
    await discardFreshCopies(ready.map(({ file }) => file))
    throw error
  }
}

/** The sound of a file of the pack. As in version 1, one that the app already had stays as it was. */
function linkSound({ title, type, sound, credit }: PackSound, { path, size }: PreparedFile): { id: number; isNew: boolean } {
  const existing = AssetRepo.getByPath(path)
  const { id } = existing ?? AssetRepo.create({ title, type, file_path: path, file_size: size, is_native_only: 1 })
  if (existing) AssetRepo.saveFileChecks([{ id, file_path: existing.file_path!, size }])
  else AssetRepo.update(id, sound)
  if (credit && !existing?.credit) AssetRepo.setCredit(id, credit)
  return { id, isNew: !existing }
}

async function importV2(folder: string, pack: CheckedPack): Promise<PackImportResult> {
  const options = importOptions()
  const refused: PackProblem[] = pack.problems
  const prepared = new Map<PackSound, PreparedFile>()
  const reasons = new Map<PackSound, string>()
  try {
    // Only what something uses
    for (const file of new Set([...pack.slots, ...pack.stingers].flatMap((item) => item.file ?? []))) {
      const located = await locateFile(folder, file.file)
      // The pack may come back to the computer that made it, where the original is still in the library
      if ('path' in located) prepared.set(file, (await findSameFile(located.path)) ?? (await prepareFile(located.path, options)))
      else reasons.set(file, located.reason)
    }

    const linked = new Map<PackSound, ReturnType<typeof linkSound>>()
    /** Only a sound that is used enters the app. Undefined when its file was refused. */
    const linkOf = (file: PackSound) => {
      const disk = prepared.get(file)
      if (disk && !linked.has(file)) linked.set(file, linkSound(file, disk))
      return linked.get(file)
    }
    const result = AssetRepo.transaction(() => {
      const result: PackImportResult = { pack_name: pack.pack_name, mapped: [], assets: [], adjusted: 0, bouts: 0, stingers: 0, voices: 0, refused, synthetic: [] }
      const assetOf = (id: number): Asset => AssetRepo.getById(id)!

      for (const { index, slot_id, update, file } of pack.slots) {
        const link = file && linkOf(file)
        if (link) {
          NativeSoundRepo.update(slot_id, { ...update, custom_asset_id: link.id })
          result.mapped.push({ slot_id, asset: assetOf(link.id), isNew: link.isNew })
        } else if (file) refused.push({ list: 'slots', index, slot_id, reason: reasons.get(file)! })
        else {
          NativeSoundRepo.update(slot_id, update)
          result.adjusted++
        }
      }
      for (const { kind, update } of pack.bouts) {
        PsychologicalRepo.updateBout(kind, update)
        result.bouts++
      }
      for (const { index, pool_id, file, enabled, volume, moment } of pack.stingers) {
        const disk = prepared.get(file)
        const refuse = (reason: string) => refused.push({ list: 'stingers', index, slot_id: pool_id, reason })
        if (!disk) {
          refuse(reasons.get(file)!)
          continue
        }
        const known = AssetRepo.getByPath(disk.path)
        const existing = known && PsychologicalRepo.findStinger(pool_id, known.id)
        if (!existing && PsychologicalRepo.countStingers(pool_id) >= MAX_STINGERS_PER_POOL) {
          refuse(t('nativeSounds.manifest.poolFull', { max: MAX_STINGERS_PER_POOL }))
          continue
        }
        const { id } = existing ?? PsychologicalRepo.addStinger(pool_id, linkOf(file)!.id)
        PsychologicalRepo.updateStinger(id, { enabled, volume, moment })
        if (!existing) result.stingers++
      }
      const known = new Set(VoicePresetRepo.getAll().map((voice) => JSON.stringify(voiceData(voice))))
      for (const voice of pack.voices) {
        const key = JSON.stringify(voiceData(voice))
        if (known.has(key)) continue
        known.add(key)
        VoicePresetRepo.create(voice)
        result.voices++
      }
      result.assets = [...new Set([...linked.values()].map(({ id }) => id))].map(assetOf)
      const place = ({ list }: PackProblem) => (list ? PACK_LISTS.indexOf(list) : -1)
      refused.sort((a, b) => place(a) - place(b) || (a.index ?? -1) - (b.index ?? -1))
      result.synthetic = syntheticSlots()
      return result
    })
    await discardFreshCopies([...prepared].filter(([file]) => !linked.has(file)).map(([, disk]) => disk))
    return result
  } catch (error) {
    await discardFreshCopies([...prepared.values()])
    throw error
  }
}

async function importPack(path: string): Promise<PackImportResult> {
  const manifest = await readManifest(path)
  const folder = await realpath(dirname(path))
  return manifest.version === 1 ? importV1(folder, manifest.checked) : importV2(folder, manifest.checked)
}

/** A copy that the pack needs: from the original to a name that every system accepts. */
interface Copy {
  from: string
  to: string
}

/** What the Keeper changed. The defaults stay out, so that a pack never undoes what it is not about. */
async function collectPack(pack_name: string): Promise<{ manifest: PackManifestV2; copies: Copy[]; missing: string[] }> {
  const copies: Copy[] = []
  const missing: string[] = []
  const files = new Map<number, PackManifestV2['files'][number] | null>()
  /** Null when the file is not on the disk. */
  const fileOf = async (id: number): Promise<string | null> => {
    const known = files.get(id)
    if (known !== undefined) return known?.file ?? null
    const asset = AssetRepo.getById(id)!
    const from = await resolveAudioFile(asset.file_path).catch(() => null)
    if (from === null) {
      missing.push(asset.title)
      files.set(id, null)
      return null
    }
    // The number keeps equal titles apart
    const name = `${String(copies.length + 1).padStart(3, '0')} ${asFileName(asset.title) || t('system.packSound')}${extname(from).toLowerCase()}`
    const file = `${SOUNDS}/${name}`
    copies.push({ from, to: file })
    const sound = Object.fromEntries(PACK_SOUND_FIELDS.map((field) => [field, asset[field]])) as PackManifestV2['files'][number]['sound']
    files.set(id, { file, title: asset.title, type: asset.type, sound, credit: asset.credit })
    return file
  }

  const slots: PackManifestV2['slots'] = []
  for (const config of NativeSoundRepo.getAll()) {
    const { custom_asset_id, ...rest } = config
    if (JSON.stringify({ ...config, custom_asset_id: null }) === JSON.stringify(defaultNativeSound(config.slot_id))) continue
    const file = config.mode === 'custom' ? await fileOf(custom_asset_id!) : null
    if (config.mode === 'synthetic' || file !== null) slots.push({ ...rest, file })
  }
  const { bouts, stingers: pools } = PsychologicalRepo.getAll()
  const stingers: PackManifestV2['stingers'] = []
  for (const { pool_id, asset_id, enabled, volume, moment } of pools) {
    const file = await fileOf(asset_id)
    if (file !== null) stingers.push({ pool_id, enabled, volume, moment, file })
  }
  return {
    manifest: {
      version: 2, pack_name, files: [...files.values()].filter((file) => file !== null), slots,
      bouts: bouts.filter((bout) => JSON.stringify(bout) !== JSON.stringify(defaultBoutEffect(bout.kind))), stingers, voices: VoicePresetRepo.getAll().map(voiceData)
    },
    copies,
    missing
  }
}

/** Never writes over what is there. */
async function createFolder(parent: string, name: string): Promise<string> {
  for (let number = 1; ; number++) {
    const folder = join(parent, number === 1 ? name : `${name} (${number})`)
    try {
      await mkdir(folder)
      return folder
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || number === 1000) throw error
    }
  }
}

function packName(): string {
  const now = new Date()
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
  return `Tenebrisona ${date}`
}

export function registerPackHandlers(): void {
  ipcMain.handle('pack:exportV2', async (event): Promise<PackExportResult> => {
    const name = packName()
    const { manifest, copies, missing } = await collectPack(name)
    const { slots, bouts, stingers, voices } = manifest
    if (slots.length + bouts.length + stingers.length + voices.length === 0) return { status: 'empty', missing }
    const parent = await choosePath(event, {
      title: t('system.choosePackFolder'), defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory']
    })
    if (parent === null) return { status: 'canceled' }

    const folder = await createFolder(parent, name)
    try {
      await mkdir(join(folder, SOUNDS))
      for (const { from, to } of copies) await copyFile(from, join(folder, to))
      // The last one, so that half of a pack never looks like a whole one
      await writeFile(join(folder, MANIFEST), JSON.stringify(manifest, null, 2), 'utf8')
    } catch (error) {
      await rm(folder, { recursive: true, force: true })
      throw error
    }
    return { status: 'exported', folder, slots: slots.length, bouts: bouts.length, stingers: stingers.length, voices: voices.length, missing }
  })

  ipcMain.handle('pack:importV2', async (event): Promise<PackImportResult | null> => {
    const path = await choosePath(event, {
      title: t('system.chooseManifest'), properties: ['openFile'], filters: [{ name: t('system.manifestFilter'), extensions: ['json'] }]
    })
    return path === null ? null : importPack(path)
  })
}
