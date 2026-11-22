import { dataLocalIso, montarCronogramaDia } from './cronograma-acompanhamento';
import type { CronogramaCompleto, Materia } from '@/types/cronograma';
import type { Flashcard } from '@/types/flashcard';

export const MATERIAS_TUTORIAL: Materia[] = [
  { id: 'exemplo-matematica', usuario_id: 'tutorial', nome: 'Matemática', peso_prioridade: 20, cor: '#1e55a8' },
  { id: 'exemplo-biologia', usuario_id: 'tutorial', nome: 'Biologia', peso_prioridade: 15, cor: '#398663' },
  { id: 'exemplo-historia', usuario_id: 'tutorial', nome: 'História', peso_prioridade: 10, cor: '#c18925' },
];

const criadoEm = '2026-01-01T12:00:00Z';

export const FLASHCARDS_TUTORIAL: Flashcard[] = [
  ['Biologia', 'Qual é a função do coração?', 'Bombear o sangue pelo corpo.'],
  ['Matemática', 'Qual é a fórmula da área do triângulo?', 'Base × altura ÷ 2.'],
  ['História', 'Em que ano foi proclamada a República no Brasil?', 'Em 1889.'],
].map(([materia, pergunta, resposta], indice) => ({
  id: `tutorial-cartao-${indice}`, materia, pergunta, resposta, created_at: criadoEm, updated_at: criadoEm,
}));

const planoId = 'tutorial-cronograma';
const diasDeExemplo = [1, 2, 3, 4, 5, 6, 0];

export const CRONOGRAMA_TUTORIAL = {
  id: planoId,
  usuario_id: 'tutorial',
  nome: 'Cronograma de exemplo',
  dias_disponiveis: diasDeExemplo,
  horario_acordar: '07:00',
  horario_dormir: '22:00',
  sessoes: diasDeExemplo.flatMap((dia, indice) => [
    {
      id: `tutorial-foco-${dia}`, cronograma_id: planoId, materia: MATERIAS_TUTORIAL[indice % 3].nome,
      dia_semana: dia, horario_inicio: '09:00', horario_fim: '09:25', tipo: 'estudo',
    },
    {
      id: `tutorial-revisao-${dia}`, cronograma_id: planoId, materia: MATERIAS_TUTORIAL[(indice + 1) % 3].nome,
      dia_semana: dia, horario_inicio: '16:00', horario_fim: '16:25', tipo: 'revisao',
    },
  ]),
} satisfies CronogramaCompleto;

export function cronogramaDiaTutorial(hoje: string) {
  return montarCronogramaDia(CRONOGRAMA_TUTORIAL, [], hoje);
}

export function frequenciaTutorial(hoje: Date) {
  const segunda = new Date(hoje);
  segunda.setDate(segunda.getDate() - (segunda.getDay() + 6) % 7);
  const minutos = [25, 50, 0, 25, 75, 0, 0];
  const semana = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((label, indice) => {
    const dia = new Date(segunda);
    dia.setDate(dia.getDate() + indice);
    return { date: dataLocalIso(dia), label, minutes: minutos[indice], studied: minutos[indice] > 0 };
  });
  return {
    has_history: true,
    streak: { current: 3, best: 5, active: true },
    week: semana,
    stats: { studied_days: 4, total_minutes: 175, routine_percent: 70, pomodoros: 7 },
    previous_week_minutes: 125,
    difference_minutes: 50,
  };
}
