import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie, verifyToken } from '@/lib/auth';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICO_INDISPONIVEL = 'Não foi possível excluir sua conta agora. Tente novamente mais tarde.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function respostaErro(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function encerrarSessao(response: NextResponse, req: NextRequest, supabaseUrl: string) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    expires: new Date(0),
    maxAge: 0,
    path: '/',
  };
  response.cookies.set('caipo_token', '', options);
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  const cookieNames = (req.headers.get('cookie') || '').split(';').map(cookie => cookie.trim().split('=')[0]);
  for (const name of cookieNames) {
    if (name === storageKey || (name.startsWith(`${storageKey}.`) && /^\d+$/.test(name.slice(storageKey.length + 1)))) {
      response.cookies.set(name, '', options);
    }
  }
  return response;
}

/** Deletes only the authenticated account; related rows are removed by database cascades. */
export async function DELETE(req: NextRequest) {
  try {
    const token = getTokenFromCookie(req.headers.get('cookie'));
    const payload = token ? await verifyToken(token) : null;
    if (!payload || typeof payload.userId !== 'string' || !UUID.test(payload.userId)) {
      return respostaErro('Entre na sua conta novamente para continuar.', 401);
    }

    const origin = req.headers.get('origin');
    if (req.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(req.url).origin)) {
      return respostaErro('Esta solicitação não é permitida.', 403);
    }
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return respostaErro('Envie a confirmação de exclusão em formato válido.', 415);
    }

    let body: unknown;
    try { body = await req.json(); } catch {
      return respostaErro('A confirmação de exclusão é inválida.', 400);
    }
    if (!isRecord(body) || Object.keys(body).some(key => key !== 'senha' && key !== 'confirmacao') || body.confirmacao !== 'EXCLUIR') {
      return respostaErro('Confirme que deseja excluir sua conta.', 400);
    }
    if (typeof body.senha !== 'string' || !body.senha.trim() || body.senha.length > 1024) {
      return respostaErro('Informe sua senha atual para excluir a conta.', 400);
    }

    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim().replace(/\/+$/, '');
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE?.trim());
    if (!url || !key) return respostaErro(SERVICO_INDISPONIVEL, 503);

    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    const request = (path: string, method: string, values?: unknown) => fetch(`${url}${path}`, {
      method,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      ...(values === undefined ? {} : { body: JSON.stringify(values) }),
    });

    // Refuse deletion until the non-destructive migration guarantees all cascades.
    const readiness = await request('/rest/v1/rpc/caipo_exclusao_conta_pronta', 'POST', {});
    if (!readiness.ok || await readiness.json().catch(() => null) !== true) {
      return respostaErro('A exclusão de contas está temporariamente indisponível. Tente novamente mais tarde.', 503);
    }

    const userId = payload.userId.toLowerCase();
    const accountResponse = await request(`/auth/v1/admin/users/${userId}`, 'GET');
    if (accountResponse.status === 404) {
      return encerrarSessao(respostaErro('Esta conta não está mais disponível. Entre novamente para continuar.', 401), req, url);
    }
    if (!accountResponse.ok) return respostaErro(SERVICO_INDISPONIVEL, 502);
    const accountData: unknown = await accountResponse.json().catch(() => null);
    const account = isRecord(accountData) && isRecord(accountData.user) ? accountData.user : accountData;
    if (!isRecord(account) || account.id !== userId || typeof account.email !== 'string' || !account.email.trim()) {
      return respostaErro(SERVICO_INDISPONIVEL, 502);
    }

    // A fresh password check protects permanent deletion, including a stolen app session.
    const passwordResponse = await request('/auth/v1/token?grant_type=password', 'POST', {
      email: account.email,
      password: body.senha,
    });
    if (!passwordResponse.ok) {
      if (passwordResponse.status === 400 || passwordResponse.status === 401) {
        return respostaErro('Senha atual incorreta. Confira e tente novamente.', 400);
      }
      if (passwordResponse.status === 429) {
        return respostaErro('Muitas tentativas. Aguarde um pouco antes de tentar novamente.', 429);
      }
      return respostaErro(SERVICO_INDISPONIVEL, 502);
    }
    const passwordData: unknown = await passwordResponse.json().catch(() => null);
    if (!isRecord(passwordData) || !isRecord(passwordData.user) || passwordData.user.id !== userId) {
      return respostaErro(SERVICO_INDISPONIVEL, 502);
    }

    // One Auth delete and its foreign-key cascades commit together, avoiding partial removal.
    const deleteResponse = await request(`/auth/v1/admin/users/${userId}`, 'DELETE', { should_soft_delete: false });
    if (!deleteResponse.ok) return respostaErro(SERVICO_INDISPONIVEL, 502);

    return encerrarSessao(NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } }), req, url);
  } catch {
    console.error('Account deletion failed: authentication or storage service unavailable.');
    return respostaErro(SERVICO_INDISPONIVEL, 502);
  }
}
