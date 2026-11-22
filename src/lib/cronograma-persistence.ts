import { chaveMateria } from '@/lib/cronograma-form';
import type { Materia } from '@/types/cronograma';

type CronogramaMateriaInput = Pick<Materia, 'nome' | 'peso_prioridade' | 'cor'>;

export interface CronogramaSessionInput {
  materia: string;
  dia_semana: number;
  horario_inicio: string;
  horario_fim: string;
  tipo: 'estudo' | 'revisao' | 'pausa' | 'atividade_fixa';
}

export interface CronogramaInput {
  nome: string;
  horario_acordar: string;
  horario_dormir: string;
  dias_disponiveis: number[];
  periodo_preferido: 'manha' | 'tarde' | 'noite';
  tempo_max_sem_pausa: number;
  intervalo_entre_sessoes: 5 | 15;
  varias_materias_por_dia: boolean;
  sessoes: CronogramaSessionInput[];
  materias?: CronogramaMateriaInput[];
}

export class CronogramaInputError extends Error {}

function invalid(message: string): never {
  throw new CronogramaInputError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function minutes(value: unknown): number {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    invalid('Informe os horários no formato 24 horas, por exemplo 08:30.');
  }
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function validDay(day: unknown): day is number {
  return typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6;
}

function validateMaterias(value: unknown, sessions: CronogramaSessionInput[]): CronogramaMateriaInput[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > sessions.length) {
    invalid('Envie as matérias selecionadas para o cronograma.');
  }
  const scheduled = new Set(sessions.filter(session => session.tipo === 'estudo' || session.tipo === 'revisao')
    .map(session => chaveMateria(session.materia)));
  const subjects = value.map(item => {
    if (!isRecord(item) || typeof item.nome !== 'string' || !item.nome.trim() || item.nome.trim().length > 50
      || typeof item.cor !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.cor)
      || typeof item.peso_prioridade !== 'number' || ![5, 10, 15, 20, 25].includes(item.peso_prioridade)) {
      invalid('Informe nomes, cores e prioridades válidos para as matérias.');
    }
    if (!scheduled.delete(chaveMateria(item.nome))) invalid('As matérias selecionadas devem corresponder às sessões de estudo e revisão.');
    return { nome: item.nome.trim(), cor: item.cor, peso_prioridade: item.peso_prioridade };
  });
  if (scheduled.size > 0) invalid('Informe todas as matérias das sessões de estudo e revisão.');
  return subjects;
}

/** Validate the complete request before creating or deleting any stored schedule. */
export function validateCronogramaInput(value: unknown): CronogramaInput {
  if (!isRecord(value)) invalid('Dados de cronograma inválidos.');
  const wake = minutes(value.horario_acordar);
  const sleep = minutes(value.horario_dormir);
  if (sleep <= wake) invalid('O horário de dormir deve ser posterior ao horário de acordar no mesmo dia.');

  if (!Array.isArray(value.dias_disponiveis) || value.dias_disponiveis.length === 0
    || value.dias_disponiveis.length > 7 || !value.dias_disponiveis.every(validDay)
    || new Set(value.dias_disponiveis).size !== value.dias_disponiveis.length) {
    invalid('Selecione dias disponíveis válidos, sem repetições.');
  }
  const availableDays = value.dias_disponiveis as number[];
  if (typeof value.periodo_preferido !== 'string' || !['manha', 'tarde', 'noite'].includes(value.periodo_preferido)) {
    invalid('Selecione um período de estudo válido.');
  }
  if (typeof value.tempo_max_sem_pausa !== 'number' || !Number.isInteger(value.tempo_max_sem_pausa)
    || value.tempo_max_sem_pausa < 25 || value.tempo_max_sem_pausa > 90) {
    invalid('O tempo máximo sem pausa deve estar entre 25 e 90 minutos.');
  }
  if (value.intervalo_entre_sessoes !== undefined && value.intervalo_entre_sessoes !== 5
    && value.intervalo_entre_sessoes !== 15) {
    invalid('O intervalo entre as sessões deve ser de 5 ou 15 minutos.');
  }
  if (typeof value.varias_materias_por_dia !== 'boolean') invalid('Selecione uma preferência de matérias por dia válida.');
  if (value.nome !== undefined && (typeof value.nome !== 'string' || !value.nome.trim() || value.nome.trim().length > 100)) {
    invalid('O nome do cronograma deve ter entre 1 e 100 caracteres.');
  }
  if (!Array.isArray(value.sessoes) || value.sessoes.length === 0 || value.sessoes.length > 2000) {
    invalid('O cronograma deve conter sessões de estudo válidas.');
  }

  const sessions: CronogramaSessionInput[] = value.sessoes.map((session: unknown) => {
    if (!isRecord(session) || typeof session.materia !== 'string'
      || !session.materia.trim() || session.materia.trim().length > 50 || !validDay(session.dia_semana)) {
      invalid('Uma sessão possui matéria ou dia da semana inválido.');
    }
    const start = minutes(session.horario_inicio);
    const end = minutes(session.horario_fim);
    if (end <= start) invalid(`O horário de fim de "${session.materia}" deve ser posterior ao início.`);
    const type = session.tipo ?? 'estudo';
    if (type !== 'estudo' && type !== 'revisao' && type !== 'pausa' && type !== 'atividade_fixa') {
      invalid('Uma sessão possui tipo inválido.');
    }
    if (type !== 'atividade_fixa' && !availableDays.includes(session.dia_semana)) {
      invalid('As sessões de estudo devem ocorrer nos dias disponíveis.');
    }
    if (type === 'estudo' || type === 'revisao') {
      if (start < wake || end > sleep) invalid('As sessões de estudo devem respeitar os horários de acordar e dormir.');
      if (end - start > (value.tempo_max_sem_pausa as number)) invalid('Uma sessão ultrapassa o tempo máximo sem pausa.');
    }
    return {
      materia: session.materia.trim(),
      dia_semana: session.dia_semana,
      horario_inicio: session.horario_inicio as string,
      horario_fim: session.horario_fim as string,
      tipo: type,
    };
  });

  if (!sessions.some(session => session.tipo === 'estudo' || session.tipo === 'revisao')) {
    invalid('O cronograma deve conter pelo menos uma sessão de estudo ou revisão.');
  }
  const interval = value.intervalo_entre_sessoes === 5 ? 5 : 15;
  for (let day = 0; day < 7; day += 1) {
    const byDay = sessions.filter(session => session.dia_semana === day)
      .sort((a, b) => minutes(a.horario_inicio) - minutes(b.horario_inicio));
    for (let index = 1; index < byDay.length; index += 1) {
      if (minutes(byDay[index].horario_inicio) < minutes(byDay[index - 1].horario_fim)) {
        invalid(`Há sessões com horários sobrepostos no dia ${day + 1}.`);
      }
    }
    const study = byDay.filter(session => session.tipo === 'estudo' || session.tipo === 'revisao');
    for (let index = 1; index < study.length; index += 1) {
      if (minutes(study[index].horario_inicio) - minutes(study[index - 1].horario_fim) < interval) {
        invalid(`Respeite o intervalo de ${interval} minutos entre as sessões de estudo.`);
      }
    }
  }
  return {
    nome: typeof value.nome === 'string' ? value.nome.trim() : 'Meu Cronograma',
    horario_acordar: value.horario_acordar as string,
    horario_dormir: value.horario_dormir as string,
    dias_disponiveis: [...availableDays],
    periodo_preferido: value.periodo_preferido as CronogramaInput['periodo_preferido'],
    tempo_max_sem_pausa: value.tempo_max_sem_pausa,
    intervalo_entre_sessoes: interval,
    varias_materias_por_dia: value.varias_materias_por_dia,
    sessoes: sessions,
    ...(value.materias === undefined ? {} : { materias: validateMaterias(value.materias, sessions) }),
  };
}


