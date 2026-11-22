/* Uses the real application with mocked transport and isolated browser profiles. */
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
const { PASSOS_TUTORIAL } = require('../src/lib/tutorial-caipo.ts');
const engine = require('../src/services/caipo/acompanhamento.ts');
const { janelaAcompanhamento } = require('../src/lib/caipo-acompanhamento-periodos.ts');
const userId = value => `91000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const checks = [], errors = [];
let browser, activePage, activeState;
const check = (name, valid = true) => { assert.ok(valid, name);checks.push(name);console.log('PASS ' + name); };
const coach = page => page.getByTestId('tutorial-caipo');
const demo = page => page.locator('[data-tutorial-demo="true"]');
const exitButton = page => coach(page).getByRole('button', { name: 'Fechar tutorial', exact: true });
const onlyMobile = process.env.CAIPO_QA_APENAS_MOBILE === '1';
const onlyMascot = process.env.CAIPO_QA_APENAS_MASCOTE === '1';
const baseUrl = process.env.CAIPO_QA_BASE_URL || 'http://localhost:3000';

async function confirmExit(page, keyboard = false) {
  if (keyboard) await page.keyboard.press('Escape');else await exitButton(page).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial-caipo"]')?.getAttribute('data-confirming-exit') === 'true');
  assert.equal(await coach(page).getAttribute('role'), 'alertdialog');
  await coach(page).getByRole('button', { name: 'Sair do tutorial', exact: true }).click();
  await coach(page).waitFor({ state: 'detached' });
}

async function fixture(options = {}) {
  const state = { ...options, user: userId(options.user ?? 1), status: options.status ?? 'pendente', onboarding: options.onboarding ?? true, failGet: !!options.failGet, failPatch: !!options.failPatch, blockFocus: !!options.blockFocus, getTutorial: 0, mutations: [], routes: [], telemetry: [] };activeState = state;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Sao_Paulo' });
  const page = await context.newPage();page.setDefaultTimeout(20_000);activePage = page;
  page.on('pageerror', error => { errors.push(error.message);console.error('PAGEERROR ' + (error.stack || error.message)); });
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) state.routes.push(new URL(frame.url()).pathname); });
  page.on('console', message => { if (/Fast Refresh|reload/i.test(message.text())) { state.telemetry.push(message.text().slice(0, 200));state.telemetry = state.telemetry.slice(-20); } });
  await page.clock.install({ time: new Date('2026-11-07T09:00:00-03:00') });
  await page.route('**/api/**', async route => {
    const req = route.request(), pathname = new URL(req.url()).pathname;
    if (req.method() !== 'GET') state.mutations.push({ path: pathname, method: req.method(), body: req.postDataJSON() });
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (pathname === '/api/auth/me') return json({ usuario: { id: state.user, nome: 'Maria Teste', email: 'teste@example.test', primeiro_acesso: false } });
    if (pathname === '/api/questionario/progresso') return json({ progresso: { concluido: state.onboarding } });
    if (pathname === '/api/usuario/tutorial') {
      if (req.method() === 'GET') {
        state.getTutorial++;
        if (state.deferTutorial) await new Promise(resolve => { state.releaseTutorial = resolve; });
        if (state.blockFocus) await page.evaluate(() => { document.body.dataset.caipoFocoAtivo = 'true'; });
        if (state.blockDialog) await page.evaluate(() => { if (document.querySelector('#qa-dialog')) return;const dialog = document.createElement('dialog');dialog.id = 'qa-dialog';dialog.textContent = 'Janela aberta pelo usuário';document.body.appendChild(dialog);dialog.showModal(); });
        return state.failGet ? json({ error: 'Falha simulada' }, 503) : json({ status: state.status });
      }
      if (state.failPatch) return json({ error: 'Falha simulada' }, 503);
      const body = req.postDataJSON();assert.ok(['dispensado', 'concluido'].includes(body.status));
      state.status = state.status === 'concluido' ? 'concluido' : body.status;return json({ status: state.status });
    }
    if (pathname === '/api/dashboard/summary') return json({ ofensiva: { streak_atual: 0, maior_streak: 0, frequencia_ativa: false }, cronograma: { cronograma: state.plan ?? null }, config: { config: { tempo_foco: 25 } } });
    if (pathname === '/api/cronograma') return json({ cronograma: state.plan ?? null });
    if (pathname === '/api/materias') return json({ materias: [] });
    if (pathname === '/api/pomodoro/config') return json({ config: { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 } });
    if (pathname === '/api/cronograma/dia') return json({ nome: '', data: '2026-11-07', cronograma_id: null, itens: [] });
    if (pathname === '/api/flashcards') return json({ flashcards: [] });
    if (pathname === '/api/frequencia') return json({ has_history: false, streak: { current: 0, best: 0, active: false }, week: [], stats: { studied_days: 0, total_minutes: 0, routine_percent: null, pomodoros: 0 }, previous_week_minutes: 0, difference_minutes: 0 });
    if (pathname === '/api/caipo/acompanhamento') {
      const hoje = '2026-11-07', j = janelaAcompanhamento(hoje);
      const ctx = { hoje, semana: j.semana, agoraMinutos: 540, cronograma: null, progresso: [], pomodoro: { tempo_foco: 25, tempo_pausa_curta: 5, tempo_pausa_longa: 15, sessoes_antes_pausa_longa: 4 } };
      return json({ hoje, semana: j.semana, semanal: { disponivel: j.semanalDisponivel, atrasado: j.semanalAtrasado, inicio: j.inicio, fim: j.fim }, perguntas: Object.fromEntries(['rotina', 'diario', 'semanal'].map(tipo => [tipo, engine.obterPerguntas(tipo, ctx)])), registros: {} });
    }
    return json({});
  });
  return { state, context, page };
}
async function go(page, route = '/dashboard') {
  await page.goto(baseUrl + route, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  if (route === '/dashboard') await page.locator('main h1').first().waitFor();
}
async function step(page, id) {
  await page.waitForFunction(expected => document.querySelector('[data-testid="tutorial-caipo"]')?.getAttribute('data-step-id') === expected, id);
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="tutorial-caipo"]');
    return element?.getAttribute('data-ready') === 'true';
  });
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="tutorial-caipo"]');
    let current = element?.querySelector('#tutorial-caipo-fala');
    if (!current) return false;
    while (current && current !== element?.parentElement) {
      if (Number(getComputedStyle(current).opacity) < .99) return false;
      current = current.parentElement;
    }
    return true;
  });
}
async function next(page) {
  await coach(page).getByRole('button', { name: /^(Próximo|Abrir demonstração|Concluir tutorial)$/ }).click();
}
async function exerciseDemo(page, currentId, mobile = false) {
  const suffix = mobile ? ' no celular' : '';
  if (currentId === 'pomodoro-descansos') {
    const example = page.getByTestId('tutorial-pomodoro-exemplo');
    await example.getByRole('button', { name: 'Pausa curta', exact: true }).click();
    check('exemplo alterna para pausa curta de 5 minutos' + suffix, await example.getByLabel('5 minutos', { exact: true }).count() === 1);
    await example.getByRole('button', { name: 'Pausa longa', exact: true }).click();
    check('exemplo explica a pausa longa depois de 4 focos' + suffix, await example.getByLabel('15 minutos', { exact: true }).count() === 1 && (await example.innerText()).includes('4 focos concluídos'));
    await example.getByRole('button', { name: 'Foco', exact: true }).click();
    check('experimentar Pomodoro não inicia uma sessão real' + suffix, await example.getByLabel('25 minutos', { exact: true }).count() === 1 && !await page.evaluate(() => document.body.dataset.caipoFocoAtivo === 'true'));
  }
  if (currentId === 'flashcards-memoria') {
    const example = page.getByTestId('tutorial-flashcard-exemplo');
    await example.getByRole('button', { name: 'Virar cartão de exemplo e mostrar resposta', exact: true }).click();
    check('cartão de exemplo vira e revela a resposta' + suffix, await example.locator('[data-virado="true"]').count() === 1 && await example.getByText('Bombear o sangue pelo corpo.', { exact: true }).isVisible());
    await example.getByRole('button', { name: 'Errei', exact: true }).click();
    check('exemplo dá retorno coerente sobre precisar revisar' + suffix, (await example.getByRole('status').innerText()).includes('Perceber o que falta também é aprender'));
    if (mobile) await page.screenshot({ path: path.join(os.tmpdir(), 'caipo-tutorial-mobile-flashcard-exemplo.png') });
    await example.getByRole('button', { name: 'Acertei', exact: true }).click();
    check('exemplo dá retorno sobre a recordação ativa' + suffix, (await example.getByRole('status').innerText()).includes('Tentar lembrar antes de conferir'));
    await example.getByRole('button', { name: 'Experimentar novamente', exact: true }).click();
    check('exemplo pode reiniciar sem criar flashcards reais' + suffix, await example.getByRole('button', { name: 'Virar cartão de exemplo e mostrar resposta', exact: true }).count() === 1);
  }
}
function assertNoProductWrites(state) {
  check('tutorial não grava cronograma, matérias, flashcards nem sessões', state.mutations.every(r => r.path === '/api/usuario/tutorial'));
}

(async () => {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const executablePath = process.env.CAIPO_BROWSER_EXECUTABLE || (fs.existsSync(edge) ? edge : undefined);
  browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true });
  // Compile each route before opening an account fixture. Next's development
  // compiler can refresh an open tab when a cold route first introduces CSS.
  const warmup = await browser.newContext();
  for (const route of [...new Set(PASSOS_TUTORIAL.map(item => item.rota))]) {
    const response = await warmup.request.get(baseUrl + route, { timeout: 90_000 });
    assert.equal(response.status(), 200, 'rota pronta: ' + route);
  }
  await warmup.close();

  let f, page;
  if (!onlyMobile && process.env.CAIPO_QA_APENAS_COMPLEMENTO !== '1' && process.env.CAIPO_QA_APENAS_GUARD_WIZARD !== '1') {
  f = await fixture();page = f.page;
  await go(page);await page.getByRole('heading', { name: 'Conheça seu espaço', exact: true }).waitFor();
  await page.getByTestId('tutorial-mascot').click();
  check('mascote na introdução reage a clique', await page.getByTestId('tutorial-mascot').getAttribute('data-expression') === 'piscando');
  await page.getByRole('button', { name: 'Ver as etapas', exact: true }).click();await step(page, 'inicio');
  check('primeira etapa apresenta Caipo sobre a interface real', await page.getByRole('heading', { name: /Seja bem-vindo/ }).count() === 1 && await coach(page).getByTestId('tutorial-mascot').count() === 1);
  check('cabeçalho deixa apenas o X para fechar', !/Seu amigo nas horas de estudo|Sair do tutorial/.test(await coach(page).innerText()) && await exitButton(page).count() === 1);
  check('mascote aparece de corpo inteiro com arte vetorial', await coach(page).locator('[data-testid="tutorial-mascot"] svg, [data-testid="tutorial-mascot"] img[src$=".svg"]').count() > 0);
  const originalBlink = fs.readFileSync(path.join(process.cwd(), 'public/auth/caipo-blink.svg'), 'utf8');
  const tutorialBlink = fs.readFileSync(path.join(process.cwd(), 'public/tutorial/caipo-rosto-piscar.svg'), 'utf8');
  check('mascote usa os tempos da piscada original', tutorialBlink.includes(originalBlink.match(/<style>[\s\S]*?<\/style>/)[0]));
  check('apresentar não marca tutorial como concluído', f.state.mutations.length === 0);
  for (const [width, height] of [[1440,900],[375,812],[320,568],[896,320]]) {
    await page.setViewportSize({ width, height });await page.waitForTimeout(350);
    const box = await coach(page).boundingBox();
    check('balão cabe em ' + width + '×' + height, box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1);
    check('saída visível em ' + width + '×' + height, await exitButton(page).isVisible());
    if (height === 320) {
      const bubble = coach(page).locator('#tutorial-caipo-fala').locator('..');
      await bubble.evaluate(e => { e.scrollTop = e.scrollHeight; });
      const exit = await exitButton(page).boundingBox();
      check('saída permanece acessível ao rolar a explicação em tela baixa', exit && exit.y >= 0 && exit.y + exit.height <= height);
      await bubble.evaluate(e => { e.scrollTop = 0; });
    }
    await page.screenshot({ path: path.join(os.tmpdir(), `caipo-tutorial-${width}x${height}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const mascot = page.getByTestId('tutorial-mascot');
  const initialExpression = await mascot.getAttribute('data-expression');
  check('rostos já estão carregados antes da piscadinha', await mascot.locator('img[src*="caipo-rosto-"]').evaluateAll(async images => { await Promise.all(images.map(image => image.decode()));return images.every(image => image.complete && image.naturalWidth > 0); }));
  check('Caipo recebe o usuário com os olhos abertos', initialExpression === 'acolhedor');
  check('piscada automática fica na camada de rosto', await mascot.evaluate(element => {
    const body = element.querySelector('img[src$="caipo-corpo.svg"]');
    const blink = element.querySelector('img[src$="caipo-rosto-piscar.svg"]');
    return !!blink && !blink.hidden && body.getAnimations().length === 0;
  }));
  await mascot.click();check('tocar no Caipo provoca uma piscadinha', await mascot.getAttribute('data-expression') === 'piscando');
  check('piscadinha usa sua própria camada de rosto', await mascot.locator('[data-wink-art]').isVisible() && !await mascot.locator('img[src*="caipo-rosto-"]').isVisible());
  await page.clock.fastForward(500);await mascot.click();await page.clock.fastForward(600);
  check('cliques repetidos deixam a primeira reação terminar', await mascot.getAttribute('data-expression') === initialExpression && await mascot.getAttribute('data-reacting') !== 'true');
  await confirmExit(page);
  await page.reload();await page.waitForTimeout(2200);
  check('dispensa persiste ao recarregar', await coach(page).count() === 0 && f.state.status === 'dispensado');
  assertNoProductWrites(f.state);await f.context.close();

  f = await fixture({ user: 2 });page = f.page;await go(page);
  await page.getByRole('button', { name: 'Ver as etapas', exact: true }).click();await step(page, 'inicio');
  const visited = [], expressions = new Set();
  for (let index = 0; index < PASSOS_TUTORIAL.length; index++) {
    const current = PASSOS_TUTORIAL[index];await step(page, current.id);
    await page.waitForURL('**' + current.rota);visited.push(current.rota);
    const expression = await page.getByTestId('tutorial-mascot').getAttribute('data-expression');
    expressions.add(expression);
    check('etapa define expressão do rosto: ' + current.id, expression === (current.expressao ?? 'acolhedor'));
    check('etapa possui saída e texto estável: ' + current.id, await exitButton(page).count() === 1 && await coach(page).locator('#tutorial-caipo-fala').isVisible());
    if (index === 1) {
      const noYellowLine = await page.locator('[class*="spotlight"]').evaluateAll(nodes => nodes.every(element => getComputedStyle(element).borderWidth === '0px' && getComputedStyle(element).boxShadow === 'none'));
      check('recorte destacado não apresenta linha amarela', noYellowLine);
    }
    if (current.etapaWizard) {
      await demo(page).getByText('Demonstração: dados de exemplo. Nenhuma alteração será salva.', { exact: true }).waitFor();
      const etapaAtual = demo(page).locator('ol[aria-label="Etapas do cronograma"] [aria-current="step"]');
      assert.match(await etapaAtual.innerText(), new RegExp('^' + current.etapaWizard + '\\.'));
    }
    if (current.id === 'criar') {
      await page.locator('[data-tutorial="cronograma-criar"]').filter({ visible: true }).first().click();
      await step(page, PASSOS_TUTORIAL[index + 1].id);continue;
    }
    if (current.id === 'pesos') {
      check('explicação de pesos diferencia prioridade de nota', /não (é|são) nota/i.test(await coach(page).innerText()));
      const select = demo(page).getByRole('button', { name: /^Prioridade de Matemática:/ });await select.click();
      await demo(page).getByRole('option', { name: 'Máxima', exact: true }).click();
      check('peso da demonstração pode mudar sem salvar', await select.innerText() === 'Máxima' && f.state.mutations.length === 0);
      await page.setViewportSize({ width: 375, height: 812 });await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(os.tmpdir(), 'caipo-tutorial-pesos-375.png') });
      const r = await select.boundingBox(), c = await coach(page).boundingBox();
      check('prioridade destacada permanece visível fora do balão no celular', r && c && (r.y + r.height <= c.y || r.y >= c.y + c.height));
      const collapse = coach(page).getByRole('button', { name: 'Recolher explicação', exact: true });
      if (await collapse.count()) {
        await collapse.click();
        check('explicação móvel pode ser recolhida sem perder saída e navegação', await exitButton(page).isVisible() && await coach(page).getByRole('button', { name: 'Próximo', exact: true }).isVisible());
        await coach(page).getByRole('button', { name: 'Mostrar explicação', exact: true }).click();
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await coach(page).getByRole('button', { name: 'Voltar', exact: true }).click();await step(page, 'materias');
      check('Voltar retorna sem perder a demonstração local', await demo(page).count() === 1);await next(page);await step(page, 'pesos');
    }
    if (current.id === 'pdf') {
      check('PDF sem cronograma mostra um plano de exemplo', await demo(page).count() === 0 && await page.locator('[data-tutorial="cronograma-pdf"]').isVisible() && await page.getByText('Cronograma de exemplo', { exact: true }).isVisible());
    }
    if (current.id === 'frequencia') check('convites não se sobrepõem ao tutorial', !await page.locator('aside[aria-labelledby="caipo-convite-titulo"]').isVisible());
    await exerciseDemo(page, current.id);
    await next(page);
  }
  await step(page, 'fim');check('passeio termina e persiste conclusão', f.state.status === 'concluido');
  await coach(page).getByRole('button', { name: 'Explorar o Caipo', exact: true }).click();await coach(page).waitFor({ state: 'detached' });
  check('passeio visitou todas as abas', new Set(visited).size === 6);
  check('Caipo alterna várias expressões no percurso', expressions.size >= 4);
  await page.getByRole('button', { name: 'Rever tutorial', exact: true }).click();
  await page.getByRole('button', { name: 'Ver as etapas', exact: true }).click();await step(page, 'inicio');
  check('Configurações permite rever o tutorial concluído');
  await page.keyboard.press('Tab');check('teclado permanece no tutorial', await page.evaluate(() => !!document.activeElement?.closest('[data-testid="tutorial-caipo"]')));
  await confirmExit(page, true);
  check('Escape pede confirmação e encerra a reapresentação sem rebaixar conclusão', f.state.status === 'concluido');
  assertNoProductWrites(f.state);await f.context.close();

  if (onlyMascot) {
    check('sem erros de execução', errors.length === 0);
    console.log(JSON.stringify({ mode: 'mascote', checks: checks.length, errors, realUsersChanged: 0 }));return;
  }

  f = await fixture({ user: 3 });page = f.page;await go(page);await step(page, 'convite');await coach(page).getByRole('button', { name: 'Quero conhecer', exact: true }).click();await step(page, 'inicio');await next(page);await step(page, 'criar');await next(page);await step(page, 'disponibilidade');await demo(page).waitFor();
  const beforeExit = f.state.mutations.length;
  await exitButton(page).click();await coach(page).getByRole('button', { name: 'Continuar tutorial', exact: true }).waitFor();
  check('X pede confirmação sem fechar nem gravar escolha', await demo(page).count() === 1 && f.state.mutations.length === beforeExit && await coach(page).getAttribute('role') === 'alertdialog');
  await coach(page).getByRole('button', { name: 'Continuar tutorial', exact: true }).click();await step(page, 'disponibilidade');
  check('cancelar saída retorna à etapa e à demonstração', await demo(page).count() === 1 && f.state.mutations.length === beforeExit);
  await confirmExit(page, true);await demo(page).waitFor({ state: 'detached' });
  await page.waitForTimeout(50);
  check('saída depois de mudar de aba devolve o foco à interface', await page.evaluate(() => document.activeElement !== document.body && !!document.activeElement?.closest('main')));
  check('sair no meio limpa somente a demonstração', f.state.status === 'dispensado' && await page.locator('[data-tutorial="cronograma-criar"]').first().isVisible());assertNoProductWrites(f.state);await f.context.close();

  f = await fixture({ user: 4, blockFocus: true });page = f.page;await go(page);await page.waitForTimeout(1800);
  check('primeiro acesso aguarda um foco ativo terminar', await coach(page).count() === 0);
  f.state.blockFocus = false;await page.evaluate(() => { document.body.dataset.caipoFocoAtivo = 'false';window.dispatchEvent(new Event('focus')); });await step(page, 'convite');
  check('apresentação fica disponível depois do foco');await confirmExit(page);await f.context.close();

  f = await fixture({ user: 5, onboarding: false });page = f.page;await go(page);await page.waitForTimeout(1600);
  check('perfil inicial pendente não recebe tutorial das ferramentas', f.state.getTutorial === 0 && await coach(page).count() === 0);await f.context.close();

  f = await fixture({ user: 6, failPatch: true });page = f.page;await go(page);await step(page, 'convite');await confirmExit(page);
  await page.reload();await page.waitForTimeout(2000);check('falha ao salvar conserva escolha local sem repetir o convite', await coach(page).count() === 0 && f.state.status === 'pendente');assertNoProductWrites(f.state);await f.context.close();
  }

  if (!onlyMobile && process.env.CAIPO_QA_APENAS_GUARD_WIZARD !== '1') {
  f = await fixture({ user: 7, failGet: true });page = f.page;await go(page);await page.waitForTimeout(1500);
  check('falha de consulta não inventa tutorial concluído ou abre por suposição', await coach(page).count() === 0 && f.state.status === 'pendente');
  await page.goto('http://localhost:3000/configuracoes', { waitUntil: 'domcontentloaded' });await page.getByRole('button', { name: 'Rever tutorial', exact: true }).click();await step(page, 'convite');
  check('abertura manual funciona mesmo sem consultar preferência');await confirmExit(page, true);await f.context.close();

  f = await fixture({ user: 8, status: 'concluido' });page = f.page;await go(page);await page.waitForTimeout(1600);
  check('conta concluída não recebe apresentação automática', await coach(page).count() === 0);
  f.state.user = userId(81);f.state.status = 'pendente';await page.reload();await step(page, 'convite');
  check('trocar de conta não herda conclusão anterior');await confirmExit(page, true);await f.context.close();

  f = await fixture({ user: 9, blockDialog: true });page = f.page;await go(page);await page.waitForTimeout(1600);
  check('outra janela aberta adia a apresentação', await coach(page).count() === 0);
  f.state.blockDialog = false;await page.evaluate(() => { document.querySelector('#qa-dialog')?.remove();window.dispatchEvent(new Event('focus')); });await step(page, 'convite');
  check('fechar outra janela permite apresentação sem empilhar diálogos');await confirmExit(page, true);await f.context.close();

  const plan = { id: userId(101), usuario_id: userId(10), nome: 'Cronograma real preservado', updated_at: '2026-11-01T01:00:00Z', horario_acordar: '07:00', horario_dormir: '23:00', dias_disponiveis: [1,2,3,4,5], periodo_preferido: 'manha', tempo_max_sem_pausa: 50, intervalo_entre_sessoes: 15, varias_materias_por_dia: true, sessoes: [{ id: userId(102), cronograma_id: userId(101), materia: 'Matéria real', dia_semana: 1, horario_inicio: '09:00', horario_fim: '09:50', tipo: 'estudo' }] };
  f = await fixture({ user: 10, plan });page = f.page;await go(page);await step(page, 'convite');await coach(page).getByRole('button', { name: 'Quero conhecer', exact: true }).click();await step(page, 'inicio');await next(page);await step(page, 'criar');
  await page.locator('[data-tutorial="cronograma-criar"]').filter({ visible: true }).first().click();await step(page, 'disponibilidade');await demo(page).waitFor();
  check('conta com cronograma abre demonstração sem confirmação de substituir', await page.getByRole('alertdialog').count() === 0);
  await confirmExit(page, true);await demo(page).waitFor({ state: 'detached' });
  check('sair da demonstração preserva o cronograma existente', await page.getByText('Cronograma real preservado', { exact: true }).count() > 0 && f.state.plan.nome === 'Cronograma real preservado');assertNoProductWrites(f.state);await f.context.close();

  f = await fixture({ user: 11 });page = f.page;await go(page, '/login');await page.waitForTimeout(1500);
  check('autenticação não consulta nem mostra tutorial', f.state.getTutorial === 0 && await coach(page).count() === 0);await f.context.close();
  }

  if (!onlyMobile) {
  f = await fixture({ user: 12, deferTutorial: true });page = f.page;await go(page, '/cronograma');
  await page.getByRole('button', { name: 'Criar cronograma', exact: true }).click();await page.getByRole('dialog').waitFor();
  for (let attempt = 0; attempt < 30 && typeof f.state.releaseTutorial !== 'function'; attempt++) await page.waitForTimeout(50);
  assert.equal(typeof f.state.releaseTutorial, 'function');f.state.releaseTutorial();
  await page.waitForTimeout(1700);check('formulário real já aberto adia o primeiro convite do tutorial', await coach(page).count() === 0 && await demo(page).count() === 0);
  await page.getByRole('button', { name: 'Fechar criação de cronograma', exact: true }).click();await step(page, 'convite');
  check('fechar formulário real libera tutorial sem afetar o rascunho', f.state.mutations.length === 0);await confirmExit(page, true);await f.context.close();
  }

  if (process.env.CAIPO_QA_APENAS_COMPLEMENTO !== '1' && process.env.CAIPO_QA_APENAS_GUARD_WIZARD !== '1') {
  const mobileViewport = { width: 400, height: 707 };
  f = await fixture({ user: 13 });page = f.page;await page.setViewportSize(mobileViewport);await go(page);
  await page.getByRole('button', { name: 'Ver as etapas', exact: true }).click();
  for (const current of PASSOS_TUTORIAL) {
    await step(page, current.id);
    const layout = await coach(page).evaluate(element => {
      const r = element.getBoundingClientRect();
      const heading = element.querySelector('#tutorial-caipo-titulo');
      const speech = element.querySelector('#tutorial-caipo-fala');
      const h = heading?.getBoundingClientRect(), s = speech?.getBoundingClientRect();
      return { bounded: r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
        readable: !!h && !!s && h.width > 100 && s.width > 100 && getComputedStyle(speech).fontSize !== '0px',
        noTextOverflow: [heading, speech].every(e => e && e.scrollWidth <= e.clientWidth + 1) };
    });
    check('400 px mantém balão e texto legíveis: ' + current.id, layout.bounded && layout.readable && layout.noTextOverflow);
    if (current.id === 'criar') {
      const target = page.locator('main [data-tutorial="cronograma-criar"]');
      const bounds = await target.boundingBox();
      const panel = await coach(page).boundingBox();
      check('botão destacado do cronograma fica acima do balão', bounds && panel && bounds.y + bounds.height <= panel.y);
      await target.click();
      continue;
    }
    if (['inicio', 'pomodoro', 'flashcards', 'frequencia'].includes(current.id)) {
      await page.screenshot({ path: path.join(os.tmpdir(), `caipo-tutorial-mobile-${current.id}.png`) });
    }
    await exerciseDemo(page, current.id, true);
    if (current.id === 'flashcards-memoria') {
      await page.setViewportSize({ width: 320, height: 568 });await page.waitForTimeout(350);
      const example = page.getByTestId('tutorial-flashcard-exemplo');
      await example.getByRole('button', { name: 'Virar cartão de exemplo e mostrar resposta', exact: true }).click();
      await example.getByRole('button', { name: 'Errei', exact: true }).click();
      const bounds = await coach(page).boundingBox();
      check('cartão interativo também cabe e responde em 320 px', bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 321 && bounds.y + bounds.height <= 569 && await example.locator('[data-virado="true"]').count() === 1);
      await page.screenshot({ path: path.join(os.tmpdir(), 'caipo-tutorial-flashcard-320x568.png') });
      check('navegação e X continuam acessíveis com exemplo aberto em 320 px', await exitButton(page).isVisible() && await coach(page).getByRole('button', { name: 'Próximo', exact: true }).isVisible());
      await page.setViewportSize(mobileViewport);
    }
    await next(page);
  }
  await step(page, 'fim');check('passeio completo também conclui pelo celular', f.state.status === 'concluido');
  assertNoProductWrites(f.state);await f.context.close();
  }

  check('sem erros de execução', errors.length === 0);console.log(JSON.stringify({ mode: onlyMobile ? 'mobile' : process.env.CAIPO_QA_APENAS_GUARD_WIZARD === '1' ? 'guard-wizard' : process.env.CAIPO_QA_APENAS_COMPLEMENTO === '1' ? 'complemento' : 'completo', checks: checks.length, errors, realUsersChanged: 0 }));
})().catch(async error => { console.error(error);if (activePage && !activePage.isClosed()) { console.error('STEP ' + await coach(activePage).getAttribute('data-step-id').catch(() => 'absent'));console.error(JSON.stringify({ url: activePage.url(), tutorialReads: activeState?.getTutorial, navigation: activeState?.routes, refresh: activeState?.telemetry }));await activePage.screenshot({ path: path.join(os.tmpdir(), 'caipo-tutorial-error.png') }).catch(() => {}); }console.error(JSON.stringify({ checks: checks.length, errors }));process.exitCode = 1; }).finally(async () => { await browser?.close(); });
