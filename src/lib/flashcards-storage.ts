type Query = Record<string, string | number>;

export class FlashcardsStorageError extends Error {
  constructor(public readonly status?: number, public readonly quotaExceeded = false, public readonly retryAfter = 0, public readonly batchExceeded = false) { super('Flashcards storage request failed.'); }
}

/** The app uses its own signed session, so only its server can use the REST credentials. */
export function getFlashcardsStorage() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE?.trim();
  if (!url || !key) return null;

  return {
    async request(table: 'usuarios' | 'flashcards' | 'flashcards_criacao', method: 'GET' | 'POST' | 'PATCH' | 'DELETE', params: Query, values?: unknown): Promise<unknown> {
      const search = new URLSearchParams(Object.entries(params).map(([name, value]) => [name, String(value)]));
      const headers: Record<string, string> = { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' };
      if (method !== 'GET') headers.Prefer = 'return=representation';
      if (values !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(`${url}/rest/v1/${table}?${search}`, {
        method, headers, cache: 'no-store', signal: AbortSignal.timeout(15000),
        ...(values === undefined ? {} : { body: JSON.stringify(values) }),
      });
      if (!response.ok) {
        const error: unknown = await response.json().catch(() => null);
        const quotaExceeded = (response.status === 400 || response.status === 409)
          && typeof error === 'object' && error !== null
          && 'code' in error && error.code === 'P0001'
          && 'message' in error && error.message === 'FLASHCARD_LIMIT_REACHED';
        const knownError = (response.status === 400 || response.status === 409) && typeof error === 'object' && error !== null && 'code' in error && error.code === 'P0001';
        const cooldown = knownError && 'message' in error && error.message === 'FLASHCARD_COOLDOWN';
        const seconds = cooldown && 'details' in error && typeof error.details === 'string' && /^\d+$/.test(error.details) ? Number(error.details) : 60;
        const batchExceeded = Boolean(knownError && 'message' in error && error.message === 'FLASHCARD_BATCH_LIMIT_REACHED');
        throw new FlashcardsStorageError(response.status, quotaExceeded, cooldown ? Math.min(60, Math.max(1, seconds)) : 0, batchExceeded);
      }
      try { return await response.json(); } catch { throw new FlashcardsStorageError(response.status); }
    },
  };
}

export type FlashcardsStorage = NonNullable<ReturnType<typeof getFlashcardsStorage>>;
