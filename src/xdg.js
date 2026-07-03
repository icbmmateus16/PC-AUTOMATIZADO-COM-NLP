// Pastas oficiais do usuário (XDG): lê ~/.config/user-dirs.dirs
// para usar os caminhos reais do sistema (ex.: ~/Músicas no Ubuntu pt-BR).
const fs = require('fs');
const path = require('path');
const os = require('os');

function lerUserDirs() {
  const lidas = {};
  try {
    const txt = fs.readFileSync(path.join(os.homedir(), '.config', 'user-dirs.dirs'), 'utf8');
    for (const linha of txt.split('\n')) {
      const m = /^XDG_(\w+)_DIR="(.*)"$/.exec(linha.trim());
      if (m) lidas[m[1].toLowerCase()] = m[2].replace('$HOME', os.homedir());
    }
  } catch {}
  const ou = (chave, padrao) => lidas[chave] || path.join(os.homedir(), padrao);
  return {
    desktop: ou('desktop', 'Desktop'),
    download: ou('download', 'Downloads'),
    documents: ou('documents', 'Documentos'),
    music: ou('music', 'Música'),
    pictures: ou('pictures', 'Imagens'),
    videos: ou('videos', 'Vídeos'),
  };
}

module.exports = { xdg: lerUserDirs() };
