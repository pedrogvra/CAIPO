import { pool } from '@/db';
import { getSupabaseConnectionStatus, supabaseSelect } from '@/lib/supabase-data';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    if (getSupabaseConnectionStatus().isConfigured) {
      const rows = await supabaseSelect<unknown>('usuarios', { select: 'id', limit: 0 }, AbortSignal.timeout(4000));
      if (!Array.isArray(rows)) throw new Error('Resposta inválida.');
    } else {
      if (!pool) throw new Error('Banco indisponível.');
      await pool.query('select 1');
    }
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
