import { NextRequest, NextResponse } from 'next/server';
import { createToken, verifyToken, getTokenFromCookie } from '@/lib/auth';
import { clearSessionCookie, sessionCookieOptions } from '@/lib/session-cookie';
import { getSupabaseConnectionStatus, supabaseSelect } from '@/lib/supabase-data';

function reply(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    if (!token) {
      return reply({ usuario: null });
    }

    const payload = await verifyToken(token);
    if (!payload) {
      const response = reply({ usuario: null }, 401);
      clearSessionCookie(response, req);
      return response;
    }

    const { isConfigured } = getSupabaseConnectionStatus();
    if (!isConfigured) {
      return reply({ error: 'Não foi possível conectar ao Supabase.' }, 503);
    }

    const usuarios = await supabaseSelect<Array<{ id: string; nome: string | null; email: string | null; primeiro_acesso: boolean }>>(
      'usuarios',
      { select: 'id,nome,email,primeiro_acesso', id: `eq.${payload.userId}` }
    );

    if (!Array.isArray(usuarios)) {
      throw new Error('Invalid profile storage response.');
    }
    if (usuarios.length === 0) {
      const response = reply({ usuario: null }, 401);
      clearSessionCookie(response, req);
      return response;
    }
    const usuario = usuarios[0];
    if (usuarios.length !== 1 || !usuario || usuario.id !== payload.userId) {
      throw new Error('Invalid profile storage response.');
    }

    const response = reply({ usuario });
    if (payload.exp - Date.now() / 1000 < 7 * 86400) {
      const renewed = await createToken({
        userId: usuario.id,
        email: usuario.email || payload.email,
        nome: usuario.nome || payload.nome,
        primeiro_acesso: usuario.primeiro_acesso,
      });
      response.cookies.set('caipo_token', renewed, sessionCookieOptions(req));
    }
    return response;
  } catch (err) {
    console.error('Me error:', err);
    return reply({ error: 'Não foi possível verificar sua sessão agora.' }, 503);
  }
}
