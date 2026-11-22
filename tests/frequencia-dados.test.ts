import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const USER = '10000000-0000-4000-8000-000000000001';
type Registro = { data: string | null; tempo_total?: number | null; sessoes_concluidas?: number | null };
type Sessao = { created_at: string | null; duracao_real?: number | null; duracao_planejada: number };
const source = ts.transpileModule(readFileSync('src/lib/frequencia-dados.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function fixture() {
  const state = { configured: true, rpcAvailable: true, agregados: [{ data: '2026-11-01', tempo_total: 25, sessoes_concluidas: 1 }] as Registro[],
    sessoes: [] as Sessao[], historico: [] as Registro[], calls: [] as { table: string; params: Record<string, unknown> }[] };
  const api = {} as { carregarDiasEstudo: (usuarioId: string, fuso: string) => Promise<Registro[]>; fusoFrequencia: (header: string | null) => string };
  runInNewContext(source, { exports: api, Date, Intl, process: { env: { CAIPO_TIMEZONE: 'America/Sao_Paulo' } }, require: (name: string) => {
    if (name === '@/db') return { db: null, isDatabaseConfigured: false };
    if (name === '@/db/schema') return {};
    if (name === 'drizzle-orm') return {};
    if (name === '@/lib/supabase-data') return {
      getSupabaseConnectionStatus: () => ({ isConfigured: state.configured }),
      supabaseRpc: async (table: string, params: Record<string, unknown>) => { state.calls.push({ table, params });if (!state.rpcAvailable) throw new Error('not installed');return state.agregados; },
      supabaseSelect: async (table: string, params: Record<string, unknown>) => { state.calls.push({ table, params });if (table === 'pomodoro_sessoes') return state.sessoes;if (table === 'historico_diario') return state.historico;throw new Error('Unexpected table'); },
    };
    throw new Error('Unexpected import: ' + name);
  } });
  const load = async (zone = 'America/Sao_Paulo') => JSON.parse(JSON.stringify(await api.carregarDiasEstudo(USER, zone))) as Registro[];
  return { state, api, load };
}

test('leitura diária usa somente a conta autenticada e o fuso informado no RPC', async () => {
  const { state, load } = fixture();
  assert.deepEqual(await load(), [{ data: '2026-11-01', tempo_total: 25, sessoes_concluidas: 1 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls)), [{ table: 'caipo_frequencia_sessoes_diarias', params: { p_usuario_id: USER, p_time_zone: 'America/Sao_Paulo' } }]);
});

test('datas nulas de agregação não são dias de estudo', async () => {
  const { state, load } = fixture();state.agregados.push({ data: null, tempo_total: 30 });
  assert.equal((await load()).length, 1);
});

for (const created_at of ['2026-11-02T01:30:00Z', '2026-11-02T01:30:00', '2026-11-02T01:30:00+00:00']) {
  test(`fallback respeita dia de São Paulo para foco concluído às ${created_at}`, async () => {
    const { state, load } = fixture();state.rpcAvailable = false;
    state.sessoes = [{ created_at, duracao_real: 25, duracao_planejada: 25 }];
    assert.deepEqual(await load(), [{ data: '2026-11-01', tempo_total: 25, sessoes_concluidas: 1 }]);
    const read = state.calls.find(c => c.table === 'pomodoro_sessoes')!;
    assert.equal(read.params.usuario_id, `eq.${USER}`);assert.equal(read.params.status, 'eq.concluida');
    assert.ok(state.calls.every(c => !['ofensiva', 'historico_diario'].includes(c.table)));
  });
}

test('mesmo instante pertence ao dia seguinte em UTC, sem conversão pelo fuso do servidor', async () => {
  const { state, load } = fixture();state.rpcAvailable = false;
  state.sessoes = [{ created_at: '2026-11-02T01:30:00', duracao_real: 25, duracao_planejada: 25 }];
  assert.deepEqual(await load('UTC'), [{ data: '2026-11-02', tempo_total: 25, sessoes_concluidas: 1 }]);
});

test('fallback soma focos concluídos do mesmo dia sem duplicar histórico legado', async () => {
  const { state, load } = fixture();state.rpcAvailable = false;
  state.sessoes = [
    { created_at: '2026-11-01T14:00:00Z', duracao_real: 20, duracao_planejada: 25 },
    { created_at: '2026-11-01T16:00:00Z', duracao_real: null, duracao_planejada: 30 },
    { created_at: 'data inválida', duracao_real: 100, duracao_planejada: 100 },
    { created_at: null, duracao_real: 100, duracao_planejada: 100 },
  ];
  state.historico = [{ data: '2026-11-01', tempo_total: 999, sessoes_concluidas: 999 }];
  assert.deepEqual(await load(), [{ data: '2026-11-01', tempo_total: 50, sessoes_concluidas: 2 }]);
  assert.ok(state.calls.every(c => c.table !== 'historico_diario'));
});

for (const rpcAvailable of [true, false]) {
  test(`sem focos recupera histórico legado apenas da mesma conta (RPC ${rpcAvailable})`, async () => {
    const { state, load } = fixture();state.rpcAvailable = rpcAvailable;state.agregados = [];
    state.historico = [{ data: '2026-11-01', tempo_total: 40, sessoes_concluidas: 2 }];
    assert.deepEqual(await load(), state.historico);
    const history = state.calls.find(c => c.table === 'historico_diario')!;
    assert.equal(history.params.usuario_id, `eq.${USER}`);
  });
}

test('banco indisponível não devolve histórico vazio como se fosse uma leitura válida', async () => {
  const { state, load } = fixture();state.configured = false;
  await assert.rejects(load(), /Banco não configurado/);assert.equal(state.calls.length, 0);
});

test('fuso usa preferência explícita ou configuração e rejeita nomes inválidos', () => {
  const { api } = fixture();
  assert.equal(api.fusoFrequencia(null), 'America/Sao_Paulo');assert.equal(api.fusoFrequencia('UTC'), 'UTC');
  assert.throws(() => api.fusoFrequencia('inventado'), RangeError);
  assert.throws(() => api.fusoFrequencia('x'.repeat(101)), /inválido/);
});
