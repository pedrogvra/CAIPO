import test from 'node:test';
import assert from 'node:assert/strict';
import { lerConversa, limparConversa, salvarConversa, MAX_BYTES_CONVERSA, MAX_MENSAGENS_CONVERSA, type EstadoConversa } from '../src/lib/caipo-conversa-storage';

const USER = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const chave = (id = USER) => 'caipo:conversa:v1:' + id.toLowerCase();
function estado(extra: Partial<EstadoConversa> = {}): EstadoConversa {
  return {
    versao: 1, usuarioId: USER, data: '2026-10-31', perguntaId: 'inicio', atualizadoEm: new Date().toISOString(),
    contexto: { data: '2026-10-31', nome: 'Maria', possuiCronograma: true, materias: ['Matemática'], concluidas: [], diaDescanso: false },
    mensagens: [{ id: 'm-1', autor: 'caipo', texto: 'Como posso ajudar com seu estudo de Matemática?' }], ...extra,
  };
}
function memoria() {
  const dados = new Map<string, string>();
  const storage: Storage = {
    get length() { return dados.size; }, clear: () => { throw new Error('Não apague todas as contas'); },
    getItem: key => dados.get(key) ?? null, setItem: (key, raw) => { dados.set(key, raw); },
    removeItem: key => { dados.delete(key); }, key: index => [...dados.keys()][index] ?? null,
  };
  return { storage, dados };
}

test('conversa sobrevive à leitura seguinte sem acessar servidor', () => {
  const { storage } = memoria(), value = estado();
  assert.equal(salvarConversa(value, storage), true);
  assert.deepEqual(lerConversa(USER, storage), value);
  assert.deepEqual(lerConversa(USER, storage), value);
});

test('isola contas e só limpa a conta solicitada', () => {
  const { storage, dados } = memoria();
  salvarConversa(estado(), storage);
  salvarConversa(estado({ usuarioId: OTHER }), storage);
  assert.equal(dados.size, 2);
  assert.equal(limparConversa(USER, storage), true);
  assert.equal(lerConversa(USER, storage), null);
  assert.equal(lerConversa(OTHER, storage)?.usuarioId, OTHER);
});

test('histórico copiado de outra conta é recusado sem remover a conta original', () => {
  const { storage, dados } = memoria();
  salvarConversa(estado(), storage); dados.set(chave(OTHER), dados.get(chave())!);
  assert.equal(lerConversa(OTHER, storage), null);
  assert.ok(lerConversa(USER, storage));
  assert.equal(dados.has(chave(OTHER)), false);
});

for (const raw of ['{', 'null', '[]', '{}', '123', JSON.stringify({ ...estado(), versao: 2 }), JSON.stringify({ ...estado(), extra: true }), JSON.stringify({ ...estado(), mensagens: [{ id: 'a', autor: 'desconhecido', texto: 'Olá' }] }), JSON.stringify({ ...estado(), perguntaId: '__proto__' }), JSON.stringify({ ...estado(), data: '2026-02-30' }), JSON.stringify({ ...estado(), atualizadoEm: 'amanhã' })]) {
  test('recusa dados inválidos sem mostrar histórico: ' + raw.slice(0, 55), () => {
    const { storage, dados } = memoria(); dados.set(chave(), raw);
    assert.equal(lerConversa(USER, storage), null);
    assert.equal(dados.has(chave()), false);
  });
}

test('versões, campos e protótipos desconhecidos não são gravados', () => {
  const { storage, dados } = memoria();
  for (const value of [Object.assign(Object.create({ extra: true }), estado()), { ...estado(), extra: true }, { ...estado(), versao: 2 }, { ...estado(), contexto: { ...estado().contexto, extra: true } }, { ...estado(), mensagens: [{ id: 'm-1', autor: 'usuario', texto: '\u0000' }] }]) {
    assert.equal(salvarConversa(value as EstadoConversa, storage), false);
  }
  assert.equal(dados.size, 0);
});

test('UUID inválido não produz chave nem acessa dados de outra conta', () => {
  const { storage, dados } = memoria();
  for (const id of ['', '__proto__', '../outra-conta', 'pessoa', '000']) {
    assert.equal(salvarConversa(estado({ usuarioId: id }), storage), false);
    assert.equal(lerConversa(id, storage), null);
    assert.equal(limparConversa(id, storage), false);
  }
  assert.equal(dados.size, 0);
});

test('limita o histórico, preserva a última pergunta e não começa por uma resposta solta', () => {
  const { storage } = memoria();
  const mensagens: EstadoConversa['mensagens'] = Array.from({ length: 401 }, (_, index) => ({ id: `m-${index}`, autor: index % 2 === 0 ? 'caipo' : 'usuario', texto: `Mensagem ${index}` }));
  assert.equal(salvarConversa(estado({ mensagens }), storage), true);
  const restored = lerConversa(USER, storage)!;
  assert.ok(restored.mensagens.length <= MAX_MENSAGENS_CONVERSA);
  assert.equal(restored.mensagens[0].autor, 'caipo');
  assert.equal(restored.mensagens.at(-1)?.id, 'm-400');
  assert.equal(mensagens.length, 401);
});

test('limita bytes reais de UTF-8 para também proteger mensagens com emojis', () => {
  const { storage, dados } = memoria();
  const mensagens: EstadoConversa['mensagens'] = Array.from({ length: 160 }, (_, index) => ({ id: `m-${index}`, autor: 'caipo', texto: '😀'.repeat(700) }));
  assert.equal(salvarConversa(estado({ mensagens }), storage), true);
  assert.ok(new TextEncoder().encode(dados.get(chave())!).byteLength <= MAX_BYTES_CONVERSA);
  assert.ok(lerConversa(USER, storage)!.mensagens.length < 160);
});

test('recusa textos gigantes, identificadores repetidos e contexto malformado', () => {
  const { storage, dados } = memoria();
  const original = estado();
  for (const value of [estado({ mensagens: [{ id: 'm-1', autor: 'caipo', texto: 'x'.repeat(1501) }] }), estado({ mensagens: [original.mensagens[0], original.mensagens[0]] }), estado({ contexto: { ...original.contexto, data: '2026-10-30' } }), estado({ contexto: { ...original.contexto, materias: Array(81).fill('Matemática') } })]) {
    assert.equal(salvarConversa(value, storage), false);
  }
  dados.set(chave(), 'x'.repeat(MAX_BYTES_CONVERSA + 1)); assert.equal(lerConversa(USER, storage), null);
});

test('validade de trinta dias e datas futuras são verificadas na leitura', () => {
  const { storage, dados } = memoria();
  for (const offset of [-31 * 86400000, 86400000]) {
    dados.set(chave(), JSON.stringify(estado({ atualizadoEm: new Date(Date.now() + offset).toISOString() })));
    assert.equal(lerConversa(USER, storage), null);
  }
  assert.equal(salvarConversa(estado({ atualizadoEm: new Date(Date.now() - 29 * 86400000).toISOString() }), storage), true);
  assert.ok(lerConversa(USER, storage));
});

test('armazenamento bloqueado ou cheio falha sem quebrar a conversa', () => {
  const { storage } = memoria();
  const bloqueado: Storage = { ...storage, getItem: () => { throw new Error('Bloqueado'); }, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => { throw new Error('Bloqueado'); } };
  assert.equal(salvarConversa(estado(), bloqueado), false);
  assert.equal(lerConversa(USER, bloqueado), null);
  assert.equal(limparConversa(USER, bloqueado), false);
});

test('não exige window no servidor e trata localStorage indisponível', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    Reflect.deleteProperty(globalThis, 'window');
    assert.equal(salvarConversa(estado()), false); assert.equal(lerConversa(USER), null); assert.equal(limparConversa(USER), false);
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { get localStorage() { throw new Error('Negado'); } } });
    assert.equal(salvarConversa(estado()), false); assert.equal(lerConversa(USER), null); assert.equal(limparConversa(USER), false);
    const { storage } = memoria(); Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
    assert.equal(salvarConversa(estado()), true); assert.ok(lerConversa(USER)); assert.equal(limparConversa(USER), true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original); else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('horários individuais são preservados e horários inválidos são recusados',()=>{
  const {storage}=memoria();
  const value=estado();value.mensagens[0].criadoEm=new Date().toISOString();
  assert.equal(salvarConversa(value,storage),true);assert.deepEqual(lerConversa(USER,storage),value);
  for(const criadoEm of ['amanhã','2026-02-30','']){
    assert.equal(salvarConversa(estado({mensagens:[{...value.mensagens[0],criadoEm}]}),storage),false);
  }
});

test('histórico da versão anterior é reduzido sem apagar as mensagens recentes',()=>{
  const {storage,dados}=memoria();
  const mensagens:EstadoConversa['mensagens']=Array.from({length:160},(_,i)=>({id:`antiga-${i}`,autor:'caipo',texto:`Mensagem ${i}`}));
  dados.set(chave(),JSON.stringify(estado({mensagens})));
  const restaurado=lerConversa(USER,storage)!;
  assert.equal(restaurado.mensagens.length,80);assert.equal(restaurado.mensagens[0].id,'antiga-80');
  assert.equal(restaurado.mensagens.at(-1)!.id,'antiga-159');
  assert.equal(JSON.parse(dados.get(chave())!).mensagens.length,80);
});
