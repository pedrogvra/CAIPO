import { NextRequest, NextResponse } from 'next/server';
import { getTokenFromCookie, verifyToken } from '@/lib/auth';
import { questionarioConcluido } from '@/lib/questionario-access';
import { getToday } from '@/lib/utils';
import { dataValida } from '@/lib/cronograma-acompanhamento';
import { getAcompanhamentoStorage, AcompanhamentoStorageError } from '@/lib/cronograma-acompanhamento-storage';
import { CONFIG_POMODORO_PADRAO, normalizarConfig } from '@/lib/pomodoro-config';
import { obterPerguntas, validarRespostas, avaliarAcompanhamento } from '@/services/caipo/acompanhamento';
import { janelaAcompanhamento } from '@/lib/caipo-acompanhamento-periodos';
import type { CronogramaCompleto, CronogramaSessao } from '@/types/cronograma';
import type { ProgressoEstudo } from '@/lib/cronograma-acompanhamento';
import type { ContextoAcompanhamento, RegistroAcompanhamento, RespostasAcompanhamento, TipoAcompanhamento } from '@/types/acompanhamento-caipo';

type Storage = NonNullable<ReturnType<typeof getAcompanhamentoStorage>>;
const tipos:TipoAcompanhamento[] = ['rotina','diario','semanal'];
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(v);
const hora=(v:unknown):v is string=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
const error=(message:string,status:number)=>Object.assign(new Error(message),{status});
const SEMANA_MS=7*24*60*60*1000;

function primeiraSessaoConcluida(rows:unknown,userId:string):number|null{
  if(rows===null)return null;
  if(!Array.isArray(rows)||rows.length>1)throw new Error('Invalid completed sessions');
  if(!rows.length)return null;
  const row=rows[0];
  if(!record(row)||row.usuario_id!==userId||!uuid(row.id)||typeof row.created_at!=='string')throw new Error('Invalid completed session');
  const timestamp=/(Z|[+-]\d{2}(?::?\d{2})?)$/i.test(row.created_at)?row.created_at:`${row.created_at}Z`;
  const instante=new Date(timestamp).getTime();
  if(!Number.isFinite(instante))throw new Error('Invalid completed session date');
  return instante;
}

function consultaPrimeiraSessao(request:Storage,userId:string){
  return request('pomodoro_sessoes',{select:'id,usuario_id,created_at',usuario_id:`eq.${userId}`,status:'eq.concluida',order:'created_at.asc',limit:1});
}

function umaSemanaDesdePrimeiroEstudo(primeiraSessao:number|null):boolean{
  return primeiraSessao!==null&&new Date().getTime()-primeiraSessao>=SEMANA_MS;
}

function relerRegistro(value:unknown,userId:string):RegistroAcompanhamento {
  if(!record(value)||!uuid(value.id)||value.usuario_id!==userId||!tipos.includes(value.tipo as TipoAcompanhamento)
    ||!dataValida(value.periodo)||!record(value.respostas)||!Object.values(value.respostas).every(v=>typeof v==='string')
    ||!Array.isArray(value.sugestoes)||value.sugestoes.length>6||!record(value.decisoes)
    ||!Object.values(value.decisoes).every(v=>v==='aplicada'||v==='recusada')
    ||typeof value.resumo!=='string'||typeof value.criado_em!=='string'||typeof value.atualizado_em!=='string')throw new Error('Invalid report');
  if(!value.sugestoes.every(s=>record(s)&&typeof s.id==='string'&&typeof s.titulo==='string'&&typeof s.motivo==='string'&&typeof s.descricao==='string'&&record(s.acao)))throw new Error('Invalid suggestions');
  return value as unknown as RegistroAcompanhamento;
}

async function contexto(request:Storage,userId:string,zone:string):Promise<ContextoAcompanhamento> {
  const hoje=getToday(zone);
  const limite=new Date(`${hoje}T12:00:00Z`);limite.setUTCDate(limite.getUTCDate()+7);
  const fimJanela=limite.toISOString().slice(0,10);
  const partes=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const horaAtual=Number(partes.find(p=>p.type==='hour')!.value),minutoAtual=Number(partes.find(p=>p.type==='minute')!.value);
  const planos=await request('cronogramas',{select:'*',usuario_id:`eq.${userId}`,updated_at:'not.is.null',order:'updated_at.desc',limit:1});
  if(!Array.isArray(planos)||planos.length>1)throw new Error('Invalid plan');
  let cronograma:CronogramaCompleto|null=null;
  const progresso:ProgressoEstudo[]=[];
  if(planos.length){
    const plano=planos[0];
    if(!record(plano)||!uuid(plano.id)||plano.usuario_id!==userId||typeof plano.nome!=='string'
      ||typeof plano.updated_at!=='string'||!Number.isFinite(Date.parse(plano.updated_at)))throw new Error('Invalid plan owner');
    const sessoes:CronogramaSessao[]=[];let cursor='';
    for(;;){
      const rows=await request('cronograma_sessoes',{select:'*',cronograma_id:`eq.${plano.id}`,order:'id.asc',limit:500,...(cursor?{id:`gt.${cursor}`}:{})});
      if(!Array.isArray(rows)||sessoes.length+rows.length>2000)throw new Error('Invalid sessions');
      if(!rows.length)break;
      for(const row of rows){
        if(!record(row)||!uuid(row.id)||row.id<=cursor||row.cronograma_id!==plano.id||typeof row.materia!=='string'
          ||!Number.isInteger(row.dia_semana)||Number(row.dia_semana)<0||Number(row.dia_semana)>6||!hora(row.horario_inicio)||!hora(row.horario_fim)
          ||row.horario_fim<=row.horario_inicio||!(row.tipo==null||['estudo','revisao','pausa','atividade_fixa'].includes(String(row.tipo))))throw new Error('Invalid session');
        cursor=row.id;sessoes.push(row as unknown as CronogramaSessao);
      }
    }
    let offset=0;
    for(;;){
      const rows=await request('cronograma_progresso',{select:'*',usuario_id:`eq.${userId}`,cronograma_id:`eq.${plano.id}`,or:`(data_original.eq.${hoje},and(data_agendada.gte.${hoje},data_agendada.lte.${fimJanela}),status.eq.em_andamento)`,order:'sessao_id.asc,data_original.asc',limit:500,offset});
      if(!Array.isArray(rows)||progresso.length+rows.length>10000)throw new Error('Invalid progress');
      if(!rows.length)break;
      for(const row of rows){
        if(!record(row)||row.usuario_id!==userId||row.cronograma_id!==plano.id||!uuid(row.sessao_id)||!dataValida(row.data_original)
          ||!['pendente','em_andamento','concluido','reagendado'].includes(String(row.status)))throw new Error('Invalid progress owner');
        progresso.push(row as unknown as ProgressoEstudo);
      }
      offset+=rows.length;
    }
    cronograma={...plano,sessoes} as unknown as CronogramaCompleto;
  }
  const configs=await request('pomodoro_config',{select:'*',usuario_id:`eq.${userId}`,limit:1});
  if(!Array.isArray(configs)||configs.length>1||configs.some(c=>!record(c)||c.usuario_id!==userId))throw new Error('Invalid config owner');
  return {hoje,semana:janelaAcompanhamento(hoje).semana,agoraMinutos:horaAtual*60+minutoAtual,cronograma,progresso,pomodoro:configs.length?normalizarConfig(configs[0]):{...CONFIG_POMODORO_PADRAO}};
}

async function executar(req:NextRequest,mutation:boolean,action:(userId:string,request:Storage)=>Promise<NextResponse>){
  try{
    const token=getTokenFromCookie(req.headers.get('cookie')),user=token?await verifyToken(token):null;
    if(!user||!uuid(user.userId))return reply({error:'Entre na sua conta para responder ao Caipo.'},401);
    if(mutation){
      if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin))return reply({error:'Solicitação não permitida.'},403);
      if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return reply({error:'Envie respostas válidas.'},415);
    }
    if(!await questionarioConcluido(user.userId))return reply({error:'Conclua o questionário inicial para começar o acompanhamento.'},403);
    const request=getAcompanhamentoStorage();if(!request)return reply({error:'O acompanhamento está temporariamente indisponível.'},503);
    return await action(user.userId,request);
  }catch(e){
    if(e instanceof AcompanhamentoStorageError&&e.code.startsWith('CAIPO_')){
      const invalid=e.code==='CAIPO_DADOS_INVALIDOS';
      return reply({error:invalid?'Confira as respostas e tente novamente.':'Sua rotina ou suas preferências mudaram desde esta sugestão. Atualize as sugestões antes de aplicar.',atualizar_sugestoes:!invalid},invalid?400:409);
    }
    if(e instanceof Error&&'status' in e&&typeof e.status==='number')return reply({error:e.message},e.status);
    return reply({error:'Não foi possível carregar ou salvar seu acompanhamento. Tente novamente.'},502);
  }
}
function fuso(value:unknown):string {
  if(typeof value!=='string'||value.length>100)throw error('Fuso horário inválido.',400);
  try{getToday(value);return value;}catch{throw error('Fuso horário inválido.',400);}
}

export async function GET(req:NextRequest){return executar(req,false,async(userId,request)=>{
  const zone=fuso(new URL(req.url).searchParams.get('time_zone'));
  const ctx=await contexto(request,userId,zone);
  const [rows, historicoHoje, sessoesConcluidas] = await Promise.all([
    request('caipo_acompanhamentos',{select:'*',usuario_id:`eq.${userId}`,or:`(and(tipo.in.(rotina,diario),periodo.eq.${ctx.hoje}),and(tipo.eq.semanal,periodo.eq.${ctx.semana}))`,limit:3}),
    request('historico_diario', {
      select: 'usuario_id,data,sessoes_concluidas', usuario_id: `eq.${userId}`,
      data: `eq.${ctx.hoje}`, sessoes_concluidas: 'gt.0', limit: 1,
    }).catch(() => null),
    consultaPrimeiraSessao(request,userId).catch(() => null),
  ]);
  const concluiuPomodoroHoje = Array.isArray(historicoHoje) && historicoHoje.some(row =>
    record(row) && row.usuario_id === userId && row.data === ctx.hoje
    && typeof row.sessoes_concluidas === 'number' && row.sessoes_concluidas > 0);
  const primeiraSessao=primeiraSessaoConcluida(sessoesConcluidas,userId);
  if(!Array.isArray(rows)||rows.length>3)throw new Error('Invalid reports');
  const registros:Partial<Record<TipoAcompanhamento,RegistroAcompanhamento>>={};
  for(const row of rows){const r=relerRegistro(row,userId);if(r.periodo!==(r.tipo==='semanal'?ctx.semana:ctx.hoje)||registros[r.tipo])throw new Error('Invalid period');registros[r.tipo]=r;}
  const janela=janelaAcompanhamento(ctx.hoje);
  const semanalDisponivel=janela.semanalDisponivel&&(umaSemanaDesdePrimeiroEstudo(primeiraSessao)||Boolean(registros.semanal));
  return reply({hoje:ctx.hoje,semana:ctx.semana,concluiuPomodoroHoje,semanal:{disponivel:semanalDisponivel,atrasado:janela.semanalAtrasado,inicio:janela.inicio,fim:janela.fim},perguntas:Object.fromEntries(tipos.map(tipo=>[tipo,obterPerguntas(tipo,ctx)])),registros});
});}

export async function POST(req:NextRequest){return executar(req,true,async(userId,request)=>{
  if(Number(req.headers.get('content-length')||0)>20000)throw error('Envie apenas as respostas das perguntas.',413);
  const raw=await req.text();if(raw.length>20000)throw error('Envie apenas as respostas das perguntas.',413);
  let body:unknown;try{body=JSON.parse(raw);}catch{throw error('Envie respostas válidas.',400);}
  if(!record(body))throw error('Envie respostas válidas.',400);
  const zone=fuso(body.time_zone);
  const validKeys=body.acao==='responder'?['acao','tipo','respostas','time_zone','periodo']:body.acao==='decidir'?['acao','id','sugestao_id','aceitar','time_zone']:['acao','id','time_zone'];
  if(Object.keys(body).some(k=>!validKeys.includes(k)))throw error('Envie apenas as respostas das perguntas.',400);
  if(body.acao==='decidir'){
    if(!uuid(body.id)||typeof body.sugestao_id!=='string'||!/^[a-z][a-z0-9-]{0,59}$/.test(body.sugestao_id)||typeof body.aceitar!=='boolean')throw error('Escolha uma sugestão válida.',400);
    const saved=await request('rpc/caipo_decidir_acompanhamento',{}, {p_usuario_id:userId,p_id:body.id,p_sugestao_id:body.sugestao_id,p_aceitar:body.aceitar,p_time_zone:zone});
    return reply({registro:relerRegistro(saved,userId)});
  }
  const ctx=await contexto(request,userId,zone);
  let tipo:TipoAcompanhamento,respostas:RespostasAcompanhamento;
  if(body.acao==='responder'){
    if(!tipos.includes(body.tipo as TipoAcompanhamento)||!record(body.respostas)||!Object.values(body.respostas).every(v=>typeof v==='string'&&v.length<=500))throw error('Responda às perguntas usando as opções disponíveis.',400);
    tipo=body.tipo as TipoAcompanhamento;respostas=body.respostas as RespostasAcompanhamento;
    // Older clients may omit this field; the current app sends the period it
    // displayed so an in-flight answer cannot silently move to a new day/week.
    if(Object.hasOwn(body,'periodo')){
      if(!dataValida(body.periodo))throw error('Período do questionário inválido.',400);
      if(body.periodo!==(tipo==='semanal'?ctx.semana:ctx.hoje))throw error('O período deste questionário mudou. Reabra o acompanhamento antes de responder.',409);
    }
    if(!validarRespostas(tipo,respostas,ctx))throw error('As perguntas mudaram. Reabra o questionário e escolha uma opção para cada pergunta.',400);
  }else if(body.acao==='recalcular'){
    if(!uuid(body.id))throw error('Escolha um acompanhamento válido.',400);
    const rows=await request('caipo_acompanhamentos',{select:'*',usuario_id:`eq.${userId}`,id:`eq.${body.id}`,limit:1});
    if(!Array.isArray(rows)||rows.length!==1)throw error('Acompanhamento não encontrado.',404);
    const r=relerRegistro(rows[0],userId);tipo=r.tipo;respostas=r.respostas;
    if(r.periodo!==(tipo==='semanal'?ctx.semana:ctx.hoje))throw error('Este acompanhamento é de outro período. Responda ao questionário atual.',409);
  }else throw error('Ação inválida.',400);
  if(tipo==='semanal'&&!janelaAcompanhamento(ctx.hoje).semanalDisponivel)throw error('O período do feedback semanal mudou. Reabra o acompanhamento antes de responder.',409);
  if(tipo==='semanal'&&body.acao==='responder'){
    const primeiraSessao=primeiraSessaoConcluida(await consultaPrimeiraSessao(request,userId),userId);
    if(!umaSemanaDesdePrimeiroEstudo(primeiraSessao)){
      const saved=await request('caipo_acompanhamentos',{select:'id,usuario_id',usuario_id:`eq.${userId}`,tipo:'eq.semanal',periodo:`eq.${ctx.semana}`,limit:1});
      const existeRegistro=Array.isArray(saved)&&saved.some(row=>record(row)&&row.usuario_id===userId&&uuid(row.id));
      if(!existeRegistro)throw error('A revisão semanal fica disponível após uma semana da primeira sessão de estudo.',409);
    }
  }
  const resultado=avaliarAcompanhamento(tipo,respostas,ctx);
  const saved=await request('rpc/caipo_salvar_acompanhamento',{}, {p_usuario_id:userId,p_tipo:tipo,p_periodo:tipo==='semanal'?ctx.semana:ctx.hoje,p_respostas:respostas,p_sugestoes:resultado.sugestoes,p_resumo:resultado.resumo,p_time_zone:zone,p_atualizar:body.acao==='recalcular'});
  return reply({registro:relerRegistro(saved,userId)});
});}
