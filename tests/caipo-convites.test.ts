import test from 'node:test';
import assert from 'node:assert/strict';
import { atualizarDiaConvites, diasConvitesDaSemana, escolherConvite, INTERVALO_CONVITES, lerConvites, novoEstadoConvites, registrarConvite, salvarConvites, textoConvite } from '../src/lib/caipo-convites';
import type { PainelAcompanhamento, RegistroAcompanhamento, TipoAcompanhamento } from '../src/types/acompanhamento-caipo';

const USER = '10000000-0000-4000-8000-000000000001', OTHER = '10000000-0000-4000-8000-000000000002';
const DIA = diasConvitesDaSemana(USER, '2026-11-03')[0], AGORA = 1_800_000_000_000;
const somar = (data: string, dias: number) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
function painel(semanal = false, registros: TipoAcompanhamento[] = [], concluiuPomodoroHoje = true): PainelAcompanhamento {
  return { hoje: DIA, semana: '2026-11-02', concluiuPomodoroHoje, semanal: { disponivel: semanal, atrasado: false, inicio: '2026-11-02', fim: '2026-11-08' }, perguntas: { rotina: [], diario: [], semanal: [] },
    registros: Object.fromEntries(registros.map(tipo => [tipo, { tipo } as RegistroAcompanhamento])) };
}
const vazio = () => novoEstadoConvites(USER, DIA);
const memoria = () => {
  const dados = new Map<string, string>();
  return { dados, storage: { getItem: (key: string) => dados.get(key) ?? null, setItem: (key: string, value: string) => { dados.set(key, value); } } };
};

test('entrada de manhã convida rotina; fim de dia prioriza diário', () => {
  assert.equal(escolherConvite(painel(), vazio(), 'entrada', 9, AGORA), 'rotina');
  assert.equal(escolherConvite(painel(), vazio(), 'entrada', 18, AGORA), 'diario');
  assert.equal(escolherConvite(painel(), vazio(), 'entrada', 23, AGORA), 'diario');
});
test('conclusão de foco e fim do dia convidam somente feedback diário', () => {
  for (const motivo of ['foco', 'fim_dia'] as const) {
    assert.equal(escolherConvite(painel(true), vazio(), motivo, 10, AGORA), 'diario');
    assert.equal(escolherConvite(painel(true, ['diario']), vazio(), motivo, 10, AGORA), null);
  }
});
test('sem Pomodoro registrado hoje, entrada e lembretes jamais convidam para o diário', () => {
  const semFoco = painel(false, [], false);
  assert.equal(escolherConvite(semFoco, vazio(), 'entrada', 19, AGORA), 'rotina');
  assert.equal(escolherConvite(semFoco, vazio(), 'fim_dia', 19, AGORA), null);
  assert.equal(escolherConvite(semFoco, vazio(), 'foco', 19, AGORA), null);
  assert.equal(escolherConvite({ ...semFoco, concluiuPomodoroHoje: undefined }, vazio(), 'entrada', 19, AGORA), 'rotina');
});
test('fim de semana prioriza semanal pendente na entrada; concluído não volta', () => {
  assert.equal(escolherConvite(painel(true), vazio(), 'entrada', 10, AGORA), 'semanal');
  assert.equal(escolherConvite(painel(true, ['semanal']), vazio(), 'entrada', 10, AGORA), 'rotina');
  assert.equal(escolherConvite(painel(false), vazio(), 'entrada', 10, AGORA), 'rotina');
});
test('registros respondidos não são convidados novamente', () => {
  assert.equal(escolherConvite(painel(false, ['rotina']), vazio(), 'entrada', 10, AGORA), null);
  assert.equal(escolherConvite(painel(false, ['diario']), vazio(), 'entrada', 19, AGORA), 'rotina');
  assert.equal(escolherConvite(painel(true, ['rotina', 'diario', 'semanal']), vazio(), 'entrada', 19, AGORA), null);
});
test('um convite visto ou recusado não insiste no mesmo tipo no dia', () => {
  const estado = registrarConvite(vazio(), 'diario', AGORA);
  assert.equal(escolherConvite(painel(), estado, 'foco', 13, AGORA + INTERVALO_CONVITES), null);
  assert.equal(registrarConvite(estado, 'diario', AGORA + 10), estado);
});
test('intervalo de vinte minutos e máximo de dois convites por dia', () => {
  const primeiro = registrarConvite(vazio(), 'rotina', AGORA);
  for (const delta of [0, 1, 5 * 60_000, INTERVALO_CONVITES - 1]) assert.equal(escolherConvite(painel(), primeiro, 'foco', 13, AGORA + delta), null);
  assert.equal(escolherConvite(painel(), primeiro, 'foco', 13, AGORA + INTERVALO_CONVITES), 'diario');
  const segundo = registrarConvite(primeiro, 'diario', AGORA + INTERVALO_CONVITES);
  assert.equal(escolherConvite(painel(true), segundo, 'entrada', 18, AGORA + 86_400_000), null);
  assert.equal(registrarConvite(segundo, 'semanal', AGORA + 86_400_000), segundo);
});
test('painel de outro dia não gera convite com preferências antigas', () => {
  assert.equal(escolherConvite({ ...painel(), hoje: somar(DIA, 1) }, vazio(), 'entrada', 10, AGORA), null);
});
test('salva somente um pequeno registro por conta e mantém isolamento', () => {
  const { storage, dados } = memoria();
  const estado = registrarConvite(vazio(), 'rotina', AGORA);
  salvarConvites(estado, storage);
  assert.deepEqual(lerConvites(USER, DIA, storage, AGORA), estado);
  assert.deepEqual(lerConvites(OTHER, DIA, storage, AGORA), novoEstadoConvites(OTHER, DIA));
  assert.equal(dados.size, 1);
  assert.ok([...dados.values()][0].length < 300);
  for (let i = 0; i < 500; i++) salvarConvites(estado, storage);
  assert.equal(dados.size, 1);
});
test('novo dia libera convites sem perder intervalo entre dias', () => {
  const { storage } = memoria();salvarConvites(registrarConvite(vazio(), 'rotina', AGORA), storage);
  const seguinte = lerConvites(USER, somar(DIA, 1), storage, AGORA + 60_000);
  assert.deepEqual(seguinte.exibidos, []);assert.equal(seguinte.ultimoEm, AGORA);
  assert.equal(escolherConvite({ ...painel(), hoje: somar(DIA, 1) }, seguinte, 'entrada', 0, AGORA + 60_000), null);
});
test('cópia de preferências de outra conta não pode suprimir convites', () => {
  const { storage, dados } = memoria();salvarConvites(registrarConvite(vazio(), 'rotina', AGORA), storage);
  dados.set(`caipo:convites:v1:${OTHER}`, [...dados.values()][0]);
  assert.deepEqual(lerConvites(OTHER, DIA, storage, AGORA), novoEstadoConvites(OTHER, DIA));
});
for (const raw of ['{', '[]', 'null', '{}', 'x'.repeat(1201), JSON.stringify({ ...vazio(), versao: 3 }), JSON.stringify({ ...vazio(), exibidos: ['outro'] }), JSON.stringify({ ...vazio(), exibidos: ['rotina', 'rotina'] }), JSON.stringify({ ...vazio(), exibidos: ['rotina', 'diario', 'semanal'] }), JSON.stringify({ ...vazio(), ultimoEm: AGORA + 61_000 }), JSON.stringify({ ...vazio(), ultimoEm: -1 })]) {
  test('preferências inválidas são ignoradas: ' + raw.slice(0, 55), () => {
    assert.deepEqual(lerConvites(USER, DIA, { getItem: () => raw }, AGORA), vazio());
  });
}
test('navegador sem armazenamento continua utilizável', () => {
  const quebrado = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('cheio'); } };
  assert.deepEqual(lerConvites(USER, DIA, quebrado, AGORA), vazio());
  assert.doesNotThrow(() => salvarConvites(vazio(), quebrado));
  assert.deepEqual(lerConvites(USER, DIA, null, AGORA), vazio());
});
test('conta inválida não acessa armazenamento', () => {
  for (const usuarioId of ['', '../x', '__proto__', 'pessoa']) {
    const storage = { getItem: () => { throw new Error('não acessar'); }, setItem: () => { throw new Error('não acessar'); } };
    assert.deepEqual(lerConvites(usuarioId, DIA, storage, AGORA), novoEstadoConvites(usuarioId, DIA));
    assert.doesNotThrow(() => salvarConvites(novoEstadoConvites(usuarioId, DIA), storage));
  }
});
test('convite de segunda explicita semana anterior e pergunta antes de iniciar', () => {
  assert.match(textoConvite('semanal', true).titulo, /semana passada/);
  assert.match(textoConvite('semanal', true).descricao, /semana anterior/);
  assert.match(textoConvite('semanal', false).descricao, /Quer responder/);
  assert.match(textoConvite('rotina', false).descricao, /3 perguntas/);
  assert.match(textoConvite('diario', false).descricao, /5 perguntas/);
});

test('agenda tem três dias distintos e espaçados, sem mudar ao recarregar', () => {
  const primeira = diasConvitesDaSemana(USER, '2026-11-02');
  assert.equal(primeira.length, 3);assert.equal(new Set(primeira).size, 3);
  assert.deepEqual(primeira, [...primeira].sort());
  for (let i = 0; i < 7; i++) assert.deepEqual(diasConvitesDaSemana(USER, somar('2026-11-02', i)), primeira);
  for (let i = 1; i < primeira.length; i++) assert.ok(Date.parse(primeira[i]) - Date.parse(primeira[i - 1]) >= 2 * 86_400_000);
});

test('a agenda varia entre semanas e contas, em vez de repetir os mesmos dias', () => {
  const agenda = diasConvitesDaSemana(USER, '2026-11-02');
  assert.notDeepEqual(diasConvitesDaSemana(OTHER, '2026-11-02'), agenda);
  const diasDaSemana = (values: string[]) => values.map(d => new Date(`${d}T12:00:00Z`).getUTCDay()).sort();
  assert.notDeepEqual(diasDaSemana(diasConvitesDaSemana(USER, '2026-11-09')), diasDaSemana(agenda));
});

test('rotina e diário automáticos não são oferecidos nos quatro dias não selecionados', () => {
  const agenda = diasConvitesDaSemana(USER, '2026-11-02');
  let selecionados = 0, semConvite = 0;
  for (let i = 0; i < 7; i++) {
    const hoje = somar('2026-11-02', i);
    const p = { ...painel(), hoje };
    const estado = novoEstadoConvites(USER, hoje);
    if (agenda.includes(hoje)) {
      selecionados++;
      assert.equal(escolherConvite(p, estado, 'entrada', 9, AGORA), 'rotina');
      assert.equal(escolherConvite(p, estado, 'entrada', 19, AGORA), 'diario');
      assert.equal(escolherConvite(p, estado, 'foco', 9, AGORA), 'diario');
      assert.equal(escolherConvite(p, estado, 'fim_dia', 18, AGORA), 'diario');
    } else {
      semConvite++;
      for (const motivo of ['entrada', 'foco', 'fim_dia'] as const) assert.equal(escolherConvite(p, estado, motivo, 19, AGORA), null);
    }
  }
  assert.equal(selecionados, 3);assert.equal(semConvite, 4);
});

test('diário ignorado não vira cobrança de um dia antigo nem insiste no mesmo dia', () => {
  const visto = registrarConvite(vazio(), 'diario', AGORA);
  const { storage } = memoria();salvarConvites(visto, storage);
  const recarregado = lerConvites(USER, DIA, storage, AGORA + 86_400_000);
  assert.equal(escolherConvite(painel(), recarregado, 'foco', 19, AGORA + 86_400_000), null);
  const amanha = somar(DIA, 1), novo = lerConvites(USER, amanha, storage, AGORA + 86_400_000);
  assert.deepEqual(novo.exibidos, []);assert.equal(novo.dia, amanha);
  assert.equal(novo.semanal, null);
});

test('semanal ignorado ou adiado volta em outro dia, respeitando dois dias locais e reload', () => {
  const sabado = '2026-11-07', periodo = '2026-11-02';
  const estado = registrarConvite(novoEstadoConvites(USER, sabado), 'semanal', AGORA, periodo);
  assert.deepEqual(estado.semanal, { periodo, ultimoDia: sabado, proximoDia: '2026-11-09' });
  const { storage } = memoria();salvarConvites(estado, storage);
  for (const [hoje, delta] of [['2026-11-07', 0], ['2026-11-08', 1]] as const) {
    const lido = lerConvites(USER, hoje, storage, AGORA + delta * 86_400_000);
    assert.notEqual(escolherConvite({ ...painel(true), hoje, semana: periodo }, lido, 'entrada', 9, AGORA + (delta + 1) * 86_400_000), 'semanal');
  }
  const segunda = lerConvites(USER, '2026-11-09', storage, AGORA + 2 * 86_400_000);
  assert.equal(escolherConvite({ ...painel(true), hoje: '2026-11-09', semana: periodo }, segunda, 'entrada', 9, AGORA + 2 * 86_400_000), 'semanal');
});

test('novo lembrete semanal reagenda novamente e para assim que o período foi respondido', () => {
  const primeiro = registrarConvite(novoEstadoConvites(USER, '2026-11-07'), 'semanal', AGORA, '2026-11-02');
  const segunda = atualizarDiaConvites(primeiro, '2026-11-09');
  const novamente = registrarConvite(segunda, 'semanal', AGORA + 2 * 86_400_000, '2026-11-02');
  assert.equal(novamente.semanal?.proximoDia, '2026-11-11');
  const terca = atualizarDiaConvites(novamente, '2026-11-10');
  assert.notEqual(escolherConvite({ ...painel(true), hoje: '2026-11-10' }, terca, 'entrada', 9, AGORA + 3 * 86_400_000), 'semanal');
  const quarta = atualizarDiaConvites(novamente, '2026-11-11');
  assert.equal(escolherConvite({ ...painel(true), hoje: '2026-11-11' }, quarta, 'entrada', 9, AGORA + 4 * 86_400_000), 'semanal');
  assert.notEqual(escolherConvite({ ...painel(true, ['semanal']), hoje: '2026-11-11' }, quarta, 'entrada', 9, AGORA + 4 * 86_400_000), 'semanal');
});

test('semanal tem prioridade nos dias espaçados, inclusive em dia não selecionado para diário', () => {
  const agenda = diasConvitesDaSemana(USER, '2026-11-02');
  const hoje = Array.from({ length: 7 }, (_, i) => somar('2026-11-02', i)).find(d => !agenda.includes(d))!;
  assert.equal(escolherConvite({ ...painel(true), hoje }, novoEstadoConvites(USER, hoje), 'entrada', 9, AGORA), 'semanal');
});

test('virada do dia em memória preserva lembrete semanal mesmo sem localStorage', () => {
  const estado = registrarConvite(novoEstadoConvites(USER, '2026-11-07'), 'semanal', AGORA, '2026-11-02');
  const depois = atualizarDiaConvites(estado, '2026-11-08');
  assert.equal(atualizarDiaConvites(depois, '2026-11-08'), depois);
  assert.deepEqual(depois.exibidos, []);assert.equal(depois.ultimoEm, AGORA);assert.deepEqual(depois.semanal, estado.semanal);
  assert.notEqual(escolherConvite({ ...painel(true), hoje: '2026-11-08' }, depois, 'entrada', 9, AGORA + 86_400_000), 'semanal');
});

test('intervalo semanal continua valendo na troca da semana avaliada', () => {
  const sexta = registrarConvite(novoEstadoConvites(USER, '2026-11-06'), 'semanal', AGORA, '2026-10-26');
  const sabado = atualizarDiaConvites(sexta, '2026-11-07');
  assert.notEqual(escolherConvite({ ...painel(true), hoje: '2026-11-07', semana: '2026-11-02' }, sabado, 'entrada', 9, AGORA + 86_400_000), 'semanal');
  const domingo = atualizarDiaConvites(sexta, '2026-11-08');
  assert.equal(escolherConvite({ ...painel(true), hoje: '2026-11-08', semana: '2026-11-02' }, domingo, 'entrada', 9, AGORA + 2 * 86_400_000), 'semanal');
});

test('migração v1 conserva o Agora não diário e não repete convites na atualização', () => {
  const v1 = { versao: 1, usuarioId: USER, dia: DIA, exibidos: ['diario'], ultimoEm: AGORA };
  const migrado = lerConvites(USER, DIA, { getItem: () => JSON.stringify(v1) }, AGORA);
  assert.equal(migrado.versao, 2);assert.deepEqual(migrado.exibidos, ['diario']);assert.equal(migrado.semanal, null);
  assert.equal(escolherConvite(painel(), migrado, 'foco', 19, AGORA + INTERVALO_CONVITES), null);
});

test('migração v1 mantém o semanal adiado ao carregar em outro dia', () => {
  const v1 = { versao: 1, usuarioId: USER, dia: '2026-11-07', exibidos: ['semanal'], ultimoEm: AGORA };
  const migrado = lerConvites(USER, '2026-11-08', { getItem: () => JSON.stringify(v1) }, AGORA + 86_400_000);
  assert.deepEqual(migrado.exibidos, []);assert.equal(migrado.semanal?.proximoDia, '2026-11-09');
  assert.notEqual(escolherConvite({ ...painel(true), hoje: '2026-11-08' }, migrado, 'entrada', 9, AGORA + 86_400_000), 'semanal');
});

test('estado semanal não cresce ao adiar por meses e fica isolado da outra conta', () => {
  const { storage, dados } = memoria();let estado = novoEstadoConvites(USER, '2026-11-07');
  for (let i = 0; i < 200; i++) {
    estado = registrarConvite(atualizarDiaConvites(estado, somar('2026-11-07', i * 2)), 'semanal', AGORA + i * 2 * 86_400_000);
    salvarConvites(estado, storage);
  }
  assert.equal(dados.size, 1);assert.ok([...dados.values()][0].length < 500);
  assert.equal(lerConvites(OTHER, estado.dia, storage, AGORA + 400 * 86_400_000).semanal, null);
});

for (const semanal of [undefined, {}, { periodo: '2026-11-03', ultimoDia: DIA, proximoDia: somar(DIA, 2) }, { periodo: '2026-10-26', ultimoDia: DIA, proximoDia: somar(DIA, 1) }, { periodo: '2026-10-26', ultimoDia: somar(DIA, 1), proximoDia: somar(DIA, 3) }]) {
  test('preferência semanal corrompida não suprime lembretes', () => {
    const raw = JSON.stringify({ ...vazio(), semanal });
    assert.deepEqual(lerConvites(USER, DIA, { getItem: () => raw }, AGORA), vazio());
  });
}
