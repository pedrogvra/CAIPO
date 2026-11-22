import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import {NextResponse,type NextRequest} from 'next/server';
import * as modelo from '../src/lib/cronograma-acompanhamento';

const USER='10000000-0000-4000-8000-000000000001',OTHER='10000000-0000-4000-8000-000000000002',PLAN='20000000-0000-4000-8000-000000000001',SID='30000000-0000-4000-8000-000000000001';
const session={id:SID,cronograma_id:PLAN,materia:'Matemática',dia_semana:4,horario_inicio:'08:00',horario_fim:'08:50',tipo:'estudo'};
const body={sessao_id:SID,data_original:'2026-10-29',status:'em_andamento',time_zone:'America/Sao_Paulo'};
const state={auth:true,configured:true,error:'',planOwner:USER,rpcOwner:USER,calls:[] as Array<{table:string;params:Record<string,string|number>;body?:Record<string,unknown>}>,sessionOwner:PLAN,progress:[] as unknown[]};
class StorageError extends Error{constructor(public code:string){super(code);}}
const output=ts.transpileModule(readFileSync(resolve('src/app/api/cronograma/dia/route.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const routeExports:Record<'GET'|'PATCH',(req:NextRequest)=>Promise<NextResponse>>={} as never;
runInNewContext(output,{exports:routeExports,URL,require:(name:string)=>{
 if(name==='next/server')return {NextResponse};
 if(name==='@/lib/auth')return {getTokenFromCookie:(c:string|null)=>c?'token':null,verifyToken:async()=>state.auth?{userId:USER}:null};
 if(name==='@/lib/utils')return {getToday:(tz:string)=>{new Intl.DateTimeFormat('en',{timeZone:tz});return '2026-10-29';}};
 if(name==='@/lib/cronograma-acompanhamento')return modelo;
 if(name==='@/lib/cronograma-acompanhamento-storage')return {AcompanhamentoStorageError:StorageError,getAcompanhamentoStorage:()=>state.configured?async(table:string,params:Record<string,string|number>,data?:Record<string,unknown>)=>{
  state.calls.push({table,params,body:data});if(state.error)throw new StorageError(state.error);
  if(table==='cronogramas')return [{id:PLAN,usuario_id:state.planOwner,nome:'Semana',dias_disponiveis:[4]}];
  if(table==='cronograma_sessoes')return params.id?[]:[{...session,cronograma_id:state.sessionOwner}];
  if(table==='cronograma_progresso')return params.offset?[]:state.progress;
  if(table.startsWith('rpc/'))return {usuario_id:state.rpcOwner,sessao_id:data?.p_sessao_id,data_original:data?.p_data_original,status:data?.p_status};
  throw Error('Unexpected request');
 }:null};
 throw Error('Unexpected dependency '+name);
}});
async function call(method:'GET'|'PATCH',data:unknown=body,options:{cookie?:boolean;origin?:string;date?:string;type?:string;dias?:string}={}){
 const params=new URLSearchParams({data:options.date??'2026-10-29'});
 if(options.dias!==undefined)params.set('dias',options.dias);
 const response=await routeExports[method](new Request('http://localhost/api/cronograma/dia?'+params,{method,headers:{...(options.cookie===false?{}:{cookie:'session=test'}),'Content-Type':options.type??'application/json',...(options.origin?{origin:options.origin}:{})},...(method==='GET'?{}:{body:JSON.stringify(data)})}) as NextRequest);
 return {status:response.status,data:await response.json()};
}
beforeEach(()=>{state.auth=true;state.configured=true;state.error='';state.planOwner=USER;state.rpcOwner=USER;state.sessionOwner=PLAN;state.calls=[];state.progress=[];});
for(const method of ['GET','PATCH'] as const)test(method+' exige autenticação antes do banco',async()=>{
 assert.equal((await call(method,body,{cookie:false})).status,401);state.auth=false;assert.equal((await call(method)).status,401);assert.equal(state.calls.length,0);
});
test('GET retorna o dia e usa filtros de dono em todo acesso privado',async()=>{
 const r=await call('GET');assert.equal(r.status,200);assert.equal(r.data.itens[0].materia,'Matemática');
 assert.equal(state.calls.find(c=>c.table==='cronogramas')?.params.usuario_id,'eq.'+USER);
 assert.equal(state.calls.find(c=>c.table==='cronograma_progresso')?.params.usuario_id,'eq.'+USER);
});

test('GET mantém estudos anteriores em andamento disponíveis para conclusão após recarregar',async()=>{
 state.progress=[{usuario_id:USER,cronograma_id:PLAN,sessao_id:SID,data_original:'2026-10-29',status:'em_andamento',data_agendada:null,horario_inicio:null,horario_fim:null}];
 const r=await call('GET',body,{date:'2026-10-30'});
 assert.equal(r.status,200);assert.equal(r.data.itens[0].atrasado,true);assert.equal(r.data.itens[0].data_original,'2026-10-29');
 assert.equal(state.calls.find(c=>c.table==='cronograma_progresso')?.params.or,'(data_original.eq.2026-10-30,data_agendada.eq.2026-10-30,and(status.eq.em_andamento,data_original.lt.2026-10-30))');
});
test('GET semanal compartilha consultas e preserva sessões reagendadas e atrasadas',async()=>{
 const progresso={usuario_id:USER,cronograma_id:PLAN,sessao_id:SID,horario_inicio:null,horario_fim:null};
 state.progress=[
  {...progresso,data_original:'2026-10-15',status:'em_andamento',data_agendada:null},
  {...progresso,data_original:'2026-10-22',status:'reagendado',data_agendada:'2026-10-30'},
  {...progresso,data_original:'2026-10-29',status:'reagendado',data_agendada:'2026-11-05'},
 ];
 const r=await call('GET',body,{date:'2026-10-26',dias:'7'});
 assert.equal(r.status,200);
 assert.equal(r.data.cronograma_id,PLAN);
 assert.equal(Object.keys(r.data.dias).length,7);
 assert.equal(r.data.dias['2026-11-01'].data,'2026-11-01');
 assert.equal(r.data.dias['2026-10-29'].itens.find((item:modelo.ItemEstudoDia)=>item.data_original==='2026-10-29').disponivel,false);
 assert.equal(r.data.dias['2026-10-29'].itens.find((item:modelo.ItemEstudoDia)=>item.data_original==='2026-10-15').atrasado,true);
 assert.equal(r.data.dias['2026-10-30'].itens.find((item:modelo.ItemEstudoDia)=>item.data_original==='2026-10-22').disponivel,true);
 assert.deepEqual(state.calls.map(call=>call.table).sort(),['cronograma_progresso','cronograma_progresso','cronograma_sessoes','cronograma_sessoes','cronogramas']);
 const filtro=String(state.calls.find(call=>call.table==='cronograma_progresso')?.params.or);
 assert.match(filtro,/data_agendada\.in\.\(2026-10-26,.*2026-11-01\)/);
 assert.match(filtro,/data_original\.lt\.2026-11-01/);
});
test('GET rejeita períodos arbitrários antes de consultar o banco',async()=>{
 assert.equal((await call('GET',body,{dias:'30'})).status,400);
 assert.equal(state.calls.length,0);
});
for(const wrong of ['planOwner','sessionOwner'] as const)test('GET recusa armazenamento com vínculo inválido '+wrong,async()=>{state[wrong]=OTHER;const r=await call('GET');assert.equal(r.status,502);assert.equal(r.data.itens,undefined);});
test('GET não aceita data inexistente nem progresso de outro usuário',async()=>{
 assert.equal((await call('GET',body,{date:'2026-02-30'})).status,400);state.progress=[{usuario_id:OTHER,cronograma_id:PLAN}];assert.equal((await call('GET')).status,502);
});
test('PATCH usa dono da sessão e confirma gravação',async()=>{
 const r=await call('PATCH');assert.equal(r.status,200);assert.equal(r.data.success,true);assert.equal(state.calls[0].body?.p_usuario_id,USER);assert.equal(state.calls[0].body?.p_hoje,'2026-10-29');
});
for(const invalid of [null,[],{}, {...body,usuario_id:OTHER},{...body,status:'outro'},{...body,sessao_id:'invalid'},{...body,data_original:'2026-02-30'},{...body,time_zone:'bad/timezone'},{...body,status:'reagendado',data_agendada:'2026-10-28',horario_inicio:'08:00',horario_fim:'09:00'},{...body,status:'reagendado',data_agendada:'2026-10-30',horario_inicio:'10:00',horario_fim:'09:00'}])test('PATCH valida antes de gravar '+JSON.stringify(invalid),async()=>{assert.equal((await call('PATCH',invalid)).status,400);assert.equal(state.calls.length,0);});
test('origem e formato inválidos não chegam à gravação',async()=>{
 assert.equal((await call('PATCH',body,{origin:'https://attacker.test'})).status,403);assert.equal((await call('PATCH',body,{type:'text/plain'})).status,415);assert.equal(state.calls.length,0);
});
for(const error of ['CRONOGRAMA_CONFLITO','CRONOGRAMA_JA_CONCLUIDO','CRONOGRAMA_FORA_DO_DIA'])test('sinal do banco é apresentado sem falsa confirmação '+error,async()=>{state.error=error;const r=await call('PATCH');assert.equal(r.status,409);assert.equal(r.data.success,undefined);assert.ok(r.data.error);});
test('resposta de outro dono e indisponibilidade não confirmam sucesso',async()=>{state.rpcOwner=OTHER;assert.equal((await call('PATCH')).status,502);state.configured=false;assert.equal((await call('PATCH')).status,503);});
