import test from 'node:test';
import assert from 'node:assert/strict';
import { DIAS_SEMANA, mensagemDeDescanso, milissegundosAteProximoDia, resumoDoDia } from '../src/lib/cronograma-dia';

const sessao = (dia_semana: number, horario_inicio = '09:00', tipo: string | null | undefined = 'estudo') => ({
  dia_semana, horario_inicio, tipo, materia: `Matéria ${dia_semana}`,
});

for (let dia = 0; dia < 7; dia++) {
  test(`resumo exibe somente ${DIAS_SEMANA[dia]}, mesmo se houver sessões nos outros dias`, () => {
    const data = new Date(2026, 9, 25 + dia, 12);
    const sessoes = Array.from({ length: 7 }, (_, outroDia) => sessao(outroDia));
    const resumo = resumoDoDia(sessoes, data);
    assert.equal(resumo.diaSemana, dia);
    assert.deepEqual(resumo.sessoes, [sessoes[dia]]);
    assert.equal(resumo.temEstudo, true);
  });
}

test('ordena os horários de hoje e preserva a ordem e os objetos da origem', () => {
  const origem = Object.freeze([Object.freeze(sessao(2, '14:00')), Object.freeze(sessao(1, '07:00')), Object.freeze(sessao(2, '08:00'))]);
  const resumo = resumoDoDia(origem, new Date(2026, 9, 27, 12));
  assert.deepEqual(resumo.sessoes.map(item => item.horario_inicio), ['08:00', '14:00']);
  assert.deepEqual(origem.map(item => item.horario_inicio), ['14:00', '07:00', '08:00']);
  assert.equal(resumo.sessoes[0], origem[2]);
});

for (const tipo of ['estudo', 'revisao', null, undefined]) {
  test(`considera sessão ${String(tipo)} como matéria, incluindo cronogramas antigos`, () => {
    const item = { dia_semana: 2, horario_inicio: '09:00', tipo };
    assert.equal(resumoDoDia([item], new Date(2026, 9, 27)).temEstudo, true);
  });
}

test('dia sem matérias mantém compromissos visíveis e recebe mensagem de descanso', () => {
  const sessoes = [sessao(2, '12:00', 'atividade_fixa'), sessao(2, '10:00', 'pausa'), sessao(3, '09:00')];
  const resumo = resumoDoDia(sessoes, new Date(2026, 9, 27));
  assert.equal(resumo.temEstudo, false);
  assert.deepEqual(resumo.sessoes.map(item => item.tipo), ['pausa', 'atividade_fixa']);
  assert.ok(resumo.mensagemDescanso.length > 10);
});

test('dia não escolhido para nenhuma matéria recebe lista vazia e descanso', () => {
  const resumo = resumoDoDia([sessao(1), sessao(3)], new Date(2026, 9, 27));
  assert.deepEqual(resumo.sessoes, []);
  assert.equal(resumo.temEstudo, false);
  assert.equal(resumo.mensagemDescanso, mensagemDeDescanso(new Date(2026, 9, 27, 23, 59)));
});

test('mensagem permanece durante todo o dia, inclusive após recarregar', () => {
  assert.equal(mensagemDeDescanso(new Date(2026, 9, 27)), mensagemDeDescanso(new Date(2026, 9, 27, 23, 59, 59, 999)));
  assert.equal(mensagemDeDescanso(new Date(2026, 9, 27, 12)), mensagemDeDescanso(new Date(2026, 9, 27, 12)));
});

test('oito mensagens se alternam por data e não ficam presas ao dia da semana', () => {
  const mensagens = Array.from({ length: 8 }, (_, indice) => mensagemDeDescanso(new Date(2026, 9, 25 + indice)));
  assert.equal(new Set(mensagens).size, 8);
  assert.notEqual(mensagemDeDescanso(new Date(2026, 9, 25)), mensagemDeDescanso(new Date(2026, 10, 1)));
  assert.equal(mensagemDeDescanso(new Date(2026, 9, 25)), mensagemDeDescanso(new Date(2026, 10, 2)));
});

for (const [antes, depois] of [
  [new Date(2026, 9, 31, 23, 59, 59, 999), new Date(2026, 10, 1)],
  [new Date(2026, 11, 31, 23, 59, 59, 999), new Date(2027, 0, 1)],
  [new Date(2028, 1, 28, 23, 59, 59, 999), new Date(2028, 1, 29)],
  [new Date(2028, 1, 29, 23, 59, 59, 999), new Date(2028, 2, 1)],
  [new Date(2100, 1, 28, 23, 59, 59, 999), new Date(2100, 2, 1)],
]) {
  test(`virada ${antes.toDateString()} → ${depois.toDateString()} troca a mensagem na meia-noite local`, () => {
    assert.notEqual(mensagemDeDescanso(antes), mensagemDeDescanso(depois));
    assert.equal(milissegundosAteProximoDia(antes), 1);
  });
}

test('calcula próximo dia local sem alterar a data recebida', () => {
  const data = new Date(2026, 9, 27, 15, 30);
  const timestamp = data.getTime();
  assert.equal(milissegundosAteProximoDia(data), 8.5 * 60 * 60 * 1000);
  assert.equal(data.getTime(), timestamp);
  assert.equal(milissegundosAteProximoDia(new Date(2026, 9, 27)), 24 * 60 * 60 * 1000);
});

test('resumo muda de segunda para terça na virada local', () => {
  const sessoes = [sessao(1), sessao(2)];
  assert.equal(resumoDoDia(sessoes, new Date(2026, 9, 26, 23, 59, 59, 999)).sessoes[0].dia_semana, 1);
  assert.equal(resumoDoDia(sessoes, new Date(2026, 9, 27)).sessoes[0].dia_semana, 2);
});

test('usa o calendário local quando o dia em UTC é diferente', () => {
  const timezoneAnterior = process.env.TZ;
  try {
    process.env.TZ = 'America/Sao_Paulo';
    const noite = new Date('2026-10-27T01:00:00Z');
    assert.equal(noite.getDay(), 1);
    assert.equal(resumoDoDia([sessao(1), sessao(2)], noite).diaSemana, 1);
    assert.equal(mensagemDeDescanso(noite), mensagemDeDescanso(new Date(2026, 9, 26)));
    assert.equal(milissegundosAteProximoDia(noite), 2 * 60 * 60 * 1000);

    process.env.TZ = 'Asia/Tokyo';
    const manha = new Date('2026-10-26T23:30:00Z');
    assert.equal(manha.getDay(), 2);
    assert.equal(resumoDoDia([sessao(1), sessao(2)], manha).diaSemana, 2);
    assert.equal(mensagemDeDescanso(manha), mensagemDeDescanso(new Date(2026, 9, 27)));
  } finally {
    if (timezoneAnterior === undefined) delete process.env.TZ;
    else process.env.TZ = timezoneAnterior;
  }
});

test('agendamento da meia-noite respeita dias de 23 e 25 horas', () => {
  const timezoneAnterior = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    assert.equal(milissegundosAteProximoDia(new Date(2026, 2, 8)), 23 * 60 * 60 * 1000);
    assert.equal(milissegundosAteProximoDia(new Date(2026, 10, 1)), 25 * 60 * 60 * 1000);
  } finally {
    if (timezoneAnterior === undefined) delete process.env.TZ;
    else process.env.TZ = timezoneAnterior;
  }
});
