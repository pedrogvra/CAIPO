import { createHmac } from 'node:crypto';
import { LOGIN_BLOCK_SECONDS, LOGIN_MAX_ATTEMPTS } from '@/lib/login-policy';

export interface LoginLimit {
  allowed: boolean;
  attempt_id: string | null;
  retry_after: number;
  remaining: number;
  blocked: boolean;
  finalized: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getLoginLimiter(email: string) {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE?.trim();
  if (!url || !key) return null;
  const account = createHmac('sha256', key).update(`caipo-login:${email.trim().toLowerCase()}`).digest('hex');
  const request = async (action: 'reservar' | 'falhou' | 'sucesso' | 'erro', attempt?: string): Promise<LoginLimit> => {
    const response = await fetch(`${url}/rest/v1/rpc/caipo_login_tentativa`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5000),
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_chave: account, p_acao: action, p_tentativa: attempt ?? null }),
    });
    if (!response.ok) throw new Error('Login protection unavailable.');
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null) throw new Error('Invalid login protection response.');
    const value = data as Record<string, unknown>;
    if (typeof value.allowed !== 'boolean' || typeof value.blocked !== 'boolean' || typeof value.finalized !== 'boolean'
      || !Number.isInteger(value.retry_after) || (value.retry_after as number) < 0 || (value.retry_after as number) > LOGIN_BLOCK_SECONDS
      || !Number.isInteger(value.remaining) || (value.remaining as number) < 0 || (value.remaining as number) > LOGIN_MAX_ATTEMPTS
      || !(value.attempt_id === null || (typeof value.attempt_id === 'string' && UUID.test(value.attempt_id)))
      || (action === 'reservar' && value.allowed && value.attempt_id === null)
      || (action !== 'reservar' && !value.finalized)) throw new Error('Invalid login protection response.');
    return value as unknown as LoginLimit;
  };
  return { url, key, reserve: () => request('reservar'), finish: (attempt: string, outcome: 'falhou' | 'sucesso' | 'erro') => request(outcome, attempt) };
}
