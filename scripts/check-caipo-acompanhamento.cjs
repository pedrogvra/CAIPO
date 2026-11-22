// Explicit, isolated integration check. Never authenticates or modifies a real user.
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
  const ids = [];let checks = 0;
  const check = (value, message) => { assert.ok(value, message);checks++; };
  const request = async (path, method = 'GET', body) => {
    const endpoint = path.startsWith('auth/') ? path : `rest/v1/${path}`;
    const r = await fetch(`${url}/${endpoint}`, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
    const raw = await r.text();const data = raw ? JSON.parse(raw) : null;
    assert.ok(r.ok, `${method} ${path.split('?')[0]} failed (${r.status}, ${data?.code || data?.msg || 'unknown'}).`);return data;
  };
  const tokens = [];let periodos;
  const app = async (index, path, method = 'GET', body) => {
    const r = await fetch(`http://localhost:3000/api/${path}`, { method, headers: { Cookie: `caipo_token=${tokens[index]}`, Origin: 'http://localhost:3000', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(45000) });
    return { status: r.status, data: await r.json() };
  };
  const post = async body => {
    const r = await app(0, 'caipo/acompanhamento', 'POST', { ...body, ...(body.acao === 'responder' && periodos ? { periodo: body.tipo === 'semanal' ? periodos.semana : periodos.hoje } : {}), time_zone: 'UTC' });
    assert.equal(r.status, 200, JSON.stringify(r.data));return r.data.registro;
  };
  try {
    const { SignJWT } = await import('jose');
    for (let i = 0; i < 2; i++) {
      const email = `caipo-acompanhamento-${randomUUID()}@example.invalid`;
      const account = await request('auth/v1/admin/users', 'POST', { email, password: randomBytes(24).toString('base64url') + 'Aa1!', email_confirm: true, ban_duration: '8760h' });
      ids.push(account.id);
      await request('usuarios', 'POST', { id: account.id, nome: 'Teste isolado do acompanhamento', email, senha_hash: randomBytes(32).toString('hex'), primeiro_acesso: false });
      await request('questionario_progresso', 'POST', { usuario_id: account.id, concluido: true });
      tokens.push(await new SignJWT({ userId: account.id, email }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode(secret)));
    }
    const today = new Date().toISOString().slice(0, 10), dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    const config = { nome: 'Teste de acompanhamento', horario_acordar: '06:00', horario_dormir: '23:59', dias_disponiveis: [0,1,2,3,4,5,6], periodo_preferido: 'manha', tempo_max_sem_pausa: 50, intervalo_entre_sessoes: 15, varias_materias_por_dia: true };
    const plan = await request('rpc/caipo_substituir_cronograma', 'POST', { p_usuario_id: ids[0], p_config: config, p_sessoes: [{ materia: 'Física', dia_semana: dow, horario_inicio: '23:00', horario_fim: '23:50', tipo: 'estudo' }] });
    const get = await app(0, 'caipo/acompanhamento?time_zone=UTC');check(get.status === 200, 'GET must load real questionnaires.');
    periodos = get.data;
    check(JSON.stringify(Object.values(get.data.perguntas).map(p => p.length)) === '[3,5,7]', 'Closed questionnaires must have 3/5/7 questions.');
    const atrasado = dow >= 1 && dow <= 5;
    const inicio = new Date(`${today}T12:00:00Z`);inicio.setUTCDate(inicio.getUTCDate() - (dow + 6) % 7 - (atrasado ? 7 : 0));
    check(get.data.semana === inicio.toISOString().slice(0,10) && get.data.semanal.atrasado === atrasado, 'The previous weekly period must remain answerable throughout the weekdays.');
    check(get.data.semanal.disponivel === true, 'Weekly feedback stays available on a later reminder day.');
    const brasil = await app(0, 'caipo/acompanhamento?time_zone=America%2FSao_Paulo');
    check(brasil.status === 200 && brasil.data.hoje === new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date()), 'Periods must follow the requested local time zone.');
    const stale = await app(0, 'caipo/acompanhamento', 'POST', { acao:'responder',tipo:'rotina',respostas:{humor:'bem',energia:'alta',obstaculo:'nenhum'},periodo:'2000-01-01',time_zone:'UTC' });
    check(stale.status === 409 && (await request(`caipo_acompanhamentos?usuario_id=eq.${ids[0]}`)).length === 0, 'A stale displayed period must not save answers into today.');
    let rotina = await post({ acao: 'responder', tipo: 'rotina', respostas: { humor: 'mal', energia: 'baixa', obstaculo: 'cansaco' } });
    check(rotina.sugestoes.some(s => s.id === 'pomodoro'), 'Routine must propose a concrete focus change.');
    check((await request(`pomodoro_config?usuario_id=eq.${ids[0]}`)).length === 0, 'Answering must not apply proposals.');
    rotina = await post({ acao: 'decidir', id: rotina.id, sugestao_id: 'hoje-leve', aceitar: false });
    check(rotina.decisoes['hoje-leve'] === 'recusada' && (await request(`cronograma_progresso?usuario_id=eq.${ids[0]}`)).length === 0, 'Declining must keep the schedule.');
    rotina = await post({ acao: 'decidir', id: rotina.id, sugestao_id: 'pomodoro', aceitar: true });
    const actualConfig = await app(0, 'pomodoro/config');check(actualConfig.status === 200 && actualConfig.data.config.tempo_foco === 15 && actualConfig.data.config.tempo_pausa_curta === 10, 'Accepted focus config must be consumed by the actual Pomodoro API.');
    const [before] = await request(`pomodoro_config?usuario_id=eq.${ids[0]}`);
    await post({ acao: 'decidir', id: rotina.id, sugestao_id: 'pomodoro', aceitar: true });
    const [after] = await request(`pomodoro_config?usuario_id=eq.${ids[0]}`);check(before.updated_at === after.updated_at, 'Repeated consent must not write twice.');
    rotina = await post({ acao: 'recalcular', id: rotina.id });check(rotina.decisoes.pomodoro === 'aplicada' && rotina.decisoes['hoje-leve'] === 'recusada', 'Recalculation must preserve previous choices.');
    let diario = await post({ acao: 'responder', tipo: 'diario', respostas: { foco: 'regular', dificuldade: 'cansaco', ponto_positivo: 'aprendizado', melhorar: 'leve', resumo_dia: 'cansativo' } });
    diario = await post({ acao: 'decidir', id: diario.id, sugestao_id: 'hoje-leve', aceitar: true });
    const [progress] = await request(`cronograma_progresso?usuario_id=eq.${ids[0]}`), [original] = await request(`cronograma_sessoes?cronograma_id=eq.${plan.id}`);
    check(diario.decisoes['hoje-leve'] === 'aplicada' && progress.horario_fim === '23:25' && original.horario_fim === '23:50', 'Accepted daily shortening must preserve the weekly template.');
    const respostaSemanal = { acao: 'responder', tipo: 'semanal', respostas: { avaliacao: '6', cronograma: 'parcial', rendeu: 'materia:Física', atencao: 'materia:Física', obstaculo: 'conteudo', conquista: 'compreensao', mudar: 'reforco' } };
    if (get.data.semanal.disponivel) {
    let semanal = await post(respostaSemanal);
    check(semanal.periodo === inicio.toISOString().slice(0,10), 'The saved weekly period must match the invitation.');
    if (atrasado) check(/semana passada|semana anterior/.test(semanal.resumo), 'A late summary must reflect the preceding week.');
    check(semanal.sugestoes.some(s => s.id === 'reforco'), 'Weekly questionnaire must offer an available real-subject revision.');
    semanal = await post({ acao: 'decidir', id: semanal.id, sugestao_id: 'reforco', aceitar: true });
    await post({ acao: 'decidir', id: semanal.id, sugestao_id: 'reforco', aceitar: true });
    const reviews = await request(`cronograma_sessoes?cronograma_id=eq.${plan.id}&tipo=eq.revisao`);
    check(reviews.length === 1 && reviews[0].materia === 'Física', 'Revision must really exist, without duplicate insertion.');
    const foreign = await app(1, 'caipo/acompanhamento', 'POST', { acao: 'decidir', id: semanal.id, sugestao_id: 'reforco', aceitar: true, time_zone: 'UTC' });check(foreign.status === 409, 'Another account cannot apply the proposal.');
    } else {
      const blocked = await app(0, 'caipo/acompanhamento', 'POST', { ...respostaSemanal,time_zone:'UTC' });
      check(blocked.status === 409, 'Early weekly feedback must be refused.');
    }
    const invalid = await app(0, 'caipo/acompanhamento', 'POST', { acao: 'responder', tipo: 'rotina', respostas: { humor: 'texto livre' }, time_zone: 'UTC' });check(invalid.status === 400, 'Free-text answers must be refused.');
    const persisted = await app(0, 'caipo/acompanhamento?time_zone=UTC');check(Object.keys(persisted.data.registros).length === (get.data.semanal.disponivel ? 3 : 2), 'All available reports must survive a new request.');
    console.log(JSON.stringify({ passed: checks, realUsersChanged: 0 }));
  } finally {
    const removed = await Promise.allSettled(ids.map(id => request(`auth/v1/admin/users/${id}`, 'DELETE', { should_soft_delete: false })));
    for (const result of removed) if (result.status === 'rejected') throw result.reason;
    if (ids.length) {
      const rows = await request(`caipo_acompanhamentos?usuario_id=in.(${ids.join(',')})`);assert.equal(rows.length, 0);
    }
    console.log('Disposable fixtures removed.');
  }
}
main().catch(error => { console.error(error.message);process.exitCode = 1; });
