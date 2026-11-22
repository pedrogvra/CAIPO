import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import * as crypto from 'node:crypto';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';
import * as policy from '../src/lib/login-policy';
import * as sessionCookie from '../src/lib/session-cookie';

const ID = '10000000-0000-4000-8000-000000000001';
const ATTEMPT = '20000000-0000-4000-8000-000000000001';
const credentials = { email: 'maria@example.test', senha: 'test-password' };
const allowed = () => ({ allowed: true, attempt_id: ATTEMPT, retry_after: 5, remaining: 5, blocked: false, finalized: false });
const user = () => ({ user: { id: ID, email: credentials.email, user_metadata: { nome: 'Maria' } } });
const state = { calls: [] as Array<{ url: string; body: Record<string, unknown>; init: RequestInit }>, logs: [] as string[], reserve: allowed() as unknown, rpcReplies: {} as Record<string, unknown>, rpcError: '', authStatus: 200, authData: user() as unknown, authError: false, authRaw: false, failures: 0, tokenCalls: 0, profileError: false, authRetryAfter: '' };
const env: Record<string, string | undefined> = {};

function load(path: string, dependencies: Record<string, unknown>) {
  const exports: Record<string, unknown> = {};
  const code = ts.transpileModule(readFileSync(resolve(path), 'utf8'), { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, require: (name: string) => { if (!(name in dependencies)) throw new Error('Unexpected dependency '+name); return dependencies[name]; },
    process: { env }, URL, AbortSignal,
    console: { error: (...args: unknown[]) => state.logs.push(args.join(' ')) },
    fetch: async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)); state.calls.push({ url, body, init });
      if (url.includes('/rpc/')) {
        if (state.rpcError === body.p_acao) throw new Error('sensitive-upstream-server-only-key');
        if (Object.hasOwn(state.rpcReplies, body.p_acao)) return Response.json(state.rpcReplies[body.p_acao]);
        if (body.p_acao === 'reservar') return Response.json(state.reserve);
        if (body.p_acao === 'falhou') state.failures++;
        if (body.p_acao === 'sucesso') state.failures = 0;
        const blocked = state.failures >= 5;
        return Response.json({ ...allowed(), allowed: false, attempt_id: null, retry_after: blocked ? 900 : 5, remaining: 5-state.failures, blocked, finalized: true });
      }
      if (state.authError) throw new Error('sensitive-upstream-server-only-key');
      if (state.authRaw) return new Response('not JSON', { status: state.authStatus });
      return Response.json(state.authData, { status: state.authStatus, headers: state.authRetryAfter ? { 'Retry-After': state.authRetryAfter } : {} });
    },
  });
  return exports;
}
const limiter = load('src/lib/login-rate-limit.ts', { 'node:crypto': crypto, '@/lib/login-policy': policy });
const route = load('src/app/api/auth/login/route.ts', {
  'next/server': { NextResponse }, '@/lib/login-rate-limit': limiter,
  '@/lib/auth': { createToken: async () => { state.tokenCalls++; return 'signed-test-token'; } },
  '@/lib/session-cookie': sessionCookie,
  '@/lib/supabase-data': { getSupabaseConnectionStatus: () => ({ isConfigured: true }), supabaseSelect: async () => { if (state.profileError) throw new Error('private-profile-error'); return [{ nome: 'Maria', primeiro_acesso: false }]; }, supabaseUpdate: async () => null },
  '@/lib/questionario-access': { questionarioConcluido: async () => false },
}) as { POST: (req: NextRequest) => Promise<NextResponse> };
async function call(body: unknown = credentials, options: { type?: string; origin?: string; fetchSite?: string; raw?: boolean; https?: boolean } = {}) {
  const req = new Request((options.https ? 'https://caipo.example.test' : 'http://localhost') + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': options.type ?? 'application/json', ...(options.origin ? { origin: options.origin } : {}), ...(options.fetchSite ? { 'sec-fetch-site': options.fetchSite } : {}) }, body: options.raw ? String(body) : JSON.stringify(body) }) as NextRequest;
  const response = await route.POST(req);
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie'), retry: response.headers.get('retry-after'), cache: response.headers.get('cache-control') };
}
const actions = () => state.calls.filter(c=>c.url.includes('/rpc/')).map(c=>c.body.p_acao);
beforeEach(() => {
  state.calls=[]; state.logs=[]; state.reserve=allowed(); state.rpcReplies={}; state.rpcError=''; state.authStatus=200; state.authData=user(); state.authError=false; state.authRaw=false; state.failures=0; state.tokenCalls=0; state.profileError=false; state.authRetryAfter='';
  for (const key of Object.keys(env)) delete env[key];
  env.NEXT_PUBLIC_SUPABASE_URL='https://project.example.test/'; env.SUPABASE_SERVICE_ROLE_KEY='server-only-key'; env.NODE_ENV='test';
});

for (const input of [null, [], {}, { email: 7, senha: 's' }, { email: 'bad', senha: 's' }, { ...credentials, senha: '' }, { ...credentials, senha: 's'.repeat(1025) }, { ...credentials, email: 'a'.repeat(255)+'@x.test' }]) {
  test(`login rejects invalid input before any request ${JSON.stringify(input).slice(0,60)}`, async()=>{const r=await call(input); assert.equal(r.status,400); assert.equal(state.calls.length,0); assert.equal(r.cookie,null)});
}
test('invalid JSON is a validation error',async()=>{assert.equal((await call('{',{raw:true})).status,400);assert.equal(state.calls.length,0)});
for(const options of [{ origin:'https://other.test' },{ fetchSite:'cross-site' },{ type:'text/plain' }])test('invalid login origin or format '+JSON.stringify(options),async()=>{const r=await call(credentials,options);assert.ok([403,415].includes(r.status));assert.equal(state.calls.length,0)});
test('public key alone cannot disable server protection',async()=>{delete env.SUPABASE_SERVICE_ROLE_KEY;env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='public';const r=await call();assert.equal(r.status,503);assert.equal(state.calls.length,0);assert.equal(r.cookie,null)});
test('normalizes account key and never stores the email or password in limiter calls',async()=>{
  await call({ ...credentials,email:' MARIA@EXAMPLE.TEST ' });const key=state.calls[0].body.p_chave;assert.match(String(key),/^[a-f0-9]{64}$/);assert.doesNotMatch(JSON.stringify(state.calls.filter(c=>c.url.includes('/rpc/'))),/maria@example.test|test-password/i);
  assert.equal(state.calls.find(c=>c.url.includes('/auth/v1/'))!.body.email,credentials.email);
  state.calls=[];await call();assert.equal(state.calls[0].body.p_chave,key);
});
test('blocked account returns 429 and Retry-After without checking password',async()=>{
  state.reserve={...allowed(),allowed:false,attempt_id:null,blocked:true,retry_after:900,remaining:0};const r=await call();assert.equal(r.status,429);assert.equal(r.retry,'900');assert.equal(r.data.tentativasRestantes,0);assert.equal(state.calls.length,1);assert.equal(state.tokenCalls,0);assert.equal(r.cookie,null);assert.equal(r.cache,'no-store');
});
test('short interval also blocks authentication calls',async()=>{state.reserve={...allowed(),allowed:false,attempt_id:null,retry_after:4};const r=await call();assert.equal(r.status,429);assert.equal(r.retry,'4');assert.equal(state.calls.length,1)});
test('direct requests, browser resets and email case changes cannot bypass a blocked account', async () => {
  state.reserve = {...allowed(),allowed:false,attempt_id:null,blocked:true,retry_after:900,remaining:0};
  const keys = new Set();
  for (const email of ['maria@example.test', 'MARIA@EXAMPLE.TEST', ' maria@example.test ']) {
    const result = await call({...credentials,email});
    assert.equal(result.status,429); assert.equal(result.cookie,null);
    keys.add(state.calls.at(-1)!.body.p_chave);
  }
  assert.equal(keys.size,1);
  assert.equal(state.calls.filter(c=>c.url.includes('/auth/v1/')).length,0);
  assert.equal(state.tokenCalls,0);
});
test('wrong credentials record one failure and return remaining attempts',async()=>{state.authStatus=400;state.authData={code:'invalid_credentials'};const r=await call();assert.equal(r.status,401);assert.equal(r.data.tentativasRestantes,4);assert.equal(r.data.aguardeSegundos,5);assert.deepEqual(actions(),['reservar','falhou']);assert.equal(r.cookie,null)});
test('fifth incorrect attempt starts fifteen-minute block',async()=>{state.failures=4;state.authStatus=400;state.authData={code:'invalid_credentials'};const r=await call();assert.equal(r.status,429);assert.equal(r.retry,'900');assert.equal(r.data.bloqueado,true);assert.equal(r.data.tentativasRestantes,0);assert.equal(state.tokenCalls,0)});
test('legacy Supabase error_code also records incorrect credentials',async()=>{state.authStatus=400;state.authData={code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'};const r=await call();assert.equal(r.status,401);assert.equal(r.data.tentativasRestantes,4);assert.deepEqual(actions(),['reservar','falhou'])});
test('success clears failures and issues a persistent secure cookie on HTTPS',async()=>{state.failures=4;const r=await call(credentials,{https:true});assert.equal(r.status,200);assert.equal(r.data.usuario.id,ID);assert.equal(state.failures,0);assert.deepEqual(actions(),['reservar','sucesso']);assert.match(r.cookie||'',/HttpOnly/);assert.match(r.cookie||'',/Secure/);assert.match(r.cookie||'',/SameSite=lax/);assert.match(r.cookie||'',/Max-Age=2592000/);assert.equal(state.tokenCalls,1)});
test('HTTP preview still issues a persistent session cookie', async () => {
  const result = await call();
  assert.equal(result.status, 200);
  assert.match(result.cookie ?? '', /Max-Age=2592000/);
  assert.doesNotMatch(result.cookie ?? '', /Secure/);
});
for(const status of [403,422,500,503])test('upstream '+status+' does not count as wrong password',async()=>{state.authStatus=status;state.authData={code:'service_unavailable',message:'sensitive-upstream-server-only-key'};const r=await call();assert.equal(r.status,503);assert.equal(state.failures,0);assert.deepEqual(actions(),['reservar','erro']);assert.doesNotMatch(JSON.stringify(r.data),/sensitive|server-only-key/);assert.equal(r.cookie,null)});
test('provider rate limit preserves Retry-After without charging an attempt',async()=>{state.authStatus=429;state.authData={code:'over_request_rate_limit'};state.authRetryAfter='77';const r=await call();assert.equal(r.status,429);assert.equal(r.retry,'77');assert.equal(state.failures,0)});
test('network failure releases reservation without recording failure',async()=>{state.authError=true;const r=await call();assert.equal(r.status,503);assert.equal(state.failures,0);assert.deepEqual(actions(),['reservar','erro']);assert.equal(r.cookie,null);assert.doesNotMatch(JSON.stringify(r.data)+state.logs.join(''),/sensitive|server-only-key/)});
test('limiter unavailable fails closed before authentication',async()=>{state.rpcError='reservar';const r=await call();assert.equal(r.status,503);assert.equal(state.calls.length,1);assert.equal(state.tokenCalls,0)});
test('failure to finalize does not create a session',async()=>{state.rpcError='sucesso';const r=await call();assert.equal(r.status,503);assert.equal(state.tokenCalls,0);assert.equal(r.cookie,null)});
test('stale attempt response cannot complete a login',async()=>{state.rpcReplies.sucesso={...allowed(),finalized:false};const r=await call();assert.equal(r.status,503);assert.equal(r.cookie,null);assert.equal(state.tokenCalls,0)});
for(const value of [null,{},[],{...allowed(),attempt_id:null},{...allowed(),remaining:6},{...allowed(),retry_after:901},{...allowed(),blocked:'false'}])test('malformed protection fails closed '+JSON.stringify(value),async()=>{state.reserve=value;assert.equal((await call()).status,503);assert.equal(state.tokenCalls,0);assert.equal(state.calls.length,1)});
for(const data of [null,{}, {user:{id:'invalid'}}, {user:{}}])test('malformed authentication response does not create session '+JSON.stringify(data),async()=>{state.authData=data;const r=await call();assert.equal(r.status,503);assert.equal(state.failures,0);assert.equal(r.cookie,null);assert.equal(state.tokenCalls,0)});
test('profile outage after valid credentials does not count as password failure',async()=>{state.profileError=true;const r=await call();assert.equal(r.status,503);assert.equal(state.failures,0);assert.equal(state.tokenCalls,0);assert.equal(r.cookie,null)});
