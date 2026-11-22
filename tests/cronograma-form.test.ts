import test from 'node:test';
import assert from 'node:assert/strict';
import { validarAtividades, validarDisponibilidade, chaveMateria, recuperarMateriasCronograma, diasVisiveisCronograma } from '../src/lib/cronograma-form';
import type { Materia } from '../src/types/cronograma';

for (const [wake, sleep, days, valid] of [
  ['07:00', '23:00', [1], true], ['22:00', '23:55', [6], true],
  ['07:00', '07:00', [1], false], ['22:00', '06:00', [1], false],
  ['07:00', '08:54', [1], false], ['24:00', '23:00', [1], false],
  ['7:00', '23:00', [1], false], ['07:60', '23:00', [1], false],
  ['07:00', '23:00', [], false], ['07:00', '23:00', [7], false],
  ['07:00', '23:00', [1.5], false], ['07:00', '23:00', [0, 6], true],
] as [string, string, number[], boolean][]) {
  test(`formulário valida disponibilidade ${wake}/${sleep}/${days}`, () => {
    assert.equal(validarDisponibilidade(wake, sleep, days) === null, valid);
  });
}

const fixed = (start: string, end: string, days = [1]) => ({ nome: 'Aula', horario_inicio: start, horario_fim: end, dias_semana: days });
for (const [activities, valid] of [
  [[], true], [[fixed('08:00', '09:00')], true],
  [[fixed('09:00', '08:00')], false], [[fixed('08:00', '08:00')], false],
  [[fixed('08:00', '09:00', [])], false], [[fixed('25:00', '26:00')], false],
  [[fixed('08:00', '09:00'), fixed('09:00', '10:00')], true],
  [[fixed('08:00', '09:00'), fixed('08:30', '10:00')], false],
  [[fixed('08:00', '10:00'), fixed('08:30', '09:00')], false],
  [[fixed('08:00', '09:00'), fixed('08:30', '10:00', [2])], true],
] as [ReturnType<typeof fixed>[], boolean][]) {
  test(`formulário valida atividades ${JSON.stringify(activities)}`, () => {
    assert.equal(validarAtividades(activities) === null, valid);
  });
}

const subject = (id: string, nome = 'Matemática'): Materia => ({ id, nome, usuario_id: 'user', peso_prioridade: 10, cor: '#1E55A8' });

test('normaliza espaços e caixa para impedir matérias duplicadas', () => {
  assert.equal(chaveMateria('  MATEMÁTICA  '), chaveMateria('Matemática'));
});

test('editar reutiliza ID, cor e prioridade de matéria com caixa e espaços diferentes', () => {
  const existente = { ...subject('saved', 'Matemática'), cor: '#22c55e', peso_prioridade: 25 };
  const result = recuperarMateriasCronograma([{ materia: '  MATEMÁTICA  ', tipo: 'estudo' }], [existente]);
  assert.deepEqual(result, [existente]);
  assert.notEqual(result[0], existente, 'o formulário recebe uma cópia para não alterar os dados da página');
});

test('editar agrupa grafias equivalentes sem criar matérias duplicadas', () => {
  const result = recuperarMateriasCronograma([
    { materia: 'Matemática', tipo: 'estudo' },
    { materia: 'MATEMÁTICA', tipo: 'estudo' },
    { materia: ' matemática ', tipo: 'revisao' },
  ], [subject('saved')]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'saved');
});

test('editar recupera revisão e sessões antigas sem tipo, excluindo atividades e pausas', () => {
  const result = recuperarMateriasCronograma([
    { materia: 'História', tipo: 'revisao' }, { materia: 'Português', tipo: undefined },
    { materia: 'Biologia', tipo: null }, { materia: 'Almoço', tipo: 'atividade_fixa' },
    { materia: 'Descanso', tipo: 'pausa' }, { materia: ' ', tipo: 'estudo' },
  ], []);
  assert.deepEqual(result.map(materia => materia.nome), ['História', 'Português', 'Biologia']);
});

test('matéria antiga sem cadastro continua disponível na edição com nome limpo', () => {
  const result = recuperarMateriasCronograma([{ materia: '  Filosofia  ', tipo: 'estudo' }], [], '#5395CF');
  assert.equal(result[0].nome, 'Filosofia');
  assert.equal(result[0].cor, '#5395CF');
  assert.ok(result[0].id.startsWith('cronograma-'));
});

test('exibição inclui compromissos nos dias sem estudo, sem duplicar ou reordenar a origem', () => {
  const dias = [5, 1, 3];
  const sessoes = [{ dia_semana: 0 }, { dia_semana: 1 }, { dia_semana: 6 }, { dia_semana: 0 }];
  assert.deepEqual(diasVisiveisCronograma(dias, sessoes), [0, 1, 3, 5, 6]);
  assert.deepEqual(dias, [5, 1, 3]);
});

test('exibição descarta dias inválidos e preserva dias de estudo sem sessão', () => {
  assert.deepEqual(diasVisiveisCronograma([1, 2, 3], [{ dia_semana: -1 }, { dia_semana: 7 }, { dia_semana: 1.5 }]), [1, 2, 3]);
});

for (const dias of [undefined, null, []]) {
  test(`cronograma antigo sem disponibilidade exibe a semana completa (${dias})`, () => {
    assert.deepEqual(diasVisiveisCronograma(dias, []), [0, 1, 2, 3, 4, 5, 6]);
  });
}
