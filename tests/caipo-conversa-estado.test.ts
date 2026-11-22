import test from 'node:test';
import assert from 'node:assert/strict';
import { contextoDoCronograma,prepararConversa,responderEstado } from '../src/lib/caipo-conversa-estado';
import { MAX_MENSAGENS_CONVERSA } from '../src/lib/caipo-conversa-storage';
const usuario='10000000-0000-4000-8000-000000000001';
const item=(materia:string,extra:Record<string,unknown>={})=>({materia,tipo:'estudo',disponivel:true,status:'pendente',...extra});
const contexto=contextoDoCronograma({data:'2026-10-31',nome:'Semana',itens:[item('Física'),item('Redação')]},'Maria');

test('contexto usa apenas sessões reais disponíveis no dia, com matérias únicas e conclusão de todos os blocos',()=>{
  const value=contextoDoCronograma({data:'2026-10-31',nome:'Semana',itens:[item('Física',{status:'concluido'}),item('Física'),item('Redação',{tipo:'revisao',status:'concluido'}),item('Química',{disponivel:false}),item('História',{atrasado:true}),item('Pausa',{tipo:'pausa'}),item('Escola',{tipo:'atividade_fixa'})]},'Maria');
  assert.deepEqual(value.materias,['Física','Redação']);assert.deepEqual(value.concluidas,['Redação']);assert.equal(value.diaDescanso,false);
});
test('sem cronograma e descanso planejado são diferentes',()=>{
  const sem=contextoDoCronograma({data:'2026-10-31',nome:null,itens:[]},'Maria');
  const descanso=contextoDoCronograma({data:'2026-10-31',nome:'Semana',itens:[]},'Maria');
  assert.equal(sem.possuiCronograma,false);assert.equal(sem.diaDescanso,false);assert.equal(descanso.diaDescanso,true);
});
test('contexto inválido não é apresentado como descanso ou matéria inventada',()=>{
  for(const valor of [null,{}, {data:'2026-02-30',nome:'Plano',itens:[]},{data:'2026-10-31',nome:'Plano',itens:[null]},{data:'2026-10-31',nome:'Plano',itens:[item('Física',{disponivel:'sim'})]}])assert.throws(()=>contextoDoCronograma(valor,'Maria'));
});
test('respostas e próxima pergunta ficam prontas no mesmo estado, sem perder respostas em temporizadores',()=>{
  const inicial=prepararConversa(usuario,contexto,null);
  const foco=responderEstado(inicial,'foco'),ruido=responderEstado(foco,'ruido');
  assert.equal(ruido.perguntaId,'ruido');assert.ok(ruido.mensagens.some(m=>m.autor==='usuario'&&m.texto.includes('ruídos')));
  assert.match(ruido.mensagens.at(-2)!.texto,/Barulho.*concentração/);
  assert.equal(prepararConversa(usuario,contexto,ruido),ruido);
});
test('cronograma alterado preserva mensagens; novo dia começa uma conversa independente',()=>{
  const estado=responderEstado(prepararConversa(usuario,contexto,null),'materia');
  const alterado=prepararConversa(usuario,{...contexto,materias:['Biologia']},estado);
  assert.equal(alterado.perguntaId,'inicio');assert.ok(alterado.mensagens.some(m=>m.id===estado.mensagens[0].id));
  assert.match(alterado.mensagens.at(-1)!.texto,/Biologia/);assert.doesNotMatch(alterado.mensagens.at(-1)!.texto,/Física/);
  const novoDia=prepararConversa(usuario,{...contexto,data:'2026-11-01',materias:[],diaDescanso:true},estado);
  assert.equal(novoDia.mensagens.length,1);assert.ok(novoDia.mensagens.every(m=>!estado.mensagens.some(antiga=>antiga.id===m.id)));
  assert.equal(novoDia.perguntaId,'inicio');assert.match(novoDia.mensagens.at(-1)!.texto,/dia para descansar/);
  assert.equal(prepararConversa(usuario,novoDia.contexto,novoDia),novoDia);
});
test('conta diferente não recebe histórico e nó descontinuado é reiniciado',()=>{
  const estado=prepararConversa(usuario,contexto,null);
  const outra=prepararConversa('10000000-0000-4000-8000-000000000002',contexto,estado);
  assert.equal(outra.mensagens.length,1);assert.notEqual(outra.mensagens[0].id,estado.mensagens[0].id);
  assert.equal(prepararConversa(usuario,contexto,{...estado,perguntaId:'removida'}).perguntaId,'inicio');
});
test('conversa longa mantém limite e nenhuma resposta inválida altera o histórico',()=>{
  let estado=prepararConversa(usuario,contexto,null);
  for(let i=0;i<100;i++){
    const primeira=responderEstado(estado,'foco');
    // A complete path returns to the topic hub; start again with a fresh context branch for this cap test.
    estado=prepararConversa(usuario,{...contexto,nome:`Maria ${i}`},primeira);
  }
  assert.ok(estado.mensagens.length<=MAX_MENSAGENS_CONVERSA);assert.equal(estado.mensagens[0].autor,'caipo');
  const antes=JSON.stringify(estado);assert.throws(()=>responderEstado(estado,'__proto__'));assert.equal(JSON.stringify(estado),antes);
});

test('cada mensagem nova tem data e hora ISO, preservadas ao retomar',()=>{
  const inicial=prepararConversa(usuario,contexto,null);
  const resposta=responderEstado(inicial,'foco');
  for(const m of resposta.mensagens){assert.ok(m.criadoEm);assert.equal(new Date(m.criadoEm!).toISOString(),m.criadoEm);}
  assert.deepEqual(prepararConversa(usuario,contexto,resposta).mensagens,resposta.mensagens);
});
