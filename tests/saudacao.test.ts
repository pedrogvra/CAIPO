import test from 'node:test';
import assert from 'node:assert/strict';
import { saudacaoPorNome } from '../src/lib/saudacao';

test('saudação acompanha a terminação do primeiro nome', () => {
  assert.equal(saudacaoPorNome('João'), 'Seja bem-vindo,');
  assert.equal(saudacaoPorNome('Maria'), 'Seja bem-vinda,');
  assert.equal(saudacaoPorNome(' Alex '), 'Seja bem-vindo,');
});
