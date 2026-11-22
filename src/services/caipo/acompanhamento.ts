import type {
  AcaoAcompanhamento, ContextoAcompanhamento, PerguntaAcompanhamento,
  RespostasAcompanhamento, SugestaoAcompanhamento, TipoAcompanhamento,
} from '@/types/acompanhamento-caipo';
import { dataValida, montarCronogramaDia } from '@/lib/cronograma-acompanhamento';
import { DIAS_SEMANA } from '@/lib/cronograma-dia';
import { normalizarConfig } from '@/lib/pomodoro-config';
import { variarPerguntas, resumoPeriodoSemanal } from './acompanhamento-perguntas';

export { inicioSemana } from '@/lib/caipo-acompanhamento-periodos';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hora=(value:unknown):value is string=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minutos=(value:string)=>Number(value.slice(0,2))*60+Number(value.slice(3));
const horario=(value:number)=>`${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
const diaSemana=(value:string)=>new Date(`${value}T12:00:00Z`).getUTCDay();
const opcoes=(values:readonly (readonly [string,string])[])=>values.map(([id,texto])=>({id,texto}));
const pergunta=(id:string,texto:string,values:readonly (readonly [string,string])[]):PerguntaAcompanhamento=>({id,texto,opcoes:opcoes(values)});

function materias(contexto:ContextoAcompanhamento):string[]{
  const todas=contexto.cronograma?.sessoes??[];
  return [...new Set(todas.filter(s=>(s.tipo==null||s.tipo==='estudo'||s.tipo==='revisao')
    &&typeof s.materia==='string'&&s.materia.trim().length>0&&s.materia.trim().length<=50)
    .map(s=>s.materia.trim()))].slice(0,80);
}

function perguntasBase(tipo:TipoAcompanhamento,contexto:ContextoAcompanhamento):PerguntaAcompanhamento[]{
  if(tipo==='rotina')return [
    pergunta('humor','Como você está se sentindo hoje?',[['bem','Estou bem'],['regular','Estou mais ou menos'],['mal','Hoje está difícil']]),
    pergunta('energia','Como está sua energia para os estudos?',[['alta','Tenho energia para seguir meu plano'],['media','Consigo estudar, respeitando minhas pausas'],['baixa','Preciso de um ritmo mais leve']]),
    pergunta('obstaculo','O que mais merece atenção na sua rotina hoje?',[['nenhum','Posso seguir como planejei'],['cansaco','Estou cansado(a)'],['ruido','Há ruídos e interrupções'],['celular','O celular está me distraindo'],['tempo','Tenho pouco tempo disponível'],['conteudo','Preciso entender melhor uma matéria']]),
  ];
  if(tipo==='diario')return [
    pergunta('foco','Como foi seu foco nos estudos de hoje?',[['bom','Consegui manter o foco'],['regular','Meu foco oscilou'],['baixo','Tive dificuldade para me concentrar'],['descanso','Hoje foi um dia sem estudos']]),
    pergunta('dificuldade','Qual foi a principal dificuldade de hoje?',[['nenhuma','Não tive uma dificuldade importante'],['cansaco','Cansaço'],['concentracao','Falta de concentração'],['conteudo','Dificuldade com o conteúdo'],['interrupcoes','Ruídos e interrupções'],['tempo','Falta de tempo']]),
    pergunta('ponto_positivo','Qual ponto positivo você destaca?',[['blocos','Cumpri os blocos que planejei'],['metodo','O método de estudo me ajudou'],['motivacao','Consegui começar e manter o esforço'],['aprendizado','Entendi um conteúdo novo'],['pausa','Respeitei minhas pausas ou meu descanso'],['nenhum','Ainda não identifiquei um ponto positivo']]),
    pergunta('melhorar','O que você prefere ajustar para os próximos estudos?',[['manter','Quero manter a organização atual'],['pausas','Quero pausas mais restauradoras'],['foco','Quero blocos de foco mais curtos'],['metodo','Quero tentar uma estratégia de revisão'],['revisao','Preciso reforçar conteúdos'],['leve','Quero aliviar o restante dos estudos de hoje']]),
    pergunta('resumo_dia','Como você resumiria seu dia?',[['produtivo','Produtivo'],['regular','Tive avanços, mas também dificuldades'],['cansativo','Cansativo'],['distraido','Com muitas distrações'],['dificil','O conteúdo foi difícil'],['descanso','Foi um dia para descansar']]),
  ];
  if(tipo==='semanal'){
    const disciplinas=materias(contexto).map(nome=>[`materia:${nome}`,nome] as const);
    return [
      pergunta('avaliacao','De 0 a 10, como você avalia sua semana de estudos até agora?',Array.from({length:11},(_,i)=>[String(i),String(i)] as const)),
      pergunta('cronograma','Até agora, como foi seguir seu cronograma?',[['completo','Consegui acompanhar o que planejei'],['parcial','Consegui acompanhar uma parte'],['pouco','Consegui seguir poucos blocos'],['descanso','Esta semana ainda não teve estudos']]),
      pergunta('rendeu','Em qual matéria você percebeu mais avanço?',[...disciplinas,['nenhuma','Não identifiquei uma matéria específica'],['nao_estudei','Ainda não estudei nesta semana']]),
      pergunta('atencao','Qual matéria precisa de mais atenção nos próximos estudos?',[...disciplinas,['equilibradas','As matérias estão equilibradas'],['nao_sei','Ainda preciso observar meu rendimento']]),
      pergunta('obstaculo','O que mais atrapalhou seus estudos nesta semana?',[['nenhum','Não houve um obstáculo importante'],['tempo','Falta de tempo'],['cansaco','Cansaço'],['procrastinacao','Demorei para começar'],['conteudo','Dificuldade com os conteúdos'],['distracoes','Ruídos, celular ou interrupções'],['preocupacoes','Preocupações tiraram minha atenção']]),
      pergunta('conquista','Qual conquista você destaca nesta semana?',[['constancia','Consegui manter uma rotina'],['compreensao','Compreendi melhor um conteúdo'],['exercicios','Resolvi exercícios que antes eram difíceis'],['retomada','Retomei os estudos depois de uma pausa'],['descanso','Respeitei meus limites e meu descanso'],['ainda_nao','Ainda estou construindo meus avanços']]),
      pergunta('mudar','Que mudança você gostaria de experimentar?',[['reforco','Adicionar uma revisão da matéria que precisa de atenção'],['leve','Usar um ritmo mais leve'],['foco','Usar blocos de foco mais curtos'],['pausas','Melhorar minhas pausas'],['manter','Manter minha organização atual']]),
    ];
  }
  throw new Error('Questionário inválido.');
}

export function obterPerguntas(tipo:TipoAcompanhamento,contexto:ContextoAcompanhamento):PerguntaAcompanhamento[]{
  return variarPerguntas(tipo,contexto,perguntasBase(tipo,contexto));
}

export function validarRespostas(tipo:TipoAcompanhamento,respostas:unknown,contexto:ContextoAcompanhamento):respostas is RespostasAcompanhamento{
  if(!respostas||typeof respostas!=='object'||Object.getPrototypeOf(respostas)!==Object.prototype)return false;
  let perguntas:PerguntaAcompanhamento[];
  try{perguntas=obterPerguntas(tipo,contexto);}catch{return false;}
  const values=respostas as Record<string,unknown>;
  return Object.keys(values).length===perguntas.length&&perguntas.every(p=>Object.hasOwn(values,p.id)
    &&typeof values[p.id]==='string'&&p.opcoes.some(o=>o.id===values[p.id]));
}

function planoValido(contexto:ContextoAcompanhamento){
  const plano=contexto.cronograma;
  if(!plano||!UUID.test(plano.id)||!Array.isArray(plano.sessoes)||plano.sessoes.length>2000)return null;
  const updated:unknown=plano.updated_at;
  const atualizado=typeof updated==='string'?updated:updated instanceof Date&&Number.isFinite(updated.getTime())?updated.toISOString():null;
  if(!atualizado||!Number.isFinite(Date.parse(atualizado)))return null;
  if(!Array.isArray(plano.dias_disponiveis)||!plano.dias_disponiveis.length||plano.dias_disponiveis.some(d=>!Number.isInteger(d)||d<0||d>6)
    ||new Set(plano.dias_disponiveis).size!==plano.dias_disponiveis.length)return null;
  if(!hora(plano.horario_acordar)||!hora(plano.horario_dormir)||plano.horario_dormir<=plano.horario_acordar)return null;
  if(!['manha','tarde','noite'].includes(plano.periodo_preferido??'')||!Number.isInteger(plano.tempo_max_sem_pausa)||Number(plano.tempo_max_sem_pausa)<25||Number(plano.tempo_max_sem_pausa)>90)return null;
  if(plano.sessoes.some(s=>!UUID.test(s.id)||s.cronograma_id!==plano.id||!Number.isInteger(s.dia_semana)||s.dia_semana<0||s.dia_semana>6
    ||!hora(s.horario_inicio)||!hora(s.horario_fim)||s.horario_fim<=s.horario_inicio||typeof s.materia!=='string'||!s.materia.trim()
    ||s.materia.trim().length>50||!['estudo','revisao','pausa','atividade_fixa'].includes(s.tipo??'estudo')))return null;
  return {plano,atualizado};
}

function encurtarHoje(contexto:ContextoAcompanhamento):AcaoAcompanhamento|null{
  const valido=planoValido(contexto);if(!valido)return null;
  const {plano,atualizado}=valido;
  const sessoes=plano.sessoes.filter(s=>(s.tipo==null||s.tipo==='estudo'||s.tipo==='revisao')&&s.dia_semana===diaSemana(contexto.hoje)
    &&minutos(s.horario_inicio)>contexto.agoraMinutos&&minutos(s.horario_fim)-minutos(s.horario_inicio)>25
    &&!contexto.progresso.some(p=>p.sessao_id===s.id&&(p.data_original===contexto.hoje||p.data_agendada===contexto.hoje||p.status==='em_andamento')))
    .map(s=>({sessao_id:s.id,horario_inicio:s.horario_inicio,horario_fim:s.horario_fim,novo_fim:horario(minutos(s.horario_inicio)+25)}));
  return sessoes.length?{tipo:'encurtar_hoje',cronograma_id:plano.id,cronograma_atualizado_em:atualizado,data:contexto.hoje,sessoes}:null;
}

function adicionarRevisao(contexto:ContextoAcompanhamento,materia:string):AcaoAcompanhamento|null{
  const valido=planoValido(contexto);if(!valido)return null;
  const {plano,atualizado}=valido;
  if(plano.sessoes.length>=2000||!materias(contexto).includes(materia)||plano.sessoes.some(s=>s.tipo==='revisao'&&s.materia.trim()===materia))return null;
  const acordar=minutos(plano.horario_acordar!),dormir=minutos(plano.horario_dormir!);
  const janela=plano.periodo_preferido==='manha'?[acordar+30,Math.min(720,dormir-60)]
    :plano.periodo_preferido==='tarde'?[Math.max(720,acordar+30),Math.min(1080,dormir-60)]:[Math.max(1080,acordar+30),dormir-60];
  const intervalo=plano.intervalo_entre_sessoes===5?5:15;
  for(let deslocamento=1;deslocamento<=6;deslocamento++){
    const dia=(diaSemana(contexto.hoje)+deslocamento)%7;
    if(!plano.dias_disponiveis!.includes(dia))continue;
    const dataDestino=new Date(`${contexto.hoje}T12:00:00Z`);
    dataDestino.setUTCDate(dataDestino.getUTCDate()+deslocamento);
    const destino=dataDestino.toISOString().slice(0,10);
    const ocupados=plano.sessoes.filter(s=>s.dia_semana===dia).map(s=>{
      const margem=s.tipo==='atividade_fixa'?15:s.tipo==='pausa'?0:intervalo;
      return {inicio:minutos(s.horario_inicio)-margem,fim:minutos(s.horario_fim)+margem};
    });
    for(const progresso of contexto.progresso){
      if(progresso.data_agendada!==destino||!hora(progresso.horario_inicio)||!hora(progresso.horario_fim)||progresso.horario_fim<=progresso.horario_inicio)continue;
      const sessao=plano.sessoes.find(s=>s.id===progresso.sessao_id);
      if(!sessao)continue;
      const margem=sessao.tipo==='atividade_fixa'?15:sessao.tipo==='pausa'?0:intervalo;
      ocupados.push({inicio:minutos(progresso.horario_inicio)-margem,fim:minutos(progresso.horario_fim)+margem});
    }
    ocupados.sort((a,b)=>a.inicio-b.inicio||a.fim-b.fim);
    let inicio=janela[0];
    for(const bloco of ocupados){
      if(bloco.fim<=inicio)continue;
      if(bloco.inicio-inicio>=25)break;
      inicio=Math.max(inicio,bloco.fim);
    }
    if(inicio+25>janela[1])continue;
    return {tipo:'adicionar_revisao',cronograma_id:plano.id,cronograma_atualizado_em:atualizado,materia,dia_semana:dia,horario_inicio:horario(inicio),horario_fim:horario(inicio+25)};
  }
  return null;
}

/** Suggestions describe proposals only. Persistence and consent belong to the server. */
export function avaliarAcompanhamento(tipo:TipoAcompanhamento,respostas:RespostasAcompanhamento,contexto:ContextoAcompanhamento):{resumo:string;sugestoes:SugestaoAcompanhamento[]}{
  if(!dataValida(contexto.hoje)||!dataValida(contexto.semana)||!Number.isInteger(contexto.agoraMinutos)||contexto.agoraMinutos<0||contexto.agoraMinutos>1439)throw new Error('Contexto de acompanhamento inválido.');
  if(!['rotina','diario','semanal'].includes(tipo))throw new Error('Questionário inválido.');
  const r=respostas??{};
  const valido=planoValido(contexto);
  const dia=valido?montarCronogramaDia(valido.plano,contexto.progresso,contexto.hoje).itens.filter(i=>i.disponivel):[];
  const descanso=!!valido&&!dia.length;
  const encerrado=dia.length>0&&dia.every(i=>i.status==='concluido');
  const sugestoes:SugestaoAcompanhamento[]=[];
  const manter=tipo==='diario'&&r.melhorar==='manter'||tipo==='semanal'&&r.mudar==='manter';
  if(tipo!=='semanal'&&(descanso||encerrado||tipo==='diario'&&(r.foco==='descanso'||r.resumo_dia==='descanso'))){
    return {resumo:descanso?'Seu cronograma reserva este dia para descansar. Respeite essa pausa; não é preciso acrescentar tarefas para compensar.'
      :encerrado?'As sessões de hoje aparecem concluídas. Você pode encerrar os estudos, reconhecer seu esforço e descansar.'
      :'Você indicou que hoje foi um dia sem estudos. Uma pausa também faz parte da rotina; retome pelo próximo dia planejado.',sugestoes};
  }
  if(manter)return {resumo:(tipo==='semanal'?`${resumoPeriodoSemanal(contexto.hoje)} `:'')+'Você prefere manter sua organização atual. Continue observando o que ajuda seu foco e respeite os descansos previstos. Nenhuma mudança foi proposta.',sugestoes};
  const cansaco=tipo==='rotina'&&(r.energia==='baixa'||r.obstaculo==='cansaco')
    ||tipo==='diario'&&(r.dificuldade==='cansaco'||r.resumo_dia==='cansativo'||r.melhorar==='leve')
    ||tipo==='semanal'&&(r.obstaculo==='cansaco'||r.mudar==='leve');
  const distracoes=tipo==='rotina'&&['ruido','celular'].includes(r.obstaculo)
    ||tipo==='diario'&&(r.foco==='baixo'||['concentracao','interrupcoes'].includes(r.dificuldade)||r.melhorar==='foco')
    ||tipo==='semanal'&&(['distracoes','procrastinacao','preocupacoes'].includes(r.obstaculo)||r.mudar==='foco');
  const pausas=tipo==='diario'&&r.melhorar==='pausas'||tipo==='semanal'&&r.mudar==='pausas';
  if(cansaco||distracoes||pausas){
    const antes=normalizarConfig(contexto.pomodoro),depois={...antes};
    if(cansaco||distracoes)depois.tempo_foco=Math.min(antes.tempo_foco,cansaco?15:20);
    if(cansaco||pausas){depois.tempo_pausa_curta=Math.max(antes.tempo_pausa_curta,10);depois.tempo_pausa_longa=Math.max(antes.tempo_pausa_longa,20);}
    if(Object.keys(antes).some(campo=>antes[campo as keyof typeof antes]!==depois[campo as keyof typeof depois])){
      const alteracoes=[antes.tempo_foco!==depois.tempo_foco?`foco de ${antes.tempo_foco} para ${depois.tempo_foco} minutos`:null,
        antes.tempo_pausa_curta!==depois.tempo_pausa_curta?`pausa curta de ${antes.tempo_pausa_curta} para ${depois.tempo_pausa_curta} minutos`:null,
        antes.tempo_pausa_longa!==depois.tempo_pausa_longa?`pausa longa de ${antes.tempo_pausa_longa} para ${depois.tempo_pausa_longa} minutos`:null].filter(Boolean).join('; ');
      sugestoes.push({id:'pomodoro',titulo:cansaco?'Um ritmo mais leve no Pomodoro':pausas?'Pausas mais restauradoras':'Blocos menores para retomar o foco',
        motivo:cansaco?'Você indicou cansaço ou necessidade de um ritmo mais leve.':pausas?'Você pediu mais espaço para recuperar a atenção entre os blocos.':'Você relatou distrações ou dificuldade para manter a concentração.',
        descricao:`Se aceitar, suas próximas sessões livres do Pomodoro usarão: ${alteracoes}. A sessão já em andamento não muda. Estudos vinculados ao cronograma continuam usando o horário da sessão.`,acao:{tipo:'pomodoro',antes,depois}});
    }
  }
  if(cansaco&&tipo!=='semanal'){
    const acao=encurtarHoje(contexto);
    if(acao?.tipo==='encurtar_hoje'){
      const horarios=acao.sessoes.map(s=>`${s.horario_inicio}–${s.horario_fim} passa para ${s.horario_inicio}–${s.novo_fim}`).join('; ');
      sugestoes.push({id:'hoje-leve',titulo:'Aliviar os blocos restantes de hoje',motivo:'Você pediu um ritmo mais leve e ainda tem blocos futuros que não foram iniciados.',
        descricao:`Se aceitar, ${acao.sessoes.length===1?'este bloco terá':'estes blocos terão'} 25 minutos apenas hoje: ${horarios}. Os horários de início e os descansos ficam preservados; a semana modelo não muda.`,acao});
    }
  }
  const selecionada=typeof r.atencao==='string'&&r.atencao.startsWith('materia:')?r.atencao.slice(8):null;
  if(tipo==='semanal'&&r.mudar==='reforco'&&selecionada){
    const acao=adicionarRevisao(contexto,selecionada);
    if(acao?.tipo==='adicionar_revisao')sugestoes.push({id:'reforco',titulo:`Revisar ${selecionada}`,motivo:`Você escolheu ${selecionada} como a matéria que precisa de mais atenção e pediu uma revisão.`,
      descricao:`Se aceitar, uma revisão de ${selecionada} será adicionada ao cronograma semanal: ${DIAS_SEMANA[acao.dia_semana]}, das ${acao.horario_inicio} às ${acao.horario_fim} (25 minutos). Esse dia já está selecionado para estudar; compromissos e pausas ficam respeitados.`,acao});
  }
  let resumo=tipo==='rotina'?(r.humor==='mal'?'Hoje parece mais difícil para você. Vá no seu ritmo e escolha um próximo passo que caiba no seu dia.':'Vamos considerar sua energia e o que pode atrapalhar sua rotina antes de começar.')
    :tipo==='diario'?'Seu relato ajuda a separar o que funcionou do que precisa de ajuste. Não é preciso transformar um dia difícil em uma cobrança extra.'
    :resumoPeriodoSemanal(contexto.hoje);
  if(tipo==='rotina'&&r.obstaculo==='ruido'||tipo==='diario'&&r.dificuldade==='interrupcoes'||tipo==='semanal'&&r.obstaculo==='distracoes')resumo+=' Se puder, escolha um local com menos interrupções; quando o ambiente não depende de você, use uma tarefa menor e bem definida.';
  if(tipo==='rotina'&&r.obstaculo==='celular')resumo+=' Experimente deixar o celular fora do alcance durante um bloco, mantendo o que for necessário para estudar.';
  if(tipo==='rotina'&&r.obstaculo==='tempo'||tipo==='diario'&&r.dificuldade==='tempo'||tipo==='semanal'&&r.obstaculo==='tempo')resumo+=' Escolha uma prioridade possível e reagende o que não couber pelo cronograma do dia, sem sobrepor compromissos.';
  if(tipo==='rotina'&&r.obstaculo==='conteudo'||tipo==='diario'&&(r.dificuldade==='conteudo'||['metodo','revisao'].includes(r.melhorar)))resumo+=' Retome um conceito de cada vez: tente explicá-lo com suas palavras e resolva um exercício curto antes de avançar.';
  if(tipo==='semanal'&&r.mudar==='reforco'){
    if(selecionada&&!materias(contexto).includes(selecionada))resumo+=' A matéria escolhida não está mais no cronograma atual; não vou adicionar uma revisão com uma disciplina desatualizada.';
    else if(!selecionada)resumo+=' Para direcionar uma revisão, escolha uma matéria específica que precise de atenção no próximo feedback.';
    else if(!sugestoes.some(s=>s.id==='reforco'))resumo+=' Não encontrei um espaço seguro para acrescentar essa revisão, ou ela já está prevista. Use a revisão existente ou ajuste sua disponibilidade pelo cronograma.';
  }
  if(descanso&&tipo==='semanal')resumo+=' Hoje é um dia de descanso no seu cronograma; as propostas se referem aos próximos estudos, sem criar tarefas para hoje.';
  if(!contexto.cronograma)resumo+=' Você ainda não tem um cronograma disponível. Crie um quando quiser organizar dias, matérias e pausas.';
  if(sugestoes.length)resumo+=' Confira as mudanças abaixo: elas só serão aplicadas se você aceitar.';
  else if(!manter)resumo+=' Nenhuma configuração ou horário foi alterado.';
  return {resumo,sugestoes};
}
