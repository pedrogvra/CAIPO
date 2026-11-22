import test, { beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const FOREIGN_ID = '10000000-0000-4000-8000-000000000002';
const CURRENT_EMAIL = 'atual@example.test';
const PASSWORD = 'Senha atual válida!';
type Call = { url: string; method: string; body?: Record<string, unknown>; headers: Record<string, string>; cache?: RequestCache };
const state = {
  authenticated: true,
  userId: USER_ID,
  readinessStatus: 200,
  readiness: true as unknown,
  accountStatus: 200,
  account: { id: USER_ID, email: CURRENT_EMAIL } as unknown,
  passwordStatus: 200,
  password: { user: { id: USER_ID } } as unknown,
  deleteStatus: 200,
  failPath: '',
  invalidJsonPath: '',
  calls: [] as Call[],
  logs: [] as string[],
};
const env: Record<string, string | undefined> = {};

// Run the real handler with isolated authentication, environment and fetch.
// The suite never loads .env files or connects to a real account/database.
const output = ts.transpileModule(readFileSync(resolve('src/app/api/usuario/conta/route.ts'), 'utf8'), {
  fileName: 'route.ts',
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const route: { DELETE?: (request: NextRequest) => Promise<NextResponse> } = {};
runInNewContext(output, {
  exports: route,
  require: (name: string) => {
    if (name === 'next/server') return { NextResponse };
    if (name === '@/lib/auth') return {
      getTokenFromCookie: (cookie: string | null) => cookie?.includes('caipo_token=test-token') ? 'test-token' : null,
      verifyToken: async () => state.authenticated ? { userId: state.userId, email: 'antigo@example.test' } : null,
    };
    throw new Error(`Unexpected account route dependency: ${name}`);
  },
  process: { env },
  URL,
  AbortSignal,
  console: { error: (...values: unknown[]) => { state.logs.push(values.join(' ')); } },
  fetch: async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    state.calls.push({
      url, method: init.method || 'GET', cache: init.cache,
      headers: init.headers as Record<string, string>,
      ...(init.body ? { body: JSON.parse(String(init.body)) } : {}),
    });
    if (state.failPath === path) throw new Error('Connection failed with sensitive upstream detail');
    if (state.invalidJsonPath === path) return new Response('Invalid JSON', { status: 200 });
    if (path === '/rest/v1/rpc/caipo_exclusao_conta_pronta') return Response.json(state.readiness, { status: state.readinessStatus });
    if (path === `/auth/v1/admin/users/${USER_ID}` && init.method === 'GET') return Response.json(state.account, { status: state.accountStatus });
    if (path === '/auth/v1/token') return Response.json(state.password, { status: state.passwordStatus });
    if (path === `/auth/v1/admin/users/${USER_ID}` && init.method === 'DELETE') {
      return state.deleteStatus === 204 ? new Response(null, { status: 204 }) : Response.json({}, { status: state.deleteStatus });
    }
    throw new Error(`Unexpected account route request: ${init.method} ${path}`);
  },
});

async function call(body: unknown = { senha: PASSWORD, confirmacao: 'EXCLUIR' }, options: {
  cookie?: boolean; extraCookies?: string; origin?: string; fetchSite?: string; contentType?: string; raw?: boolean;
} = {}) {
  const req = new Request('http://localhost/api/usuario/conta', {
    method: 'DELETE',
    headers: {
      ...(options.cookie === false ? {} : { cookie: `caipo_token=test-token${options.extraCookies ? `; ${options.extraCookies}` : ''}` }),
      'Content-Type': options.contentType ?? 'application/json',
      ...(options.origin === undefined ? {} : { Origin: options.origin }),
      ...(options.fetchSite === undefined ? {} : { 'Sec-Fetch-Site': options.fetchSite }),
    },
    body: options.raw ? String(body) : JSON.stringify(body),
  }) as NextRequest;
  const response = await route.DELETE!(req);
  return { response, status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}
function hasDeletion() { return state.calls.some(item => item.method === 'DELETE'); }

describe('exclusão da própria conta com Supabase isolado', () => {
  beforeEach(() => {
    state.authenticated = true;
    state.userId = USER_ID;
    state.readinessStatus = 200;
    state.readiness = true;
    state.accountStatus = 200;
    state.account = { id: USER_ID, email: CURRENT_EMAIL };
    state.passwordStatus = 200;
    state.password = { user: { id: USER_ID } };
    state.deleteStatus = 200;
    state.failPath = '';
    state.invalidJsonPath = '';
    state.calls = [];
    state.logs = [];
    for (const key of Object.keys(env)) delete env[key];
    env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.example.test/';
    env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-key';
  });

  test('exige sessão antes de qualquer acesso ao Supabase', async () => {
    assert.equal((await call(undefined, { cookie: false })).status, 401);
    assert.equal(state.calls.length, 0);
  });
  test('recusa sessão inválida antes de acessar o Supabase', async () => {
    state.authenticated = false;
    assert.equal((await call()).status, 401);
    assert.equal(state.calls.length, 0);
  });
  for (const id of ['', 'local-user', '../../another-user', 'id']) {
    test(`recusa identificador de sessão inválido ${JSON.stringify(id)}`, async () => {
      state.userId = id;
      assert.equal((await call()).status, 401);
      assert.equal(state.calls.length, 0);
    });
  }
  for (const options of [{ origin: 'https://foreign.test' }, { origin: 'null' }, { fetchSite: 'cross-site' }]) {
    test(`recusa solicitação de outra origem ${JSON.stringify(options)}`, async () => {
      assert.equal((await call(undefined, options)).status, 403);
      assert.equal(state.calls.length, 0);
    });
  }
  test('aceita a mesma origem com JSON e confirmação', async () => {
    assert.equal((await call(undefined, { origin: 'http://localhost', fetchSite: 'same-origin', contentType: 'application/json; charset=utf-8' })).status, 200);
  });
  for (const contentType of ['text/plain', 'application/x-www-form-urlencoded', '']) {
    test(`não aceita conteúdo ${JSON.stringify(contentType)} para exclusão`, async () => {
      assert.equal((await call(undefined, { contentType })).status, 415);
      assert.equal(state.calls.length, 0);
    });
  }
  test('JSON inválido não dispara nenhuma operação', async () => {
    assert.equal((await call('{', { raw: true })).status, 400);
    assert.equal(state.calls.length, 0);
  });
  for (const body of [null, [], {}, { senha: PASSWORD }, { senha: PASSWORD, confirmacao: true }, { senha: PASSWORD, confirmacao: 'excluir' }]) {
    test(`exige confirmação explícita ${JSON.stringify(body)}`, async () => {
      assert.equal((await call(body)).status, 400);
      assert.equal(state.calls.length, 0);
    });
  }
  for (const senha of [null, 123, '', '  ', 'x'.repeat(1025)]) {
    test(`valida a senha atual (${typeof senha}, tamanho ${String(senha).length})`, async () => {
      assert.equal((await call({ senha, confirmacao: 'EXCLUIR' })).status, 400);
      assert.equal(state.calls.length, 0);
    });
  }
  test('o cliente não pode escolher outra conta ou e-mail', async () => {
    assert.equal((await call({ senha: PASSWORD, confirmacao: 'EXCLUIR', userId: FOREIGN_ID })).status, 400);
    assert.equal((await call({ senha: PASSWORD, confirmacao: 'EXCLUIR', email: 'outra@example.test' })).status, 400);
    assert.equal(state.calls.length, 0);
  });
  test('chave pública não substitui a chave administrativa do servidor', async () => {
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'public-key';
    assert.equal((await call()).status, 503);
    assert.equal(state.calls.length, 0);
  });
  test('configuração sem URL ou chave não envia pedidos', async () => {
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal((await call()).status, 503);
    assert.equal(state.calls.length, 0);
  });
  test('aceita apenas o alias privado de service role quando configurado', async () => {
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    env.SUPABASE_SERVICE_ROLE = 'private-alias';
    env.SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal((await call()).status, 200);
    assert.equal(state.calls[0].headers.apikey, 'private-alias');
  });
  for (const readiness of [false, null, {}, 'true', [true]]) {
    test(`não exclui sem garantia estrita de cascatas: ${JSON.stringify(readiness)}`, async () => {
      state.readiness = readiness;
      const result = await call();
      assert.equal(result.status, 503);
      assert.equal(hasDeletion(), false);
      assert.equal(state.calls.length, 1);
      assert.equal(result.cookie, null);
    });
  }
  test('migração ausente ou indisponível preserva a conta', async () => {
    state.readinessStatus = 404;
    assert.equal((await call()).status, 503);
    assert.equal(hasDeletion(), false);
  });
  for (const account of [null, {}, { id: FOREIGN_ID, email: CURRENT_EMAIL }, { id: USER_ID }, { id: USER_ID, email: '' }]) {
    test(`recusa identidade administrativa inválida: ${JSON.stringify(account)}`, async () => {
      state.account = account;
      assert.equal((await call()).status, 502);
      assert.equal(hasDeletion(), false);
      assert.equal(state.calls.length, 2);
    });
  }
  test('conta Auth inexistente encerra a sessão sem fingir exclusão de dados', async () => {
    state.accountStatus = 404;
    const result = await call();
    assert.equal(result.status, 401);
    assert.notEqual(result.body.success, true);
    assert.match(result.cookie || '', /caipo_token=;/);
    assert.equal(hasDeletion(), false);
  });
  test('senha incorreta preserva conta e sessão', async () => {
    state.passwordStatus = 400;
    const result = await call();
    assert.equal(result.status, 400);
    assert.match(result.body.error, /Senha atual incorreta/);
    assert.equal(hasDeletion(), false);
    assert.equal(result.cookie, null);
  });
  for (const status of [403, 500, 503]) {
    test(`falha ${status} na reautenticação não é chamada de senha incorreta`, async () => {
      state.passwordStatus = status;
      const result = await call();
      assert.equal(result.status, 502);
      assert.doesNotMatch(result.body.error, /Senha atual incorreta/);
      assert.equal(hasDeletion(), false);
    });
  }
  test('limite de tentativas informa espera sem excluir', async () => {
    state.passwordStatus = 429;
    assert.equal((await call()).status, 429);
    assert.equal(hasDeletion(), false);
  });
  for (const password of [null, {}, { user: {} }, { user: { id: FOREIGN_ID } }]) {
    test(`senha validada deve pertencer à mesma conta: ${JSON.stringify(password)}`, async () => {
      state.password = password;
      assert.equal((await call()).status, 502);
      assert.equal(hasDeletion(), false);
    });
  }
  test('falha no DELETE não informa sucesso nem limpa o cookie', async () => {
    state.deleteStatus = 500;
    const result = await call();
    assert.equal(result.status, 502);
    assert.notEqual(result.body.success, true);
    assert.equal(result.cookie, null);
    assert.equal(state.calls.filter(item => item.method === 'DELETE').length, 1);
  });
  for (const path of ['/rest/v1/rpc/caipo_exclusao_conta_pronta', `/auth/v1/admin/users/${USER_ID}`, '/auth/v1/token']) {
    test(`erro de rede em ${path} é tratado sem expor detalhes`, async () => {
      state.failPath = path;
      const result = await call();
      assert.equal(result.status, 502);
      assert.doesNotMatch(JSON.stringify(result.body), /sensitive|server-only-key/);
      assert.equal(hasDeletion(), false);
      assert.doesNotMatch(state.logs.join(' '), /sensitive|server-only-key|Senha atual válida/);
    });
    test(`JSON inválido de ${path} não libera exclusão`, async () => {
      state.invalidJsonPath = path;
      assert.ok([502, 503].includes((await call()).status));
      assert.equal(hasDeletion(), false);
    });
  }
  test('exclusão usa apenas ID da sessão, e-mail atual e senha original sem recortes', async () => {
    const senhaComEspacos = ` ${PASSWORD} `;
    const result = await call({ senha: senhaComEspacos, confirmacao: 'EXCLUIR' });
    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.equal(state.calls.map(item => item.method).join(','), 'POST,GET,POST,DELETE');
    assert.equal(state.calls[2].body?.email, CURRENT_EMAIL);
    assert.equal(state.calls[2].body?.password, senhaComEspacos);
    assert.equal(state.calls[3].url, `https://project.example.test/auth/v1/admin/users/${USER_ID}`);
    assert.equal(state.calls[3].body?.should_soft_delete, false);
    assert.equal(state.calls.every(item => item.headers.apikey === 'server-only-key' && item.headers.Authorization === 'Bearer server-only-key'), true);
    assert.equal(state.calls.every(item => item.cache === 'no-store'), true);
    assert.match(result.cookie || '', /caipo_token=;/);
    assert.match(result.cookie || '', /Max-Age=0/);
    assert.match(result.cookie || '', /HttpOnly/);
    assert.match(result.cookie || '', /SameSite=lax/);
    assert.equal(result.response.headers.get('cache-control'), 'no-store');
  });
  test('sucesso204 do Supabase é aceito como exclusão concluída', async () => {
    state.deleteStatus = 204;
    assert.equal((await call()).body.success, true);
  });
  test('cookie de produção também é Secure', async () => {
    env.NODE_ENV = 'production';
    assert.match((await call()).cookie || '', /Secure/);
  });
  test('exclusão expira cookies e fragmentos Supabase somente do projeto atual', async () => {
    const result = await call(undefined, { extraCookies: 'sb-project-auth-token=token; sb-project-auth-token.0=part0; sb-project-auth-token.1=part1; sb-other-auth-token=other; preference=dark; sb-project-auth-token.bad=unrelated' });
    const names = result.response.cookies.getAll().map(cookie => cookie.name).sort();
    assert.deepEqual(names, ['caipo_token', 'sb-project-auth-token', 'sb-project-auth-token.0', 'sb-project-auth-token.1']);
    assert.equal(result.response.cookies.getAll().every(cookie => cookie.maxAge === 0), true);
  });
  test('falha na exclusão mantém também os cookies Supabase', async () => {
    state.deleteStatus = 500;
    assert.equal((await call(undefined, { extraCookies: 'sb-project-auth-token.0=part0' })).cookie, null);
  });
});
