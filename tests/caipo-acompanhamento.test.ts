import test from 'node:test';
import assert from 'node:assert/strict';
import { avaliarAcompanhamento,inicioSemana,obterPerguntas,validarRespostas } from '../src/services/caipo/acompanhamento';
import type { ContextoAcompanhamento,RespostasAcompanhamento,TipoAcompanhamento } from '../src/types/acompanhamento-caipo';
import type { CronogramaSessao } from '../src/types/cronograma';
import type { ProgressoEstudo } from '../src/lib/cronograma-acompanhamento';
import { validarConfig } from '../src/lib/pomodoro-config';
import { janelaAcompanhamento } from '../src/lib/caipo-acompanhamento-periodos';

const uuid=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const planoId=uuid(1);
const s=(n:number,dia=1,inicio='08:00',fim='08:50',materia='Física',tipo='estudo'):CronogramaSessao=>({id:uuid(n),cronograma_id:planoId,materia,tipo,dia_semana:dia,horario_inicio:inicio,horario_fim:fim});
function contexto():ContextoAcompanhamento{return {
  hoje:'2026-11-02',semana:'2026-11-02',agoraMinutos:7*60,
  pomodoro:{tempo_foco:50,tempo_pausa_curta:5,tempo_pausa_longa:15,sessoes_antes_pausa_longa:4},progresso:[],
  cronograma:{id:planoId,usuario_id:uuid(99),nome:'Semana',horario_acordar:'07:00',horario_dormir:'23:00',dias_disponiveis:[1,2],periodo_preferido:'manha',tempo_max_sem_pausa:50,intervalo_entre_sessoes:15,varias_materias_por_dia:true,
    updated_at:'2026-10-31T19:00:00.123456+00:00' as unknown as Date,
    sessoes:[s(2),s(3,1,'09:05','09:55','Redação'),s(4,2,'08:00','08:50')]},
};}
function respostas(tipo:TipoAcompanhamento,ctx=contexto()):RespostasAcompanhamento{return Object.fromEntries(obterPerguntas(tipo,ctx).map(p=>[p.id,p.opcoes[0].id]));}
const avaliar=(tipo:TipoAcompanhamento,overrides:Record<string,string>,ctx=contexto())=>avaliarAcompanhamento(tipo,{...respostas(tipo,ctx),...overrides},ctx);
const progresso=(session: CronogramaSessao,status:ProgressoEstudo['status']='pendente',extra:Partial<ProgressoEstudo>={}):ProgressoEstudo=>({sessao_id:session.id,cronograma_id:planoId,usuario_id:uuid(99),data_original:'2026-11-02',status,data_agendada:null,horario_inicio:null,horario_fim:null,atualizado_em:'2026-11-02T07:00:00Z',...extra});

for(const [tipo,total] of [['rotina',3],['diario',5],['semanal',7]] as const){
  test(`${tipo}: perguntas são fechadas, completas e sem opção Outro`,()=>{
    const perguntas=obterPerguntas(tipo,contexto());assert.equal(perguntas.length,total);
    assert.equal(new Set(perguntas.map(p=>p.id)).size,total);
    for(const p of perguntas){assert.ok(p.texto.length>10);assert.ok(p.opcoes.length>=3);assert.equal(new Set(p.opcoes.map(o=>o.id)).size,p.opcoes.length);for(const o of p.opcoes)assert.doesNotMatch(o.texto,/^outr[oa]s?$/i);}
  });
  for(const pergunta of obterPerguntas(tipo,contexto()))for(const opcao of pergunta.opcoes){
    test(`${tipo}: aceita opção fechada ${pergunta.id}/${opcao.id}`,()=>{
      const value={...respostas(tipo),[pergunta.id]:opcao.id};assert.equal(validarRespostas(tipo,value,contexto()),true);
      const resultado=avaliarAcompanhamento(tipo,value,contexto());assert.ok(resultado.resumo.length>30);assert.ok(resultado.sugestoes.length<=3);
    });
  }
  test(`${tipo}: recusa respostas ausentes, extras, textos livres e objetos inválidos`,()=>{
    const base=respostas(tipo),key=Object.keys(base)[0];
    const faltante={...base};delete faltante[key];
    for(const invalido of [null,[],{},faltante,{...base,extra:'sim'},{...base,[key]:'Minha resposta livre'},{...base,[key]:['bem']},{...base,[key]:null},Object.assign(Object.create({extra:true}),base)])assert.equal(validarRespostas(tipo,invalido,contexto()),false);
  });
}

for(const [data,inicio] of [['2026-11-02','2026-11-02'],['2026-11-01','2026-10-26'],['2024-03-03','2024-02-26'],['2027-01-01','2026-12-28'],['2026-10-31','2026-10-26']]){
  test(`semana local começa na segunda: ${data}`,()=>assert.equal(inicioSemana(data),inicio));
}
test('datas impossíveis são recusadas',()=>{for(const data of ['','ontem','2026-02-30','2026-13-01'])assert.throws(()=>inicioSemana(data));});
test('opções de matérias vêm só das disciplinas reais e permanecem estáveis ao reordenar',()=>{
  const ctx=contexto();ctx.cronograma!.sessoes.push(s(9,1,'10:10','10:30','Almoço','atividade_fixa'),s(10,1,'10:30','10:45','Pausa','pausa'));
  const pergunta=obterPerguntas('semanal',ctx).find(p=>p.id==='atencao')!;
  assert.deepEqual(pergunta.opcoes.slice(0,2),[{id:'materia:Física',texto:'Física'},{id:'materia:Redação',texto:'Redação'}]);
  ctx.cronograma!.sessoes.reverse();assert.deepEqual(new Set(obterPerguntas('semanal',ctx).find(p=>p.id==='atencao')!.opcoes.map(o=>o.id)),new Set(pergunta.opcoes.map(o=>o.id)));
  assert.equal(validarRespostas('semanal',{...respostas('semanal',ctx),atencao:'materia:Química'},ctx),false);
});
test('cansaço gera configuração explícita e blocos menores apenas para hoje',()=>{
  const value=avaliar('rotina',{energia:'baixa',obstaculo:'cansaco'});
  const config=value.sugestoes.find(s=>s.id==='pomodoro')!,hoje=value.sugestoes.find(s=>s.id==='hoje-leve')!;
  assert.equal(config.acao.tipo,'pomodoro');if(config.acao.tipo==='pomodoro'){assert.equal(config.acao.depois.tempo_foco,15);assert.equal(config.acao.depois.tempo_pausa_curta,10);assert.equal(config.acao.depois.tempo_pausa_longa,20);assert.equal(validarConfig(config.acao.depois),true);}
  assert.equal(hoje.acao.tipo,'encurtar_hoje');if(hoje.acao.tipo==='encurtar_hoje'){
    assert.deepEqual(hoje.acao.sessoes.map(s=>s.novo_fim),['08:25','09:30']);assert.equal(hoje.acao.cronograma_atualizado_em,'2026-10-31T19:00:00.123456+00:00');
  }
  assert.match(config.descricao,/sessões livres/);assert.match(hoje.descricao,/apenas hoje/);assert.match(value.resumo,/só serão aplicadas se você aceitar/);
});
test('ruído recebe orientação coerente e foco menor sem elogios deslocados',()=>{
  const value=avaliar('rotina',{obstaculo:'ruido'});assert.match(value.resumo,/menos interrupções/);assert.doesNotMatch(value.resumo,/muito legal|perfeito/i);
  const config=value.sugestoes.find(s=>s.id==='pomodoro')!;assert.equal(config.acao.tipo,'pomodoro');if(config.acao.tipo==='pomodoro')assert.equal(config.acao.depois.tempo_foco,20);
  assert.ok(!value.sugestoes.some(s=>s.id==='hoje-leve'));
});
test('novas configurações não aumentam foco nem reduzem pausas escolhidas pelo usuário',()=>{
  const ctx=contexto();ctx.pomodoro={tempo_foco:10,tempo_pausa_curta:30,tempo_pausa_longa:60,sessoes_antes_pausa_longa:1};
  assert.ok(!avaliar('rotina',{energia:'baixa'},ctx).sugestoes.some(s=>s.id==='pomodoro'));
});
for(const status of ['pendente','em_andamento','concluido','reagendado'] as const){
  test(`nenhum bloco com progresso ${status} é encurtado`,()=>{
    const ctx=contexto();ctx.progresso=[progresso(ctx.cronograma!.sessoes[0],status)];
    const value=avaliar('rotina',{energia:'baixa'},ctx).sugestoes.find(s=>s.id==='hoje-leve')!;
    assert.equal(value.acao.tipo,'encurtar_hoje');if(value.acao.tipo==='encurtar_hoje')assert.deepEqual(value.acao.sessoes.map(s=>s.sessao_id),[uuid(3)]);
  });
}
test('sessão da mesma matéria em andamento em outra ocorrência não é afetada',()=>{
  const ctx=contexto();ctx.progresso=[progresso(ctx.cronograma!.sessoes[0],'em_andamento',{data_original:'2026-10-26'})];
  const value=avaliar('rotina',{energia:'baixa'},ctx).sugestoes.find(s=>s.id==='hoje-leve')!;
  if(value.acao.tipo==='encurtar_hoje')assert.ok(value.acao.sessoes.every(s=>s.sessao_id!==uuid(2)));else assert.fail();
});
test('ocorrência pendente de semana anterior não impede encurtar uma sessão nova de hoje',()=>{
  const ctx=contexto();ctx.progresso=[progresso(ctx.cronograma!.sessoes[0],'pendente',{data_original:'2026-10-26'})];
  const value=avaliar('rotina',{energia:'baixa'},ctx).sugestoes.find(s=>s.id==='hoje-leve')!;
  if(value.acao.tipo==='encurtar_hoje')assert.equal(value.acao.sessoes.length,2);else assert.fail();
});
test('horários passados, pausas, atividades fixas e blocos de 25 minutos não são encurtados',()=>{
  const ctx=contexto();ctx.agoraMinutos=8*60;ctx.cronograma!.sessoes=[s(2),s(3,1,'09:05','09:30'),s(4,1,'09:45','10:45','Escola','atividade_fixa'),s(5,1,'11:00','11:30','Pausa','pausa')];
  assert.ok(!avaliar('rotina',{energia:'baixa'},ctx).sugestoes.some(s=>s.id==='hoje-leve'));
});
test('dia de descanso não recebe propostas de estudo ou alteração de foco',()=>{
  const ctx=contexto();ctx.hoje='2026-11-07';ctx.semana=inicioSemana(ctx.hoje);
  for(const tipo of ['rotina','diario'] as const){const value=avaliar(tipo,{energia:'baixa',dificuldade:'cansaco',melhorar:'leve'},ctx);assert.equal(value.sugestoes.length,0);assert.match(value.resumo,/descansar/);}
});
test('todas as sessões concluídas encerram o dia sem novas cobranças',()=>{
  const ctx=contexto();ctx.progresso=ctx.cronograma!.sessoes.filter(s=>s.dia_semana===1).map(s=>progresso(s,'concluido'));
  const value=avaliar('rotina',{energia:'baixa'},ctx);assert.equal(value.sugestoes.length,0);assert.match(value.resumo,/concluídas/);
});
test('reagendamento que chega hoje impede classificar incorretamente o dia como descanso',()=>{
  const ctx=contexto();ctx.hoje='2026-11-07';ctx.semana=inicioSemana(ctx.hoje);
  ctx.progresso=[progresso(ctx.cronograma!.sessoes[0],'reagendado',{data_agendada:ctx.hoje,horario_inicio:'08:00',horario_fim:'08:50'})];
  const value=avaliar('rotina',{energia:'baixa'},ctx);assert.ok(value.sugestoes.some(s=>s.id==='pomodoro'));assert.doesNotMatch(value.resumo,/reserva este dia para descansar/);
});
test('querer manter a organização não propõe mudanças silenciosas',()=>{
  for(const tipo of ['diario','semanal'] as const){const value=avaliar(tipo,{melhorar:'manter',mudar:'manter',dificuldade:'cansaco',obstaculo:'cansaco'});assert.equal(value.sugestoes.length,0);assert.match(value.resumo,/manter sua organização/);}
});
test('reforço usa matéria real, dia selecionado futuro e intervalo válido',()=>{
  const value=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'}),sugestao=value.sugestoes.find(s=>s.id==='reforco')!;
  assert.ok(sugestao);assert.equal(sugestao.acao.tipo,'adicionar_revisao');if(sugestao.acao.tipo==='adicionar_revisao'){
    assert.equal(sugestao.acao.materia,'Física');assert.equal(sugestao.acao.dia_semana,2);assert.equal(sugestao.acao.horario_inicio,'09:05');assert.equal(sugestao.acao.horario_fim,'09:30');
  }
  assert.match(sugestao.descricao,/cronograma semanal/);assert.match(sugestao.descricao,/Terça-feira/);
});
test('uma revisão já existente não é duplicada',()=>{
  const ctx=contexto();ctx.cronograma!.sessoes[2].tipo='revisao';
  const value=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx);assert.ok(!value.sugestoes.some(s=>s.id==='reforco'));assert.match(value.resumo,/já está prevista/);
});
test('revisão não ocupa um horário já usado por estudo reagendado para aquela data',()=>{
  const ctx=contexto();
  ctx.progresso=[progresso(ctx.cronograma!.sessoes[1],'reagendado',{data_agendada:'2026-11-03',horario_inicio:'09:00',horario_fim:'09:50'})];
  const value=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx),acao=value.sugestoes.find(s=>s.id==='reforco')!.acao;
  assert.equal(acao.tipo,'adicionar_revisao');if(acao.tipo==='adicionar_revisao'){assert.equal(acao.dia_semana,2);assert.equal(acao.horario_inicio,'10:05');assert.equal(acao.horario_fim,'10:30');}
});
test('reagendamentos futuros que ocupam o período inteiro impedem nova revisão nesse dia',()=>{
  const ctx=contexto();ctx.progresso=[progresso(ctx.cronograma!.sessoes[1],'reagendado',{data_agendada:'2026-11-03',horario_inicio:'08:50',horario_fim:'12:00'})];
  assert.ok(!avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx).sugestoes.some(s=>s.id==='reforco'));
});
test('reagendamento de outra data não impede um horário livre na primeira ocorrência da revisão',()=>{
  const ctx=contexto();ctx.progresso=[progresso(ctx.cronograma!.sessoes[1],'reagendado',{data_agendada:'2026-11-10',horario_inicio:'09:00',horario_fim:'09:50'})];
  const acao=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx).sugestoes.find(s=>s.id==='reforco')!.acao;
  assert.equal(acao.tipo,'adicionar_revisao');if(acao.tipo==='adicionar_revisao')assert.equal(acao.horario_inicio,'09:05');
});
test('sem espaço no período preferido ou com apenas o dia atual disponível não cria reforço',()=>{
  for(const modo of ['sem-espaco','so-hoje']){
    const ctx=contexto();if(modo==='so-hoje')ctx.cronograma!.dias_disponiveis=[1];else ctx.cronograma!.sessoes.push(s(7,2,'07:00','12:00','Escola','atividade_fixa'));
    const value=avaliar('semanal',{atencao:'materia:Redação',mudar:'reforco'},ctx);assert.ok(!value.sugestoes.some(s=>s.id==='reforco'));
  }
});
test('matéria removida entre resposta e recálculo não é inventada nem causa erro',()=>{
  const ctx=contexto();ctx.cronograma!.sessoes=ctx.cronograma!.sessoes.filter(s=>s.materia!=='Física');
  const value=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx);assert.ok(!value.sugestoes.some(s=>s.id==='reforco'));assert.match(value.resumo,/não está mais no cronograma/);
});
test('sem cronograma não inventa matérias, dias ou revisões',()=>{
  const ctx=contexto();ctx.cronograma=null;const perguntas=obterPerguntas('semanal',ctx);assert.ok(perguntas.every(p=>p.opcoes.every(o=>!o.id.startsWith('materia:'))));
  const value=avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx);assert.equal(value.sugestoes.length,0);assert.match(value.resumo,/não tem um cronograma/);
});
test('limite de 2000 sessões impede acrescentar outra revisão',()=>{
  const ctx=contexto();ctx.cronograma!.sessoes=Array.from({length:2000},(_,i)=>s(100+i));
  assert.ok(!avaliar('semanal',{atencao:'materia:Física',mudar:'reforco'},ctx).sugestoes.some(s=>s.id==='reforco'));
});
for(const campo of ['id','updated_at','horario_acordar','horario_dormir','dias_disponiveis','periodo_preferido','tempo_max_sem_pausa'] as const){
  test(`cronograma malformado em ${campo} não produz mudanças de agenda`,()=>{
    const ctx=contexto();Object.assign(ctx.cronograma!,{[campo]:null});const value=avaliar('rotina',{energia:'baixa'},ctx);
    assert.ok(value.sugestoes.every(s=>s.acao.tipo==='pomodoro'));
  });
}
test('avaliação é determinística, não modifica contexto e não afirma que já aplicou ajustes',()=>{
  const ctx=contexto(),antes=JSON.stringify(ctx),r={...respostas('rotina',ctx),energia:'baixa'};
  assert.deepEqual(avaliarAcompanhamento('rotina',r,ctx),avaliarAcompanhamento('rotina',r,ctx));assert.equal(JSON.stringify(ctx),antes);
  for(const sugestao of avaliarAcompanhamento('rotina',r,ctx).sugestoes){assert.match(sugestao.descricao,/Se aceitar/);assert.doesNotMatch(sugestao.descricao,/já ajust|já alter/);}
});

for (const tipo of ['rotina', 'diario', 'semanal'] as const) {
  test(`${tipo}: quatro versões completas sem repetir perguntas na sequência`, () => {
    const datas = tipo === 'semanal'
      ? ['2026-10-31', '2026-11-07', '2026-11-14', '2026-11-21']
      : ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];
    const versoes = datas.map(hoje => obterPerguntas(tipo, { ...contexto(), hoje, semana: janelaAcompanhamento(hoje).semana }));
    for (const pergunta of versoes[0]) {
      assert.equal(new Set(versoes.map(versao => versao.find(p => p.id === pergunta.id)!.texto)).size, 4, pergunta.id);
    }
    for (const versao of versoes) {
      assert.deepEqual(versao.map(p => [p.id, p.opcoes.map(o => o.id)]), versoes[0].map(p => [p.id, p.opcoes.map(o => o.id)]));
      for (const pergunta of versao) for (const opcao of pergunta.opcoes) {
        assert.doesNotMatch(opcao.texto, /^outr[oa]s?$/i);
        assert.ok(opcao.texto.length > 0);
      }
    }
  });

  test(`${tipo}: as versões são estáveis ao recarregar e não modificam o contexto`, () => {
    const ctx = contexto(), antes = JSON.stringify(ctx);
    assert.deepEqual(obterPerguntas(tipo, ctx), obterPerguntas(tipo, ctx));
    assert.equal(JSON.stringify(ctx), antes);
  });

  test(`${tipo}: opções em todas as quatro versões continuam fechadas e válidas`, () => {
    const datas = tipo === 'semanal'
      ? ['2026-10-31', '2026-11-07', '2026-11-14', '2026-11-21']
      : ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'];
    for (const hoje of datas) {
      const ctx = { ...contexto(), hoje, semana: janelaAcompanhamento(hoje).semana };
      for (const pergunta of obterPerguntas(tipo, ctx)) for (const opcao of pergunta.opcoes) {
        assert.equal(validarRespostas(tipo, { ...respostas(tipo, ctx), [pergunta.id]: opcao.id }, ctx), true);
        assert.equal(validarRespostas(tipo, { ...respostas(tipo, ctx), [pergunta.id]: 'Texto livre fora das opções' }, ctx), false);
      }
    }
  });
}

test('os textos variam e os IDs semânticos preservam respostas ao passar de um dia para outro', () => {
  const segunda = contexto(), terca = { ...contexto(), hoje: '2026-11-03' };
  const r = { ...respostas('diario', segunda), melhorar: 'pausas', foco: 'baixo' };
  assert.equal(validarRespostas('diario', r, segunda), true);
  assert.equal(validarRespostas('diario', r, terca), true);
  const primeira = avaliarAcompanhamento('diario', r, segunda).sugestoes.find(s => s.id === 'pomodoro');
  const proxima = avaliarAcompanhamento('diario', r, terca).sugestoes.find(s => s.id === 'pomodoro');
  assert.deepEqual(primeira, proxima);
});

for (const hoje of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-16', '2026-11-23']) {
  test(`recuperação em ${hoje}: perguntas e opções descrevem a semana passada`, () => {
    const ctx = { ...contexto(), hoje, semana: janelaAcompanhamento(hoje).semana };
    const perguntas = obterPerguntas('semanal', ctx);
    for (const pergunta of perguntas) {
      assert.doesNotMatch(pergunta.texto, /nesta semana|até agora|esta semana de estudos/);
      if(new Date(`${hoje}T12:00:00Z`).getUTCDay()!==1)assert.doesNotMatch(pergunta.texto,/terminou ontem/);
    }
    for (const id of ['cronograma', 'rendeu']) {
      const opcao = perguntas.find(p => p.id === id)!.opcoes.find(o => o.id === (id === 'cronograma' ? 'descanso' : 'nao_estudei'))!;
      assert.match(opcao.texto, /naquela semana|semana passada|semana anterior|semana que terminou/i);
      assert.doesNotMatch(opcao.texto, /ainda não estudei|esta semana|nesta semana/i);
    }
    assert.match(avaliar('semanal', { mudar: 'manter' }, ctx).resumo, /semana passada/);
    assert.match(avaliar('semanal', { mudar: 'manter' }, ctx).resumo, /Nenhuma mudança foi proposta/);
    assert.match(avaliar('semanal', { mudar: 'foco' }, ctx).resumo, /semana passada/);
    if(new Date(`${hoje}T12:00:00Z`).getUTCDay()!==1)assert.doesNotMatch(avaliar('semanal', { mudar: 'foco' }, ctx).resumo,/terminou ontem/);
    assert.equal(validarRespostas('semanal', respostas('semanal', ctx), ctx), true);
  });
}

test('sábado e domingo mantêm a mesma versão, segunda retoma o período com nova formulação', () => {
  const obter = (hoje: string) => obterPerguntas('semanal', { ...contexto(), hoje, semana: janelaAcompanhamento(hoje).semana });
  assert.deepEqual(obter('2026-10-31'), obter('2026-11-01'));
  assert.notDeepEqual(obter('2026-11-01'), obter('2026-11-02'));
  assert.deepEqual(obter('2026-11-01').map(p => [p.id, p.opcoes.map(o => o.id)]), obter('2026-11-02').map(p => [p.id, p.opcoes.map(o => o.id)]));
});

test('os lembretes de segunda até sexta conservam as mesmas perguntas fechadas para a mesma semana', () => {
  const obter=(hoje:string)=>obterPerguntas('semanal',{...contexto(),hoje,semana:janelaAcompanhamento(hoje).semana});
  const segunda=obter('2026-11-02');
  for(const hoje of ['2026-11-03','2026-11-04','2026-11-05','2026-11-06']){
    assert.deepEqual(obter(hoje).map(p=>[p.id,p.opcoes.map(o=>o.id)]),segunda.map(p=>[p.id,p.opcoes.map(o=>o.id)]));
    assert.equal(validarRespostas('semanal',respostas('semanal',{...contexto(),hoje:'2026-11-02'}),{...contexto(),hoje,semana:janelaAcompanhamento(hoje).semana}),true);
  }
});
