import { NextRequest, NextResponse } from 'next/server';
import { db, isDatabaseConfigured } from '@/db';
import { cronogramas, cronograma_sessoes } from '@/db/schema';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { getSupabaseConnectionStatus, supabaseRpc, supabaseSelect } from '@/lib/supabase-data';
import { questionarioConcluido } from '@/lib/questionario-access';
import { CronogramaInputError, validateCronogramaInput } from '@/lib/cronograma-persistence';
import type { Cronograma, CronogramaSessao } from '@/types/cronograma';
import { and, eq, desc, isNotNull, ne, sql } from 'drizzle-orm';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readCronogramas(value: unknown, userId: string): Cronograma[] {
  if (!Array.isArray(value) || !value.every(row => isRecord(row)
    && typeof row.id === 'string' && row.id.length > 0 && row.usuario_id === userId
    && typeof row.nome === 'string'
    && (row.dias_disponiveis == null || (Array.isArray(row.dias_disponiveis)
      && row.dias_disponiveis.every(day => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6))))) {
    throw new Error('Resposta de cronogramas inválida.');
  }
  return value as Cronograma[];
}

function readSessoes(value: unknown, cronogramaId: string): CronogramaSessao[] {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!Array.isArray(value) || !value.every(row => isRecord(row)
    && typeof row.id === 'string' && row.id.length > 0 && row.cronograma_id === cronogramaId
    && typeof row.materia === 'string' && row.materia.trim().length > 0
    && typeof row.dia_semana === 'number' && Number.isInteger(row.dia_semana) && row.dia_semana >= 0 && row.dia_semana <= 6
    && typeof row.horario_inicio === 'string' && time.test(row.horario_inicio)
    && typeof row.horario_fim === 'string' && time.test(row.horario_fim) && row.horario_fim > row.horario_inicio
    && (row.tipo == null || (typeof row.tipo === 'string' && ['estudo', 'revisao', 'pausa', 'atividade_fixa'].includes(row.tipo))))) {
    throw new Error('Resposta de sessões do cronograma inválida.');
  }
  return value as CronogramaSessao[];
}

function confirmarCronogramaSalvo(saved: unknown, userId: string, settings: Record<string, unknown>) {
  const [cronograma] = readCronogramas([saved], userId);
  if (!isRecord(saved) || typeof saved.updated_at !== 'string' || !Number.isFinite(Date.parse(saved.updated_at))
    || Object.entries(settings).some(([key, value]) => JSON.stringify(saved[key]) !== JSON.stringify(value))) {
    throw new Error('O banco não confirmou o cronograma salvo.');
  }
  return cronograma;
}

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });
    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para acessar o cronograma.', questionario_pendente: true }, { status: 403 });
    }

    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      const lista = readCronogramas(await supabaseSelect<unknown>('cronogramas', {
        select: '*',
        usuario_id: `eq.${payload.userId}`,
        updated_at: 'not.is.null',
        order: 'updated_at.desc',
        limit: 1,
      }), payload.userId);

      if (lista.length === 0) return NextResponse.json({ cronograma: null });

      const ultimo = lista[0];
      const sessoes = readSessoes(await supabaseSelect<unknown>('cronograma_sessoes', {
        select: '*',
        cronograma_id: `eq.${ultimo.id}`,
      }), ultimo.id);

      return NextResponse.json({ cronograma: { ...ultimo, sessoes } });
    }

    if (!isDatabaseConfigured || !db) {
      return NextResponse.json(
        { error: 'Não foi possível carregar o cronograma porque o banco de dados não está configurado.' },
        { status: 503 },
      );
    }

    const lista = readCronogramas(await db
      .select()
      .from(cronogramas)
      .where(and(eq(cronogramas.usuario_id, payload.userId), isNotNull(cronogramas.updated_at)))
      .orderBy(desc(cronogramas.updated_at))
      .limit(1), payload.userId);

    if (lista.length === 0) return NextResponse.json({ cronograma: null });

    const ultimo = lista[0];
    const sessoes = readSessoes(await db
      .select()
      .from(cronograma_sessoes)
      .where(eq(cronograma_sessoes.cronograma_id, ultimo.id)), ultimo.id);

    return NextResponse.json({ cronograma: { ...ultimo, sessoes } });
  } catch (err) {
    console.error('Cronograma GET error:', err);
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
      return NextResponse.json({ error: 'Conclua o questionário para acessar o cronograma.', questionario_pendente: true }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Envie dados de cronograma válidos.' }, { status: 400 });
    }
    const { sessoes, materias, ...settings } = validateCronogramaInput(body);
    const values = { ...settings, usuario_id: payload.userId };
    const sessionValues = (id: string) => sessoes.map(session => ({ ...session, cronograma_id: id }));

    const { isConfigured } = getSupabaseConnectionStatus();
    if (isConfigured) {
      const functionName = materias ? 'caipo_substituir_cronograma_com_materias' : 'caipo_substituir_cronograma';
      const saved = await supabaseRpc<unknown>(functionName, {
        p_usuario_id: payload.userId, p_config: settings, p_sessoes: sessoes, ...(materias ? { p_materias: materias } : {}),
      });
      const cronograma = confirmarCronogramaSalvo(saved, payload.userId, settings);
      return NextResponse.json({ cronograma });
    }

    if (!isDatabaseConfigured || !db) {
      return NextResponse.json(
        { error: 'Não foi possível salvar o cronograma porque o banco de dados não está configurado.' },
        { status: 503 },
      );
    }

    if (materias) {
      const { rows }: { rows: { cronograma: unknown }[] } = await db.execute(sql`SELECT public.caipo_substituir_cronograma_com_materias(
        ${payload.userId}::uuid, ${JSON.stringify(settings)}::jsonb, ${JSON.stringify(sessoes)}::jsonb, ${JSON.stringify(materias)}::jsonb
      ) AS cronograma`);
      const cronograma = confirmarCronogramaSalvo(rows[0]?.cronograma, payload.userId, settings);
      return NextResponse.json({ cronograma });
    }

    const cronograma = await db.transaction(async (tx: typeof db) => {
      await tx.execute(sql`select pg_catalog.pg_advisory_xact_lock(1128352078, pg_catalog.hashtext(${payload.userId}))`);
      const [created] = await tx.insert(cronogramas).values({ ...values, updated_at: new Date() }).returning();
      if (!created?.id) throw new Error('Não foi possível criar o cronograma.');
      await tx.insert(cronograma_sessoes).values(sessionValues(created.id));
      await tx.delete(cronogramas).where(and(
        eq(cronogramas.usuario_id, payload.userId), ne(cronogramas.id, created.id),
      ));
      return created;
    });
    return NextResponse.json({ cronograma });
  } catch (err) {
    if (err instanceof CronogramaInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error('Cronograma POST error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
