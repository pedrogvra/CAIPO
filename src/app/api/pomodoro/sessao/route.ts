import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/db';
import { verifyToken, getTokenFromCookie } from '@/lib/auth';
import { fusoFrequencia } from '@/lib/frequencia-dados';
import { getSupabaseConnectionStatus, supabaseRpc } from '@/lib/supabase-data';
import { questionarioConcluido } from '@/lib/questionario-access';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STATUS = new Set(['concluida', 'interrompida', 'andamento']);
const textoOpcional = (valor: unknown, limite: number) =>
  valor == null || typeof valor === 'string' && valor.length <= limite;
const erro = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function POST(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) return erro('Não autenticado.', 401);
    const payload = await verifyToken(token);
    if (!payload) return erro('Token inválido.', 401);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return erro('Informe uma sessão válida.', 400);
    const { sessao_id, usuario_id, materia_id, materia_nome, duracao_planejada, duracao_real,
      status = 'andamento', motivo_pausa, time_zone } = body;

    if (usuario_id !== undefined && usuario_id !== payload.userId) return erro('A conta da sessão mudou.', 403);
    if (sessao_id != null && (typeof sessao_id !== 'string' || !UUID.test(sessao_id))
      || materia_id != null && (typeof materia_id !== 'string' || !UUID.test(materia_id))
      || !textoOpcional(materia_nome, 200) || !textoOpcional(motivo_pausa, 200)
      || !Number.isInteger(duracao_planejada) || duracao_planejada < 1 || duracao_planejada > 1440
      || duracao_real != null && (!Number.isInteger(duracao_real) || duracao_real < 0 || duracao_real > duracao_planejada)
      || !STATUS.has(status)) {
      return erro('Informe uma sessão válida.', 400);
    }
    if (time_zone != null && typeof time_zone !== 'string') return erro('Fuso horário inválido.', 400);
    let fuso: string;
    try { fuso = fusoFrequencia(time_zone ?? null); } catch { return erro('Fuso horário inválido.', 400); }

    if (!await questionarioConcluido(payload.userId)) {
      return NextResponse.json({ error: 'Conclua o questionário para usar o Pomodoro.', questionario_pendente: true }, { status: 403 });
    }

    const parametros = {
      p_id: sessao_id ?? randomUUID(), p_usuario: payload.userId,
      p_materia_id: materia_id ?? null, p_materia_nome: materia_nome?.trim() || null,
      p_planejada: duracao_planejada, p_real: duracao_real ?? null, p_status: status,
      p_motivo: motivo_pausa?.trim() || null, p_fuso: fuso,
    };
    if (getSupabaseConnectionStatus().isConfigured) {
      return NextResponse.json(await supabaseRpc('caipo_registrar_pomodoro', parametros));
    }
    if (!pool) return erro('Banco não configurado.', 503);

    const { rows } = await pool.query(
      'SELECT public.caipo_registrar_pomodoro($1, $2, $3, $4, $5, $6, $7, $8, $9) AS resultado',
      Object.values(parametros),
    );
    return NextResponse.json(rows[0].resultado);
  } catch {
    console.error('Não foi possível gravar a sessão do Pomodoro.');
    return erro('Não foi possível gravar a sessão do Pomodoro.', 503);
  }
}
