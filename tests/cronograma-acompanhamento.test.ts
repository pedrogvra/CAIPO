import test from 'node:test';
import assert from 'node:assert/strict';
import { dataValida,montarCronogramaDia,chaveEstudo,type ProgressoEstudo } from '../src/lib/cronograma-acompanhamento';
import type { CronogramaCompleto } from '../src/types/cronograma';
const plano:CronogramaCompleto={id:'c',usuario_id:'u',nome:'Semana',dias_disponiveis:[4],sessoes:[
  {id:'mat',cronograma_id:'c',materia:'Matemática',dia_semana:4,horario_inicio:'08:00',horario_fim:'08:50',tipo:'estudo'},
  {id:'rev',cronograma_id:'c',materia:'Português',dia_semana:4,horario_inicio:'09:00',horario_fim:'09:50',tipo:'revisao'},
  {id:'pausa',cronograma_id:'c',materia:'Descanso',dia_semana:4,horario_inicio:'08:50',horario_fim:'09:00',tipo:'pausa'},
  {id:'fixa',cronograma_id:'c',materia:'Aula',dia_semana:4,horario_inicio:'10:00',horario_fim:'11:00',tipo:'atividade_fixa'},
]};
const progresso=(extra:Partial<ProgressoEstudo>={}):ProgressoEstudo=>({usuario_id:'u',cronograma_id:'c',sessao_id:'mat',data_original:'2026-10-29',status:'concluido',data_agendada:null,horario_inicio:null,horario_fim:null,atualizado_em:'2026-10-29T12:00:00Z',...extra});
test('datas reais e anos bissextos são validados sem depender de timezone',()=>{
  assert.equal(dataValida('2024-02-29'),true);
  for(const d of ['2026-02-29','2026-04-31','bad',null,'2026-10-29T00:00'])assert.equal(dataValida(d),false);
});
test('dia mostra estudos e revisões ordenados, sem transformar pausas ou atividades em tarefas',()=>{
  const dia=montarCronogramaDia(plano,[],'2026-10-29');
  assert.deepEqual(dia.itens.map(i=>i.sessao_id),['mat','rev']);
  assert.ok(dia.itens.every(i=>i.status==='pendente'&&i.disponivel));
});
test('conclusão pertence à data e não conclui a próxima semana',()=>{
  assert.equal(montarCronogramaDia(plano,[progresso()],'2026-10-29').itens[0].status,'concluido');
  assert.equal(montarCronogramaDia(plano,[progresso()],'2026-11-05').itens[0].status,'pendente');
});
test('reagendamento sai da fila de hoje e aparece na nova data com horários próprios',()=>{
  const p=progresso({status:'reagendado',data_agendada:'2026-10-30',horario_inicio:'14:00',horario_fim:'14:50'});
  const hoje=montarCronogramaDia(plano,[p],'2026-10-29');
  assert.equal(hoje.itens.find(i=>i.sessao_id==='mat')?.disponivel,false);
  const amanha=montarCronogramaDia(plano,[p],'2026-10-30');
  assert.equal(amanha.itens.length,1);assert.equal(amanha.itens[0].horario_inicio,'14:00');assert.equal(amanha.itens[0].data_original,'2026-10-29');
});
test('reagendar para a mesma data não duplica o cartão e ocorrências de semanas diferentes não se confundem',()=>{
  assert.equal(montarCronogramaDia(plano,[progresso({data_agendada:'2026-10-29'})],'2026-10-29').itens.length,2);
  const novos=montarCronogramaDia(plano,[progresso({data_agendada:'2026-11-05',status:'reagendado'})],'2026-11-05');
  assert.equal(novos.itens.length,3);assert.equal(new Set(novos.itens.map(chaveEstudo)).size,3);
});
test('dia livre fica vazio e registros antigos sem sessão não são expostos',()=>{
  assert.deepEqual(montarCronogramaDia(plano,[progresso({sessao_id:'removida',data_agendada:'2026-10-30'})],'2026-10-30').itens,[]);
});

test('estudo iniciado em outro dia continua acessível para concluir ou reagendar, sem alterar o estudo da nova semana',()=>{
  const p=progresso({status:'em_andamento'});
  const dia=montarCronogramaDia(plano,[p],'2026-10-30');
  assert.equal(dia.itens.length,1);assert.equal(dia.itens[0].atrasado,true);assert.equal(dia.itens[0].disponivel,false);
  const semana=montarCronogramaDia(plano,[p],'2026-11-05');
  assert.equal(semana.itens.filter(i=>i.sessao_id==='mat').length,2);
  assert.equal(semana.itens.find(i=>i.data_original==='2026-11-05')?.status,'pendente');
  assert.equal(montarCronogramaDia(plano,[progresso()],'2026-10-30').itens.length,0);
});
