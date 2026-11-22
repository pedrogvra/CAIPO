export const DIAS_SEMANA = [
  'Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira',
  'Quinta-feira', 'Sexta-feira', 'Sábado',
] as const;

const MENSAGENS_DESCANSO = [
  'Dia para descanso!',
  'Hoje é dia de recarregar as energias!',
  'Uma pausa também faz parte do progresso.',
  'Aproveite seu tempo para cuidar de você.',
  'Descanse a mente e renove o foco.',
  'Um respiro para voltar com mais disposição.',
  'Seu descanso também merece espaço.',
  'Hoje, vá no seu ritmo e aproveite a pausa.',
] as const;

/** Calendar-day number based only on the date in the user's local time zone. */
function numeroDoDiaLocal(data: Date): number {
  const ano = data.getFullYear();
  const anosAnteriores = ano - 1;
  const mes = data.getMonth();
  const diasAntesDoMes = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const bissexto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0);
  return anosAnteriores * 365 + Math.floor(anosAnteriores / 4)
    - Math.floor(anosAnteriores / 100) + Math.floor(anosAnteriores / 400)
    + diasAntesDoMes[mes] + data.getDate() + (bissexto && mes > 1 ? 1 : 0);
}

export function mensagemDeDescanso(data: Date): string {
  const indice = numeroDoDiaLocal(data) % MENSAGENS_DESCANSO.length;
  return MENSAGENS_DESCANSO[(indice + MENSAGENS_DESCANSO.length) % MENSAGENS_DESCANSO.length];
}

export function resumoDoDia<T extends { dia_semana: number; horario_inicio: string; tipo?: string | null }>(
  sessoes: readonly T[],
  data: Date,
): { diaSemana: number; sessoes: T[]; temEstudo: boolean; mensagemDescanso: string } {
  const diaSemana = data.getDay();
  const sessoesDoDia = sessoes.filter(sessao => sessao.dia_semana === diaSemana)
    .sort((a, b) => a.horario_inicio.localeCompare(b.horario_inicio));
  return {
    diaSemana,
    sessoes: sessoesDoDia,
    temEstudo: sessoesDoDia.some(sessao => sessao.tipo == null || sessao.tipo === 'estudo' || sessao.tipo === 'revisao'),
    mensagemDescanso: mensagemDeDescanso(data),
  };
}

export function milissegundosAteProximoDia(data: Date): number {
  const proximoDia = new Date(data);
  proximoDia.setHours(24, 0, 0, 0);
  return Math.max(1, proximoDia.getTime() - data.getTime());
}
