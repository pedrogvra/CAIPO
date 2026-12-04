import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';

const USER = '10000000-0000-4000-8000-000000000001';
const ENDPOINT = 'https://fcm.googleapis.com/push/token';
const state = {
  authenticated: true,
  failure: false,
  rows: [{ endpoint: ENDPOINT }],
  updates: [] as Array<{ table: string; values: Record<string, unknown>; params: Record<string, string> }>,
};
const output = ts.transpileModule(readFileSync(resolve('src/app/api/notificacoes/push/route.ts'), 'utf8'), {
  fileName: 'route.ts',
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const route: { PATCH?: (request: NextRequest) => Promise<NextResponse> } = {};
runInNewContext(output, {
  exports: route,
  URL,
  require: (name: string) => {
    if (name === 'next/server') return { NextResponse };
    if (name === '@/lib/auth') return {
      getTokenFromCookie: (cookie: string | null) => cookie ? 'token' : null,
      verifyToken: async () => state.authenticated ? { userId: USER } : null,
    };
    if (name === '@/lib/supabase-data') return {
      supabaseDelete: async () => null,
      supabaseInsert: async () => null,
      supabaseRpc: async () => null,
      supabaseUpdate: async (table: string, values: Record<string, unknown>, params: Record<string, string>) => {
        state.updates.push({ table, values, params });
        if (state.failure) throw new Error('Storage unavailable');
        return state.rows;
      },
    };
    throw new Error(`Unexpected dependency: ${name}`);
  },
});

async function call(body: unknown = { endpoint: ENDPOINT, fuso: 'America/Sao_Paulo' }, options: { authenticated?: boolean; origin?: string } = {}) {
  state.authenticated = options.authenticated ?? true;
  const response = await route.PATCH!(new Request('http://localhost/api/notificacoes/push', {
    method: 'PATCH',
    headers: {
      ...(state.authenticated ? { cookie: 'session=test' } : {}),
      'Content-Type': 'application/json',
      ...(options.origin ? { origin: options.origin } : {}),
    },
    body: JSON.stringify(body),
  }) as NextRequest);
  return { status: response.status, data: await response.json() };
}

beforeEach(() => {
  state.authenticated = true;
  state.failure = false;
  state.rows = [{ endpoint: ENDPOINT }];
  state.updates = [];
});

test('sincroniza o fuso atual apenas para a inscrição do usuário autenticado', async () => {
  const result = await call();
  assert.equal(result.status, 200);
  assert.equal(state.updates.length, 1);
  assert.equal(state.updates[0].table, 'caipo_push_dispositivos');
  assert.equal(state.updates[0].values.fuso, 'America/Sao_Paulo');
  assert.equal(state.updates[0].params.endpoint, `eq.${ENDPOINT}`);
  assert.equal(state.updates[0].params.usuario_id, `eq.${USER}`);
});

test('rejeita endpoint e fuso inválidos sem atualizar o banco', async () => {
  for (const body of [
    { endpoint: 'https://attacker.test/token', fuso: 'America/Sao_Paulo' },
    { endpoint: ENDPOINT, fuso: 'Brasil' },
  ]) {
    assert.equal((await call(body)).status, 400);
  }
  assert.equal(state.updates.length, 0);
});

test('exige sessão e origem válida antes de alterar o fuso', async () => {
  assert.equal((await call(undefined, { authenticated: false })).status, 401);
  assert.equal((await call(undefined, { origin: 'https://attacker.test' })).status, 403);
  assert.equal(state.updates.length, 0);
});

test('não confirma inscrição inexistente ou erro de armazenamento', async () => {
  state.rows = [];
  assert.equal((await call()).status, 404);
  state.failure = true;
  assert.equal((await call()).status, 503);
});
