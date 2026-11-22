import test, { beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';
import * as sessionCookie from '../src/lib/session-cookie';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const profile = () => ({ id: USER_ID, nome: 'Nome atual', email: 'atual@example.test', primeiro_acesso: false });
const state = {
  authenticated: true,
  configured: true,
  rows: [profile()] as unknown,
  storageError: false,
  exp: 0,
  calls: [] as Array<{ table: string; params: Record<string, string> }>,
};
const output = ts.transpileModule(readFileSync(resolve('src/app/api/auth/me/route.ts'), 'utf8'), {
  fileName: 'route.ts',
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const route: { GET?: (request: NextRequest) => Promise<NextResponse> } = {};
runInNewContext(output, {
  exports: route,
  require: (name: string) => {
    if (name === 'next/server') return { NextResponse };
    if (name === '@/lib/auth') return {
      getTokenFromCookie: (cookie: string | null) => cookie?.includes('caipo_token=test-token') ? 'test-token' : null,
      verifyToken: async () => state.authenticated ? { userId: USER_ID, email: 'email-antigo@example.test', nome: 'Nome antigo', exp: state.exp } : null,
      createToken: async () => 'token-renovado',
    };
    if (name === '@/lib/session-cookie') return sessionCookie;
    if (name === '@/lib/supabase-data') return {
      getSupabaseConnectionStatus: () => ({ isConfigured: state.configured }),
      supabaseSelect: async (table: string, params: Record<string, string>) => {
        state.calls.push({ table, params });
        if (state.storageError) throw new Error('Isolated storage failure');
        return state.rows;
      },
    };
    throw new Error(`Unexpected auth/me route dependency: ${name}`);
  },
  console: { error: () => {} },
});
async function call(cookie = true, origem = 'http://localhost') {
  const response = await route.GET!(new Request(origem + '/api/auth/me', {
    headers: cookie ? { cookie: 'caipo_token=test-token' } : {},
  }) as NextRequest);
  return { response, status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}

describe('sessão sem perfil após exclusão da conta', () => {
  beforeEach(() => {
    state.authenticated = true;
    state.configured = true;
    state.rows = [profile()];
    state.storageError = false;
    state.calls = [];
    state.exp = Date.now() / 1000 + 20 * 86400;
  });
  test('sem cookie ou com token inválido não busca dados', async () => {
    assert.equal((await call(false)).body.usuario, null);
    state.authenticated = false;
    assert.equal((await call()).body.usuario, null);
    assert.equal(state.calls.length, 0);
  });
  test('perfil existente vem do banco e não de dados antigos do JWT', async () => {
    const result = await call();
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.usuario, profile());
    assert.equal(result.cookie, null);
    assert.equal(state.calls[0].table, 'usuarios');
    assert.equal(state.calls[0].params.id, `eq.${USER_ID}`);
  });
  test('perfil removido não é reconstruído a partir do JWT e encerra o cookie', async () => {
    state.rows = [];
    const result = await call();
    assert.equal(result.status, 401);
    assert.equal(result.body.usuario, null);
    assert.match(result.cookie || '', /caipo_token=;/);
    assert.match(result.cookie || '', /Max-Age=0/);
    assert.match(result.cookie || '', /HttpOnly/);
    assert.equal(result.response.headers.get('cache-control'), 'no-store');
  });
  test('cookie removido em HTTPS preserva Secure', async () => {
    state.rows = [];
    assert.match((await call(true, 'https://caipo.example.test')).cookie || '', /Secure/);
  });
  test('uma sessão válida próxima de expirar tem seu cookie renovado', async () => {
    state.exp = Date.now() / 1000 + 86400;
    const result = await call();
    assert.equal(result.status, 200);
    assert.match(result.cookie || '', /caipo_token=token-renovado/);
    assert.match(result.cookie || '', /Max-Age=2592000/);
    assert.doesNotMatch(result.cookie || '', /Secure/);
  });
  for (const rows of [null, {}, 'invalid', [null], [{}], [{ id: 'another-user' }], [profile(), profile()]]) {
    test(`resposta de perfil malformada não é interpretada como conta removida: ${JSON.stringify(rows)}`, async () => {
      state.rows = rows;
      const result = await call();
      assert.equal(result.status, 503);
      assert.equal(result.body.usuario, undefined);
      assert.equal(result.cookie, null);
    });
  }
  test('falha de conexão não encerra sessões válidas', async () => {
    state.storageError = true;
    const result = await call();
    assert.equal(result.status, 503);
    assert.equal(result.cookie, null);
  });
  test('Supabase não configurado não encerra sessões válidas', async () => {
    state.configured = false;
    const result = await call();
    assert.equal(result.status, 503);
    assert.equal(result.cookie, null);
    assert.equal(state.calls.length, 0);
  });
});
