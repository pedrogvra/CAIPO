import type { ContextoAcompanhamento, PerguntaAcompanhamento, TipoAcompanhamento } from '@/types/acompanhamento-caipo';
import { inicioSemana, janelaAcompanhamento } from '@/lib/caipo-acompanhamento-periodos';

type Variacao = { texto: string; opcoes: Record<string, string> };
type Formulario = Record<string, Variacao>;

// Os IDs mantêm o significado das respostas em qualquer versão. Textos e exemplos
// mudam, mas a mesma escolha nunca passa a acionar uma recomendação diferente.
const ROTINA: Formulario[] = [
  {
    humor: { texto: 'Como você chega para os estudos de hoje?', opcoes: { bem: 'Estou me sentindo bem', regular: 'Estou num dia mais ou menos', mal: 'Hoje não estou bem' } },
    energia: { texto: 'Qual ritmo parece possível para você hoje?', opcoes: { alta: 'Tenho disposição para o plano completo', media: 'Consigo seguir com as pausas previstas', baixa: 'Preciso diminuir o ritmo' } },
    obstaculo: { texto: 'Antes de começar, o que pode dificultar seu dia de estudo?', opcoes: { nenhum: 'Nada importante; posso seguir o plano', cansaco: 'O cansaço já está pesando', ruido: 'O ambiente tem barulho ou interrupções', celular: 'Acabo me distraindo com o celular', tempo: 'Hoje tenho menos tempo', conteudo: 'Uma matéria precisa de mais explicação' } },
  },
  {
    humor: { texto: 'Pensando no seu momento de agora, como você está?', opcoes: { bem: 'Bem, pronto(a) para começar', regular: 'Nem tão bem, nem tão mal', mal: 'Estou passando por um dia difícil' } },
    energia: { texto: 'Quanto de disposição você tem para estudar hoje?', opcoes: { alta: 'O suficiente para manter meu planejamento', media: 'O suficiente, desde que eu respeite as pausas', baixa: 'Pouca; um plano mais leve ajudaria' } },
    obstaculo: { texto: 'O que seria mais útil levar em conta no seu planejamento de hoje?', opcoes: { nenhum: 'Minha rotina pode continuar como está', cansaco: 'Preciso lidar com o cansaço', ruido: 'Preciso contornar ruídos e interrupções', celular: 'Preciso afastar distrações do celular', tempo: 'Preciso priorizar porque tenho pouco tempo', conteudo: 'Preciso retomar um conteúdo difícil' } },
  },
  {
    humor: { texto: 'Antes de abrir os materiais, como está seu ânimo neste dia?', opcoes: { bem: 'Estou bem e com bom ânimo', regular: 'Meu ânimo está no meio-termo', mal: 'Não estou bem hoje' } },
    energia: { texto: 'Se você começasse um bloco agora, como seria seu ritmo?', opcoes: { alta: 'Seguiria o tempo que planejei', media: 'Seguiria, cuidando de cada pausa', baixa: 'Precisaria de um bloco mais leve' } },
    obstaculo: { texto: 'Qual situação de hoje pode pedir uma adaptação nos estudos?', opcoes: { nenhum: 'Nenhuma; o plano cabe no meu dia', cansaco: 'Já comecei o dia cansado(a)', ruido: 'Há barulho ou pessoas me interrompendo', celular: 'As notificações e o celular me puxam a atenção', tempo: 'Tenho uma janela curta para estudar', conteudo: 'Um assunto está difícil de acompanhar' } },
  },
];

const DIARIO: Formulario[] = [
  {
    foco: { texto: 'Durante os estudos de hoje, como ficou sua atenção?', opcoes: { bom: 'Permaneci atento(a) na maior parte do tempo', regular: 'Alternei entre foco e distração', baixo: 'Foi difícil manter a atenção', descanso: 'Não estudei hoje' } },
    dificuldade: { texto: 'O que mais tornou os estudos difíceis hoje?', opcoes: { nenhuma: 'Nada dificultou de forma importante', cansaco: 'Fiquei cansado(a)', concentracao: 'Não consegui me concentrar', conteudo: 'Não entendi bem o conteúdo', interrupcoes: 'Fui interrompido(a) ou havia muito barulho', tempo: 'O tempo disponível não foi suficiente' } },
    ponto_positivo: { texto: 'O que vale reconhecer no seu esforço de hoje?', opcoes: { blocos: 'Segui os blocos que tinha planejado', metodo: 'Encontrei uma forma de estudar que funcionou', motivacao: 'Dei o primeiro passo e continuei tentando', aprendizado: 'Aprendi algo que ainda não entendia', pausa: 'Respeitei o momento de pausar ou descansar', nenhum: 'Hoje ainda não consigo apontar algo' } },
    melhorar: { texto: 'Para o próximo estudo, qual ajuste faria mais sentido?', opcoes: { manter: 'Continuar com a organização atual', pausas: 'Descansar melhor entre os blocos', foco: 'Estudar em blocos de foco mais curtos', metodo: 'Experimentar uma forma de revisar', revisao: 'Reforçar o que ficou com dúvida', leve: 'Diminuir os blocos que ainda faltam hoje' } },
    resumo_dia: { texto: 'Qual descrição combina melhor com este dia?', opcoes: { produtivo: 'Avancei bem nos estudos', regular: 'Avancei um pouco, apesar das dificuldades', cansativo: 'Senti bastante cansaço', distraido: 'Tive muitas distrações', dificil: 'Encontrei conteúdos difíceis', descanso: 'Reservei o dia para descansar' } },
  },
  {
    foco: { texto: 'Ao olhar para os estudos de hoje, como você avalia sua concentração?', opcoes: { bom: 'Meu foco se manteve bem', regular: 'Meu foco veio e foi', baixo: 'Concentrar foi meu maior desafio', descanso: 'Hoje não tive estudos' } },
    dificuldade: { texto: 'Se pudesse facilitar uma parte do dia, qual seria?', opcoes: { nenhuma: 'Não houve um problema importante', cansaco: 'Ter mais energia para estudar', concentracao: 'Conseguir direcionar minha atenção', conteudo: 'Entender os assuntos estudados', interrupcoes: 'Ter menos barulho ou interrupções', tempo: 'Ter tempo suficiente para o plano' } },
    ponto_positivo: { texto: 'Qual pequena vitória você leva dos estudos de hoje?', opcoes: { blocos: 'Concluí o que havia separado em blocos', metodo: 'Meu jeito de estudar me ajudou', motivacao: 'Consegui me dedicar mesmo sem tanta vontade', aprendizado: 'Um conteúdo novo fez sentido', pausa: 'Cuidei dos meus limites e intervalos', nenhum: 'Ainda não reconheci uma vitória hoje' } },
    melhorar: { texto: 'O que você quer experimentar daqui para a frente?', opcoes: { manter: 'Manter tudo organizado como já está', pausas: 'Dar mais espaço às pausas', foco: 'Reduzir a duração dos blocos de foco', metodo: 'Mudar a estratégia de revisão', revisao: 'Revisitar os conteúdos que preciso reforçar', leve: 'Deixar o restante do dia mais leve' } },
    resumo_dia: { texto: 'Que sensação resume melhor seus estudos neste dia?', opcoes: { produtivo: 'Senti que rendeu', regular: 'Foi um dia de altos e baixos', cansativo: 'Terminei com cansaço', distraido: 'Distrações atrapalharam bastante', dificil: 'Os assuntos exigiram mais de mim', descanso: 'Foi um dia sem estudos, para descansar' } },
  },
  {
    foco: { texto: 'Se você repetisse um bloco de hoje, como descreveria sua atenção nele?', opcoes: { bom: 'Estive presente e atento(a)', regular: 'Me concentrei em alguns momentos', baixo: 'Me distraí com frequência', descanso: 'Não fiz blocos de estudo hoje' } },
    dificuldade: { texto: 'Qual parte mais consumiu seu esforço para conseguir estudar hoje?', opcoes: { nenhuma: 'Não tive uma dificuldade relevante', cansaco: 'Lidar com a falta de energia', concentracao: 'Trazer a atenção de volta ao estudo', conteudo: 'Compreender a matéria', interrupcoes: 'Contornar o barulho e as interrupções', tempo: 'Fazer o estudo caber no tempo disponível' } },
    ponto_positivo: { texto: 'Qual atitude ou resultado de hoje você gostaria de repetir?', opcoes: { blocos: 'Cumprir os blocos planejados', metodo: 'Usar o método que funcionou para mim', motivacao: 'Começar e continuar tentando', aprendizado: 'Entender algo novo', pausa: 'Respeitar meu tempo de descanso', nenhum: 'Ainda não sei o que destacar hoje' } },
    melhorar: { texto: 'Se pudesse mudar um detalhe do seu próximo estudo, qual escolheria?', opcoes: { manter: 'Não mudaria; manteria a organização', pausas: 'Faria pausas com mais tempo para recuperar', foco: 'Usaria períodos menores de concentração', metodo: 'Testaria outra maneira de revisar', revisao: 'Voltaria aos assuntos que precisam de reforço', leve: 'Aliviaria os blocos ainda previstos para hoje' } },
    resumo_dia: { texto: 'Qual retrato mais se aproxima do seu dia até aqui?', opcoes: { produtivo: 'Um dia de bom avanço', regular: 'Um dia com ganhos e dificuldades', cansativo: 'Um dia que exigiu muita energia', distraido: 'Um dia de atenção dividida', dificil: 'Um dia de assuntos desafiadores', descanso: 'Um dia dedicado ao descanso' } },
  },
];

const SEMANAL: Formulario[] = [
  {
    avaliacao: { texto: 'Que nota, de 0 a 10, representa seu rendimento nesta semana?', opcoes: {} },
    cronograma: { texto: 'Nesta semana, quanto do planejamento você conseguiu acompanhar?', opcoes: { completo: 'Acompanhei os blocos que planejei', parcial: 'Acompanhei parte dos blocos', pouco: 'Poucos blocos aconteceram como planejei', descanso: 'Esta semana foi sem estudos até aqui' } },
    rendeu: { texto: 'Qual matéria mostrou mais progresso ao longo desta semana?', opcoes: { nenhuma: 'Não percebi uma matéria em destaque', nao_estudei: 'Não estudei nesta semana até agora' } },
    atencao: { texto: 'Olhando para os próximos estudos, qual matéria você quer reforçar?', opcoes: { equilibradas: 'Não há uma matéria precisando de reforço', nao_sei: 'Preciso acompanhar melhor antes de escolher' } },
    obstaculo: { texto: 'Qual foi o maior obstáculo para sua rotina nesta semana?', opcoes: { nenhum: 'Minha rotina não teve um obstáculo importante', tempo: 'Tive pouco tempo disponível', cansaco: 'Fiquei sem energia', procrastinacao: 'Adiei o momento de começar', conteudo: 'Alguns conteúdos ficaram difíceis', distracoes: 'Barulho, celular ou interrupções', preocupacoes: 'Fiquei com a atenção nas preocupações' } },
    conquista: { texto: 'Que avanço desta semana você gostaria de reconhecer?', opcoes: { constancia: 'Consegui estudar com regularidade', compreensao: 'Entendi melhor um assunto', exercicios: 'Avancei em exercícios difíceis', retomada: 'Voltei a estudar depois de parar', descanso: 'Cuidei dos meus limites', ainda_nao: 'Ainda estou encontrando meus avanços' } },
    mudar: { texto: 'Qual experiência pode ajudar seu próximo planejamento?', opcoes: { reforco: 'Incluir uma revisão da matéria escolhida', leve: 'Reduzir o ritmo dos estudos', foco: 'Encurtar os blocos de foco', pausas: 'Reservar pausas melhores', manter: 'Seguir com a organização que já uso' } },
  },
  {
    avaliacao: { texto: 'De 0 a 10, qual nota você dá à sua semana de estudos?', opcoes: {} },
    cronograma: { texto: 'Como o cronograma se encaixou na sua rotina desta semana?', opcoes: { completo: 'Consegui seguir o planejamento', parcial: 'Deu para seguir uma parte', pouco: 'Consegui cumprir poucos blocos', descanso: 'Não houve estudos nesta semana até agora' } },
    rendeu: { texto: 'Em qual disciplina você notou a maior evolução nesta semana?', opcoes: { nenhuma: 'Nenhuma disciplina se destacou', nao_estudei: 'Ainda não tive estudos nesta semana' } },
    atencao: { texto: 'Qual disciplina merece uma revisão nos próximos dias?', opcoes: { equilibradas: 'Minhas disciplinas estão equilibradas', nao_sei: 'Ainda não tenho clareza para escolher' } },
    obstaculo: { texto: 'O que mais exigiu adaptações nos estudos desta semana?', opcoes: { nenhum: 'Nada exigiu uma adaptação importante', tempo: 'Faltou tempo para estudar', cansaco: 'O cansaço dificultou o plano', procrastinacao: 'Demorei para colocar o estudo em prática', conteudo: 'Tive dúvidas nos assuntos', distracoes: 'Tive distrações e interrupções', preocupacoes: 'Preocupações me desconcentraram' } },
    conquista: { texto: 'Ao rever esta semana, do que você pode se orgulhar?', opcoes: { constancia: 'Mantive o hábito de estudar', compreensao: 'Um assunto passou a fazer sentido', exercicios: 'Resolvi questões que me desafiavam', retomada: 'Recomecei minha rotina de estudos', descanso: 'Soube respeitar meu descanso', ainda_nao: 'Meus avanços ainda estão acontecendo' } },
    mudar: { texto: 'O que vale testar para tornar os próximos estudos mais viáveis?', opcoes: { reforco: 'Separar uma revisão para a matéria indicada', leve: 'Adotar um ritmo menos intenso', foco: 'Trabalhar com focos mais curtos', pausas: 'Melhorar os intervalos de descanso', manter: 'Continuar com meu planejamento atual' } },
  },
  {
    avaliacao: { texto: 'Considerando seus objetivos e limites, que nota de 0 a 10 resume esta semana?', opcoes: {} },
    cronograma: { texto: 'Ao comparar o plano com o que aconteceu nesta semana, qual situação combina mais?', opcoes: { completo: 'O que planejei aconteceu como esperado', parcial: 'Uma parte do planejamento aconteceu', pouco: 'Pouco do que planejei virou estudo', descanso: 'Não estudei nesta semana até o momento' } },
    rendeu: { texto: 'Se tivesse que escolher uma matéria como destaque desta semana, qual seria?', opcoes: { nenhuma: 'Não tenho uma matéria em destaque', nao_estudei: 'Esta semana ainda não teve estudos' } },
    atencao: { texto: 'Para qual matéria você reservaria um pouco mais de atenção no próximo planejamento?', opcoes: { equilibradas: 'Eu manteria o equilíbrio entre as matérias', nao_sei: 'Ainda não sei onde um reforço faria diferença' } },
    obstaculo: { texto: 'Qual situação mais abriu distância entre seu plano e os estudos desta semana?', opcoes: { nenhum: 'Não houve um obstáculo importante', tempo: 'Meu tempo disponível foi menor', cansaco: 'Minha energia ficou baixa', procrastinacao: 'Fui deixando o início para depois', conteudo: 'Os conteúdos trouxeram dificuldades', distracoes: 'Distrações ou interrupções ocuparam minha atenção', preocupacoes: 'Preocupações ficaram na minha cabeça' } },
    conquista: { texto: 'Que parte desta semana merece ser levada como um avanço?', opcoes: { constancia: 'Continuei estudando ao longo da semana', compreensao: 'Entendi um assunto que estava confuso', exercicios: 'Consegui resolver exercícios desafiadores', retomada: 'Voltei ao plano depois de uma pausa', descanso: 'Respeitei quando era hora de descansar', ainda_nao: 'Ainda não consigo apontar um avanço' } },
    mudar: { texto: 'Se escolher só um próximo passo para sua rotina, qual faz mais sentido?', opcoes: { reforco: 'Revisar a matéria que indiquei', leve: 'Experimentar uma rotina mais leve', foco: 'Diminuir o tempo de cada foco', pausas: 'Cuidar melhor das pausas', manter: 'Preservar a rotina que já organizei' } },
  },
];

// Os dias úteis continuam o mesmo período de sábado e domingo. O relato é
// retrospectivo; as sugestões, quando aceitas, cuidam dos próximos estudos.
const SEMANA_ANTERIOR: Record<string, readonly string[]> = {
  avaliacao: ['De 0 a 10, como você avalia a semana de estudos que terminou?', 'Que nota, de 0 a 10, representa seu rendimento na semana passada?', 'Pensando na semana anterior, qual nota de 0 a 10 você dá aos estudos?', 'Considerando os objetivos e limites da semana passada, que nota de 0 a 10 você daria?'],
  cronograma: ['Na semana passada, como foi seguir seu cronograma?', 'Quanto do planejamento você conseguiu acompanhar na semana anterior?', 'Como seu cronograma se encaixou na rotina da semana que terminou?', 'Ao comparar o plano com o que aconteceu na semana passada, qual situação combina mais?'],
  rendeu: ['Em qual matéria você percebeu mais avanço na semana passada?', 'Qual matéria teve mais progresso na semana anterior?', 'Qual disciplina mais evoluiu na semana que terminou?', 'Qual matéria você escolheria como destaque da semana passada?'],
  atencao: ['Com base na semana passada, qual matéria precisa de atenção nos próximos estudos?', 'Depois da semana anterior, qual matéria você quer reforçar agora?', 'Pensando no que viveu na semana passada, qual disciplina merece revisão?', 'Que matéria merece mais atenção agora, considerando a semana que terminou?'],
  obstaculo: ['O que mais atrapalhou seus estudos na semana passada?', 'Qual foi o maior obstáculo na semana anterior?', 'O que exigiu adaptações nos estudos da semana que terminou?', 'O que mais afastou os estudos do planejamento na semana passada?'],
  conquista: ['Qual conquista você destaca na semana passada?', 'Que avanço da semana anterior você gostaria de reconhecer?', 'Ao rever a semana que terminou, do que você pode se orgulhar?', 'Que parte da semana passada você quer reconhecer como um avanço?'],
  mudar: ['O que você quer experimentar agora, a partir do que viveu na semana passada?', 'Que mudança pode ajudar esta nova semana de estudos?', 'O que vale ajustar daqui para a frente, considerando a semana anterior?', 'Qual próximo passo faz sentido agora, depois dos estudos da semana passada?'],
};

const OPCOES_ANTERIORES: Record<string, Record<string, readonly string[]>> = {
  cronograma: { descanso: ['Não estudei naquela semana', 'A semana anterior foi sem estudos', 'Não houve estudos na semana que terminou', 'A semana passada não teve estudos'] },
  rendeu: { nao_estudei: ['Não estudei na semana passada', 'Naquela semana não tive estudos', 'Não houve estudos na semana anterior', 'Não cheguei a estudar naquela semana'] },
  atencao: { nao_sei: ['Não consegui identificar uma matéria naquela semana', 'Ainda não sei qual matéria precisa de reforço', 'A semana passada não me deu clareza para escolher', 'Ainda preciso observar melhor antes de decidir'] },
  conquista: { ainda_nao: ['Não identifiquei uma conquista naquela semana', 'Na semana passada não consegui reconhecer um avanço', 'Não consegui destacar uma conquista na semana anterior', 'Naquela semana ainda não reconheci um avanço'] },
};

function indiceVersao(data: string, semanal: boolean): number {
  // A diferença em dias é inteira e independente de horário de verão/fuso.
  const dias = Math.floor(Date.parse(`${data}T12:00:00Z`) / 86_400_000);
  return ((semanal ? Math.floor(dias / 7) : dias) % 4 + 4) % 4;
}

export function variarPerguntas(tipo: TipoAcompanhamento, contexto: ContextoAcompanhamento, base: PerguntaAcompanhamento[]): PerguntaAcompanhamento[] {
  const janela = janelaAcompanhamento(contexto.hoje);
  const semanal = tipo === 'semanal';
  const indice = indiceVersao(semanal ? janela.semana : contexto.hoje, semanal);
  const versoes = tipo === 'rotina' ? ROTINA : tipo === 'diario' ? DIARIO : SEMANAL;
  const versao = indice === 0 ? undefined : versoes[indice - 1];
  const anterior = semanal && janela.semanalAtrasado;
  return base.map(pergunta => {
    const alternativa = versao?.[pergunta.id];
    return {
      ...pergunta,
      texto: anterior ? SEMANA_ANTERIOR[pergunta.id][indice] : alternativa?.texto ?? pergunta.texto,
      opcoes: pergunta.opcoes.map(opcao => ({
        id: opcao.id,
        texto: anterior && OPCOES_ANTERIORES[pergunta.id]?.[opcao.id]
          ? OPCOES_ANTERIORES[pergunta.id][opcao.id][indice]
          : alternativa?.opcoes[opcao.id] ?? opcao.texto,
      })),
    };
  });
}

export function resumoPeriodoSemanal(hoje: string): string {
  const janela = janelaAcompanhamento(hoje);
  const curta = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
  return janela.semanalAtrasado
    ? `Este é um retrato da semana passada, de ${curta(janela.inicio)} a ${curta(janela.fim)}. Use o que aprendeu para cuidar dos próximos estudos, sem tentar compensar os estudos passados.`
    : `Este é um retrato da semana de estudos iniciada em ${inicioSemana(hoje).slice(8, 10)}/${inicioSemana(hoje).slice(5, 7)}. Vale ajustar um ponto por vez e observar o resultado nos próximos estudos.`;
}
