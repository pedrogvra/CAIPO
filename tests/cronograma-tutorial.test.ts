import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as form from '../src/lib/cronograma-form';

interface Node { type: unknown; props: Record<string, unknown> }
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join('');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && 'props' in value) return text((value as Node).props.children);
  return '';
}

/** Runs the actual wizard with local React hooks and fail-fast persistence spies. */
function tutorial(extra: Record<string, unknown> = {}) {
  const states: unknown[] = [];
  let cursor = 0, closed = 0, persisted = 0;
  const props: Record<string, unknown> = { modoTutorial: true, integrado: true, onClose: () => { closed++; }, onSuccess: () => { throw new Error('A demonstration cannot report a saved schedule.'); }, ...extra };
  const forbidden = () => { persisted++;throw new Error('A demonstration cannot generate or persist data.'); };
  const useState = (initial: unknown) => {
    const i = cursor++;
    if (!(i in states)) states[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [states[i], (next: unknown) => { states[i] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(states[i]) : next; }];
  };
  const jsx = (type: unknown, values: Record<string, unknown>) => ({ type, props: values });
  const exports: { default?: (props: Record<string, unknown>) => unknown } = {};
  const source = ts.transpileModule(readFileSync('src/components/cronograma/CronogramaWizard.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  runInNewContext(source, { exports, console: { error: forbidden }, fetch: forbidden, requestAnimationFrame: () => {}, require: (name: string) => {
    if (name === 'react') return { useState, useRef: (initial: unknown) => useState({ current: initial })[0] };
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
    if (name === '@/lib/cronograma-form') return form;
    if (name === '@/services/algoritmos/gerarCronograma') return { gerarCronograma: forbidden };
    throw new Error('Unexpected module: ' + name);
  } });
  const render = () => { cursor = 0;return exports.default!(props); };
  const find = (predicate: (node: Node) => boolean) => {
    const found = nodes(render()).find(predicate);assert.ok(found);return found;
  };
  const click = (label: string) => (find(n => n.type === 'button' && text(n.props.children) === label).props.onClick as () => unknown)();
  return { props, render, find, click, text: () => text(render()), get closed() { return closed; }, get persisted() { return persisted; } };
}

test('o tutorial percorre o formulário real em quatro etapas sem gerar nem gravar cronograma', () => {
  const demo = tutorial();
  const layout = demo.find(n => n.props['data-tutorial-demo'] === 'true');
  assert.equal(layout.props['data-cronograma-integrado'], true);
  assert.match(demo.text(), /Demonstração: dados de exemplo. Nenhuma alteração será salva./);
  assert.match(demo.text(), /Quando você pode estudar\?/);
  assert.doesNotMatch(demo.text(), /Etapa 1 de 4/);
  demo.click('Continuar');assert.match(demo.text(), /O que já ocupa sua semana\?/);assert.match(demo.text(), /Aula de exemplo/);
  demo.click('Continuar');assert.match(demo.text(), /Quais matérias entram no plano\?/);assert.match(demo.text(), /Matemática/);
  const prioridade = () => demo.find(n => (n.props.materia as { nome?: string } | undefined)?.nome === 'Matemática');
  (prioridade().props.onChange as (peso: number) => void)(25);
  assert.equal((prioridade().props.materia as { peso_prioridade: number }).peso_prioridade, 25);
  demo.click('Continuar');assert.match(demo.text(), /Como você prefere estudar\?/);
  demo.click('Encerrar demonstração');demo.click('Encerrar demonstração');
  assert.equal(demo.closed, 2);assert.equal(demo.persisted, 0);
});

test('o comando controlado troca a etapa da demonstração sem depender de preenchimento', () => {
  const etapas: number[] = [];
  const demo = tutorial({ etapaTutorial: 1, onEtapaTutorialChange: (etapa: number) => etapas.push(etapa) });
  const wake = demo.find(n => n.props.label === 'Horário de acordar');
  (wake.props.onChange as (value: string) => void)('inválido');
  demo.click('Continuar');assert.deepEqual(etapas, [2]);
  demo.props.etapaTutorial = 3;
  assert.match(demo.text(), /Quais matérias entram no plano\?/);
  demo.click('Continuar');assert.deepEqual(etapas, [2, 4]);
  demo.props.etapaTutorial = 4;demo.click('Encerrar demonstração');
  assert.equal(demo.persisted, 0);
});

test('propriedade de etapa de tutorial não altera o formulário normal', () => {
  const normal = tutorial({ modoTutorial: false, etapaTutorial: 4 });
  assert.match(normal.text(), /Quando você pode estudar\?/);
  assert.doesNotMatch(normal.text(), /Demonstração:|Aula de exemplo|Encerrar demonstração/);
});

test('voltar no exemplo preserva somente as escolhas locais e não cria matérias no banco', () => {
  const demo = tutorial({ etapaTutorial: 3 });
  const campo = () => demo.find(n => n.props.label === 'Nova matéria');
  assert.ok((campo().props.opcoes as string[]).includes('Português'));
  (campo().props.onChange as (nome: string) => void)('Português');
  demo.click('Adicionar');
  assert.ok(!(campo().props.opcoes as string[]).includes('Português'));
  const prioridade = () => demo.find(n => (n.props.materia as { nome?: string } | undefined)?.nome === 'Português');
  assert.ok(prioridade());
  demo.props.etapaTutorial = 4;demo.click('Voltar');
  demo.props.etapaTutorial = 3;
  assert.ok(prioridade());
  assert.equal(demo.persisted, 0);
});

test('atalhos das etapas preservam o rascunho e a gravação volta à etapa com pendência', () => {
  const normal = tutorial({ modoTutorial: false });
  normal.click('3. Matérias');
  const campo = () => normal.find(n => n.props.label === 'Nova matéria');
  (campo().props.onChange as (nome: string) => void)('Matemática');
  normal.click('Adicionar');
  (campo().props.onChange as (nome: string) => void)('História');
  normal.click('4. Preferências');
  assert.match(normal.text(), /Como você prefere estudar\?/);
  normal.click('Criar cronograma');
  assert.equal(campo().props.value, 'História');
  assert.match(normal.text(), /Adicione a matéria digitada antes de continuar/);
  assert.equal(normal.persisted, 0);
});
