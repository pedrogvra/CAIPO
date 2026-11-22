import { NextRequest, NextResponse } from 'next/server';
import { createToken } from '@/lib/auth';
import { sessionCookieOptions } from '@/lib/session-cookie';
import { getSupabaseConnectionStatus, supabaseSelect, supabaseUpdate } from '@/lib/supabase-data';
import { questionarioConcluido } from '@/lib/questionario-access';
import { getLoginLimiter, type LoginLimit } from '@/lib/login-rate-limit';

function reply(data: Record<string, unknown>, status = 200, protection?: LoginLimit) {
  const response = NextResponse.json({ ...data, ...(protection ? { aguardeSegundos: protection.retry_after, tentativasRestantes: protection.remaining, bloqueado: protection.blocked } : {}) }, { status, headers: { 'Cache-Control': 'no-store' } });
  if (protection && protection.retry_after > 0) response.headers.set('Retry-After', String(protection.retry_after));
  return response;
}

function blocked(protection: LoginLimit) {
  return reply({ error: protection.blocked ? 'Limite de tentativas atingido. Aguarde para tentar novamente ou recupere sua senha.' : 'Aguarde um pouco antes de tentar entrar novamente.' }, 429, protection);
}

export async function POST(req: NextRequest) {
  let limiter: ReturnType<typeof getLoginLimiter> = null;
  let attempt: string | null = null;
  try {
    const origin = req.headers.get('origin');
    if (req.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(req.url).origin)) return reply({ error: 'Esta solicitação não é permitida.' }, 403);
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply({ error: 'Envie os dados de acesso em formato válido.' }, 415);
    const body: unknown = await req.json().catch(() => null);
    if (typeof body !== 'object' || body === null || !('email' in body) || !('senha' in body)
      || typeof body.email !== 'string' || typeof body.senha !== 'string' || body.email.length > 254 || body.senha.length === 0 || body.senha.length > 1024
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) return reply({ error: 'Informe um e-mail e uma senha válidos.' }, 400);
    const email = body.email.trim().toLowerCase();
    const senha = body.senha;
    limiter = getLoginLimiter(email);
    if (!limiter) return reply({ error: 'O acesso está temporariamente indisponível. Tente novamente mais tarde.' }, 503);
    const reservation = await limiter.reserve();
    if (!reservation.allowed) return blocked(reservation);
    attempt = reservation.attempt_id;
    const response = await fetch(`${limiter.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: {
        apikey: limiter.key,
        Authorization: `Bearer ${limiter.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        password: senha,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const authCode = typeof data?.code === 'string' ? data.code : data?.error_code;
      const credentialsInvalid = (response.status === 400 || response.status === 401) && authCode === 'invalid_credentials';
      const protection = await limiter.finish(attempt!, credentialsInvalid ? 'falhou' : 'erro');
      attempt = null;
      if (protection.blocked) return blocked(protection);
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'));
        return blocked({ ...protection, retry_after: Number.isInteger(seconds) && seconds > 0 ? Math.min(900, seconds) : 60 });
      }
      return reply({ error: credentialsInvalid ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar agora. Verifique seu acesso ou tente novamente mais tarde.' }, credentialsInvalid ? 401 : 503, protection);
    }

    const user = data?.user as { id?: string; email?: string; user_metadata?: { nome?: string } } | undefined;
    if (typeof user?.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)) throw new Error('Invalid authentication response.');
    await limiter.finish(attempt!, 'sucesso');
    attempt = null;

    const { isConfigured } = getSupabaseConnectionStatus();
    let primeiroAcesso = true;
    let nomeUsuario = user.user_metadata?.nome?.trim() || user.email?.split('@')[0] || 'Usuário';

    if (isConfigured) {
      const usuarios = await supabaseSelect<Array<{ nome: string | null; email: string | null; primeiro_acesso: boolean }>>(
        'usuarios',
        { select: 'nome,email,primeiro_acesso', id: `eq.${user.id}` }
      );
      if (usuarios?.[0]) {
        primeiroAcesso = usuarios[0].primeiro_acesso;
        nomeUsuario = usuarios[0].nome?.trim() || nomeUsuario;
      }

      if (primeiroAcesso && await questionarioConcluido(user.id)) {
        await supabaseUpdate('usuarios', { primeiro_acesso: false }, { id: `eq.${user.id}` });
        primeiroAcesso = false;
      }
    }

    const token = await createToken({ userId: user.id, email: user.email || email.toLowerCase(), nome: nomeUsuario, primeiro_acesso: primeiroAcesso });

    const responsePayload = reply({
      usuario: {
        id: user.id,
        nome: nomeUsuario,
        email: user.email || email.toLowerCase(),
        primeiro_acesso: primeiroAcesso,
      },
    });
    responsePayload.cookies.set('caipo_token', token, sessionCookieOptions(req));
    return responsePayload;
  } catch {
    if (limiter && attempt) {
      try { await limiter.finish(attempt, 'erro'); } catch { /* Uma reserva pendente expira no banco em 30 segundos. */ }
    }
    console.error('Login unavailable: authentication or protection request failed.');
    return reply({ error: 'Não foi possível entrar agora. Tente novamente em alguns instantes.' }, 503);
  }
}
