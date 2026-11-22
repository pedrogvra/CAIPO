import test from 'node:test';
import assert from 'node:assert/strict';
import { consumirConfirmacaoPendente, guardarConfirmacaoPendente, type ConfirmacaoPendente } from '../src/lib/notificacoes';

const CHAVE = 'caipo_confirmacao_pendente';

function navegador(action: (storage: Map<string, string>) => void, overrides: Partial<Storage> = {}) {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
    ...overrides,
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage: storage } });
  try { action(values); } finally {
    if (anterior) Object.defineProperty(globalThis, 'window', anterior);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('confirmação de exclusão atravessa uma navegação e só é consumida uma vez', () => navegador(values => {
  guardarConfirmacaoPendente('conta-excluida');
  const saved = JSON.parse(values.get(CHAVE)!);
  assert.deepEqual(Object.keys(saved).sort(), ['criadoEm', 'evento']);
  assert.equal(saved.evento, 'conta-excluida');
  assert.equal(consumirConfirmacaoPendente(), 'Conta excluída com sucesso!');
  assert.equal(values.has(CHAVE), false);
  assert.equal(consumirConfirmacaoPendente(), null);
}));

for (const raw of ['{', 'null', '[]', '"texto"', '123', '{}', JSON.stringify({ evento: 'outro', criadoEm: Date.now() }), JSON.stringify({ evento: '__proto__', criadoEm: Date.now() }), JSON.stringify({ evento: 'conta-excluida', criadoEm: 'agora' }), JSON.stringify({ evento: 'conta-excluida', criadoEm: Date.now(), mensagem: 'Texto injetado' })]) {
  test(`descarta confirmação inválida sem a exibir (${raw})`, () => navegador(values => {
    values.set(CHAVE, raw);
    assert.equal(consumirConfirmacaoPendente(), null);
    assert.equal(values.has(CHAVE), false);
  }));
}

for (const idade of [60_000, 60_001, 24 * 60 * 60 * 1000, -60_000]) {
  test(`não reapresenta confirmação fora da validade (${idade}ms)`, () => navegador(values => {
    values.set(CHAVE, JSON.stringify({ evento: 'conta-excluida', criadoEm: Date.now() - idade }));
    assert.equal(consumirConfirmacaoPendente(), null);
    assert.equal(values.has(CHAVE), false);
  }));
}

test('confirmação recente continua disponível', () => navegador(values => {
  values.set(CHAVE, JSON.stringify({ evento: 'conta-excluida', criadoEm: Date.now() - 30_000 }));
  assert.equal(consumirConfirmacaoPendente(), 'Conta excluída com sucesso!');
}));

test('eventos fora da lista permitida nunca são persistidos', () => navegador(values => {
  guardarConfirmacaoPendente('outro' as ConfirmacaoPendente);
  assert.equal(values.size, 0);
}));

test('armazenamento bloqueado não impede concluir a ação', () => navegador(() => {
  assert.doesNotThrow(() => guardarConfirmacaoPendente('conta-excluida'));
  assert.equal(consumirConfirmacaoPendente(), null);
}, {
  setItem: () => { throw new Error('Bloqueado'); },
  getItem: () => { throw new Error('Bloqueado'); },
}));

test('não mostra confirmação se não conseguir removê-la antes', () => navegador(values => {
  values.set(CHAVE, JSON.stringify({ evento: 'conta-excluida', criadoEm: Date.now() }));
  assert.equal(consumirConfirmacaoPendente(), null);
}, { removeItem: () => { throw new Error('Bloqueado'); } }));

test('não acessa o navegador durante renderização no servidor', () => {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'window');
  try {
    assert.doesNotThrow(() => guardarConfirmacaoPendente('conta-excluida'));
    assert.equal(consumirConfirmacaoPendente(), null);
  } finally {
    if (anterior) Object.defineProperty(globalThis, 'window', anterior);
  }
});

test('o acesso ao sessionStorage também pode ser bloqueado pelo navegador', () => {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    get sessionStorage() { throw new Error('Bloqueado'); },
  } });
  try {
    assert.doesNotThrow(() => guardarConfirmacaoPendente('conta-excluida'));
    assert.equal(consumirConfirmacaoPendente(), null);
  } finally {
    if (anterior) Object.defineProperty(globalThis, 'window', anterior);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
