const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('maestro', {
  getData: () => ipcRenderer.invoke('data:get'),

  salvarModos: (modos) => ipcRenderer.invoke('modos:save', modos),
  rodarModo: (id) => ipcRenderer.invoke('modos:run', id),

  addRegra: (rule) => ipcRenderer.invoke('regras:add', rule),
  updateRegra: (rule) => ipcRenderer.invoke('regras:update', rule),
  toggleRegra: (id) => ipcRenderer.invoke('regras:toggle', id),
  deleteRegra: (id) => ipcRenderer.invoke('regras:delete', id),
  testarRegra: (id) => ipcRenderer.invoke('regras:testar', id),

  parse: (frase) => ipcRenderer.invoke('parser:parse', frase),

  getPulso: () => ipcRenderer.invoke('pulso:get'),
  onPulso: (cb) => ipcRenderer.on('maestro:pulso', (e, s) => cb(s)),

  listarApps: () => ipcRenderer.invoke('apps:list'),

  setOrganizador: (cfg) => ipcRenderer.invoke('organizador:set', cfg),
  organizarAgora: () => ipcRenderer.invoke('organizador:agora'),
  getAutostart: () => ipcRenderer.invoke('autostart:get'),
  setAutostart: (ligado) => ipcRenderer.invoke('autostart:set', ligado),
  limparHistorico: () => ipcRenderer.invoke('historico:clear'),
  desfazer: (id) => ipcRenderer.invoke('historico:desfazer', id),
  escolherPasta: () => ipcRenderer.invoke('dialog:pastas'),
  descreverGatilho: (t) => ipcRenderer.invoke('util:descreverGatilho', t),

  getPausa: () => ipcRenderer.invoke('pausa:get'),
  setPausa: (minutos) => ipcRenderer.invoke('pausa:set', minutos),
  onPausa: (cb) => ipcRenderer.on('maestro:pausa', (e, info) => cb(info)),

  exportarBackup: () => ipcRenderer.invoke('backup:exportar'),
  importarBackup: () => ipcRenderer.invoke('backup:importar'),

  fecharPaleta: () => ipcRenderer.send('paleta:fechar'),
  onPaletaAbrir: (cb) => ipcRenderer.on('paleta:abrir', () => cb()),

  onEvento: (cb) => ipcRenderer.on('maestro:evento', (e, entry) => cb(entry)),

  winMin: () => ipcRenderer.send('win:min'),
  winMax: () => ipcRenderer.send('win:max'),
  winClose: () => ipcRenderer.send('win:close'),
});
