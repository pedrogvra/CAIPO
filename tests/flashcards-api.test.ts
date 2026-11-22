import test, { beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';
import * as validation from '../src/lib/flashcards-validation';

const USER = '10000000-0000-4000-8000-000000000001';
const OTHER = '10000000-0000-4000-8000-000000000002';
const CARD = '20000000-0000-4000-8000-000000000001';
const FOREIGN = '20000000-0000-4000-8000-000000000002';
const CREATED = '2026-10-27T12:00:00.000Z';
const input = { pergunta: 'Qual é a capital do Brasil?', resposta: 'Brasília', materia: 'Geografia' };
const fixture = (id = CARD, usuario_id = USER) => ({ id, usuario_id, ...input, created_at: CREATED, updated_at: CREATED });
type Row = ReturnType<typeof fixture>;
type Call = { table: string; method: string; params: URLSearchParams; headers: Record<string, string>; body?: Record<string, unknown>; cache?: RequestCache; timeout: boolean };
type Reply = { status?: number; body?: unknown; raw?: string };
const state = {
  authenticated: true, userId: USER, profile: [{ id: USER }] as unknown,
  rows: [] as Row[], availability: [] as unknown, calls: [] as Call[], replies: {} as Record<string, Reply>, fail: false, failCursor: false, serverRowsLimit: 500, nextCard: 1000, reverseBatch: false, logs: [] as string[],
};
const env: Record<string, string | undefined> = {};

const fakeFetch = async (target: string, init: RequestInit) => {
  const url = new URL(target);
  const table = url.pathname.split('/').at(-1)!;
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
  state.calls.push({ table, method, params: url.searchParams, headers: init.headers as Record<string, string>, body, cache: init.cache, timeout: Boolean(init.signal) });
  if (state.fail) throw new Error('Sensitive upstream detail server-only-key');
  if (state.failCursor && url.searchParams.has('id') && method === 'GET') return Response.json({}, { status: 500 });
  const reply = state.replies[`${table}:${method}`];
  if (reply) {
    if (reply.raw !== undefined) return new Response(reply.raw, { status: reply.status ?? 200 });
    return Response.json(reply.body, { status: reply.status ?? 200 });
  }
  if (table === 'usuarios') return Response.json(state.profile);
  if (table === 'flashcards_criacao') return Response.json(state.availability);
  if (table !== 'flashcards') throw new Error(`Unexpected table ${table}`);
  const selected = state.rows.filter(row => {
    if (url.searchParams.get('usuario_id') !== `eq.${row.usuario_id}`) return false;
    const idFilter = url.searchParams.get('id');
    return !idFilter || (idFilter.startsWith('gt.') ? row.id > idFilter.slice(3) : idFilter === `eq.${row.id}`);
  });
  if (method === 'GET') return Response.json(selected.sort((a, b) => a.id.localeCompare(b.id)).slice(0, Math.min(Number(url.searchParams.get('limit')), state.serverRowsLimit)));
  if (method === 'POST') {
    const inputs = Array.isArray(body) ? body : [body];
    if (inputs.some(item => state.rows.filter(row => row.usuario_id === item.usuario_id).length
      + inputs.filter(input => input.usuario_id === item.usuario_id).length > validation.FLASHCARDS_PER_ACCOUNT)) {
      return Response.json({ code: 'P0001', message: 'FLASHCARD_LIMIT_REACHED' }, { status: 400 });
    }
    const rows = inputs.map(item => ({ ...fixture(`30000000-0000-4000-8000-${String(++state.nextCard).padStart(12, '0')}`), ...item }) as Row);
    state.rows.push(...rows);
    return Response.json(state.reverseBatch ? [...rows].reverse() : rows, { status: 201 });
  }
  if (method === 'PATCH') {
    for (const row of selected) Object.assign(row, body);
    return Response.json(selected);
  }
  if (method === 'DELETE') {
    state.rows = state.rows.filter(row => !selected.includes(row));
    return Response.json(selected.map(row => ({ id: row.id, usuario_id: row.usuario_id })));
  }
  throw new Error(`Unexpected method ${method}`);
};

function load(file: string, dependencies: Record<string, unknown>) {
  const exports: Record<string, unknown> = {};
  const output = ts.transpileModule(readFileSync(resolve(file), 'utf8'), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  runInNewContext(output, {
    exports, require: (name: string) => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
      return dependencies[name];
    }, process: { env }, URL, URLSearchParams, AbortSignal, fetch: fakeFetch,
    console: { error: (...parts: unknown[]) => { state.logs.push(parts.join(' ')); } },
  });
  return exports;
}
const storage = load('src/lib/flashcards-storage.ts', {});
const route = load('src/app/api/flashcards/route.ts', {
  'next/server': { NextResponse }, '@/lib/flashcards-storage': storage, '@/lib/flashcards-validation': validation,
  '@/lib/auth': {
    getTokenFromCookie: (cookie: string | null) => cookie?.includes('caipo_token=test-token') ? 'test-token' : null,
    verifyToken: async () => state.authenticated ? { userId: state.userId } : null,
  },
}) as Record<'GET' | 'POST' | 'PATCH' | 'DELETE', (req: NextRequest) => Promise<NextResponse>>;

async function call(method: keyof typeof route, body?: unknown, options: { cookie?: boolean; origin?: string; fetchSite?: string; contentType?: string; raw?: boolean } = {}) {
  const req = new Request('http://localhost/api/flashcards', {
    method, headers: {
      ...(options.cookie === false ? {} : { cookie: 'caipo_token=test-token' }),
      'Content-Type': options.contentType ?? 'application/json',
      ...(options.origin === undefined ? {} : { Origin: options.origin }),
      ...(options.fetchSite === undefined ? {} : { 'Sec-Fetch-Site': options.fetchSite }),
    },
    ...(method === 'GET' ? {} : { body: options.raw ? String(body) : JSON.stringify(body) }),
  }) as NextRequest;
  const response = await route[method](req);
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control'), retryAfter: response.headers.get('retry-after') };
}
const writeCalls = () => state.calls.filter(item => item.method !== 'GET');

describe('flashcards API isolated from all real accounts and databases', () => {
  beforeEach(() => {
    state.authenticated = true; state.userId = USER; state.profile = [{ id: USER }];
    state.availability = [];
    state.rows = [fixture(), fixture(FOREIGN, OTHER)]; state.calls = []; state.replies = {}; state.fail = false; state.failCursor = false; state.serverRowsLimit = 500; state.nextCard = 1000; state.reverseBatch = false; state.logs = [];
    for (const key of Object.keys(env)) delete env[key];
    env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.example.test/'; env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-key';
  });

  for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
    test(`${method} requires a valid session before any database request`, async () => {
      assert.equal((await call(method, input, { cookie: false })).status, 401);
      assert.equal(state.calls.length, 0);
      state.authenticated = false;
      assert.equal((await call(method, input)).status, 401);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} rejects invalid signed user IDs`, async () => {
      state.userId = 'malformed';
      assert.equal((await call(method, input)).status, 401);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} does not use a public API key as server authorization`, async () => {
      delete env.SUPABASE_SERVICE_ROLE_KEY;
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'public';
      assert.equal((await call(method, input)).status, 503);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} rejects an account whose profile was deleted`, async () => {
      state.profile = [];
      assert.equal((await call(method, input)).status, 401);
      assert.equal(state.calls.length, 1);
      assert.equal(writeCalls().length, 0);
    });
    test(`${method} rejects malformed or foreign profile responses`, async () => {
      state.profile = [{ id: OTHER }];
      assert.equal((await call(method, input)).status, 502);
      assert.equal(writeCalls().length, 0);
    });
    test(`${method} reports network failures without exposing credentials`, async () => {
      state.fail = true;
      const result = await call(method, input);
      assert.equal(result.status, 502);
      assert.doesNotMatch(JSON.stringify(result.body) + state.logs.join(' '), /server-only-key|Sensitive upstream/);
      assert.equal(writeCalls().length, 0);
    });
  }

  test('GET returns only owned cards, hides ownership and disables caching', async () => {
    const result = await call('GET');
    assert.equal(result.status, 200);
    assert.equal(result.cache, 'no-store');
    assert.equal(result.body.flashcards.length, 1);
    assert.equal(result.body.limite, 50);
    assert.equal(result.body.flashcards[0].id, CARD);
    assert.equal('usuario_id' in result.body.flashcards[0], false);
    assert.ok(state.calls.every(item => item.cache === 'no-store' && item.timeout));
    assert.ok(state.calls.every(item => item.headers.apikey === 'server-only-key'));
    assert.ok(state.calls.filter(item => item.table === 'flashcards').every(item => item.params.get('usuario_id') === `eq.${USER}`));
  });
  test('GET reads more than 1000 cards with a stable cursor and sorts newest first', async () => {
    state.rows = Array.from({ length: 1001 }, (_, index) => fixture(`20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`));
    state.rows[0].created_at = '2026-10-28T00:00:00.000Z';
    const result = await call('GET');
    assert.equal(result.body.flashcards.length, 1001);
    assert.equal(result.body.flashcards[0].id, CARD);
    const pages = state.calls.filter(item => item.table === 'flashcards');
    assert.equal(pages.length, 4);
    assert.equal(pages[1].params.get('id'), 'gt.20000000-0000-4000-8000-000000000500');
    assert.equal(pages[2].params.get('id'), 'gt.20000000-0000-4000-8000-000000001000');
  });
  test('GET does not return a partial library after a later page fails', async () => {
    state.failCursor = true;
    const result = await call('GET');
    assert.equal(result.status, 502);
    assert.equal(result.body.flashcards, undefined);
  });
  test('GET keeps reading when the configured Data API row cap is smaller than the requested page', async () => {
    state.serverRowsLimit = 2;
    state.rows = Array.from({ length: 7 }, (_, index) => fixture(`20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`));
    const result = await call('GET');
    assert.equal(result.status, 200);
    assert.equal(result.body.flashcards.length, 7);
    assert.equal(new Set(result.body.flashcards.map((card: Row) => card.id)).size, 7);
    assert.equal(state.calls.filter(item => item.table === 'flashcards').length, 5);
  });
  test('GET rejects a repeated cursor from another page instead of looping or returning a partial library', async () => {
    state.replies['flashcards:GET'] = { body: [fixture()] };
    const result = await call('GET');
    assert.equal(result.status, 502);
    assert.equal(result.body.flashcards, undefined);
    assert.equal(state.calls.filter(item => item.table === 'flashcards').length, 2);
  });
  for (const malformed of [null, {}, 'text', [fixture(FOREIGN, OTHER)], [{ ...fixture(), resposta: null }], [fixture(), fixture()]]) {
    test(`GET rejects invalid rows or ownership: ${JSON.stringify(malformed).slice(0, 70)}`, async () => {
      state.replies['flashcards:GET'] = { body: malformed };
      const result = await call('GET');
      assert.equal(result.status, 502);
      assert.equal(result.body.flashcards, undefined);
    });
  }
  test('GET includes a server-based cooldown and preserves older long cards', async () => {
    state.rows = [{ ...fixture(), pergunta: 'p'.repeat(500), resposta: 'r'.repeat(2000) }];
    state.availability = [{ usuario_id: USER, proxima_criacao_em: new Date(Date.now() + 30000).toISOString() }];
    const result = await call('GET');
    assert.equal(result.status, 200);
    assert.ok(result.body.aguardeSegundos >= 29 && result.body.aguardeSegundos <= 30);
    assert.equal(result.body.flashcards[0].resposta.length, 2000);
    const availability = state.calls.find(item => item.table === 'flashcards_criacao')!;
    assert.equal(availability.params.get('usuario_id'), `eq.${USER}`);
  });
  for (const availability of [null, {}, [{ usuario_id: OTHER, proxima_criacao_em: CREATED }], [{ usuario_id: USER, proxima_criacao_em: 'invalid' }]]) {
    test(`GET fails closed for invalid availability ${JSON.stringify(availability)}`, async () => {
      state.availability = availability;
      assert.equal((await call('GET')).status, 502);
    });
  }
  test('cooldown errors return 429, Retry-After and no partial result', async () => {
    state.replies['flashcards:POST'] = { status: 400, body: { code: 'P0001', message: 'FLASHCARD_COOLDOWN', details: '37' } };
    const result = await call('POST', { flashcards: [input, input] });
    assert.equal(result.status, 429);
    assert.equal(result.retryAfter, '37');
    assert.equal(result.body.aguardeSegundos, 37);
    assert.equal(result.body.flashcards, undefined);
    assert.doesNotMatch(JSON.stringify(result.body), /P0001|FLASHCARD_COOLDOWN/);
  });
  test('cooldown metadata is bounded and cannot expose database details', async () => {
    state.replies['flashcards:POST'] = { status: 400, body: { code: 'P0001', message: 'FLASHCARD_COOLDOWN', details: 'secret-key' } };
    const result = await call('POST', input);
    assert.equal(result.status, 429); assert.equal(result.body.aguardeSegundos, 60);
    assert.doesNotMatch(JSON.stringify(result.body), /secret-key/);
  });
  test('database batch protection becomes a clear validation error', async () => {
    state.replies['flashcards:POST'] = { status: 400, body: { code: 'P0001', message: 'FLASHCARD_BATCH_LIMIT_REACHED' } };
    const result = await call('POST', input);
    assert.equal(result.status, 400); assert.match(result.body.error, /10 flashcards/);
  });
  test('successful creation starts a one-minute interval, while edits remain immediate', async () => {
    const result = await call('POST', { flashcards: [input] });
    assert.equal(result.status, 201); assert.equal(result.body.aguardeSegundos, 60);
    assert.equal((await call('PATCH', { id: CARD, ...input })).status, 200);
  });
  test('GET returns an empty list only for a valid empty database response', async () => {
    state.rows = [];
    const result = await call('GET');
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.flashcards, []);
  });
  test('server credentials accept the private legacy variable and trim whitespace', async () => {
    env.SUPABASE_SERVICE_ROLE_KEY = '   '; env.SUPABASE_SERVICE_ROLE = '  private-legacy  ';
    assert.equal((await call('GET')).status, 200);
    assert.equal(state.calls[0].headers.apikey, 'private-legacy');
  });

  for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
    for (const options of [{ origin: 'https://attacker.test' }, { origin: 'null' }, { fetchSite: 'cross-site' }]) {
      test(`${method} rejects cross-origin mutations ${JSON.stringify(options)}`, async () => {
        assert.equal((await call(method, input, options)).status, 403);
        assert.equal(state.calls.length, 0);
      });
    }
    test(`${method} requires JSON before reading user data`, async () => {
      assert.equal((await call(method, input, { contentType: 'text/plain' })).status, 415);
      assert.equal(state.calls.length, 0);
    });
    test(`${method} rejects invalid JSON without writing`, async () => {
      assert.equal((await call(method, '{', { raw: true })).status, 400);
      assert.equal(writeCalls().length, 0);
    });
  }

  test('POST trims content, preserves meaningful newlines and assigns ownership from the session', async () => {
    const result = await call('POST', { pergunta: '  Linha 1\nLinha 2  ', resposta: '  Resposta\ncompleta  ', materia: '  História  ' }, { origin: 'http://localhost', contentType: 'application/json; charset=utf-8' });
    assert.equal(result.status, 201);
    assert.equal(result.body.flashcard.pergunta, 'Linha 1\nLinha 2');
    assert.equal(result.body.flashcard.resposta, 'Resposta\ncompleta');
    assert.equal(result.body.flashcard.materia, 'História');
    assert.equal(writeCalls()[0].body?.usuario_id, USER);
    assert.equal(writeCalls()[0].headers.Prefer, 'return=representation');
    assert.equal('usuario_id' in result.body.flashcard, false);
  });
  test('POST accepts an empty subject and exact content limits', async () => {
    const result = await call('POST', { pergunta: 'p'.repeat(200), resposta: 'r'.repeat(600), materia: '' });
    assert.equal(result.status, 201);
    assert.equal(result.body.flashcard.materia, '');
  });
  test('POST batch validates and writes all cards through one atomic INSERT, assigning the signed owner', async () => {
    const batch = [input, { pergunta: '  Quanto é 2 + 2?  ', resposta: '  4  ', materia: '  Matemática  ' }];
    const result = await call('POST', { flashcards: batch });
    assert.equal(result.status, 201);
    assert.equal(result.body.flashcards.length, 2);
    assert.equal(result.body.flashcard, undefined);
    assert.equal(result.body.flashcards[1].pergunta, 'Quanto é 2 + 2?');
    assert.equal(result.body.flashcards[1].resposta, '4');
    assert.equal(result.body.flashcards[1].materia, 'Matemática');
    assert.ok(result.body.flashcards.every((row: Record<string, unknown>) => !('usuario_id' in row)));
    const writes = writeCalls();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].method, 'POST');
    assert.ok(Array.isArray(writes[0].body));
    assert.ok(writes[0].body.every(row => row.usuario_id === USER));
  });
  test('POST accepts the maximum batch of 10 cards in one database statement', async () => {
    const result = await call('POST', { flashcards: Array.from({ length: 10 }, (_, index) => ({ ...input, pergunta: `Pergunta ${index}` })) });
    assert.equal(result.status, 201);
    assert.equal(result.body.flashcards.length, 10);
    assert.equal(new Set(result.body.flashcards.map((row: Row) => row.id)).size, 10);
    assert.equal(writeCalls().length, 1);
  });
  test('POST batch accepts confirmed cards in another return order and repeated content with distinct IDs', async () => {
    state.reverseBatch = true;
    const result = await call('POST', { flashcards: [input, input, { ...input, pergunta: 'Outra pergunta' }] });
    assert.equal(result.status, 201);
    assert.equal(result.body.flashcards.length, 3);
    assert.equal(new Set(result.body.flashcards.map((row: Row) => row.id)).size, 3);
  });
  for (const invalid of [
    { flashcards: [] }, { flashcards: null }, { flashcards: input },
    { flashcards: Array.from({ length: 11 }, () => input) },
    { flashcards: [input, { ...input, pergunta: '   ' }] },
    { flashcards: [input, { ...input, usuario_id: OTHER }] },
    { flashcards: [input], usuario_id: OTHER },
    { flashcards: [input], pergunta: 'extra' },
  ]) {
    test(`POST batch rejects the entire invalid request without writing ${JSON.stringify(invalid).slice(0, 80)}`, async () => {
      const before = JSON.stringify(state.rows);
      assert.equal((await call('POST', invalid)).status, 400);
      assert.equal(writeCalls().length, 0);
      assert.equal(JSON.stringify(state.rows), before);
    });
  }
  for (const malformed of [
    null, {}, [], [fixture()], [fixture(), fixture()],
    [fixture(), fixture(FOREIGN, OTHER)],
    [fixture(), { ...fixture(FOREIGN), pergunta: 'Conteúdo incorreto' }],
    [fixture(), fixture(FOREIGN), fixture('30000000-0000-4000-8000-000000000003')],
  ]) {
    test(`POST batch does not confirm partial, duplicate or unowned results ${JSON.stringify(malformed).slice(0, 70)}`, async () => {
      state.replies['flashcards:POST'] = { body: malformed };
      const result = await call('POST', { flashcards: [input, input] });
      assert.equal(result.status, 502);
      assert.equal(result.body.flashcards, undefined);
      assert.equal(result.body.success, undefined);
    });
  }
  const ownedRows = (count: number) => Array.from({ length: count }, (_, index) => fixture(`20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`));
  test('quota rejects an over-limit batch atomically instead of creating the first card', async () => {
    state.rows = ownedRows(49);
    const before = JSON.stringify(state.rows);
    const result = await call('POST', { flashcards: [input, input] });
    assert.equal(result.status, 409);
    assert.equal(result.body.limite, 50);
    assert.match(result.body.error, /50 flashcards/);
    assert.equal(JSON.stringify(state.rows), before);
    assert.equal(writeCalls().length, 1);
  });
  test('batch quota recognizes the exact trigger signal at status 409 without exposing database wording', async () => {
    state.replies['flashcards:POST'] = { status: 409, body: { code: 'P0001', message: 'FLASHCARD_LIMIT_REACHED' } };
    const result = await call('POST', { flashcards: [input] });
    assert.equal(result.status, 409);
    assert.equal(result.body.limite, 50);
    assert.doesNotMatch(JSON.stringify(result.body), /P0001|FLASHCARD_LIMIT_REACHED/);
    assert.equal(result.body.flashcards, undefined);
  });
  test('a batch storage failure cannot return a partial success or leak upstream details', async () => {
    state.replies['flashcards:POST'] = { status: 500, body: { message: 'Sensitive upstream server-only-key' } };
    const result = await call('POST', { flashcards: [input, input] });
    assert.equal(result.status, 502);
    assert.equal(result.body.flashcards, undefined);
    assert.equal(result.body.success, undefined);
    assert.doesNotMatch(JSON.stringify(result.body) + state.logs.join(' '), /server-only-key|Sensitive upstream/);
  });
  test('invalid JSON returned by a batch write is not treated as confirmed cards', async () => {
    state.replies['flashcards:POST'] = { status: 201, raw: 'not JSON' };
    const result = await call('POST', { flashcards: [input] });
    assert.equal(result.status, 502);
    assert.equal(result.body.flashcards, undefined);
  });
  test('one remaining slot can be used; existing cards can still be edited at quota and deletion frees a slot', async () => {
    state.rows = ownedRows(49);
    assert.equal((await call('POST', { flashcards: [input] })).status, 201);
    assert.equal(state.rows.length, 50);
    assert.equal((await call('POST', input)).status, 409);
    assert.equal(state.rows.length, 50);
    assert.equal((await call('PATCH', { ...input, id: CARD, resposta: 'Editada no limite' })).status, 200);
    assert.equal((await call('DELETE', { id: CARD })).status, 200);
    assert.equal((await call('POST', input)).status, 201);
    assert.equal(state.rows.length, 50);
  });
  for (const body of [
    { code: 'P0001', message: 'Different database error: server-only-key' },
    { code: '23514', message: 'FLASHCARD_LIMIT_REACHED' },
    { message: 'FLASHCARD_LIMIT_REACHED' },
  ]) {
    test(`only the exact quota signal becomes a user-facing limit error ${JSON.stringify(body)}`, async () => {
      state.replies['flashcards:POST'] = { status: 400, body };
      const result = await call('POST', { flashcards: [input] });
      assert.equal(result.status, 502);
      assert.doesNotMatch(JSON.stringify(result.body), /server-only-key|FLASHCARD_LIMIT_REACHED|Different database/);
    });
  }
  for (const invalid of [null, [], {}, { ...input, pergunta: '' }, { ...input, pergunta: '   ' }, { ...input, pergunta: 'p'.repeat(201) }, { ...input, resposta: 'r'.repeat(601) }, { ...input, resposta: null }, { ...input, materia: 'm'.repeat(81) }, { ...input, materia: 'multi\nline' }, { ...input, pergunta: 'control\u0000text' }, { ...input, resposta: 7 }, { ...input, usuario_id: OTHER }, { ...input, id: CARD }, { ...input, created_at: CREATED }]) {
    test(`POST rejects invalid input or owner override ${JSON.stringify(invalid).slice(0, 70)}`, async () => {
      assert.equal((await call('POST', invalid)).status, 400);
      assert.equal(writeCalls().length, 0);
    });
  }
  for (const malformed of [null, [], {}, [fixture(FOREIGN, OTHER)], [{ ...fixture(), pergunta: 'Outra pergunta' }]]) {
    test(`POST never confirms an invalid write result ${JSON.stringify(malformed).slice(0, 60)}`, async () => {
      state.replies['flashcards:POST'] = { body: malformed };
      assert.equal((await call('POST', input)).status, 502);
    });
  }
  test('PATCH filters by both signed owner and ID, and returns only confirmed changes', async () => {
    const before = state.rows[0].updated_at;
    const result = await call('PATCH', { id: CARD, ...input, resposta: 'Nova resposta' });
    assert.equal(result.status, 200);
    assert.equal(result.body.flashcard.resposta, 'Nova resposta');
    assert.notEqual(result.body.flashcard.updated_at, before);
    const mutation = writeCalls()[0];
    assert.equal(mutation.params.get('id'), `eq.${CARD}`);
    assert.equal(mutation.params.get('usuario_id'), `eq.${USER}`);
    assert.equal('usuario_id' in mutation.body!, false);
  });
  test('PATCH cannot edit a foreign card', async () => {
    assert.equal((await call('PATCH', { id: FOREIGN, ...input, resposta: 'Tentativa' })).status, 404);
    assert.equal(state.rows.find(row => row.id === FOREIGN)?.resposta, input.resposta);
  });
  for (const invalid of [{ ...input }, { ...input, id: 'invalid' }, { ...input, id: CARD, usuario_id: OTHER }, { id: CARD, pergunta: 'parcial' }]) {
    test(`PATCH rejects invalid/full input ${JSON.stringify(invalid).slice(0, 60)}`, async () => {
      assert.equal((await call('PATCH', invalid)).status, 400);
      assert.equal(writeCalls().length, 0);
    });
  }
  test('PATCH rejects a response for a different card even if owned', async () => {
    state.replies['flashcards:PATCH'] = { body: [fixture(FOREIGN)] };
    assert.equal((await call('PATCH', { id: CARD, ...input })).status, 502);
  });

  test('DELETE confirms the deleted row with representation, ownership filters and no extra data', async () => {
    const result = await call('DELETE', { id: CARD });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { success: true, id: CARD });
    assert.equal(state.rows.some(row => row.id === CARD), false);
    assert.equal(state.rows.some(row => row.id === FOREIGN), true);
    const mutation = writeCalls()[0];
    assert.equal(mutation.params.get('id'), `eq.${CARD}`);
    assert.equal(mutation.params.get('usuario_id'), `eq.${USER}`);
    assert.equal(mutation.headers.Prefer, 'return=representation');
  });
  test('DELETE cannot delete a foreign or missing card', async () => {
    assert.equal((await call('DELETE', { id: FOREIGN })).status, 404);
    assert.equal(state.rows.some(row => row.id === FOREIGN), true);
    assert.equal((await call('DELETE', { id: '30000000-0000-4000-8000-000000000001' })).status, 404);
  });
  for (const invalid of [null, [], {}, { id: '' }, { id: 'invalid' }, { id: CARD, usuario_id: OTHER }, { id: CARD, pergunta: 'extra' }]) {
    test(`DELETE rejects invalid requests ${JSON.stringify(invalid)}`, async () => {
      assert.equal((await call('DELETE', invalid)).status, 400);
      assert.equal(writeCalls().length, 0);
    });
  }
  for (const malformed of [null, {}, [{ id: CARD, usuario_id: OTHER }], [{ id: FOREIGN, usuario_id: USER }], [{ id: CARD }]]) {
    test(`DELETE never confirms unproven deletion ${JSON.stringify(malformed)}`, async () => {
      state.replies['flashcards:DELETE'] = { body: malformed };
      const result = await call('DELETE', { id: CARD });
      assert.equal(result.status, 502);
      assert.equal(result.body.success, undefined);
    });
  }
  for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
    test(`${method} reports an upstream write failure without success`, async () => {
      state.replies[`flashcards:${method}`] = { status: 500, body: { secret: 'server-only-key' } };
      const result = await call(method, method === 'DELETE' ? { id: CARD } : method === 'PATCH' ? { id: CARD, ...input } : input);
      assert.equal(result.status, 502);
      assert.equal(result.body.success, undefined);
      assert.equal(result.body.flashcard, undefined);
      assert.doesNotMatch(JSON.stringify(result.body), /server-only-key/);
    });
  }
  test('invalid JSON from storage is treated as a failure, not as no cards', async () => {
    state.replies['flashcards:GET'] = { raw: 'not JSON' };
    assert.equal((await call('GET')).status, 502);
  });
});
