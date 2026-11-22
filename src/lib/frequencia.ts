import { dataValida } from '@/lib/cronograma-acompanhamento';

const DIA_MS = 86_400_000;
const anterior = (data: string) => new Date(Date.parse(`${data}T12:00:00Z`) - DIA_MS).toISOString().slice(0, 10);

/** A sequência pode terminar ontem; a ativação depende exclusivamente de hoje. */
export function calcularSequencia(datas: readonly string[], hoje: string): { current: number; best: number; active: boolean } {
  if (!dataValida(hoje)) throw new RangeError('Data de referência inválida.');
  const dias = new Set(datas.filter(data => dataValida(data) && data <= hoje));
  let best = 0, tamanho = 0, ultimo = '';
  for (const data of [...dias].sort()) {
    tamanho = ultimo === anterior(data) ? tamanho + 1 : 1;
    best = Math.max(best, tamanho);
    ultimo = data;
  }
  const active = dias.has(hoje);
  let cursor = active ? hoje : anterior(hoje), current = 0;
  while (dias.has(cursor)) { current++;cursor = anterior(cursor); }
  return { current, best, active };
}
