import { NextRequest, NextResponse } from 'next/server';
import { db, isDatabaseConfigured } from '@/db';
import { ofensiva, historico_diario } from '@/db/schema';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { eq, and, desc } from 'drizzle-orm';
import { getToday } from '@/lib/utils';
import { calcularSequencia } from '@/lib/frequencia';
import { carregarDiasEstudo, fusoFrequencia } from '@/lib/frequencia-dados';

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    const payload = token ? await verifyToken(token) : null;
    if (!payload) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const timeZone = fusoFrequencia(req.headers.get('x-time-zone'));
    const today = getToday(timeZone);
    const records = await carregarDiasEstudo(payload.userId, timeZone);
    const streak = calcularSequencia(records.filter(r => (r.tempo_total || 0) > 0 || (r.sessoes_concluidas || 0) > 0).map(r => r.data), today);
    return NextResponse.json({ streak_atual: streak.current, maior_streak: streak.best, frequencia_ativa: streak.active }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof RangeError) return NextResponse.json({ error: 'Fuso horário inválido.' }, { status: 400 });
    console.error('Ofensiva GET error:', error);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    const payload = await verifyToken(token);
    if (!payload) return NextResponse.json({ error: 'Token inválido.' }, { status: 401 });

    if (!isDatabaseConfigured || !db) {
      return NextResponse.json({ streak_atual: 1, maior_streak: 1 });
    }

    const today = getToday();
    const existing = await db
      .select()
      .from(ofensiva)
      .where(and(eq(ofensiva.usuario_id, payload.userId), eq(ofensiva.data, today)))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json({ streak_atual: existing[0].streak_atual });
    }

    const last = await db
      .select()
      .from(ofensiva)
      .where(eq(ofensiva.usuario_id, payload.userId))
      .orderBy(desc(ofensiva.data))
      .limit(1);

    let streakAtual = 1;
    let maiorStreak = 1;

    if (last.length > 0) {
      const lastDate = new Date(last[0].data);
      const todayDate = new Date(today);
      const diffDays = Math.floor((todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays === 1 && last[0].estudou) {
        streakAtual = (last[0].streak_atual || 0) + 1;
      }
      maiorStreak = Math.max(streakAtual, last[0].maior_streak || 0);
    }

    await db.insert(ofensiva).values({
      usuario_id: payload.userId,
      data: today,
      estudou: true,
      streak_atual: streakAtual,
      maior_streak: maiorStreak,
    });

    const existingHist = await db
      .select()
      .from(historico_diario)
      .where(and(eq(historico_diario.usuario_id, payload.userId), eq(historico_diario.data, today)))
      .limit(1);

    if (existingHist.length === 0) {
      await db.insert(historico_diario).values({
        usuario_id: payload.userId,
        data: today,
      });
    }

    return NextResponse.json({ streak_atual: streakAtual, maior_streak: maiorStreak });
  } catch (err) {
    console.error('Ofensiva POST error:', err);
    return NextResponse.json({ error: 'Erro interno.' }, { status: 500 });
  }
}
