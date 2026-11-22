import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { NextResponse, type NextRequest } from 'next/server';
import * as engine from '../src/services/caipo/acompanhamento';
import * as model from '../src/lib/cronograma-acompanhamento';
import * as config from '../src/lib/pomodoro-config';
import * as periodos from '../src/lib/caipo-acompanhamento-periodos';
import type { RegistroAcompanhamento } from '../src/types/acompanhamento-caipo';

const USER='10000000-0000-4000-8000-000000000001',OTHER='10000000-0000-4000-8000-000000000002';
const PLAN='20000000-0000-4000-8000-000000000001',SID='30000000-0000-4000-8000-000000000001',REPORT='40000000-0000-4000-8000-000000000001';
const today='2026-10-31',zone='America/Sao_Paulo';
const plan={id:PLAN,usuario_id:USER,nome:'Semana',updated_at:'2026-10-30T12:00:00.000Z',horario_acordar:'06:00',horario_dormir:'23:00',dias_disponiveis:[1,6],periodo_preferido:'manha',tempo_max_sem_pausa:50,intervalo_entre_sessoes:15,varias_materias_por_dia:true};
const session={id:SID,cronograma_id:PLAN,materia:'Física',dia_semana:6,horario_inicio:'09:00',horario_fim:'09:50',tipo:'estudo'};
const respostas={humor:'mal',energia:'baixa',obstaculo:'cansaco'};
class StorageError extends Error {constructor(public code:string){super(code);}}
const source=ts.transpileModule(readFileSync('src/app/api/caipo/acompanhamento/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function fixture(data=today){
  const state={today:data,auth:true,onboarding:true,configured:true,planOwner:USER,sessionOwner:PLAN,configOwner:USER,hasPlan:true,error:'',rpcOwner:USER,
    records:[] as RegistroAcompanhamento[],progress:[] as unknown[],historico:[] as unknown[],pomodoros:[{usuario_id:USER,id:SID,created_at:'2026-10-20T10:00:00.000Z',status:'concluida'}] as unknown[],calls:[] as {table:string;params:Record<string,string|number>;body?:Record<string,unknown>}[]};
  const route={} as Record<'GET'|'POST',(req:NextRequest)=>Promise<NextResponse>>;
  const report=(params:Record<string,unknown>)=>({id:REPORT,usuario_id:state.rpcOwner,tipo:params.p_tipo,periodo:params.p_periodo,respostas:params.p_respostas,
    sugestoes:params.p_sugestoes,resumo:params.p_resumo,decisoes:{},criado_em:'2026-10-31T10:00:00.000Z',atualizado_em:'2026-10-31T10:00:00.000Z'}) as RegistroAcompanhamento;
  runInNewContext(source,{exports:route,URL,JSON,Intl,Date:class extends Date{constructor(value?:string|number){super(value??`${state.today}T10:00:00.000Z`);}},require:(name:string)=>{
    if(name==='next/server')return {NextResponse};
    if(name==='@/lib/auth')return {getTokenFromCookie:(cookie:string|null)=>cookie?'token':null,verifyToken:async()=>state.auth?{userId:USER}:null};
    if(name==='@/lib/questionario-access')return {questionarioConcluido:async()=>state.onboarding};
    if(name==='@/lib/utils')return {getToday:(value:string)=>{new Intl.DateTimeFormat('en',{timeZone:value});return state.today;}};
    if(name==='@/lib/caipo-acompanhamento-periodos')return periodos;
    if(name==='@/lib/cronograma-acompanhamento')return model;
    if(name==='@/lib/pomodoro-config')return config;
    if(name==='@/services/caipo/acompanhamento')return engine;
    if(name==='@/lib/cronograma-acompanhamento-storage')return {AcompanhamentoStorageError:StorageError,getAcompanhamentoStorage:()=>!state.configured?null:async(table:string,params:Record<string,string|number>,body?:Record<string,unknown>)=>{
      state.calls.push({table,params,body});
      if(state.error)throw new StorageError(state.error);
      if(table==='cronogramas')return state.hasPlan?[{...plan,usuario_id:state.planOwner}]:[];
      if(table==='cronograma_sessoes')return params.id?[]:[{...session,cronograma_id:state.sessionOwner}];
      if(table==='cronograma_progresso')return params.offset?[]:state.progress;
      if(table==='pomodoro_config')return [{...config.CONFIG_POMODORO_PADRAO,usuario_id:state.configOwner}];
      if(table==='historico_diario')return state.historico;
      if(table==='pomodoro_sessoes')return state.pomodoros;
      if(table==='caipo_acompanhamentos')return params.id?state.records.filter(r=>`eq.${r.id}`===params.id):state.records.filter(r=>r.periodo===(r.tipo==='semanal'?periodos.janelaAcompanhamento(state.today).semana:state.today));
      if(table==='rpc/caipo_salvar_acompanhamento'){
        const existing=state.records.find(r=>r.tipo===body!.p_tipo&&r.periodo===body!.p_periodo);
        if(existing&&!body!.p_atualizar)return existing;
        const value={...report(body!),id:existing?.id??`40000000-0000-4000-8000-${String(state.records.length+1).padStart(12,'0')}`};
        state.records=[...state.records.filter(r=>r.tipo!==body!.p_tipo||r.periodo!==body!.p_periodo),value];return value;
      }
      if(table==='rpc/caipo_decidir_acompanhamento'){
        const existing=state.records.find(r=>r.id===body!.p_id);
        if(!existing)throw new StorageError('CAIPO_NAO_ENCONTRADO');
        const value={...existing,usuario_id:state.rpcOwner,decisoes:{[String(body!.p_sugestao_id)]:body!.p_aceitar?'aplicada':'recusada'}};
        state.records=[value as RegistroAcompanhamento];return value;
      }
      throw new Error('Unexpected table '+table);
    }};
    throw new Error('Unexpected import '+name);
  }});
  const call=async(method:'GET'|'POST',body:unknown={acao:'responder',tipo:'rotina',respostas,time_zone:zone},options:{cookie?:boolean;origin?:string;contentType?:string;timeZone?:string;raw?:string}={})=>{
    const response=await route[method](new Request(`http://localhost/api/caipo/acompanhamento?time_zone=${encodeURIComponent(options.timeZone??zone)}`,{method,
      headers:{...(options.cookie===false?{}:{cookie:'session=test'}),'content-type':options.contentType??'application/json',...(options.origin?{origin:options.origin}:{})},
      ...(method==='POST'?{body:options.raw??JSON.stringify(body)}:{})}) as NextRequest);
    return {status:response.status,data:await response.json()};
  };
  return {state,call};
}

for(const method of ['GET','POST'] as const)test(`acompanhamento ${method} exige autenticação e diagnóstico antes de acessar dados`,async()=>{
  const {state,call}=fixture();assert.equal((await call(method,undefined,{cookie:false})).status,401);
  state.auth=false;assert.equal((await call(method)).status,401);state.auth=true;state.onboarding=false;assert.equal((await call(method)).status,403);
  assert.equal(state.calls.length,0);
});
test('GET fornece três questionários fechados e os períodos atuais do usuário',async()=>{
  const {state,call}=fixture();const r=await call('GET');assert.equal(r.status,200);assert.equal(r.data.hoje,today);assert.equal(r.data.semana,'2026-10-26');
  assert.deepEqual(Object.values(r.data.perguntas).map(q=>(q as unknown[]).length),[3,5,7]);
  assert.deepEqual(r.data.semanal,{disponivel:true,atrasado:false,inicio:'2026-10-26',fim:'2026-11-01'});
  assert.ok(r.data.perguntas.semanal.find((q:{id:string})=>q.id==='atencao').opcoes.some((o:{texto:string})=>o.texto==='Física'));
  assert.ok(state.calls.filter(c=>['cronogramas','cronograma_progresso','pomodoro_config','caipo_acompanhamentos'].includes(c.table)).every(c=>c.params.usuario_id===`eq.${USER}`));
  assert.ok(state.calls.find(c=>c.table==='cronograma_progresso')!.params.or.toString().includes('data_agendada.lte.2026-11-07'));
});
test('GET só confirma Pomodoro concluído da conta autenticada no dia local',async()=>{
  const {state,call}=fixture();
  assert.equal((await call('GET')).data.concluiuPomodoroHoje,false);
  state.historico=[{usuario_id:OTHER,data:today,sessoes_concluidas:1},{usuario_id:USER,data:'2026-10-30',sessoes_concluidas:1},{usuario_id:USER,data:today,sessoes_concluidas:0}];
  assert.equal((await call('GET')).data.concluiuPomodoroHoje,false);
  state.historico=[{usuario_id:USER,data:today,sessoes_concluidas:1}];
  const r=await call('GET');
  assert.equal(r.status,200);
  assert.equal(r.data.concluiuPomodoroHoje,true);
  assert.deepEqual({...state.calls.find(c=>c.table==='historico_diario'&&c.params.data===`eq.${today}`)?.params},{
    select:'usuario_id,data,sessoes_concluidas', usuario_id:`eq.${USER}`, data:`eq.${today}`, sessoes_concluidas:'gt.0',limit:1,
  });
});
test('conta sem sessão concluída não recebe nem pode responder à revisão semanal',async()=>{
  const {state,call}=fixture();state.pomodoros=[];
  const get=await call('GET');assert.equal(get.status,200);assert.equal(get.data.semanal.disponivel,false);
  const answers=Object.fromEntries(get.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const result=await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone});
  assert.equal(result.status,409);assert.match(result.data.error,/após uma semana/);
  assert.equal(state.records.length,0);
});
test('revisão semanal só libera ao completar sete dias da primeira sessão concluída',async()=>{
  const {state,call}=fixture();
  state.pomodoros=[{usuario_id:USER,id:SID,created_at:'2026-10-25T10:00:00.000Z',status:'concluida'}];
  const get=await call('GET');assert.equal(get.data.semanal.disponivel,false);
  const answers=Object.fromEntries(get.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone})).status,409);
  state.pomodoros=[{usuario_id:USER,id:SID,created_at:'2026-10-24T10:00:00.000Z',status:'concluida'}];
  assert.equal((await call('GET')).data.semanal.disponivel,true);
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone})).status,200);
});
test('enviar respostas calcula propostas mas nunca as aplica automaticamente',async()=>{
  const {state,call}=fixture();const r=await call('POST');assert.equal(r.status,200);assert.ok(r.data.registro.sugestoes.length>0);
  const writes=state.calls.filter(c=>c.body);assert.equal(writes.length,1);assert.equal(writes[0].table,'rpc/caipo_salvar_acompanhamento');
  assert.equal(writes[0].body!.p_usuario_id,USER);assert.equal(writes[0].body!.p_periodo,today);assert.equal(writes[0].body!.p_atualizar,false);
  assert.deepEqual(r.data.registro.decisoes,{});
});
for(const body of [null,[],{}, {acao:'responder',tipo:'rotina',respostas:{...respostas,humor:'texto livre'},time_zone:zone},
  {acao:'responder',tipo:'rotina',respostas:{humor:'bem'},time_zone:zone},
  {acao:'responder',tipo:'rotina',respostas:{...respostas,outro:'campo'},time_zone:zone},
  {acao:'responder',tipo:'rotina',respostas,time_zone:zone,usuario_id:OTHER},
  {acao:'decidir',id:REPORT,sugestao_id:'pomodoro',aceitar:'sim',time_zone:zone},
  {acao:'decidir',id:REPORT,sugestao_id:'pomodoro',aceitar:true,time_zone:zone,acao_sql:{tipo:'adicionar_revisao'}},
  {acao:'responder',tipo:'outro',respostas,time_zone:zone}])test('POST recusa respostas abertas, campos extras e consentimento inválido: '+JSON.stringify(body),async()=>{
    const {state,call}=fixture();const r=await call('POST',body);assert.equal(r.status,400);assert.ok(state.calls.every(c=>!c.body));
  });
test('POST recusa origem externa, formato errado, JSON inválido e corpo excessivo',async()=>{
  const {state,call}=fixture();assert.equal((await call('POST',undefined,{origin:'https://attacker.test'})).status,403);
  assert.equal((await call('POST',undefined,{contentType:'text/plain'})).status,415);
  assert.equal((await call('POST',undefined,{raw:'{'})).status,400);assert.equal((await call('POST',undefined,{raw:'x'.repeat(20001)})).status,413);
  assert.ok(state.calls.every(c=>!c.body));
});
for(const aceitar of [true,false])test(`decisão ${aceitar} grava somente após ação explícita e usa o usuário do token`,async()=>{
  const {state,call}=fixture();const saved=await call('POST');state.calls=[];
  const r=await call('POST',{acao:'decidir',id:saved.data.registro.id,sugestao_id:'pomodoro',aceitar,time_zone:zone});assert.equal(r.status,200);
  assert.equal(r.data.registro.decisoes.pomodoro,aceitar?'aplicada':'recusada');
  assert.equal(state.calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(state.calls[0].body)),{p_usuario_id:USER,p_id:REPORT,p_sugestao_id:'pomodoro',p_aceitar:aceitar,p_time_zone:zone});
});
test('recalcular usa as respostas salvas e não aceita novas ações fornecidas pelo cliente',async()=>{
  const {state,call}=fixture();await call('POST');state.calls=[];
  const r=await call('POST',{acao:'recalcular',id:REPORT,time_zone:zone});assert.equal(r.status,200);
  const rpc=state.calls.find(c=>c.table==='rpc/caipo_salvar_acompanhamento')!;assert.equal(rpc.body!.p_atualizar,true);assert.deepEqual(rpc.body!.p_respostas,respostas);
});
test('feedback semanal usa segunda-feira como chave e só aceita matérias reais',async()=>{
  const {call,state}=fixture();const get=await call('GET');const answers=Object.fromEntries(get.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas:{...answers,atencao:'materia:Inventada'},time_zone:zone})).status,400);
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone})).status,200);
  assert.equal(state.calls.find(c=>c.table==='rpc/caipo_salvar_acompanhamento')!.body!.p_periodo,'2026-10-26');
});
test('não inventa um cronograma se não existe e não confirma sucesso quando o serviço falha',async()=>{
  const {state,call}=fixture();state.hasPlan=false;assert.equal((await call('GET')).status,200);
  const r=await call('POST');assert.equal(r.status,200);assert.ok(r.data.registro.sugestoes.every((s:{acao:{tipo:string}})=>s.acao.tipo==='pomodoro'));
  state.configured=false;assert.equal((await call('GET')).status,503);assert.equal((await call('POST')).status,503);
});
for(const field of ['planOwner','sessionOwner','configOwner','rpcOwner'] as const)test('resposta do armazenamento de outra conta é recusada: '+field,async()=>{
  const {state,call}=fixture();state[field]=OTHER;assert.equal((await call(field==='rpcOwner'?'POST':'GET')).status,502);
});
test('progresso de outro usuário e fuso inválido são recusados',async()=>{
  const {state,call}=fixture();assert.equal((await call('GET',undefined,{timeZone:'bad/zone'})).status,400);
  state.progress=[{usuario_id:OTHER,cronograma_id:PLAN,sessao_id:SID,data_original:today,status:'pendente'}];assert.equal((await call('GET')).status,502);
});
for(const code of ['CAIPO_CONTEXTO_ALTERADO','CAIPO_PERIODO_EXPIRADO','CAIPO_CONFLITO'])test('conflito não confirma aplicação e oferece atualização: '+code,async()=>{
  const {state,call}=fixture();state.error=code;const r=await call('POST',{acao:'decidir',id:REPORT,sugestao_id:'pomodoro',aceitar:true,time_zone:zone});assert.equal(r.status,409);assert.equal(r.data.atualizar_sugestoes,true);assert.equal(r.data.registro,undefined);
});

for(const data of ['2026-10-31','2026-11-01','2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06'])test(`semanal de ${data} usa o mesmo período, inclusive lembretes posteriores`,async()=>{
  const {call,state}=fixture(data);const r=await call('GET');
  assert.equal(r.status,200);assert.equal(r.data.semana,'2026-10-26');
  assert.equal(r.data.semanal.disponivel,true);assert.equal(r.data.semanal.atrasado,data>='2026-11-02');
  const answers=Object.fromEntries(r.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone})).status,200);
  assert.equal(state.calls.find(c=>c.table==='rpc/caipo_salvar_acompanhamento')!.body!.p_periodo,'2026-10-26');
});
for(const data of ['2026-11-03','2026-11-04','2026-11-05','2026-11-06'])test(`recuperação semanal em ${data} não bloqueia rotina e diário do dia atual`,async()=>{
  const {call,state}=fixture(data);const r=await call('GET');assert.equal(r.data.semanal.disponivel,true);
  const answers=Object.fromEntries(r.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const semanal=await call('POST',{acao:'responder',tipo:'semanal',respostas:answers,time_zone:zone});
  assert.equal(semanal.status,200);assert.equal(semanal.data.registro.periodo,'2026-10-26');
  assert.equal((await call('POST')).status,200);
  const daily=Object.fromEntries(r.data.perguntas.diario.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const diario=await call('POST',{acao:'responder',tipo:'diario',respostas:daily,time_zone:zone});
  assert.equal(diario.status,200);assert.equal(diario.data.registro.periodo,data);
  assert.equal(state.records.length,3);
});
test('resposta semanal do fim de semana é recuperada na segunda e não cria outra avaliação',async()=>{
  const {call,state}=fixture('2026-11-01');const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const saved=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone});state.today='2026-11-02';
  const monday=await call('GET');assert.equal(monday.data.registros.semanal.id,saved.data.registro.id);
  assert.equal(monday.data.registros.semanal.periodo,'2026-10-26');
  const repeated=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone});
  assert.equal(repeated.data.registro.id,saved.data.registro.id);assert.equal(state.records.length,1);
});
test('semanal respondido no fim de semana continua visível nos lembretes posteriores sem duplicação',async()=>{
  const {call,state}=fixture('2026-10-31');const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const saved=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-10-26'});
  for(const hoje of ['2026-11-01','2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06']){
    state.today=hoje;state.calls=[];
    const r=await call('GET');assert.equal(r.status,200);
    assert.equal(r.data.registros.semanal.id,saved.data.registro.id);assert.equal(r.data.registros.semanal.periodo,'2026-10-26');
    assert.ok(state.calls.every(c=>!c.body),'consultar em outro dia não grava outro acompanhamento');
    const again=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-10-26'});
    assert.equal(again.data.registro.id,saved.data.registro.id);assert.equal(state.records.length,1);
  }
});
test('sábado seguinte abre uma avaliação mais recente e preserva o registro da semana anterior',async()=>{
  const {call,state}=fixture('2026-10-31');const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const saved=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-10-26'});
  state.today='2026-11-07';
  const next=await call('GET');assert.equal(next.data.semana,'2026-11-02');assert.equal(next.data.semanal.atrasado,false);
  assert.equal(next.data.registros.semanal,undefined);
  const changed=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-11-02'});
  assert.equal(changed.status,200);assert.equal(changed.data.registro.periodo,'2026-11-02');
  assert.notEqual(changed.data.registro.id,saved.data.registro.id);assert.equal(state.records.length,2);
  assert.ok(state.records.some(r=>r.id===saved.data.registro.id&&r.periodo==='2026-10-26'));
});
test('novo dia não cobra nem reaproveita o diário anterior, mas mantém o semanal do mesmo período',async()=>{
  const {call,state}=fixture('2026-11-02');const p=await call('GET');
  for(const tipo of ['rotina','diario','semanal']){
    const respostas=Object.fromEntries(p.data.perguntas[tipo].map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
    const salvo=await call('POST',{acao:'responder',tipo,respostas,time_zone:zone,periodo:tipo==='semanal'?'2026-10-26':'2026-11-02'});
    assert.equal(salvo.status,200);
  }
  const idSemanal=state.records.find(r=>r.tipo==='semanal')!.id;
  state.today='2026-11-03';
  const next=await call('GET');assert.equal(next.status,200);
  assert.equal(next.data.registros.diario,undefined);assert.equal(next.data.registros.rotina,undefined);
  assert.equal(next.data.registros.semanal.id,idSemanal);assert.equal(next.data.registros.semanal.periodo,'2026-10-26');
  const respostas=Object.fromEntries(next.data.perguntas.diario.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const anterior=await call('POST',{acao:'responder',tipo:'diario',respostas,time_zone:zone,periodo:'2026-11-02'});
  assert.equal(anterior.status,409);assert.equal(state.records.filter(r=>r.tipo==='diario').length,1);
});
test('recálculo semanal continua disponível até sexta e bloqueia o período antigo no próximo sábado',async()=>{
  const {call,state}=fixture('2026-11-01');const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone});state.today='2026-11-02';state.calls=[];
  assert.equal((await call('POST',{acao:'recalcular',id:REPORT,time_zone:zone})).status,200);
  assert.equal(state.calls.find(c=>c.table==='rpc/caipo_salvar_acompanhamento')!.body!.p_periodo,'2026-10-26');
  for (const dia of ['2026-11-03','2026-11-04','2026-11-05','2026-11-06']) {
    state.today=dia;state.calls=[];
    assert.equal((await call('POST',{acao:'recalcular',id:REPORT,time_zone:zone})).status,200);
    assert.equal(state.calls.find(c=>c.table==='rpc/caipo_salvar_acompanhamento')!.body!.p_periodo,'2026-10-26');
  }
  state.today='2026-11-07';state.calls=[];
  assert.equal((await call('POST',{acao:'recalcular',id:REPORT,time_zone:zone})).status,409);assert.ok(state.calls.every(c=>!c.body));
});

test('envio com período explícito salva no dia que o formulário exibe',async()=>{
  const {call}=fixture();const r=await call('POST',{acao:'responder',tipo:'rotina',respostas,time_zone:zone,periodo:today});
  assert.equal(r.status,200);assert.equal(r.data.registro.periodo,today);
});
test('envio que atravessou a meia-noite não transforma respostas de ontem no acompanhamento de hoje',async()=>{
  const {call,state}=fixture('2026-11-01');const r=await call('POST',{acao:'responder',tipo:'rotina',respostas,time_zone:zone,periodo:'2026-10-31'});
  assert.equal(r.status,409);assert.match(r.data.error,/período/);assert.ok(state.calls.every(c=>!c.body));
});
for(const periodo of [null,42,'2026-02-30'])test('período fornecido malformado é rejeitado: '+periodo,async()=>{
  const {call,state}=fixture();const r=await call('POST',{acao:'responder',tipo:'rotina',respostas,time_zone:zone,periodo});
  assert.equal(r.status,400);assert.ok(state.calls.every(c=>!c.body));
});
for(const dia of ['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06'])test(`recuperação de ${dia} aceita o período exibido e rejeita a semana nova ainda não avaliada`,async()=>{
  const {call,state}=fixture(dia);const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-11-02'})).status,409);
  assert.ok(state.calls.every(c=>!c.body));
  assert.equal((await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-10-26'})).status,200);
});
test('envio semanal que atravessou sexta para sábado não é atribuído à semana recém-aberta',async()=>{
  const {call,state}=fixture('2026-11-07');const p=await call('GET');
  const respostas=Object.fromEntries(p.data.perguntas.semanal.map((q:{id:string;opcoes:{id:string}[]})=>[q.id,q.opcoes[0].id]));
  const stale=await call('POST',{acao:'responder',tipo:'semanal',respostas,time_zone:zone,periodo:'2026-10-26'});
  assert.equal(stale.status,409);assert.ok(state.calls.every(c=>!c.body));
});
