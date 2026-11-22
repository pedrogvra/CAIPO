// Isolated integration check. Completed focus fixtures only; never edits real users.
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
require('dotenv').config({ path: '.env', quiet: true });
require('dotenv').config({ path: '.env.local', override: true, quiet: true });

async function main() {
  assert.equal(process.env.CAIPO_TESTE_INTEGRACAO, '1');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  assert.equal(new URL(url).hostname, 'seaesopfvfjacjagswfo.supabase.co');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
  const secret = process.env.JWT_SECRET;
  assert.ok(key && secret?.length >= 32);
  const ids = [], tokens = [];let checks = 0;
  const check = (value, message) => { assert.ok(value, message);checks++; };
  const request = async (path, method = 'GET', body) => {
    const endpoint = path.startsWith('auth/') ? path : `rest/v1/${path}`;
    const r = await fetch(`${url}/${endpoint}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
    const raw = await r.text(), data = raw ? JSON.parse(raw) : null;
    assert.ok(r.ok, `${method} ${path.split('?')[0]} failed (${r.status}, ${data?.code || 'unknown'}).`);return data;
  };
  const app = async (index, path) => {
    const r = await fetch(`http://localhost:3000/api/${path}`, { headers: { Cookie: `caipo_token=${tokens[index]}`, 'x-time-zone': 'America/Sao_Paulo' }, signal: AbortSignal.timeout(45000) });
    assert.equal(r.status, 200, `${path}: ${r.status}`);return r.json();
  };
  try {
    const { SignJWT } = await import('jose');
    for (let i = 0; i < 2; i++) {
      const email = `caipo-sequencia-${randomUUID()}@example.invalid`;
      const account = await request('auth/v1/admin/users', 'POST', { email, password: randomBytes(24).toString('base64url') + 'Aa1!', email_confirm: true, ban_duration: '8760h' });
      ids.push(account.id);
      await request('usuarios', 'POST', { id: account.id, nome: 'Teste isolado de sequência', email, senha_hash: randomBytes(32).toString('hex'), primeiro_acesso: false });
      await request('questionario_progresso', 'POST', { usuario_id: account.id, concluido: true });
      tokens.push(await new SignJWT({ userId: account.id, email }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode(secret)));
    }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const day = delta => new Date(Date.parse(`${today}T12:00:00Z`) + delta * 86400000).toISOString().slice(0,10);
    const session = (index, date, status = 'concluida') => ({ usuario_id: ids[index], materia_nome: 'Teste isolado', duracao_planejada: 25, duracao_real: 25, status, created_at: date });
    await request('pomodoro_sessoes', 'POST', [session(0, `${day(-1)}T15:00:00Z`),session(0, new Date().toISOString(), 'interrompida'),session(1, new Date().toISOString())]);
    const f = await app(0, 'frequencia'), o = await app(0, 'ofensiva'), d = await app(0, 'dashboard/summary');
    check(f.streak.current === 1 && f.streak.active === false, 'Yesterday preserves one inactive day.');
    check(f.streak.best === 1 && f.has_history, 'The previous day remains in history.');
    check(o.streak_atual === 1 && !o.frequencia_ativa, 'The streak endpoint uses the same count and activation.');
    check(d.ofensiva.streak_atual === 1 && !d.ofensiva.frequencia_ativa, 'Dashboard preserves one inactive day too.');
    const other = await app(1, 'frequencia');check(other.streak.current === 1 && other.streak.active, 'A different account cannot activate this account.');
    await request('pomodoro_sessoes', 'POST', [session(0, new Date().toISOString()),session(0, new Date().toISOString())]);
    const completed = await app(0, 'frequencia'), active = await app(0, 'ofensiva');
    check(completed.streak.current === 2 && completed.streak.active, 'Today completes two consecutive days.');
    check(completed.streak.best === 2, 'Multiple sessions today add only one day.');
    check(active.streak_atual === 2 && active.frequencia_ativa, 'The dashboard source activates after a real focus.');
    // Old history separated by a gap must not extend the current run.
    await request('pomodoro_sessoes', 'POST', [-7,-6,-5].map(delta => session(0, `${day(delta)}T15:00:00Z`)));
    const historical = await app(0, 'frequencia');check(historical.streak.current === 2 && historical.streak.best === 3, 'A larger historical streak stays separate from the current streak.');
    console.log(JSON.stringify({ passed: checks, realUsersChanged: 0 }));
  } finally {
    const results = await Promise.allSettled(ids.map(id => request(`auth/v1/admin/users/${id}`, 'DELETE', { should_soft_delete: false })));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    if (ids.length) assert.equal((await request(`pomodoro_sessoes?usuario_id=in.(${ids.join(',')})`)).length, 0);
    console.log('Disposable fixtures removed.');
  }
}
main().catch(error => { console.error(error.message);process.exitCode = 1; });
