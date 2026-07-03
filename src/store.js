// Armazenamento simples em JSON no diretório de dados do usuário.
// Gravação atômica (tmp + rename) e backup .bak da última versão boa,
// para nunca perder regras/modos se o PC desligar no meio da escrita.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { xdg } = require('./xdg');

const PROCESSOS_CONHECIDOS = [
  { re: /\b(?:vs\s*code|vscode|visual studio code|code)\b/, name: 'VS Code', match: ['vscode', 'code', 'visual studio code'] },
  { re: /\bspotify\b/, name: 'Spotify', match: ['spotify'] },
  { re: /\b(?:google chrome|chrome)\b/, name: 'Chrome', match: ['google-chrome', 'chrome'] },
  { re: /\bfirefox\b/, name: 'Firefox', match: ['firefox'] },
  { re: /\bdiscord\b/, name: 'Discord', match: ['discord'] },
  { re: /\btelegram\b/, name: 'Telegram', match: ['telegram-desktop', 'telegram'] },
];

const APPS_CONHECIDOS = [
  { re: /\bgithub desktop\b/, cmd: 'github-desktop' },
  { re: /\bspotify\b/, cmd: 'spotify' },
  { re: /\b(?:google chrome|chrome)\b/, cmd: 'google-chrome' },
  { re: /\bfirefox\b/, cmd: 'firefox' },
  { re: /\b(?:vs\s*code|vscode|visual studio code)\b/, cmd: 'code' },
];

// Destinos padrão do organizador: as pastas REAIS do sistema
function destinosPadrao() {
  return {
    'Imagens': xdg.pictures,
    'Documentos': xdg.documents,
    'Planilhas': xdg.documents,
    'Vídeos': xdg.videos,
    'Música': xdg.music,
    'Compactados': path.join(xdg.download, 'Compactados'),
    'Instaladores': path.join(xdg.download, 'Instaladores'),
  };
}

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'maestro-data.json');
    const { data, precisaSalvar } = this._load();
    this.data = data;
    if (precisaSalvar) this.save();
  }

  _defaults() {
    return {
      modos: [],
      regras: [],
      organizador: {
        enabled: false,
        folder: xdg.download,
        categorias: {
          'Imagens': true,
          'Documentos': true,
          'Planilhas': true,
          'Vídeos': true,
          'Música': true,
          'Compactados': true,
          'Instaladores': true,
        },
        destinos: destinosPadrao(),
      },
      historico: [],
      stats: { totalExecucoes: 0 },
    };
  }

  _load() {
    // Tenta o arquivo principal; se estiver corrompido, recupera do .bak
    for (const arquivo of [this.file, this.file + '.bak']) {
      let data;
      try {
        data = Object.assign(this._defaults(), JSON.parse(fs.readFileSync(arquivo, 'utf8')));
      } catch {
        continue;
      }
      // Migração: dados antigos sem destinos por categoria
      data.organizador.destinos = Object.assign(destinosPadrao(), data.organizador.destinos || {});
      const mudou = migrarRegras(data);
      const recuperado = arquivo !== this.file;
      return { data, precisaSalvar: mudou || recuperado };
    }
    return { data: this._defaults(), precisaSalvar: false };
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    // Guarda a última versão boa antes de substituir
    try { fs.copyFileSync(this.file, this.file + '.bak'); } catch {}
    fs.renameSync(tmp, this.file);
  }

  addHistorico(entry) {
    this.data.historico.unshift({ id: crypto.randomUUID(), ts: Date.now(), ...entry });
    if (this.data.historico.length > 300) this.data.historico.length = 300;
    this.data.stats.totalExecucoes++;
    this.save();
  }
}

function migrarRegras(data) {
  let mudou = false;
  for (const regra of data.regras || []) {
    const trigger = regra.trigger;
    if (!trigger || trigger.type !== 'process') continue;

    const texto = normalizar(`${trigger.name || ''} ${(trigger.match || []).join(' ')}`);
    const conhecido = PROCESSOS_CONHECIDOS.find((app) => app.re.test(texto));
    if (!conhecido) continue;

    const matchAtual = JSON.stringify(trigger.match || []);
    const matchNovo = JSON.stringify(conhecido.match);
    if (trigger.name !== conhecido.name || matchAtual !== matchNovo) {
      trigger.name = conhecido.name;
      trigger.match = conhecido.match;
      mudou = true;
    }

    for (const acao of regra.actions || []) {
      if (!acao || acao.type !== 'app') continue;
      const app = APPS_CONHECIDOS.find((a) => a.re.test(normalizar(acao.cmd)));
      if (app && acao.cmd !== app.cmd) {
        acao.cmd = app.cmd;
        mudou = true;
      }
    }
  }
  return mudou;
}

function normalizar(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

module.exports = Store;
