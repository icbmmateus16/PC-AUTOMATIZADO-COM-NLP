// Galeria de aplicativos instalados: escaneia arquivos .desktop
// (deb, snap, flatpak), resolve ícones e lança via gtk-launch.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const DIRS_DESKTOP = [
  path.join(os.homedir(), '.local/share/applications'),
  '/usr/share/applications',
  '/usr/local/share/applications',
  '/var/lib/snapd/desktop/applications',
  '/var/lib/flatpak/exports/share/applications',
  path.join(os.homedir(), '.local/share/flatpak/exports/share/applications'),
];

const DIRS_ICONES = [
  '/usr/share/icons/hicolor/512x512/apps',
  '/usr/share/icons/hicolor/256x256/apps',
  '/usr/share/icons/hicolor/128x128/apps',
  '/usr/share/icons/hicolor/96x96/apps',
  '/usr/share/icons/hicolor/64x64/apps',
  '/usr/share/icons/hicolor/48x48/apps',
  '/usr/share/icons/hicolor/scalable/apps',
  '/usr/share/icons/Yaru/512x512/apps',
  '/usr/share/icons/Yaru/256x256/apps',
  '/usr/share/icons/Yaru/48x48/apps',
  '/usr/share/icons/Yaru/scalable/apps',
  '/usr/share/pixmaps',
];

let cache = null;

function listar() {
  if (cache) return cache;
  const porNome = new Map(); // dedupe por nome (prioridade pela ordem de DIRS_DESKTOP)

  for (const dir of DIRS_DESKTOP) {
    let arquivos;
    try { arquivos = fs.readdirSync(dir); } catch { continue; }
    for (const arq of arquivos) {
      if (!arq.endsWith('.desktop')) continue;
      const app = parseDesktop(path.join(dir, arq));
      if (!app) continue;
      const chave = app.name.toLowerCase();
      if (!porNome.has(chave)) porNome.set(chave, app);
    }
  }

  cache = [...porNome.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  return cache;
}

function parseDesktop(arquivo) {
  let txt;
  try { txt = fs.readFileSync(arquivo, 'utf8'); } catch { return null; }

  const campos = {};
  let dentro = false;
  for (const linha of txt.split('\n')) {
    const l = linha.trim();
    if (l.startsWith('[')) {
      if (dentro) break; // acabou a seção [Desktop Entry]
      dentro = l === '[Desktop Entry]';
      continue;
    }
    if (!dentro) continue;
    const i = l.indexOf('=');
    if (i > 0) campos[l.slice(0, i)] = l.slice(i + 1);
  }

  if (campos.Type !== 'Application') return null;
  if (campos.NoDisplay === 'true' || campos.Hidden === 'true') return null;
  if (!campos.Exec) return null;

  const name = campos['Name[pt_BR]'] || campos['Name[pt]'] || campos.Name;
  if (!name) return null;

  return {
    id: path.basename(arquivo, '.desktop'),
    name,
    desc: campos['Comment[pt_BR]'] || campos['Comment[pt]'] || campos.GenericName || '',
    exec: campos.Exec.replace(/%[a-zA-Z]/g, '').trim(),
    icon: resolverIcone(campos.Icon),
  };
}

function resolverIcone(nome) {
  if (!nome) return null;
  if (nome.startsWith('/')) return fs.existsSync(nome) ? nome : null;
  for (const dir of DIRS_ICONES) {
    for (const ext of ['.png', '.svg']) {
      const p = path.join(dir, nome + ext);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

// Acha um app pelo id do .desktop ou pelo nome exato
function achar(valor) {
  if (!valor) return null;
  const lista = listar();
  const v = valor.toLowerCase().replace(/\.desktop$/, '');
  return (
    lista.find((a) => a.id.toLowerCase() === v) ||
    lista.find((a) => a.name.toLowerCase() === valor.toLowerCase()) ||
    null
  );
}

// Lança pelo id do .desktop — o jeito certo: respeita snap, flatpak,
// variáveis de ambiente e flags do Exec.
function lancar(app, aoFalhar) {
  const filho = spawn('gtk-launch', [app.id], { detached: true, stdio: 'ignore' });
  filho.once('error', () => aoFalhar && aoFalhar());
  filho.once('exit', (code) => { if (code !== 0 && aoFalhar) aoFalhar(); });
  filho.unref();
}

module.exports = { listar, achar, lancar };
