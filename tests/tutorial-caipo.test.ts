import test from 'node:test';
import assert from 'node:assert/strict';
import { PASSOS_TUTORIAL, lerTutorialLocal, salvarTutorialLocal } from '../src/lib/tutorial-caipo';

const USER = '10000000-0000-4000-8000-000000000001', OTHER = '10000000-0000-4000-8000-000000000002';

test('etapas usam rostos de olhos abertos e reservam a piscadinha para o clique', () => {
  const permitidas = new Set(['acolhedor', 'curioso', 'celebrando', 'atento']);
  for (const passo of PASSOS_TUTORIAL) assert.ok(permitidas.has(passo.expressao ?? ''), passo.id);
});
function memoria() {
  const dados = new Map<string, string>();
  return { dados, storage: { getItem: (key: string) => dados.get(key) ?? null, setItem: (key: string, value: string) => { dados.set(key, value); } } };
}

test('preferência local de tutorial é separada por conta e não cresce com as reapresentações', () => {
  const { dados, storage } = memoria();
  salvarTutorialLocal(USER, { status: 'dispensado', sincronizar: true }, storage);
  assert.deepEqual(lerTutorialLocal(USER, storage), { status: 'dispensado', sincronizar: true });
  assert.equal(lerTutorialLocal(OTHER, storage), null);
  for (let n = 0; n < 500; n++) salvarTutorialLocal(USER, { status: 'concluido', sincronizar: false }, storage);
  assert.equal(dados.size, 1);assert.ok([...dados.values()][0].length < 100);
  assert.deepEqual(lerTutorialLocal(USER, storage), { status: 'concluido', sincronizar: false });
});

test('cache de saída conserva a intenção de sincronizar sem se passar por uma gravação no servidor', () => {
  const { storage } = memoria();
  salvarTutorialLocal(USER, { status: 'dispensado', sincronizar: true }, storage);
  assert.equal(lerTutorialLocal(USER, storage)?.sincronizar, true);
  salvarTutorialLocal(USER, { status: 'dispensado', sincronizar: false }, storage);
  assert.equal(lerTutorialLocal(USER, storage)?.sincronizar, false);
});

for (const raw of ['{', 'null', '[]', 'true', '"texto"', '{}', JSON.stringify({ status: 'pendente', sincronizar: false }), JSON.stringify({ status: 'outro', sincronizar: true }), JSON.stringify({ status: 'concluido', sincronizar: 'true' }), 'x'.repeat(301)]) {
  test('cache inválido não é aceito como tutorial visto: ' + raw.slice(0, 70), () => {
    assert.equal(lerTutorialLocal(USER, { getItem: () => raw }), null);
  });
}

test('cache ausente ou armazenamento bloqueado não impede entrar no aplicativo', () => {
  assert.equal(lerTutorialLocal(USER, null), null);
  assert.equal(lerTutorialLocal(USER, { getItem: () => { throw new Error('Storage blocked'); } }), null);
  assert.doesNotThrow(() => salvarTutorialLocal(USER, { status: 'concluido', sincronizar: true }, { setItem: () => { throw new Error('Quota exceeded'); } }));
  assert.doesNotThrow(() => salvarTutorialLocal(USER, { status: 'dispensado', sincronizar: true }, null));
});

test('passeio visita os recursos públicos da conta e termina em Configurações para poder rever', () => {
  const permitidas = new Set(['/dashboard', '/cronograma', '/pomodoro', '/flashcards', '/frequencia', '/configuracoes']);
  assert.ok(PASSOS_TUTORIAL.every(p => permitidas.has(p.rota)));
  assert.equal(PASSOS_TUTORIAL[0].rota, '/dashboard');assert.equal(PASSOS_TUTORIAL.at(-1)?.rota, '/configuracoes');
  for (const rota of permitidas) assert.ok(PASSOS_TUTORIAL.some(p => p.rota === rota), rota);
  assert.equal(new Set(PASSOS_TUTORIAL.map(p => p.id)).size, PASSOS_TUTORIAL.length);
});

test('demonstração cobre as quatro etapas em ordem antes de apresentar exportação e estudo', () => {
  const indices = [1, 2, 3, 4].map(etapa => PASSOS_TUTORIAL.findIndex(p => p.etapaWizard === etapa));
  assert.ok(indices.every(i => i >= 0));assert.deepEqual([...indices].sort((a, b) => a - b), indices);
  assert.ok(PASSOS_TUTORIAL.filter(p => p.etapaWizard).every(p => p.rota === '/cronograma'));
  const pdf = PASSOS_TUTORIAL.findIndex(p => p.id === 'pdf');
  assert.ok(pdf > indices[3]);assert.ok(PASSOS_TUTORIAL.findIndex(p => p.rota === '/pomodoro') > pdf);
});

test('orientação de pesos explica prioridade relativa, sem apresentar como nota ou garantia de tempo', () => {
  const pesos = PASSOS_TUTORIAL.find(p => p.id === 'pesos')!;
  assert.ok(pesos && pesos.etapaWizard === 3);assert.match(pesos.mensagem, /5.*25/);
  assert.match(pesos.mensagem, /prioridade/);assert.match(pesos.dica || '', /relativos/);
  assert.match(pesos.dica || '', /não são notas/);assert.match(pesos.dica || '', /não.*garantem/);
});

test('PDF explica que o botão depende do cronograma criado e mantém alvo alternativo sem inventar documento', () => {
  const pdf = PASSOS_TUTORIAL.find(p => p.id === 'pdf')!;
  assert.ok(pdf.alternativa);assert.match(pdf.mensagem, /Depois que você criar/);
  assert.match(pdf.mensagem, /vertical ou horizontal/);assert.match(pdf.dica || '', /não aparecer/);
});

test('passeio reserva explicações distintas para foco, pausas, ajustes e vínculo com o cronograma', () => {
  const passos = PASSOS_TUTORIAL.filter(p => p.rota === '/pomodoro');
  assert.ok(passos.length >= 5);
  const descanso = passos.find(p => p.id === 'pomodoro-descansos')!;
  assert.match(descanso.mensagem, /pausa curta/i);assert.match(descanso.mensagem, /pausa longa/i);
  assert.match(descanso.mensagem, /4 focos/);assert.match(descanso.dica || '', /5.*15/);
  const ajustes = passos.find(p => p.id === 'pomodoro-configuracoes')!;
  assert.match(ajustes.mensagem, /antes de iniciar/);assert.match(ajustes.dica || '', /cronograma/);
  const vinculo = passos.find(p => p.id === 'sessao-dia')!;
  assert.match(vinculo.mensagem, /30 minutos/);assert.match(vinculo.dica || '', /não marca.*concluída/);
});

test('flashcards explicam recordação, autopercepção e revisão de erros sem prometer resultados', () => {
  const passos = PASSOS_TUTORIAL.filter(p => p.rota === '/flashcards');
  assert.ok(passos.length >= 4);
  assert.match(passos.find(p => p.id === 'flashcards-memoria')!.mensagem, /antes de tocar.*recordação/);
  assert.match(passos.find(p => p.id === 'flashcards-metacognicao')!.mensagem, /metacognição/);
  const revisar = passos.find(p => p.id === 'flashcards-estudar')!.mensagem;
  assert.match(revisar, /Acertei ou Errei/);assert.match(revisar, /Rever cartões/);
  assert.ok(passos.every(p => !p.interativo), 'O tutorial não deve criar cartões nem iniciar uma revisão real.');
});

test('frequência explica cada acesso e passeio mantém textos curtos sem alternar abas já visitadas', () => {
  const frequencia = PASSOS_TUTORIAL.filter(p => p.rota === '/frequencia');
  for (const id of ['frequencia-sequencia', 'frequencia-estatisticas', 'frequencia-feedback', 'frequencia-acompanhamento', 'frequencia-conversa']) {
    assert.ok(frequencia.some(p => p.id === id), id);
  }
  assert.match(frequencia.find(p => p.id === 'frequencia-acompanhamento')!.mensagem, /só é aplicada se você aceitar/);
  const visitadas = new Set<string>();let anterior = '';
  for (const passo of PASSOS_TUTORIAL) {
    if (passo.rota !== anterior) { assert.ok(!visitadas.has(passo.rota), passo.rota);visitadas.add(passo.rota);anterior = passo.rota; }
    assert.ok(passo.mensagem.split(/\s+/).length <= 65, `Explicação longa: ${passo.id}`);
    assert.ok(passo.secao && passo.expressao, `Sem identificação de capítulo ou expressão: ${passo.id}`);
  }
});
