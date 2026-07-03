// PULSO — monitor de sistema do MAESTRO.
// Lê métricas direto do /proc e /sys (Linux), sem dependências externas.
const fs = require('fs');
const path = require('path');

const PONTOS_HISTORICO = 45; // ~90s de histórico com amostra a cada 2s

class Monitor {
  constructor() {
    this._cpuPrev = null;
    this._netPrev = null;
    this._batDir = this._acharBateria();
    this.hist = { cpu: [], ram: [], rede: [] };
    this.snapshot = null;
    this.timer = null;
  }

  start(cb, intervalo = 2000) {
    this.stop();
    this.amostrar(); // primeira amostra calibra os deltas de CPU/rede
    this.timer = setInterval(() => {
      try {
        const s = this.amostrar();
        if (cb) cb(s);
      } catch (e) {
        console.error('Monitor falhou:', e.message);
      }
    }, intervalo);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  amostrar() {
    const cpu = this._cpu();
    const ram = this._ram();
    const disco = this._disco();
    const bateria = this._bateria();
    const rede = this._rede();

    this._push(this.hist.cpu, cpu);
    this._push(this.hist.ram, ram.pct);
    this._push(this.hist.rede, rede.downBps);

    this.snapshot = {
      cpu, ram, disco, bateria, rede,
      temp: this._temp(),
      uptime: this._uptime(),
      hist: this.hist,
      ts: Date.now(),
    };
    return this.snapshot;
  }

  _push(arr, v) {
    arr.push(Math.round(v * 10) / 10);
    if (arr.length > PONTOS_HISTORICO) arr.shift();
  }

  // ---------- métricas ----------

  _cpu() {
    const campos = fs.readFileSync('/proc/stat', 'utf8')
      .split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
    const idle = campos[3] + (campos[4] || 0); // idle + iowait
    const total = campos.reduce((a, b) => a + b, 0);
    let pct = 0;
    if (this._cpuPrev) {
      const dTotal = total - this._cpuPrev.total;
      const dIdle = idle - this._cpuPrev.idle;
      pct = dTotal > 0 ? (1 - dIdle / dTotal) * 100 : 0;
    }
    this._cpuPrev = { total, idle };
    return Math.max(0, Math.min(100, pct));
  }

  _ram() {
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const pegar = (chave) => {
      const m = new RegExp(`^${chave}:\\s+(\\d+)`, 'm').exec(info);
      return m ? parseInt(m[1], 10) * 1024 : 0; // kB -> bytes
    };
    const total = pegar('MemTotal');
    const disponivel = pegar('MemAvailable');
    const usado = total - disponivel;
    return {
      pct: total ? (usado / total) * 100 : 0,
      usadoGB: usado / 1e9,
      totalGB: total / 1e9,
    };
  }

  _disco() {
    const st = fs.statfsSync(process.env.HOME || '/');
    const total = st.blocks * st.bsize;
    const livre = st.bavail * st.bsize;
    return {
      pct: total ? (1 - livre / total) * 100 : 0,
      livreGB: livre / 1e9,
      totalGB: total / 1e9,
    };
  }

  _acharBateria() {
    try {
      const base = '/sys/class/power_supply';
      for (const d of fs.readdirSync(base)) {
        if (fs.existsSync(path.join(base, d, 'capacity'))) return path.join(base, d);
      }
    } catch {}
    return null;
  }

  _bateria() {
    if (!this._batDir) return null;
    try {
      const pct = parseInt(fs.readFileSync(path.join(this._batDir, 'capacity'), 'utf8'), 10);
      const status = fs.readFileSync(path.join(this._batDir, 'status'), 'utf8').trim();
      return { pct, carregando: status === 'Charging' || status === 'Full' };
    } catch {
      return null;
    }
  }

  _rede() {
    const linhas = fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2);
    let rx = 0, tx = 0;
    for (const l of linhas) {
      const m = l.trim().split(/[:\s]+/);
      if (!m[0] || m[0] === 'lo') continue;
      rx += parseInt(m[1], 10) || 0;
      tx += parseInt(m[9], 10) || 0;
    }
    const agora = Date.now();
    let downBps = 0, upBps = 0;
    if (this._netPrev) {
      const dt = (agora - this._netPrev.ts) / 1000;
      if (dt > 0) {
        downBps = Math.max(0, (rx - this._netPrev.rx) / dt);
        upBps = Math.max(0, (tx - this._netPrev.tx) / dt);
      }
    }
    this._netPrev = { rx, tx, ts: agora };
    return { downBps, upBps };
  }

  _temp() {
    try {
      const base = '/sys/class/thermal';
      let max = null;
      for (const d of fs.readdirSync(base)) {
        if (!d.startsWith('thermal_zone')) continue;
        const v = parseInt(fs.readFileSync(path.join(base, d, 'temp'), 'utf8'), 10) / 1000;
        if (v > 10 && v < 120 && (max === null || v > max)) max = v;
      }
      return max;
    } catch {
      return null;
    }
  }

  _uptime() {
    return parseFloat(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]);
  }
}

module.exports = Monitor;
