import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const RECORD_ID = '20000000-0000-4000-8000-000000000001';
const sourcePath = resolve(__dirname, '../src/lib/supabase-data.ts');
const { outputText } = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
  fileName: sourcePath,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function createFixture(credentials: Record<string, string> = { SUPABASE_SERVICE_ROLE_KEY: 'fake-server-key' }) {
  const api = {} as typeof import('../src/lib/supabase-data');
  const calls: Request[] = [];
  runInNewContext(outputText, {
    exports: api,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://caipo.example.test', ...credentials } },
    URLSearchParams,
    fetch: async (url: string, options: RequestInit) => {
      calls.push(new Request(url, options));
      return options.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json([]);
    },
  });
  return { api, calls };
}

test('Supabase data requests require a server credential', async () => {
  const { api, calls } = createFixture({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fake-public-key' });
  assert.equal(api.getSupabaseConnectionStatus().isConfigured, false);
  await assert.rejects(api.supabaseSelect('usuarios'), /Supabase não está configurado/);
  assert.equal(calls.length, 0);
});

test('Supabase updates and deletes require an exact account filter', async () => {
  const { api, calls } = createFixture();
  await assert.rejects(
    api.supabaseUpdate('historico_diario', { sessoes: 2 }, { id: `eq.${RECORD_ID}` }),
    /filtro de usuário válido/,
  );
  await assert.rejects(
    api.supabaseDelete('conversas_caipo', { usuario_id: 'eq.conta' }),
    /filtro de usuário válido/,
  );
  await assert.rejects(
    api.supabaseDelete('usuarios', { usuario_id: `eq.${USER_ID}` }),
    /filtro de usuário válido/,
  );
  assert.equal(calls.length, 0);
});

test('Supabase updates send ordinary punctuation as JSON data and preserve the account filter', async () => {
  const { api, calls } = createFixture();
  const nome = "Língua d'Ávila & Música (turma A)";
  await api.supabaseUpdate('materias', { nome }, { id: `eq.${RECORD_ID}`, usuario_id: `eq.${USER_ID}` });
  await api.supabaseDelete('usuarios', { id: `eq.${USER_ID}` });
  assert.equal(calls.length, 2);
  const [update, removal] = calls;
  assert.deepEqual(await update.json(), { nome });
  assert.equal(update.method, 'PATCH');
  assert.equal(update.headers.get('authorization'), 'Bearer fake-server-key');
  assert.deepEqual(new URL(update.url).searchParams.getAll('usuario_id'), [`eq.${USER_ID}`]);
  assert.equal(removal.method, 'DELETE');
  assert.deepEqual(new URL(removal.url).searchParams.getAll('id'), [`eq.${USER_ID}`]);
});
