import test from 'node:test';
import assert from 'node:assert/strict';
import { inicioSemana, janelaAcompanhamento } from '../src/lib/caipo-acompanhamento-periodos';

for (const [hoje, semana, disponivel, atrasado, fim] of [
  ['2026-10-30', '2026-10-19', true, true, '2026-10-25'],
  ['2026-10-31', '2026-10-26', true, false, '2026-11-01'],
  ['2026-11-01', '2026-10-26', true, false, '2026-11-01'],
  ['2026-11-02', '2026-10-26', true, true, '2026-11-01'],
  ['2026-11-03', '2026-10-26', true, true, '2026-11-01'],
  ['2026-11-04', '2026-10-26', true, true, '2026-11-01'],
  ['2026-11-05', '2026-10-26', true, true, '2026-11-01'],
  ['2026-11-06', '2026-10-26', true, true, '2026-11-01'],
  ['2026-11-07', '2026-11-02', true, false, '2026-11-08'],
  ['2026-11-08', '2026-11-02', true, false, '2026-11-08'],
  ['2026-11-09', '2026-11-02', true, true, '2026-11-08'],
  ['2027-01-02', '2026-12-28', true, false, '2027-01-03'],
  ['2027-01-03', '2026-12-28', true, false, '2027-01-03'],
  ['2027-01-04', '2026-12-28', true, true, '2027-01-03'],
  ['2027-01-05', '2026-12-28', true, true, '2027-01-03'],
  ['2027-01-08', '2026-12-28', true, true, '2027-01-03'],
  ['2027-01-09', '2027-01-04', true, false, '2027-01-10'],
  ['2024-03-02', '2024-02-26', true, false, '2024-03-03'],
  ['2024-03-04', '2024-02-26', true, true, '2024-03-03'],
  ['2024-03-08', '2024-02-26', true, true, '2024-03-03'],
  ['2024-03-09', '2024-03-04', true, false, '2024-03-10'],
  ['2024-12-30', '2024-12-23', true, true, '2024-12-29'],
] as const) {
  test(`período semanal em ${hoje}: ${atrasado ? 'recupera semana anterior' : 'avalia semana atual'}`, () => {
    assert.deepEqual(janelaAcompanhamento(hoje), { semana, semanalDisponivel: disponivel, semanalAtrasado: atrasado, inicio: semana, fim });
  });
}

test('sábado até a sexta seguinte mantêm um único feedback, sem criar uma nova avaliação a cada lembrete', () => {
  const periodos = ['2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'].map(data => janelaAcompanhamento(data).semana);
  assert.equal(new Set(periodos).size, 1);
  assert.notEqual(janelaAcompanhamento('2026-11-07').semana, periodos[0]);
});

test('datas impossíveis, horários e fuso enviados no lugar da data são recusados', () => {
  for (const data of ['', 'ontem', '2026-02-30', '2026-13-01', '2026-11-02T00:00:00Z', '2026-11-02-03:00', '2026-1-2']) {
    assert.throws(() => janelaAcompanhamento(data), /Data inválida/);
  }
});

test('o início de semana civil continua sendo a segunda atual durante toda a recuperação', () => {
  for (const hoje of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']) {
    assert.equal(inicioSemana(hoje), '2026-11-02');
    assert.equal(janelaAcompanhamento(hoje).semana, '2026-10-26');
  }
});

test('cada sábado abre somente o período mais recente, sem acumular uma fila de semanas ausentes', () => {
  assert.deepEqual(['2026-10-31', '2026-11-07', '2026-11-14', '2026-11-21'].map(hoje => janelaAcompanhamento(hoje).semana),
    ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);
  assert.equal(janelaAcompanhamento('2026-11-27').semana, '2026-11-16');
});
