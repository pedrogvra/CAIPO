import type { CronogramaSessao, Materia } from '@/types/cronograma';

export interface AtividadeDoCronograma {
  nome: string;
  dias_semana: number[];
  horario_inicio: string;
  horario_fim: string;
}

export const horarioValido = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minutos = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
export const chaveMateria = (nome: string) => nome.trim().toLocaleLowerCase('pt-BR');

export function recuperarMateriasCronograma(
  sessoes: ReadonlyArray<Pick<CronogramaSessao, 'materia' | 'tipo'>>,
  materiasDisponiveis: readonly Materia[],
  corPadrao = '#1E55A8',
): Materia[] {
  const disponiveis = new Map(materiasDisponiveis.map(materia => [chaveMateria(materia.nome), materia]));
  const selecionadas = new Map<string, Materia>();
  for (const sessao of sessoes) {
    if (sessao.tipo && sessao.tipo !== 'estudo' && sessao.tipo !== 'revisao') continue;
    const chave = chaveMateria(sessao.materia);
    if (!chave || selecionadas.has(chave)) continue;
    const existente = disponiveis.get(chave);
    selecionadas.set(chave, existente ? { ...existente } : {
      id: `cronograma-${chave}`, usuario_id: '', nome: sessao.materia.trim(), peso_prioridade: 10, cor: corPadrao,
    });
  }
  return [...selecionadas.values()];
}

export function diasVisiveisCronograma(
  diasDisponiveis: readonly number[] | null | undefined,
  sessoes: ReadonlyArray<Pick<CronogramaSessao, 'dia_semana'>>,
): number[] {
  const dias = diasDisponiveis?.length ? diasDisponiveis : [0, 1, 2, 3, 4, 5, 6];
  return [...new Set([...dias, ...sessoes.map(sessao => sessao.dia_semana)])]
    .filter(dia => Number.isInteger(dia) && dia >= 0 && dia <= 6)
    .sort((a, b) => a - b);
}

export function validarDisponibilidade(acordar: string, dormir: string, dias: number[]): string | null {
  if (!horarioValido(acordar) || !horarioValido(dormir)) return 'Informe os horários de acordar e dormir no formato 24 horas, por exemplo 22:00.';
  if (minutos(dormir) <= minutos(acordar)) return 'O horário de dormir deve ser posterior ao de acordar no mesmo dia.';
  if (minutos(dormir) - minutos(acordar) < 115) return 'Reserve pelo menos 1h55 entre acordar e dormir: são 30 minutos ao acordar, 1 hora antes de dormir e uma sessão mínima de 25 minutos.';
  if (!dias.length || dias.some(dia => !Number.isInteger(dia) || dia < 0 || dia > 6)) return 'Selecione pelo menos um dia disponível para estudo.';
  return null;
}

export function validarAtividades(atividades: AtividadeDoCronograma[]): string | null {
  for (const atividade of atividades) {
    if (!atividade.nome.trim()) return 'Informe o nome da atividade fixa.';
    if (!atividade.dias_semana.length) return `Selecione pelo menos um dia para a atividade "${atividade.nome}".`;
    if (!horarioValido(atividade.horario_inicio) || !horarioValido(atividade.horario_fim)) return 'Informe os horários da atividade no formato 24 horas, por exemplo 22:00.';
    if (minutos(atividade.horario_fim) <= minutos(atividade.horario_inicio)) return `O fim da atividade "${atividade.nome}" deve ser posterior ao início no mesmo dia.`;
  }
  for (let i = 0; i < atividades.length; i++) {
    for (let j = i + 1; j < atividades.length; j++) {
      const a = atividades[i], b = atividades[j];
      if (a.dias_semana.some(dia => b.dias_semana.includes(dia))
        && minutos(a.horario_inicio) < minutos(b.horario_fim)
        && minutos(b.horario_inicio) < minutos(a.horario_fim)) {
        return `Conflito de horários entre "${a.nome}" e "${b.nome}". Ajuste as atividades antes de continuar.`;
      }
    }
  }
  return null;
}

