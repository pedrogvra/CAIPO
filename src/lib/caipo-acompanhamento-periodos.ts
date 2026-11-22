import { dataValida } from '@/lib/cronograma-acompanhamento';

const somarDias = (dataISO: string, dias: number): string => {
  const data = new Date(`${dataISO}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
};

/** Recebe uma data de calendário local, sem depender do fuso horário do servidor. */
export function inicioSemana(dataISO: string): string {
  if (!dataValida(dataISO)) throw new Error('Data inválida.');
  const dia = new Date(`${dataISO}T12:00:00Z`).getUTCDay();
  return somarDias(dataISO, -((dia + 6) % 7));
}

/** Um novo feedback abre no sábado; a mesma semana continua pendente até sexta. */
export function janelaAcompanhamento(hoje: string): {
  semana: string;
  semanalDisponivel: boolean;
  semanalAtrasado: boolean;
  inicio: string;
  fim: string;
} {
  const segunda = inicioSemana(hoje);
  const dia = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const semanalAtrasado = dia >= 1 && dia <= 5;
  const semana = semanalAtrasado ? somarDias(segunda, -7) : segunda;
  return {
    semana,
    semanalDisponivel: true,
    semanalAtrasado,
    inicio: semana,
    fim: somarDias(semana, 6),
  };
}
