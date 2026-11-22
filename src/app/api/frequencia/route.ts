import { NextRequest, NextResponse } from 'next/server';
import { db, isDatabaseConfigured } from '@/db';
import { cronograma_sessoes, cronogramas } from '@/db/schema';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { getSupabaseConnectionStatus, supabaseSelect } from '@/lib/supabase-data';
import { and, eq, isNotNull, desc } from 'drizzle-orm';
import { getToday } from '@/lib/utils';
import { calcularSequencia } from '@/lib/frequencia';
import { carregarDiasEstudo, fusoFrequencia, type RegistroDiario } from '@/lib/frequencia-dados';

const DAY_NAMES = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function startOfWeek(date: string) {
  const value = new Date(`${date}T00:00:00.000Z`);
  const day = value.getUTCDay();
  value.setUTCDate(value.getUTCDate() - (day === 0 ? 6 : day - 1));
  return value;
}

function dateKey(value: Date) {
  return value.toISOString().slice(0, 10);
}

function weekKeys(start: Date) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return dateKey(date);
  });
}

function buildSummary(records: RegistroDiario[], plannedDays: number[], plannedActivities: number | null, today: string) {
  const currentStart = startOfWeek(today);
  const previousStart = new Date(currentStart);
  previousStart.setUTCDate(previousStart.getUTCDate() - 7);
  const currentKeys = weekKeys(currentStart);
  const previousKeys = weekKeys(previousStart);
  const byDate = new Map(records.map((record) => [record.data, record]));
  const currentMinutes = currentKeys.map((key) => byDate.get(key)?.tempo_total || 0);
  const previousMinutes = previousKeys.reduce((total, key) => total + (byDate.get(key)?.tempo_total || 0), 0);
  const studiedDays = currentMinutes.filter((minutes) => minutes > 0).length;
  const plannedCount = plannedActivities ?? plannedDays.length;
  const completedActivities = currentKeys.reduce((total, key) => total + (byDate.get(key)?.sessoes_concluidas || 0), 0);
  const routinePercent = plannedActivities !== null
    ? Math.min(100, Math.round((completedActivities / Math.max(plannedCount, 1)) * 100))
    : null;
  const hasHistory = records.some((record) => (record.tempo_total || 0) > 0 || (record.sessoes_concluidas || 0) > 0);
  const streaks = calcularSequencia(records.filter(r => (r.tempo_total || 0) > 0 || (r.sessoes_concluidas || 0) > 0).map(r => r.data), today);
  const currentTotal = currentMinutes.reduce((total, minutes) => total + minutes, 0);
  const difference = currentTotal - previousMinutes;

  return {
    has_history: hasHistory,
    streak: streaks,
    week: currentKeys.map((date, index) => ({ date, label: DAY_NAMES[index], studied: currentMinutes[index] > 0, minutes: currentMinutes[index] })),
    stats: {
      studied_days: studiedDays,
      total_minutes: currentTotal,
      routine_percent: routinePercent,
      pomodoros: currentKeys.reduce((total, key) => total + (byDate.get(key)?.sessoes_concluidas || 0), 0),
    },
    previous_week_minutes: previousMinutes,
    difference_minutes: difference,
  };
}

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });

    const timeZone = fusoFrequencia(req.headers.get('x-time-zone'));
    const today = getToday(timeZone);
    const records = await carregarDiasEstudo(payload.userId, timeZone);
    let plannedDays: number[] = [];
    let plannedActivities: number | null = null;

    if (getSupabaseConnectionStatus().isConfigured) {
      const cronogramasDoUsuario = await supabaseSelect<Array<{ id: string; dias_disponiveis?: number[] | null }>>('cronogramas', { select: 'id,dias_disponiveis', usuario_id: `eq.${payload.userId}`, updated_at: 'not.is.null', order: 'updated_at.desc', limit: 1 }) || [];
      if (cronogramasDoUsuario[0]) {
        plannedDays = Array.isArray(cronogramasDoUsuario[0].dias_disponiveis) ? cronogramasDoUsuario[0].dias_disponiveis.map((day) => (day + 6) % 7) : [];
        const sessoesPlanejadas = await supabaseSelect<Array<{ dia_semana?: number; tipo?: string | null }>>('cronograma_sessoes', { select: 'dia_semana,tipo', cronograma_id: `eq.${cronogramasDoUsuario[0].id}` }) || [];
        plannedActivities = sessoesPlanejadas.filter((session) => session.tipo !== 'pausa').length;
      }
    } else if (isDatabaseConfigured && db) {
      const [cronograma] = await db.select({ id: cronogramas.id, dias_disponiveis: cronogramas.dias_disponiveis }).from(cronogramas).where(and(eq(cronogramas.usuario_id, payload.userId), isNotNull(cronogramas.updated_at))).orderBy(desc(cronogramas.updated_at)).limit(1);
      if (cronograma) {
        const dias = Array.isArray(cronograma.dias_disponiveis) ? cronograma.dias_disponiveis as number[] : [];
        plannedDays = dias.map((day: number) => (Number(day) + 6) % 7);
        const sessoes: Array<{ dia_semana: number; tipo: string | null }> = await db.select({ dia_semana: cronograma_sessoes.dia_semana, tipo: cronograma_sessoes.tipo }).from(cronograma_sessoes).where(eq(cronograma_sessoes.cronograma_id, cronograma.id));
        const sessoesDeEstudo = sessoes.filter((session) => session.tipo !== 'pausa');
        plannedActivities = sessoesDeEstudo.length;
        if (plannedDays.length === 0) plannedDays = [...new Set(sessoesDeEstudo.map((session) => (session.dia_semana + 6) % 7))];
      }
    }

    return NextResponse.json(buildSummary(records, plannedDays, plannedActivities, today), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: 'Fuso horário inválido.' }, { status: 400 });
    console.error('Frequencia GET error:', error);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
