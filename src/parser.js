// Parser de linguagem natural (PT-BR) do MAESTRO.
// Transforma frases como "quando eu baixar um pdf, mova para Documentos"
// em regras estruturadas { trigger, actions }.

const path = require('path');
const os = require('os');
const { xdg } = require('./xdg');

// Mapa de acentos 1:1 (preserva o tamanho da string, então os índices
// do texto normalizado correspondem aos do texto original)
const ACENTOS = {
  'á': 'a', 'à': 'a', 'ã': 'a', 'â': 'a', 'ä': 'a',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'í': 'i', 'ì': 'i', 'î': 'i',
  'ó': 'o', 'ò': 'o', 'õ': 'o', 'ô': 'o', 'ö': 'o',
  'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
  'ç': 'c',
};

function normalizar(s) {
  return s.toLowerCase().replace(/[áàãâäéèêëíìîóòõôöúùûüç]/g, (c) => ACENTOS[c] || c);
}

// Tipos de arquivo reconhecidos por palavra-chave
const TIPOS_ARQUIVO = [
  { palavras: ['pdf', 'pdfs'], exts: ['pdf'], rotulo: 'PDF' },
  { palavras: ['imagem', 'imagens', 'foto', 'fotos', 'print', 'prints', 'screenshot', 'screenshots'], exts: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'], rotulo: 'imagem' },
  { palavras: ['video', 'videos', 'filme', 'filmes'], exts: ['mp4', 'mkv', 'avi', 'mov', 'webm'], rotulo: 'vídeo' },
  { palavras: ['musica', 'musicas', 'audio', 'audios', 'som', 'sons'], exts: ['mp3', 'wav', 'ogg', 'flac', 'm4a'], rotulo: 'música' },
  { palavras: ['zip', 'zips', 'rar', 'compactado', 'compactados', 'arquivo compactado'], exts: ['zip', 'rar', '7z', 'tar', 'gz'], rotulo: 'compactado' },
  { palavras: ['planilha', 'planilhas', 'excel', 'csv'], exts: ['xls', 'xlsx', 'csv', 'ods'], rotulo: 'planilha' },
  { palavras: ['documento', 'documentos', 'word', 'texto', 'textos'], exts: ['doc', 'docx', 'odt', 'txt', 'rtf'], rotulo: 'documento' },
  { palavras: ['instalador', 'instaladores', 'programa', 'programas'], exts: ['deb', 'appimage', 'rpm'], rotulo: 'instalador' },
  { palavras: ['torrent', 'torrents'], exts: ['torrent'], rotulo: 'torrent' },
];

// Pastas conhecidas do sistema (nome normalizado -> caminho REAL lido do XDG)
const PASTAS_CONHECIDAS = {
  'downloads': xdg.download,
  'documentos': xdg.documents,
  'imagens': xdg.pictures,
  'fotos': xdg.pictures,
  'videos': xdg.videos,
  'musica': xdg.music,
  'musicas': xdg.music,
  'area de trabalho': xdg.desktop,
  'desktop': xdg.desktop,
};

// Apps conhecidos (nome falado -> comando)
const APPS = {
  'spotify': 'spotify',
  'chrome': 'google-chrome',
  'google chrome': 'google-chrome',
  'firefox': 'firefox',
  'navegador': 'xdg-open https://google.com',
  'vscode': 'code',
  'vs code': 'code',
  'visual studio code': 'code',
  'code': 'code',
  'terminal': 'gnome-terminal',
  'calculadora': 'gnome-calculator',
  'arquivos': 'nautilus',
  'nautilus': 'nautilus',
  'discord': 'discord',
  'telegram': 'telegram-desktop',
  'github desktop': 'github-desktop',
  'configuracoes': 'gnome-control-center',
  'monitor do sistema': 'gnome-system-monitor',
};

const PROCESSOS_APPS = {
  'spotify': ['spotify'],
  'chrome': ['google-chrome', 'chrome'],
  'google chrome': ['google-chrome', 'chrome'],
  'firefox': ['firefox'],
  'navegador': ['firefox', 'google-chrome', 'chrome', 'chromium', 'brave'],
  'vscode': ['code', 'visual studio code'],
  'vs code': ['code', 'visual studio code'],
  'visual studio code': ['code', 'visual studio code'],
  'code': ['code', 'visual studio code'],
  'terminal': ['gnome-terminal', 'kgx', 'konsole', 'xterm'],
  'calculadora': ['gnome-calculator'],
  'arquivos': ['nautilus'],
  'nautilus': ['nautilus'],
  'discord': ['discord'],
  'telegram': ['telegram-desktop', 'telegram'],
};

const DIAS_SEMANA = [
  { valor: 0, curto: 'dom', re: /\bdom(?:ingo)?s?\b/ },
  { valor: 1, curto: 'seg', re: /\bseg(?:unda)?(?:-|\s)?feiras?\b|\bsegundas?\b|\bseg\b/ },
  { valor: 2, curto: 'ter', re: /\bter(?:ca)?(?:-|\s)?feiras?\b|\btercas?\b|\bter\b/ },
  { valor: 3, curto: 'qua', re: /\bqua(?:rta)?(?:-|\s)?feiras?\b|\bquartas?\b|\bqua\b/ },
  { valor: 4, curto: 'qui', re: /\bqui(?:nta)?(?:-|\s)?feiras?\b|\bquintas?\b|\bqui\b/ },
  { valor: 5, curto: 'sex', re: /\bsex(?:ta)?(?:-|\s)?feiras?\b|\bsextas?\b|\bsex\b/ },
  { valor: 6, curto: 'sáb', re: /\bsab(?:ado)?s?\b/ },
];

const SITES = {
  'youtube': 'https://www.youtube.com',
  'you tube': 'https://www.youtube.com',
  'google': 'https://www.google.com',
  'gmail': 'https://mail.google.com',
  'github': 'https://github.com',
  'whatsapp': 'https://web.whatsapp.com',
  'whatsapp web': 'https://web.whatsapp.com',
};

const PALAVRAS_ACAO = 'mova|mover|mova-o|abra|abrir|abre|coloca|coloque|bota|bote|toca|toque|reproduza|reproduzir|pesquise|pesquisar|procure|procurar|busque|buscar|me avise|avise|avisa|notifique|notifica|execute|executar|rode|rodar|me lembre|lembre|me mande|mande|envie';
const INICIO_GATILHO_PROCESSO = '(?:(?:quando|sempre que|toda vez que|assim que|se)\\s+(?:eu\\s+)?|ao\\s+)';
const VERBOS_PROCESSO = '(?:abrir|abro|iniciar|inicio|executar|executo|rodar|rodo|usar|uso|entrar|entro|comecar\\s+a\\s+usar)';

async function parse(fraseOriginal) {
  const local = parseLocal(fraseOriginal);
  if (local.ok) return local;

  const comLlama = await parseComLlama(fraseOriginal);
  return comLlama && comLlama.ok ? comLlama : local;
}

function parseLocal(fraseOriginal) {
  const frase = fraseOriginal.trim().replace(/\.$/, '');
  if (!frase) return erro('Escreva uma frase descrevendo a automação.');
  const norm = normalizar(frase);

  // 1. Separar gatilho de ações
  const separado = separar(frase, norm);
  if (!separado) {
    return erro(
      'Não consegui identificar um gatilho e uma ação na frase.',
      'Tente algo como: "quando eu baixar um pdf, mova para Documentos" ou "todo dia às 18:00, abra o Spotify".'
    );
  }
  const { gatilhoTxt, gatilhoNorm, acoesTxt, acoesNorm } = separado;

  // 2. Interpretar o gatilho
  const trigger = parseGatilho(gatilhoTxt, gatilhoNorm);
  if (!trigger) {
    return erro(
      `Não entendi o gatilho: "${gatilhoTxt}".`,
      'Gatilhos que eu entendo: "quando eu baixar um [tipo de arquivo]", "segunda às [hora]", "todo dia às [hora]", "a cada [N] minutos".'
    );
  }

  // 3. Interpretar as ações
  const actions = parseAcoes(acoesTxt, acoesNorm);
  if (!actions.length) {
    return erro(
      `Não entendi a ação: "${acoesTxt}".`,
      'Ações que eu entendo: "mova para [pasta]", "abra [app ou site]", "me avise [mensagem]", "execute [comando]".'
    );
  }

  return montarResposta(trigger, actions);
}

function separar(frase, norm) {
  // "quando eu abrir o VS Code abra o YouTube" tem dois "abrir":
  // o primeiro faz parte do gatilho, o segundo inicia a ação.
  const gatilhoProcesso = new RegExp(`^${INICIO_GATILHO_PROCESSO}${VERBOS_PROCESSO}\\b`).exec(norm);
  if (gatilhoProcesso) {
    const reProcesso = new RegExp(`\\b(${PALAVRAS_ACAO})\\b`, 'g');
    reProcesso.lastIndex = gatilhoProcesso[0].length;
    const mProcesso = reProcesso.exec(norm);
    if (mProcesso && mProcesso.index > gatilhoProcesso[0].length + 2) {
      return {
        gatilhoTxt: frase.slice(0, mProcesso.index).trim(),
        gatilhoNorm: norm.slice(0, mProcesso.index).trim(),
        acoesTxt: frase.slice(mProcesso.index).trim(),
        acoesNorm: norm.slice(mProcesso.index).trim(),
      };
    }
  }

  // Vírgula separa "quando X, faça Y", mas não deve quebrar descrições:
  // "abra o YouTube em interstellar, hans zimmer, coisas assim".
  const virgula = norm.indexOf(',');
  if (virgula > 3) {
    const acoesDepois = norm.slice(virgula + 1).trim();
    if (comecaComAcao(acoesDepois)) {
      return {
        gatilhoTxt: frase.slice(0, virgula).trim(),
        gatilhoNorm: norm.slice(0, virgula).trim(),
        acoesTxt: frase.slice(virgula + 1).trim(),
        acoesNorm: acoesDepois,
      };
    }
  }

  // Sem vírgula: procura a primeira palavra de ação
  const re = new RegExp(`\\b(${PALAVRAS_ACAO})\\b`);
  const m = re.exec(norm);
  if (m && m.index > 3) {
    return {
      gatilhoTxt: frase.slice(0, m.index).trim(),
      gatilhoNorm: norm.slice(0, m.index).trim(),
      acoesTxt: frase.slice(m.index).trim(),
      acoesNorm: norm.slice(m.index).trim(),
    };
  }
  return null;
}

function comecaComAcao(norm) {
  return new RegExp(`^(${PALAVRAS_ACAO})\\b`).test(norm);
}

// ---------- GATILHOS ----------

function parseGatilho(txt, norm) {
  // "a cada 30 minutos" / "a cada 2 horas"
  let m = /a cada (\d+) ?(minutos?|min|horas?|h)\b/.exec(norm);
  if (m) {
    const n = parseInt(m[1], 10);
    const minutos = /hora|h$/.test(m[2]) ? n * 60 : n;
    return { type: 'interval', everyMinutes: Math.max(1, minutos) };
  }

  // "todo dia às 18:00" / "às 9h" / "as 18h30" / "todos os dias as 7"
  m = /(?:todo dia |todos os dias |diariamente )?(?:as |às )(\d{1,2})(?:h|:)?(\d{2})?/.exec(norm);
  if (m) {
    const h = Math.min(23, parseInt(m[1], 10));
    const min = m[2] ? Math.min(59, parseInt(m[2], 10)) : 0;
    const days = extrairDiasSemana(norm);
    return {
      type: 'time',
      at: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
      ...(days.length ? { days } : {}),
    };
  }

  // Sistema: "quando o cpu passar de 90%", "quando a bateria ficar abaixo de 20%"
  m = /quando (?:o |a )?(cpu|processador|memoria|ram|disco|hd|armazenamento|bateria)(?:[^,]*?)(passar de|ficar acima de|subir de|ultrapassar|for maior que|ficar abaixo de|cair abaixo de|for menor que|descer de|estiver abaixo de|estiver acima de) (\d+)\s*%?/.exec(norm);
  if (m) {
    const mapaMetrica = {
      cpu: 'cpu', processador: 'cpu',
      memoria: 'ram', ram: 'ram',
      disco: 'disk', hd: 'disk', armazenamento: 'disk',
      bateria: 'battery',
    };
    const op = /abaixo|menor|cair|descer/.test(m[2]) ? '<' : '>';
    const trigger = { type: 'system', metric: mapaMetrica[m[1]], op, value: Math.min(100, parseInt(m[3], 10)) };
    // "por 30 segundos" / "por 2 minutos" — só dispara se sustentar
    const ms = /por (\d+) (segundos?|minutos?)/.exec(norm);
    if (ms) trigger.sustainSeconds = parseInt(ms[1], 10) * (/minuto/.test(ms[2]) ? 60 : 1);
    return trigger;
  }

  // "quando eu baixar/chegar/receber/salvar/criar um X [na pasta Y]"
  m = /quando (?:eu )?(baixar|chegar|receber|salvar|criar|aparecer|cair)/.exec(norm);
  if (m) {
    // Pasta: "na pasta X" / "em X" — senão, Downloads
    let folder = xdg.download;
    const mp = /(?:na pasta|da pasta|em|na|no) ([\w~\/. ][\w~\/. -]*)$/.exec(norm);
    if (mp) {
      const candidata = mp[1].trim();
      const resolvida = resolverPasta(candidata, txt, mp.index + mp[0].indexOf(mp[1]));
      // Só aceita se parece pasta (conhecida ou com / ou ~)
      if (PASTAS_CONHECIDAS[candidata] || candidata.includes('/') || candidata.startsWith('~')) {
        folder = resolvida;
      }
    }

    // Tipo de arquivo
    let extensions = [];
    for (const tipo of TIPOS_ARQUIVO) {
      if (tipo.palavras.some((p) => new RegExp(`\\b${p}\\b`).test(norm))) {
        extensions = tipo.exts;
        break;
      }
    }
    // Extensão explícita: ".png" ou "arquivo png"
    if (!extensions.length) {
      const me = /\.(\w{2,5})\b/.exec(norm) || /arquivos? (\w{2,5})\b/.exec(norm);
      if (me && !['que', 'novo', 'nova'].includes(me[1])) extensions = [me[1]];
    }

    return { type: 'file', folder, extensions };
  }

  // "quando eu abrir o VS Code" / "quando iniciar o Spotify"
  m = new RegExp(`^${INICIO_GATILHO_PROCESSO}${VERBOS_PROCESSO}\\s+(.+)$`).exec(norm);
  if (m) {
    const idx = m.index + m[0].length - m[1].length;
    return resolverProcesso(m[1].trim(), txt.slice(idx).trim());
  }

  return null;
}

// ---------- AÇÕES ----------

function parseAcoes(txt, norm) {
  // Divide ações compostas: "mova para X e me avise"
  const partes = dividirAcoes(txt, norm);
  const acoes = [];
  for (const parte of partes) {
    const a = parseAcao(parte.txt, parte.norm);
    if (a) acoes.push(a);
  }
  return acoes;
}

function dividirAcoes(txt, norm) {
  const re = new RegExp(`\\be (?=(${PALAVRAS_ACAO})\\b)`, 'g');
  const partes = [];
  let inicio = 0;
  let m;
  while ((m = re.exec(norm)) !== null) {
    partes.push({ txt: txt.slice(inicio, m.index).trim(), norm: norm.slice(inicio, m.index).trim() });
    inicio = m.index + 2; // pula "e "
  }
  partes.push({ txt: txt.slice(inicio).trim(), norm: norm.slice(inicio).trim() });
  return partes.filter((p) => p.norm);
}

function parseAcao(txt, norm) {
  // mover
  let m = /mov(?:a|er|e)(?:-o)?(?: o arquivo| ele| o| tudo)? (?:para|pra|a|em) (.+)/.exec(norm);
  if (m) {
    const idx = m.index + m[0].length - m[1].length;
    return { type: 'move', dest: resolverPasta(m[1].trim(), txt, idx) };
  }

  // notificar / lembrar
  m = /(?:me )?(?:avise|avisa|notifique|notifica|lembre|lembra|mande(?: uma)? notificacao|envie(?: uma)? notificacao)(?: me)?(?: de| para| pra| que| dizendo| com a mensagem)? ?(.*)/.exec(norm);
  if (m) {
    const idx = m.index + m[0].length - m[1].length;
    const msg = m[1] ? txt.slice(idx).trim() : '';
    return { type: 'notify', message: msg || 'Automação executada! {arquivo}' };
  }

  // abrir
  m = /abr(?:a|e|ir)(?: o| a| o site| o app| o aplicativo| o programa)? (.+)/.exec(norm);
  if (m) {
    const alvoNorm = m[1].trim();
    const idx = m.index + m[0].length - m[1].length;
    const alvoOrig = txt.slice(idx).trim();
    return resolverAlvoAbrir(alvoNorm, alvoOrig, txt, idx);
  }

  // pesquisar/tocar/colocar em site: "coloca no youtube uma música..."
  m = /(?:coloca|coloque|bota|bote|toca|toque|reproduza|reproduzir|pesquise|pesquisar|procure|procurar|busque|buscar)(?: o| a| no| na| em| por)? (.+)/.exec(norm);
  if (m) {
    const alvoNorm = m[1].trim();
    const idx = m.index + m[0].length - m[1].length;
    const alvoOrig = txt.slice(idx).trim();
    return resolverAlvoAbrir(alvoNorm, alvoOrig, txt, idx);
  }

  // executar comando
  m = /(?:execute|executar|rode|rodar)(?: o comando)? (.+)/.exec(norm);
  if (m) {
    const idx = m.index + m[0].length - m[1].length;
    return { type: 'command', cmd: txt.slice(idx).trim() };
  }

  return null;
}

// ---------- AUXILIARES ----------

function resolverPasta(nomeNorm, txtOriginal, idxOriginal) {
  const limpo = nomeNorm.replace(/^(a pasta|pasta) /, '').trim();
  if (PASTAS_CONHECIDAS[limpo]) return PASTAS_CONHECIDAS[limpo];
  // Usa o texto original (com acentos e maiúsculas) para o nome da pasta
  let original = txtOriginal && idxOriginal >= 0 ? txtOriginal.slice(idxOriginal).trim() : limpo;
  original = original.replace(/^(a pasta|pasta) /i, '').trim();
  if (!original) original = limpo;
  if (limpo.startsWith('/') || limpo.startsWith('~')) return original;
  // Capitaliza a primeira letra: "projetos" -> ~/Projetos
  const nome = original.charAt(0).toUpperCase() + original.slice(1);
  return path.join('~', nome);
}

function resolverProcesso(alvoNorm, alvoOriginal) {
  const limpo = limparAlvoApp(alvoNorm);
  const termos = new Set([limpo]);
  const cmd = APPS[limpo];
  if (cmd) termos.add(cmd.split(/\s+/)[0]);
  for (const termo of PROCESSOS_APPS[limpo] || []) termos.add(termo);

  const match = [...termos]
    .map((t) => String(t || '').trim())
    .filter(Boolean);

  return {
    type: 'process',
    name: limparAlvoOriginal(alvoOriginal) || limpo,
    match: match.length ? match : [limpo],
  };
}

function limparAlvoApp(s) {
  return String(s || '')
    .replace(/^(?:o|a|um|uma)\s+/, '')
    .replace(/^(?:nova?|novo|outra?|outro)\s+/, '')
    .replace(/^(?:instancia|janela|aba|sessao)\s+nova?\s+(?:do|da|de)\s+/, '')
    .replace(/^(?:nova?|novo|outra?|outro)\s+(?:instancia|janela|aba|sessao)\s+(?:do|da|de)\s+/, '')
    .replace(/^(?:instancia|janela|aba|sessao)\s+(?:do|da|de)\s+/, '')
    .replace(/^(?:app|aplicativo|programa)\s+/, '')
    .replace(/[,.!?;:]+$/g, '')
    .trim();
}

function limparAlvoOriginal(s) {
  return String(s || '')
    .replace(/^(?:o|a|um|uma)\s+/i, '')
    .replace(/^(?:nova?|novo|outra?|outro)\s+/i, '')
    .replace(/^(?:instância|instancia|janela|aba|sessão|sessao)\s+nova?\s+(?:do|da|de)\s+/i, '')
    .replace(/^(?:nova?|novo|outra?|outro)\s+(?:instância|instancia|janela|aba|sessão|sessao)\s+(?:do|da|de)\s+/i, '')
    .replace(/^(?:instância|instancia|janela|aba|sessão|sessao)\s+(?:do|da|de)\s+/i, '')
    .replace(/^(?:app|aplicativo|programa)\s+/i, '')
    .replace(/[,.!?;:]+$/g, '')
    .trim();
}

function extrairDiasSemana(norm) {
  if (/\b(?:todo dia|todos os dias|diariamente)\b/.test(norm)) return [];

  const dias = new Set();
  if (/\b(?:dias uteis|dia util)\b/.test(norm) || /\b(?:segunda|seg)\b.*\b(?:a|ate)\b.*\b(?:sexta|sex)\b/.test(norm)) {
    [1, 2, 3, 4, 5].forEach((d) => dias.add(d));
  }

  for (const dia of DIAS_SEMANA) {
    if (dia.re.test(norm)) dias.add(dia.valor);
  }

  return [...dias].sort((a, b) => a - b);
}

function normalizarDiasLlm(valor) {
  if (valor == null) return [];
  const dias = new Set();
  const adicionar = (item) => {
    if (typeof item === 'number' || /^\d+$/.test(String(item).trim())) {
      const n = Number(item);
      if (Number.isInteger(n) && n >= 0 && n <= 6) dias.add(n);
      return;
    }
    const norm = normalizar(String(item));
    for (const d of extrairDiasSemana(norm)) dias.add(d);
  };

  if (Array.isArray(valor)) valor.forEach(adicionar);
  else {
    String(valor).split(/[,;|]/).forEach(adicionar);
    for (const d of extrairDiasSemana(normalizar(String(valor)))) dias.add(d);
  }

  return [...dias].sort((a, b) => a - b);
}

function normalizarDiasSemana(days) {
  return [...new Set(Array.isArray(days) ? days.map(Number) : [])]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b);
}

function descreverDiasSemana(days) {
  const dias = normalizarDiasSemana(days);
  if (!dias.length || dias.length === 7) return 'todo dia';
  return dias.map((d) => DIAS_SEMANA.find((dia) => dia.valor === d)?.curto || d).join(', ');
}

function capitalizar(s) {
  return String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
}

function resolverAlvoAbrir(alvoNorm, alvoOrig, txt, idx) {
  const url = extrairUrl(alvoOrig);
  if (url) return { type: 'open', target: url };

  const limpoNorm = limparAlvoAbrir(alvoNorm);
  const limpoOrig = limparAlvoAbrirOriginal(alvoOrig);
  const buscaSite = resolverBuscaSite(limpoNorm, limpoOrig);
  if (buscaSite) return buscaSite;

  if (APPS[limpoNorm]) return { type: 'app', cmd: APPS[limpoNorm] };
  if (SITES[limpoNorm]) return { type: 'open', target: SITES[limpoNorm] };
  if (/^[\w-]+(\.[\w-]+)+/.test(limpoNorm) || limpoNorm.startsWith('http') || limpoNorm.startsWith('www.')) {
    return { type: 'open', target: limpoOrig };
  }
  if (PASTAS_CONHECIDAS[limpoNorm] || limpoNorm.includes('/') || limpoNorm.startsWith('~')) {
    return { type: 'open', target: resolverPasta(limpoNorm, txt, idx) };
  }
  return { type: 'app', cmd: limpoNorm || alvoNorm };
}

function resolverBuscaSite(alvoNorm, alvoOrig) {
  const youtube = extrairBuscaAposSite(alvoNorm, alvoOrig, ['youtube', 'you tube']);
  if (youtube) return { type: 'open', target: `https://www.youtube.com/results?search_query=${encodeURIComponent(youtube)}` };

  const google = extrairBuscaAposSite(alvoNorm, alvoOrig, ['google']);
  if (google) return { type: 'open', target: `https://www.google.com/search?q=${encodeURIComponent(google)}` };

  return null;
}

function extrairBuscaAposSite(alvoNorm, alvoOrig, nomes) {
  for (const nome of nomes) {
    if (alvoNorm === nome) return null;
    if (!alvoNorm.startsWith(`${nome} `)) continue;
    const consulta = limparConsultaBusca(alvoOrig.slice(nome.length).trim());
    if (consulta) return consulta;
  }
  return null;
}

function limparConsultaBusca(s) {
  return String(s || '')
    .replace(/^(?:em|no|na|nos|nas|sobre|por|para|pra|com|pesquisando|buscando|procurando|procure|procura)\s+/i, '')
    .replace(/^(?:um|uma|o|a)\s+/i, '')
    .replace(/,?\s*(?:coisas?|algo)\s+assim\.?$/i, '')
    .trim();
}

function limparAlvoAbrir(s) {
  return String(s || '')
    .replace(/^(?:junto|tambem|também)\s+(?:com\s+)?/, '')
    .replace(/^(?:no|na|em um|em uma)\s+(?:navegador|browser)\s+/, '')
    .replace(/^(?:o|a|um|uma)\s+/, '')
    .replace(/^(?:app|aplicativo|programa)\s+/, '')
    .replace(/^(?:site|link)\s+(?:do|da|de)?\s*/, '')
    .replace(/\s+(?:nesse|neste|esse|este)\s+link:?$/, '')
    .trim();
}

function limparAlvoAbrirOriginal(s) {
  return String(s || '')
    .replace(/^(?:junto|tambem|também)\s+(?:com\s+)?/i, '')
    .replace(/^(?:no|na|em um|em uma)\s+(?:navegador|browser)\s+/i, '')
    .replace(/^(?:o|a|um|uma)\s+/i, '')
    .replace(/^(?:app|aplicativo|programa)\s+/i, '')
    .replace(/^(?:site|link)\s+(?:do|da|de)?\s*/i, '')
    .replace(/\s+(?:nesse|neste|esse|este)\s+link:?$/i, '')
    .trim();
}

function extrairUrl(txt) {
  const m = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[^\s<>"']*)?)/.exec(txt);
  return m ? m[1].replace(/[),.;!?]+$/, '') : null;
}

function montarResposta(trigger, actions, name) {
  // Para alertas de sistema, a notificação padrão vira uma mensagem útil.
  if (trigger.type === 'system') {
    for (const a of actions) {
      if (a.type === 'notify' && a.message.startsWith('Automação executada')) {
        a.message = `${descreverGatilho(trigger)}: agora em {valor}%`;
      }
    }
  }

  const rule = {
    name: name || gerarNome(trigger, actions),
    trigger,
    actions,
    enabled: true,
  };

  return { ok: true, rule, resumo: { gatilho: descreverGatilho(trigger), acoes: actions.map(descreverAcao) } };
}

function gerarNome(trigger, actions) {
  const g = descreverGatilho(trigger, true);
  const a = descreverAcao(actions[0], true);
  return `${g} → ${a}`;
}

function descreverGatilho(t, curto = false) {
  if (t.type === 'file') {
    const tipo = t.extensions && t.extensions.length
      ? rotuloDasExts(t.extensions)
      : 'qualquer arquivo';
    const pasta = t.folder.replace(os.homedir() + path.sep, '').replace(/^~\//, '');
    return curto ? `${tipo} em ${pasta}` : `Quando chegar ${tipo} em "${pasta}"`;
  }
  if (t.type === 'system') {
    const rotulos = { cpu: 'CPU', ram: 'Memória', disk: 'Disco', battery: 'Bateria' };
    const sust = t.sustainSeconds ? ` por ${t.sustainSeconds}s` : '';
    return `${rotulos[t.metric]} ${t.op === '<' ? 'abaixo de' : 'acima de'} ${t.value}%${sust}`;
  }
  if (t.type === 'process') return curto ? `Abrir ${t.name}` : `Quando eu abrir "${t.name}"`;
  if (t.type === 'time') {
    const dias = descreverDiasSemana(t.days);
    if (curto) return dias === 'todo dia' ? `Às ${t.at}` : `${dias} ${t.at}`;
    return `${capitalizar(dias)} às ${t.at}`;
  }
  if (t.type === 'interval') {
    const m = t.everyMinutes;
    const txt = m % 60 === 0 ? `${m / 60}h` : `${m} min`;
    return curto ? `A cada ${txt}` : `A cada ${txt}`;
  }
  return 'Manual';
}

function rotuloDasExts(exts) {
  for (const tipo of TIPOS_ARQUIVO) {
    if (tipo.exts.join() === exts.join()) return tipo.rotulo.toUpperCase();
  }
  return exts.map((e) => '.' + e).join(', ');
}

function descreverAcao(a, curto = false) {
  switch (a.type) {
    case 'move': return curto ? `mover para ${a.dest.replace(/^~\//, '')}` : `Mover para "${a.dest}"`;
    case 'notify': return curto ? 'notificar' : `Notificar: "${a.message}"`;
    case 'open': {
      const busca = descreverBusca(a.target);
      if (busca) return curto ? busca.curto : busca.longo;
      return curto ? `abrir ${a.target}` : `Abrir "${a.target}"`;
    }
    case 'app': return curto ? `abrir ${a.cmd}` : `Abrir o app "${a.cmd}"`;
    case 'command': return curto ? 'executar comando' : `Executar: "${a.cmd}"`;
    default: return '?';
  }
}

function descreverBusca(target) {
  try {
    const url = new URL(target);
    const q = url.searchParams.get('search_query') || url.searchParams.get('q');
    if (!q) return null;
    if (url.hostname.includes('youtube.com')) {
      return { curto: `buscar no YouTube`, longo: `Buscar no YouTube: "${q}"` };
    }
    if (url.hostname.includes('google.')) {
      return { curto: `buscar no Google`, longo: `Buscar no Google: "${q}"` };
    }
  } catch {}
  return null;
}

async function parseComLlama(fraseOriginal) {
  const host = normalizarHost(process.env.OLLAMA_HOST || 'http://127.0.0.1:11434');
  const model = await escolherModeloOllama(host);
  if (!model) return null;

  const prompt = [
    'Você é o interpretador de automações do MAESTRO.',
    'Converta o comando informal do usuário em uma regra JSON executável.',
    'Responda somente JSON válido, sem markdown e sem explicação.',
    'Schema:',
    '{"name":"","trigger":{},"actions":[]}',
    'Triggers permitidos:',
    '- {"type":"file","folder":"~/Downloads","extensions":["pdf"]}',
    '- {"type":"time","at":"18:00","days":[1,2,3,4,5]} (days opcional; 0=domingo, 1=segunda, ..., 6=sábado)',
    '- {"type":"interval","everyMinutes":30}',
    '- {"type":"system","metric":"cpu|ram|disk|battery","op":">|<","value":90,"sustainSeconds":30}',
    '- {"type":"process","name":"VS Code","match":["code","visual studio code"]}',
    'Actions permitidas:',
    '- {"type":"move","dest":"~/Documentos"}',
    '- {"type":"notify","message":"texto"}',
    '- {"type":"open","target":"https://site.com"}',
    '- {"type":"app","cmd":"spotify"}',
    '- {"type":"command","cmd":"comando"} somente se o usuário pedir explicitamente para executar comando.',
    'Regras importantes:',
    '- "sempre que", "toda vez que", "assim que" e "quando" significam gatilho.',
    '- Para horários vinculados a dias da semana, preencha days com os números correspondentes; sem days significa todos os dias.',
    '- Se o usuário disser para abrir YouTube com uma descrição, crie action open com target de busca do YouTube: https://www.youtube.com/results?search_query=TERMO_URL_ENCODED.',
    '- Se o usuário disser VSCode, VS Code ou Visual Studio Code, o trigger process deve usar match ["vscode","code","visual studio code"].',
    '- Nunca invente ação command para abrir site ou app.',
    `Comando do usuário: ${fraseOriginal}`,
  ].join('\n');

  try {
    const res = await fetchOllama(`${host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        format: 'json',
        stream: false,
        options: { temperature: 0, num_predict: 500, num_ctx: 2048 },
      }),
    }, 15000);
    if (!res.ok) return null;
    const data = await res.json();
    const obj = extrairJson(data.response || '');
    const normalizada = normalizarRegraLlm(obj, fraseOriginal);
    return normalizada ? montarResposta(normalizada.trigger, normalizada.actions, normalizada.name) : null;
  } catch {
    return null;
  }
}

let modeloOllama = null;

async function escolherModeloOllama(host) {
  if (process.env.MAESTRO_OLLAMA_MODEL) return process.env.MAESTRO_OLLAMA_MODEL;
  if (modeloOllama) return modeloOllama;

  try {
    const res = await fetchOllama(`${host}/api/tags`, {}, 1200);
    if (!res.ok) return null;
    const data = await res.json();
    const nomes = (data.models || []).map((m) => m.name).filter(Boolean);
    modeloOllama = nomes.find((n) => /^gemma3:1b$/i.test(n))
      || nomes.find((n) => /gemma.*1b/i.test(n))
      || nomes.find((n) => /llama|qwen|mistral|gemma|phi/i.test(n))
      || nomes[0]
      || null;
    return modeloOllama;
  } catch {
    return null;
  }
}

function normalizarHost(host) {
  const h = String(host || '').replace(/\/+$/, '');
  if (!h) return 'http://127.0.0.1:11434';
  return /^https?:\/\//.test(h) ? h : `http://${h}`;
}

function fetchOllama(url, opts, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  return fetch(url, { ...opts, signal: ac.signal }).finally(() => clearTimeout(timer));
}

function extrairJson(txt) {
  try { return JSON.parse(txt); } catch {}
  const m = /\{[\s\S]*\}/.exec(txt);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

function normalizarRegraLlm(obj, fraseOriginal) {
  if (!obj || typeof obj !== 'object') return null;
  const triggerInferido = inferirTriggerDaFrase(fraseOriginal);
  const trigger = triggerInferido || normalizarTriggerLlm(obj.trigger || {});
  let actions = Array.isArray(obj.actions)
    ? obj.actions.map((a) => normalizarAcaoLlm(a, fraseOriginal)).filter(Boolean)
    : [];
  if (!actions.length) actions = inferirAcoesDaFrase(fraseOriginal);
  actions = dedupeAcoes(actions);
  if (!trigger || !actions.length) return null;
  return { name: normalizarNomeLlm(obj.name), trigger, actions };
}

function normalizarNomeLlm(name) {
  const n = String(name || '').trim().slice(0, 80);
  if (!n || /^(trigger|regra|automation|automacao|prestar_atendimento)$/i.test(n)) return '';
  return n;
}

function dedupeAcoes(actions) {
  const vistas = new Set();
  return actions.filter((a) => {
    const chave = JSON.stringify(a);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}

function normalizarTriggerLlm(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.type === 'file') {
    const exts = Array.isArray(t.extensions)
      ? t.extensions.map((e) => String(e).replace(/^\./, '').toLowerCase()).filter(Boolean)
      : [];
    const pasta = t.folder ? resolverPasta(normalizar(String(t.folder)), String(t.folder), 0) : xdg.download;
    return { type: 'file', folder: pasta, extensions: exts };
  }
  if (t.type === 'time' && /^\d{1,2}:\d{2}$/.test(String(t.at || ''))) {
    const [h, m] = String(t.at).split(':').map((n) => parseInt(n, 10));
    const days = normalizarDiasLlm(t.days || t.weekdays || t.dias);
    return {
      type: 'time',
      at: `${String(Math.min(23, h)).padStart(2, '0')}:${String(Math.min(59, m)).padStart(2, '0')}`,
      ...(days.length ? { days } : {}),
    };
  }
  if (t.type === 'interval') {
    const n = Math.max(1, parseInt(t.everyMinutes, 10) || 0);
    return n ? { type: 'interval', everyMinutes: n } : null;
  }
  if (t.type === 'system' && ['cpu', 'ram', 'disk', 'battery'].includes(t.metric)) {
    return {
      type: 'system',
      metric: t.metric,
      op: t.op === '<' ? '<' : '>',
      value: Math.min(100, Math.max(0, parseInt(t.value, 10) || 0)),
      ...(t.sustainSeconds ? { sustainSeconds: Math.max(1, parseInt(t.sustainSeconds, 10)) } : {}),
    };
  }
  if (t.type === 'process') {
    const nome = String(t.name || t.app || (Array.isArray(t.match) ? t.match[0] : '') || '').trim();
    if (!nome) return null;
    const proc = resolverProcesso(normalizar(nome), nome);
    if (Array.isArray(t.match) && t.match.length) {
      proc.match = [...new Set([...proc.match, ...t.match.map((m) => String(m).trim()).filter(Boolean)])];
    }
    return proc;
  }
  return null;
}

function normalizarAcaoLlm(a, fraseOriginal) {
  if (!a) return null;
  if (typeof a === 'string') {
    const inferidas = inferirAcoesDaFrase(fraseOriginal);
    return inferidas[0] || null;
  }
  if (typeof a !== 'object') return null;

  const tipo = a.type || a.action;
  if (tipo === 'move' && a.dest) {
    return { type: 'move', dest: resolverPasta(normalizar(String(a.dest)), String(a.dest), 0) };
  }
  if (tipo === 'notify') {
    return { type: 'notify', message: String(a.message || 'Automação executada! {arquivo}').slice(0, 240) };
  }
  if (tipo === 'open' || a.target || a.url || a.search || a.query) {
    if (a.search || a.query) {
      const q = String(a.search || a.query).trim();
      const alvo = /\byoutube\b/i.test(`${a.site || ''} ${a.target || ''} ${fraseOriginal}`)
        ? `youtube ${q}`
        : `google ${q}`;
      return resolverAlvoAbrir(normalizar(alvo), alvo, alvo, 0);
    }
    const target = String(a.target || a.url || '').trim();
    if (!target) return null;
    const url = extrairUrl(target);
    if (url) return { type: 'open', target: url };
    return resolverAlvoAbrir(normalizar(target), target, target, 0);
  }
  if (tipo === 'app' && a.cmd) {
    const cmdNorm = normalizar(String(a.cmd));
    return { type: 'app', cmd: APPS[cmdNorm] || String(a.cmd).trim() };
  }
  if (tipo === 'command' && a.cmd && /\b(execute|executar|rode|rodar|comando|terminal|shell)\b/.test(normalizar(fraseOriginal))) {
    return { type: 'command', cmd: String(a.cmd).trim() };
  }
  return null;
}

function inferirTriggerDaFrase(fraseOriginal) {
  const norm = normalizar(fraseOriginal);
  const apps = Object.keys(PROCESSOS_APPS).sort((a, b) => b.length - a.length);
  const appNome = apps.find((nome) => new RegExp(`\\b${escapeRe(nome)}\\b`).test(norm));
  if (appNome && /\b(abrir|abro|iniciar|inicio|usar|uso|entrar|entro|comecar a usar|sempre que|toda vez que|assim que|quando|se eu)\b/.test(norm)) {
    const original = fraseOriginal.slice(norm.indexOf(appNome), norm.indexOf(appNome) + appNome.length) || appNome;
    return resolverProcesso(appNome, original);
  }
  return null;
}

function inferirAcoesDaFrase(fraseOriginal) {
  const norm = normalizar(fraseOriginal);
  if (/\byou\s*tube\b|\byoutube\b/.test(norm)) {
    const consulta = extrairConsultaYoutubeDaFrase(fraseOriginal);
    const alvo = consulta ? `youtube ${consulta}` : 'youtube';
    return [resolverAlvoAbrir(normalizar(alvo), alvo, alvo, 0)];
  }
  return [];
}

function extrairConsultaYoutubeDaFrase(fraseOriginal) {
  const norm = normalizar(fraseOriginal);
  const m = /\byou\s*tube\b|\byoutube\b/.exec(norm);
  if (!m) return '';
  const bruto = fraseOriginal.slice(m.index + m[0].length).trim();
  return limparConsultaBusca(bruto)
    .replace(/^(?:uma?|o|a)\s+/i, '')
    .trim();
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function erro(msg, dica) {
  return { ok: false, erro: msg, dica: dica || '' };
}

// parseLocal exportado para os testes (não depende do Ollama)
module.exports = { parse, parseLocal, descreverGatilho, descreverAcao };
