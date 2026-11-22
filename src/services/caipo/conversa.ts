/** Guided conversation: each option owns its reply and next question. No random reactions. */
export interface ContextoConversa {
  data: string;
  nome: string;
  possuiCronograma: boolean;
  materias: string[];
  concluidas: string[];
  diaDescanso: boolean;
}
export interface OpcaoConversa { id: string; texto: string }
export interface PerguntaConversa { id: string; texto: string; opcoes: OpcaoConversa[] }
interface Escolha extends OpcaoConversa { resposta: string; proxima: string }
interface NoConversa { texto: string; opcoes: Escolha[] }

const opcao = (id: string, texto: string, resposta: string, proxima: string): Escolha => ({ id, texto, resposta, proxima });
const no = (texto: string, ...opcoes: Escolha[]): NoConversa => ({ texto, opcoes });
const textoLimpo = (valor: string, limite: number) => valor.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limite);

function contextoSeguro(contexto: ContextoConversa): ContextoConversa {
  if (!contexto || typeof contexto.data !== 'string' || typeof contexto.nome !== 'string'
    || !Array.isArray(contexto.materias) || !Array.isArray(contexto.concluidas)
    || !contexto.materias.every(m => typeof m === 'string') || !contexto.concluidas.every(m => typeof m === 'string')) {
    throw new Error('Contexto de conversa inválido.');
  }
  const unicas = (materias: string[]) => [...new Set(materias.map(m => textoLimpo(m, 280)).filter(Boolean))].slice(0, 80);
  return { ...contexto, nome: textoLimpo(contexto.nome, 60), materias: unicas(contexto.materias), concluidas: unicas(contexto.concluidas) };
}

function construirNos(c: ContextoConversa): Map<string, NoConversa> {
  const materias = [...new Set([...c.materias, ...c.concluidas])];
  const destinoMateria = materias.length ? 'escolher-materia' : 'dificuldade';
  const destinoRevisao = materias.length ? 'escolher-revisao' : 'revisao-livre';
  const tratamento = c.nome ? `, ${c.nome.split(' ')[0]}` : '';
  const lista = c.materias.slice(0, 3).join(', ');
  const tudoConcluido = c.materias.length > 0 && c.materias.every(m => c.concluidas.includes(m));
  let inicio: NoConversa;
  if (!c.possuiCronograma) {
    inicio = no(`Oi${tratamento}! Você ainda não tem um cronograma disponível. Podemos conversar sobre sua rotina e preparar os próximos estudos. O que você precisa agora?`,
      opcao('planejar', 'Quero organizar meus estudos', 'Vamos começar pelo que cabe na sua rotina. Depois você pode transformar essas escolhas em um cronograma na aba Cronograma.', 'planejamento'),
      opcao('foco', 'Preciso de ajuda para me concentrar', 'Vamos identificar a dificuldade antes de escolher uma estratégia de concentração.', 'foco'),
      opcao('conteudo', 'Estou com dificuldade em um conteúdo', 'Podemos pensar em uma forma de estudar esse conteúdo, mesmo antes de criar o cronograma.', 'dificuldade'),
      opcao('descanso', 'Quero conversar sobre descanso', 'Descanso também faz parte da rotina. Vamos pensar no que você precisa neste momento.', 'descanso'));
  } else if (c.diaDescanso && c.materias.length === 0) {
    inicio = no(`Oi${tratamento}! Hoje não há sessões de estudo previstas no seu cronograma. É um dia para descansar, sem precisar compensar nada. Como posso acompanhar você?`,
      opcao('descansar', 'Quero aproveitar o descanso', 'Pode aproveitar seu dia livre. Você não precisa transformar o descanso em uma tarefa de estudo.', 'descanso-escolha'),
      opcao('culpa', 'Fico preocupado por não estudar', 'Entendo a preocupação. Um dia livre previsto no cronograma não é uma falha nem uma dívida de estudo.', 'descanso-culpa'),
      opcao('leve', 'Quero fazer uma revisão leve por escolha', 'Tudo bem escolher uma revisão breve, desde que você queira e se sinta bem. Seu descanso continua sendo uma opção válida.', destinoRevisao),
      opcao('conversar', 'Quero conversar sobre meus hábitos', 'Podemos conversar sobre seus hábitos sem começar uma sessão de estudo agora.', 'assuntos'));
  } else if (tudoConcluido) {
    inicio = no(`Oi${tratamento}! As sessões de ${lista} aparecem concluídas no cronograma de hoje. Como você quer fechar esse momento?`,
      opcao('refletir', 'Quero pensar no que aprendi', 'Vamos olhar para o que ficou claro e para o que ainda merece atenção, sem criar mais uma obrigação.', 'fechamento'),
      opcao('pausa', 'Quero descansar', 'O que estava planejado aparece concluído. Agora você pode encerrar os estudos e descansar.', 'descanso-escolha'),
      opcao('duvida', 'Ainda fiquei com uma dúvida', 'Concluir o tempo de estudo não significa que todas as dúvidas desapareceram. Vamos separar uma delas para trabalhar com calma.', destinoMateria),
      opcao('amanha', 'Quero preparar o próximo estudo', 'Podemos deixar um próximo passo anotado, sem precisar estudar mais hoje.', 'continuidade'));
  } else {
    inicio = no(`Oi${tratamento}! No cronograma de hoje estão ${lista || 'suas sessões de estudo'}. Como você está para esse estudo?`,
      opcao('planejar', 'Quero me preparar para começar', 'Vamos escolher um começo possível e uma meta pequena para a sessão de hoje.', 'planejamento'),
      opcao('foco', 'Está difícil me concentrar', 'Essa dificuldade merece atenção. Vamos entender o que está interferindo no seu foco.', 'foco'),
      opcao('materia', 'Quero falar de uma matéria', 'Vou usar as matérias do seu cronograma para a conversa fazer sentido com o que você está estudando.', destinoMateria),
      opcao('revisar', 'Quero revisar o que estudei', 'Vamos escolher uma revisão em que você consiga verificar o que lembra, sem só reler tudo.', destinoRevisao),
      opcao('pausa', 'Preciso de uma pausa', 'Podemos parar para entender seu cansaço. Você não precisa insistir no foco sem observar como está.', 'pausa'));
  }

  const nos = new Map<string, NoConversa>([
    ['inicio', inicio],
    ['assuntos', no('Sobre o que você quer conversar agora?',
      opcao('foco', 'Concentração e distrações', 'Vamos olhar para as distrações que estão acontecendo de verdade no seu ambiente.', 'foco'),
      opcao('materias', 'Dificuldade nas matérias', materias.length ? 'Você pode escolher uma das matérias que estão no seu cronograma.' : 'Vamos entender que tipo de dificuldade apareceu no conteúdo.', destinoMateria),
      opcao('revisao', 'Revisão e memória', 'Vamos pensar em como recuperar o conteúdo da memória e conferir o que precisa ser retomado.', destinoRevisao),
      opcao('rotina', 'Organização do estudo', 'Vamos ajustar o estudo ao tempo e à energia que você tem disponíveis.', 'planejamento'),
      opcao('descanso', 'Pausas e descanso', 'Podemos conversar sobre descanso sem transformar isso em cobrança para estudar mais.', 'descanso'))],
    ['planejamento', no('O que mais ajudaria a organizar sua próxima sessão?',
      opcao('meta', 'Saber exatamente o que fazer', 'Uma sessão fica mais concreta quando você escolhe uma tarefa que consegue reconhecer como feita.', 'meta'),
      opcao('prioridade', 'Decidir por onde começar', 'Vamos escolher uma prioridade, em vez de tentar resolver todas as matérias de uma vez.', 'prioridade'),
      opcao('tempo', 'Encontrar um tempo que caiba na rotina', 'O plano precisa caber no seu dia. Vamos partir do tempo que existe, sem aumentar a cobrança.', 'tempo'),
      opcao('ambiente', 'Separar o material e preparar o espaço', 'Preparar o básico antes do foco pode evitar interrupções para procurar cada coisa.', 'ambiente'))],
    ['meta', no('Qual formato de meta parece mais viável para você?',
      opcao('topico', 'Entender um tópico pequeno', 'Escolha uma pergunta sobre esse tópico. Ao final, tente respondê-la com suas palavras para conferir o que entendeu.', 'explicacao'),
      opcao('questoes', 'Resolver algumas questões', 'Escolha uma quantidade pequena de questões. Reserve tempo para conferir os erros, além de marcar as respostas.', 'exercicios'),
      opcao('revisao', 'Relembrar um conteúdo já visto', 'Comece tentando lembrar sem consultar. O que faltar vira o foco da sua revisão.', destinoRevisao),
      opcao('dificil', 'Ainda não consigo escolher uma meta', 'Vamos reduzir o começo. Abrir um material e localizar um trecho já pode ajudar a definir o próximo passo.', 'inicio-pequeno'))],
    ['prioridade', no('O que torna uma matéria mais importante para você agora?',
      opcao('prazo', 'Há uma avaliação ou entrega próxima', 'Olhe o prazo e separe o conteúdo mais relacionado a ele. Uma prioridade não precisa ocupar todo o seu dia.', 'meta'),
      opcao('dificuldade', 'É a matéria em que mais tenho dificuldade', 'Vale dar atenção à dificuldade, mas com uma tarefa pequena e apoio quando necessário.', destinoMateria),
      opcao('plano', 'Quero seguir a ordem do cronograma', c.diaDescanso ? 'Hoje o cronograma está livre. Você pode preservar o descanso e consultar a ordem das próximas sessões quando for estudar.' : 'Use a ordem prevista como referência. Se algo não couber hoje, o reagendamento permite ajustar a sessão.', 'continuidade'),
      opcao('acumulo', 'Sinto que tudo ficou acumulado', 'Quando tudo parece urgente, listar e escolher uma única tarefa pode ser mais útil do que tentar dar conta de tudo agora.', 'inicio-pequeno'))],
    ['inicio-pequeno', no('Qual começo você conseguiria fazer sem precisar resolver tudo de uma vez?',
      opcao('abrir', 'Abrir o material e localizar um tópico', 'Localize esse tópico e escreva uma pergunta sobre ele. Assim, o próximo passo fica mais claro.', 'meta'),
      opcao('facil', 'Tentar um exercício mais simples', 'Um exercício simples pode mostrar qual parte você já domina e onde a dúvida começa.', 'exercicios'),
      opcao('pedir', 'Pedir ajuda para começar', 'Você pode levar uma dúvida específica a alguém: onde travou e o que já tentou. Não precisa saber formular tudo perfeitamente.', 'ajuda'),
      opcao('parar', 'Agora eu preciso parar', 'Tudo bem reconhecer esse limite. Podemos pensar em uma pausa ou deixar o próximo passo preparado para quando você voltar.', 'pausa'))],
    ['tempo', no('Como está o tempo disponível para o próximo estudo?',
      opcao('curto', 'Tenho só um intervalo curto', 'Escolha uma tarefa compatível com esse intervalo, como revisar poucos cartões ou conferir um exercício. Não precisa abrir uma tarefa longa.', 'revisao-livre'),
      opcao('sessao', 'Consigo cumprir uma sessão do cronograma', c.possuiCronograma && !c.diaDescanso ? 'Na aba Pomodoro, escolha a sessão do dia. O foco usa o intervalo de início e fim previsto para ela.' : 'Quando houver uma sessão prevista, você pode selecioná-la no Pomodoro. Para agora, podemos preparar sua rotina sem exigir um estudo imediato.', 'meta'),
      opcao('incerto', 'Meu dia está imprevisível', 'Deixe uma tarefa pequena preparada e reagende o que não couber. Um plano ajustável costuma ser mais utilizável do que um horário impossível.', 'horario'),
      opcao('sem', 'Hoje não cabe estudar', c.diaDescanso ? 'Hoje já é um dia livre no seu cronograma. Você pode manter esse descanso.' : 'Se hoje não cabe, consulte o cronograma e reagende a sessão para um horário possível. Isso é um ajuste do plano, não uma conclusão do estudo.', 'descanso'))],
    ['horario', no('Que ajuste de horário faria sentido na sua rotina?',
      opcao('cedo', 'Estudar em um horário mais cedo', 'Veja se o horário mais cedo cabe nos seus compromissos e no seu descanso. Depois ajuste a sessão no cronograma.', 'continuidade'),
      opcao('tarde', 'Estudar depois dos meus compromissos', 'Reserve também um intervalo para se recuperar dos compromissos, em vez de encaixar o estudo automaticamente no momento de maior cansaço.', 'cansaco'),
      opcao('flexivel', 'Reagendar quando houver imprevistos', 'Na lista do cronograma do dia, use Reagendar para escolher uma nova data e um horário sem conflito.', 'continuidade'),
      opcao('entender', 'Preciso observar quando rendo melhor', 'Depois de algumas sessões, compare energia, distrações e compreensão em horários diferentes. Use essa observação para ajustar a rotina.', 'fechamento'))],
    ['foco', no('O que mais está atrapalhando sua concentração?',
      opcao('ruido', 'Não consigo me concentrar com ruídos', 'Barulho pode interromper seu raciocínio e dificultar a concentração. Vamos pensar em uma mudança possível no ambiente, sem tratar isso como falta de esforço.', 'ruido'),
      opcao('celular', 'Acabo pegando o celular', 'As notificações e a facilidade de pegar o aparelho podem quebrar seu foco. Vamos escolher uma barreira prática para essa distração.', 'celular'),
      opcao('cansaco', 'Estou cansado ou com sono', 'Se você está cansado, insistir pode deixar o estudo pouco proveitoso. Vamos observar se uma pausa ou uma mudança no horário é mais adequada.', 'cansaco'),
      opcao('pensamentos', 'Minha cabeça fica em várias preocupações', 'Preocupações podem ocupar o espaço que você queria dedicar ao estudo. Podemos reduzir a tarefa e separar o que precisa de atenção agora.', 'preocupacoes'),
      opcao('conteudo', 'Não entendo o conteúdo e me distraio', 'A dificuldade de compreender pode parecer uma dificuldade de foco. Vamos localizar o trecho em que você se perdeu.', destinoMateria))],
    ['ruido', no('Você consegue mudar alguma coisa no ambiente com barulho?',
      opcao('mudar', 'Posso procurar um lugar mais silencioso', 'Se houver um lugar disponível e seguro, experimente mudar antes de retomar. Leve só o material necessário para não criar mais interrupções.', 'ruido-acao'),
      opcao('combinar', 'Posso combinar um período de silêncio', 'Avise qual intervalo você pretende usar e peça uma combinação possível de silêncio. Um pedido concreto costuma ser mais claro do que pedir silêncio sem duração.', 'ruido-acao'),
      opcao('nao', 'Não consigo mudar o barulho agora', 'Nem todo ambiente pode ser controlado. Você pode escolher uma tarefa mais simples por enquanto ou reagendar a sessão que exige maior concentração.', 'ruido-limite'),
      opcao('fone', 'Tenho um recurso que reduz o ruído', 'Se esse recurso é confortável e permite perceber o que você precisa ao redor, experimente-o e observe se ajuda. O objetivo é reduzir a distração, sem adicionar um som que atrapalhe.', 'ruido-acao'))],
    ['ruido-acao', no('Depois desse ajuste, como você pretende conferir se o barulho interfere menos?',
      opcao('trecho', 'Vou tentar um trecho pequeno do conteúdo', 'Após esse trecho, tente explicar a ideia principal. Se o barulho continuar impedindo a compreensão, vale mudar novamente o plano.', 'explicacao'),
      opcao('questao', 'Vou tentar uma questão de cada vez', 'Faça uma questão e confira se conseguiu acompanhar o raciocínio. Assim você observa o efeito do ambiente sem assumir uma tarefa muito longa.', 'exercicios'),
      opcao('persiste', 'Acho que ainda vai estar difícil', 'Se a dificuldade continua, você não precisa fingir que o ajuste resolveu. Vamos escolher o que é possível fazer ou um horário diferente.', 'ruido-limite'))],
    ['ruido-limite', no('Qual alternativa cabe melhor nesse ambiente agora?',
      opcao('reagendar', 'Reagendar o estudo que exige mais concentração', 'Use Reagendar na sessão do cronograma e escolha um momento com condições melhores. A matéria continua planejada, sem ser marcada como concluída.', 'horario'),
      opcao('leve', 'Fazer só uma revisão breve e conhecida', 'Uma revisão breve pode ser uma escolha possível, mas pare se perceber que o ruído continua impedindo até essa tarefa.', 'revisao-livre'),
      opcao('pausa', 'Esperar ou fazer uma pausa', 'Pode esperar esse momento passar. Quando o ambiente melhorar, retome a tarefa a partir de um ponto definido.', 'pausa'))],
    ['celular', no('Qual mudança ajudaria você a deixar o celular fora do foco?',
      opcao('longe', 'Deixar o aparelho fora do alcance', 'Coloque-o em um local em que você não o pegue automaticamente, mantendo acessível o que for necessário para emergências.', 'foco-retomada'),
      opcao('notificacoes', 'Silenciar notificações durante a sessão', 'Ative um modo de concentração ou silencie o que não precisa acompanhar agora. Se o material está no celular, deixe aberta apenas a atividade de estudo.', 'foco-retomada'),
      opcao('material', 'Preciso do celular para estudar', 'Nesse caso, separe as distrações do material: deixe o conteúdo aberto, feche aplicativos que desviam sua atenção e defina a tarefa antes de começar.', 'meta'),
      opcao('impulso', 'Pego o celular mesmo sem notificação', 'Perceber esse impulso já mostra onde agir. Deixe um papel para anotar o que queria conferir e decida depois da sessão se ainda é necessário.', 'foco-retomada'))],
    ['preocupacoes', no('O que ajudaria a lidar com essas preocupações neste momento?',
      opcao('anotar', 'Anotar o que estou pensando', 'Anote brevemente e separe o que precisa de ação agora do que pode esperar. A anotação serve para você não precisar tentar lembrar tudo durante o estudo.', 'foco-retomada'),
      opcao('resolver', 'Resolver uma questão urgente antes', 'Se existe algo urgente, dê atenção a isso e ajuste o estudo para um momento possível. Não precisa manter uma sessão aberta só por obrigação.', 'horario'),
      opcao('conversar', 'Conversar com alguém de confiança', 'Pedir companhia ou apoio pode ajudar. Se isso está prejudicando sua rotina com frequência, vale procurar apoio de uma pessoa de confiança ou de um profissional.', 'pausa'),
      opcao('pequeno', 'Tentar uma tarefa menor', 'Escolha uma ação curta e verificável. Se mesmo assim estiver difícil, uma pausa continua sendo uma opção.', 'inicio-pequeno'))],
    ['foco-retomada', no('Depois de reduzir a distração, o que você quer fazer?',
      opcao('retomar', 'Retomar a sessão que estava fazendo', 'Volte ao último ponto que você compreendeu, releia sua meta e continue a partir dali. Se havia um Pomodoro pausado, use o botão para retomar.', 'meta'),
      opcao('trocar', 'Mudar a estratégia de estudo', 'Podemos trocar o modo de trabalhar o conteúdo, sem apenas aumentar o tempo de estudo.', 'estrategias'),
      opcao('persiste', 'Ainda não consigo me concentrar', 'Então o primeiro ajuste não foi suficiente. Vamos verificar se cansaço ou dificuldade com o conteúdo também estão envolvidos.', 'cansaco'),
      opcao('encerrar', 'Encerrar por enquanto', 'Você pode encerrar o foco. Se a sessão não foi concluída, ela fica pendente e pode ser reagendada.', 'continuidade'))],
    ['cansaco', no('Como está esse cansaço agora?',
      opcao('pausa', 'Uma pausa curta pode ajudar', 'Faça uma pausa fora do material e observe como se sente depois. Descanso não precisa virar mais uma atividade exigente.', 'pausa'),
      opcao('sono', 'Estou com muito sono', 'Com muito sono, talvez seja melhor priorizar seu descanso e encontrar um horário mais adequado para estudar.', 'horario'),
      opcao('mental', 'Estou mentalmente esgotado', 'Nesse estado, uma sessão menor ou um reagendamento pode ser mais adequado do que insistir na mesma tarefa.', 'descanso'),
      opcao('conteudo', 'Só me sinto assim nesta matéria', 'Pode haver uma dificuldade específica com esse conteúdo. Vamos separar o que é cansaço e o que é uma dúvida na matéria.', destinoMateria))],
    ['pausa', no('O que você precisa dessa pausa?',
      opcao('levantar', 'Me afastar um pouco da tela', 'Afaste-se da tela por um momento, mude de posição se for confortável e depois observe se quer retomar.', 'descanso-voltar'),
      opcao('agua', 'Beber água e cuidar do básico', 'Cuide do que você precisa agora. Ao voltar, confira se ainda há energia e tempo para a tarefa.', 'descanso-voltar'),
      opcao('respirar', 'Ficar um pouco em silêncio', 'Você pode ficar alguns instantes sem outra tarefa. Não precisa preencher toda pausa com informação.', 'descanso-voltar'),
      opcao('encerrar', 'Preciso encerrar os estudos hoje', c.diaDescanso ? 'Seu dia já estava livre no cronograma. Pode preservar esse descanso.' : 'Se precisa encerrar, faça isso e reagende o que ficou pendente para um horário possível.', 'continuidade'))],
    ['descanso', no(c.diaDescanso ? 'Hoje é um dia livre no cronograma. Como você gostaria de descansar?' : 'Você está pensando em uma pausa entre sessões ou em encerrar por hoje?',
      opcao('curta', 'Uma pausa entre sessões', 'A pausa pode ajudar você a perceber se quer e consegue voltar. Não é necessário começar outro foco automaticamente.', 'pausa'),
      opcao('dia', 'Quero encerrar e descansar', 'Pode encerrar por hoje. Deixe apenas um próximo passo registrado se isso ajudar você a retomar depois.', 'descanso-escolha'),
      opcao('culpa', 'Sinto culpa quando paro', 'Parar não apaga o que você fez. Vamos olhar para essa cobrança sem transformar descanso em prêmio que precisa ser merecido.', 'descanso-culpa'),
      opcao('rotina', 'Quero planejar melhor meus dias livres', 'Ao criar ou editar o cronograma, escolha dias de estudo que caibam na rotina e preserve os dias indisponíveis para estudar.', 'horario'))],
    ['descanso-escolha', no('Que tipo de descanso combina com você agora?',
      opcao('lazer', 'Fazer algo de que eu gosto', 'Você pode aproveitar esse momento de lazer sem precisar justificar com mais estudo depois.', 'despedida'),
      opcao('companhia', 'Passar tempo com pessoas de quem gosto', 'Esse tempo também faz parte da sua vida. O cronograma deve conviver com esses momentos, não ocupar todos eles.', 'despedida'),
      opcao('quieto', 'Ficar tranquilo e sem tarefas', 'Um tempo tranquilo também é descanso. Você não precisa produzir algo durante esse intervalo.', 'despedida'),
      opcao('conversar', 'Continuar conversando sobre minha rotina', 'Podemos continuar a conversa sem iniciar um estudo agora.', 'assuntos'))],
    ['descanso-culpa', no('O que mais aparece nessa cobrança para estudar?',
      opcao('atraso', 'Tenho medo de ficar para trás', 'Esse medo pode fazer até os dias livres parecerem insuficientes. Consulte os próximos estudos e escolha um passo concreto, preservando o descanso previsto.', 'continuidade'),
      opcao('comparacao', 'Me comparo com o ritmo de outras pessoas', 'A rotina de outra pessoa não mostra todos os compromissos e limites que ela tem. Seu plano precisa considerar a sua realidade.', 'motivacao'),
      opcao('pendencias', 'Penso no que ficou pendente', 'Pendências podem ser reorganizadas. Reagendar uma sessão ajuda a dar um lugar para ela, sem exigir que você resolva tudo no descanso.', 'horario'),
      opcao('entendi', 'Quero tentar descansar sem cobrança', 'Você pode começar reservando esse momento sem uma meta de estudo escondida. Depois, retome a rotina no horário planejado.', 'descanso-escolha'))],
    ['descanso-voltar', no('Depois da pausa, como você gostaria de seguir?',
      opcao('bem', 'Me sinto bem para voltar', 'Retome a partir da tarefa que havia definido. Se o foco estava pausado, continue o tempo restante em vez de começar tudo novamente.', 'meta'),
      opcao('cansado', 'Ainda estou cansado', 'A pausa não resolveu o cansaço agora. Você pode encerrar e reorganizar a sessão, em vez de se forçar a continuar.', 'horario'),
      opcao('resto', 'Prefiro voltar no próximo horário planejado', 'Deixe uma anotação do ponto em que parou e consulte o próximo horário disponível no cronograma.', 'continuidade'))],
    ['dificuldade', no('Em que parte do estudo você está encontrando dificuldade?',
      opcao('entender', 'Entender a explicação', 'Vamos trabalhar uma ideia de cada vez e localizar o ponto exato que ficou confuso.', 'explicacao'),
      opcao('aplicar', 'Aplicar o conteúdo nas questões', 'Entender uma explicação e resolver uma questão são etapas diferentes. Podemos usar um exemplo resolvido para ligar as duas.', 'exercicios'),
      opcao('lembrar', 'Lembrar depois de estudar', 'Esquecer parte do conteúdo não significa que o estudo foi inútil. Vamos revisar o que você consegue recuperar sem consultar.', 'revisao-lembranca'),
      opcao('começar', 'Sequer saber por onde começar', 'Vamos separar uma ação pequena para não precisar resolver o conteúdo inteiro de uma vez.', 'inicio-pequeno'))],
    ['estrategias', no('Como você gostaria de trabalhar o conteúdo nesta sessão?',
      opcao('explicar', 'Explicar com minhas palavras', 'Tente explicar uma ideia sem olhar. Quando faltar uma parte, consulte essa parte e tente novamente.', 'explicacao'),
      opcao('exercicios', 'Resolver e conferir questões', 'Use as questões para observar seu raciocínio e entender os erros, não apenas para contar acertos.', 'exercicios'),
      opcao('ler', 'Ler e organizar o que é importante', 'Leia um trecho pequeno e escreva a ideia principal antes de seguir para o próximo.', 'leitura'),
      opcao('cartoes', 'Criar perguntas e respostas', 'Um flashcard funciona melhor quando a pergunta é clara e trata de uma ideia de cada vez.', 'flashcards'))],
    ['exercicios', no('O que costuma acontecer quando você tenta resolver uma questão?',
      opcao('inicio', 'Não sei qual é o primeiro passo', 'Separe o que a questão informa e o que ela pede. Compare com um exemplo resolvido e identifique a decisão que inicia a solução.', 'exercicios-inicio'),
      opcao('erro', 'Consigo começar, mas erro no caminho', 'Procure a primeira etapa em que seu raciocínio se afastou da solução. Esse ponto é mais útil para a revisão do que refazer tudo sem entender.', 'revisao-erro'),
      opcao('acerto', 'Acerto, mas não sei explicar como', 'Tente justificar cada etapa da solução em voz baixa ou por escrito. Isso ajuda a perceber se o acerto foi acompanhado de compreensão.', 'explicacao'),
      opcao('autonomia', 'Consigo resolver e explicar', 'Essa combinação mostra que você consegue acompanhar o próprio raciocínio. Você pode variar um detalhe da questão para verificar se aplica a ideia em uma situação diferente.', 'fechamento'))],
    ['exercicios-inicio', no('Qual apoio você pode usar para encontrar esse primeiro passo?',
      opcao('exemplo', 'Consultar um exemplo resolvido', 'Observe o motivo de cada etapa do exemplo. Depois esconda a resolução e tente iniciar uma questão parecida.', 'exercicios'),
      opcao('base', 'Retomar um conceito necessário', 'Identifique o conceito ou termo que falta e revise só essa base antes de voltar à questão.', 'leitura'),
      opcao('ajuda', 'Perguntar a alguém como começar', 'Mostre o enunciado e diga o que já identificou. Peça uma orientação para o primeiro passo, em vez de somente a resposta final.', 'ajuda'))],
    ['leitura', no('O que você percebe ao ler o material?',
      opcao('passo', 'Leio, mas a ideia não fica clara', 'Reduza o trecho e identifique uma frase que não entendeu. Procure uma explicação desse ponto antes de continuar a leitura inteira.', 'explicacao'),
      opcao('grifo', 'Acabo destacando quase tudo', 'Depois do trecho, tente escrever uma frase sobre a ideia principal. Use essa frase para decidir o que realmente precisa destacar.', 'meta'),
      opcao('termos', 'Há palavras ou conceitos que não conheço', 'Escolha poucos termos necessários para entender o trecho e consulte o significado deles. Depois volte ao texto com essa base.', 'ajuda'),
      opcao('entendi', 'Consigo resumir o que li', 'Use esse resumo como ponto de partida para uma pergunta. Responder sem olhar ajuda a conferir se a ideia ficou disponível na memória.', 'revisao-lembranca'))],
    ['explicacao', no('Ao tentar explicar a ideia com suas palavras, o que acontece?',
      opcao('claro', 'Consigo explicar e dar um exemplo', 'Você encontrou uma forma de expressar a ideia. Para conferir o limite dessa compreensão, tente reconhecer uma situação em que ela não se aplica.', 'fechamento'),
      opcao('falta', 'Começo a explicar, mas falta uma parte', 'A parte que faltou dá uma direção concreta para revisar. Consulte esse ponto e tente completar a explicação sem copiar o texto.', 'leitura'),
      opcao('copio', 'Só consigo repetir o que está escrito', 'Tente trocar o exemplo do material por uma situação simples que você conhece. Se ainda não conseguir, vale procurar uma explicação diferente para essa mesma ideia.', 'ajuda'),
      opcao('confuso', 'Ainda está tudo confuso', 'Vamos diminuir o tamanho da pergunta. Escolha um conceito ou uma etapa que venha antes do trecho confuso.', 'inicio-pequeno'))],
    ['ajuda', no('Que tipo de ajuda está ao seu alcance?',
      opcao('professor', 'Levar a dúvida a um professor', 'Anote o trecho ou a etapa em que travou e o que já tentou. Isso ajuda o professor a localizar sua dúvida.', 'continuidade'),
      opcao('colega', 'Estudar uma questão com um colega', 'Compare os raciocínios e peça que cada pessoa explique as etapas. Assim a conversa vai além de trocar respostas.', 'exercicios'),
      opcao('material', 'Consultar uma explicação diferente', 'Procure uma explicação focada na dúvida que identificou. Depois volte ao material inicial para conferir se o ponto ficou mais claro.', 'explicacao'),
      opcao('sem', 'Não tenho ajuda disponível agora', 'Você pode registrar a dúvida para depois e avançar apenas no que tem base para compreender. Repetir o mesmo trecho sem entender não precisa ocupar toda a sessão.', 'continuidade'))],
    ['revisao-livre', no('Sem escolher uma matéria específica aqui, que revisão breve você quer preparar?',
      opcao('lembrar', 'Tentar lembrar um tópico conhecido', 'Escolha um tópico que você já estudou e escreva o que lembra antes de consultar o material.', 'revisao-lembranca'),
      opcao('cartoes', 'Revisar alguns flashcards que já tenho', 'Escolha poucos cartões. Tente responder antes de virar e use os erros para decidir o que revisar.', 'flashcards'),
      opcao('erros', 'Retomar uma questão que errei', 'Olhe para o motivo do erro e para a etapa que precisa ser refeita. Revisar o erro é diferente de apenas memorizar a alternativa correta.', 'revisao-erro'),
      opcao('descansar', 'Prefiro deixar a revisão para depois', 'Pode deixar para um horário mais adequado. Uma revisão escolhida para um momento livre não precisa se tornar obrigação.', 'descanso-escolha'))],
    ['revisao-lembranca', no('O que aconteceu quando você tentou lembrar sem olhar o material?',
      opcao('lembrei', 'Lembrei a maior parte', 'Confira se faltou algum ponto importante. Depois, uma nova revisão em outro momento pode verificar se essa lembrança se mantém.', 'revisao-frequencia'),
      opcao('parte', 'Lembrei só uma parte', 'Use a parte que lembrou como base e consulte o que faltou. Depois esconda o material e tente recuperar a ideia completa.', 'revisao-frequencia'),
      opcao('nada', 'Quase não consegui lembrar', 'Isso indica que vale retomar um trecho menor, com calma. Reveja a ideia e tente responder uma pergunta simples sobre ela.', 'inicio-pequeno'),
      opcao('confundi', 'Misturei conceitos parecidos', 'Coloque os conceitos lado a lado e escreva uma diferença e um exemplo de cada um. A comparação pode mostrar onde ocorreu a mistura.', 'flashcards'))],
    ['flashcards', no('O que você quer melhorar no uso dos flashcards?',
      opcao('criar', 'Escrever perguntas mais claras', 'Crie uma pergunta por ideia e uma resposta que permita conferir se você lembrou o essencial. Evite juntar um capítulo inteiro no mesmo cartão.', 'meta'),
      opcao('virar', 'Tentar responder antes de virar', 'Dê espaço para tentar lembrar antes de revelar. Se não lembrar, veja a resposta e retome a ideia; marcar Errei não é uma punição.', 'revisao-lembranca'),
      opcao('erros', 'Trabalhar os cartões que erro', 'Observe se o erro vem de uma pergunta ambígua ou de uma dúvida real. Ajuste a pergunta quando necessário e revise a base do conteúdo.', 'revisao-erro'),
      opcao('rotina', 'Encaixar revisões na rotina', 'Separe revisões pequenas em momentos possíveis. Você não precisa revisar todos os cartões em uma única sessão.', 'revisao-frequencia'))],
    ['revisao-frequencia', no('Como você pretende retomar esse conteúdo depois?',
      opcao('proximo', 'Reservar uma revisão em um próximo estudo', 'Associe a revisão a uma sessão que caiba no cronograma e deixe anotado o tópico que precisa retomar.', 'continuidade'),
      opcao('erro', 'Retomar primeiro o que ainda erro', 'Comece pelo erro que você consegue descrever. Assim a revisão tem um alvo, em vez de repetir todo o material.', 'revisao-erro'),
      opcao('dividir', 'Dividir a revisão em momentos menores', 'Você pode separar poucos tópicos por vez e conferir a lembrança em cada momento. O tamanho precisa caber na sua rotina.', 'tempo'),
      opcao('incerto', 'Ainda não sei quando revisar', 'Não precisa escolher um horário impossível agora. Deixe o tópico identificado e consulte o próximo período disponível para estudo.', 'horario'))],
    ['revisao-erro', no('Você consegue identificar o motivo do erro?',
      opcao('conceito', 'Não compreendi um conceito', 'Volte a esse conceito e tente explicá-lo com um exemplo antes de refazer a questão.', 'explicacao'),
      opcao('atencao', 'Deixei passar uma informação', 'Marque o que a questão informa e pede. Ao refazer, confira essa etapa de leitura antes de iniciar a solução.', 'exercicios-inicio'),
      opcao('passo', 'Errei uma etapa do procedimento', 'Refaça essa etapa mais devagar e escreva por que ela é necessária. Depois tente resolver a questão completa sem consultar.', 'exercicios'),
      opcao('naosei', 'Ainda não sei por que errei', 'Compare sua tentativa com uma resolução comentada ou leve a dúvida a alguém. Entender o motivo do erro vem antes de simplesmente repetir a resposta.', 'ajuda'))],
    ['fechamento', no('O que você percebeu sobre esse momento de estudo?',
      opcao('aprendi', 'Consigo dizer o que aprendi', 'Registre uma ideia ou uma questão que agora consegue explicar. Esse registro pode orientar sua próxima revisão.', 'continuidade'),
      opcao('duvida', 'Aprendi uma parte e fiquei com dúvidas', 'Separe o que ficou claro do que ainda está confuso. A dúvida específica ajuda a escolher o próximo estudo.', 'fechamento-dificuldade'),
      opcao('pouco', 'Não rendeu como eu esperava', 'Uma sessão difícil merece análise, não uma reação automática de elogio. Vamos entender o que atrapalhou para ajustar o próximo passo.', 'fechamento-dificuldade'),
      opcao('naoestudei', 'Ainda não estudei hoje', c.diaDescanso ? 'Hoje é um dia livre no cronograma. Não há problema em ainda não ter estudado; podemos conversar sobre descanso.' : 'Então não precisamos avaliar uma sessão que não aconteceu. Podemos preparar um começo possível para quando você for estudar.', c.diaDescanso ? 'descanso' : 'planejamento'))],
    ['fechamento-dificuldade', no('Qual ponto você gostaria de ajustar no próximo estudo?',
      opcao('ambiente', 'O ambiente me atrapalhou', 'Vamos identificar a distração concreta para escolher uma mudança possível.', 'ambiente'),
      opcao('conteudo', 'O conteúdo estava difícil', 'Vamos localizar a dificuldade no conteúdo e escolher uma forma de trabalhar essa parte.', destinoMateria),
      opcao('tempo', 'O tempo planejado não coube', 'O cronograma pode ser ajustado à sua rotina. Uma sessão que não coube não precisa ser tratada como concluída.', 'tempo'),
      opcao('energia', 'Faltou energia para estudar', 'Vale considerar em que horário e em quais condições você tentou estudar. A mudança pode ser descansar ou reorganizar o momento.', 'cansaco'))],
    ['motivacao', no('O que está tornando difícil manter a vontade de estudar?',
      opcao('resultado', 'Parece que não vejo resultado', 'Procure uma comparação concreta com uma tentativa anterior: uma questão, uma explicação ou uma dúvida que mudou. Só contar horas pode não mostrar esse avanço.', 'fechamento'),
      opcao('comparacao', 'Sinto que meu ritmo é mais lento', 'Um ritmo diferente não define seu valor nem explica tudo sobre sua aprendizagem. Podemos ajustar o tamanho da tarefa ao seu ponto de partida.', 'inicio-pequeno'),
      opcao('cobranca', 'Estou me cobrando demais', 'Uma rotina de estudo precisa ter espaço para limites e descanso. Vamos escolher o que cabe agora, sem transformar toda pausa em dívida.', 'descanso-culpa'),
      opcao('sentido', 'Não vejo sentido nesse conteúdo', 'Pode ajudar identificar onde esse conteúdo aparece no seu curso, em uma questão ou em algo que você quer compreender. Não é preciso gostar de tudo para escolher um pequeno objetivo.', 'meta'))],
    ['ambiente', no('Que parte do ambiente precisa de atenção?',
      opcao('ruido', 'O lugar está barulhento', 'Se o ruído está interrompendo sua concentração, vamos buscar uma mudança possível ou um momento mais adequado.', 'ruido'),
      opcao('material', 'Fico procurando o material', 'Antes de começar, separe o texto, as questões e o que vai usar para anotar. Deixe de fora o que não faz parte da tarefa.', 'meta'),
      opcao('pessoas', 'Sou interrompido por pessoas', 'Se for possível, combine um intervalo de estudo e diga quando estará disponível novamente. Caso isso não seja possível, escolha uma tarefa ou horário que se adapte melhor.', 'ruido-limite'),
      opcao('tela', 'Há muitas abas ou aplicativos abertos', 'Deixe visível o material da tarefa atual e anote o que precisa consultar depois. Isso reduz as decisões durante a sessão.', 'foco-retomada'))],
    ['continuidade', no('Como você quer deixar o próximo passo preparado?',
      opcao('anotar', 'Anotar o ponto em que parei', 'Registre o tópico e uma ação concreta para continuar. Por exemplo: localizar a etapa que gerou dúvida, sem precisar resolver tudo agora.', 'despedida'),
      opcao('cronograma', 'Consultar ou ajustar o cronograma', 'Na aba Cronograma você pode editar o plano. Na lista do dia, Reagendar muda uma ocorrência para uma data e horário possíveis.', 'despedida'),
      opcao('revisao', 'Preparar uma pergunta para revisar', 'Escreva uma pergunta sobre a ideia principal e guarde uma resposta para conferir depois. Você pode usar a aba Flashcards para isso.', 'flashcards'),
      opcao('conversar', 'Continuar a conversa', 'Podemos continuar por um assunto que seja útil para você agora.', 'assuntos'))],
    ['despedida', no(c.diaDescanso ? 'Pode aproveitar seu descanso. Se quiser continuar a conversa, estou aqui.' : 'Você pode encerrar por aqui e retomar quando quiser. Quer conversar mais um pouco?',
      opcao('assuntos', 'Escolher um assunto para conversar', 'Vamos escolher o assunto sem precisar repetir toda a conversa.', 'assuntos'),
      opcao('hoje', 'Voltar ao meu momento de hoje', 'Vamos olhar novamente para o contexto do seu cronograma neste dia.', 'inicio'),
      opcao('descanso', 'Quero falar mais sobre descanso', 'Podemos seguir falando sobre descanso e sobre o que cabe na sua rotina.', 'descanso'))],
  ]);

  if (materias.length) {
    nos.set('escolher-materia', no('Qual matéria do seu cronograma você quer conversar sobre agora?', ...materias.map((materia, index) =>
      opcao(`materia:${index}`, materia, `Vamos falar de ${materia}. Quero entender sua dificuldade nessa matéria antes de sugerir uma estratégia.`, `materia:${index}`))));
    nos.set('escolher-revisao', no('Qual matéria do seu cronograma você quer revisar?', ...materias.map((materia, index) =>
      opcao(`materia:${index}`, materia, `Para revisar ${materia}, vamos escolher uma forma de verificar o que você lembra.`, `materia-revisao:${index}`))));
    materias.forEach((materia, index) => {
      const foiConcluida = c.concluidas.includes(materia);
      nos.set(`materia:${index}`, no(`Em ${materia}, qual parte precisa de mais atenção${foiConcluida ? ', mesmo depois da sessão concluída' : ''}?`,
        opcao('entender', 'Compreender a explicação', `Em ${materia}, escolha um trecho ou conceito que ficou confuso. Separar esse ponto é mais útil do que tentar reler tudo sem direção.`, 'explicacao'),
        opcao('aplicar', 'Resolver as questões', `Vamos olhar para a etapa em que você trava nas questões de ${materia}. Isso ajuda a escolher entre revisar a base ou praticar um procedimento.`, 'exercicios'),
        opcao('lembrar', 'Lembrar do conteúdo depois', `Para ${materia}, podemos começar com uma pergunta pequena sobre algo que você já viu e tentar responder sem consultar.`, `materia-revisao:${index}`),
        opcao('planejar', 'Escolher uma meta para essa matéria', `Vamos transformar o estudo de ${materia} em uma tarefa concreta que caiba na sessão.`, `materia-meta:${index}`),
        opcao('adiar', 'Não consegui estudar essa matéria hoje', `Se a sessão de ${materia} ficou pendente, você pode reagendá-la. Antes, vale entender o que impediu esse estudo.`, `materia-trava:${index}`)));
      nos.set(`materia-meta:${index}`, no(`Que tarefa de ${materia} parece possível para sua próxima sessão?`,
        opcao('trecho', 'Trabalhar um tópico pequeno', `Separe um tópico de ${materia} e escreva uma pergunta que gostaria de conseguir responder ao final.`, 'meta'),
        opcao('questoes', 'Resolver poucas questões com atenção', `Escolha poucas questões de ${materia} e guarde tempo para conferir o raciocínio e os erros.`, 'exercicios'),
        opcao('revisar', 'Revisar o que já estudei', `Vamos usar uma pergunta, uma questão ou um cartão sobre ${materia} para verificar o que ficou da sessão anterior.`, `materia-revisao:${index}`),
        opcao('apoio', 'Preparar uma dúvida para pedir ajuda', `Anote sua dúvida de ${materia} e o que tentou para entendê-la. Essa anotação pode orientar uma conversa com um professor ou colega.`, 'ajuda')));
      nos.set(`materia-trava:${index}`, no(`O que impediu o estudo de ${materia}?`,
        opcao('ruido', 'O barulho não me deixou concentrar', `O ruído atrapalhou o estudo de ${materia}. Vamos pensar no ambiente ou em um horário em que essa sessão seja mais viável.`, 'ruido'),
        opcao('tempo', 'Não tive tempo no horário previsto', `A sessão de ${materia} não coube naquele horário. Reagendar é uma forma de reorganizar esse compromisso sem fingir que ele foi cumprido.`, 'horario'),
        opcao('energia', 'Eu estava cansado', `Se o cansaço impediu estudar ${materia}, considere seu descanso e o horário escolhido antes de aumentar a carga.`, 'cansaco'),
        opcao('dificuldade', 'Fiquei travado no conteúdo', `Vamos separar a dificuldade de ${materia} em um conceito ou uma etapa que você consiga identificar.`, 'dificuldade')));
      nos.set(`materia-revisao:${index}`, no(`Como você quer verificar o que lembra de ${materia}?`,
        opcao('explicar', 'Explicar uma ideia sem consultar', `Escolha uma ideia de ${materia}, tente explicá-la e só depois confira o material para localizar o que faltou.`, 'revisao-lembranca'),
        opcao('questao', 'Refazer uma questão sem olhar a solução', `Ao refazer uma questão de ${materia}, observe se consegue justificar as etapas, em vez de apenas lembrar da resposta final.`, 'exercicios'),
        opcao('cartoes', 'Usar perguntas e respostas em cartões', `Escolha cartões sobre ${materia} e tente responder antes de virar. Se faltar uma ideia, retome essa parte do conteúdo.`, 'flashcards'),
        opcao('erro', 'Rever uma dúvida ou erro da sessão', `Separe um erro ou dúvida de ${materia}. Vamos entender o motivo para a revisão ter um alvo claro.`, 'revisao-erro')));
    });
  }
  return nos;
}

function projetarPergunta(id: string, noConversa: NoConversa): PerguntaConversa {
  return { id, texto: noConversa.texto, opcoes: noConversa.opcoes.map(({ id: opcaoId, texto }) => ({ id: opcaoId, texto })) };
}

export function obterPergunta(id: string, contexto: ContextoConversa): PerguntaConversa {
  const pergunta = construirNos(contextoSeguro(contexto)).get(id);
  if (!pergunta) throw new Error('Pergunta de conversa indisponível.');
  return projetarPergunta(id, pergunta);
}

export function iniciarConversa(contexto: ContextoConversa): PerguntaConversa {
  return obterPergunta('inicio', contexto);
}

export function responderConversa(perguntaId: string, opcaoId: string, contexto: ContextoConversa): { resposta: string; proxima: PerguntaConversa } {
  const nos = construirNos(contextoSeguro(contexto));
  const pergunta = nos.get(perguntaId);
  const escolha = pergunta?.opcoes.find(opcao => opcao.id === opcaoId);
  if (!escolha) throw new Error('Escolha uma das respostas disponíveis para essa pergunta.');
  const proxima = nos.get(escolha.proxima);
  if (!proxima) throw new Error('A próxima pergunta está indisponível.');
  return { resposta: escolha.resposta, proxima: projetarPergunta(escolha.proxima, proxima) };
}
