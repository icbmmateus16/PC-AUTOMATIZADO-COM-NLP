// MAESTRO — lógica da interface
let dados = null;
let regraPendente = null; // regra vinda do parser aguardando confirmação
let modoEditando = null; // id do modo em edição
let regraEditando = null; // id da regra em edição no modal
let modoItens = [];
let modoEmoji = '🚀';
let regraAcoes = [];
let ultimoPulso = null;
let listaApps = []; // galeria de apps instalados

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const EMOJIS = ['🚀', '💼', '📚', '🎮', '🎵', '🎬', '💻', '🎨', '☕', '🌙', '🔥', '⭐'];
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const PROCESSOS_APPS_MANUAL = {
  spotify: ['spotify'],
  chrome: ['google-chrome', 'chrome'],
  'google chrome': ['google-chrome', 'chrome'],
  firefox: ['firefox'],
  navegador: ['firefox', 'google-chrome', 'chrome', 'chromium', 'brave'],
  vscode: ['vscode', 'code', 'visual studio code'],
  'vs code': ['vscode', 'code', 'visual studio code'],
  'visual studio code': ['vscode', 'code', 'visual studio code'],
  code: ['vscode', 'code', 'visual studio code'],
  terminal: ['gnome-terminal', 'kgx', 'konsole', 'xterm'],
  calculadora: ['gnome-calculator'],
  arquivos: ['nautilus'],
  nautilus: ['nautilus'],
  discord: ['discord'],
  telegram: ['telegram-desktop', 'telegram'],
};

// Ícone SVG do sprite
const ic = (nome, s = 15) => `<svg class="ic" width="${s}" height="${s}"><use href="#i-${nome}"/></svg>`;

// ---------- Inicialização ----------

async function iniciar() {
  dados = await window.maestro.getData();
  saudacao();
  renderTudo();
  bindEventos();
  window.maestro.onEvento(async () => {
    dados = await window.maestro.getData();
    renderStats();
    renderAtividade();
    renderHistorico();
    renderRegras();
  });
  setInterval(() => { renderAtividade(); renderHistorico(); }, 60000);

  // Pulso: amostras chegam a cada ~2s; só renderiza com a seção visível
  ultimoPulso = await window.maestro.getPulso();
  renderPulso();
  window.maestro.onPulso((s) => {
    ultimoPulso = s;
    if ($('#secao-pulso').classList.contains('ativa')) renderPulso();
  });

  renderPausa(await window.maestro.getPausa());
}

function saudacao() {
  const h = new Date().getHours();
  const s = h < 6 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  $('#saudacao').textContent = dados.usuario ? `${s}, ${dados.usuario}` : s;
  const data = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#data-hoje').textContent = data;
}

function renderTudo() {
  renderStats();
  renderModosRapidos();
  renderAtividade();
  renderModos();
  renderRegras();
  renderOrganizador();
  renderHistorico();
}

// ---------- Navegação ----------

function irPara(secao) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.secao === secao));
  $$('.secao').forEach((s) => s.classList.toggle('ativa', s.id === `secao-${secao}`));
  if (secao === 'pulso') renderPulso();
}

// ---------- Render: Início ----------

function renderStats() {
  const ativas = dados.regras.filter((r) => r.enabled).length;
  const hoje = new Date().toDateString();
  const execsHoje = dados.historico.filter((h) => new Date(h.ts).toDateString() === hoje).length;
  const orgOn = dados.organizador.enabled;
  $('#stats').innerHTML = `
    <div class="stat-card">
      <div class="stat-topo"><div class="stat-rotulo">Regras ativas</div><div class="stat-ic violeta">${ic('zap', 16)}</div></div>
      <div class="stat-num">${ativas}</div>
      <div class="stat-sub">de ${dados.regras.length} criada${dados.regras.length === 1 ? '' : 's'}</div>
    </div>
    <div class="stat-card">
      <div class="stat-topo"><div class="stat-rotulo">Hoje</div><div class="stat-ic ciano">${ic('spark', 16)}</div></div>
      <div class="stat-num">${execsHoje}</div>
      <div class="stat-sub">automações executadas</div>
    </div>
    <div class="stat-card">
      <div class="stat-topo"><div class="stat-rotulo">No total</div><div class="stat-ic violeta">${ic('clock', 16)}</div></div>
      <div class="stat-num">${dados.stats.totalExecucoes}</div>
      <div class="stat-sub">desde o início</div>
    </div>
    <div class="stat-card">
      <div class="stat-topo"><div class="stat-rotulo">Organizador</div><div class="stat-ic ${orgOn ? 'verde' : 'neutro'}">${ic('folder', 16)}</div></div>
      <div class="stat-num" style="${orgOn ? 'color:var(--verde)' : 'color:var(--txt3)'}">${orgOn ? 'ON' : 'OFF'}</div>
      <div class="stat-sub">${orgOn ? 'vigiando em tempo real' : 'desativado'}</div>
    </div>
  `;
}

function renderModosRapidos() {
  const el = $('#modos-rapidos');
  if (!dados.modos.length) {
    el.innerHTML = vazio('rocket', 'Nenhum modo ainda',
      'Crie o seu primeiro — ex.: um "Modo Trabalho" que abre todos os apps e sites que você usa.');
    return;
  }
  el.innerHTML = dados.modos.map((m) => `
    <button class="modo-rapido" data-rodar-modo="${m.id}">
      <span class="emoji">${m.emoji}</span> ${esc(m.name)}
      <span class="play-tag">${ic('play', 13)}</span>
    </button>
  `).join('');
}

function renderAtividade() {
  const el = $('#atividade-recente');
  const itens = dados.historico.slice(0, 6);
  el.innerHTML = itens.length
    ? itens.map(ativItem).join('')
    : vazio('clock', 'Nada por aqui ainda', 'Assim que uma automação rodar, ela aparece nesta linha do tempo.');
}

function ativItem(h) {
  const mapa = {
    organizador: ['folder', 'verde'],
    regra: ['zap', 'violeta'],
    modo: ['rocket', 'ciano'],
    teste: ['flask', 'neutro'],
    sistema: ['pulse', 'vermelho'],
    erro: ['x', 'vermelho'],
    desfazer: ['undo', 'neutro'],
  };
  const [icone, cor] = mapa[h.tipo] || ['spark', 'neutro'];
  const podeDesfazer = (h.desfazer || (h.desfazerLote && h.desfazerLote.length)) && !h.desfeito;
  return `
    <div class="ativ-item">
      <div class="ativ-icone ${cor}">${ic(icone, 17)}</div>
      <div class="ativ-texto">
        <div class="ativ-titulo">${esc(h.titulo)}${h.desfeito ? ' <span class="ativ-desfeito">· desfeito</span>' : ''}</div>
        <div class="ativ-detalhe">${esc(h.detalhe || '')}</div>
      </div>
      ${podeDesfazer ? `<button class="btn-desfazer" title="Devolver para a pasta original" data-desfazer="${h.id}">${ic('undo', 13)} desfazer</button>` : ''}
      <div class="ativ-tempo">${tempoRelativo(h.ts)}</div>
    </div>
  `;
}

function vazio(icone, titulo, texto) {
  return `
    <div class="vazio">
      <div class="vazio-ic">${ic(icone, 24)}</div>
      <strong>${titulo}</strong>
      <p>${texto}</p>
    </div>
  `;
}

// ---------- Render: Modos ----------

function renderModos() {
  const el = $('#modos-grid');
  const cards = dados.modos.map((m) => `
    <div class="modo-card">
      <div class="emoji">${m.emoji}</div>
      <h3>${esc(m.name)}</h3>
      <div class="mini">${m.items.length} ite${m.items.length === 1 ? 'm' : 'ns'} · ativado ${m.execucoes || 0}x</div>
      <div class="modo-card-acoes">
        <button class="btn primario" data-rodar-modo="${m.id}">${ic('play', 13)} Ativar</button>
        <button class="btn-icone" title="Editar" data-editar-modo="${m.id}">${ic('pencil', 15)}</button>
        <button class="btn-icone excluir" title="Excluir" data-excluir-modo="${m.id}">${ic('trash', 15)}</button>
      </div>
    </div>
  `).join('');
  el.innerHTML = cards + `
    <div class="modo-card novo" id="btn-novo-modo">
      <div class="mais">${ic('plus', 18)}</div>
      <div>Novo modo</div>
    </div>
  `;
  $('#btn-novo-modo').addEventListener('click', () => abrirModalModo(null));
}

// ---------- Render: Regras ----------

function renderRegras() {
  const el = $('#regras-lista');
  if (!dados.regras.length) {
    el.innerHTML = vazio('zap', 'Nenhuma regra ainda',
      'Use o campo de comando acima e descreva o que deve acontecer. O MAESTRO monta a regra para você confirmar.');
    return;
  }
  el.innerHTML = dados.regras.map((r) => `
    <div class="regra-row ${r.enabled ? '' : 'desativada'}">
      <label class="switch">
        <input type="checkbox" ${r.enabled ? 'checked' : ''} data-toggle-regra="${r.id}" />
        <span class="slider"></span>
      </label>
      <div class="regra-info">
        <div class="regra-nome">${esc(r.name)}</div>
        <div class="regra-detalhe">
          <span class="mini-chip gatilho">${ic('zap', 12)} ${esc(descGatilho(r.trigger))}</span>
          ${r.actions.map((a) => `<span class="mini-chip">${chipAcao(a)}</span>`).join('')}
        </div>
      </div>
      <div class="regra-execs">${r.execucoes || 0}x</div>
      <div class="regra-botoes">
        <button class="btn-icone" title="Editar" data-editar-regra="${r.id}">${ic('pencil', 15)}</button>
        <button class="btn-icone" title="Testar ações agora" data-testar-regra="${r.id}">${ic('flask', 15)}</button>
        <button class="btn-icone excluir" title="Excluir" data-excluir-regra="${r.id}">${ic('trash', 15)}</button>
      </div>
    </div>
  `).join('');
}

function semHome(p) {
  return String(p || '').replace(/^\/home\/[^/]+\//, '').replace(/^~\//, '') || p;
}

function descGatilho(t) {
  if (t.type === 'file') {
    const exts = (t.extensions || []).length ? t.extensions.map((e) => '.' + e).join(' ') : 'qualquer arquivo';
    return `novo arquivo (${exts}) em ${semHome(t.folder)}`;
  }
  if (t.type === 'time') return `${descDiasSemana(t.days)} às ${t.at}`;
  if (t.type === 'interval') return `a cada ${t.everyMinutes} min`;
  if (t.type === 'system') {
    const rotulos = { cpu: 'CPU', ram: 'memória', disk: 'disco', battery: 'bateria' };
    const sust = t.sustainSeconds ? ` por ${t.sustainSeconds}s` : '';
    return `${rotulos[t.metric]} ${t.op === '<' ? 'abaixo de' : 'acima de'} ${t.value}%${sust}`;
  }
  if (t.type === 'process') return `quando abrir ${t.name}`;
  return 'manual';
}

function chipAcao(a) {
  switch (a.type) {
    case 'move': return `${ic('folder', 12)} mover → ${esc(semHome(a.dest))}`;
    case 'notify': return `${ic('bell', 12)} notificar`;
    case 'open': return `${ic('globe', 12)} ${esc(rotuloAbrir(a.target))}`;
    case 'app': return `${ic('monitor', 12)} abrir ${esc(a.cmd)}`;
    case 'command': return `${ic('terminal', 12)} ${esc(a.cmd)}`;
    default: return '?';
  }
}

function descAcao(a) {
  switch (a.type) {
    case 'move': return `mover → ${semHome(a.dest)}`;
    case 'notify': return `notificar: ${a.message}`;
    case 'open': return rotuloAbrir(a.target);
    case 'app': return `abrir ${a.cmd}`;
    case 'command': return `executar: ${a.cmd}`;
    default: return '?';
  }
}

function rotuloAbrir(target) {
  try {
    const url = new URL(target);
    const q = url.searchParams.get('search_query') || url.searchParams.get('q');
    if (q && url.hostname.includes('youtube.com')) return `buscar no YouTube: ${q}`;
    if (q && url.hostname.includes('google.')) return `buscar no Google: ${q}`;
  } catch {}
  return `abrir ${target}`;
}

// ---------- Render: Pulso ----------

function renderPulso() {
  const s = ultimoPulso;
  const grid = $('#pulso-grid');
  if (!s) {
    grid.innerHTML = vazio('pulse', 'Coletando dados…', 'As primeiras métricas chegam em instantes.');
    return;
  }

  const fmtGB = (v) => v >= 100 ? Math.round(v) : v.toFixed(1);
  const cards = [];

  cards.push(cardPulso({
    rotulo: 'Processador', icone: 'cpu',
    valor: `${Math.round(s.cpu)}<small>%</small>`,
    sub: s.temp ? `${Math.round(s.temp)}°C` : 'uso da CPU',
    alerta: s.cpu > 90,
    grafico: spark(s.hist.cpu, 100),
  }));

  cards.push(cardPulso({
    rotulo: 'Memória', icone: 'layers',
    valor: `${Math.round(s.ram.pct)}<small>%</small>`,
    sub: `${fmtGB(s.ram.usadoGB)} de ${fmtGB(s.ram.totalGB)} GB`,
    alerta: s.ram.pct > 90,
    grafico: spark(s.hist.ram, 100),
  }));

  cards.push(cardPulso({
    rotulo: 'Disco', icone: 'hd',
    valor: `${Math.round(s.disco.pct)}<small>%</small>`,
    sub: `${fmtGB(s.disco.livreGB)} GB livres de ${fmtGB(s.disco.totalGB)} GB`,
    alerta: s.disco.pct > 90,
    grafico: `<div class="barra ${s.disco.pct > 90 ? 'cheia' : ''}"><div style="width:${Math.min(100, s.disco.pct)}%"></div></div>`,
  }));

  cards.push(cardPulso({
    rotulo: 'Rede', icone: 'net',
    valor: `${fmtTaxa(s.rede.downBps)}`,
    sub: `↓ ${fmtTaxa(s.rede.downBps)} · ↑ ${fmtTaxa(s.rede.upBps)}`,
    grafico: spark(s.hist.rede, Math.max(...s.hist.rede, 1024) * 1.2, 'ciano'),
  }));

  if (s.bateria) {
    cards.push(cardPulso({
      rotulo: 'Bateria', icone: 'bat',
      valor: `${s.bateria.pct}<small>%</small>`,
      sub: s.bateria.carregando ? 'carregando' : 'na bateria',
      alerta: !s.bateria.carregando && s.bateria.pct < 20,
      grafico: `<div class="barra ${s.bateria.pct < 20 ? 'cheia' : ''}"><div style="width:${s.bateria.pct}%"></div></div>`,
    }));
  }

  cards.push(cardPulso({
    rotulo: 'Ligado há', icone: 'clock',
    valor: fmtUptime(s.uptime),
    sub: 'tempo de atividade',
    grafico: '',
  }));

  grid.innerHTML = cards.join('');
  renderAlertasRapidos();
}

function cardPulso({ rotulo, icone, valor, sub, grafico, alerta }) {
  return `
    <div class="pulso-card ${alerta ? 'pulso-alerta' : ''}">
      <div class="pulso-topo">
        <div class="pulso-rotulo">${rotulo}</div>
        <div class="stat-ic ${alerta ? 'verde' : 'violeta'}" style="${alerta ? 'background:rgba(248,113,113,.12);color:var(--vermelho)' : ''}">${ic(icone, 15)}</div>
      </div>
      <div class="pulso-valor">${valor}</div>
      <div class="pulso-sub">${sub}</div>
      ${grafico}
    </div>
  `;
}

// Sparkline SVG: linha + área preenchida
function spark(pontos, max, cor = '') {
  if (!pontos || pontos.length < 2) return '<svg class="spark"></svg>';
  const w = 100, h = 34;
  const xy = pontos.map((v, i) => [
    (i / (pontos.length - 1)) * w,
    h - 3 - (Math.min(v, max) / max) * (h - 8),
  ]);
  const linha = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `0,${h} ${linha} ${w},${h}`;
  return `<svg class="spark ${cor}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <polygon points="${area}"/><polyline points="${linha}"/>
  </svg>`;
}

function fmtTaxa(bps) {
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(1)} MB/s`;
  if (bps >= 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${Math.round(bps)} B/s`;
}

function fmtUptime(seg) {
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}<small>min</small>`;
  return `${m}<small>min</small>`;
}

const ALERTAS_SUGERIDOS = [
  { nome: 'Disco acima de 90% → notificar', frase: 'quando o disco passar de 90%, me avise', icone: 'hd', rotulo: 'Avisar se o disco passar de 90%' },
  { nome: 'Memória acima de 90% → notificar', frase: 'quando a memória passar de 90%, me avise', icone: 'layers', rotulo: 'Avisar se a memória passar de 90%' },
  { nome: 'CPU acima de 90% → notificar', frase: 'quando o cpu passar de 90% por 30 segundos, me avise', icone: 'cpu', rotulo: 'Avisar se a CPU ficar em 90% por 30s' },
  { nome: 'Bateria abaixo de 20% → notificar', frase: 'quando a bateria ficar abaixo de 20%, me avise', icone: 'bat', rotulo: 'Avisar se a bateria cair de 20%', precisaBateria: true },
];

function renderAlertasRapidos() {
  const el = $('#alertas-rapidos');
  if (el.dataset.pronto) return; // não re-renderiza a cada amostra
  el.dataset.pronto = '1';
  atualizarAlertasRapidos();
}

function atualizarAlertasRapidos() {
  const el = $('#alertas-rapidos');
  el.innerHTML = ALERTAS_SUGERIDOS
    .filter((a) => !a.precisaBateria || (ultimoPulso && ultimoPulso.bateria))
    .map((a, i) => {
      const existe = dados.regras.some((r) => r.name === a.nome);
      return `
        <button class="alerta-chip ${existe ? 'criado' : ''}" data-alerta="${i}" ${existe ? 'disabled' : ''}>
          ${ic(existe ? 'spark' : a.icone, 15)} ${a.rotulo}${existe ? ' ✓' : ''}
        </button>
      `;
    }).join('');

  $$('#alertas-rapidos [data-alerta]').forEach((b) => {
    b.addEventListener('click', async () => {
      const a = ALERTAS_SUGERIDOS[+b.dataset.alerta];
      const res = await window.maestro.parse(a.frase);
      if (!res.ok) return toast('Não consegui criar este alerta.');
      res.rule.name = a.nome;
      dados.regras = await window.maestro.addRegra(res.rule);
      renderRegras(); renderStats();
      atualizarAlertasRapidos();
      toast('Alerta criado. Veja em Regras.');
    });
  });
}

// ---------- Render: Organizador ----------

function renderOrganizador() {
  const org = dados.organizador;
  $('#org-toggle').checked = org.enabled;
  const st = $('#org-status');
  st.textContent = org.enabled ? '● Ativado — vigiando em tempo real' : 'Desativado';
  st.classList.toggle('on', org.enabled);
  $('#org-pasta').textContent = org.folder.replace(/^\/home\/[^/]+/, '~');

  $('#org-categorias').innerHTML = Object.entries(dados.categorias).map(([cat, exts]) => {
    const dest = (org.destinos && org.destinos[cat]) || '';
    return `
    <div class="org-cat">
      <div class="org-cat-info">
        <div class="nome">${cat}</div>
        <div class="exts">${exts.slice(0, 5).map((e) => '.' + e).join(' ')}${exts.length > 5 ? '…' : ''}</div>
        <div class="org-dest" title="${esc(dest)}">
          ${ic('arrow', 11)} ~/${esc(semHome(dest))}<span class="org-dest-ext">/EXT</span>
          <button class="btn-link" data-dest-cat="${cat}">alterar</button>
        </div>
      </div>
      <label class="switch">
        <input type="checkbox" ${org.categorias[cat] ? 'checked' : ''} data-cat="${cat}" />
        <span class="slider"></span>
      </label>
    </div>
  `;
  }).join('');

  $$('#org-categorias [data-cat]').forEach((input) => {
    input.addEventListener('change', async () => {
      const categorias = { ...dados.organizador.categorias, [input.dataset.cat]: input.checked };
      dados.organizador = await window.maestro.setOrganizador({ categorias });
    });
  });

  $$('#org-categorias [data-dest-cat]').forEach((b) => {
    b.addEventListener('click', async () => {
      const pasta = await window.maestro.escolherPasta();
      if (!pasta) return;
      const destinos = { ...dados.organizador.destinos, [b.dataset.destCat]: pasta };
      dados.organizador = await window.maestro.setOrganizador({ destinos });
      renderOrganizador();
      toast(`${b.dataset.destCat} agora vai para ${semHome(pasta)}.`);
    });
  });
}

// ---------- Render: Histórico ----------

function renderHistorico() {
  const el = $('#historico-lista');
  $('#historico-contagem').textContent = `${dados.historico.length} registro${dados.historico.length === 1 ? '' : 's'}`;
  el.innerHTML = dados.historico.length
    ? dados.historico.map(ativItem).join('')
    : vazio('clock', 'Histórico vazio', 'As automações executadas aparecerão aqui.');
}

// ---------- Campo de comando ----------

async function magicParse(inputId) {
  const input = document.getElementById(inputId);
  const frase = input.value.trim();
  const previewEl = document.getElementById(inputId.replace('magic-', 'preview-'));
  if (!frase) return;

  previewEl.innerHTML = `
    <div class="preview-card">
      <div class="preview-dica">Interpretando comando...</div>
    </div>
  `;

  const res = await window.maestro.parse(frase);
  if (!res.ok) {
    previewEl.innerHTML = `
      <div class="preview-card erro">
        <div class="preview-erro">${ic('x', 14)} ${esc(res.erro)}</div>
        <div class="preview-dica">${esc(res.dica || '')}</div>
      </div>
    `;
    return;
  }

  regraPendente = res.rule;
  previewEl.innerHTML = `
    <div class="preview-card">
      <div class="preview-linha">
        <span class="chip">${ic('zap', 13)} ${esc(res.resumo.gatilho)}</span>
        <span class="seta">${ic('arrow', 15)}</span>
        ${res.resumo.acoes.map((a) => `<span class="chip acao">${esc(a)}</span>`).join('')}
      </div>
      <div class="preview-acoes">
        <button class="btn primario" data-confirmar="${inputId}">Criar esta regra</button>
        <button class="btn secundario" data-cancelar="${inputId}">Cancelar</button>
      </div>
    </div>
  `;

  previewEl.querySelector('[data-confirmar]').addEventListener('click', async () => {
    dados.regras = await window.maestro.addRegra(regraPendente);
    regraPendente = null;
    input.value = '';
    previewEl.innerHTML = '';
    renderRegras();
    renderStats();
    toast('Regra criada. Já está funcionando.');
  });
  previewEl.querySelector('[data-cancelar]').addEventListener('click', () => {
    regraPendente = null;
    previewEl.innerHTML = '';
  });
}

// ---------- Modal: Modo ----------

async function abrirModalModo(id) {
  modoEditando = id;
  const modo = id ? dados.modos.find((m) => m.id === id) : null;
  $('#modal-modo-titulo').textContent = modo ? 'Editar modo' : 'Novo modo';
  $('#modo-nome').value = modo ? modo.name : '';
  modoItens = modo ? [...modo.items] : [];
  modoEmoji = modo ? modo.emoji : '🚀';
  renderEmojis();
  renderModoItens();
  $('#modo-item-valor').value = '';
  atualizarPlaceholderPicker();
  $('#modal-modo').classList.add('aberto');
  $('#modo-nome').focus();
  if (!listaApps.length) listaApps = await window.maestro.listarApps();
}

// ---------- Galeria de apps ----------

function normalizarBusca(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function descDiasSemana(days) {
  const dias = normalizarDiasSemana(days);
  if (!dias.length || dias.length === 7) return 'todo dia';
  return dias.map((d) => DIAS_SEMANA[d]).join(', ');
}

function normalizarDiasSemana(days) {
  return [...new Set(Array.isArray(days) ? days.map(Number) : [])]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b);
}

function atualizarPlaceholderPicker() {
  const tipo = $('#modo-item-tipo').value;
  const ph = {
    app: 'busque um app… ex.: chrome, code, spotify',
    url: 'ex.: youtube.com',
    folder: 'ex.: ~/Projetos',
  };
  $('#modo-item-valor').placeholder = ph[tipo];
  $('#picker-dica').textContent = tipo === 'app'
    ? 'Digite para buscar nos apps instalados — clique para adicionar.'
    : tipo === 'url' ? 'Digite o endereço do site.' : 'Digite o caminho da pasta.';
  esconderResultados();
}

function buscarApps(termo) {
  const t = normalizarBusca(termo);
  if (!t) return [];
  return listaApps
    .filter((a) => normalizarBusca(`${a.name} ${a.id} ${a.exec}`).includes(t))
    .slice(0, 8);
}

function renderResultadosApps(termo) {
  const el = $('#app-resultados');
  const achados = buscarApps(termo);
  if (!termo.trim()) return esconderResultados();

  if (!achados.length) {
    el.innerHTML = `<div class="app-sem-resultado">Nenhum app encontrado — "Adicionar" usa o texto como comando.</div>`;
  } else {
    el.innerHTML = achados.map((a, i) => `
      <button class="app-row ${i === 0 ? 'focada' : ''}" data-app-id="${esc(a.id)}">
        ${a.icon
          ? `<img class="app-ic" src="file://${encodeURI(a.icon)}" alt="" />`
          : `<span class="app-letra">${esc(a.name[0].toUpperCase())}</span>`}
        <span class="app-nome">${esc(a.name)}</span>
        <span class="app-desc">${esc(a.desc)}</span>
      </button>
    `).join('');
    el.querySelectorAll('[data-app-id]').forEach((b) => {
      b.addEventListener('click', () => escolherApp(b.dataset.appId));
    });
  }
  el.classList.remove('escondido');
}

function esconderResultados() {
  $('#app-resultados').classList.add('escondido');
}

function escolherApp(appId) {
  const app = listaApps.find((a) => a.id === appId);
  if (!app) return;
  modoItens.push({ type: 'app', value: app.id, label: app.name, icon: app.icon });
  $('#modo-item-valor').value = '';
  esconderResultados();
  renderModoItens();
}

function renderEmojis() {
  $('#modo-emojis').innerHTML = EMOJIS.map((e) => `
    <button class="emoji-opt ${e === modoEmoji ? 'selecionado' : ''}" data-emoji="${e}">${e}</button>
  `).join('');
  $$('#modo-emojis .emoji-opt').forEach((b) => {
    b.addEventListener('click', () => { modoEmoji = b.dataset.emoji; renderEmojis(); });
  });
}

function renderModoItens() {
  const rotulos = { app: 'App', url: 'Site', folder: 'Pasta' };
  $('#modo-itens').innerHTML = modoItens.map((item, i) => `
    <div class="item-lista-row">
      <span class="tipo">${rotulos[item.type]}</span>
      ${item.type === 'app' && item.icon ? `<img class="item-ic" src="file://${encodeURI(item.icon)}" alt="" />` : ''}
      <span class="valor">${esc(item.label || item.value)}</span>
      <button data-rm-item="${i}">${ic('x', 13)}</button>
    </div>
  `).join('');
  $$('#modo-itens [data-rm-item]').forEach((b) => {
    b.addEventListener('click', () => { modoItens.splice(+b.dataset.rmItem, 1); renderModoItens(); });
  });
}

async function salvarModo() {
  const nome = $('#modo-nome').value.trim();
  if (!nome) return toast('Dê um nome ao modo.');
  if (!modoItens.length) return toast('Adicione pelo menos um item.');

  if (modoEditando) {
    const m = dados.modos.find((m) => m.id === modoEditando);
    m.name = nome; m.emoji = modoEmoji; m.items = modoItens;
  } else {
    dados.modos.push({
      id: crypto.randomUUID(),
      name: nome, emoji: modoEmoji, items: modoItens, execucoes: 0,
    });
  }
  dados.modos = await window.maestro.salvarModos(dados.modos);
  $('#modal-modo').classList.remove('aberto');
  renderModos();
  renderModosRapidos();
  toast('Modo salvo!');
}

// ---------- Modal: Regra manual ----------

function abrirModalRegra(id = null) {
  regraEditando = id;
  const r = id ? dados.regras.find((x) => x.id === id) : null;

  $('#modal-regra-titulo').textContent = r ? 'Editar regra' : 'Nova regra';
  $('#btn-regra-salvar').textContent = r ? 'Salvar alterações' : 'Criar regra';

  // Valores padrão
  $('#regra-nome').value = r ? r.name : '';
  $('#gatilho-pasta').value = '~/Downloads';
  $('#gatilho-exts').value = '';
  $('#gatilho-hora').value = '18:00';
  $('#gatilho-app').value = '';
  $('#gatilho-minutos').value = 30;
  $('#gatilho-metrica').value = 'cpu';
  $('#gatilho-op').value = '>';
  $('#gatilho-valor').value = 90;
  $('#gatilho-sustain').value = 0;
  $$('#gatilho-dias input').forEach((i) => { i.checked = false; });
  regraAcoes = r ? r.actions.map((a) => ({ ...a })) : [];

  // Preenche o gatilho da regra em edição
  const t = r ? r.trigger : null;
  $('#regra-gatilho-tipo').value = t && ['file', 'time', 'process', 'interval', 'system'].includes(t.type) ? t.type : 'file';
  if (t) {
    if (t.type === 'file') {
      $('#gatilho-pasta').value = t.folder || '~/Downloads';
      $('#gatilho-exts').value = (t.extensions || []).join(', ');
    } else if (t.type === 'time') {
      $('#gatilho-hora').value = t.at || '18:00';
      const dias = normalizarDiasSemana(t.days);
      $$('#gatilho-dias input').forEach((i) => { i.checked = dias.includes(+i.value); });
    } else if (t.type === 'process') {
      $('#gatilho-app').value = t.name || '';
    } else if (t.type === 'interval') {
      $('#gatilho-minutos').value = t.everyMinutes || 30;
    } else if (t.type === 'system') {
      $('#gatilho-metrica').value = t.metric || 'cpu';
      $('#gatilho-op').value = t.op === '<' ? '<' : '>';
      $('#gatilho-valor').value = t.value ?? 90;
      $('#gatilho-sustain').value = t.sustainSeconds || 0;
    }
  }

  renderRegraAcoes();
  atualizarCamposGatilho();
  $('#modal-regra').classList.add('aberto');
  $('#regra-nome').focus();
}

function atualizarCamposGatilho() {
  const tipo = $('#regra-gatilho-tipo').value;
  $('#gatilho-file').classList.toggle('escondido', tipo !== 'file');
  $('#gatilho-time').classList.toggle('escondido', tipo !== 'time');
  $('#gatilho-process').classList.toggle('escondido', tipo !== 'process');
  $('#gatilho-interval').classList.toggle('escondido', tipo !== 'interval');
  $('#gatilho-system').classList.toggle('escondido', tipo !== 'system');
}

function renderRegraAcoes() {
  const el = $('#regra-acoes');
  el.innerHTML = regraAcoes.map((a, i) => `
    <div class="item-lista-row">
      <span class="valor">${esc(descAcao(a))}</span>
      <button data-rm-acao="${i}">${ic('x', 13)}</button>
    </div>
  `).join('');
  $$('#regra-acoes [data-rm-acao]').forEach((b) => {
    b.addEventListener('click', () => { regraAcoes.splice(+b.dataset.rmAcao, 1); renderRegraAcoes(); });
  });
}

function addAcaoManual() {
  const tipo = $('#regra-acao-tipo').value;
  const valor = $('#regra-acao-valor').value.trim();
  if (!valor && tipo !== 'notify') return toast('Preencha o valor da ação.');
  const mapa = {
    move: { type: 'move', dest: valor },
    notify: { type: 'notify', message: valor || 'Automação executada!' },
    app: { type: 'app', cmd: valor },
    open: { type: 'open', target: valor },
    command: { type: 'command', cmd: valor },
  };
  regraAcoes.push(mapa[tipo]);
  $('#regra-acao-valor').value = '';
  renderRegraAcoes();
}

async function salvarRegraManual() {
  const nome = $('#regra-nome').value.trim();
  if (!nome) return toast('Dê um nome à regra.');
  if (!regraAcoes.length) return toast('Adicione pelo menos uma ação.');

  const original = regraEditando ? dados.regras.find((r) => r.id === regraEditando) : null;
  const tipo = $('#regra-gatilho-tipo').value;
  let trigger;
  if (tipo === 'file') {
    const exts = $('#gatilho-exts').value.split(',').map((e) => e.trim().replace(/^\./, '').toLowerCase()).filter(Boolean);
    trigger = { type: 'file', folder: $('#gatilho-pasta').value.trim() || '~/Downloads', extensions: exts };
  } else if (tipo === 'time') {
    const days = normalizarDiasSemana([...$$('#gatilho-dias input:checked')].map((i) => +i.value));
    trigger = { type: 'time', at: $('#gatilho-hora').value || '18:00', ...(days.length ? { days } : {}) };
  } else if (tipo === 'process') {
    const app = $('#gatilho-app').value.trim();
    if (!app) return toast('Informe qual aplicativo deve disparar a regra.');
    // Se o nome do app não mudou, preserva o match original (pode ser mais rico)
    if (original?.trigger.type === 'process' && original.trigger.name === app) {
      trigger = { ...original.trigger };
    } else {
      trigger = criarTriggerProcessoManual(app);
    }
  } else if (tipo === 'system') {
    const sust = Math.max(0, +$('#gatilho-sustain').value || 0);
    trigger = {
      type: 'system',
      metric: $('#gatilho-metrica').value,
      op: $('#gatilho-op').value === '<' ? '<' : '>',
      value: Math.min(100, Math.max(1, +$('#gatilho-valor').value || 90)),
      ...(sust > 0 ? { sustainSeconds: sust } : {}),
    };
  } else {
    trigger = { type: 'interval', everyMinutes: Math.max(1, +$('#gatilho-minutos').value || 30) };
  }

  if (regraEditando) {
    dados.regras = await window.maestro.updateRegra({ id: regraEditando, name: nome, trigger, actions: regraAcoes });
  } else {
    dados.regras = await window.maestro.addRegra({ name: nome, trigger, actions: regraAcoes, enabled: true });
  }
  $('#modal-regra').classList.remove('aberto');
  renderRegras();
  renderStats();
  toast(regraEditando ? 'Regra atualizada.' : 'Regra criada.');
  regraEditando = null;
}

function criarTriggerProcessoManual(valor) {
  const nome = limparNomeAppOriginal(valor);
  const limpo = limparNomeApp(normalizarBusca(valor));
  const termos = new Set([limpo]);
  for (const termo of PROCESSOS_APPS_MANUAL[limpo] || []) termos.add(termo);

  return {
    type: 'process',
    name: nome || limpo,
    match: [...termos].map((t) => String(t || '').trim()).filter(Boolean),
  };
}

function limparNomeApp(s) {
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

function limparNomeAppOriginal(s) {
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

// ---------- Eventos globais ----------

function bindEventos() {
  // Janela
  $('#btn-min').addEventListener('click', () => window.maestro.winMin());
  $('#btn-max').addEventListener('click', () => window.maestro.winMax());
  $('#btn-close').addEventListener('click', () => window.maestro.winClose());

  // Navegação
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.secao)));
  $$('[data-ir]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.ir)));

  // Campo de comando
  $$('.btn-magic').forEach((b) => b.addEventListener('click', () => magicParse(b.dataset.input)));
  $$('.magic-input').forEach((i) => i.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') magicParse(i.id);
  }));
  $$('.hint').forEach((b) => b.addEventListener('click', () => {
    $('#magic-inicio').value = b.dataset.frase;
    magicParse('magic-inicio');
  }));

  // Delegação: rodar/editar/excluir modo, toggle/testar/excluir regra
  document.body.addEventListener('click', async (e) => {
    const rodar = e.target.closest('[data-rodar-modo]');
    if (rodar) {
      const modo = dados.modos.find((m) => m.id === rodar.dataset.rodarModo);
      toast(`${modo.emoji} Ativando "${modo.name}"…`);
      await window.maestro.rodarModo(modo.id);
      dados = await window.maestro.getData();
      renderStats(); renderAtividade(); renderModos(); renderModosRapidos();
      return;
    }
    const editar = e.target.closest('[data-editar-modo]');
    if (editar) return abrirModalModo(editar.dataset.editarModo);

    const excluirM = e.target.closest('[data-excluir-modo]');
    if (excluirM) {
      dados.modos = dados.modos.filter((m) => m.id !== excluirM.dataset.excluirModo);
      dados.modos = await window.maestro.salvarModos(dados.modos);
      renderModos(); renderModosRapidos();
      return toast('Modo excluído.');
    }
    const testar = e.target.closest('[data-testar-regra]');
    if (testar) {
      toast('Testando ações da regra...');
      await window.maestro.testarRegra(testar.dataset.testarRegra);
      dados = await window.maestro.getData();
      renderAtividade(); renderHistorico(); renderStats();
      return;
    }
    const excluirR = e.target.closest('[data-excluir-regra]');
    if (excluirR) {
      dados.regras = await window.maestro.deleteRegra(excluirR.dataset.excluirRegra);
      renderRegras(); renderStats();
      return toast('Regra excluída.');
    }
    const editarR = e.target.closest('[data-editar-regra]');
    if (editarR) return abrirModalRegra(editarR.dataset.editarRegra);

    const desf = e.target.closest('[data-desfazer]');
    if (desf) {
      desf.disabled = true;
      const res = await window.maestro.desfazer(desf.dataset.desfazer);
      dados = res.dados;
      renderAtividade(); renderHistorico(); renderStats();
      return toast(res.ok ? 'Desfeito — arquivo(s) de volta ao lugar original.' : 'Não consegui desfazer: o arquivo não está mais lá.');
    }
  });

  document.body.addEventListener('change', async (e) => {
    const toggle = e.target.closest('[data-toggle-regra]');
    if (toggle) {
      dados.regras = await window.maestro.toggleRegra(toggle.dataset.toggleRegra);
      renderRegras(); renderStats();
    }
  });

  // Organizador
  $('#org-toggle').addEventListener('change', async (e) => {
    dados.organizador = await window.maestro.setOrganizador({ enabled: e.target.checked });
    renderOrganizador(); renderStats();
    toast(e.target.checked ? 'Organizador ativado. A pasta agora se organiza sozinha.' : 'Organizador desativado.');
  });
  $('#btn-org-pasta').addEventListener('click', async () => {
    const pasta = await window.maestro.escolherPasta();
    if (pasta) {
      dados.organizador = await window.maestro.setOrganizador({ folder: pasta });
      renderOrganizador();
    }
  });

  // Faxina nos arquivos que já estavam na pasta
  $('#btn-organizar-agora').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Organizando...';
    const n = await window.maestro.organizarAgora();
    btn.disabled = false;
    btn.innerHTML = `${ic('folder', 14)} Organizar pasta agora`;
    dados = await window.maestro.getData();
    renderAtividade(); renderHistorico(); renderStats();
    toast(n > 0 ? `Organização concluída. ${n} arquivo${n === 1 ? '' : 's'} organizado${n === 1 ? '' : 's'}.` : 'Nada para organizar. A pasta já está limpa.');
  });

  // Iniciar com o PC
  window.maestro.getAutostart().then((ligado) => { $('#autostart-toggle').checked = ligado; });
  $('#autostart-toggle').addEventListener('change', async (e) => {
    const ligado = await window.maestro.setAutostart(e.target.checked);
    e.target.checked = ligado;
    toast(ligado ? 'O MAESTRO agora inicia com o PC, em segundo plano.' : 'Autostart desativado.');
  });

  // Modais
  $$('[data-fechar]').forEach((b) => b.addEventListener('click', () => {
    document.getElementById(b.dataset.fechar).classList.remove('aberto');
  }));
  $$('.modal-fundo').forEach((m) => m.addEventListener('click', (e) => {
    if (e.target === m) m.classList.remove('aberto');
  }));

  // Modal modo — galeria de apps
  $('#modo-item-tipo').addEventListener('change', atualizarPlaceholderPicker);
  $('#modo-item-valor').addEventListener('input', () => {
    if ($('#modo-item-tipo').value === 'app') renderResultadosApps($('#modo-item-valor').value);
  });
  $('#modo-item-valor').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return esconderResultados();
    if (e.key !== 'Enter') return;
    const primeiro = $('#app-resultados:not(.escondido) [data-app-id]');
    if ($('#modo-item-tipo').value === 'app' && primeiro) escolherApp(primeiro.dataset.appId);
    else $('#btn-modo-add-item').click();
  });
  $('#btn-modo-add-item').addEventListener('click', () => {
    const tipo = $('#modo-item-tipo').value;
    const valor = $('#modo-item-valor').value.trim();
    if (!valor) return toast(tipo === 'app' ? 'Busque um app na galeria.' : 'Digite o valor.');
    if (tipo === 'app') {
      // Sem escolha na galeria: usa como comando mesmo
      const achados = buscarApps(valor);
      if (achados.length) return escolherApp(achados[0].id);
      modoItens.push({ type: 'app', value: valor, label: valor });
    } else {
      modoItens.push({ type: tipo, value: valor });
    }
    $('#modo-item-valor').value = '';
    esconderResultados();
    renderModoItens();
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.app-picker')) esconderResultados();
  });
  $('#btn-modo-salvar').addEventListener('click', salvarModo);

  // Modal regra
  $('#btn-regra-manual').addEventListener('click', () => abrirModalRegra());
  $('#regra-gatilho-tipo').addEventListener('change', atualizarCamposGatilho);
  $('#btn-regra-add-acao').addEventListener('click', addAcaoManual);
  $('#btn-regra-salvar').addEventListener('click', salvarRegraManual);

  // Histórico
  $('#btn-limpar-historico').addEventListener('click', async () => {
    dados.historico = await window.maestro.limparHistorico();
    renderHistorico(); renderAtividade();
    toast('Histórico limpo.');
  });

  // Pausa geral (snooze)
  $('#btn-pausa').addEventListener('click', async () => {
    const info = await window.maestro.getPausa();
    if (info.pausada) {
      await window.maestro.setPausa(0);
      toast('Automações retomadas.');
    } else {
      await window.maestro.setPausa(60);
      toast('Automações pausadas por 1 hora. Clique no ⏸ de novo para retomar.');
    }
  });
  $('#pausa-badge').addEventListener('click', async () => {
    await window.maestro.setPausa(0);
    toast('Automações retomadas.');
  });
  window.maestro.onPausa((info) => renderPausa(info));

  // Backup: exportar/importar
  $('#btn-exportar').addEventListener('click', async () => {
    const arquivo = await window.maestro.exportarBackup();
    if (arquivo) toast(`Backup salvo em ${semHome(arquivo)}.`);
  });
  $('#btn-importar').addEventListener('click', async () => {
    const res = await window.maestro.importarBackup();
    if (!res) return;
    if (res.erro) return toast(res.erro);
    dados = await window.maestro.getData();
    renderTudo();
    toast(`Importado: ${res.regras} regra${res.regras === 1 ? '' : 's'} e ${res.modos} modo${res.modos === 1 ? '' : 's'} novo${res.modos === 1 ? '' : 's'}.`);
  });
}

function renderPausa(info) {
  const badge = $('#pausa-badge');
  badge.classList.toggle('escondido', !info.pausada);
  if (info.pausada && info.ate) {
    const hora = new Date(info.ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    badge.textContent = `⏸ pausado até ${hora} · retomar`;
  } else if (info.pausada) {
    badge.textContent = '⏸ pausado · retomar';
  }
  $('#btn-pausa').title = info.pausada
    ? 'Automações pausadas — clique para retomar'
    : 'Pausar automações por 1 hora';
}

// ---------- Utilitários ----------

function tempoRelativo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)}h`;
  const d = Math.floor(s / 86400);
  return `há ${d} dia${d === 1 ? '' : 's'}`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('mostrar');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('mostrar'), 2600);
}

iniciar();
