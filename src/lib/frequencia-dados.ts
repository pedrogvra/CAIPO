import { db, isDatabaseConfigured } from '@/db';
import { historico_diario, pomodoro_sessoes } from '@/db/schema';
import { getSupabaseConnectionStatus, supabaseRpc, supabaseSelect } from '@/lib/supabase-data';
import { and, eq, sql } from 'drizzle-orm';

export type RegistroDiario = { data: string; tempo_total?: number | null; sessoes_concluidas?: number | null };
type RegistroAgregado = Omit<RegistroDiario, 'data'> & { data: string | null };
type Sessao = { created_at: Date | string | null; duracao_real?: number | null; duracao_planejada: number };

export function fusoFrequencia(cabecalho: string | null): string {
  const fuso = cabecalho || process.env.CAIPO_TIMEZONE || 'America/Sao_Paulo';
  if (fuso.length > 100) throw new RangeError('Fuso horário inválido.');
  new Intl.DateTimeFormat('en', { timeZone: fuso });
  return fuso;
}

function agregarSessoes(sessoes: Sessao[], fuso: string): RegistroDiario[] {
  const dias = new Map<string, RegistroDiario>();
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (const sessao of sessoes) {
    if (!sessao.created_at) continue;
    // PostgreSQL's legacy timestamp without zone stores UTC as well.
    const timestamp = typeof sessao.created_at === 'string' && !/(Z|[+-]\d{2}(?::?\d{2})?)$/i.test(sessao.created_at)
      ? `${sessao.created_at}Z` : sessao.created_at;
    const instante = new Date(timestamp);
    if (!Number.isFinite(instante.getTime())) continue;
    const partes = Object.fromEntries(formatter.formatToParts(instante).map(p => [p.type, p.value]));
    const data = `${partes.year}-${partes.month}-${partes.day}`;
    const registro = dias.get(data) ?? { data, tempo_total: 0, sessoes_concluidas: 0 };
    registro.tempo_total = (registro.tempo_total || 0) + (sessao.duracao_real || sessao.duracao_planejada || 0);
    registro.sessoes_concluidas = (registro.sessoes_concluidas || 0) + 1;
    dias.set(data, registro);
  }
  return [...dias.values()];
}

/** The dashboard and frequency page read the same completed-focus history. */
export async function carregarDiasEstudo(usuarioId: string, fuso: string): Promise<RegistroDiario[]> {
  if (getSupabaseConnectionStatus().isConfigured) {
    let agregados: RegistroAgregado[] | null = null;
    try {
      agregados = await supabaseRpc<RegistroAgregado[]>('caipo_frequencia_sessoes_diarias', { p_usuario_id: usuarioId, p_time_zone: fuso });
    } catch { /* Older installations can read completed sessions directly. */ }
    if (agregados !== null && agregados.length > 0) return agregados.filter((r): r is RegistroDiario => r.data !== null);
    if (agregados === null) {
      const sessoes = await supabaseSelect<Sessao[]>('pomodoro_sessoes', {
        select: 'created_at,duracao_real,duracao_planejada', usuario_id: `eq.${usuarioId}`, status: 'eq.concluida', order: 'created_at.asc',
      }) || [];
      if (sessoes.length > 0) return agregarSessoes(sessoes, fuso);
    }
    return await supabaseSelect<RegistroDiario[]>('historico_diario', {
      select: 'data,tempo_total,sessoes_concluidas', usuario_id: `eq.${usuarioId}`, order: 'data.asc',
    }) || [];
  }
  if (!isDatabaseConfigured || !db) throw new Error('Banco não configurado.');
  const agregados = await db.select({
    // Supports both existing timestamptz databases and UTC timestamp columns
    // produced by the original Drizzle schema, independent of the server zone.
    data: sql<string | null>`to_char((CASE WHEN pg_typeof(${pomodoro_sessoes.created_at})::text = 'timestamp with time zone'
      THEN ${pomodoro_sessoes.created_at}::timestamptz AT TIME ZONE ${fuso}
      ELSE (${pomodoro_sessoes.created_at}::timestamp AT TIME ZONE 'UTC') AT TIME ZONE ${fuso} END)::date, 'YYYY-MM-DD')`,
    tempo_total: sql<number>`SUM(COALESCE(NULLIF(${pomodoro_sessoes.duracao_real}, 0), ${pomodoro_sessoes.duracao_planejada}, 0))::float8`,
    sessoes_concluidas: sql<number>`COUNT(*)::float8`,
  }).from(pomodoro_sessoes)
    .where(and(eq(pomodoro_sessoes.usuario_id, usuarioId), eq(pomodoro_sessoes.status, 'concluida')))
    .groupBy(sql`1`).orderBy(sql`1`);
  if (agregados.length > 0) return agregados.filter((r: RegistroAgregado): r is RegistroDiario => r.data !== null);
  return db.select({ data: historico_diario.data, tempo_total: historico_diario.tempo_total, sessoes_concluidas: historico_diario.sessoes_concluidas })
    .from(historico_diario).where(eq(historico_diario.usuario_id, usuarioId));
}
