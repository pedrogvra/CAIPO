import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie,verifyToken } from '@/lib/auth';
import { getToday } from '@/lib/utils';
import { getAcompanhamentoStorage,AcompanhamentoStorageError } from '@/lib/cronograma-acompanhamento-storage';
import { dataValida,montarCronogramaDia,STATUS_ESTUDO,type ProgressoEstudo } from '@/lib/cronograma-acompanhamento';
import type { CronogramaCompleto,CronogramaSessao } from '@/types/cronograma';

const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const record=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
type Storage = NonNullable<ReturnType<typeof getAcompanhamentoStorage>>;

async function executar(req:NextRequest,mutation:boolean,action:(userId:string,request:Storage)=>Promise<NextResponse>){
  try {
    const token=getTokenFromCookie(req.headers.get('cookie'));const user=token?await verifyToken(token):null;
    if(!user||!uuid(user.userId))return reply({error:'Entre na sua conta para acompanhar o cronograma.'},401);
    if(mutation){
      if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin))return reply({error:'Solicitação não permitida.'},403);
      if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return reply({error:'Envie dados válidos.'},415);
    }
    const request=getAcompanhamentoStorage();if(!request)return reply({error:'O acompanhamento está temporariamente indisponível.'},503);
    return await action(user.userId,request);
  }catch(error){
    if(error instanceof AcompanhamentoStorageError){
      const mensagens:Record<string,string>={CRONOGRAMA_CONFLITO:'Esse horário coincide com outra sessão ou compromisso. Escolha outro horário.',CRONOGRAMA_FORA_DO_DIA:'Esta sessão está programada para outro dia. Reabra o cronograma do dia.',CRONOGRAMA_JA_CONCLUIDO:'Esta sessão já foi concluída. Escolha outra sessão ou estude sem vincular ao cronograma.',CRONOGRAMA_SESSAO_NAO_ENCONTRADA:'Esta sessão não está mais disponível. Recarregue o cronograma.',CRONOGRAMA_DADOS_INVALIDOS:'Confira a data e os horários informados.'};
      if(mensagens[error.code])return reply({error:mensagens[error.code]},409);
    }
    return reply({error:'Não foi possível carregar ou salvar o acompanhamento. Tente novamente.'},502);
  }
}

async function carregarSessoes(request: Storage, planoId: string) {
  const sessoes:CronogramaSessao[]=[];let cursor='';
  for(;;){
    const rows=await request('cronograma_sessoes',{select:'id,cronograma_id,materia,dia_semana,horario_inicio,horario_fim,tipo',cronograma_id:`eq.${planoId}`,order:'id.asc',limit:500,...(cursor?{id:`gt.${cursor}`}:{})});
    if(!Array.isArray(rows))throw new Error('Invalid sessions');if(!rows.length)break;
    for(const row of rows){if(!record(row)||!uuid(row.id)||row.id<=cursor||row.cronograma_id!==planoId||typeof row.materia!=='string')throw new Error('Invalid session');cursor=row.id;sessoes.push(row as unknown as CronogramaSessao);}
  }
  return sessoes;
}

async function carregarProgresso(request: Storage, planoId: string, userId: string, or: string) {
  const progresso:ProgressoEstudo[]=[];
  // Keep paginating even when the Data API applies a lower row cap.
  let offset=0;
  for(;;){
    const rows=await request('cronograma_progresso',{select:'*',usuario_id:`eq.${userId}`,cronograma_id:`eq.${planoId}`,or,order:'sessao_id.asc,data_original.asc',limit:500,offset});
    if(!Array.isArray(rows))throw new Error('Invalid progress');if(!rows.length)break;
    for(const row of rows){if(!record(row)||row.usuario_id!==userId||row.cronograma_id!==planoId||!uuid(row.sessao_id)||!dataValida(row.data_original)||typeof row.status!=='string'||!Object.hasOwn(STATUS_ESTUDO,row.status))throw new Error('Invalid progress owner');progresso.push(row as unknown as ProgressoEstudo);}
    offset+=rows.length;
  }
  return progresso;
}

export async function GET(req:NextRequest){return executar(req,false,async(userId,request)=>{
  const params = new URL(req.url).searchParams;
  const data = params.get('data');
  const periodo = params.get('dias');
  if (!dataValida(data)) return reply({ error: 'Escolha uma data válida.' }, 400);
  if (periodo !== null && periodo !== '7') return reply({ error: 'Escolha um período válido.' }, 400);

  const semanal = periodo === '7';
  const dias = Array.from({ length: semanal ? 7 : 1 }, (_, indice) => {
    const dia = new Date(`${data}T12:00:00Z`);
    dia.setUTCDate(dia.getUTCDate() + indice);
    return dia.toISOString().slice(0, 10);
  });
  if (!dias.every(dataValida)) return reply({ error: 'Escolha um período válido.' }, 400);

  const planos=await request('cronogramas',{select:'id,usuario_id,nome,dias_disponiveis',usuario_id:`eq.${userId}`,updated_at:'not.is.null',order:'updated_at.desc',limit:1});
  if (!Array.isArray(planos) || planos.length > 1) throw new Error('Invalid plan');
  if (!planos.length) return semanal ? reply({ cronograma_id: null, dias: {} }) : reply({ data, nome: null, itens: [] });
  const plano = planos[0];
  if (!record(plano) || !uuid(plano.id) || plano.usuario_id !== userId || typeof plano.nome !== 'string') throw new Error('Invalid owner');

  const datas = semanal ? `in.(${dias.join(',')})` : `eq.${data}`;
  const ultimoDia = dias[dias.length - 1];
  const filtro = `(data_original.${datas},data_agendada.${datas},and(status.eq.em_andamento,data_original.lt.${ultimoDia}))`;
  const [sessoes, progresso] = await Promise.all([
    carregarSessoes(request, plano.id),
    carregarProgresso(request, plano.id, userId, filtro),
  ]);
  const cronograma = { ...plano, sessoes } as unknown as CronogramaCompleto;
  if (!semanal) return reply(montarCronogramaDia(cronograma, progresso, data));

  const diasComProgresso = dias.map(dia => {
    const progressoDoDia = progresso.filter(item => item.data_original === dia || item.data_agendada === dia
      || (item.status === 'em_andamento' && item.data_original < dia));
    return [dia, montarCronogramaDia(cronograma, progressoDoDia, dia)];
  });
  return reply({ cronograma_id: plano.id, dias: Object.fromEntries(diasComProgresso) });
});}

export async function PATCH(req:NextRequest){return executar(req,true,async(userId,request)=>{
  const body:unknown=await req.json().catch(()=>null);
  const permitidos=['sessao_id','data_original','status','time_zone','data_agendada','horario_inicio','horario_fim'];
  if(!record(body)||Object.keys(body).some(k=>!permitidos.includes(k))||!uuid(body.sessao_id)||!dataValida(body.data_original)||typeof body.status!=='string'||!Object.hasOwn(STATUS_ESTUDO,body.status)||typeof body.time_zone!=='string')return reply({error:'Confira os dados da sessão.'},400);
  let hoje:string;try{hoje=getToday(body.time_zone);}catch{return reply({error:'Fuso horário inválido.'},400);}
  const hora=(v:unknown):v is string=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  if(body.status==='reagendado'&&(!dataValida(body.data_agendada)||body.data_agendada<hoje||!hora(body.horario_inicio)||!hora(body.horario_fim)||body.horario_fim<=body.horario_inicio))return reply({error:'Escolha uma data a partir de hoje e um horário final posterior ao inicial.'},400);
  const result=await request('rpc/caipo_salvar_progresso_cronograma',{}, {p_usuario_id:userId,p_sessao_id:body.sessao_id,p_data_original:body.data_original,p_status:body.status,p_hoje:hoje,p_data_agendada:body.status==='reagendado'?body.data_agendada:null,p_horario_inicio:body.status==='reagendado'?body.horario_inicio:null,p_horario_fim:body.status==='reagendado'?body.horario_fim:null});
  if(!record(result)||result.usuario_id!==userId||result.sessao_id!==body.sessao_id||result.data_original!==body.data_original||result.status!==body.status)throw new Error('Unconfirmed update');
  return reply({success:true});
});}
