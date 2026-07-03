// Testes do parser de português natural (parseLocal — sem Ollama).
// Rodar com: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLocal } = require('../src/parser');
const { xdg } = require('../src/xdg');

test('baixar pdf → mover para Documentos', () => {
  const res = parseLocal('quando eu baixar um pdf, mova para Documentos');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'file');
  assert.deepEqual(res.rule.trigger.extensions, ['pdf']);
  assert.equal(res.rule.trigger.folder, xdg.download);
  assert.equal(res.rule.actions.length, 1);
  assert.equal(res.rule.actions[0].type, 'move');
  assert.equal(res.rule.actions[0].dest, xdg.documents);
});

test('baixar imagem → mover e avisar (duas ações)', () => {
  const res = parseLocal('quando baixar uma imagem, mova para Imagens e me avise');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'file');
  assert.ok(res.rule.trigger.extensions.includes('png'));
  assert.equal(res.rule.actions.length, 2);
  assert.equal(res.rule.actions[0].type, 'move');
  assert.equal(res.rule.actions[0].dest, xdg.pictures);
  assert.equal(res.rule.actions[1].type, 'notify');
});

test('todo dia às 18:00 → abrir spotify', () => {
  const res = parseLocal('todo dia às 18:00, abra o spotify');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'time');
  assert.equal(res.rule.trigger.at, '18:00');
  assert.equal(res.rule.actions[0].type, 'app');
  assert.equal(res.rule.actions[0].cmd, 'spotify');
});

test('às 9h → notificar com mensagem', () => {
  const res = parseLocal('às 9h, me avise de beber água');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'time');
  assert.equal(res.rule.trigger.at, '09:00');
  assert.equal(res.rule.actions[0].type, 'notify');
  assert.match(res.rule.actions[0].message, /beber água/);
});

test('a cada 30 minutos → lembrete', () => {
  const res = parseLocal('a cada 30 minutos, me lembre de alongar');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'interval');
  assert.equal(res.rule.trigger.everyMinutes, 30);
  assert.equal(res.rule.actions[0].type, 'notify');
});

test('a cada 2 horas vira 120 minutos', () => {
  const res = parseLocal('a cada 2 horas, me avise de descansar os olhos');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.everyMinutes, 120);
});

test('zip → mover para caminho com ~', () => {
  const res = parseLocal('quando chegar um zip, mova para ~/Arquivos');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'file');
  assert.ok(res.rule.trigger.extensions.includes('zip'));
  assert.equal(res.rule.actions[0].type, 'move');
  assert.equal(res.rule.actions[0].dest, '~/Arquivos');
});

test('disco acima de 90% → notificar', () => {
  const res = parseLocal('quando o disco passar de 90%, me avise');
  assert.equal(res.ok, true);
  assert.deepEqual(
    { type: res.rule.trigger.type, metric: res.rule.trigger.metric, op: res.rule.trigger.op, value: res.rule.trigger.value },
    { type: 'system', metric: 'disk', op: '>', value: 90 }
  );
});

test('cpu acima de 90% por 30 segundos → sustentação', () => {
  const res = parseLocal('quando o cpu passar de 90% por 30 segundos, me avise');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.metric, 'cpu');
  assert.equal(res.rule.trigger.sustainSeconds, 30);
});

test('bateria abaixo de 20% → operador <', () => {
  const res = parseLocal('quando a bateria ficar abaixo de 20%, me avise');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.metric, 'battery');
  assert.equal(res.rule.trigger.op, '<');
  assert.equal(res.rule.trigger.value, 20);
});

test('abrir VS Code → gatilho de processo com match completo', () => {
  const res = parseLocal('quando eu abrir o vs code, abra o youtube');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'process');
  assert.ok(res.rule.trigger.match.includes('code'));
  assert.equal(res.rule.actions[0].type, 'open');
  assert.match(res.rule.actions[0].target, /youtube\.com/);
});

test('dias da semana: segunda a sexta', () => {
  const res = parseLocal('de segunda a sexta às 7h, me avise de tomar o remédio');
  assert.equal(res.ok, true);
  assert.equal(res.rule.trigger.type, 'time');
  assert.deepEqual(res.rule.trigger.days, [1, 2, 3, 4, 5]);
});

test('frase vazia → erro amigável', () => {
  const res = parseLocal('');
  assert.equal(res.ok, false);
  assert.ok(res.erro);
});

test('frase sem gatilho nem ação → erro com dica', () => {
  const res = parseLocal('banana amarela');
  assert.equal(res.ok, false);
  assert.ok(res.dica);
});
