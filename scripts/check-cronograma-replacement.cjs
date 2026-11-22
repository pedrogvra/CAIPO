// Manual integration check. Creates disposable banned accounts; removes them in finally.
// Run explicitly: $env:CAIPO_TESTE_INTEGRACAO='1'; node scripts/check-cronograma-replacement.cjs
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
require('dotenv').config({ path: '.env', quiet: true });
require('dotenv').config({ path: '.env.local', override: true, quiet: true });

async function main() {
  assert.equal(process.env.CAIPO_TESTE_INTEGRACAO, '1', 'Enable this isolated integration test explicitly.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  assert.equal(new URL(url).hostname, 'seaesopfvfjacjagswfo.supabase.co', 'Unexpected test target.');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
  assert.ok(key, 'Server credentials unavailable.');
  const ids = [];
  let created = false;
  let checks = 0;
  const check = (condition, message) => { assert.ok(condition, message); checks++; };
  const request = async (path, method = 'GET', body) => {
    const endpoint = path.startsWith('auth/') ? path : `rest/v1/${path}`;
    const response = await fetch(`${url.replace(/\/$/, '')}/${endpoint}`, {
      method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    return { ok: response.ok, status: response.status, data };
  };
  const ok = async (...args) => {
    const response = await request(...args);
    assert.ok(response.ok, `${args[1] || 'GET'} ${args[0].split('?')[0]} failed (${response.status}, ${response.data?.code || 'unknown'}): ${response.data?.msg || response.data?.message || 'unavailable'}`);
    return response.data;
  };
  const query = (table, field, values) => `${table}?${field}=in.(${values.join(',')})&select=*`;
  const config = { nome: 'Auditoria isolada', horario_acordar: '07:00', horario_dormir: '23:00', dias_disponiveis: [1], periodo_preferido: 'manha', tempo_max_sem_pausa: 50, intervalo_entre_sessoes: 15, varias_materias_por_dia: true };
  const sessions = [{ materia: 'Auditoria', dia_semana: 1, horario_inicio: '08:00', horario_fim: '08:50', tipo: 'estudo' }];
  const replace = (id, name) => ok('rpc/caipo_substituir_cronograma', 'POST', { p_usuario_id: id, p_config: { ...config, nome: name }, p_sessoes: sessions });
  try {
    for (let index = 0; index < 2; index++) {
      const account = await ok('auth/v1/admin/users', 'POST', {
        email: `caipo-audit-${randomUUID()}@example.invalid`, password: randomBytes(24).toString('base64url') + 'Aa1!',
        email_confirm: true, ban_duration: '8760h',
      });
      ids.push(account.id);created = true;
    }
    await ok('usuarios', 'POST', ids.map(id => ({ id, nome: 'Auditoria temporária de cronograma', email: `caipo-audit-${id}@example.invalid`, senha_hash: randomBytes(32).toString('hex') })));
    const other = await replace(ids[1], 'Conta independente');
    let previous = await replace(ids[0], 'Primeira criação');
    const firstSessions = await ok(query('cronograma_sessoes', 'cronograma_id', [previous.id]));
    await ok('cronograma_progresso', 'POST', { usuario_id: ids[0], cronograma_id: previous.id, sessao_id: firstSessions[0].id, data_original: '2026-10-26', status: 'concluido' });
    await ok('pomodoro_sessoes', 'POST', { usuario_id: ids[0], materia_nome: 'Auditoria', duracao_planejada: 25, duracao_real: 25, status: 'concluida' });
    // An abandoned draft must disappear too, including its session.
    const [draft] = await ok('cronogramas', 'POST', { ...config, usuario_id: ids[0], updated_at: null });
    await ok('cronograma_sessoes', 'POST', { ...sessions[0], cronograma_id: draft.id });
    const invalid = await request('rpc/caipo_substituir_cronograma', 'POST', { p_usuario_id: ids[0], p_config: config, p_sessoes: [] });
    check(!invalid.ok, 'Invalid replacement must fail.');
    check((await ok(query('cronogramas', 'id', [previous.id]))).length === 1, 'Failure must preserve the previous schedule.');
    check((await ok(query('cronograma_progresso', 'cronograma_id', [previous.id]))).length === 1, 'Failure must preserve previous progress.');
    const oldIds = [previous.id, draft.id];
    previous = await replace(ids[0], 'Edição completa');
    check((await ok(query('cronogramas', 'id', oldIds))).length === 0, 'Old schedules and drafts must be deleted.');
    const archived = await ok(query('cronograma_sessoes', 'cronograma_origem_id', oldIds));
    check(archived.length === 2 && archived.every(row => row.cronograma_id === null && row.usuario_id === ids[0]),
      'Old sessions must be preserved outside the active schedule.');
    const retainedProgress = await ok(query('cronograma_progresso', 'sessao_id', [firstSessions[0].id]));
    check(retainedProgress.length === 1 && retainedProgress[0].cronograma_id === null
      && retainedProgress[0].status === 'concluido', 'Old progress must be preserved with the same status.');
    check((await ok(query('pomodoro_sessoes', 'usuario_id', [ids[0]]))).length === 1, 'Study statistics must remain.');
    for (let round = 0; round < 4; round++) {
      const results = await Promise.all([replace(ids[0], `Simultâneo ${round} A`), replace(ids[0], `Simultâneo ${round} B`)]);
      const remaining = await ok(query('cronogramas', 'usuario_id', [ids[0]]));
      check(remaining.length === 1 && results.some(row => row.id === remaining[0].id), 'Concurrent replacements must leave exactly one schedule.');
      const removed = [previous.id, ...results.map(row => row.id)].filter(id => id !== remaining[0].id);
      const archived = await ok(query('cronograma_sessoes', 'cronograma_origem_id', removed));
      check(archived.length === removed.length && archived.every(row => row.cronograma_id === null),
        'Concurrent replacements must preserve and detach old sessions.');
      previous = remaining[0];
    }
    check((await ok(query('cronogramas', 'id', [other.id]))).length === 1, 'Another account must be unchanged.');
    console.log(JSON.stringify({ passed: checks, concurrentRounds: 4, realUsersChanged: 0 }));
  } finally {
    if (created) {
      const cleanup = await Promise.allSettled(ids.map(id => ok(`auth/v1/admin/users/${id}`, 'DELETE', { should_soft_delete: false })));
      for (const result of cleanup) if (result.status === 'rejected') throw result.reason;
      assert.equal((await ok(query('usuarios', 'id', ids))).length, 0);
      assert.equal((await ok(query('cronogramas', 'usuario_id', ids))).length, 0);
      assert.equal((await ok(query('cronograma_sessoes', 'usuario_id', ids))).length, 0);
      assert.equal((await ok(query('cronograma_progresso', 'usuario_id', ids))).length, 0);
      assert.equal((await ok(query('pomodoro_sessoes', 'usuario_id', ids))).length, 0);
      console.log('Disposable fixtures removed.');
    }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
