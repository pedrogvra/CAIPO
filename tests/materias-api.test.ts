import test, { beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { NextRequest } from 'next/server';

// Every persistence/auth dependency is replaced before the route is loaded.
// No .env file, database connection, or HTTP request is used by this suite.
const USER_ID = '10000000-0000-4000-8000-000000000001';
const SUBJECT_ID = '20000000-0000-4000-8000-000000000001';
const FOREIGN_ID = '20000000-0000-4000-8000-000000000002';
type Row = { id: string; usuario_id: string; nome: string; peso_prioridade: number; cor: string };
type Filter = { column: string; value: unknown } | { all: Filter[] };
type Call = { operation: string; table?: string; values?: unknown; params?: Record<string, unknown>; filter?: Filter };
const fixture = (): Row => ({ id: SUBJECT_ID, usuario_id: USER_ID, nome: 'Matemática', peso_prioridade: 10, cor: '#1E55A8' });
const state = {
  configured: true,
  dbAvailable: true,
  authenticated: true,
  questionnaireComplete: true,
  rows: [] as Row[],
  calls: [] as Call[],
  error: null as Error | null,
  emptyInsert: false,
  invalidSelect: false,
};
function failIfRequested() { if (state.error) throw state.error; }
function matches(row: Row, filter: Filter): boolean {
  return 'all' in filter ? filter.all.every(part => matches(row, part)) : row[filter.column as keyof Row] === filter.value;
}
const db = {
  select: () => ({ from: () => ({ where: async (filter: Filter) => {
    state.calls.push({ operation: 'select', filter });
    failIfRequested();
    return state.rows.filter(row => matches(row, filter));
  } }) }),
  insert: () => ({ values: (values: Omit<Row, 'id'>) => ({ returning: async () => {
    state.calls.push({ operation: 'insert', values });
    failIfRequested();
    return state.emptyInsert ? [] : [{ id: SUBJECT_ID, ...values }];
  } }) }),
  update: () => ({ set: (values: Partial<Row>) => ({ where: (filter: Filter) => ({ returning: async () => {
    state.calls.push({ operation: 'update', values, filter });
    failIfRequested();
    return state.rows.filter(row => matches(row, filter)).map(row => ({ ...row, ...values }));
  } }) }) }),
  delete: () => ({ where: async (filter: Filter) => {
    state.calls.push({ operation: 'delete', filter });
    failIfRequested();
    state.rows = state.rows.filter(row => !matches(row, filter));
  } }),
};
const dependencies: Record<string, unknown> = {
  '@/db': { get db() { return state.dbAvailable ? db : null; } },
  '@/db/schema': { materias: { id: 'id', usuario_id: 'usuario_id', cor: 'cor', peso_prioridade: 'peso_prioridade' } },
  '@/lib/auth': {
    getTokenFromCookie: (cookie: string | null) => cookie?.includes('token=') ? 'test-token' : null,
    verifyToken: async () => state.authenticated ? { userId: USER_ID } : null,
  },
  '@/lib/questionario-access': { questionarioConcluido: async () => state.questionnaireComplete },
  'drizzle-orm': { eq: (column: string, value: unknown) => ({ column, value }), and: (...all: Filter[]) => ({ all }) },
  '@/lib/supabase-data': {
    getSupabaseConnectionStatus: () => ({ isConfigured: state.configured }),
    supabaseSelect: async (table: string, params: Record<string, string>) => {
      state.calls.push({ operation: 'select', table, params });
      failIfRequested();
      if (state.invalidSelect) return null;
      return state.rows.filter(row => params.usuario_id === `eq.${row.usuario_id}`);
    },
    supabaseInsert: async (table: string, values: Omit<Row, 'id'>, params: Record<string, unknown>) => {
      state.calls.push({ operation: 'insert', table, values, params });
      failIfRequested();
      return state.emptyInsert ? [] : [{ id: SUBJECT_ID, ...values }];
    },
    supabaseUpdate: async (table: string, values: Partial<Row>, params: Record<string, string>) => {
      state.calls.push({ operation: 'update', table, values, params });
      failIfRequested();
      return state.rows.filter(row => params.id === `eq.${row.id}` && params.usuario_id === `eq.${row.usuario_id}`)
        .map(row => ({ ...row, ...values }));
    },
    supabaseDelete: async (table: string, params: Record<string, string>) => {
      state.calls.push({ operation: 'delete', table, params });
      failIfRequested();
      state.rows = state.rows.filter(row => !(params.id === `eq.${row.id}` && (!params.usuario_id || params.usuario_id === `eq.${row.usuario_id}`)));
      return null;
    },
  },
};
type ModuleLoader = (request: string, parent: unknown, isMain: boolean) => unknown;
const moduleLoader = require('node:module') as { _load: ModuleLoader };
const originalLoad = moduleLoader._load;
moduleLoader._load = function (request, parent, isMain) {
  return Object.hasOwn(dependencies, request) ? dependencies[request] : originalLoad.call(this, request, parent, isMain);
};
let route: typeof import('../src/app/api/materias/route');
try { route = require('../src/app/api/materias/route'); } finally { moduleLoader._load = originalLoad; }

function request(method: string, body?: unknown, options: { cookie?: boolean; raw?: boolean } = {}) {
  return new Request('http://localhost/api/materias', {
    method,
    headers: { ...(options.cookie === false ? {} : { cookie: 'token=test-token' }), 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: options.raw ? String(body) : JSON.stringify(body) }),
  }) as NextRequest;
}
async function call(method: keyof typeof route, body?: unknown, options?: Parameters<typeof request>[2]) {
  const response = await route[method](request(method, body, options));
  return { status: response.status, body: await response.json() };
}
async function withoutExpectedErrorOutput<T>(action: () => Promise<T>) {
  const originalError = console.error;
  console.error = () => {};
  try { return await action(); } finally { console.error = originalError; }
}

describe('matérias API with isolated storage and authentication', () => {
  beforeEach(() => {
    state.configured = true;
    state.dbAvailable = true;
    state.authenticated = true;
    state.questionnaireComplete = true;
    state.rows = [fixture(), { ...fixture(), id: FOREIGN_ID, usuario_id: 'another-user', nome: 'Privada' }];
    state.calls = [];
    state.error = null;
    state.emptyInsert = false;
    state.invalidSelect = false;
  });

  for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
    test(`${method} rejects a missing session`, async () => {
      assert.equal((await call(method, undefined, { cookie: false })).status, 401);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} rejects an invalid token`, async () => {
      state.authenticated = false;
      assert.equal((await call(method)).status, 401);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} requires the questionnaire`, async () => {
      state.questionnaireComplete = false;
      const result = await call(method);
      assert.equal(result.status, 403);
      assert.equal(result.body.questionario_pendente, true);
      assert.equal(state.calls.length, 0);
    });
  }

  for (const configured of [true, false]) {
    const backend = configured ? 'Supabase' : 'Drizzle';
    test(`${backend} GET returns only the current user's subjects`, async () => {
      state.configured = configured;
      const result = await call('GET');
      assert.equal(result.status, 200);
      assert.deepEqual(result.body.materias, [fixture()]);
    });
    test(`${backend} GET reports storage errors instead of an empty list`, async () => {
      state.configured = configured;
      state.error = new Error('Simulated storage failure');
      const result = await withoutExpectedErrorOutput(() => call('GET'));
      assert.equal(result.status, 500);
      assert.equal(result.body.materias, undefined);
    });
    test(`${backend} POST trims names and applies defaults`, async () => {
      state.configured = configured;
      const result = await call('POST', { nome: '  Matemática  ', usuario_id: 'another-user' });
      assert.equal(result.status, 200);
      assert.deepEqual(result.body.materia, fixture());
      assert.deepEqual(state.calls[0].values, { usuario_id: USER_ID, nome: 'Matemática', peso_prioridade: 10, cor: '#1E55A8' });
    });
    for (const priority of [5, 10, 15, 20, 25]) {
      test(`${backend} POST accepts priority ${priority} and a valid color`, async () => {
        state.configured = configured;
        const result = await call('POST', { nome: 'Física', peso_prioridade: priority, cor: '#aBc123' });
        assert.equal(result.status, 200);
        assert.equal(result.body.materia.peso_prioridade, priority);
        assert.equal(result.body.materia.cor, '#aBc123');
      });
    }
    test(`${backend} POST reports an insert failure`, async () => {
      state.configured = configured;
      state.error = new Error('Simulated insert failure');
      const result = await withoutExpectedErrorOutput(() => call('POST', { nome: 'Matemática' }));
      assert.equal(result.status, 500);
      assert.equal(result.body.materia, undefined);
    });
    test(`${backend} POST reports a missing inserted row`, async () => {
      state.configured = configured;
      state.emptyInsert = true;
      assert.equal((await withoutExpectedErrorOutput(() => call('POST', { nome: 'Matemática' }))).status, 500);
    });
    test(`${backend} DELETE cannot remove someone else's subject`, async () => {
      state.configured = configured;
      assert.equal((await call('DELETE', { id: FOREIGN_ID })).status, 200);
      assert.equal(state.rows.length, 2);
      assert.ok(state.rows.some(row => row.id === FOREIGN_ID));
    });
    test(`${backend} DELETE removes the current user's subject`, async () => {
      state.configured = configured;
      const result = await call('DELETE', { id: SUBJECT_ID });
      assert.equal(result.status, 200);
      assert.equal(result.body.success, true);
      assert.deepEqual(state.rows.map(row => row.id), [FOREIGN_ID]);
    });
    test(`${backend} DELETE reports storage errors without false success`, async () => {
      state.configured = configured;
      state.error = new Error('Simulated delete failure');
      const result = await withoutExpectedErrorOutput(() => call('DELETE', { id: SUBJECT_ID }));
      assert.equal(result.status, 500);
      assert.equal(result.body.success, undefined);
    });
    test(`${backend} PATCH updates the current user's subject`, async () => {
      state.configured = configured;
      const result = await call('PATCH', { id: SUBJECT_ID, peso_prioridade: 25, cor: '#ABCDEF' });
      assert.equal(result.status, 200);
      assert.equal(result.body.materia.peso_prioridade, 25);
      assert.equal(result.body.materia.cor, '#ABCDEF');
    });
    test(`${backend} PATCH rejects another user's subject`, async () => {
      state.configured = configured;
      const result = await call('PATCH', { id: FOREIGN_ID, peso_prioridade: 25, cor: '#ABCDEF' });
      assert.equal(result.status, 404);
    });
    test(`${backend} PATCH reports storage failures`, async () => {
      state.configured = configured;
      state.error = new Error('Simulated update failure');
      const result = await withoutExpectedErrorOutput(() => call('PATCH', { id: SUBJECT_ID, peso_prioridade: 25, cor: '#ABCDEF' }));
      assert.equal(result.status, 500);
    });
  }

  const invalidSubjects: unknown[] = [null, [], {}, 'Matemática', 10, { nome: '' }, { nome: '   ' }, { nome: 12 },
    { nome: 'x'.repeat(121) }, ...[null, 0, -5, 30, 1.5, '10', true].map(peso_prioridade => ({ nome: 'Matemática', peso_prioridade })),
    ...[null, '', '#FFF', '#GGGGGG', '#1234567', 'red', 123].map(cor => ({ nome: 'Matemática', cor }))];
  for (const [index, body] of invalidSubjects.entries()) {
    test(`POST rejects invalid subject payload ${index + 1}`, async () => {
      assert.equal((await call('POST', body)).status, 400);
      assert.equal(state.calls.length, 0);
    });
  }
  for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
    test(`${method} rejects malformed JSON as a request error`, async () => {
      assert.equal((await call(method, '{bad json', { raw: true })).status, 400);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} reports unavailable storage`, async () => {
      state.configured = false;
      state.dbAvailable = false;
      const body = method === 'POST' ? { nome: 'Matemática' } : { id: SUBJECT_ID, cor: '#123456', peso_prioridade: 10 };
      assert.equal((await call(method, body)).status, 500);
      assert.equal(state.calls.length, 0);
    });
  }
  for (const method of ['PATCH', 'DELETE'] as const) {
    for (const id of [undefined, null, '', 'eq.anything', 123]) {
      test(`${method} rejects invalid subject id ${String(id)}`, async () => {
        assert.equal((await call(method, { id, cor: '#123456', peso_prioridade: 10 })).status, 400);
        assert.equal(state.calls.length, 0);
      });
    }
  }
  test('GET reports unavailable storage', async () => {
    state.configured = false;
    state.dbAvailable = false;
    const result = await call('GET');
    assert.equal(result.status, 500);
    assert.equal(result.body.materias, undefined);
  });
  test('GET rejects a malformed storage response instead of showing no subjects', async () => {
    state.invalidSelect = true;
    assert.equal((await withoutExpectedErrorOutput(() => call('GET'))).status, 500);
  });
});
