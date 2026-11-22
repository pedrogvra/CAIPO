type SupabaseQueryParams = Record<string, string | number | boolean | undefined>;

const DATA_API_RESOURCE = /^(?:rpc\/)?[a-z_][a-z0-9_]*$/;
const USER_FILTER = /^eq\.[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function getSupabaseConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE?.trim();

  return {
    url,
    key,
    isConfigured: Boolean(url && key),
  };
}

function buildQueryParams(params: SupabaseQueryParams) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([name, value]) => {
    if (value === undefined || value === null) return;
    searchParams.append(name, String(value));
  });

  return searchParams;
}

function getHeaders({ preferReturnRepresentation = false, mergeDuplicates = false, contentType = true } = {}) {
  const { key } = getSupabaseConfig();

  const headers: Record<string, string> = {
    apikey: key || '',
    Authorization: `Bearer ${key || ''}`,
    Accept: 'application/json',
  };

  const preferences = [
    ...(mergeDuplicates ? ['resolution=merge-duplicates'] : []),
    ...(preferReturnRepresentation ? ['return=representation'] : []),
  ];
  if (preferences.length > 0) {
    headers['Prefer'] = preferences.join(',');
  }

  if (contentType) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}

async function request<T>(table: string, init: RequestInit, params: SupabaseQueryParams = {}) {
  if (!DATA_API_RESOURCE.test(table)) throw new Error('Recurso do Supabase inválido.');

  const query = buildQueryParams(params);
  if (init.method === 'PATCH' || init.method === 'DELETE') {
    const ownerColumn = table === 'usuarios' ? 'id' : 'usuario_id';
    if (!USER_FILTER.test(query.get(ownerColumn) ?? '')) {
      throw new Error('Alterações no Supabase exigem um filtro de usuário válido.');
    }
  }

  const { url, isConfigured } = getSupabaseConfig();

  if (!isConfigured || !url) {
    throw new Error('Supabase não está configurado.');
  }

  const queryString = query.toString();
  const endpoint = `${url.replace(/\/$/, '')}/rest/v1/${table}${queryString ? `?${queryString}` : ''}`;

  const response = await fetch(endpoint, {
    ...init,
    headers: {
      ...getHeaders({
        preferReturnRepresentation: init.method === 'POST' || init.method === 'PATCH' || init.method === 'PUT',
        mergeDuplicates: init.method === 'POST' && params.on_conflict !== undefined,
        contentType: init.method !== 'GET' && init.method !== 'DELETE',
      }),
      ...(init.headers || {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Supabase request failed (${response.status}): ${text}`);
  }

  if (response.status === 204) {
    return null as T;
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  return response.text() as T;
}

export function getSupabaseConnectionStatus() {
  const { url, key, isConfigured } = getSupabaseConfig();
  return {
    isConfigured,
    hasUrl: Boolean(url),
    hasKey: Boolean(key),
    url,
  };
}

export async function supabaseSelect<T>(table: string, params: SupabaseQueryParams = {}, signal?: AbortSignal) {
  return request<T>(table, { method: 'GET', signal }, params);
}

export async function supabaseRpc<T>(functionName: string, params: Record<string, unknown>) {
  return request<T>(`rpc/${functionName}`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function supabaseInsert<T>(table: string, values: unknown, params: SupabaseQueryParams = {}) {
  return request<T>(table, {
    method: 'POST',
    body: JSON.stringify(values),
  }, params);
}

export async function supabaseUpdate<T>(table: string, values: unknown, params: SupabaseQueryParams = {}) {
  return request<T>(table, {
    method: 'PATCH',
    body: JSON.stringify(values),
  }, params);
}

export async function supabaseDelete<T>(table: string, params: SupabaseQueryParams = {}) {
  return request<T>(table, { method: 'DELETE' }, params);
}
