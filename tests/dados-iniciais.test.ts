import test from 'node:test';
import assert from 'node:assert/strict';
import { DESEMPENHO_ESCOLAR_OPTIONS, resumirDesempenhoEscolar } from '../src/services/caipo/dadosIniciais';
import { resumirPontosDiagnostico } from '../src/services/caipo/diagnosticoInicial';

test('resume o desempenho escolar informado no questionário', () => {
  assert.equal(resumirDesempenhoEscolar(DESEMPENHO_ESCOLAR_OPTIONS[0]), 'Desempenho bom: notas boas e poucas dificuldades.');
  assert.equal(resumirDesempenhoEscolar(DESEMPENHO_ESCOLAR_OPTIONS[1]), 'Desempenho mediano: notas na média e algumas dificuldades.');
  assert.equal(resumirDesempenhoEscolar(DESEMPENHO_ESCOLAR_OPTIONS[2]), 'Dificuldades em algumas matérias, mas costuma passar sem recuperação.');
  assert.equal(resumirDesempenhoEscolar(DESEMPENHO_ESCOLAR_OPTIONS[3]), 'Desempenho baixo: notas baixas e recuperação frequente.');
  assert.equal(
    resumirDesempenhoEscolar(DESEMPENHO_ESCOLAR_OPTIONS[1], ['Exatas', 'Natureza']),
    'Desempenho mediano: notas na média e algumas dificuldades. Priorize Exatas, Natureza.',
  );
});

test('mantém compatibilidade com respostas antigas e omite níveis desconhecidos', () => {
  assert.equal(
    resumirDesempenhoEscolar('Me considero uma aluna(o) mediana, costumava tirar notas na média, mas sempre tive dificuldades em áreas específicas.'),
    'Desempenho mediano: notas na média e algumas dificuldades.',
  );
  assert.equal(resumirDesempenhoEscolar('resposta desconhecida'), null);
  assert.equal(resumirDesempenhoEscolar(null), null);
});

test('resume pontos fortes e hábitos a desenvolver pelas respostas do diagnóstico', () => {
  const resumo = resumirPontosDiagnostico({ q1: 'Sempre', q7: 'Nunca', q8: 'Não', q10: 'Prazer em aprender' });
  assert.deepEqual(resumo.pontosFortes, ['reflete sobre como estuda']);
  assert.deepEqual(resumo.aDesenvolver, ['retomar conteúdos com revisões']);
});

test('ignora respostas que não correspondem às opções do diagnóstico', () => {
  assert.deepEqual(resumirPontosDiagnostico({ q1: 'resposta inválida' }), { pontosFortes: [], aDesenvolver: [] });
});

test('encontra variantes mesmo quando as notas das respostas ficam na faixa intermediária', () => {
  const resumo = resumirPontosDiagnostico({
    q1: 'Às vezes',
    q2: 'Mais ou menos',
    q3: 'Mais ou menos',
    q8: 'Às vezes',
  });
  assert.deepEqual(resumo.pontosFortes, ['reflete sobre como estuda']);
  assert.deepEqual(resumo.aDesenvolver, ['experimentar formas diferentes de aprender']);
});

test('não inventa pontos fortes ou fracos quando todas as respostas têm a mesma pontuação', () => {
  assert.deepEqual(resumirPontosDiagnostico({ q2: 'Não', q3: 'Não' }), { pontosFortes: [], aDesenvolver: [] });
});
