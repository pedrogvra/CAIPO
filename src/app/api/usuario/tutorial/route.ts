import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie, verifyToken } from '@/lib/auth';
import { questionarioConcluido } from '@/lib/questionario-access';
import { getSupabaseConnectionStatus, supabaseSelect, supabaseUpdate } from '@/lib/supabase-data';
import { db, isDatabaseConfigured } from '@/db';
import { usuarios } from '@/db/schema';
import { and, eq, ne } from 'drizzle-orm';

type StatusTutorial = 'pendente' | 'dispensado' | 'concluido';
type Registro = { id: string; tutorial_status: StatusTutorial };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const statusValido = (value: unknown): value is StatusTutorial => value === 'pendente' || value === 'dispensado' || value === 'concluido';

async function ler(usuarioId: string): Promise<Registro | null> {
  const rows = getSupabaseConnectionStatus().isConfigured
    ? await supabaseSelect<Registro[]>('usuarios', { select: 'id,tutorial_status', id: `eq.${usuarioId}`, limit: 1 })
    : isDatabaseConfigured && db
      ? await db.select({ id: usuarios.id, tutorial_status: usuarios.tutorial_status }).from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1)
      : null;
  if (rows === null) throw new Error('Storage unavailable');
  if (!Array.isArray(rows) || rows.length > 1) throw new Error('Invalid tutorial state');
  if (!rows.length) return null;
  if (rows[0].id !== usuarioId || !statusValido(rows[0].tutorial_status)) throw new Error('Invalid tutorial owner');
  return rows[0];
}

async function executar(req: NextRequest, alterar: boolean) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    const usuario = token ? await verifyToken(token) : null;
    if (!usuario) return reply({ error: 'Entre na sua conta para acessar o tutorial.' }, 401);
    if (alterar) {
      if (req.headers.get('sec-fetch-site') === 'cross-site' || (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)) return reply({ error: 'Solicitação não permitida.' }, 403);
      if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return reply({ error: 'Envie uma opção válida.' }, 415);
    }
    if (!await questionarioConcluido(usuario.userId)) return reply({ error: 'Conclua seu perfil inicial para conhecer os recursos do aplicativo.' }, 403);
    let desejado: 'dispensado' | 'concluido' | null = null;
    if (alterar) {
      if (Number(req.headers.get('content-length') || 0) > 500) return reply({ error: 'Envie apenas o estado do tutorial.' }, 413);
      const raw = await req.text();
      if (raw.length > 500) return reply({ error: 'Envie apenas o estado do tutorial.' }, 413);
      let body: unknown;
      try { body = JSON.parse(raw); } catch { return reply({ error: 'Envie uma opção válida.' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || !('status' in body) || (body.status !== 'dispensado' && body.status !== 'concluido')) return reply({ error: 'Escolha uma opção válida do tutorial.' }, 400);
      desejado = body.status;
    }
    const atual = await ler(usuario.userId);
    if (!atual) return reply({ error: 'Conta não encontrada.' }, 404);
    if (!desejado || atual.tutorial_status === 'concluido' || atual.tutorial_status === desejado) return reply({ status: atual.tutorial_status });
    if (getSupabaseConnectionStatus().isConfigured) {
      await supabaseUpdate<Registro[]>('usuarios', { tutorial_status: desejado }, {
        id: `eq.${usuario.userId}`, select: 'id,tutorial_status',
        ...(desejado === 'dispensado' ? { tutorial_status: 'neq.concluido' } : {}),
      });
    } else if (isDatabaseConfigured && db) {
      await db.update(usuarios).set({ tutorial_status: desejado }).where(and(eq(usuarios.id, usuario.userId), ...(desejado === 'dispensado' ? [ne(usuarios.tutorial_status, 'concluido')] : [])));
    } else throw new Error('Storage unavailable');
    // A simultaneous completion takes precedence over dismissing a replay.
    const salvo = await ler(usuario.userId);
    if (!salvo || (salvo.tutorial_status !== desejado && salvo.tutorial_status !== 'concluido')) throw new Error('Tutorial state was not saved');
    return reply({ status: salvo.tutorial_status });
  } catch {
    return reply({ error: 'Não foi possível salvar ou consultar sua apresentação. Tente novamente.' }, 503);
  }
}

export async function GET(req: NextRequest) { return executar(req, false); }
export async function PATCH(req: NextRequest) { return executar(req, true); }
