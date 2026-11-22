import type { CronogramaCompleto } from '@/types/cronograma';

export type StatusEstudo = 'pendente' | 'em_andamento' | 'concluido' | 'reagendado';
export interface ProgressoEstudo {
  sessao_id: string; cronograma_id: string; usuario_id: string; data_original: string; status: StatusEstudo;
  data_agendada: string | null; horario_inicio: string | null; horario_fim: string | null; atualizado_em: string;
}
export interface ItemEstudoDia {
  sessao_id: string; materia: string; tipo: string; data_original: string; data_agendada: string | null;
  horario_inicio: string; horario_fim: string; status: StatusEstudo; disponivel: boolean; atrasado?: boolean;
}
export interface CronogramaDia { data: string; nome: string | null; itens: ItemEstudoDia[] }
export interface CronogramaSemana { cronograma_id: string | null; dias: Record<string, CronogramaDia> }
export const STATUS_ESTUDO: Record<StatusEstudo,string> = { pendente:'Pendente', em_andamento:'Em andamento', concluido:'Concluído', reagendado:'Reagendado' };
export const dataValida = (data: unknown): data is string => typeof data==='string' && /^\d{4}-\d{2}-\d{2}$/.test(data) && Number.isFinite(Date.parse(`${data}T12:00:00Z`)) && new Date(`${data}T12:00:00Z`).toISOString().slice(0,10)===data;
export const dataLocalIso = (data=new Date()) => `${data.getFullYear()}-${String(data.getMonth()+1).padStart(2,'0')}-${String(data.getDate()).padStart(2,'0')}`;
export const chaveEstudo = (item: Pick<ItemEstudoDia,'sessao_id'|'data_original'>) => `${item.sessao_id}:${item.data_original}`;

export function montarCronogramaDia(cronograma: CronogramaCompleto, progresso: ProgressoEstudo[], data: string): CronogramaDia {
  if (!dataValida(data)) throw new Error('Data inválida.');
  const dia = new Date(`${data}T12:00:00Z`).getUTCDay();
  const estudos = cronograma.sessoes.filter(s=>s.tipo==null || s.tipo==='estudo' || s.tipo==='revisao');
  const ocorrencias = new Map<string, { sessao: typeof estudos[number]; original: string }>();
  estudos.filter(s=>s.dia_semana===dia).forEach(sessao=>ocorrencias.set(`${sessao.id}:${data}`,{sessao,original:data}));
  for(const p of progresso.filter(p=>p.data_agendada===data || p.status==='em_andamento'&&(p.data_agendada??p.data_original)<data)) {
    const sessao=estudos.find(s=>s.id===p.sessao_id);
    if(sessao)ocorrencias.set(`${sessao.id}:${p.data_original}`,{sessao,original:p.data_original});
  }
  const itens=Array.from(ocorrencias.values()).map(({sessao,original}):ItemEstudoDia=>{
    const p=progresso.find(p=>p.sessao_id===sessao.id&&p.data_original===original);
    const destino=p?.data_agendada??original;
    return {sessao_id:sessao.id,materia:sessao.materia,tipo:sessao.tipo??'estudo',data_original:original,data_agendada:p?.data_agendada??null,
      horario_inicio:p?.horario_inicio??sessao.horario_inicio,horario_fim:p?.horario_fim??sessao.horario_fim,status:p?.status??'pendente',disponivel:destino===data,atrasado:p?.status==='em_andamento'&&destino<data};
  }).sort((a,b)=>Number(b.disponivel)-Number(a.disponivel)||a.horario_inicio.localeCompare(b.horario_inicio)||a.materia.localeCompare(b.materia)||chaveEstudo(a).localeCompare(chaveEstudo(b)));
  return {data,nome:cronograma.nome,itens};
}

export async function atualizarEstudo(item: ItemEstudoDia, status: StatusEstudo, reagendamento?: {data_agendada:string;horario_inicio:string;horario_fim:string}): Promise<void> {
  const response=await fetch('/api/cronograma/dia',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessao_id:item.sessao_id,data_original:item.data_original,status,time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone,...reagendamento})});
  const data=await response.json().catch(()=>null);
  if(!response.ok||data?.success!==true)throw new Error(typeof data?.error==='string'?data.error:'Não foi possível salvar o acompanhamento. Tente novamente.');
}
