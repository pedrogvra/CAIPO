import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularSequencia } from '../src/lib/frequencia';

test('um foco ontem mantém 1 dia, desativado enquanto hoje não tem estudo', () => {
  assert.deepEqual(calcularSequencia(['2026-11-01'], '2026-11-02'), { current: 1, best: 1, active: false });
});

test('sequência encerrada ontem mantém todos os dias consecutivos, sem ativar hoje', () => {
  assert.deepEqual(calcularSequencia(['2026-10-30', '2026-10-31', '2026-11-01'], '2026-11-02'), { current: 3, best: 3, active: false });
});

test('concluir foco hoje ativa a sequência e acrescenta o novo dia', () => {
  assert.deepEqual(calcularSequencia(['2026-10-31', '2026-11-01', '2026-11-02'], '2026-11-02'), { current: 3, best: 3, active: true });
});

test('vários focos no mesmo dia contam somente um dia de sequência', () => {
  assert.deepEqual(calcularSequencia(['2026-11-01', '2026-11-01', '2026-11-02', '2026-11-02'], '2026-11-02'), { current: 2, best: 2, active: true });
});

test('foco apenas hoje reinicia a sequência depois de uma lacuna', () => {
  assert.deepEqual(calcularSequencia(['2026-10-28', '2026-10-29', '2026-10-30', '2026-11-02'], '2026-11-02'), { current: 1, best: 3, active: true });
});

test('sem estudo ontem e hoje a sequência atual zera, preservando a melhor histórica', () => {
  assert.deepEqual(calcularSequencia(['2026-10-28', '2026-10-29', '2026-10-30'], '2026-11-02'), { current: 0, best: 3, active: false });
});

test('histórico vazio começa sem dias e sem frequência ativa', () => {
  assert.deepEqual(calcularSequencia([], '2026-11-02'), { current: 0, best: 0, active: false });
});

test('melhor sequência não depende da ordem dos registros nem da sequência recente', () => {
  assert.deepEqual(calcularSequencia(['2026-11-01', '2026-10-03', '2026-10-01', '2026-10-04', '2026-10-02'], '2026-11-02'), { current: 1, best: 4, active: false });
});

for (const [hoje, datas] of [
  ['2026-11-01', ['2026-10-30', '2026-10-31']],
  ['2027-01-01', ['2026-12-30', '2026-12-31']],
  ['2024-03-01', ['2024-02-28', '2024-02-29']],
  ['2025-03-01', ['2025-02-27', '2025-02-28']],
] as const) {
  test(`ontem é calculado corretamente na virada de calendário em ${hoje}`, () => {
    assert.deepEqual(calcularSequencia(datas, hoje), { current: 2, best: 2, active: false });
    assert.deepEqual(calcularSequencia([...datas, hoje], hoje), { current: 3, best: 3, active: true });
  });
}

test('data impossível não preenche uma lacuna nem cria sequência falsa', () => {
  assert.deepEqual(calcularSequencia(['2026-02-27', '2026-02-28', '2026-02-29', '2026-02-30', '2026-03-01'], '2026-03-01'), { current: 3, best: 3, active: true });
});

test('datas malformadas e horários não ativam nem prolongam a sequência', () => {
  assert.deepEqual(calcularSequencia(['', 'ontem', '2026-1-02', '2026-11-02T00:00:00Z', '2026-13-01', '2026-00-31', '2026-11-00', '2026-11-32', '2026-11-01'], '2026-11-02'), { current: 1, best: 1, active: false });
});

test('registros futuros não contaminam a frequência atual ou a melhor sequência', () => {
  assert.deepEqual(calcularSequencia(['2026-11-01', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'], '2026-11-02'), { current: 1, best: 1, active: false });
});

test('histórico apenas futuro continua vazio para o dia consultado', () => {
  assert.deepEqual(calcularSequencia(['2026-11-03', '2027-01-01'], '2026-11-02'), { current: 0, best: 0, active: false });
});

test('calcular não ordena nem modifica o histórico recebido', () => {
  const datas = Object.freeze(['2026-11-01', '2026-10-31', '2026-11-01']);
  assert.deepEqual(calcularSequencia(datas, '2026-11-02'), { current: 2, best: 2, active: false });
  assert.deepEqual(datas, ['2026-11-01', '2026-10-31', '2026-11-01']);
});

test('dia consultado é a referência do calendário local, sem usar a data do servidor', () => {
  const datas = ['2026-11-01'];
  assert.deepEqual(calcularSequencia(datas, '2026-11-01'), { current: 1, best: 1, active: true });
  assert.deepEqual(calcularSequencia(datas, '2026-11-02'), { current: 1, best: 1, active: false });
  assert.deepEqual(calcularSequencia(datas, '2026-11-03'), { current: 0, best: 1, active: false });
});
