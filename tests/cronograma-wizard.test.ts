import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as form from '../src/lib/cronograma-form';
import { gerarCronograma } from '../src/services/algoritmos/gerarCronograma';
import type { CronogramaCompleto, Materia } from '../src/types/cronograma';

interface ElementNode { type: unknown; props: Record<string, unknown> }
function nodes(value: unknown): ElementNode[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (typeof value !== 'object' || value === null || !('props' in value)) return [];
  const element = value as ElementNode;
  return [element, ...nodes(element.props.children)];
}
function content(value: unknown): string {
  if (Array.isArray(value)) return value.map(content).join('');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && value !== null && 'props' in value) return content((value as ElementNode).props.children);
  return '';
}

/** Invoke the real component with local hooks; all persistence is stubbed before import. */
function wizard(initial: CronogramaCompleto | null = null, materiasDisponiveis: Materia[] = [], savingGate?: Promise<void>) {
  const state: unknown[] = [];
  const requests: Array<{ path: string; method: string | undefined; body: { materias: unknown[]; sessoes: unknown[] } }> = [];
  let cursor = 0;
  const jsx = (type: unknown, props: Record<string, unknown>): ElementNode => ({ type, props });
  const useState = (initialValue: unknown) => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initialValue === 'function' ? (initialValue as () => unknown)() : initialValue;
    return [state[index], (next: unknown) => {
      state[index] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(state[index]) : next;
    }];
  };
  const exports: { default?: (props: Record<string, unknown>) => unknown } = {};
  const dependencies: Record<string, unknown> = {
    react: { useState, useRef: (value: unknown) => useState({ current: value })[0] },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@/lib/cronograma-form': form,
    '@/services/algoritmos/gerarCronograma': { gerarCronograma },
  };
  const output = ts.transpileModule(readFileSync(resolve('src/components/cronograma/CronogramaWizard.tsx'), 'utf8'), {
    fileName: 'CronogramaWizard.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(output, {
    exports,
    require: (name: string) => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    console: { error: () => undefined },
    fetch: async (path: string, options: RequestInit) => {
      requests.push({ path, method: options.method, body: JSON.parse(String(options.body)) });
      if (savingGate) {
        await savingGate;
        return Response.json({ error: 'Falha de gravação simulada' }, { status: 500 });
      }
      return Response.json({ cronograma: { id: 'new-schedule' } });
    },
  });
  const render = () => {
    cursor = 0;
    return exports.default!({ cronogramaInicial: initial, materiasDisponiveis, onClose: () => {}, onSuccess: () => {} });
  };
  const find = (predicate: (element: ElementNode) => boolean) => {
    const found = nodes(render()).find(predicate);
    assert.ok(found, 'Expected component control was not rendered');
    return found;
  };
  return {
    requests,
    render,
    find,
    click: (label: string) => {
      const button = find(element => element.type === 'button' && (content(element.props.children) === label || element.props['data-dia'] === label));
      assert.notEqual(button.props.disabled, true, `Button ${label} must be interactive`);
      return (button.props.onClick as () => unknown)();
    },
    input: (placeholder: string, value: string) => {
      const input = find(element => element.type === 'input' && element.props.placeholder === placeholder);
      (input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } });
    },
    text: () => content(render()),
  };
}

function savedSchedule(): CronogramaCompleto {
  return {
    id: 'schedule', usuario_id: 'user', nome: 'Semana', horario_acordar: '07:00', horario_dormir: '23:00',
    dias_disponiveis: [1, 2], periodo_preferido: 'manha', tempo_max_sem_pausa: 50,
    intervalo_entre_sessoes: 15, varias_materias_por_dia: true,
    sessoes: [
      { id: 'study', cronograma_id: 'schedule', materia: '  MATEMÁTICA  ', dia_semana: 2, horario_inicio: '09:00', horario_fim: '09:50', tipo: 'estudo' },
      { id: 'fixed', cronograma_id: 'schedule', materia: 'Aula', dia_semana: 1, horario_inicio: '08:00', horario_fim: '09:00', tipo: 'atividade_fixa' },
    ],
  };
}

test('atividade pode ser cadastrada no domingo sem tornar domingo um dia de estudo', () => {
  const component = wizard();
  component.click('Próximo');
  component.input('Nome da atividade', 'Treino');
  component.click('Dom');
  component.click('+ Adicionar atividade');
  assert.match(component.text(), /Treino – 08:00 às 09:00Dom/);
  component.click('Voltar');
  const sunday = component.find(element => element.type === 'button' && element.props['data-dia'] === 'Dom');
  assert.equal(sunday.props['aria-pressed'], false);
  assert.match(content(sunday.props.children), /Sem estudo/);
});

test('editar atividade permite desmarcar dia que foi retirado da disponibilidade de estudo', () => {
  const component = wizard(savedSchedule());
  component.click('Seg');
  component.click('Próximo');
  component.click('Editar');
  component.click('Seg');
  component.click('Dom');
  component.click('Salvar alterações');
  assert.match(component.text(), /Aula – 08:00 às 09:00Dom/);
  assert.doesNotMatch(component.text(), /Aula – 08:00 às 09:00Seg/);
});

test('edição recupera a matéria existente com sua cor e prioridade apesar da grafia antiga', () => {
  const component = wizard(savedSchedule(), [{ id: 'saved-subject', usuario_id: 'user', nome: 'Matemática', cor: '#22c55e', peso_prioridade: 25 }]);
  component.click('Próximo');
  component.click('Próximo');
  const color = component.find(element => element.type === 'button' && element.props['aria-label'] === 'Escolher cor para Matemática');
  assert.equal((color.props.style as Record<string, unknown>).background, '#22c55e');
  const priority = component.find(element => element.type === 'select' && element.props.value === 25);
  assert.ok(priority);
});

test('matéria digitada sem adicionar impede avançar e não é descartada silenciosamente', () => {
  const component = wizard();
  component.click('Próximo');
  component.click('Próximo');
  component.click('+ Matemática');
  component.input('Outra matéria', 'Filosofia');
  component.click('Próximo');
  assert.match(component.text(), /Matérias selecionadas/);
  assert.match(component.text(), /Adicione a matéria digitada antes de continuar/);
  component.click('Adicionar');
  component.click('Próximo');
  assert.match(component.text(), /Período preferido de estudo/);
});

test('atividade em edição precisa ser salva antes de avançar', () => {
  const component = wizard(savedSchedule());
  component.click('Próximo');
  component.click('Editar');
  component.input('Nome da atividade', 'Aula alterada');
  component.click('Próximo');
  assert.match(component.text(), /Atividades Fixas/);
  assert.match(component.text(), /Adicione ou salve a atividade em edição antes de continuar/);
  component.click('Salvar alterações');
  component.click('Próximo');
  assert.match(component.text(), /Matérias selecionadas/);
});

test('gravação congela as preferências até terminar e libera o formulário após erro', async () => {
  let liberar!: () => void;
  const savingGate = new Promise<void>(resolve => { liberar = resolve; });
  const component = wizard(savedSchedule(), [], savingGate);
  component.click('Próximo');
  component.click('Próximo');
  component.click('Próximo');
  const saving = component.click('Criar Cronograma');
  assert.equal(component.find(element => element.type === 'fieldset').props.disabled, true);
  assert.equal(component.find(element => element.props.className === 'cronograma-wizard-scroll cronograma-wizard-card').props['aria-busy'], true);
  liberar();
  await saving;
  assert.equal(component.find(element => element.type === 'fieldset').props.disabled, false);
  assert.ok(component.find(element => element.props.role === 'alert'));
});

test('gravação envia matérias e sessões em uma única requisição', async () => {
  const component = wizard(savedSchedule(), [
    { id: 'saved-subject', usuario_id: 'user', nome: 'Matemática', cor: '#22c55e', peso_prioridade: 25 },
    { id: 'old-subject', usuario_id: 'user', nome: 'História', cor: '#1E55A8', peso_prioridade: 10 },
  ]);
  component.click('Próximo'); component.click('Próximo'); component.click('Próximo');
  await component.click('Criar Cronograma');
  assert.equal(component.requests.length, 1);
  const [request] = component.requests;
  assert.equal(request.path, '/api/cronograma');
  assert.equal(request.method, 'POST');
  assert.deepEqual(request.body.materias, [{ nome: 'Matemática', cor: '#22c55e', peso_prioridade: 25 }]);
  assert.ok(request.body.sessoes.length > 0);
});

test('dias de estudo mostram estado explícito e seleção acessível ao alternar', () => {
  const component = wizard();
  const day = (label: string) => component.find(element => element.type === 'button' && element.props['data-dia'] === label);
  assert.equal(day('Seg').props['aria-pressed'], true);
  assert.match(content(day('Seg').props.children), /Estudo/);
  assert.match(content(day('Dom').props.children), /Sem estudo/);
  component.click('Seg');
  assert.equal(day('Seg').props['aria-pressed'], false);
  assert.match(content(day('Seg').props.children), /Sem estudo/);
  assert.match(component.text(), /4 dias para estudo · 3 dias sem estudo/);
});

test('revisão explica dias indisponíveis e permite corrigir disponibilidade sem perder matéria', () => {
  const component = wizard(savedSchedule());
  component.click('Próximo'); component.click('Próximo'); component.click('Próximo');
  const day = (label: string) => component.find(element => element.type === 'button' && element.props['data-dia'] === label);
  assert.equal(day('Dom').props.disabled, true);
  assert.match(String(day('Dom').props['aria-label']), /indisponível, dia sem estudo/);
  assert.equal(day('Seg').props.disabled, false);
  component.click('Seg'); assert.equal(day('Seg').props['aria-pressed'], true);
  component.click('Alterar dias de estudo na etapa 1');
  component.click('Seg');
  component.click('Próximo'); component.click('Próximo'); component.click('Próximo');
  assert.equal(day('Seg').props.disabled, true);
  assert.equal(day('Seg').props['aria-pressed'], false);
  component.click('Voltar');
  assert.match(component.text(), /Matemática/i);
});
