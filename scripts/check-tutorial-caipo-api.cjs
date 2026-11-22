// Explicit integration check; isolated banned accounts, no real user is edited.
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
require('dotenv').config({ path: '.env', quiet: true });
require('dotenv').config({ path: '.env.local', override: true, quiet: true });
async function main() {
  assert.equal(process.env.CAIPO_TESTE_INTEGRACAO, '1');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  assert.equal(new URL(url).hostname, 'seaesopfvfjacjagswfo.supabase.co');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
  const secret = process.env.JWT_SECRET;assert.ok(key && secret?.length >= 32);
  const ids = [], tokens = [];let checks = 0;
  const check = (value, message) => { assert.ok(value, message);checks++; };
  const db = async (path, method = 'GET', body) => {
    const r = await fetch(`${url}/${path.startsWith('auth/') ? path : `rest/v1/${path}`}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
    const raw = await r.text(), data = raw ? JSON.parse(raw) : null;
    assert.ok(r.ok, `${method} ${path.split('?')[0]} failed (${r.status}, ${data?.code || 'unknown'}).`);return data;
  };
  const api = async (index, body, origin = 'http://localhost:3000') => {
    const r = await fetch('http://localhost:3000/api/usuario/tutorial', { method: body === undefined ? 'GET' : 'PATCH', headers: { ...(tokens[index] ? { Cookie: `caipo_token=${tokens[index]}` } : {}), Origin: origin, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(45000) });
    return { status: r.status, data: await r.json() };
  };
  try {
    check((await api(99)).status === 401, 'A tutorial state requires a signed-in account.');
    const { SignJWT } = await import('jose');
    for (let i = 0; i < 2; i++) {
      const email = `caipo-tutorial-${randomUUID()}@example.invalid`;
      const account = await db('auth/v1/admin/users', 'POST', { email, password: randomBytes(24).toString('base64url') + 'Aa1!', email_confirm: true, ban_duration: '8760h' });
      ids.push(account.id);
      await db('usuarios', 'POST', { id: account.id, nome: 'Teste isolado de tutorial', email, senha_hash: randomBytes(32).toString('hex'), primeiro_acesso: false });
      tokens.push(await new SignJWT({ userId: account.id, email }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode(secret)));
    }
    check((await api(0)).status === 403, 'The first profile flow must finish before the guided application tour.');
    await db('questionario_progresso', 'POST', ids.map(usuario_id => ({ usuario_id, concluido: true })));
    check((await api(0)).data.status === 'pendente', 'An account begins with a pending introduction.');
    check((await api(0, { status: 'pendente' })).status === 400, 'Clients cannot reset the automatic introduction.');
    check((await api(0, { status: 'dispensado', usuario_id: ids[1] })).status === 400, 'Clients cannot choose another account.');
    check((await api(0, { status: 'dispensado' }, 'https://external.invalid')).status === 403, 'Cross-origin changes are refused.');
    const dismissed = await api(0, { status: 'dispensado' });check(dismissed.status === 200 && dismissed.data.status === 'dispensado', 'Leaving the tour really saves the choice.');
    check((await api(0)).data.status === 'dispensado', 'The choice persists on a new visit.');
    check((await api(1)).data.status === 'pendente', 'Another account keeps its own tutorial state.');
    check((await api(0, { status: 'concluido' })).data.status === 'concluido', 'Completing a replay upgrades the stored choice.');
    check((await api(0, { status: 'dispensado' })).data.status === 'concluido', 'Skipping a replay never erases completion.');
    const [stored] = await db(`usuarios?id=eq.${ids[0]}&select=nome,primeiro_acesso,tutorial_status`);
    check(stored.nome === 'Teste isolado de tutorial' && stored.primeiro_acesso === false && stored.tutorial_status === 'concluido', 'Only the tutorial preference is changed.');
    for (const table of ['cronogramas','pomodoro_sessoes','flashcards']) check((await db(`${table}?usuario_id=in.(${ids.join(',')})&select=id`)).length === 0, `No study data is created in ${table}.`);
    console.log(JSON.stringify({ passed: checks, realUsersChanged: 0 }));
  } finally {
    const results = await Promise.allSettled(ids.map(id => db(`auth/v1/admin/users/${id}`, 'DELETE', { should_soft_delete: false })));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    if (ids.length) assert.equal((await db(`usuarios?id=in.(${ids.join(',')})&select=id`)).length, 0);
    console.log('Disposable fixtures removed.');
  }
}
main().catch(error => { console.error(error.message);process.exitCode = 1; });
