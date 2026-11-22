import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { NextRequest, NextResponse } from 'next/server';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('src/app/api/pomodoro/sessao/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const usuario = '10000000-0000-4000-8000-000000000001';
const id = '20000000-0000-4000-8000-000000000001';

function fixture() {
  const chamadas: { nome: string; params: Record<string, unknown> }[] = [];
  const exports = {} as { POST: (req: NextRequest) => Promise<NextResponse> };
  const deps = {
    'node:crypto': { randomUUID: () => id },
    'next/server': { NextResponse },
    '@/db': { pool: null },
    '@/lib/auth': { getTokenFromCookie: () => 'fake', verifyToken: async () => ({ userId: usuario }) },
    '@/lib/frequencia-dados': { fusoFrequencia: (fuso: string | null) => fuso ?? 'America/Sao_Paulo' },
    '@/lib/questionario-access': { questionarioConcluido: async () => true },
    '@/lib/supabase-data': {
      getSupabaseConnectionStatus: () => ({ isConfigured: true }),
      supabaseRpc: async (nome: string, params: Record<string, unknown>) => {
        chamadas.push({ nome, params });
        return { sessao: { id: params.p_id }, frequencia_ativa: true };
      },
    },
  };
  runInNewContext(source, { exports, require: (name: keyof typeof deps) => deps[name], console });
  return {
    chamadas,
    enviar: (campos: Record<string, unknown>) => exports.POST(new NextRequest('http://localhost/api/pomodoro/sessao', {
      method: 'POST',
      body: JSON.stringify({ duracao_planejada: 25, duracao_real: 25, status: 'concluida', ...campos }),
    })),
  };
}

test('conclusão e nova tentativa passam o mesmo identificador à operação atômica', async () => {
  const f = fixture();
  const primeira = await f.enviar({ sessao_id: id });
  const segunda = await f.enviar({ sessao_id: id });
  assert.equal(primeira.status, 200);
  assert.equal(segunda.status, 200);
  assert.deepEqual(await primeira.json(), { sessao: { id }, frequencia_ativa: true });
  assert.deepEqual(f.chamadas.map(c => [c.nome, c.params.p_id, c.params.p_usuario]), [
    ['caipo_registrar_pomodoro', id, usuario], ['caipo_registrar_pomodoro', id, usuario],
  ]);
});

test('não envia um registro para outra conta ou com duração inválida', async () => {
  const f = fixture();
  assert.equal((await f.enviar({ usuario_id: 'outra-conta' })).status, 403);
  assert.equal((await f.enviar({ duracao_real: 30 })).status, 400);
  assert.equal((await f.enviar({ sessao_id: 'inválido' })).status, 400);
  assert.equal(f.chamadas.length, 0);
});

test('preserva clientes antigos e registros interrompidos antes do primeiro minuto', async () => {
  const f = fixture();
  assert.equal((await f.enviar({ status: 'interrompida', duracao_real: 0 })).status, 200);
  assert.equal(f.chamadas[0].params.p_id, id);
  assert.equal(f.chamadas[0].params.p_real, 0);
});
