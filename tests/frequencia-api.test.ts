import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';
import { calcularSequencia } from '../src/lib/frequencia';

const USER = '10000000-0000-4000-8000-000000000001';
type Registro = { data: string; tempo_total: number; sessoes_concluidas: number };
const registro = (data: string): Registro => ({ data, tempo_total: 25, sessoes_concluidas: 1 });

function fixture(nome: 'frequencia' | 'ofensiva') {
  const state = { authenticated: true, fail: false, today: '2026-11-02', records: [registro('2026-11-01')],
    reads: [] as { userId: string; zone: string }[], zones: [] as string[], plans: [] as { usuario_id?: string }[] };
  const source = ts.transpileModule(readFileSync(`src/app/api/${nome}/route.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const route = {} as { GET: (req: NextRequest) => Promise<NextResponse> };
  runInNewContext(source, { exports: route, Date, Intl, RangeError, console: { error: () => {} }, require: (name: string) => {
    if (name === 'next/server') return { NextResponse };
    if (name === '@/db') return { db: null, isDatabaseConfigured: false };
    if (name === '@/db/schema' || name === 'drizzle-orm') return {};
    if (name === '@/lib/auth') return { getTokenFromCookie: (cookie: string | null) => cookie ? 'token' : null, verifyToken: async () => state.authenticated ? { userId: USER } : null };
    if (name === '@/lib/utils') return { getToday: (zone: string) => { state.zones.push(zone);return state.today; } };
    if (name === '@/lib/frequencia') return { calcularSequencia };
    if (name === '@/lib/frequencia-dados') return {
      fusoFrequencia: (header: string | null) => { const zone = header || 'America/Sao_Paulo';new Intl.DateTimeFormat('en', { timeZone: zone });return zone; },
      carregarDiasEstudo: async (userId: string, zone: string) => { state.reads.push({ userId, zone });if (state.fail) throw new Error('storage unavailable');return state.records; },
    };
    if (name === '@/lib/supabase-data') return { getSupabaseConnectionStatus: () => ({ isConfigured: true }), supabaseSelect: async (table: string, params: { usuario_id?: string }) => { assert.equal(table, 'cronogramas');state.plans.push(params);return []; } };
    throw new Error('Unexpected import: ' + name);
  } });
  const call = async (cookie = true, zone?: string) => {
    const response = await route.GET(new Request(`http://localhost/api/${nome}`, { headers: { ...(cookie ? { cookie: 'caipo_token=test' } : {}), ...(zone ? { 'x-time-zone': zone } : {}) } }) as NextRequest);
    const data = await response.json();
    const streak = nome === 'frequencia' ? data.streak : { current: data.streak_atual, best: data.maior_streak, active: data.frequencia_ativa };
    return { status: response.status, data, streak, headers: response.headers };
  };
  return { state, call };
}

for (const nome of ['frequencia', 'ofensiva'] as const) {
  test(`${nome}: foco de ontem mantém 1 dia com frequência desativada`, async () => {
    const { state, call } = fixture(nome);const r = await call();
    assert.equal(r.status, 200);assert.deepEqual(r.streak, { current: 1, best: 1, active: false });
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(state.reads, [{ userId: USER, zone: 'America/Sao_Paulo' }]);
    assert.ok(state.plans.every(p => p.usuario_id === `eq.${USER}`));
  });
  test(`${nome}: foco concluído hoje ativa e continua a sequência de ontem`, async () => {
    const { state, call } = fixture(nome);state.records.push(registro('2026-11-02'));
    assert.deepEqual((await call()).streak, { current: 2, best: 2, active: true });
  });
  test(`${nome}: lacuna de ontem quebra a sequência, mantendo o recorde`, async () => {
    const { state, call } = fixture(nome);state.records = [registro('2026-10-29'), registro('2026-10-30'), registro('2026-10-31')];
    assert.deepEqual((await call()).streak, { current: 0, best: 3, active: false });
  });
  test(`${nome}: registros futuros não contam dias nem ativação`, async () => {
    const { state, call } = fixture(nome);state.records = [registro('2026-11-03'), registro('2026-11-04')];
    assert.deepEqual((await call()).streak, { current: 0, best: 0, active: false });
  });
  test(`${nome}: registros sem estudos não criam dias de sequência`, async () => {
    const { state, call } = fixture(nome);state.records = [{ data: '2026-11-02', tempo_total: 0, sessoes_concluidas: 0 }];
    assert.deepEqual((await call()).streak, { current: 0, best: 0, active: false });
  });
  test(`${nome}: sessão concluída legada sem duração continua reconhecida no contador de dias`, async () => {
    const { state, call } = fixture(nome);state.records = [{ data: '2026-11-01', tempo_total: 0, sessoes_concluidas: 1 }];
    assert.deepEqual((await call()).streak, { current: 1, best: 1, active: false });
  });
  test(`${nome}: o fuso do navegador determina a referência e a agregação`, async () => {
    const { state, call } = fixture(nome);state.today = '2026-11-01';
    assert.deepEqual((await call(true, 'Pacific/Honolulu')).streak, { current: 1, best: 1, active: true });
    assert.deepEqual(state.reads, [{ userId: USER, zone: 'Pacific/Honolulu' }]);assert.deepEqual(state.zones, ['Pacific/Honolulu']);
  });
  test(`${nome}: autenticação é exigida antes de consultar qualquer histórico`, async () => {
    const { state, call } = fixture(nome);assert.equal((await call(false)).status, 401);
    state.authenticated = false;assert.equal((await call()).status, 401);
    assert.equal(state.reads.length, 0);assert.equal(state.plans.length, 0);
  });
  test(`${nome}: fuso inválido é recusado antes da leitura`, async () => {
    const { state, call } = fixture(nome);assert.equal((await call(true, 'inventado')).status, 400);assert.equal(state.reads.length, 0);
  });
  test(`${nome}: falha de armazenamento não é mostrada como sequência zero válida`, async () => {
    const { state, call } = fixture(nome);state.fail = true;const r = await call();
    assert.equal(r.status, 500);assert.ok(r.data.error);assert.equal(r.data.streak, undefined);assert.equal(r.data.streak_atual, undefined);
  });
}

test('dashboard e Frequência devolvem o mesmo contador e ativação para o mesmo histórico', async () => {
  const historico = ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'].map(registro);
  const f = fixture('frequencia'), o = fixture('ofensiva');f.state.records = historico;o.state.records = historico;
  assert.deepEqual((await f.call()).streak, (await o.call()).streak);
});
