// MAESTRO — processo principal do Electron
const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const Store = require('./store');
const { Engine, CATEGORIAS, descreverGatilho } = require('./engine');
const Monitor = require('./monitor');
const parser = require('./parser');

let win = null;
let paleta = null; // janela da paleta rápida (Ctrl+Alt+M)
let store = null;
let engine = null;
let monitor = null;
let tray = null;
let saindo = false; // true quando o usuário pede pra sair de verdade

const ATALHO_PALETA = 'Control+Alt+M';

const INICIAR_OCULTO = process.argv.includes('--hidden');
const APP_ID = 'maestro';
const APP_DESKTOP = 'maestro.desktop';
const APP_ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const ARQ_AUTOSTART = path.join(os.homedir(), '.config', 'autostart', 'maestro.desktop');
const ARQ_LAUNCHER = path.join(os.homedir(), '.local', 'share', 'applications', 'maestro.desktop');
const ARQ_PID = path.join(os.homedir(), '.config', 'maestro', 'maestro.pid');

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('class', APP_ID);
  app.commandLine.appendSwitch('disable-vulkan');
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}
app.disableHardwareAcceleration();

const lock = app.requestSingleInstanceLock();
if (!lock) {
  app.quit();
} else {
  app.on('second-instance', () => mostrarJanela());

  app.setName('MAESTRO');
  app.setAppUserModelId('com.mateus.maestro');
  // Associa a janela ao lançador da dock (ícone correto no GNOME)
  if (process.platform === 'linux') app.setDesktopName(APP_DESKTOP);

  app.whenReady().then(iniciar);
}

function iniciar() {
  garantirLauncherDesktop();
  registrarPid();

  store = new Store(app.getPath('userData'));
  engine = new Engine(store, {
    onEvento: (entry) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('maestro:evento', entry);
      }
    },
    onPausa: (info) => {
      atualizarMenuTray();
      if (win && !win.isDestroyed()) win.webContents.send('maestro:pausa', info);
    },
  });
  engine.start();

  monitor = new Monitor();
  monitor.start((s) => {
    engine.checkSystemTriggers(s);
    if (win && !win.isDestroyed()) win.webContents.send('maestro:pulso', s);
  });

  criarJanela({ mostrar: !INICIAR_OCULTO });
  criarTray();

  // Paleta rápida de qualquer lugar do sistema
  try {
    globalShortcut.register(ATALHO_PALETA, () => alternarPaleta());
  } catch (e) {
    console.error('Atalho global indisponível:', e.message);
  }
}

function criarJanela({ mostrar = !INICIAR_OCULTO } = {}) {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    icon: APP_ICON,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    show: false,
    focusable: true,
    skipTaskbar: false,
    backgroundColor: '#0b0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  win.once('ready-to-show', () => {
    if (mostrar) apresentarJanela();
  });
  if (mostrar) setTimeout(() => apresentarJanela(), 1200);

  // Fechar a janela NÃO encerra o app: as automações seguem em segundo plano
  win.on('close', (e) => {
    if (saindo) return;
    e.preventDefault();
    win.hide();
  });
  win.on('closed', () => { win = null; });
}

// ---------- PALETA RÁPIDA ----------

function criarPaleta() {
  paleta = new BrowserWindow({
    width: 640,
    height: 380,
    frame: false,
    show: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#0b0d14',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  paleta.loadFile(path.join(__dirname, '..', 'ui', 'palette.html'));
  paleta.on('blur', () => { if (paleta && !paleta.isDestroyed()) paleta.hide(); });
  paleta.on('closed', () => { paleta = null; });
}

function alternarPaleta() {
  if (!paleta || paleta.isDestroyed()) criarPaleta();
  if (paleta.isVisible()) return paleta.hide();
  paleta.center();
  paleta.show();
  paleta.focus();
  paleta.webContents.send('paleta:abrir');
}

function criarTray() {
  try {
    const icone = nativeImage
      .createFromPath(APP_ICON)
      .resize({ width: 22, height: 22 });
    tray = new Tray(icone);
    tray.setToolTip('MAESTRO — piloto automático');
    atualizarMenuTray();
    tray.on('click', () => mostrarJanela());
  } catch (e) {
    console.error('Tray indisponível:', e.message);
  }
}

function atualizarMenuTray() {
  if (!tray) return;
  const pausa = engine.pausaInfo();
  const itensPausa = pausa.pausada
    ? [{
        label: pausa.ate
          ? `⏸ Pausado até ${new Date(pausa.ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} — Retomar`
          : '⏸ Pausado — Retomar agora',
        click: () => engine.retomar(),
      }]
    : [{
        label: 'Pausar automações',
        submenu: [
          { label: 'Por 1 hora', click: () => engine.pausar(3600000) },
          { label: 'Por 8 horas', click: () => engine.pausar(8 * 3600000) },
          { label: 'Até eu retomar', click: () => engine.pausar(null) },
        ],
      }];
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir MAESTRO', click: () => mostrarJanela() },
    { label: `Paleta rápida  (${ATALHO_PALETA.replace('Control', 'Ctrl')})`, click: () => alternarPaleta() },
    { type: 'separator' },
    ...itensPausa,
    {
      label: 'Organizador automático',
      type: 'checkbox',
      checked: !!store.data.organizador.enabled,
      click: (item) => {
        store.data.organizador.enabled = item.checked;
        store.save();
        engine.reload();
      },
    },
    { type: 'separator' },
    { label: 'Sair de verdade', click: () => { saindo = true; app.quit(); } },
  ]));
}

function mostrarJanela() {
  if (!win || win.isDestroyed()) {
    criarJanela({ mostrar: true });
    return;
  }
  apresentarJanela();
}

function apresentarJanela() {
  if (!win || win.isDestroyed()) return;
  win.setSkipTaskbar(false);
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.show();
  win.focus();
  win.moveTop();
  win.webContents.focus();
  // Em alguns GNOME/Wayland o foco vindo de outro processo é ignorado.
  // Este pulso breve força a janela para frente sem deixá-la fixa no topo.
  win.setAlwaysOnTop(true);
  setTimeout(() => {
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(false);
  }, 250);
}

function garantirLauncherDesktop() {
  if (process.platform !== 'linux') return;
  try {
    const launcher = path.join(__dirname, '..', 'maestro.sh');
    fs.mkdirSync(path.dirname(ARQ_LAUNCHER), { recursive: true });
    fs.writeFileSync(ARQ_LAUNCHER, [
      '[Desktop Entry]',
      'Type=Application',
      'Name=MAESTRO',
      'Comment=Seu PC no piloto automático',
      `Exec="${launcher}"`,
      `Icon=${APP_ICON}`,
      'Terminal=false',
      'Categories=Utility;',
      `StartupWMClass=${APP_ID}`,
      'StartupNotify=true',
      'Keywords=automacao;automation;maestro;',
      '',
    ].join('\n'));
  } catch (e) {
    console.error('Não consegui atualizar o lançador:', e.message);
  }
}

function registrarPid() {
  try {
    fs.mkdirSync(path.dirname(ARQ_PID), { recursive: true });
    fs.writeFileSync(ARQ_PID, String(process.pid));
  } catch (e) {
    console.error('Não consegui gravar PID:', e.message);
  }
}

app.on('before-quit', () => { saindo = true; });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  try { fs.unlinkSync(ARQ_PID); } catch {}
});
app.on('activate', () => mostrarJanela());
process.on('SIGUSR2', () => mostrarJanela());

app.on('window-all-closed', () => {
  if (!saindo) return;
  engine?.stop();
  monitor?.stop();
  app.quit();
});

// ---------- IPC ----------

ipcMain.handle('data:get', () => ({
  ...store.data,
  categorias: CATEGORIAS,
  usuario: nomeDoUsuario(),
}));

// Nome de exibição do usuário do sistema (GECOS ou nome de login capitalizado)
function nomeDoUsuario() {
  try {
    const login = os.userInfo().username;
    const linha = fs.readFileSync('/etc/passwd', 'utf8')
      .split('\n')
      .find((l) => l.startsWith(login + ':'));
    const gecos = linha ? linha.split(':')[4].split(',')[0].trim() : '';
    const nome = gecos || login;
    return nome.split(/\s+/)[0].replace(/^./, (c) => c.toUpperCase());
  } catch {
    return '';
  }
}

// Modos
ipcMain.handle('modos:save', (e, modos) => {
  store.data.modos = modos;
  store.save();
  return store.data.modos;
});

ipcMain.handle('modos:run', async (e, id) => {
  const modo = store.data.modos.find((m) => m.id === id);
  if (modo) await engine.executarModo(modo);
  store.save();
  return store.data;
});

// Avisa a janela principal para recarregar os dados (ex.: regra criada pela paleta)
function avisarUI() {
  if (win && !win.isDestroyed()) win.webContents.send('maestro:evento', { tipo: 'refresh' });
}

// Regras
ipcMain.handle('regras:add', (e, rule) => {
  rule.id = crypto.randomUUID();
  rule.execucoes = 0;
  // Regra de intervalo conta a partir de agora — não dispara na criação
  if (rule.trigger?.type === 'interval') rule._ultimaExec = Date.now();
  store.data.regras.push(rule);
  store.save();
  engine.reload();
  avisarUI();
  return store.data.regras;
});

ipcMain.handle('regras:update', (e, rule) => {
  const i = store.data.regras.findIndex((r) => r.id === rule.id);
  if (i >= 0) {
    const atual = store.data.regras[i];
    // Virou regra de intervalo agora: conta a partir de já, sem disparo imediato
    if (rule.trigger?.type === 'interval' && atual.trigger?.type !== 'interval') {
      rule._ultimaExec = Date.now();
    }
    store.data.regras[i] = { ...atual, ...rule };
  }
  store.save();
  engine.reload();
  avisarUI();
  return store.data.regras;
});

ipcMain.handle('regras:toggle', (e, id) => {
  const r = store.data.regras.find((r) => r.id === id);
  if (r) r.enabled = !r.enabled;
  store.save();
  engine.reload();
  return store.data.regras;
});

ipcMain.handle('regras:delete', (e, id) => {
  store.data.regras = store.data.regras.filter((r) => r.id !== id);
  store.save();
  engine.reload();
  return store.data.regras;
});

ipcMain.handle('regras:testar', async (e, id) => {
  const r = store.data.regras.find((r) => r.id === id);
  if (!r) return store.data;
  for (const acao of r.actions) {
    try { await engine.executarAcao(acao, { fileName: '(teste)' }); } catch {}
  }
  store.addHistorico({
    tipo: 'teste',
    titulo: `Teste da regra "${r.name}"`,
    detalhe: 'Executada manualmente',
    icone: '🧪',
  });
  return store.data;
});

// Parser de linguagem natural
ipcMain.handle('parser:parse', (e, frase) => parser.parse(frase));

// Pulso (monitor de sistema)
ipcMain.handle('pulso:get', () => monitor?.snapshot || null);

// Galeria de apps instalados
ipcMain.handle('apps:list', () => require('./apps').listar());

// Organizador
ipcMain.handle('organizador:set', (e, config) => {
  store.data.organizador = { ...store.data.organizador, ...config };
  store.save();
  engine.reload();
  atualizarMenuTray();
  return store.data.organizador;
});

// Faxina: organiza o que JÁ está na pasta vigiada
ipcMain.handle('organizador:agora', () => engine.organizarTudo());

// Iniciar com o PC (autostart do GNOME)
ipcMain.handle('autostart:get', () => fs.existsSync(ARQ_AUTOSTART));
ipcMain.handle('autostart:set', (e, ligado) => {
  if (ligado) {
    const launcher = path.join(__dirname, '..', 'maestro.sh');
    fs.mkdirSync(path.dirname(ARQ_AUTOSTART), { recursive: true });
    fs.writeFileSync(ARQ_AUTOSTART, [
      '[Desktop Entry]',
      'Type=Application',
      'Name=MAESTRO',
      'Comment=Automações do MAESTRO em segundo plano',
      `Exec="${launcher}" --hidden`,
      `Icon=${APP_ICON}`,
      `StartupWMClass=${APP_ID}`,
      'X-GNOME-Autostart-enabled=true',
      'NoDisplay=true',
      '',
    ].join('\n'));
  } else {
    try { fs.unlinkSync(ARQ_AUTOSTART); } catch {}
  }
  return fs.existsSync(ARQ_AUTOSTART);
});

// Histórico
ipcMain.handle('historico:clear', () => {
  store.data.historico = [];
  store.save();
  return [];
});

// Desfazer um movimento de arquivo (ou o lote inteiro de uma faxina)
ipcMain.handle('historico:desfazer', async (e, id) => {
  const h = store.data.historico.find((x) => x.id === id);
  if (!h || h.desfeito) return { ok: false, dados: store.data };
  const movimentos = h.desfazerLote || (h.desfazer ? [h.desfazer] : []);
  let devolvidos = 0;
  let falhas = 0;
  for (const mv of movimentos) {
    try {
      await engine.moverParaPasta(mv.de, mv.para);
      devolvidos++;
    } catch {
      falhas++; // arquivo já foi movido/apagado manualmente
    }
  }
  h.desfeito = true;
  store.addHistorico({
    tipo: 'desfazer',
    titulo: `Desfeito: ${devolvidos} arquivo${devolvidos === 1 ? '' : 's'} devolvido${devolvidos === 1 ? '' : 's'}`,
    detalhe: falhas ? `${falhas} não encontrado${falhas === 1 ? '' : 's'} (movido ou apagado depois)` : 'Tudo voltou para o lugar original',
    icone: '↩️',
  });
  return { ok: devolvidos > 0, devolvidos, falhas, dados: store.data };
});

// Pausa geral das automações (snooze)
ipcMain.handle('pausa:get', () => engine.pausaInfo());
ipcMain.handle('pausa:set', (e, minutos) => {
  if (!minutos) engine.retomar();
  else if (minutos < 0) engine.pausar(null); // até retomar
  else engine.pausar(minutos * 60000);
  return engine.pausaInfo();
});

// Backup: exportar/importar regras, modos e organizador
ipcMain.handle('backup:exportar', async () => {
  const hoje = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win, {
    title: 'Exportar backup do MAESTRO',
    defaultPath: path.join(os.homedir(), `maestro-backup-${hoje}.json`),
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, JSON.stringify({
    maestro: 1,
    exportadoEm: new Date().toISOString(),
    regras: store.data.regras,
    modos: store.data.modos,
    organizador: store.data.organizador,
  }, null, 2));
  return res.filePath;
});

ipcMain.handle('backup:importar', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Importar backup do MAESTRO',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  let backup;
  try {
    backup = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
  } catch {
    return { erro: 'Este arquivo não é um backup válido do MAESTRO.' };
  }
  if (!backup || backup.maestro !== 1) return { erro: 'Este arquivo não é um backup válido do MAESTRO.' };

  // Mescla por id: regra/modo existente é atualizado, novo é adicionado
  const mesclar = (atuais, importados) => {
    let novos = 0;
    for (const item of Array.isArray(importados) ? importados : []) {
      if (!item || typeof item !== 'object') continue;
      const i = item.id ? atuais.findIndex((x) => x.id === item.id) : -1;
      if (i >= 0) atuais[i] = item;
      else {
        if (!item.id) item.id = crypto.randomUUID();
        atuais.push(item);
        novos++;
      }
    }
    return novos;
  };
  const regrasNovas = mesclar(store.data.regras, backup.regras);
  const modosNovos = mesclar(store.data.modos, backup.modos);
  if (backup.organizador && typeof backup.organizador === 'object') {
    store.data.organizador = { ...store.data.organizador, ...backup.organizador };
  }
  store.save();
  engine.reload();
  atualizarMenuTray();
  avisarUI();
  return { regras: regrasNovas, modos: modosNovos };
});

// Paleta rápida
ipcMain.on('paleta:fechar', () => { if (paleta && !paleta.isDestroyed()) paleta.hide(); });

// Diálogo de pasta
ipcMain.handle('dialog:pastas', async () => {
  const res = await dialog.showOpenDialog(win, {
    properties: ['openDirectory'],
    title: 'Escolha uma pasta',
  });
  return res.canceled ? null : res.filePaths[0];
});

// Descrever gatilho (para a UI)
ipcMain.handle('util:descreverGatilho', (e, t) => descreverGatilho(t));

// Controles da janela
ipcMain.on('win:min', () => win?.minimize());
ipcMain.on('win:max', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
ipcMain.on('win:close', () => win?.close());
