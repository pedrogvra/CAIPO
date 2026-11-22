import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as validation from '../src/lib/flashcards-validation';
import type { Flashcard, FlashcardInput } from '../src/types/flashcard';

interface ElementNode { type: unknown; props: Record<string, unknown> }
const jsx = (type: unknown, props: Record<string, unknown>): ElementNode => ({ type, props });
function nodes(value: unknown): ElementNode[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (typeof value !== 'object' || value === null || !('props' in value)) return [];
  const element = value as ElementNode;
  return [element, ...nodes(element.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join('');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return typeof value === 'object' && value !== null && 'props' in value ? text((value as ElementNode).props.children) : '';
}
const normalized = (value: unknown) => JSON.parse(JSON.stringify(value));

/** Uses the actual editor event handlers; persistence is isolated before import. */
function editor(options: { card?: Flashcard; vagas?: number; materias?: string[]; gate?: Promise<void>; failure?: boolean; espera?: number } = {}) {
  const state: unknown[] = [];
  let cursor = 0;
  const calls = { singles: [] as FlashcardInput[], batches: [] as FlashcardInput[][], closed: 0, focused: [] as string[] };
  const useState = (initial: unknown) => {
    const index = cursor++;
    if (!(index in state)) state[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [state[index], (next: unknown) => {
      state[index] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(state[index]) : next;
    }];
  };
  const exports: { default?: (props: Record<string, unknown>) => unknown } = {};
  const output = ts.transpileModule(readFileSync(resolve('src/components/flashcards/FlashcardEditor.tsx'), 'utf8'), {
    fileName: 'FlashcardEditor.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  runInNewContext(output, {
    exports,
    Error,
    require: (name: string) => {
      if (name === 'react') return { useState, useRef: (value: unknown) => useState({ current: value })[0], useEffect: () => {} };
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === '@/lib/flashcards-validation') return validation;
      if (name === './FlashcardEditor.module.css') return {};
      throw new Error(`Unexpected dependency: ${name}`);
    },
    document: { getElementById: (id: string) => ({ focus: () => { calls.focused.push(id); } }) },
    window: { requestAnimationFrame: (action: () => void) => action() },
  });
  const save = async () => {
    if (options.gate) await options.gate;
    if (options.failure) throw new Error('Falha de gravação simulada.');
  };
  const render = () => {
    cursor = 0;
    return exports.default!({
      card: options.card ?? null, materias: options.materias ?? [], vagasDisponiveis: options.vagas ?? 50,
      aguardeSegundos: options.espera ?? 0,
      onSave: async (input: FlashcardInput) => { calls.singles.push(input); await save(); },
      onSaveMany: async (inputs: FlashcardInput[]) => { calls.batches.push(inputs); await save(); },
      onClose: () => { calls.closed++; },
    });
  };
  const find = (predicate: (node: ElementNode) => boolean) => {
    const found = nodes(render()).find(predicate);
    assert.ok(found, 'Expected editor control was not rendered');
    return found;
  };
  return {
    calls,
    find,
    render,
    text: () => text(render()),
    click: (label: string) => {
      const button = find(node => node.type === 'button' && (node.props['aria-label'] === label || text(node.props.children).trim() === label));
      assert.notEqual(button.props.disabled, true, `Button ${label} must be available`);
      (button.props.onClick as () => void)();
    },
    input: (name: string, value: string) => {
      const input = find(node => node.props['aria-label'] === name || node.props.id === name);
      (input.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } });
    },
    value: (name: string) => find(node => node.props['aria-label'] === name || node.props.id === name).props.value,
    submit: () => (find(node => node.type === 'form').props.onSubmit as (event: { preventDefault: () => void }) => Promise<void>)({ preventDefault: () => {} }),
    cancel: () => (find(node => node.type === 'dialog').props.onCancel as (event: { preventDefault: () => void }) => void)({ preventDefault: () => {} }),
  };
}

const fillCard = (ui: ReturnType<typeof editor>, index: number, pergunta = `Pergunta ${index}?`, resposta = `Resposta ${index}.`) => {
  ui.input(`Pergunta do cartão ${index}`, pergunta);
  ui.input(`Resposta do cartão ${index}`, resposta);
};

test('editor oferece matérias prontas, Geral e opção personalizada sem exigir digitação', () => {
  const ui = editor({ materias: ['Biologia', 'Astronomia'] });
  const select = ui.find(node => node.type === 'select');
  const options = nodes(select.props.children).filter(node => node.type === 'option');
  for (const materia of validation.MATERIAS_FLASHCARDS) assert.ok(options.some(option => text(option.props.children) === materia));
  assert.equal(options.filter(option => text(option.props.children) === 'Biologia').length, 1);
  assert.ok(options.some(option => text(option.props.children) === 'Astronomia'));
  assert.equal(select.props.value, '');
  assert.equal(nodes(ui.render()).filter(node => node.type === 'input').length, 0);
});

test('todos os pares são enviados juntos uma única vez com a matéria selecionada', async () => {
  const ui = editor();
  fillCard(ui, 1, '  Pergunta A?  ', '  Resposta A.  ');
  ui.click('＋ Adicionar outro cartão');
  fillCard(ui, 2, 'Pergunta B?', 'Resposta B.');
  ui.input('flashcard-materia', 'materia:Matemática');
  await ui.submit();
  assert.deepEqual(normalized(ui.calls.batches), [[
    { pergunta: 'Pergunta A?', resposta: 'Resposta A.', materia: 'Matemática' },
    { pergunta: 'Pergunta B?', resposta: 'Resposta B.', materia: 'Matemática' },
  ]]);
  assert.equal(ui.calls.singles.length, 0);
  assert.equal(ui.calls.closed, 1);
});

test('um segundo cartão incompleto bloqueia o lote inteiro, mantém o primeiro e foca o erro', async () => {
  const ui = editor();
  fillCard(ui, 1);
  ui.click('＋ Adicionar outro cartão');
  await ui.submit();
  assert.equal(ui.calls.batches.length, 0);
  assert.match(ui.text(), /Cartão 2: Informe uma pergunta/);
  assert.equal(ui.value('Pergunta do cartão 1'), 'Pergunta 1?');
  assert.equal(ui.calls.focused.at(-1), 'flashcard-pergunta-2');
});

test('remoção mantém os rascunhos restantes e os IDs de campos não se repetem', () => {
  const ui = editor();
  fillCard(ui, 1);
  ui.click('＋ Adicionar outro cartão');
  fillCard(ui, 2);
  ui.click('＋ Adicionar outro cartão');
  fillCard(ui, 3);
  ui.click('Remover cartão 2');
  assert.equal(ui.value('Pergunta do cartão 2'), 'Pergunta 3?');
  ui.click('＋ Adicionar outro cartão');
  assert.equal(ui.value('Pergunta do cartão 3'), '');
  const fieldIds = nodes(ui.render()).filter(node => node.type === 'textarea').map(node => node.props.id);
  assert.equal(new Set(fieldIds).size, fieldIds.length);
});

test('adicionar respeita o limite de10 e as vagas restantes da conta', () => {
  for (const vagas of [1, 2, 10, 50]) {
    const ui = editor({ vagas });
    const maximo = Math.min(10, vagas);
    for (let i = 1; i < maximo; i++) ui.click('＋ Adicionar outro cartão');
    const button = ui.find(node => node.type === 'button' && text(node.props.children).trim() === '＋ Adicionar outro cartão');
    assert.equal(button.props.disabled, true);
    assert.equal(nodes(ui.render()).filter(node => node.type === 'textarea').length, maximo * 2);
  }
});

test('conta sem vagas não cria novos cartões nem mesmo ao submeter diretamente', async () => {
  const ui = editor({ vagas: 0 });
  fillCard(ui, 1);
  await ui.submit();
  assert.equal(ui.calls.batches.length, 0);
  assert.match(ui.text(), /limite de 50 flashcards/);
});

test('espera bloqueia novo envio sem apagar rascunhos e sem bloquear edição', async () => {
  const ui = editor({ espera: 35 });
  fillCard(ui, 1);
  await ui.submit();
  assert.equal(ui.calls.batches.length, 0);
  assert.equal(ui.value('Pergunta do cartão 1'), 'Pergunta 1?');
  assert.match(ui.text(), /Aguarde 35/);
  const edit = editor({ espera: 35, card: { id: 'id', pergunta: 'P', resposta: 'R', materia: '', created_at: '', updated_at: '' } });
  await edit.submit(); assert.equal(edit.calls.singles.length, 1);
});

test('pergunta e resposta têm limites menores sem truncar texto antigo', async () => {
  const ui = editor();
  assert.equal(ui.find(node => node.props.id === 'flashcard-pergunta-1').props.maxLength, 200);
  assert.equal(ui.find(node => node.props.id === 'flashcard-resposta-1').props.maxLength, 600);
  fillCard(ui, 1, 'p'.repeat(201), 'r'); await ui.submit();
  assert.equal(ui.calls.batches.length, 0);
  assert.match(ui.text(), /200 caracteres/);
});

test('editar funciona sem vagas e preserva uma matéria antiga fora do catálogo', async () => {
  const card: Flashcard = { id: 'card', pergunta: 'Original?', resposta: 'Original.', materia: 'Filosofia', created_at: '', updated_at: '' };
  const ui = editor({ card, vagas: 0 });
  ui.input('Resposta do cartão 1', 'Nova resposta.');
  await ui.submit();
  assert.deepEqual(normalized(ui.calls.singles), [{ pergunta: 'Original?', resposta: 'Nova resposta.', materia: 'Filosofia' }]);
  assert.equal(ui.calls.batches.length, 0);
  assert.equal(ui.calls.closed, 1);
});

test('falha do servidor mantém todos os rascunhos e permite uma nova tentativa', async () => {
  const ui = editor({ failure: true });
  fillCard(ui, 1);
  ui.click('＋ Adicionar outro cartão');
  fillCard(ui, 2);
  await ui.submit();
  assert.equal(ui.calls.closed, 0);
  assert.match(ui.text(), /Falha de gravação simulada/);
  assert.equal(ui.value('Pergunta do cartão 2'), 'Pergunta 2?');
  await ui.submit();
  assert.equal(ui.calls.batches.length, 2);
});

test('envio lento bloqueia clique duplo, alterações e cancelamento até concluir', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ui = editor({ gate });
  fillCard(ui, 1);
  const first = ui.submit();
  await ui.submit();
  ui.cancel();
  assert.equal(ui.calls.batches.length, 1);
  assert.equal(ui.calls.closed, 0);
  assert.equal(ui.find(node => node.type === 'fieldset').props.disabled, true);
  assert.equal(ui.find(node => node.type === 'button' && text(node.props.children) === 'Cancelar').props.disabled, true);
  release();
  await first;
  assert.equal(ui.calls.closed, 1);
});

test('Outra matéria é opcional, mas exige nome quando selecionada', async () => {
  const ui = editor();
  fillCard(ui, 1);
  ui.input('flashcard-materia', 'nova-materia');
  await ui.submit();
  assert.equal(ui.calls.batches.length, 0);
  assert.equal(ui.calls.focused.at(-1), 'flashcard-outra-materia');
  ui.input('flashcard-outra-materia', '  Filosofia  ');
  await ui.submit();
  assert.equal(ui.calls.batches[0][0].materia, 'Filosofia');
});
