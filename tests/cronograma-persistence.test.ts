import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { gerarCronograma } from '../src/services/algoritmos/gerarCronograma';
import {
  CronogramaInputError,
  validateCronogramaInput,
} from '../src/lib/cronograma-persistence';

function validInput() {
  return {
    nome: 'Meu Cronograma',
    horario_acordar: '07:00',
    horario_dormir: '23:00',
    dias_disponiveis: [1, 2, 3, 4, 5],
    periodo_preferido: 'manha',
    tempo_max_sem_pausa: 50,
    intervalo_entre_sessoes: 15,
    varias_materias_por_dia: true,
    sessoes: [{ materia: 'Matemática', dia_semana: 1, horario_inicio: '08:00', horario_fim: '08:50', tipo: 'estudo' }],
  };
}

const subjectInput = { nome: 'Matemática', cor: '#22c55e', peso_prioridade: 25 };

test('schedule input accepts valid data, trims labels and preserves the default interval', () => {
  const input: Record<string, unknown> = validInput();
  input.nome = '  Minha semana  ';
  delete input.intervalo_entre_sessoes;
  const result = validateCronogramaInput(input);
  assert.equal(result.nome, 'Minha semana');
  assert.equal(result.intervalo_entre_sessoes, 15);
});

const badConfigurations: Array<[string, unknown]> = [
  ['null body', null], ['array body', []], ['string body', 'cronograma'],
  ['invalid wake hour', { horario_acordar: '24:00' }],
  ['invalid wake minute', { horario_acordar: '08:60' }],
  ['12-hour wake', { horario_acordar: '8:00' }],
  ['missing bedtime', { horario_dormir: undefined }],
  ['invalid bedtime', { horario_dormir: 'noite' }],
  ['equal wake and bedtime', { horario_dormir: '07:00' }],
  ['bedtime before wake', { horario_dormir: '06:00' }],
  ['no study days', { dias_disponiveis: [] }],
  ['duplicate study days', { dias_disponiveis: [1, 1] }],
  ['negative study day', { dias_disponiveis: [-1] }],
  ['study day beyond Saturday', { dias_disponiveis: [7] }],
  ['fractional study day', { dias_disponiveis: [1.5] }],
  ['string study day', { dias_disponiveis: ['1'] }],
  ['invalid preferred period', { periodo_preferido: 'madrugada' }],
  ['null preferred period', { periodo_preferido: null }],
  ['array preferred period', { periodo_preferido: ['manha'] }],
  ['nested array preferred period', { periodo_preferido: [['tarde']] }],
  ['object preferred period', { periodo_preferido: { toString: () => 'noite' } }],
  ['nonpositive study duration', { tempo_max_sem_pausa: 0 }],
  ['too small study duration', { tempo_max_sem_pausa: 24 }],
  ['too large study duration', { tempo_max_sem_pausa: 91 }],
  ['fractional study duration', { tempo_max_sem_pausa: 25.5 }],
  ['string study duration', { tempo_max_sem_pausa: '50' }],
  ['invalid break', { intervalo_entre_sessoes: 10 }],
  ['string break', { intervalo_entre_sessoes: '15' }],
  ['null break', { intervalo_entre_sessoes: null }],
  ['string subject preference', { varias_materias_por_dia: 'false' }],
  ['missing subject preference', { varias_materias_por_dia: undefined }],
  ['empty title', { nome: ' ' }], ['oversize title', { nome: 'a'.repeat(101) }],
  ['no sessions', { sessoes: [] }], ['missing sessions', { sessoes: undefined }],
  ['invalid sessions object', { sessoes: {} }],
];
for (const [label, override] of badConfigurations) {
  test(`schedule input rejects ${label}`, () => {
    const input = override !== null && typeof override === 'object' && !Array.isArray(override)
      ? { ...validInput(), ...override } : override;
    assert.throws(() => validateCronogramaInput(input), CronogramaInputError);
  });
}

const badSessions: Array<[string, Record<string, unknown>]> = [
  ['empty subject', { materia: ' ' }], ['long subject', { materia: 'a'.repeat(51) }],
  ['missing subject', { materia: undefined }], ['invalid day', { dia_semana: 8 }],
  ['unavailable study day', { dia_semana: 0 }], ['invalid start', { horario_inicio: '08:99' }],
  ['invalid end', { horario_fim: '99:00' }], ['equal times', { horario_fim: '08:00' }],
  ['backwards times', { horario_fim: '07:50' }], ['unknown type', { tipo: 'outra' }],
  ['study before wake', { horario_inicio: '06:00', horario_fim: '06:50' }],
  ['study after bedtime', { horario_inicio: '22:30', horario_fim: '23:20' }],
  ['session longer than maximum', { horario_fim: '08:51' }],
];
for (const [label, override] of badSessions) {
  test(`schedule input rejects ${label}`, () => {
    const input = validInput();
    assert.throws(() => validateCronogramaInput({
      ...input, sessoes: [{ ...input.sessoes[0], ...override }],
    }), CronogramaInputError);
  });
}

test('fixed activities may occur on unavailable study days and before waking', () => {
  const input = validInput();
  const fixed = { materia: 'Trabalho', dia_semana: 0, horario_inicio: '06:00', horario_fim: '08:00', tipo: 'atividade_fixa' };
  assert.equal(validateCronogramaInput({ ...input, sessoes: [...input.sessoes, fixed] }).sessoes.length, 2);
});

for (const type of ['estudo', 'revisao', 'pausa', 'atividade_fixa']) {
  test(`schedule input rejects overlapping ${type} sessions`, () => {
    const input = validInput();
    const overlap = { ...input.sessoes[0], horario_inicio: '08:40', horario_fim: '09:00', tipo: type };
    assert.throws(() => validateCronogramaInput({ ...input, sessoes: [...input.sessoes, overlap] }), /sobrepostos/);
  });
}

for (const interval of [5, 15]) {
  test(`schedule input enforces the ${interval}-minute pause for study and review`, () => {
    const input = validInput();
    const second = { ...input.sessoes[0], tipo: 'revisao', horario_inicio: '08:54', horario_fim: '09:19' };
    assert.throws(() => validateCronogramaInput({ ...input, intervalo_entre_sessoes: interval, sessoes: [...input.sessoes, second] }), /intervalo/);
    const allowed = interval === 5 ? '08:55' : '09:05';
    assert.equal(validateCronogramaInput({
      ...input, intervalo_entre_sessoes: interval,
      sessoes: [...input.sessoes, { ...second, horario_inicio: allowed, horario_fim: '09:30' }],
    }).sessoes.length, 2);
  });
}

test('fixed activities may touch without overlapping', () => {
  const input = validInput();
  const fixed = [
    { materia: 'Almoço', dia_semana: 1, horario_inicio: '12:00', horario_fim: '13:00', tipo: 'atividade_fixa' },
    { materia: 'Transporte', dia_semana: 1, horario_inicio: '13:00', horario_fim: '14:00', tipo: 'atividade_fixa' },
  ];
  assert.equal(validateCronogramaInput({ ...input, sessoes: [...input.sessoes, ...fixed] }).sessoes.length, 3);
});

test('schedule containing only fixed activities cannot replace the current study schedule', () => {
  const input = validInput();
  assert.throws(() => validateCronogramaInput({
    ...input, sessoes: input.sessoes.map(session => ({ ...session, tipo: 'atividade_fixa' })),
  }), /pelo menos uma sessão/);
});

type Row = Record<string, unknown> & { id: string };
interface ApiResponse { status: number; body: Record<string, unknown> }

/** Load the actual route with inert dependencies: no database or network can be reached. */
function routeFixture(options: {
  failAt?: string;
  authenticated?: boolean;
  invalidToken?: boolean;
  onboarding?: boolean;
  configured?: boolean;
  local?: boolean;
  scheduleResponse?: unknown;
  sessionsResponse?: unknown;
  rpcResponse?: unknown;
} = {}) {
  const operations: string[] = [];
  const stored = new Map<string, Row>([['old', { id: 'old', usuario_id: 'user', updated_at: '2026-01-01', nome: 'Old', dias_disponiveis: [1] }]]);
  // Keyed by the schedule of origin so the fixture can also retain archived sessions.
  const sessions = new Map<string, Record<string, unknown>[]>([['old', [{
    id: 'old-session', cronograma_id: 'old', materia: 'Old subject', dia_semana: 1,
    horario_inicio: '08:00', horario_fim: '08:50', tipo: 'estudo',
  }]]]);
  const rpcCalls: Array<{ name: string; params: Record<string, unknown> }> = [];
  const tables = {
    cronogramas: { name: 'cronogramas', id: 'id', usuario_id: 'usuario_id', updated_at: 'updated_at' },
    cronograma_sessoes: { name: 'cronograma_sessoes', cronograma_id: 'cronograma_id' },
  };
  const selectRows = (table: string, filters: Record<string, unknown>) => {
    operations.push(`select:${table}`);
    if (options.failAt === `select:${table}`) throw new Error('simulated read failure');
    if (table === 'cronograma_sessoes') {
      const planId = String(filters.cronograma_id).slice(3);
      return Object.hasOwn(options, 'sessionsResponse') ? options.sessionsResponse : (sessions.get(planId) ?? []).filter(row => row.cronograma_id === planId);
    }
    if (Object.hasOwn(options, 'scheduleResponse')) return options.scheduleResponse;
    const rows = [...stored.values()].filter(row => row.usuario_id === String(filters.usuario_id).slice(3)
      && (filters.updated_at !== 'not.is.null' || row.updated_at !== null));
    if (filters.order) rows.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return rows;
  };
  const localDb = {
    execute: async (query: { text: string; values: string[] }) => {
      operations.push('sql:substituir_com_materias');
      assert.match(query.text, /SELECT public\.caipo_substituir_cronograma_com_materias\(/);
      const [userId, settings, sessions, subjects] = query.values;
      assert.equal(userId, 'user');
      assert.equal(JSON.parse(sessions).length, 1);
      assert.deepEqual(JSON.parse(subjects), [subjectInput]);
      return { rows: [{ cronograma: { ...JSON.parse(settings), id: 'new', usuario_id: userId, updated_at: new Date().toISOString() } }] };
    },
    select: () => ({ from: (table: { name: string }) => table.name === 'cronograma_sessoes'
      ? { where: async (filter: { column: string; value: string }) => {
        assert.equal(filter.column, 'cronograma_id');
        return selectRows(table.name, { cronograma_id: `eq.${filter.value}` });
      } }
      : { where: (filters: Array<{ op: string; column: string; value: unknown }>) => {
        assert.ok(filters.some(filter => filter.op === 'eq' && filter.column === 'usuario_id' && filter.value === 'user'));
        return { orderBy: () => ({ limit: async () => selectRows(table.name, {
          usuario_id: 'eq.user', updated_at: 'not.is.null', order: 'updated_at.desc',
        }) }) };
      } },
    }),
    transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
      operations.push('transaction');
      const staged = new Map([...stored].map(([id, row]) => [id, { ...row }]));
      const stagedSessions = new Map(sessions);
      const tx = {
        execute: async (query: { text: string; values: unknown[] }) => {
          operations.push('lock:user');
          assert.match(query.text, /pg_catalog\.pg_advisory_xact_lock\(1128352078, pg_catalog\.hashtext\(\?\)\)/);
          assert.deepEqual(query.values, ['user']);
          if (options.failAt === 'lock') throw new Error('simulated locking failure');
        },
        insert: (table: { name: string }) => ({
          values: (values: Row | unknown[]) => {
            operations.push(`insert:${table.name}`);
            if (options.failAt === table.name) throw new Error('simulated transaction insert failure');
            if (table.name === 'cronograma_sessoes') {
              stagedSessions.set('new', values as Record<string, unknown>[]);
              return Promise.resolve();
            }
            const row = { ...values, id: 'new' } as Row;
            staged.set(row.id, row);
            return { returning: async () => [row] };
          },
        }),
        delete: () => ({
          where: async (filters: Array<{ op: string; column: string; value: unknown }>) => {
            operations.push('delete:old');
            assert.ok(filters.some(filter => filter.op === 'eq' && filter.column === 'usuario_id' && filter.value === 'user'));
            assert.ok(filters.some(filter => filter.op === 'ne' && filter.column === 'id' && filter.value === 'new'));
            if (options.failAt === 'delete') throw new Error('simulated delete failure');
            for (const [id, row] of staged) {
              if (id !== 'new' && row.usuario_id === 'user') {
                staged.delete(id);
                stagedSessions.set(id, (stagedSessions.get(id) ?? []).map(row => ({ ...row, cronograma_id: null })));
              }
            }
          },
        }),
      };
      try {
        const result = await callback(tx);
        stored.clear();
        for (const [id, row] of staged) stored.set(id, row);
        sessions.clear();
        for (const [id, rows] of stagedSessions) sessions.set(id, rows);
        operations.push('commit');
        return result;
      } catch (error) {
        operations.push('rollback');
        throw error;
      }
    },
  };
  const fakeDependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (body: Record<string, unknown>, init?: { status: number }) => ({ status: init?.status || 200, body }) } },
    '@/db': { db: options.local ? localDb : null, isDatabaseConfigured: Boolean(options.local) },
    '@/db/schema': tables,
    '@/lib/auth': {
      getTokenFromCookie: () => options.authenticated === false ? null : 'token',
      verifyToken: async () => options.invalidToken ? null : ({ userId: 'user' }),
    },
    '@/lib/questionario-access': { questionarioConcluido: async () => options.onboarding !== false },
    '@/lib/cronograma-persistence': { CronogramaInputError, validateCronogramaInput },
    'drizzle-orm': {
      and: (...filters: unknown[]) => filters,
      eq: (column: string, value: unknown) => ({ op: 'eq', column, value }),
      ne: (column: string, value: unknown) => ({ op: 'ne', column, value }),
      desc: (column: string) => ({ column, order: 'desc' }),
      isNotNull: (column: string) => ({ op: 'isNotNull', column }),
      sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ text: strings.join('?'), values }),
    },
    '@/lib/supabase-data': {
      getSupabaseConnectionStatus: () => ({ isConfigured: !options.local && options.configured !== false }),
      supabaseSelect: async (table: string, filters: Record<string, unknown>) => selectRows(table, filters),
      // The SQL implementation has independent database tests. This inert transaction
      // models its atomic response so route tests verify the boundary and error behavior.
      supabaseRpc: async (name: string, params: Record<string, unknown>) => {
        operations.push(`rpc:${name}`);rpcCalls.push({ name, params });
        const keys = ['p_config', 'p_sessoes', 'p_usuario_id'];
        if (name === 'caipo_substituir_cronograma_com_materias') keys.push('p_materias');
        else assert.equal(name, 'caipo_substituir_cronograma');
        assert.equal(params.p_usuario_id, 'user');
        assert.deepEqual(Object.keys(params).sort(), keys.sort());
        if (Object.hasOwn(options, 'rpcResponse')) return options.rpcResponse;
        if (options.failAt === 'rpc') throw new Error('RPC unavailable');
        const config = params.p_config as Record<string, unknown>;
        const inputs = params.p_sessoes as Record<string, unknown>[];
        assert.equal(Object.hasOwn(config, 'usuario_id'), false);
        const staged = new Map(stored), stagedSessions = new Map(sessions);
        if (options.failAt === 'cronogramas') throw new Error('simulated insert failure');
        const row = { ...config, id: 'new', usuario_id: params.p_usuario_id, updated_at: new Date().toISOString() };
        staged.set('new', row);
        if (options.failAt === 'cronograma_sessoes') throw new Error('simulated session failure');
        stagedSessions.set('new', inputs.map(row => ({ ...row, cronograma_id: 'new' })));
        if (options.failAt === 'delete') throw new Error('simulated delete failure');
        for (const [id, old] of staged) {
          if (id !== 'new' && old.usuario_id === params.p_usuario_id) {
            staged.delete(id);
            stagedSessions.set(id, (stagedSessions.get(id) ?? []).map(row => ({ ...row, cronograma_id: null })));
          }
        }
        stored.clear();for (const [id, value] of staged) stored.set(id, value);
        sessions.clear();for (const [id, value] of stagedSessions) sessions.set(id, value);
        return row;
      },
    },
  };
  const output = ts.transpileModule(readFileSync(resolve('src/app/api/cronograma/route.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports: Record<string, (request: unknown) => Promise<ApiResponse>> = {};
  runInNewContext(output, {
    exports,
    require: (name: string) => {
      if (!(name in fakeDependencies)) throw new Error(`Unexpected dependency: ${name}`);
      return fakeDependencies[name];
    },
    console: { error: () => undefined },
  });
  const request = (body: unknown) => ({ headers: { get: () => 'token=value' }, json: async () => body });
  return { POST: exports.POST, GET: exports.GET, operations, stored, sessions, rpcCalls, request };
}

test('actual POST replaces the Supabase schedule through one atomic RPC', async () => {
  const fixture = routeFixture();
  assert.equal((await fixture.POST(fixture.request(validInput()))).status, 200);
  assert.equal(fixture.stored.has('old'), false);
  assert.equal(fixture.sessions.get('old')?.[0].cronograma_id, null);
  assert.notEqual(fixture.stored.get('new')?.updated_at, null);
  assert.deepEqual(fixture.operations, ['rpc:caipo_substituir_cronograma']);
  const { sessoes, ...settings } = validateCronogramaInput(validInput());
  assert.deepEqual(JSON.parse(JSON.stringify(fixture.rpcCalls[0].params)), { p_usuario_id: 'user', p_config: settings, p_sessoes: sessoes });
});

test('actual POST publishes selected subjects with the schedule in one hosted RPC', async () => {
  const fixture = routeFixture();
  const subject = { ...subjectInput, nome: '  MATEMÁTICA  ', usuario_id: 'another-user' };
  const response = await fixture.POST(fixture.request({ ...validInput(), materias: [subject] }));
  assert.equal(response.status, 200);
  assert.deepEqual(fixture.operations, ['rpc:caipo_substituir_cronograma_com_materias']);
  assert.deepEqual(fixture.rpcCalls[0].params.p_materias, [{ ...subjectInput, nome: 'MATEMÁTICA' }]);
});

test('actual POST validates the subject selection before changing any records', async () => {
  const fixture = routeFixture();
  for (const materias of [null, [], [{ ...subjectInput, cor: 'inválida' }], [{ ...subjectInput, nome: 'Anatomia' }]]) {
    assert.equal((await fixture.POST(fixture.request({ ...validInput(), materias }))).status, 400);
  }
  assert.deepEqual(fixture.operations, []);
  assert.ok(fixture.stored.has('old'));
});

test('direct PostgreSQL uses the same subject synchronization function', async () => {
  const fixture = routeFixture({ local: true });
  const response = await fixture.POST(fixture.request({ ...validInput(), materias: [subjectInput] }));
  assert.equal(response.status, 200);
  assert.deepEqual(fixture.operations, ['sql:substituir_com_materias']);
});

for (const failure of ['rpc', 'cronogramas', 'cronograma_sessoes', 'delete']) {
  test(`actual POST preserves the existing schedule after ${failure} failure`, async () => {
    const fixture = routeFixture({ failAt: failure });
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, 500);
    assert.equal(fixture.stored.has('old'), true);
    assert.equal(fixture.sessions.get('old')?.length, 1);
    assert.equal(fixture.stored.has('new'), false);
  });
}

test('actual POST responds 400 to invalid sessions before touching storage', async () => {
  const fixture = routeFixture();
  assert.equal((await fixture.POST(fixture.request({ ...validInput(), sessoes: [] }))).status, 400);
  assert.deepEqual(fixture.operations, []);
});

test('actual POST responds 400 to malformed JSON before touching storage', async () => {
  const fixture = routeFixture();
  const request = fixture.request(null);
  request.json = async () => { throw new SyntaxError('Malformed JSON'); };
  assert.equal((await fixture.POST(request)).status, 400);
  assert.deepEqual(fixture.operations, []);
});

test('actual GET ignores unpublished schedules and returns the previous complete one', async () => {
  const fixture = routeFixture();
  fixture.stored.set('draft', { id: 'draft', usuario_id: 'user', updated_at: null });
  const result = await fixture.GET(fixture.request(null));
  assert.equal(result.status, 200);
  assert.equal((result.body.cronograma as Row).id, 'old');
});

test('actual POST refuses unauthenticated, onboarding-incomplete, and unconfigured saves', async () => {
  for (const [options, status] of [
    [{ authenticated: false }, 401], [{ onboarding: false }, 403], [{ configured: false }, 503],
  ] as const) {
    const fixture = routeFixture(options);
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, status);
    assert.deepEqual(fixture.operations, []);
  }
});

test('actual POST replaces a local schedule in one transaction', async () => {
  const fixture = routeFixture({ local: true });
  assert.equal((await fixture.POST(fixture.request(validInput()))).status, 200);
  assert.deepEqual(fixture.operations, ['transaction', 'lock:user', 'insert:cronogramas', 'insert:cronograma_sessoes', 'delete:old', 'commit']);
  assert.equal(fixture.stored.has('old'), false);
  assert.equal(fixture.stored.has('new'), true);
  assert.equal(fixture.sessions.get('new')?.length, 1);
});

for (const failAt of ['lock', 'cronogramas', 'cronograma_sessoes', 'delete']) {
  test(`actual POST rolls back local writes on ${failAt} failure`, async () => {
    const fixture = routeFixture({ local: true, failAt });
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, 500);
    assert.equal(fixture.operations.at(-1), 'rollback');
    assert.equal(fixture.stored.has('old'), true);
    assert.equal(fixture.sessions.get('old')?.length, 1);
    assert.equal(fixture.stored.has('new'), false);
  });
}

for (const local of [false, true]) {
  test(`actual POST removes previous published schedules and abandoned drafts (${local ? 'local' : 'Supabase'})`, async () => {
    const fixture = routeFixture({ local });
    fixture.stored.set('draft', { id: 'draft', usuario_id: 'user', updated_at: null });
    fixture.sessions.set('draft', [{ id: 'draft-session' }]);
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, 200);
    assert.deepEqual([...fixture.stored.keys()], ['new']);
    assert.deepEqual([...fixture.sessions.keys()], ['old', 'draft', 'new']);
    assert.equal(fixture.sessions.get('old')?.[0].cronograma_id, null);
    assert.equal(fixture.sessions.get('draft')?.[0].cronograma_id, null);
  });
}

for (const local of [false, true]) {
  test(`actual POST preserves another user's schedule (${local ? 'local' : 'Supabase'})`, async () => {
    const fixture = routeFixture({ local });
    fixture.stored.set('other-user', { id: 'other-user', usuario_id: 'someone-else', updated_at: '2026-01-01' });
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, 200);
    assert.equal(fixture.stored.has('other-user'), true);
  });
}

test('actual POST never falls back to separate writes if the atomic RPC is unavailable', async () => {
  const fixture = routeFixture({ failAt: 'rpc' });
  assert.equal((await fixture.POST(fixture.request(validInput()))).status, 500);
  assert.deepEqual(fixture.operations, ['rpc:caipo_substituir_cronograma']);
  assert.deepEqual([...fixture.stored.keys()], ['old']);
});

for (const rpcResponse of [null, undefined, [], {}, { id: 'new', usuario_id: 'someone-else' },
  { ...validInput(), id: 'new', usuario_id: 'user', updated_at: null },
  { ...validInput(), id: 'new', usuario_id: 'user', updated_at: 'invalid' },
  { ...validInput(), id: 'new', usuario_id: 'user', updated_at: '2026-10-31T12:00:00.000Z', nome: 'Wrong name' },
  { ...validInput(), id: 'new', usuario_id: 'user', updated_at: '2026-10-31T12:00:00.000Z', horario_acordar: '09:00' },
  { ...validInput(), id: 'new', usuario_id: 'user', updated_at: '2026-10-31T12:00:00.000Z', dias_disponiveis: [6] },
]) {
  test(`actual POST rejects an unconfirmed or mismatched RPC response ${JSON.stringify(rpcResponse)}`, async () => {
    const fixture = routeFixture({ rpcResponse });
    assert.equal((await fixture.POST(fixture.request(validInput()))).status, 500);
    assert.deepEqual(fixture.operations, ['rpc:caipo_substituir_cronograma']);
  });
}

test('actual POST rejects a period array before touching storage', async () => {
  const fixture = routeFixture();
  assert.equal((await fixture.POST(fixture.request({ ...validInput(), periodo_preferido: ['manha'] }))).status, 400);
  assert.deepEqual(fixture.operations, []);
});

test('actual GET reports unavailable storage instead of an absent schedule', async () => {
  const fixture = routeFixture({ configured: false });
  const result = await fixture.GET(fixture.request(null));
  assert.equal(result.status, 503);
  assert.equal(result.body.cronograma, undefined);
  assert.equal(typeof result.body.error, 'string');
  assert.deepEqual(fixture.operations, []);
});

for (const [options, status] of [
  [{ authenticated: false, configured: false }, 401],
  [{ invalidToken: true, configured: false }, 401],
  [{ onboarding: false, configured: false }, 403],
] as const) {
  test(`actual GET keeps authorization status ${status} when storage is unavailable (${JSON.stringify(options)})`, async () => {
    const fixture = routeFixture(options);
    assert.equal((await fixture.GET(fixture.request(null))).status, status);
    assert.deepEqual(fixture.operations, []);
  });
}

for (const local of [false, true]) {
  const backend = local ? 'Drizzle' : 'Supabase';
  test(`actual ${backend} GET returns the complete stored schedule`, async () => {
    const fixture = routeFixture({ local });
    const result = await fixture.GET(fixture.request(null));
    assert.equal(result.status, 200);
    const schedule = result.body.cronograma as Row;
    assert.equal(schedule.id, 'old');
    assert.deepEqual(schedule.sessoes, fixture.sessions.get('old'));
  });
  test(`actual ${backend} GET preserves an empty schedule list as true absence`, async () => {
    const fixture = routeFixture({ local, scheduleResponse: [] });
    const result = await fixture.GET(fixture.request(null));
    assert.equal(result.status, 200);
    assert.equal(result.body.cronograma, null);
    assert.deepEqual(fixture.operations, ['select:cronogramas']);
  });
  test(`actual ${backend} GET preserves an empty sessions array`, async () => {
    const fixture = routeFixture({ local, sessionsResponse: [] });
    const result = await fixture.GET(fixture.request(null));
    assert.equal(result.status, 200);
    assert.deepEqual((result.body.cronograma as Row).sessoes, []);
  });
  for (const invalidResponse of [null, undefined, {}, '[]', [null], [{}]]) {
    test(`actual ${backend} GET rejects malformed schedule response ${JSON.stringify(invalidResponse)}`, async () => {
      const fixture = routeFixture({ local, scheduleResponse: invalidResponse });
      const result = await fixture.GET(fixture.request(null));
      assert.equal(result.status, 500);
      assert.equal(result.body.cronograma, undefined);
      assert.deepEqual(fixture.operations, ['select:cronogramas']);
    });
    test(`actual ${backend} GET rejects malformed sessions response ${JSON.stringify(invalidResponse)}`, async () => {
      const fixture = routeFixture({ local, sessionsResponse: invalidResponse });
      const result = await fixture.GET(fixture.request(null));
      assert.equal(result.status, 500);
      assert.equal(result.body.cronograma, undefined);
    });
  }
  for (const override of [
    { id: '' }, { usuario_id: 'another-user' }, { nome: {} }, { dias_disponiveis: '1' },
    { dias_disponiveis: [7] }, { dias_disponiveis: [1.5] }, { dias_disponiveis: ['1'] },
  ]) {
    test(`actual ${backend} GET rejects invalid schedule fields ${JSON.stringify(override)}`, async () => {
      const fixture = routeFixture({ local });
      fixture.stored.set('old', { ...fixture.stored.get('old')!, ...override });
      // Inject the result directly to verify ownership even if a storage service returns foreign data.
      const malformed = routeFixture({ local, scheduleResponse: [...fixture.stored.values()] });
      const result = await malformed.GET(malformed.request(null));
      assert.equal(result.status, 500);
      assert.equal(result.body.cronograma, undefined);
    });
  }
  for (const override of [
    { id: '' }, { cronograma_id: 'another-schedule' }, { materia: {} }, { materia: '' },
    { dia_semana: 7 }, { dia_semana: 1.5 }, { dia_semana: '1' },
    { horario_inicio: '8:00' }, { horario_fim: '25:00' }, { horario_fim: '08:00' },
    { tipo: ['estudo'] }, { tipo: 'unknown' },
  ]) {
    test(`actual ${backend} GET rejects invalid session fields ${JSON.stringify(override)}`, async () => {
      const fixture = routeFixture({ local, sessionsResponse: [{
        id: 'old-session', cronograma_id: 'old', materia: 'Matemática', dia_semana: 1,
        horario_inicio: '08:00', horario_fim: '08:50', tipo: 'estudo', ...override,
      }] });
      const result = await fixture.GET(fixture.request(null));
      assert.equal(result.status, 500);
      assert.equal(result.body.cronograma, undefined);
    });
  }
  for (const table of ['cronogramas', 'cronograma_sessoes']) {
    test(`actual ${backend} GET reports ${table} read failures`, async () => {
      const fixture = routeFixture({ local, failAt: `select:${table}` });
      const result = await fixture.GET(fixture.request(null));
      assert.equal(result.status, 500);
      assert.equal(result.body.cronograma, undefined);
    });
  }
}

test('216 combinations generated by the scheduler are accepted by API validation', () => {
  let checked = 0;
  for (const count of [1, 4, 6]) {
    for (const periodo_preferido of ['manha', 'tarde', 'noite']) {
      for (const tempo_max_sem_pausa of [25, 50, 90]) {
        for (const intervalo_entre_sessoes of [5, 15] as const) {
          for (const varias_materias_por_dia of [true, false]) {
            for (const review of [true, false]) {
              const activities = [
                { nome: 'Almoço', dias_semana: [1, 2, 3, 4, 5], horario_inicio: '12:00', horario_fim: '13:00' },
                { nome: 'Esporte no domingo', dias_semana: [0], horario_inicio: '10:00', horario_fim: '11:00' },
              ];
              const config = {
                ...validInput(), periodo_preferido, tempo_max_sem_pausa, intervalo_entre_sessoes, varias_materias_por_dia,
                materias: Array.from({ length: count }, (_, index) => ({
                  id: String(index), usuario_id: 'user', nome: `Matéria ${index}`, peso_prioridade: 10, cor: '#1E55A8',
                })),
                atividades_fixas: activities,
                criar_dia_revisao: review,
                dia_revisao: review ? 5 : null,
              };
              const generated = gerarCronograma(config);
              const sessoes = [...generated, ...activities.flatMap(activity => activity.dias_semana.map(dia_semana => ({
                materia: activity.nome, dia_semana, horario_inicio: activity.horario_inicio, horario_fim: activity.horario_fim,
                tipo: 'atividade_fixa' as const,
              })))];
              assert.doesNotThrow(() => validateCronogramaInput({ ...config, sessoes }),
                `Rejected generated schedule: ${JSON.stringify({ count, periodo_preferido, tempo_max_sem_pausa, intervalo_entre_sessoes, varias_materias_por_dia, review })}`);
              checked += 1;
            }
          }
        }
      }
    }
  }
  assert.equal(checked, 216);
});
