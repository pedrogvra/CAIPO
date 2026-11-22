import test from 'node:test';
import assert from 'node:assert/strict';
import type { Flashcard } from '../src/types/flashcard';
import { embaralharCartoes, iniciarEstudo, reduzirEstudo, resultadoEstudo, type FlashcardStudyState } from '../src/lib/flashcard-study';

const cartao = (id: string): Flashcard => ({
  id, pergunta: `Pergunta ${id}?`, resposta: `Resposta ${id}.`, materia: 'Matemática',
  created_at: '2026-10-27T12:00:00Z', updated_at: '2026-10-27T12:00:00Z',
});
const exemplo = () => [cartao('a'), cartao('b'), cartao('c')];

function avaliar(state: FlashcardStudyState, acertou: boolean) {
  const atual = state.cartoes[state.indice];
  const action = { id: atual.id, indice: state.indice };
  const revelado = reduzirEstudo(state, { tipo: 'virar', ...action });
  return reduzirEstudo(revelado, { tipo: 'avaliar', ...action, acertou });
}

test('início conserva a ordem escolhida e começa com a pergunta sem pontuação', () => {
  const inicial = iniciarEstudo(exemplo(), false, () => { throw new Error('Não deve embaralhar'); });
  assert.deepEqual(inicial.cartoes.map(item => item.id), ['a', 'b', 'c']);
  assert.equal(inicial.indice, 0);
  assert.equal(inicial.revelado, false);
  assert.deepEqual(inicial.avaliacoes, []);
});

test('rodada captura cópias para alterações na biblioteca não mudarem perguntas e respostas estudadas', () => {
  const origem = exemplo();
  const state = iniciarEstudo(origem);
  origem[0].pergunta = 'Pergunta editada';
  origem[0].resposta = 'Resposta editada';
  origem.reverse();
  assert.equal(state.cartoes[0].pergunta, 'Pergunta a?');
  assert.equal(state.cartoes[0].resposta, 'Resposta a.');
  assert.equal(state.cartoes[0].id, 'a');
});

test('revelar e voltar à pergunta não registra avaliação', () => {
  const initial = iniciarEstudo(exemplo());
  const action = { tipo: 'virar' as const, id: 'a', indice: 0 };
  const answer = reduzirEstudo(initial, action);
  assert.equal(answer.revelado, true);
  const question = reduzirEstudo(answer, action);
  assert.equal(question.revelado, false);
  assert.equal(question.indice, 0);
  assert.equal(question.avaliacoes.length, 0);
  assert.equal(initial.revelado, false);
});

for (const acertou of [true, false]) {
  test(`avaliação ${acertou} exige revelar a resposta antes`, () => {
    const state = iniciarEstudo(exemplo());
    const ignored = reduzirEstudo(state, { tipo: 'avaliar', id: 'a', indice: 0, acertou });
    assert.equal(ignored, state);
    assert.equal(ignored.avaliacoes.length, 0);
  });
}

test('voltar à pergunta depois de revelá-la bloqueia avaliar novamente', () => {
  let state = iniciarEstudo(exemplo());
  state = reduzirEstudo(state, { tipo: 'virar', id: 'a', indice: 0 });
  state = reduzirEstudo(state, { tipo: 'virar', id: 'a', indice: 0 });
  assert.equal(reduzirEstudo(state, { tipo: 'avaliar', id: 'a', indice: 0, acertou: true }), state);
});

for (const acertou of [true, false]) {
  test(`avaliação ${acertou} avança uma posição e esconde a resposta seguinte`, () => {
    const state = avaliar(iniciarEstudo(exemplo()), acertou);
    assert.equal(state.indice, 1);
    assert.equal(state.revelado, false);
    assert.equal(state.cartoes[state.indice].id, 'b');
    assert.equal(state.avaliacoes.length, 1);
    assert.equal(state.avaliacoes[0].cartao.id, 'a');
    assert.equal(state.avaliacoes[0].acertou, acertou);
  });
}

test('clique duplo antigo não responde o cartão seguinte nem muda a avaliação anterior', () => {
  const done = avaliar(iniciarEstudo(exemplo()), true);
  const doubleClick = reduzirEstudo(done, { tipo: 'avaliar', id: 'a', indice: 0, acertou: false });
  assert.equal(doubleClick, done);
  assert.equal(doubleClick.indice, 1);
  assert.equal(doubleClick.avaliacoes[0].acertou, true);
});

test('índice também impede eventos antigos quando IDs estiverem repetidos na origem', () => {
  const state = avaliar(iniciarEstudo([cartao('a'), cartao('a')]), true);
  const revealed = reduzirEstudo(state, { tipo: 'virar', id: 'a', indice: 1 });
  assert.equal(reduzirEstudo(revealed, { tipo: 'avaliar', id: 'a', indice: 0, acertou: false }), revealed);
});

for (const tipo of ['virar', 'avaliar'] as const) {
  test(`${tipo} ignora IDs ou posições que não representam o cartão atual`, () => {
    const state = reduzirEstudo(iniciarEstudo(exemplo()), { tipo: 'virar', id: 'a', indice: 0 });
    for (const action of [
      { tipo, id: 'outro', indice: 0, acertou: true },
      { tipo, id: 'a', indice: 1, acertou: true },
      { tipo, id: 'a', indice: -1, acertou: true },
    ]) assert.equal(reduzirEstudo(state, action), state);
  });
}

test('máquina de revisão aceita estados congelados sem alterar as etapas anteriores', () => {
  const origem = exemplo().map(item => Object.freeze(item));
  const initial = iniciarEstudo(Object.freeze(origem));
  Object.freeze(initial.cartoes);
  Object.freeze(initial.avaliacoes);
  Object.freeze(initial);
  const finished = avaliar(initial, false);
  assert.equal(initial.indice, 0);
  assert.equal(initial.revelado, false);
  assert.equal(initial.avaliacoes.length, 0);
  assert.equal(finished.avaliacoes.length, 1);
});

for (const [grades, percentage, correct, wrong] of [
  [[true], 100, 1, 0], [[false], 0, 0, 1],
  [[true, false], 50, 1, 1], [[true, true, false], 67, 2, 1],
  [[false, false, true], 33, 1, 2], [[true, true, true], 100, 3, 0],
  [[false, false, false], 0, 0, 3],
] as [boolean[], number, number, number][]) {
  test(`resultado ${grades.join(',')} calcula pontuação, acertos e erros`, () => {
    let state = iniciarEstudo(grades.map((_, index) => cartao(String(index))));
    for (const grade of grades) state = avaliar(state, grade);
    const resultado = resultadoEstudo(state);
    assert.equal(resultado.total, grades.length);
    assert.equal(resultado.respondidos, grades.length);
    assert.equal(resultado.acertos, correct);
    assert.equal(resultado.erros, wrong);
    assert.equal(resultado.pontuacao, percentage);
    assert.equal(resultado.concluido, true);
    assert.deepEqual(resultado.errados.map(item => item.id), grades.flatMap((grade, index) => grade ? [] : [String(index)]));
  });
}

test('resultado de rodada parcial não considera os cartões ainda não respondidos como erros', () => {
  const state = avaliar(iniciarEstudo(exemplo()), false);
  const result = resultadoEstudo(state);
  assert.equal(result.respondidos, 1);
  assert.equal(result.erros, 1);
  assert.equal(result.acertos, 0);
  assert.equal(result.concluido, false);
  assert.deepEqual(result.errados.map(item => item.id), ['a']);
});

test('nenhum cartão produz valores finitos e não aceita viradas ou avaliações', () => {
  const state = iniciarEstudo([]);
  const result = resultadoEstudo(state);
  assert.equal(result.total, 0);
  assert.equal(result.pontuacao, 0);
  assert.equal(Number.isFinite(result.pontuacao), true);
  assert.deepEqual(result.errados, []);
  assert.equal(reduzirEstudo(state, { tipo: 'virar', id: 'a', indice: 0 }), state);
  assert.equal(reduzirEstudo(state, { tipo: 'avaliar', id: 'a', indice: 0, acertou: true }), state);
});

test('rodada concluída não aceita cliques extras', () => {
  const state = avaliar(iniciarEstudo([cartao('a')]), true);
  assert.equal(reduzirEstudo(state, { tipo: 'virar', id: 'a', indice: 0 }), state);
  assert.equal(reduzirEstudo(state, { tipo: 'avaliar', id: 'a', indice: 1, acertou: false }), state);
});

test('revisar erros inicia apenas os cartões errados e zera a pontuação', () => {
  let state = iniciarEstudo(exemplo());
  state = avaliar(state, false);
  state = avaliar(state, true);
  state = avaliar(state, false);
  const result = resultadoEstudo(state);
  const retry = reduzirEstudo(state, { tipo: 'reiniciar', cartoes: result.errados });
  assert.deepEqual(retry.cartoes.map(item => item.id), ['a', 'c']);
  assert.equal(retry.revelado, false);
  assert.equal(retry.indice, 0);
  assert.deepEqual(retry.avaliacoes, []);
  assert.equal(resultadoEstudo(retry).total, 2);
  assert.equal(resultadoEstudo(retry).acertos, 0);
  assert.equal(resultadoEstudo(state).respondidos, 3);
});

test('resultado entrega cópias das respostas erradas sem permitir modificar o histórico', () => {
  const state = avaliar(iniciarEstudo([cartao('a')]), false);
  const result = resultadoEstudo(state);
  result.errados[0].resposta = 'Outra resposta';
  assert.equal(state.cartoes[0].resposta, 'Resposta a.');
  assert.equal(state.avaliacoes[0].cartao.resposta, 'Resposta a.');
});

test('embaralhamento mantém todos os cartões, não altera a origem e usa Fisher–Yates', () => {
  const origem = Object.freeze(['a', 'b', 'c', 'd']);
  let chamadas = 0;
  const shuffled = embaralharCartoes(origem, () => { chamadas++; return 0; });
  assert.deepEqual(origem, ['a', 'b', 'c', 'd']);
  assert.deepEqual(shuffled, ['b', 'c', 'd', 'a']);
  assert.equal(chamadas, 3);
  assert.deepEqual([...shuffled].sort(), [...origem]);
});

for (const random of [0, 0.2, 0.5, 0.99, 1, -1, NaN, Infinity]) {
  test(`embaralhar mantém uma permutação sem posições vazias com fonte ${random}`, () => {
    const state = iniciarEstudo(exemplo(), true, () => random);
    assert.deepEqual(state.cartoes.map(item => item.id).sort(), ['a', 'b', 'c']);
    assert.equal(state.cartoes.every(Boolean), true);
    assert.equal(state.avaliacoes.length, 0);
    assert.equal(state.revelado, false);
  });
}

test('embaralhar vazio ou cartão único não chama a fonte aleatória', () => {
  const fail = () => { throw new Error('Não deve sortear'); };
  assert.deepEqual(embaralharCartoes([], fail), []);
  assert.deepEqual(embaralharCartoes(['a'], fail), ['a']);
});
