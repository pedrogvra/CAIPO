import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';

const EXPIRES_IN = '30d';

function sessionSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error('A secure session signing key must be configured.');
  }
  return new TextEncoder().encode(secret);
}

type FallbackUser = {
  id: string;
  email: string;
  nome: string;
  senha_hash: string;
  primeiro_acesso: boolean;
};

const fallbackUsers = new Map<string, FallbackUser>();

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createToken(payload: { userId: string; email: string; nome?: string; primeiro_acesso?: boolean }): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(EXPIRES_IN)
    .sign(sessionSecret());
}

export async function verifyToken(token: string): Promise<{ userId: string; email: string; nome?: string; primeiro_acesso?: boolean; exp: number } | null> {
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), { algorithms: ['HS256'], requiredClaims: ['exp', 'iat'] });
    if (typeof payload.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.userId)
      || typeof payload.email !== 'string' || !payload.email.trim() || typeof payload.exp !== 'number') return null;
    return payload as { userId: string; email: string; nome?: string; primeiro_acesso?: boolean; exp: number };
  } catch {
    return null;
  }
}

export function getTokenFromCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)caipo_token=([^;]+)/);
  return match ? match[1] : null;
}

export async function getFallbackUserByEmail(email: string): Promise<FallbackUser | null> {
  return fallbackUsers.get(email.toLowerCase()) ?? null;
}

export async function createFallbackUser(email: string, nome: string, senha: string): Promise<FallbackUser | null> {
  const normalizedEmail = email.toLowerCase();
  if (fallbackUsers.has(normalizedEmail)) {
    return null;
  }

  const senha_hash = await hashPassword(senha);
  const user: FallbackUser = {
    id: `local-${Math.random().toString(36).slice(2, 10)}`,
    email: normalizedEmail,
    nome: nome.trim(),
    senha_hash,
    primeiro_acesso: true,
  };

  fallbackUsers.set(normalizedEmail, user);
  return user;
}
