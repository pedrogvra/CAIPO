import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { materias } from '@/db/schema';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { and, eq } from 'drizzle-orm';
import { getSupabaseConnectionStatus, supabaseSelect, supabaseInsert, supabaseUpdate, supabaseDelete } from '@/lib/supabase-data';
import { questionarioConcluido } from '@/lib/questionario-access';

const PRIORIDADES = [5, 10, 15, 20, 25];
const COR_HEXADECIMAL = /^#[0-9A-Fa-f]{6}$/;
const ID_MATERIA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar as matérias.', questionario_pendente: true }, { status: 403 });
    }

    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      const lista = await supabaseSelect<Array<typeof materias.$inferSelect>>('materias', { select: '*', usuario_id: `eq.${payload.userId}` });
      if (!Array.isArray(lista)) throw new Error('Resposta de matérias inválida.');
      return NextResponse.json({ materias: lista });
    }

    if (!db) return NextResponse.json({ error: 'Banco não configurado' }, { status: 500 });
    const lista = await db.select().from(materias).where(eq(materias.usuario_id, payload.userId));
    return NextResponse.json({ materias: lista });
  } catch (err) {
    console.error('Materias GET error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar as matérias.', questionario_pendente: true }, { status: 403 });
    }

    const body: unknown = await req.json().catch(() => null);
    if (!isObject(body) || typeof body.nome !== 'string' || !body.nome.trim() || body.nome.trim().length > 120
      || (body.peso_prioridade !== undefined && (typeof body.peso_prioridade !== 'number' || !PRIORIDADES.includes(body.peso_prioridade)))
      || (body.cor !== undefined && (typeof body.cor !== 'string' || !COR_HEXADECIMAL.test(body.cor)))) {
      return NextResponse.json({ error: 'Informe um nome de matéria de até 120 caracteres, uma prioridade válida e uma cor hexadecimal.' }, { status: 400 });
    }
    const values = {
      usuario_id: payload.userId,
      nome: body.nome.trim(),
      peso_prioridade: body.peso_prioridade as number | undefined ?? 10,
      cor: body.cor as string | undefined ?? '#1E55A8',
    };
    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      const inserted = await supabaseInsert<Array<typeof materias.$inferSelect>>('materias', values, { select: '*' });
      const materia = Array.isArray(inserted) ? inserted[0] : inserted;
      if (!materia) throw new Error('A matéria não foi salva.');
      return NextResponse.json({ materia });
    }

    if (!db) return NextResponse.json({ error: 'Banco não configurado' }, { status: 500 });
    const [materia] = await db.insert(materias).values(values).returning();
    if (!materia) throw new Error('A matéria não foi salva.');

    return NextResponse.json({ materia });
  } catch (err) {
    console.error('Materias POST error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar as matérias.', questionario_pendente: true }, { status: 403 });
    }

    const body: unknown = await req.json().catch(() => null);
    if (!isObject(body) || typeof body.id !== 'string' || !ID_MATERIA.test(body.id)
      || typeof body.cor !== 'string' || !COR_HEXADECIMAL.test(body.cor)
      || typeof body.peso_prioridade !== 'number' || !PRIORIDADES.includes(body.peso_prioridade)) {
      return NextResponse.json({ error: 'Dados de matéria inválidos.' }, { status: 400 });
    }

    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      const updated = await supabaseUpdate<Array<{ id: string; cor: string; peso_prioridade: number }>>(
        'materias',
        { cor: body.cor, peso_prioridade: body.peso_prioridade },
        { id: `eq.${body.id}`, usuario_id: `eq.${payload.userId}`, select: 'id,cor,peso_prioridade' },
      );
      if (!updated?.length) return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 });
      return NextResponse.json({ materia: updated[0] });
    }

    if (!db) return NextResponse.json({ error: 'Banco não configurado' }, { status: 500 });
    const [updated] = await db.update(materias)
      .set({ cor: body.cor, peso_prioridade: body.peso_prioridade })
      .where(and(eq(materias.id, body.id), eq(materias.usuario_id, payload.userId)))
      .returning({ id: materias.id, cor: materias.cor, peso_prioridade: materias.peso_prioridade });
    if (!updated) return NextResponse.json({ error: 'Matéria não encontrada.' }, { status: 404 });
    return NextResponse.json({ materia: updated });
  } catch (err) {
    console.error('Materias PATCH error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar as matérias.', questionario_pendente: true }, { status: 403 });
    }

    const body: unknown = await req.json().catch(() => null);
    if (!isObject(body) || typeof body.id !== 'string' || !ID_MATERIA.test(body.id)) {
      return NextResponse.json({ error: 'Informe uma matéria válida.' }, { status: 400 });
    }
    const { id } = body;
    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      await supabaseDelete('materias', { id: `eq.${id}`, usuario_id: `eq.${payload.userId}` });
      return NextResponse.json({ success: true });
    }

    if (!db) return NextResponse.json({ error: 'Banco não configurado' }, { status: 500 });
    await db.delete(materias).where(and(eq(materias.id, id), eq(materias.usuario_id, payload.userId)));
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Materias DELETE error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
