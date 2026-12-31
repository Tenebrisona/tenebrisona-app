import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { TenebrisonaAPI } from '../../src/shared/types/ipc.js' with { 'resolution-mode': 'import' }

/** Without the event of Electron. Returns how to stop. */
const listenTo = <T,>(channel: string, listener: (value: T) => void) => {
  const receive = (_event: unknown, value: T) => listener(value)
  ipcRenderer.on(channel, receive)
  return () => void ipcRenderer.off(channel, receive)
}

const api: TenebrisonaAPI = {
  // --- Database ---
  checkDatabase: () => ipcRenderer.invoke('database:check'),

  // --- Backups ---
  getBackupStatus: () => ipcRenderer.invoke('backup:getStatus'),
  createBackup: () => ipcRenderer.invoke('backup:create'),
  chooseBackupMirror: () => ipcRenderer.invoke('backup:chooseMirror'),
  removeBackupMirror: () => ipcRenderer.invoke('backup:removeMirror'),
  openBackupFolder: () => ipcRenderer.invoke('backup:openFolder'),
  restoreBackup: (name) => ipcRenderer.invoke('backup:restore', name),

  // --- Diagnostics ---
  copyDiagnostics: () => ipcRenderer.invoke('diagnostics:copy'),
  openLogFolder: () => ipcRenderer.invoke('diagnostics:openFolder'),

  // --- Settings ---
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (data) => ipcRenderer.invoke('settings:update', data),

  // --- Investigations ---
  getInvestigations: () => ipcRenderer.invoke('investigation:getAll'),
  createInvestigation: (data) =>
    ipcRenderer.invoke('investigation:create', data),
  updateInvestigation: (id, data) =>
    ipcRenderer.invoke('investigation:update', id, data),
  setInvestigationArchived: (id, archived) =>
    ipcRenderer.invoke('investigation:setArchived', id, archived),
  deleteInvestigation: (id) => ipcRenderer.invoke('investigation:delete', id),
  duplicateInvestigation: (id) => ipcRenderer.invoke('investigation:duplicate', id),
  touchInvestigation: (id) => ipcRenderer.invoke('investigation:touch', id),
  getInvestigationLoadout: (id) => ipcRenderer.invoke('investigation:getLoadout', id),
  setInvestigationSoundboard: (id, assetIds) => ipcRenderer.invoke('investigation:setSoundboard', id, assetIds),
  setInvestigationVoices: (id, voicePresetIds) => ipcRenderer.invoke('investigation:setVoices', id, voicePresetIds),

  // --- Investigators ---
  getInvestigators: (investigationId) =>
    ipcRenderer.invoke('investigator:getByInvestigation', investigationId),
  createInvestigator: (data) => ipcRenderer.invoke('investigator:create', data),
  updateInvestigator: (id, data) => ipcRenderer.invoke('investigator:update', id, data),
  deleteInvestigator: (id) => ipcRenderer.invoke('investigator:delete', id),

  // --- Assets (Library) ---
  importAsset: (data) => ipcRenderer.invoke('asset:import', data),
  getAllAssets: () => ipcRenderer.invoke('asset:getAll'),
  updateAsset: (id, data) => ipcRenderer.invoke('asset:update', id, data),
  deleteAsset: (id) => ipcRenderer.invoke('asset:delete', id),
  getAssetUsage: (id) => ipcRenderer.invoke('asset:getUsage', id),
  getUsedAssetIds: () => ipcRenderer.invoke('asset:getUsedIds'),
  batchUpdateAssets: (ids, patch) => ipcRenderer.invoke('asset:batchUpdate', ids, patch),
  batchDeleteAssets: (ids) => ipcRenderer.invoke('asset:batchDelete', ids),
  saveSeekIndex: (id, index) => ipcRenderer.invoke('asset:saveSeekIndex', id, index),
  checkAssetFiles: () => ipcRenderer.invoke('asset:checkFiles'),
  relinkAsset: (id) => ipcRenderer.invoke('asset:relink', id),
  relinkAssetFolder: () => ipcRenderer.invoke('asset:relinkFolder'),

  // --- Collections ---
  getCollections: () => ipcRenderer.invoke('collection:list'),
  createCollection: (data) => ipcRenderer.invoke('collection:create', data),
  updateCollection: (id, data) => ipcRenderer.invoke('collection:update', id, data),
  deleteCollection: (id) => ipcRenderer.invoke('collection:delete', id),
  setCollectionAssets: (id, assetIds) => ipcRenderer.invoke('collection:setAssets', id, assetIds),

  // --- Covers ---
  searchCovers: (query, options) => ipcRenderer.invoke('cover:search', query, options),
  chooseCover: (assetId, candidateId) => ipcRenderer.invoke('cover:choose', assetId, candidateId),
  uploadCover: (assetId) => ipcRenderer.invoke('cover:upload', assetId),
  setCoverFromBytes: (assetId, bytes) => ipcRenderer.invoke('cover:setFromBytes', assetId, bytes),
  retryMissingCovers: (assetIds) => ipcRenderer.invoke('cover:retryMissing', assetIds),
  beginCoverEdit: (assetId) => ipcRenderer.invoke('cover:beginEdit', assetId),
  endCoverEdit: (assetId, keep) => ipcRenderer.invoke('cover:endEdit', assetId, keep),
  getCoverKeys: () => ipcRenderer.invoke('cover:getKeys'),
  setCoverKey: (provider, key) => ipcRenderer.invoke('cover:setKey', provider, key),
  removeCover: (assetId) => ipcRenderer.invoke('cover:remove', assetId),
  onCoverFound: (listener) => listenTo('cover:found', listener),

  // --- Native sounds ---
  getNativeSounds: () => ipcRenderer.invoke('nativeSound:getAll'),
  getNativeRecordings: () => ipcRenderer.invoke('nativeSound:getRecordings'),
  updateNativeSound: (slotId, data) => ipcRenderer.invoke('nativeSound:update', slotId, data),
  resetNativeSounds: (slotIds) => ipcRenderer.invoke('nativeSound:reset', slotIds),

  // --- Packs ---
  exportPack: () => ipcRenderer.invoke('pack:exportV2'),
  importPack: () => ipcRenderer.invoke('pack:importV2'),

  // --- Psychological effects ---
  getPsychologicalConfig: () => ipcRenderer.invoke('psychological:getAll'),
  updateBoutEffect: (kind, data) => ipcRenderer.invoke('psychological:updateBout', kind, data),
  resetPsychological: (poolId) => ipcRenderer.invoke('psychological:reset', poolId),
  addStinger: (poolId, assetId) => ipcRenderer.invoke('psychological:addStinger', poolId, assetId),
  updateStinger: (id, data) => ipcRenderer.invoke('psychological:updateStinger', id, data),
  removeStinger: (id) => ipcRenderer.invoke('psychological:removeStinger', id),
  addBoutTrack: (kind, assetId) => ipcRenderer.invoke('psychological:addTrack', kind, assetId),
  updateBoutTrack: (id, data) => ipcRenderer.invoke('psychological:updateTrack', id, data),
  removeBoutTrack: (id) => ipcRenderer.invoke('psychological:removeTrack', id),

  // --- Voice presets ---
  getVoicePresets: () => ipcRenderer.invoke('voicePreset:getAll'),
  createVoicePreset: (data) => ipcRenderer.invoke('voicePreset:create', data),
  updateVoicePreset: (id, data) => ipcRenderer.invoke('voicePreset:update', id, data),
  deleteVoicePreset: (id) => ipcRenderer.invoke('voicePreset:delete', id),
  exportVoicePreset: (id) => ipcRenderer.invoke('voicePreset:export', id),
  importVoicePreset: () => ipcRenderer.invoke('voicePreset:import'),

  // --- Virtual tabletop ---
  getVttStatus: () => ipcRenderer.invoke('vtt:getStatus'),
  configureVtt: (change) => ipcRenderer.invoke('vtt:configure', change),
  copyVttToken: () => ipcRenderer.invoke('vtt:copyToken'),
  rotateVttToken: () => ipcRenderer.invoke('vtt:rotateToken'),
  exportVttModule: () => ipcRenderer.invoke('vtt:exportModule'),
  publishVttState: (snapshot) => ipcRenderer.invoke('vtt:publishState', snapshot),
  publishVttLobby: (lobby) => ipcRenderer.invoke('vtt:publishLobby', lobby),
  onVttEvent: (listener) => listenTo('vtt:event', listener),
  onVttStatus: (listener) => listenTo('vtt:status', listener),

  // --- Bot of Discord ---
  getDiscordStatus: () => ipcRenderer.invoke('discord:getStatus'),
  setDiscordToken: (token) => ipcRenderer.invoke('discord:setToken', token),
  connectDiscordBot: () => ipcRenderer.invoke('discord:connectBot'),
  joinDiscordChannel: (guildId, channelId) => ipcRenderer.invoke('discord:joinChannel', guildId, channelId),
  leaveDiscordChannel: () => ipcRenderer.invoke('discord:leaveChannel'),
  disconnectDiscordBot: () => ipcRenderer.invoke('discord:disconnectBot'),
  copyDiscordInviteUrl: () => ipcRenderer.invoke('discord:copyInviteUrl'),
  sendDiscordFrame: (frame) => ipcRenderer.send('discord:opusFrame', frame),
  onDiscordStatus: (listener) => listenTo('discord:status', listener),

  // --- Private whispers ---
  getWhisperStatus: () => ipcRenderer.invoke('whisper:getStatus'),
  openWhisperRoom: (investigationId) => ipcRenderer.invoke('whisper:open', investigationId),
  closeWhisperRoom: () => ipcRenderer.invoke('whisper:close'),
  chooseWhisperAddress: (address) => ipcRenderer.invoke('whisper:chooseAddress', address),
  setWhisperRouting: (investigatorId, mode) => ipcRenderer.invoke('whisper:setRouting', investigatorId, mode),
  renewWhisperSeat: (investigatorId) => ipcRenderer.invoke('whisper:renewSeat', investigatorId),
  copyWhisperLink: (investigatorId) => ipcRenderer.invoke('whisper:copyLink', investigatorId),
  sendWhisper: (investigatorId, cue) => ipcRenderer.invoke('whisper:send', investigatorId, cue),
  stopWhisper: (investigatorId, cueId) => ipcRenderer.invoke('whisper:stop', investigatorId, cueId),
  publishWhisperSheets: (sheets) => ipcRenderer.invoke('whisper:publishSheets', sheets),
  sendWhisperLetter: (investigatorId, text) => ipcRenderer.invoke('whisper:letter', investigatorId, text),
  onWhisperAct: (listener) => listenTo('whisper:act', listener),
  answerWhisperAct: (investigatorId, actId, isAccepted) => ipcRenderer.invoke('whisper:answerAct', investigatorId, actId, isAccepted),
  onWhisperStatus: (listener) => listenTo('whisper:status', listener),
  onWhisperLost: (listener) => listenTo('whisper:lost', listener),

  // --- Playlists ---
  createPlaylist: (data) => ipcRenderer.invoke('playlist:create', data),
  getPlaylists: (investigationId) =>
    ipcRenderer.invoke('playlist:getByInvestigation', investigationId),
  updatePlaylist: (id, data) => ipcRenderer.invoke('playlist:update', id, data),
  deletePlaylist: (id) => ipcRenderer.invoke('playlist:delete', id),
  reorderPlaylist: (id, itemIds) => ipcRenderer.invoke('playlist:reorder', id, itemIds),
  reorderPlaylists: (investigationId, playlistIds) => ipcRenderer.invoke('playlist:reorderAll', investigationId, playlistIds),
  setPlaylistInLive: (id, isShown) => ipcRenderer.invoke('playlist:setShowInLive', id, isShown),
  duplicatePlaylist: (id) => ipcRenderer.invoke('playlist:duplicate', id),
  addPlaylistItem: (data) => ipcRenderer.invoke('playlist:addItem', data),
  removePlaylistItem: (itemId) => ipcRenderer.invoke('playlist:removeItem', itemId),

  // --- Scenes ---
  getScenes: (investigationId) => ipcRenderer.invoke('scene:getByInvestigation', investigationId),
  createScene: (data) => ipcRenderer.invoke('scene:create', data),
  updateScene: (id, data) => ipcRenderer.invoke('scene:update', id, data),
  deleteScene: (id) => ipcRenderer.invoke('scene:delete', id),
  reorderScenes: (investigationId, sceneIds) => ipcRenderer.invoke('scene:reorder', investigationId, sceneIds),
  setSceneInLive: (id, isShown) => ipcRenderer.invoke('scene:setShowInLive', id, isShown),
  duplicateScene: (id) => ipcRenderer.invoke('scene:duplicate', id),

  // --- Global shortcuts ---
  claimGlobalShortcuts: (mode) => ipcRenderer.invoke('shortcuts:claim', mode),
  onGlobalShortcut: (listener) => listenTo('shortcuts:pressed', listener),

  // --- Files ---
  getPathForFile: (file) => webUtils.getPathForFile(file),

  // --- Audio ---
  downloadAudio: (uri) => ipcRenderer.invoke('audio:download', uri),
  cancelDownload: () => ipcRenderer.invoke('audio:cancelDownload'),

  hasMenuMusic: () => ipcRenderer.invoke('audio:hasMenuMusic'),

  // --- App ---
  getVersionInfo: () => ipcRenderer.invoke('app:getVersionInfo'),
  getUpdateState: () => ipcRenderer.invoke('app:getUpdateState'),
  onUpdateState: (listener) => listenTo('app:updateState', listener),
  checkUpdates: () => ipcRenderer.invoke('app:checkUpdates'),
  downloadUpdate: () => ipcRenderer.invoke('app:downloadUpdate'),
  installUpdate: () => ipcRenderer.invoke('app:installUpdate'),
  openExternalUrl: (url) => ipcRenderer.invoke('app:openExternalUrl', url),

  // --- Lifecycle ---
  keepAwake: (isWanted) => ipcRenderer.invoke('session:keepAwake', isWanted),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  onBeforeClose: (save) => {
    const listener = () => {
      save().then(
        (isSaved) => ipcRenderer.send('app:closeReady', isSaved),
        () => ipcRenderer.send('app:closeReady', false)
      )
    }
    ipcRenderer.on('app:beforeClose', listener)
    return () => ipcRenderer.off('app:beforeClose', listener)
  },

  // --- Session Log ---
  logEvent: (batch) => ipcRenderer.invoke('session:log', batch),
  getSessionLog: (investigationId) =>
    ipcRenderer.invoke('session:getLog', investigationId),
  exportSession: (investigationId, format) =>
    ipcRenderer.invoke('session:export', investigationId, format)
}

contextBridge.exposeInMainWorld('api', api)
