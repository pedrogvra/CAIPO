export const LOGIN_INTERVAL_SECONDS = 5;
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_BLOCK_SECONDS = 15 * 60;

export interface LoginProtection {
  aguardeSegundos: number;
  tentativasRestantes: number;
  bloqueado: boolean;
}

export function lerProtecaoLogin(value: unknown): LoginProtection | null {
  if (typeof value !== 'object' || value === null) return null;
  const data = value as Record<string, unknown>;
  if (!Number.isInteger(data.aguardeSegundos) || (data.aguardeSegundos as number) < 0 || (data.aguardeSegundos as number) > LOGIN_BLOCK_SECONDS
    || !Number.isInteger(data.tentativasRestantes) || (data.tentativasRestantes as number) < 0 || (data.tentativasRestantes as number) > LOGIN_MAX_ATTEMPTS || typeof data.bloqueado !== 'boolean') return null;
  return { aguardeSegundos: data.aguardeSegundos as number, tentativasRestantes: data.tentativasRestantes as number, bloqueado: data.bloqueado };
}

export function formatarEsperaLogin(segundos: number) {
  const total = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const LOGIN_WAIT_STORAGE_KEY = 'caipo_login_protecao';
export interface LoginWait extends LoginProtection { email: string; liberadoEm: number; registradoEm: number }

export function criarEsperaLogin(email: string, protecao: LoginProtection, agora = Date.now()): LoginWait {
  return { ...protecao, email: email.trim().toLowerCase(), liberadoEm: agora + protecao.aguardeSegundos * 1000, registradoEm: agora };
}

export function lerEsperaLogin(raw: string | null, agora = Date.now()): LoginWait | null {
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== 'object' || value === null) return null;
    const data = value as Record<string, unknown>;
    const protecao = lerProtecaoLogin(data);
    if (!protecao || typeof data.email !== 'string' || data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
      || !Number.isFinite(data.registradoEm) || !Number.isFinite(data.liberadoEm)
      || (data.registradoEm as number) > agora || (data.registradoEm as number) < agora - LOGIN_BLOCK_SECONDS * 1000
      || data.liberadoEm !== (data.registradoEm as number) + protecao.aguardeSegundos * 1000) return null;
    return { ...protecao, email: data.email.trim().toLowerCase(), liberadoEm: data.liberadoEm as number, registradoEm: data.registradoEm as number };
  } catch { return null; }
}
