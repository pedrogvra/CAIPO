import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarCronograma } from '../src/services/algoritmos/gerarCronograma';
import { validateCronogramaInput } from '../src/lib/cronograma-persistence';

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const days = [[1], [1, 3, 5], [0, 6], [1, 2, 3, 4, 5]];
const periods = ['manha', 'tarde', 'noite'];
const durations = [25, 30, 50, 90];
const weights = [5, 10, 15, 20, 25];
let scenario = 0;

for (let count = 1; count <= 10; count++) {
  for (const period of periods) for (const duration of durations) {
    for (const interval of [5, 15] as const) for (const many of [false, true]) for (const selectedDays of days) {
      const seed = scenario++;
      test(`invariantes ${seed}: ${count} matérias, ${period}, ${duration}/${interval} min, ${many ? 'muitas' : 'poucas'}, dias ${selectedDays}`, () => {
        const activity = seed % 5;
        const config: Parameters<typeof gerarCronograma>[0] = {
          horario_acordar: seed % 2 ? '06:00' : '07:00',
          horario_dormir: seed % 2 ? '22:00' : '23:00',
          dias_disponiveis: selectedDays,
          materias: Array.from({ length: count }, (_, index) => ({
            id: `m-${index}`, usuario_id: 'test', nome: `Matéria ${index + 1}`,
            peso_prioridade: weights[(seed + index) % weights.length], cor: '#1E55A8',
          })),
          atividades_fixas: activity === 0 ? [] : [{
            nome: 'Compromisso', dias_semana: [selectedDays[0]],
            horario_inicio: ['00:00', '15:00', '07:00', '12:00', '07:00'][activity],
            horario_fim: ['00:00', '16:00', '08:30', '13:00', '12:00'][activity],
          }],
          tempo_max_sem_pausa: duration, intervalo_entre_sessoes: interval,
          periodo_preferido: period, varias_materias_por_dia: many,
          criar_dia_revisao: seed % 7 === 0 && selectedDays.length > 1,
          dia_revisao: selectedDays.at(-1),
        };
        const original = JSON.stringify(config);
        let sessions: ReturnType<typeof gerarCronograma>;
        try { sessions = gerarCronograma(config); }
        catch (error) {
          assert.match((error as Error).message, /capacidade|tempo disponível|revisão|distribuir todas as matérias/i);
          assert.equal(JSON.stringify(config), original, 'Não deve alterar a configuração ao rejeitá-la');
          return;
        }
        assert.deepEqual(gerarCronograma(config), sessions, 'Mesmos dados devem gerar o mesmo resultado');
        assert.doesNotThrow(() => validateCronogramaInput({
          ...config, nome: 'Teste integrado', sessoes: [...sessions, ...config.atividades_fixas.flatMap(fixed => fixed.dias_semana.map(dia => ({
            materia: fixed.nome, dia_semana: dia, horario_inicio: fixed.horario_inicio, horario_fim: fixed.horario_fim, tipo: 'atividade_fixa',
          })))],
        }), 'Todo resultado do gerador deve poder ser salvo pela API');
        assert.equal(JSON.stringify(config), original, 'A configuração original deve permanecer intacta');
        const wake = minutes(config.horario_acordar) + 30, sleep = minutes(config.horario_dormir) - 60;
        let [start, end] = period === 'manha' ? [wake, Math.min(sleep, 720)]
          : period === 'tarde' ? [Math.max(wake, 780), Math.min(sleep, 1080)]
            : [Math.max(wake, 1080), sleep];
        if (end - start < 90) [start, end] = [wake, sleep];
        const names = new Set(config.materias.map(m => m.nome));
        for (const session of sessions) {
          assert.match(session.horario_inicio, /^([01]\d|2[0-3]):[0-5]\d$/);
          assert.match(session.horario_fim, /^([01]\d|2[0-3]):[0-5]\d$/);
          const from = minutes(session.horario_inicio), to = minutes(session.horario_fim);
          assert.ok(selectedDays.includes(session.dia_semana), 'Sessão deve estar em um dia selecionado');
          assert.ok(names.has(session.materia), 'Sessão deve usar uma matéria selecionada');
          assert.ok(from >= start && to <= end, `Sessão ${session.horario_inicio}–${session.horario_fim} fora do período ${period}`);
          assert.ok(to > from && to - from >= 25, 'Duração mínima positiva de 25 minutos');
          assert.ok(to - from <= Math.min(duration, 50), 'Respeitar máximo de foco e teto de 50 minutos');
          for (const fixed of config.atividades_fixas.filter(a => a.dias_semana.includes(session.dia_semana))) {
            assert.ok(to <= minutes(fixed.horario_inicio) - 15 || from >= minutes(fixed.horario_fim) + 15, 'Respeitar atividades e margem de 15 minutos');
          }
        }
        const study = sessions.filter(s => s.tipo === 'estudo');
        assert.equal(new Set(study.map(s => s.materia)).size, count, 'Não omitir matérias silenciosamente');
        for (const day of selectedDays) {
          const sorted = sessions.filter(s => s.dia_semana === day).sort((a, b) => minutes(a.horario_inicio) - minutes(b.horario_inicio));
          for (let i = 1; i < sorted.length; i++) {
            assert.ok(minutes(sorted[i].horario_inicio) - minutes(sorted[i - 1].horario_fim) >= interval, 'Respeitar pausa e evitar sobreposição');
          }
          if (!many) assert.ok(new Set(study.filter(s => s.dia_semana === day).map(s => s.materia)).size <= Math.max(1, Math.floor(count / 2)), 'Respeitar limite de matérias diferentes por dia');
        }
        if (config.criar_dia_revisao) {
          const review = sessions.filter(s => s.tipo === 'revisao');
          assert.equal(review.length, count, 'Revisão deve contemplar todas as matérias ou informar falta de capacidade');
          assert.ok(review.every(s => s.dia_semana === config.dia_revisao));
          assert.ok(study.every(s => s.dia_semana !== config.dia_revisao));
        }
        if (many) for (const a of config.materias) for (const b of config.materias) {
          if (a.peso_prioridade > b.peso_prioridade) assert.ok(study.filter(s => s.materia === a.nome).length >= study.filter(s => s.materia === b.nome).length, 'Maior prioridade não deve receber menos sessões no modo muitas matérias');
        }
      });
    }
  }
}
