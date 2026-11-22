import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { normalizarConfig, validarConfig } from '../src/lib/pomodoro-config';

type Row = Record<string, unknown>;
function fixture(options: { token?: boolean; onboarding?: boolean; configured?: boolean; rows?: unknown; saved?: unknown; readError?: boolean; writeError?: boolean; insertConflict?:boolean } = {}) {
  const calls: { action: string; values?: unknown; params?: unknown }[] = [];
  const current = { usuario_id: 'user', tempo_foco: 40, tempo_pausa_curta: 10, tempo_pausa_longa: 20, sessoes_antes_pausa_longa: 3 };
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/db': { db: null, isDatabaseConfigured: false }, '@/db/schema': {},
    '@/lib/auth': { getTokenFromCookie: () => options.token === false ? null : 'token', verifyToken: async () => ({ userId: 'user' }) },
    '@/lib/questionario-access': { questionarioConcluido: async () => options.onboarding !== false },
    '@/lib/pomodoro-config': { normalizarConfig, validarConfig }, 'drizzle-orm': { eq: () => null },
    '@/lib/cronograma-acompanhamento-storage': { getAcompanhamentoStorage: () => options.configured === false ? null : async (_table: string, params: unknown) => {
      calls.push({ action: 'read', params });if (options.readError) throw new Error('unavailable');return Object.hasOwn(options, 'rows') ? options.rows : [current];
    } },
    '@/lib/supabase-data': { supabaseInsert: async (_table: string, values: Row, params: unknown) => {
      calls.push({ action: 'insert', values, params });if(options.insertConflict)throw new Error('23505 unique violation');if (options.writeError) throw new Error('unavailable');return Object.hasOwn(options, 'saved') ? options.saved : [values];
    },supabaseUpdate:async(_table:string,values:Row,params:unknown)=>{
      calls.push({action:'write',values,params});if(options.writeError)throw new Error('unavailable');return Object.hasOwn(options,'saved')?options.saved:[{...current,...values}];
    } },
  };
  const output = ts.transpileModule(readFileSync('src/app/api/pomodoro/config/route.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, (req: unknown) => Promise<{ body: Row; status: number }>> = {};
  runInNewContext(output, { exports, require: (name: string) => { if (!(name in dependencies)) throw new Error(name);return dependencies[name]; }, console: { error: () => undefined }, URL, Error });
  const request = (body: unknown = {}, headers: Record<string, string> = {}) => ({ url: 'http://localhost:3000/api/pomodoro/config', headers: { get: (name: string) => ({ 'content-type': 'application/json', ...headers })[name] ?? null }, json: async () => body });
  return { GET:exports.GET,PATCH:exports.PATCH, request, calls, current };
}

test('GET Pomodoro lê preferências reais do Supabase mesmo sem conexão direta', async () => {
  const f = fixture();const response = await f.GET(f.request());assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(response.body.config)), normalizarConfig(f.current));
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].params)), { select: '*', usuario_id: 'eq.user', limit: 1 });
});
test('GET sem linha usa os padrões, sem gravar', async () => {
  const f = fixture({ rows: [] });assert.deepEqual(JSON.parse(JSON.stringify((await f.GET(f.request())).body.config)), normalizarConfig({}));assert.equal(f.calls.length, 1);
});
for (const rows of [null, {}, [{ usuario_id: 'other' }], [{ usuario_id: 'user' }, { usuario_id: 'user' }]]) {
  test(`GET rejeita resposta inesperada ${JSON.stringify(rows)}`, async () => {
    const f = fixture({ rows });assert.equal((await f.GET(f.request())).status, 500);assert.equal(f.calls.some(c => c.action === 'write'), false);
  });
}
test('PATCH persiste mudança parcial e preserva outros valores', async () => {
  const f = fixture();const response = await f.PATCH(f.request({ tempo_foco: 20 }));assert.equal(response.status, 200);assert.equal(response.body.success, true);
  const saved = f.calls.find(c => c.action === 'write')!.values as Row;
  assert.equal(saved.tempo_foco, 20);assert.equal(Object.hasOwn(saved,'tempo_pausa_curta'),false);assert.equal(Object.hasOwn(saved,'sessoes_antes_pausa_longa'),false);
  assert.equal((response.body.config as Row).tempo_pausa_curta,10);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[1].params)), { usuario_id: 'eq.user', select: '*' });
});
test('criação concorrente volta a PATCH parcial sem sobrescrever os demais campos',async()=>{
  const f=fixture({rows:[],insertConflict:true});const result=await f.PATCH(f.request({tempo_foco:20}));
  assert.equal(result.status,200);assert.deepEqual(f.calls.map(c=>c.action),['read','insert','write']);
  assert.equal(Object.hasOwn(f.calls[2].values as Row,'tempo_pausa_curta'),false);assert.equal((result.body.config as Row).tempo_pausa_curta,10);
});
test('PATCH sem banco falha em vez de confirmar salvamento inexistente', async () => {
  const f = fixture({ configured: false });assert.equal((await f.PATCH(f.request({ tempo_foco: 20 }))).status, 503);assert.equal(f.calls.length, 0);
});
for (const body of [{}, { tempo_foco: 999 }, { tempo_foco: '25' }, { tempo_foco: 20, usuario_id: 'other' }]) {
  test(`PATCH valida o corpo antes de acessar o banco ${JSON.stringify(body)}`, async () => {
    const f = fixture();assert.equal((await f.PATCH(f.request(body))).status, 400);assert.equal(f.calls.length, 0);
  });
}
for (const saved of [[], null, [{ usuario_id: 'other' }], [{ usuario_id: 'user', tempo_foco: 100 }]]) {
  test(`PATCH não confirma resposta de gravação inválida ${JSON.stringify(saved)}`, async () => {
    const f = fixture({ saved });assert.equal((await f.PATCH(f.request({ tempo_foco: 20 }))).status, 500);
  });
}
for (const options of [{ readError: true }, { writeError: true }]) {
  test(`falhas de acesso não retornam sucesso ${JSON.stringify(options)}`, async () => {
    const f = fixture(options);assert.equal((await f.PATCH(f.request({ tempo_foco: 20 }))).status, 500);
  });
}
for (const [options, status] of [[{ token: false }, 401], [{ onboarding: false }, 403]] as const) {
  test(`exige acesso autorizado (${status})`, async () => {
    const f = fixture(options);assert.equal((await f.GET(f.request())).status, status);assert.equal((await f.PATCH(f.request({ tempo_foco: 20 }))).status, status);assert.equal(f.calls.length, 0);
  });
}
for (const [headers, status] of [[{ origin: 'https://other.test' }, 403], [{ 'sec-fetch-site': 'cross-site' }, 403], [{ 'content-type': 'text/plain' }, 415]] as const) {
  test(`PATCH bloqueia solicitação indevida ${JSON.stringify(headers)}`, async () => {
    const f = fixture();assert.equal((await f.PATCH(f.request({ tempo_foco: 20 }, headers))).status, status);assert.equal(f.calls.length, 0);
  });
}
