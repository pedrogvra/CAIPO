import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type { usePomodoro } from '../src/hooks/usePomodoro';

type Timer = ReturnType<typeof usePomodoro>;
type Props = Parameters<typeof usePomodoro>[0];
type Effect = { deps?: unknown[]; cleanup?: () => void; run?: () => void | (() => void) };
const source = ts.transpileModule(readFileSync('src/hooks/usePomodoro.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

/** Executes the actual hook, with only React scheduling and time isolated. */
function timerFixture(options: Partial<Props> = {}) {
  const slots: unknown[] = [], effects = new Map<number, Effect>(), intervals = new Map<number, () => void>();
  const completed: number[] = [], interrupted: { duration: number; reason: string }[] = [];
  let cursor = 0, dirty = true, mounted = true, now = 0, intervalId = 0, value: Timer;
  let props: Props = {
    tempoFoco: 1, tempoPausaCurta: 1, tempoPausaLonga: 2, sessoesAntesPausaLonga: 4,
    onSessaoConcluida: duration => { completed.push(duration); },
    onSessaoInterrompida: (duration, reason) => { interrupted.push({ duration, reason }); },
    onPausaConcluida: () => false,
    ...options,
  };
  const unchanged = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const useState = (initial: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [slots[i], (next: unknown) => {
      const resolved = typeof next === 'function' ? (next as (old: unknown) => unknown)(slots[i]) : next;
      if (!Object.is(resolved, slots[i])) { slots[i] = resolved; dirty = true; }
    }];
  };
  const useRef = (initial: unknown) => {
    const i = cursor++;
    return slots[i] ??= { current: initial };
  };
  const useCallback = (callback: unknown, deps: unknown[]) => {
    const i = cursor++, previous = slots[i] as { callback: unknown; deps: unknown[] } | undefined;
    if (!previous || !unchanged(previous.deps, deps)) slots[i] = { callback, deps };
    return (slots[i] as { callback: unknown }).callback;
  };
  const useEffect = (run: () => void | (() => void), deps?: unknown[]) => {
    const i = cursor++, previous = effects.get(i);
    if (!previous || !unchanged(previous.deps, deps)) effects.set(i, { ...previous, deps, run });
  };
  const exports: { usePomodoro?: (props: Props) => Timer } = {};
  runInNewContext(source, {
    exports,
    require: (name: string) => {
      if (name === 'react') return { useState, useRef, useCallback, useEffect };
      if (name === '@/lib/utils') return { formatTime: (seconds: number) => `${Math.floor(seconds / 60)}:${seconds % 60}` };
      throw new Error(`Unexpected hook dependency ${name}`);
    },
    Date: { now: () => now },
    window: {},
    setInterval: (fn: () => void) => { intervals.set(++intervalId, fn); return intervalId; },
    clearInterval: (id: number) => intervals.delete(id),
  });
  const render = () => {
    cursor = 0; dirty = false; value = exports.usePomodoro!(props);
    for (const effect of effects.values()) {
      if (!effect.run) continue;
      const run = effect.run; effect.run = undefined;
      effect.cleanup?.(); effect.cleanup = run() || undefined;
    }
    return value;
  };
  const flush = async () => {
    for (let pass = 0; pass < 30; pass++) {
      if (dirty && mounted) render();
      await Promise.resolve(); await Promise.resolve();
      if (!dirty || !mounted) return;
    }
    throw new Error('Hook did not settle');
  };
  return {
    completed, interrupted, render, flush,
    get value() { return value; },
    get runningIntervals() { return intervals.size; },
    update(next: Partial<Props>) { props = { ...props, ...next }; dirty = true; },
    tick(milliseconds: number) { now += milliseconds; for (const fn of [...intervals.values()]) fn(); },
    unmount() { mounted = false; for (const effect of effects.values()) effect.cleanup?.(); },
  };
}

test('foco completo dispara uma única conclusão e inicia descanso; descanso não conta como foco', async () => {
  const t = timerFixture(); await t.flush();
  assert.deepEqual(t.completed, []);
  t.value.iniciar('focus'); await t.flush();
  t.tick(60_000); await t.flush();
  assert.deepEqual(t.completed, [1]);
  assert.equal(t.value.estado, 'pausa_curta');
  for (let i = 0; i < 4; i++) { t.render(); await t.flush(); }
  assert.deepEqual(t.completed, [1]);
  t.tick(60_000); await t.flush();
  assert.deepEqual(t.completed, [1]);
  assert.equal(t.value.estado, 'idle');
  assert.equal(t.runningIntervals, 0);
});

test('re-renderizar com callbacks e configuração diferentes não duplica a conclusão', async () => {
  const t = timerFixture(); await t.flush(); t.value.iniciar('focus'); await t.flush();
  t.tick(60_000); t.render();
  t.update({ tempoFoco: 2, onSessaoConcluida: duration => { t.completed.push(duration); } });
  t.render(); await t.flush();
  assert.deepEqual(t.completed, [1]);
  assert.equal(t.value.estado, 'pausa_curta');
});

test('pausar antes do fim conserva o foco e só permite concluir depois de retomar', async () => {
  const t = timerFixture(); await t.flush(); t.value.iniciar('focus'); await t.flush();
  t.tick(30_000); await t.flush(); t.value.pausar(); await t.flush();
  t.tick(120_000); await t.flush();
  assert.deepEqual(t.completed, []);
  assert.equal(t.value.tempoRestante, 30);
  t.value.retomar(); await t.flush(); t.tick(30_000); await t.flush();
  assert.deepEqual(t.completed, [1]);
});

test('a duração total acompanha a sessão iniciada e se mantém durante a pausa do relógio', async () => {
  const t = timerFixture(); await t.flush();
  t.value.iniciar('focus', 2); await t.flush();
  assert.equal(t.value.duracaoTotal, 120);
  t.tick(30_000); await t.flush();
  t.value.pausar(); await t.flush();
  assert.equal(t.value.duracaoTotal, 120);
  assert.equal(t.value.tempoRestante, 90);
  t.value.retomar(); await t.flush();
  t.tick(90_000); await t.flush();
  assert.equal(t.value.estado, 'pausa_curta');
  assert.equal(t.value.duracaoTotal, 60);
  assert.equal(t.value.tempoRestante, 60);
});

for (const action of ['pausar', 'resetar', 'finalizar', 'pular', 'definirModo', 'unmount'] as const) {
  test(`${action} invalida uma conclusão no zero que ainda estava na fila`, async () => {
    const t = timerFixture(); await t.flush(); t.value.iniciar('focus'); await t.flush();
    t.tick(60_000); t.render(); // The real hook now has a queued completion microtask.
    if (action === 'unmount') t.unmount();
    else if (action === 'definirModo') t.value.definirModo('pausa_curta');
    else if (action === 'finalizar') t.value.finalizar('Usuário encerrou');
    else t.value[action]();
    await t.flush();
    assert.deepEqual(t.completed, []);
    if (action === 'finalizar') assert.equal(t.interrupted.length, 1);
  });
}

test('encerrar um foco incompleto registra interrupção sem disparar conclusão', async () => {
  const t = timerFixture(); await t.flush(); t.value.iniciar('focus'); await t.flush();
  t.tick(20_000); await t.flush(); t.value.finalizar('Interrompido'); await t.flush();
  t.tick(60_000); await t.flush();
  assert.deepEqual(t.completed, []);
  assert.equal(t.interrupted.length, 1);
  assert.equal(t.value.estado, 'idle');
});

for (const mode of ['pausa_curta', 'pausa_longa'] as const) {
  test(`${mode} iniciada diretamente não dispara conclusão de foco`, async () => {
    const t = timerFixture(); await t.flush(); t.value.iniciar(mode); await t.flush();
    t.tick(120_000); await t.flush();
    assert.deepEqual(t.completed, []);
    assert.equal(t.value.estado, 'idle');
  });
}

test('dois ciclos reais distintos geram uma conclusão por ciclo com a duração efetiva', async () => {
  const t = timerFixture(); await t.flush(); t.value.iniciar('focus', 2); await t.flush();
  t.tick(120_000); await t.flush(); t.tick(60_000); await t.flush();
  t.value.iniciar('focus', 3); await t.flush(); t.tick(180_000); await t.flush();
  assert.deepEqual(t.completed, [2, 3]);
});

test('a quarta sessão completa abre a pausa longa e mantém o ciclo cheio até o fim do descanso', async () => {
  const t = timerFixture(); await t.flush();
  for (let numero = 1; numero <= 4; numero++) {
    t.value.iniciar('focus'); await t.flush();
    t.tick(60_000); await t.flush();
    assert.equal(t.value.focosConcluidos, numero);
    assert.equal(t.value.estado, numero === 4 ? 'pausa_longa' : 'pausa_curta');
    if (numero < 4) {
      t.tick(60_000); await t.flush();
      assert.equal(t.value.focosConcluidos, numero);
    }
  }
  t.tick(60_000); await t.flush();
  assert.equal(t.value.focosConcluidos, 4);
  t.tick(60_000); await t.flush();
  assert.equal(t.value.estado, 'idle');
  assert.equal(t.value.focosConcluidos, 0);
  assert.equal(t.completed.length, 4);
});

test('foco interrompido e pausa manual preservam as conclusões já conquistadas', async () => {
  const t = timerFixture({ sessoesAntesPausaLonga: 2 }); await t.flush();
  t.value.iniciar('focus'); await t.flush();
  t.tick(60_000); await t.flush();
  t.value.definirModo('focus'); await t.flush();
  t.value.iniciar('focus'); await t.flush();
  t.tick(30_000); await t.flush();
  t.value.finalizar('Interrompido'); await t.flush();
  assert.equal(t.value.focosConcluidos, 1);
  t.value.iniciar('pausa_longa'); await t.flush();
  t.tick(120_000); await t.flush();
  assert.equal(t.value.focosConcluidos, 1);
  t.value.iniciar('focus'); await t.flush();
  t.tick(60_000); await t.flush();
  assert.equal(t.value.estado, 'pausa_longa');
  assert.equal(t.value.focosConcluidos, 2);
  t.value.definirModo('focus'); await t.flush();
  assert.equal(t.value.focosConcluidos, 0);
  assert.deepEqual(t.completed, [1, 1]);
});

test('montar ou reiniciar o timer não inventa uma conclusão anterior', async () => {
  const t = timerFixture(); await t.flush(); t.value.resetar(); await t.flush();
  t.tick(86_400_000); await t.flush();
  assert.deepEqual(t.completed, []);
  assert.equal(t.value.iniciado, false);
});
