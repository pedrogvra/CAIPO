import { NextRequest, NextResponse } from 'next/server';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function getRedirectUrl(requestOrigin: string): URL | null {
  const requestUrl = new URL(requestOrigin);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const configuredUrl = appUrl && URL.canParse(appUrl) ? new URL(appUrl) : null;

  if (configuredUrl?.protocol === 'https:' && !configuredUrl.username && !configuredUrl.password
    && !LOOPBACK.has(configuredUrl.hostname)) {
    return new URL('/redefinir-senha', configuredUrl.origin);
  }
  if (LOOPBACK.has(requestUrl.hostname) && !requestUrl.username && !requestUrl.password
    && (requestUrl.protocol === 'http:' || requestUrl.protocol === 'https:')) {
    return new URL('/redefinir-senha', requestUrl.origin);
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null) as { email?: unknown } | null;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
    }

    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim();
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()
      || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
      || process.env.SUPABASE_ANON_KEY?.trim();

    if (!supabaseUrl || !supabaseKey) {
      console.error('Password recovery failed: Supabase URL or public key is not configured.');
      return NextResponse.json({ error: 'O serviço de recuperação de senha não está configurado.' }, { status: 500 });
    }

    const endpoint = new URL('/auth/v1/recover', supabaseUrl);
    const redirectUrl = getRedirectUrl(req.nextUrl.origin);
    // When no trusted callback is available, Supabase uses the project's Site URL.
    if (redirectUrl) endpoint.searchParams.set('redirect_to', redirectUrl.href);
    const supabaseResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10000),
    });

    if (!supabaseResponse.ok) {
      const responseBody = await supabaseResponse.json().catch(() => ({})) as {
        code?: unknown;
        error_code?: unknown;
      };
      const code = responseBody?.error_code ?? responseBody?.code;
      console.error('Supabase password recovery failed:', supabaseResponse.status,
        typeof code === 'string' && /^[a-z0-9_]{1,64}$/.test(code) ? code : 'unknown');
      if (supabaseResponse.status === 429) {
        return NextResponse.json(
          { error: 'Foram feitas muitas solicitações. Aguarde alguns minutos antes de pedir outro link.' },
          { status: 429 },
        );
      }
      return NextResponse.json(
        { error: 'O serviço de e-mail está indisponível. Tente solicitar o link novamente mais tarde.' },
        { status: 502 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Password recovery error:', err instanceof Error ? err.name : 'unknown');
    return NextResponse.json({ error: 'Não foi possível solicitar o e-mail de recuperação. Tente novamente mais tarde.' }, { status: 502 });
  }
}
