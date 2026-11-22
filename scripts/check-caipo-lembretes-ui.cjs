/* Focused browser checks: real invitation controller/domain, mocked transport only. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(process.env.CAIPO_PLAYWRIGHT_MODULE || path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const { chromium } = playwright;
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) { return resolve.call(this, request.startsWith('@/') ? path.join(process.cwd(), 'src', request.slice(2)) : request, parent, ...rest); };
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const engine = require('../src/services/caipo/acompanhamento.ts');
const { janelaAcompanhamento } = require('../src/lib/caipo-acompanhamento-periodos.ts');
const { diasConvitesDaSemana } = require('../src/lib/caipo-convites.ts');
const id = n => `90000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const checks = [], errors = [], contexts = [];
let browser;
const check = (name, value = true) => { assert.ok(value, name);checks.push(name);console.log('PASS ' + name); };
const waitUntil = async (predicate, label) => {
  const deadline = Date.now() + 15000;
  while (!predicate()) { if (Date.now() > deadline) throw new Error('Timeout: ' + label);await new Promise(r => setTimeout(r, 50)); }
};
const at = (day, hour = 9) => new Date(`${day}T${String(hour).padStart(2, '0')}:00:00-03:00`);
const invite = page => page.locator('aside[aria-labelledby="caipo-convite-titulo"]');
const weeklyInvite = page => invite(page).filter({ has: page.getByRole('heading', { name: /^Como foi sua semana\?|^Como foi a semana passada\?$/ }) });
const dailyInvite = page => invite(page).filter({ has: page.getByRole('heading', { name: 'Vamos olhar para o seu dia?', exact: true }) });

async function fixture(date, user = 99, options = {}) {
  const state = { date, user: id(user), hour: options.hour || 9, weeklyAnswered: !!options.weeklyAnswered, suppressDaily: !!options.suppressDaily, gets: 0, posts: [], lastPanel: null };
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, timezoneId: 'America/Sao_Paulo' });contexts.push(context);
  const page = await context.newPage();page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: at(date, state.hour) });
  const plan = () => ({ id: id(98), usuario_id: state.user, nome: 'Minha semana', updated_at: '2026-11-01T01:00:00.000Z', horario_acordar: '07:00', horario_dormir: '23:00', dias_disponiveis: [0,1,2,3,4,5,6], periodo_preferido: 'manha', tempo_max_sem_pausa: 50, intervalo_entre_sessoes: 15, varias_materias_por_dia: true,
    sessoes: Array.from({ length: 7 }, (_, dia) => ({ id: id(dia + 1), cronograma_id: id(98), materia: dia % 2 ? 'Português' : 'Matemática', dia_semana: dia, horario_inicio: '21:00', horario_fim: '21:50', tipo: 'estudo' })) });
  const config = { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 };
  const ctx = () => ({ hoje: state.date, semana: janelaAcompanhamento(state.date).semana, agoraMinutos: state.hour * 60, cronograma: plan(), progresso: [], pomodoro: config });
  const record = tipo => {
    const respostas = Object.fromEntries(engine.obterPerguntas(tipo, ctx()).map(q => [q.id, q.opcoes[0].id]));
    return { id: id(tipo === 'rotina' ? 201 : tipo === 'diario' ? 202 : 203), usuario_id: state.user, tipo, periodo: tipo === 'semanal' ? ctx().semana : state.date, respostas, resumo: 'Avaliação já respondida.', sugestoes: [], decisoes: {}, criado_em: at(state.date).toISOString(), atualizado_em: at(state.date).toISOString() };
  };
  const painel = () => {
    const j = janelaAcompanhamento(state.date);
    const registros = { ...(state.weeklyAnswered ? { semanal: record('semanal') } : {}), ...(state.suppressDaily ? { rotina: record('rotina'), diario: record('diario') } : {}) };
    return { hoje: state.date, semana: j.semana, semanal: { disponivel: j.semanalDisponivel, atrasado: j.semanalAtrasado, inicio: j.inicio, fim: j.fim }, perguntas: Object.fromEntries(['rotina', 'diario', 'semanal'].map(tipo => [tipo, engine.obterPerguntas(tipo, ctx())])), registros };
  };
  await page.route('**/api/**', async route => {
    const req = route.request(), pathname = new URL(req.url()).pathname;
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (pathname === '/api/auth/me') return json({ usuario: { id: state.user, nome: 'Maria Teste', email: 'teste@example.test' } });
    if (pathname === '/api/questionario/progresso') return json({ progresso: { concluido: true } });
    if (pathname === '/api/pomodoro/config') return json({ config });
    if (pathname === '/api/dashboard/summary') return json({ ofensiva: { streak_atual: 1, maior_streak: 1, frequencia_ativa: false }, cronograma: { cronograma: plan() }, config: { config } });
    if (pathname === '/api/cronograma') return json({ cronograma: plan() });
    if (pathname === '/api/frequencia') return json({ has_history: true, streak: { current: 1, best: 1, active: false }, week: [], stats: { studied_days: 1, total_minutes: 25, routine_percent: null, pomodoros: 1 }, previous_week_minutes: 0, difference_minutes: 25 });
    if (pathname === '/api/caipo/acompanhamento') {
      if (req.method() === 'GET') { state.lastPanel = painel();state.gets++;return json(state.lastPanel); }
      state.posts.push(req.postDataJSON());return json({ error: 'No questionnaire submissions expected in this test.' }, 400);
    }
    return json({});
  });
  const pause = async () => { await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));await page.clock.runFor(500); };
  const load = async (reload = false) => {
    const before = state.gets;await page.clock.resume();
    if (reload) await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    else await page.goto('http://localhost:3000/dashboard', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('heading', { name: /Seja bem-vindo/ }).waitFor();
    await waitUntil(() => state.gets > before, 'questionnaires loaded after hydration');await pause();
  };
  const advance = async (ms = 9000) => { await page.clock.fastForward(ms);await page.clock.runFor(400); };
  const changeDay = async (day, hour = state.hour) => {
    state.date = day;state.hour = hour;const before = state.gets;
    await page.clock.setSystemTime(at(day, hour));await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.clock.runFor(500);await waitUntil(() => state.gets > before && state.lastPanel.hoje === day, 'new local day loaded');
    await advance();
  };
  return { page, context, state, load, advance, changeDay };
}

(async () => {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const executablePath = process.env.CAIPO_BROWSER_EXECUTABLE || (fs.existsSync(edge) ? edge : undefined);
  browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true });

  const weekly = await fixture('2026-11-07', 99, { suppressDaily: true });
  let { page } = weekly;
  await weekly.load();await weekly.advance();await weeklyInvite(page).waitFor();
  check('sábado oferece semanal pendente, sem abrir modal', await page.locator('dialog[open]').count() === 0);
  await weeklyInvite(page).getByRole('button', { name: 'Agora não', exact: true }).click();
  const preferences = await page.evaluate(user => JSON.parse(localStorage.getItem(`caipo:convites:v1:${user}`)), weekly.state.user);
  check('Agora não adia para outro dia e não responde o questionário', preferences.semanal.proximoDia === '2026-11-09' && weekly.state.posts.length === 0);
  await weekly.load(true);await weekly.advance();check('recarregar não insiste no mesmo dia', await weeklyInvite(page).count() === 0);
  await weekly.changeDay('2026-11-09');await weeklyInvite(page).waitFor();
  check('segunda volta a lembrar da mesma semana', weekly.state.lastPanel.semana === '2026-11-02' && await weeklyInvite(page).getByRole('heading', { name: 'Como foi a semana passada?', exact: true }).count() === 1);
  await weeklyInvite(page).getByRole('button', { name: 'Agora não', exact: true }).click();
  await weekly.changeDay('2026-11-10');check('terça respeita o adiamento da segunda', await weeklyInvite(page).count() === 0);
  await weekly.changeDay('2026-11-11');await weeklyInvite(page).waitFor();
  check('quarta retoma o semanal que continua pendente', weekly.state.lastPanel.semana === '2026-11-02');
  await page.screenshot({ path: path.join(os.tmpdir(), 'caipo-lembrete-semanal-375.png') });
  await weeklyInvite(page).getByRole('button', { name: 'Responder', exact: true }).click();
  const modal = page.locator('dialog[open]');await modal.waitFor();
  const texto = await modal.innerText();
  check('quarta mostra período anterior sem dizer que terminou ontem', /02\/11 a 08\/11/.test(texto) && !/terminou ontem|somente.*segunda|disponível.*sábado/i.test(texto));
  check('opções e perguntas da quarta usam a retrospectiva correta', !/terminou ontem|nesta semana ainda|ainda não estudei nesta semana/i.test(JSON.stringify(weekly.state.lastPanel.perguntas.semanal)));
  await modal.getByRole('button', { name: 'Fechar questionário', exact: true }).click();
  weekly.state.weeklyAnswered = true;
  await weekly.changeDay('2026-11-13');check('semanal respondido para de gerar lembretes', await weeklyInvite(page).count() === 0);
  await weekly.context.close();

  let user = 101, chosen, skipped;
  for (; user < 150; user++) {
    const days = diasConvitesDaSemana(id(user), '2026-11-02');
    const all = Array.from({ length: 7 }, (_, i) => `2026-11-${String(2 + i).padStart(2, '0')}`);
    chosen = days[0];skipped = all.find(day => day > chosen && !days.includes(day));if (skipped) break;
  }
  assert.ok(skipped, 'An account with a selected day followed by an unselected day must exist.');
  const daily = await fixture(chosen, user, { weeklyAnswered: true, hour: 19 });page = daily.page;
  await daily.load();await daily.advance();await dailyInvite(page).waitFor();
  check('diário aparece em um dos três dias variados', diasConvitesDaSemana(daily.state.user, chosen).length === 3);
  await dailyInvite(page).getByRole('button', { name: 'Agora não', exact: true }).click();
  await page.evaluate(usuarioId => window.dispatchEvent(new CustomEvent('caipo:foco-concluido', { detail: { usuarioId, duracao: 25 } })), daily.state.user);
  await daily.advance(21 * 60 * 1000);check('ignorar o diário dispensa aquele dia, mesmo após outro foco', await dailyInvite(page).count() === 0 && daily.state.posts.length === 0);
  await daily.changeDay(skipped, 19);
  check('dia não selecionado fica sem convites de rotina e diário', await invite(page).count() === 0);
  await page.evaluate(usuarioId => window.dispatchEvent(new CustomEvent('caipo:foco-concluido', { detail: { usuarioId, duracao: 25 } })), daily.state.user);
  await daily.advance();check('foco em dia não selecionado não recupera o diário ignorado', await dailyInvite(page).count() === 0 && daily.state.lastPanel.hoje === skipped && daily.state.posts.length === 0);
  const getsAntes = daily.state.gets;
  await page.clock.resume();
  check('questionários permanecem acessíveis manualmente em qualquer dia', (await page.goto('http://localhost:3000/frequencia', { waitUntil: 'domcontentloaded' })).ok());
  await waitUntil(() => daily.state.gets > getsAntes && daily.state.lastPanel.hoje === skipped, 'questionnaires ready after full navigation');
  await page.getByRole('button', { name: /^Ver meu feedback/ }).click();
  const feedback = page.getByRole('dialog', { name: 'Meu feedback do questionário', exact: true });await feedback.waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Feedback diário' && !b.disabled));
  check('diário manual continua liberado no dia não escolhido', await feedback.getByRole('button', { name: 'Feedback diário', exact: true }).isEnabled());
  check('semanal manual aceita recuperação durante a semana', await feedback.getByRole('button', { name: 'Feedback semanal', exact: true }).isEnabled());
  check('nenhum erro JavaScript e nenhum usuário real alterado', errors.length === 0);
  console.log(JSON.stringify({ checks: checks.length, errors, realUsersChanged: 0 }));
})().catch(error => { console.error(error);process.exitCode = 1; }).finally(async () => { await Promise.allSettled(contexts.map(context => context.close()));await browser?.close(); });
