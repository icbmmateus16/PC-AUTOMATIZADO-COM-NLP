// Motor de automação do MAESTRO: gatilhos (arquivo, horário, intervalo) e ações.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, exec } = require('child_process');
const apps = require('./apps');

const CATEGORIAS = {
  'Imagens': ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'heic', 'avif'],
  'Documentos': ['pdf', 'doc', 'docx', 'odt', 'txt', 'rtf', 'epub', 'md'],
  'Planilhas': ['xls', 'xlsx', 'csv', 'ods'],
  'Vídeos': ['mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv'],
  'Música': ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'opus'],
  'Compactados': ['zip', 'rar', '7z', 'tar', 'gz', 'xz', 'bz2'],
  'Instaladores': ['deb', 'appimage', 'rpm', 'snap', 'run'],
};

// Arquivos temporários de download que devem ser ignorados
const IGNORAR = ['.crdownload', '.part', '.tmp', '.download', '.partial'];

class Engine {
  constructor(store, { onEvento, onPausa } = {}) {
    this.store = store;
    this.onEvento = onEvento || (() => {});
    this.onPausa = onPausa || (() => {});
    this.watchers = new Map(); // pasta -> fs.FSWatcher
    this.vistos = new Set(); // debounce de arquivos recém-processados
    this.ticker = null;
    this.pausaAte = null; // null = ativo; timestamp = pausado até; Infinity = até retomar
    this._sysState = new Map(); // regra.id -> estado de histerese dos gatilhos de sistema
    this._procState = new Map(); // regra.id -> app estava aberto no último pulso
    this._procChecking = false;
  }

  // ---------- PAUSA (SNOOZE) ----------

  pausar(ms) {
    this.pausaAte = ms ? Date.now() + ms : Infinity;
    this.onPausa(this.pausaInfo());
  }

  retomar() {
    this.pausaAte = null;
    this.onPausa(this.pausaInfo());
  }

  pausada() {
    if (!this.pausaAte) return false;
    if (this.pausaAte !== Infinity && Date.now() > this.pausaAte) {
      this.retomar(); // pausa expirou
      return false;
    }
    return true;
  }

  pausaInfo() {
    const pausada = !!this.pausaAte && (this.pausaAte === Infinity || Date.now() <= this.pausaAte);
    return { pausada, ate: pausada && this.pausaAte !== Infinity ? this.pausaAte : null };
  }

  start() {
    this.stop();
    this._montarWatchers();
    // Ticker de 5s para gatilhos de horário, intervalo e app aberto.
    this.ticker = setInterval(() => this._tick(), 5000);
    this._tick();
  }

  stop() {
    for (const w of this.watchers.values()) w.close();
    this.watchers.clear();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  reload() {
    this.start();
  }

  // ---------- GATILHOS DE ARQUIVO ----------

  _pastasVigiadas() {
    const pastas = new Set();
    for (const r of this.store.data.regras) {
      if (r.enabled && r.trigger.type === 'file') pastas.add(expandir(r.trigger.folder));
    }
    const org = this.store.data.organizador;
    if (org.enabled) pastas.add(expandir(org.folder));
    return pastas;
  }

  _montarWatchers() {
    for (const pasta of this._pastasVigiadas()) {
      if (this.watchers.has(pasta)) continue;
      if (!fs.existsSync(pasta)) continue;
      let w;
      try {
        const fsw = fs.watch(pasta, (evento, nome) => {
          if (!nome) return;
          this._arquivoDetectado(pasta, nome);
        });
        // Se o watcher nativo falhar depois (ex.: limite de inotify), cai para polling
        fsw.on('error', () => {
          fsw.close();
          if (this.watchers.get(pasta)?._nativo) {
            this.watchers.set(pasta, this._criarPolling(pasta));
          }
        });
        w = { _nativo: true, close: () => fsw.close() };
      } catch {
        // Limite de inotify do sistema atingido: vigia por verificação periódica
        w = this._criarPolling(pasta);
      }
      this.watchers.set(pasta, w);
    }
  }

  _criarPolling(pasta) {
    let anteriores;
    try { anteriores = new Set(fs.readdirSync(pasta)); } catch { anteriores = new Set(); }
    const timer = setInterval(() => {
      let atuais;
      try { atuais = fs.readdirSync(pasta); } catch { return; }
      for (const nome of atuais) {
        if (!anteriores.has(nome)) this._arquivoDetectado(pasta, nome);
      }
      anteriores = new Set(atuais);
    }, 3000);
    return { _nativo: false, close: () => clearInterval(timer) };
  }

  async _arquivoDetectado(pasta, nome) {
    if (this.pausada()) return;
    const caminho = path.join(pasta, nome);
    const chave = caminho;
    if (this.vistos.has(chave)) return;
    if (IGNORAR.some((suf) => nome.toLowerCase().endsWith(suf))) return;
    if (nome.startsWith('.')) return;

    // Fica marcado como "visto" enquanto espera estabilizar (downloads longos)
    this.vistos.add(chave);
    try {
      // Espera o arquivo existir e ficar estável (download concluído)
      const estavel = await esperarEstavel(caminho);
      if (!estavel) return;

      const ext = path.extname(nome).slice(1).toLowerCase();

      // 1. Regras com gatilho de arquivo nessa pasta
      for (const r of this.store.data.regras) {
        if (!r.enabled || r.trigger.type !== 'file') continue;
        if (expandir(r.trigger.folder) !== pasta) continue;
        const exts = r.trigger.extensions || [];
        if (exts.length && !exts.includes(ext)) continue;
        await this._executarAcoes(r, { filePath: caminho, fileName: nome });
      }

      // 2. Organizador automático
      const org = this.store.data.organizador;
      if (org.enabled && expandir(org.folder) === pasta) {
        await this._organizarArquivo(caminho, nome, ext, org);
      }
    } finally {
      // Debounce curto após terminar, para absorver eventos atrasados do fs
      setTimeout(() => this.vistos.delete(chave), 10000);
    }
  }

  // Faxina: organiza tudo que JÁ está na pasta vigiada. Retorna quantos moveu.
  async organizarTudo() {
    const org = this.store.data.organizador;
    const pasta = expandir(org.folder);
    let nomes;
    try { nomes = fs.readdirSync(pasta); } catch { return 0; }

    let movidos = 0;
    const lote = []; // movimentos para poder desfazer a faxina inteira
    for (const nome of nomes) {
      if (nome.startsWith('.')) continue;
      if (IGNORAR.some((suf) => nome.toLowerCase().endsWith(suf))) continue;
      const caminho = path.join(pasta, nome);
      try { if (!fs.statSync(caminho).isFile()) continue; } catch { continue; }
      const ext = path.extname(nome).slice(1).toLowerCase();
      if (!ext) continue;
      const destino = await this._organizarArquivo(caminho, nome, ext, org, true);
      if (destino) {
        movidos++;
        lote.push({ de: destino, para: pasta });
      }
    }

    if (movidos > 0) {
      this._registrar({
        tipo: 'organizador',
        titulo: `Faxina completa: ${movidos} arquivo${movidos === 1 ? '' : 's'} organizado${movidos === 1 ? '' : 's'}`,
        detalhe: `Tudo que estava em ${pasta.replace(os.homedir(), '~')} foi para as pastas certas`,
        icone: '🗂️',
        desfazerLote: lote,
      });
    }
    return movidos;
  }

  async _organizarArquivo(caminho, nome, ext, org, silencioso = false) {
    for (const [cat, exts] of Object.entries(CATEGORIAS)) {
      if (!org.categorias[cat]) continue;
      if (!exts.includes(ext)) continue;

      // Pasta real do sistema + subpasta por extensão:
      // relatorio.pdf -> ~/Documentos/PDF, foto.png -> ~/Imagens/PNG
      const base = (org.destinos && org.destinos[cat]) || path.join(expandir(org.folder), cat);
      const destino = path.join(expandir(base), ext.toUpperCase());

      // Nunca mover para a própria pasta vigiada
      if (path.resolve(destino) === path.resolve(expandir(org.folder))) return;

      try {
        // Se o arquivo já sumiu (uma regra moveu antes), não faz nada
        if (!fs.existsSync(caminho)) return;
        const final = await moverArquivo(caminho, destino);
        if (!silencioso) {
          this._registrar({
            tipo: 'organizador',
            titulo: `Organizei "${nome}"`,
            detalhe: `Movido para ${destino.replace(os.homedir(), '~')}`,
            icone: '🗂️',
            desfazer: { de: final, para: path.dirname(caminho) },
          });
        }
        return final;
      } catch (e) {
        console.error('Organizador falhou:', e.message);
      }
      return;
    }
  }

  // ---------- GATILHOS DE TEMPO ----------

  _tick() {
    if (this.pausada()) return;
    const agora = new Date();
    const hhmm = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
    const hoje = agora.toDateString();
    const diaSemana = agora.getDay();

    for (const r of this.store.data.regras) {
      if (!r.enabled) continue;

      if (r.trigger.type === 'time') {
        if (r.trigger.at === hhmm && gatilhoRodaNoDia(r.trigger, diaSemana) && r._ultimoDia !== hoje) {
          r._ultimoDia = hoje;
          this.store.save();
          this._executarAcoes(r, {});
        }
      }

      if (r.trigger.type === 'interval') {
        const intervaloMs = (r.trigger.everyMinutes || 60) * 60000;
        const ultimo = r._ultimaExec || 0;
        if (Date.now() - ultimo >= intervaloMs) {
          r._ultimaExec = Date.now();
          this.store.save();
          this._executarAcoes(r, {});
        }
      }
    }

    this._checkProcessTriggers();
  }

  // ---------- GATILHOS DE APP ABERTO ----------

  _checkProcessTriggers() {
    const regras = this.store.data.regras.filter((r) => r.enabled && r.trigger.type === 'process');
    if (!regras.length || this._procChecking) return;

    this._procChecking = true;
    exec('ps -eo comm=,args=', { maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      this._procChecking = false;
      if (err) return;
      const linhas = stdout.split('\n').map((l) => l.trim()).filter(Boolean);

      for (const r of regras) {
        const termos = Array.isArray(r.trigger.match) ? r.trigger.match : [r.trigger.name];
        const status = statusProcesso(linhas, termos);
        const aberto = status.count > 0;
        const st = this._procState.get(r.id);

        if (!st) {
          this._procState.set(r.id, { aberto, count: status.count });
          if (aberto && (r.execucoes || 0) === 0) {
            this._executarAcoes(r, { appName: r.trigger.name });
          }
          continue;
        }

        const abriu = !st.aberto && aberto;
        const novaInstancia = r.trigger.watchInstances
          && permiteContarInstancias(termos)
          && aberto
          && status.count > (st.count || 0);
        if (abriu || novaInstancia) this._executarAcoes(r, { appName: r.trigger.name });
        st.aberto = aberto;
        st.count = status.count;
      }
    });
  }

  // ---------- GATILHOS DE SISTEMA (PULSO) ----------

  // Chamado a cada amostra do monitor (~2s). Usa histerese + cooldown para
  // disparar uma vez quando o limiar é cruzado, e rearmar só quando a métrica
  // se afasta do limiar — sem chuva de notificações.
  checkSystemTriggers(s) {
    if (this.pausada()) return;
    for (const r of this.store.data.regras) {
      if (!r.enabled || r.trigger.type !== 'system') continue;
      const t = r.trigger;
      const val = valorMetrica(s, t.metric);
      if (val == null) continue;

      const cond = t.op === '<' ? val < t.value : val > t.value;
      const st = this._sysState.get(r.id) || { disparada: false, desde: null, ultimoDisparo: 0 };

      if (cond) {
        if (!st.desde) st.desde = Date.now();
        const sustentou = !t.sustainSeconds || Date.now() - st.desde >= t.sustainSeconds * 1000;
        const foraDoCooldown = Date.now() - st.ultimoDisparo > 60000;
        if (!st.disparada && sustentou && foraDoCooldown) {
          st.disparada = true;
          st.ultimoDisparo = Date.now();
          this._executarAcoes(r, { valor: Math.round(val) });
        }
      } else {
        st.desde = null;
        // Rearma quando a métrica se afasta do limiar (margem de 3%, mín. 2 pontos)
        const margem = Math.max(2, t.value * 0.03);
        const rearmada = t.op === '<' ? val > t.value + margem : val < t.value - margem;
        if (rearmada) st.disparada = false;
      }
      this._sysState.set(r.id, st);
    }
  }

  // ---------- AÇÕES ----------

  async _executarAcoes(regra, ctx) {
    for (const acao of regra.actions) {
      try {
        await this.executarAcao(acao, ctx);
      } catch (e) {
        console.error(`Ação falhou na regra "${regra.name}":`, e.message);
        this._registrar({
          tipo: 'erro',
          titulo: `Ação falhou na regra "${regra.name}"`,
          detalhe: e.message,
          icone: '⚠️',
        });
      }
    }
    regra.execucoes = (regra.execucoes || 0) + 1;
    const detalhe = ctx.fileName ? `Arquivo: ${ctx.fileName}`
      : ctx.valor != null ? `Valor no momento: ${ctx.valor}%`
      : ctx.appName ? `App aberto: ${ctx.appName}`
      : descreverGatilho(regra.trigger);
    this._registrar({
      tipo: regra.trigger.type === 'system' ? 'sistema' : 'regra',
      titulo: `Regra "${regra.name}" executada`,
      detalhe,
      icone: '⚡',
      ...(ctx.movido ? { desfazer: ctx.movido } : {}),
    });
  }

  // Move um arquivo para uma pasta (usado também pelo "desfazer" do histórico)
  moverParaPasta(origem, pastaDestino) {
    return moverArquivo(origem, expandir(pastaDestino));
  }

  async executarAcao(acao, ctx = {}) {
    switch (acao.type) {
      case 'move': {
        if (!ctx.filePath) return;
        const destino = expandir(acao.dest);
        const final = await moverArquivo(ctx.filePath, destino);
        ctx.movido = { de: final, para: path.dirname(ctx.filePath) };
        break;
      }
      case 'notify': {
        const msg = (acao.message || 'Automação executada!')
          .replace('{arquivo}', ctx.fileName || '')
          .replace('{valor}', ctx.valor != null ? ctx.valor : '');
        notificar('MAESTRO', msg);
        break;
      }
      case 'open': {
        abrir(acao.target);
        break;
      }
      case 'command': {
        exec(acao.cmd, { shell: '/bin/bash' });
        break;
      }
      case 'app': {
        this.abrirApp(acao.cmd);
        break;
      }
    }
  }

  // Abre um app: primeiro tenta a galeria (.desktop via gtk-launch),
  // senão roda como comando — e avisa no histórico se falhar.
  abrirApp(valor, rotulo) {
    const nome = rotulo || valor;
    const avisarFalha = () => this._registrar({
      tipo: 'erro',
      titulo: `Não consegui abrir "${nome}"`,
      detalhe: 'Edite o modo/regra e escolha o app na galeria.',
      icone: '⚠️',
    });

    const app = apps.achar(valor);
    if (app) return apps.lancar(app, avisarFalha);

    const filho = spawn(valor, [], { shell: '/bin/bash', detached: true, stdio: 'ignore' });
    filho.once('error', avisarFalha);
    filho.once('exit', (code) => { if (code === 127) avisarFalha(); });
    filho.unref();
  }

  // ---------- MODOS ----------

  async executarModo(modo) {
    for (const item of modo.items) {
      try {
        if (item.type === 'url' || item.type === 'folder') abrir(item.value);
        else this.abrirApp(item.value, item.label);
        // Pequeno intervalo entre lançamentos para não sobrecarregar
        await new Promise((res) => setTimeout(res, 400));
      } catch (e) {
        console.error('Item do modo falhou:', e.message);
      }
    }
    modo.execucoes = (modo.execucoes || 0) + 1;
    this._registrar({
      tipo: 'modo',
      titulo: `Modo "${modo.name}" ativado`,
      detalhe: `${modo.items.length} ite${modo.items.length === 1 ? 'm' : 'ns'} lançado${modo.items.length === 1 ? '' : 's'}`,
      icone: modo.emoji || '🚀',
    });
  }

  _registrar(entry) {
    this.store.addHistorico(entry);
    this.onEvento(entry);
  }
}

// ---------- UTILITÁRIOS ----------

function expandir(p) {
  if (!p) return p;
  if (p.startsWith('~')) return path.join(os.homedir(), p.slice(1));
  if (!path.isAbsolute(p)) return path.join(os.homedir(), p);
  return p;
}

// Espera o tamanho do arquivo parar de mudar. Enquanto estiver crescendo
// (download grande via wget/torrent), continua esperando — NUNCA processa
// um arquivo pela metade. Desiste depois de maxMs (2h) ou se o arquivo sumir.
async function esperarEstavel(caminho, maxMs = 2 * 3600 * 1000) {
  const inicio = Date.now();
  let tamanhoAnterior = -1;
  let sumiu = 0;
  while (Date.now() - inicio < maxMs) {
    try {
      const st = fs.statSync(caminho);
      sumiu = 0;
      if (st.size === tamanhoAnterior) return true; // estável (inclui vazio legítimo)
      tamanhoAnterior = st.size;
    } catch {
      if (++sumiu > 3) return false; // arquivo sumiu (renomeado/movido)
    }
    await new Promise((res) => setTimeout(res, 700));
  }
  return false;
}

async function moverArquivo(origem, pastaDestino) {
  fs.mkdirSync(pastaDestino, { recursive: true });
  const nome = path.basename(origem);
  let destino = path.join(pastaDestino, nome);
  // Evita sobrescrever: arquivo.pdf -> arquivo (1).pdf
  let n = 1;
  const ext = path.extname(nome);
  const base = path.basename(nome, ext);
  while (fs.existsSync(destino)) {
    destino = path.join(pastaDestino, `${base} (${n})${ext}`);
    n++;
  }
  try {
    fs.renameSync(origem, destino);
  } catch (e) {
    if (e.code === 'EXDEV') {
      // Destino em outra partição: copia e apaga
      fs.copyFileSync(origem, destino);
      fs.unlinkSync(origem);
    } else throw e;
  }
  return destino;
}

function notificar(titulo, msg) {
  try {
    const { Notification } = require('electron');
    if (Notification && Notification.isSupported()) {
      new Notification({ title: titulo, body: msg }).show();
      return;
    }
  } catch {}
  spawn('notify-send', [titulo, msg], { detached: true, stdio: 'ignore' }).unref();
}

function abrir(alvo) {
  const t = alvo.trim();
  const url = pareceUrl(t) ? (t.startsWith('http') ? t : `https://${t}`) : expandir(t);
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

function pareceUrl(t) {
  return /^https?:\/\//.test(t) || (/^[\w-]+(\.[\w-]+)+/.test(t) && !t.includes('/home/') && !fs.existsSync(expandir(t)));
}

function processoCombina(linha, termos) {
  if (/\bcrashpad\b/i.test(linha)) return false;
  const texto = normalizarBusca(linha);
  return termos
    .map((t) => normalizarBusca(t))
    .filter(Boolean)
    .some((termo) => {
      if (termo.length <= 4) {
        const re = new RegExp(`(^|[\\s/._-])${escapeRe(termo)}($|[\\s/._-])`);
        return re.test(texto);
      }
      return texto.includes(termo);
    });
}

function statusProcesso(linhas, termos) {
  const termosNorm = termos.map((t) => normalizarBusca(t)).filter(Boolean);
  if (ehVsCode(termosNorm)) {
    const count = linhas.filter(linhaVsCode).length;
    return { count };
  }
  return { count: linhas.filter((linha) => processoCombina(linha, termos)).length };
}

function ehVsCode(termosNorm) {
  return termosNorm.some((t) => ['vscode', 'vs code', 'visual studio code', 'code'].includes(t));
}

function linhaVsCode(linha) {
  if (/\bcrashpad\b/i.test(linha)) return false;
  const m = /^(\S+)\s+(.+)$/.exec(linha);
  if (!m || normalizarBusca(m[1]) !== 'code') return false;
  const args = normalizarBusca(m[2]);
  return args.startsWith('/usr/share/code/code')
    && (!args.includes('--type=') || args.includes('--vscode-window-config'));
}

function permiteContarInstancias(termos) {
  return ehVsCode(termos.map((t) => normalizarBusca(t)).filter(Boolean));
}

function normalizarBusca(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ROTULOS_METRICAS = { cpu: 'CPU', ram: 'Memória', disk: 'Disco', battery: 'Bateria' };
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function valorMetrica(s, metric) {
  switch (metric) {
    case 'cpu': return s.cpu;
    case 'ram': return s.ram?.pct;
    case 'disk': return s.disco?.pct;
    case 'battery': return s.bateria ? s.bateria.pct : null;
    default: return null;
  }
}

function descreverGatilho(t) {
  if (t.type === 'file') {
    const exts = (t.extensions || []).length ? t.extensions.map((e) => '.' + e).join(', ') : 'qualquer arquivo';
    return `Novo arquivo (${exts}) em ${t.folder}`;
  }
  if (t.type === 'time') return `${capitalizar(descreverDiasSemana(t.days))} às ${t.at}`;
  if (t.type === 'interval') return `A cada ${t.everyMinutes} min`;
  if (t.type === 'system') {
    const sust = t.sustainSeconds ? ` por ${t.sustainSeconds}s` : '';
    return `${ROTULOS_METRICAS[t.metric] || t.metric} ${t.op === '<' ? 'abaixo de' : 'acima de'} ${t.value}%${sust}`;
  }
  if (t.type === 'process') return `Quando abrir ${t.name}`;
  if (t.type === 'manual') return 'Execução manual';
  return '';
}

function gatilhoRodaNoDia(trigger, diaSemana) {
  const dias = normalizarDiasSemana(trigger.days);
  return !dias.length || dias.includes(diaSemana);
}

function normalizarDiasSemana(days) {
  return [...new Set(Array.isArray(days) ? days.map(Number) : [])]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b);
}

function descreverDiasSemana(days) {
  const dias = normalizarDiasSemana(days);
  if (!dias.length || dias.length === 7) return 'todo dia';
  return dias.map((d) => DIAS_SEMANA[d]).join(', ');
}

function capitalizar(s) {
  return String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
}

module.exports = { Engine, CATEGORIAS, expandir, descreverGatilho };
