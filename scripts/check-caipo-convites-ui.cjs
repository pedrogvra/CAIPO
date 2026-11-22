/* Browser regression checks with isolated accounts and mocked transport. No real data is changed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(process.env.CAIPO_PLAYWRIGHT_MODULE || path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const { chromium } = playwright;
const ts = require('typescript');
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) { return resolve.call(this, request.startsWith('@/') ? path.join(process.cwd(), 'src', request.slice(2)) : request, parent, ...rest); };
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const engine = require('../src/services/caipo/acompanhamento.ts');
const { janelaAcompanhamento } = require('../src/lib/caipo-acompanhamento-periodos.ts');
const id = n => '90000000-0000-4000-8000-' + String(n).padStart(12, '0');
const state = { date: '2026-11-03', user: id(99), onboarding: true, records: {}, posts: [], requests: [], zones: [], streak: {current:1,best:1,active:false}, failFrequency:false, config: { tempo_foco: 40, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 } };
const errors = [], checks = [];
const check = (name, value = true) => { assert.ok(value, name);checks.push(name);console.log('PASS ' + name); };
let browser;
const plan = () => ({ id: id(98), usuario_id: state.user, nome: 'Minha semana', updated_at: '2026-11-01T01:00:00.000Z', horario_acordar: '07:00', horario_dormir: '23:00', dias_disponiveis: [0,1,2,3,4,5,6], periodo_preferido: 'manha', tempo_max_sem_pausa: 50, intervalo_entre_sessoes: 15, varias_materias_por_dia: true,
  sessoes: Array.from({ length: 7 }, (_, dia) => ({ id: id(dia + 1), cronograma_id: id(98), materia: dia % 2 ? 'Português' : 'Matemática', dia_semana: dia, horario_inicio: '21:00', horario_fim: '21:50', tipo: 'estudo' })) });
const ctx = () => ({ hoje: state.date, semana: janelaAcompanhamento(state.date).semana, agoraMinutos: 9 * 60, cronograma: plan(), progresso: [], pomodoro: state.config });
const records = () => Object.fromEntries(['rotina', 'diario', 'semanal'].flatMap(tipo => {
  const record = state.records[`${state.user}:${tipo}:${tipo === 'semanal' ? ctx().semana : state.date}`];return record ? [[tipo, record]] : [];
}));
const painel = () => {
  const j = janelaAcompanhamento(state.date);
  return { hoje: state.date, semana: j.semana, semanal: { disponivel: j.semanalDisponivel, atrasado: j.semanalAtrasado, inicio: j.inicio, fim: j.fim }, perguntas: Object.fromEntries(['rotina', 'diario', 'semanal'].map(tipo => [tipo, engine.obterPerguntas(tipo, ctx())])), registros: records() };
};
async function newPage(date, user = 99) {
  state.date = date;state.user = id(user);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Sao_Paulo' });
  const page = await context.newPage();page.setDefaultTimeout(15_000);
  page.on('pageerror', e => errors.push(e.message));
  const timestamp = new Date(date + 'T09:00:00-03:00');
  await page.clock.install({ time: timestamp });
  await page.addInitScript(() => { window.__appliedEvents = 0;window.addEventListener('caipo:acompanhamento-aplicado', () => window.__appliedEvents++); });
  await page.route('**/api/**', async route => {
    const req = route.request(), pathname = new URL(req.url()).pathname;
    state.requests.push(pathname);if (['/api/dashboard/summary','/api/frequencia'].includes(pathname)) state.zones.push(req.headers()['x-time-zone']);
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (pathname === '/api/auth/me') return json({ usuario: { id: state.user, nome: 'Maria Teste', email: 'teste@example.test' } });
    if (pathname === '/api/questionario/progresso') return json({ progresso: { concluido: state.onboarding } });
    if (pathname === '/api/pomodoro/config') return json({ config: state.config });
    if (pathname === '/api/dashboard/summary') return json({ ofensiva: { streak_atual: state.streak.current, maior_streak: state.streak.best, frequencia_ativa: state.streak.active }, cronograma: { cronograma: plan() }, config: { config: state.config } });
    if (pathname === '/api/cronograma') return json({ cronograma: plan() });
    if (pathname === '/api/cronograma/dia') return json({ nome: 'Minha semana', data: state.date, itens: [] });
    if (pathname === '/api/frequencia' && state.failFrequency) return json({error:'Falha simulada'},503);
    if (pathname === '/api/frequencia') return json({ has_history: true, streak: state.streak, week: [], stats: { studied_days: 0, total_minutes: 0, routine_percent: null, pomodoros: 0 }, previous_week_minutes: 0, difference_minutes: 0 });
    if (pathname === '/api/materias') return json({ materias: [] });
    if (pathname === '/api/caipo/acompanhamento') {
      if (req.method() === 'GET') return json(painel());
      const body = req.postDataJSON();state.posts.push(body);
      if (body.acao === 'responder') {
        assert.equal(body.periodo, body.tipo === 'semanal' ? ctx().semana : state.date, 'a resposta carrega o período que estava visível');
        assert.ok(engine.validarRespostas(body.tipo, body.respostas, ctx()));
        const registro = { ...engine.avaliarAcompanhamento(body.tipo, body.respostas, ctx()), id: id(200 + state.posts.length), usuario_id: state.user, tipo: body.tipo, periodo: body.tipo === 'semanal' ? ctx().semana : state.date, respostas: body.respostas, decisoes: {}, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() };
        state.records[`${state.user}:${registro.tipo}:${registro.periodo}`] = registro;return json({ registro });
      }
      const registro = Object.values(records()).find(r => r.id === body.id);
      if (!registro) return json({ error: 'Não encontrado' }, 404);
      if (body.acao === 'decidir') { registro.decisoes[body.sugestao_id] = body.aceitar ? 'aplicada' : 'recusada';if (body.aceitar) { const s = registro.sugestoes.find(s => s.id === body.sugestao_id);if (s.acao.tipo === 'pomodoro') state.config = s.acao.depois; } }
      return json({ registro });
    }
    return json({});
  });
  return { page, context };
}
const invite = page => page.locator('aside[aria-labelledby="caipo-convite-titulo"]');
const questionModal = page => page.locator('dialog[open]');
const frequency = page => page.locator('.frequencia-card');
const summaryFrequency = (page, status) => page.getByRole('link', { name: `Frequência ${status}`, exact: true });
async function settle(page) { await page.waitForTimeout(300); }
async function go(page, route) {
  await page.goto('http://localhost:3000'+route,{waitUntil:'domcontentloaded',timeout:90000});
  if(route==='/dashboard') await summaryFrequency(page, 'desativada').waitFor();
  else await frequency(page).getByText('desativada',{exact:true}).waitFor();
  await settle(page);
}
(async()=>{
 const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
 const executablePath=process.env.CAIPO_BROWSER_EXECUTABLE||(fs.existsSync(edge)?edge:undefined);
 browser=await chromium.launch({...executablePath?{executablePath}:{},headless:true});
 let fixture=await newPage('2026-11-03'),page=fixture.page;
 await go(page,'/frequencia');
 check('painel permanente foi removido',await page.locator('#acompanhamento').count()===0&&await page.getByText('Seu acompanhamento com o Caipo',{exact:true}).count()===0);
 check('ontem mantém 1 dia e frequência desativada',await frequency(page).locator('span').filter({hasText:/^1$/}).count()===1&&await frequency(page).getByText('dia',{exact:true}).count()===1);
 for(const [width,height] of [[1440,900],[375,812],[320,568]]){
  await page.setViewportSize({width,height});await settle(page);
  check('frequência sem painel cabe em '+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(os.tmpdir(),'caipo-frequencia-'+width+'.png')});
 }
 state.failFrequency=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.getByRole('alert').filter({hasText:'Não foi possível atualizar sua frequência'}).waitFor();
 check('falha de leitura preserva sequência conhecida',await frequency(page).locator('span').filter({hasText:/^1$/}).count()===1&&await frequency(page).getByText('desativada',{exact:true}).count()===1);
 state.failFrequency=false;state.streak={current:2,best:2,active:true};
 const before=state.requests.filter(p=>p==='/api/frequencia').length;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('caipo:foco-registrado',{detail:{usuarioId:'outra-conta'}})));await settle(page);
 check('evento de outra conta não atualiza frequência',state.requests.filter(p=>p==='/api/frequencia').length===before);
 await page.evaluate(user=>window.dispatchEvent(new CustomEvent('caipo:foco-registrado',{detail:{usuarioId:user}})),state.user);
 await frequency(page).getByText('ativada',{exact:true}).waitFor();
 check('registro de foco atualiza para 2 dias e ativa',await frequency(page).locator('span').filter({hasText:/^2$/}).count()===1);
 state.streak={current:1,best:2,active:false};await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await frequency(page).getByText('desativada',{exact:true}).waitFor();
 check('retorno à aba atualiza o estado',await frequency(page).locator('span').filter({hasText:/^1$/}).count()===1);
 await page.getByRole('button',{name:/^Ver meu feedback/}).click();
 const feedback=page.getByRole('dialog',{name:'Meu feedback do questionário',exact:true});await feedback.waitFor();
 check('acesso aos questionários é discreto dentro do feedback',await feedback.getByRole('button',{name:'Rotina diária',exact:true}).count()===1&&await feedback.getByRole('button',{name:'Feedback diário',exact:true}).count()===1);
 check('semanal permite recuperar a semana anterior em dia útil',await feedback.getByRole('button',{name:'Feedback semanal',exact:true}).isEnabled());
 await feedback.getByRole('button',{name:'Rotina diária',exact:true}).click();await questionModal(page).waitFor();
 check('acesso discreto abre o mesmo modal sem sobrepor',await page.getByRole('dialog').count()===1&&await questionModal(page).locator('input[type="radio"]').count()>0);
 await questionModal(page).getByRole('button',{name:'Fechar questionário',exact:true}).click();
 await fixture.context.close();
 fixture=await newPage('2026-11-03',100);page=fixture.page;await go(page,'/dashboard');
 const inactiveCard=summaryFrequency(page,'desativada'),activeCard=summaryFrequency(page,'ativada');
 check('dashboard preserva 1 dia com frequência desativada',await inactiveCard.locator('.home-streak strong').textContent()==='1'&&await inactiveCard.getByText('dia',{exact:true}).count()===1);
 check('dashboard exibe o Caipo triste e o card leva à Frequência',await inactiveCard.locator('img').getAttribute('src')==='/dashboard/caipo-cry.svg'&&await inactiveCard.getAttribute('href')==='/frequencia');
 state.streak={current:2,best:2,active:true};await page.evaluate(user=>window.dispatchEvent(new CustomEvent('caipo:foco-registrado',{detail:{usuarioId:user}})),state.user);
 await activeCard.waitFor();
 check('dashboard atualiza a sequência e o mascote após foco registrado',await activeCard.locator('.home-streak strong').textContent()==='2'&&await activeCard.locator('img').getAttribute('src')==='/dashboard/caipo-wink.svg');
 state.streak={current:2,best:2,active:false};state.date='2026-11-04';await page.clock.setFixedTime(new Date('2026-11-04T09:00:00-03:00'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await inactiveCard.waitFor();
 check('novo dia preserva sequência e desativa somente o estado diário',await inactiveCard.locator('.home-streak strong').textContent()==='2');
 check('ambas as páginas enviam o fuso do navegador',state.zones.length>1&&state.zones.every(z=>z==='America/Sao_Paulo'));
 check('sem erros JavaScript',errors.length===0);console.log(JSON.stringify({checks:checks.length,errors,realUsersChanged:0}));
})().catch(async e=>{console.error(e);console.error(JSON.stringify({errors,lastRequests:state.requests.slice(-20)}));process.exitCode=1;}).finally(async()=>{await browser?.close();});
