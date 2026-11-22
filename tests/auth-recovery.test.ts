import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { NextResponse } from 'next/server';
import ts from 'typescript';
import { validarSenha } from '../src/lib/validacaoSenha';

function compile(path: string) {
  return ts.transpileModule(readFileSync(path, 'utf8'), {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
}

const routeSource = compile('src/app/api/auth/recuperar-senha/route.ts');
const pageSource = compile('src/app/(auth)/redefinir-senha/page.tsx');

function createRoute(appUrl?: string, providerStatus = 200) {
  const requests: Request[] = [];
  const exports = {} as typeof import('../src/app/api/auth/recuperar-senha/route');
  runInNewContext(routeSource, {
    exports, URL, AbortSignal,
    require: () => ({ NextResponse }),
    process: { env: {
      NEXT_PUBLIC_SUPABASE_URL: 'https://auth.example.test',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fake-publishable-key',
      NEXT_PUBLIC_APP_URL: appUrl,
    } },
    console: { error: () => {} },
    fetch: async (url: URL, options: RequestInit) => {
      requests.push(new Request(url, options));
      return Response.json({}, { status: providerStatus });
    },
  });
  return {
    requests,
    post: async (origin: string, email: string) => {
      const req = { nextUrl: new URL(origin), json: async () => ({ email }) };
      return exports.POST(req as Parameters<typeof exports.POST>[0]);
    },
  };
}

test('recovery uses the configured public origin and normalizes the e-mail', async () => {
  const { post, requests } = createRoute('https://caipo.example.test');
  const response = await post('http://localhost:3007', '   ESTUDANTE@EXAMPLE.TEST  ');
  assert.equal(response.status, 200);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].headers.get('apikey'), 'fake-publishable-key');
  assert.equal(new URL(requests[0].url).searchParams.get('redirect_to'), 'https://caipo.example.test/redefinir-senha');
  assert.deepEqual(await requests[0].json(), { email: 'estudante@example.test' });
});

test('recovery on localhost keeps the preview port', async () => {
  const { post, requests } = createRoute('http://localhost:3000');
  assert.equal((await post('http://localhost:3007', 'estudante@example.test')).status, 200);
  assert.equal(new URL(requests[0].url).searchParams.get('redirect_to'), 'http://localhost:3007/redefinir-senha');
});

test('recovery leaves unconfigured web origins out of the Supabase redirect', async () => {
  const unconfigured = createRoute();
  assert.equal((await unconfigured.post('https://unconfigured.example.test', 'estudante@example.test')).status, 200);
  assert.equal(new URL(unconfigured.requests[0].url).searchParams.has('redirect_to'), false);
});

test('recovery reports provider limits with a retry message', async () => {
  const limited = createRoute('https://caipo.example.test', 429);
  const response = await limited.post('https://caipo.example.test', 'estudante@example.test');
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /Aguarde/);
});

type Element = { type: unknown; props: Record<string, unknown> };

function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== 'object' || node === null || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

function createResetPage(hash: string) {
  let cursor = 0;
  const states: unknown[] = [];
  const effects: Array<() => () => void> = [];
  const sessions: unknown[] = [];
  const passwords: unknown[] = [];
  const cleaned: string[] = [];
  const exports: { default?: () => unknown } = {};
  const useState = (value: unknown) => {
    const index = cursor++;
    if (!(index in states)) states[index] = value;
    return [states[index], (next: unknown) => { states[index] = next; }];
  };
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react: { useState, useRef: (value: unknown) => useState({ current: value })[0], useEffect: (effect: () => () => void) => effects.push(effect) },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/utils/supabase/client': { createRecoveryClient: () => ({ auth: {
      setSession: async (value: unknown) => { sessions.push(value); return { data: { session: {} }, error: null }; },
      updateUser: async (value: unknown) => { passwords.push(value); return { error: null }; },
      signOut: async () => ({}),
    } }) },
    '@/lib/validacaoSenha': { validarSenha },
    'next/link': 'link',
    '@/components/auth/AuthPasswordField': 'password-field',
    '@/components/auth/AuthTitle': 'auth-title',
    '@/components/auth/AuthLayout': 'auth-layout',
    '@/components/layout/Carregamento': { Spinner: 'spinner' },
  };
  runInNewContext(pageSource, {
    exports, URLSearchParams,
    require: (name: string) => dependencies[name],
    window: {
      location: { hash, search: '', pathname: '/redefinir-senha' },
      history: { replaceState: (_state: unknown, _title: string, path: string) => cleaned.push(path) },
      setTimeout, clearTimeout,
    },
  });
  const render = () => { cursor = 0; return elements(exports.default!()); };
  return {
    render, sessions, passwords, cleaned,
    async mount() {
      render();
      const cleanup = effects[0]();
      await new Promise<void>(resolve => setImmediate(resolve));
      cleanup();
    },
  };
}

test('a reset link initializes one isolated session and updates the password through it', async () => {
  const page = createResetPage('#type=recovery&access_token=fixture-access&refresh_token=fixture-refresh');
  await page.mount();
  const fields = page.render().filter(node => node.type === 'password-field');
  assert.equal(fields.length, 2);
  for (const field of fields) (field.props.onChange as (value: string) => void)('SenhaFicticia42');
  const form = page.render().find(node => node.type === 'form');
  assert.ok(form);
  await (form.props.onSubmit as (event: { preventDefault: () => void }) => Promise<void>)({ preventDefault: () => {} });
  assert.equal(page.sessions.length, 1);
  assert.deepEqual(page.cleaned, ['/redefinir-senha']);
  assert.equal(JSON.stringify(page.passwords), JSON.stringify([{ password: 'SenhaFicticia42' }]));
  assert.ok(page.render().some(node => node.props.title === 'Senha redefinida'));
});

test('opening the reset page without a recovery link never initializes a session', async () => {
  const page = createResetPage('');
  await page.mount();
  assert.equal(page.sessions.length, 0);
  assert.ok(page.render().some(node => node.props.href === '/recuperar-senha'));
});
