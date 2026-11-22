import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';

const USER = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
type Status = 'pendente' | 'dispensado' | 'concluido';
const source = ts.transpileModule(readFileSync('src/app/api/usuario/tutorial/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(initial: Status = 'pendente') {
  const state = {
    auth: true, onboarding: true, configured: true, status: initial, rows: undefined as unknown,
    failRead: false, failWrite: false, ignoreWrite: false, completeDuringWrite: false, readCount: 0,
    secondRows: undefined as unknown,
    calls: [] as { method: 'read' | 'write'; table: string; values?: Record<string, unknown>; params: Record<string, string | number> }[],
  };
  const route = {} as Record<'GET' | 'PATCH', (req: NextRequest) => Promise<NextResponse>>;
  runInNewContext(source, {
    exports: route, URL, JSON,
    require(name: string) {
      if (name === 'next/server') return { NextResponse };
      if (name === '@/lib/auth') return { getTokenFromCookie: (cookie: string | null) => cookie ? 'token' : null, verifyToken: async () => state.auth ? { userId: USER } : null };
      if (name === '@/lib/questionario-access') return { questionarioConcluido: async () => state.onboarding };
      if (name === '@/db') return { db: null, isDatabaseConfigured: false };
      if (name === '@/db/schema') return { usuarios: {} };
      if (name === 'drizzle-orm') return { and: () => null, eq: () => null, ne: () => null };
      if (name === '@/lib/supabase-data') return {
        getSupabaseConnectionStatus: () => ({ isConfigured: state.configured }),
        supabaseSelect: async (table: string, params: Record<string, string | number>) => {
          state.calls.push({ method: 'read', table, params });state.readCount++;
          if (state.failRead) throw new Error('Isolated read failure');
          if (state.readCount > 1 && state.secondRows !== undefined) return state.secondRows;
          return state.rows === undefined ? [{ id: USER, tutorial_status: state.status }] : state.rows;
        },
        supabaseUpdate: async (table: string, values: Record<string, unknown>, params: Record<string, string | number>) => {
          state.calls.push({ method: 'write', table, values, params });
          if (state.failWrite) throw new Error('Isolated write failure');
          if (state.completeDuringWrite) state.status = 'concluido';
          if (!state.ignoreWrite && !(params.tutorial_status === 'neq.concluido' && state.status === 'concluido')) state.status = values.tutorial_status as Status;
          return [{ id: USER, tutorial_status: state.status }];
        },
      };
      throw new Error('Unexpected tutorial API import: ' + name);
    },
  });
  async function call(method: 'GET' | 'PATCH', body: unknown = { status: 'dispensado' }, options: { cookie?: boolean; contentType?: string; origin?: string; site?: string; raw?: string; length?: string } = {}) {
    const response = await route[method](new Request('http://localhost/api/usuario/tutorial', {
      method, headers: {
        ...(options.cookie === false ? {} : { cookie: 'caipo_token=isolated-test' }),
        'content-type': options.contentType ?? 'application/json',
        ...(options.origin ? { origin: options.origin } : {}), ...(options.site ? { 'sec-fetch-site': options.site } : {}),
        ...(options.length ? { 'content-length': options.length } : {}),
      }, ...(method === 'PATCH' ? { body: options.raw ?? JSON.stringify(body) } : {}),
    }) as NextRequest);
    return { status: response.status, body: await response.json(), response };
  }
  return { state, call };
}

for (const method of ['GET', 'PATCH'] as const) test(`tutorial ${method} exige autenticação e perfil inicial antes de consultar ou alterar`, async () => {
  const { state, call } = fixture();
  assert.equal((await call(method, undefined, { cookie: false })).status, 401);
  state.auth = false;assert.equal((await call(method)).status, 401);
  state.auth = true;state.onboarding = false;assert.equal((await call(method)).status, 403);
  assert.equal(state.calls.length, 0);
});

for (const status of ['pendente', 'dispensado', 'concluido'] as const) test(`tutorial GET retorna o estado ${status} sem marcar automaticamente como visto`, async () => {
  const { state, call } = fixture(status);const r = await call('GET');
  assert.equal(r.status, 200);assert.deepEqual(r.body, { status });
  assert.equal(r.response.headers.get('cache-control'), 'no-store');
  assert.equal(state.calls.length, 1);assert.equal(state.calls[0].table, 'usuarios');assert.equal(state.calls[0].params.id, `eq.${USER}`);
  assert.ok(state.calls.every(c => c.method === 'read'));
});

for (const status of ['dispensado', 'concluido'] as const) test(`tutorial PATCH salva ${status} na própria conta e confirma com nova leitura`, async () => {
  const { state, call } = fixture();const r = await call('PATCH', { status });
  assert.equal(r.status, 200);assert.deepEqual(r.body, { status });
  assert.deepEqual(state.calls.map(c => c.method), ['read', 'write', 'read']);
  const mutation = state.calls.find(c => c.method === 'write')!;
  assert.equal(mutation.params.id, `eq.${USER}`);assert.deepEqual(JSON.parse(JSON.stringify(mutation.values)), { tutorial_status: status });
  assert.equal((await call('GET')).body.status, status);
});

test('dispensar novamente é idempotente e não cria novas gravações', async () => {
  const { state, call } = fixture('dispensado');const r = await call('PATCH', { status: 'dispensado' });
  assert.equal(r.status, 200);assert.equal(r.body.status, 'dispensado');assert.ok(state.calls.every(c => c.method === 'read'));
});

test('tutorial concluído nunca regride ao dispensar uma reapresentação', async () => {
  const { state, call } = fixture('concluido');const r = await call('PATCH', { status: 'dispensado' });
  assert.equal(r.status, 200);assert.equal(r.body.status, 'concluido');assert.ok(state.calls.every(c => c.method === 'read'));
});

test('conclusão simultânea prevalece sobre um PATCH para dispensar', async () => {
  const { state, call } = fixture();state.completeDuringWrite = true;
  const r = await call('PATCH', { status: 'dispensado' });
  assert.equal(r.status, 200);assert.equal(r.body.status, 'concluido');assert.equal(state.status, 'concluido');
  assert.equal(state.calls.find(c => c.method === 'write')!.params.tutorial_status, 'neq.concluido');
});

for (const body of [null, [], {}, { status: 'pendente' }, { status: 'outro' }, { status: true }, { status: null }, { status: 'concluido', usuario_id: OTHER }, { status: 'concluido', cronograma: {} }, { status: ['concluido'] }]) {
  test('tutorial recusa status aberto, reinício remoto ou campos extras: ' + JSON.stringify(body), async () => {
    const { state, call } = fixture();assert.equal((await call('PATCH', body)).status, 400);assert.equal(state.calls.length, 0);
  });
}

test('tutorial recusa origem externa, JSON malformado, texto e corpo excessivo antes de gravar', async () => {
  const { state, call } = fixture();
  assert.equal((await call('PATCH', undefined, { origin: 'https://external.example' })).status, 403);
  assert.equal((await call('PATCH', undefined, { site: 'cross-site' })).status, 403);
  assert.equal((await call('PATCH', undefined, { contentType: 'text/plain' })).status, 415);
  assert.equal((await call('PATCH', undefined, { raw: '{' })).status, 400);
  assert.equal((await call('PATCH', undefined, { raw: 'x'.repeat(501) })).status, 413);
  assert.equal((await call('PATCH', undefined, { length: '501' })).status, 413);
  assert.equal(state.calls.length, 0);
});

test('perfil ausente não é recriado e não recebe estado de tutorial inventado', async () => {
  const { state, call } = fixture();state.rows = [];
  assert.equal((await call('GET')).status, 404);assert.equal((await call('PATCH')).status, 404);
  assert.ok(state.calls.every(c => c.method === 'read'));
});

for (const rows of [null, {}, [null], [{}], [{ id: OTHER, tutorial_status: 'pendente' }], [{ id: USER, tutorial_status: 'inventado' }], [{ id: USER, tutorial_status: 'pendente' }, { id: USER, tutorial_status: 'concluido' }]]) {
  test('armazenamento malformado ou de outra conta falha fechado: ' + JSON.stringify(rows), async () => {
    const { state, call } = fixture();state.rows = rows;
    assert.equal((await call('GET')).status, 503);assert.equal((await call('PATCH')).status, 503);
    assert.ok(state.calls.every(c => c.method === 'read'));
  });
}

test('banco indisponível não confirma gravação nem conclusão fictícia', async () => {
  const { state, call } = fixture();state.configured = false;
  const r = await call('PATCH');assert.equal(r.status, 503);assert.equal(r.body.status, undefined);assert.equal(state.calls.length, 0);
});

for (const problem of ['failRead', 'failWrite', 'ignoreWrite'] as const) test(`falha de persistência ${problem} não retorna sucesso`, async () => {
  const { state, call } = fixture();state[problem] = true;
  const r = await call('PATCH', { status: 'concluido' });assert.equal(r.status, 503);assert.equal(r.body.status, undefined);
});

test('releitura de outra conta depois da escrita não confirma uma conclusão', async () => {
  const { state, call } = fixture();state.secondRows = [{ id: OTHER, tutorial_status: 'concluido' }];
  const r = await call('PATCH', { status: 'concluido' });assert.equal(r.status, 503);assert.equal(r.body.status, undefined);
});
