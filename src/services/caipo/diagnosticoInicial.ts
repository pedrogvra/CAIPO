export interface DiagnosticoPergunta {
  id: string;
  texto: string;
  opcoes: string[];
  pontos: Record<string, number>;
}

export const DIAGNOSTICO_PERGUNTAS: DiagnosticoPergunta[] = [
  {
    id: 'q1',
    texto: 'Você costuma pensar sobre a forma como estuda?',
    opcoes: ['Sempre', 'Às vezes', 'Raramente', 'Nunca'],
    pontos: { 'Sempre': 10, 'Às vezes': 6, 'Raramente': 3, 'Nunca': 0 },
  },
  {
    id: 'q2',
    texto: 'Você sabe como aprende melhor?',
    opcoes: ['Sim', 'Mais ou menos', 'Não'],
    pontos: { 'Sim': 10, 'Mais ou menos': 5, 'Não': 0 },
  },
  {
    id: 'q3',
    texto: 'Você acredita que consegue aprender qualquer matéria se se dedicar?',
    opcoes: ['Sim, totalmente', 'Mais ou menos', 'Não'],
    pontos: { 'Sim, totalmente': 10, 'Mais ou menos': 5, 'Não': 0 },
  },
  {
    id: 'q4',
    texto: 'Qual método mais ajuda você a aprender?',
    opcoes: ['Revisão espaçada', 'Explicar para alguém', 'Exercícios', 'Resumos', 'Videoaulas', 'Anotações'],
    pontos: { 'Revisão espaçada': 10, 'Explicar para alguém': 8, 'Explicar pra alguém': 8, 'Exercícios': 6, 'Resumos': 4, 'Videoaulas': 2, 'Anotações': 0 },
  },
  {
    id: 'q5',
    texto: 'Quando você não entende um conteúdo, o que costuma fazer?',
    opcoes: ['Procuro outra explicação', 'Peço ajuda', 'Faço exercícios', 'Releio', 'Deixo para depois'],
    pontos: { 'Procuro outra explicação': 10, 'Peço ajuda': 8, 'Faço exercícios': 6, 'Releio': 4, 'Deixo para depois': 0, 'Deixo pra depois': 0 },
  },
  {
    id: 'q6',
    texto: 'Você consegue perceber quando realmente aprendeu um conteúdo?',
    opcoes: ['Sim', 'Mais ou menos', 'Não'],
    pontos: { 'Sim': 10, 'Mais ou menos': 5, 'Não': 0 },
  },
  {
    id: 'q7',
    texto: 'Você costuma revisar conteúdos antigos?',
    opcoes: ['Sempre', 'Às vezes', 'Quase nunca', 'Nunca'],
    pontos: { 'Sempre': 10, 'Às vezes': 6, 'Quase nunca': 3, 'Nunca': 0 },
  },
  {
    id: 'q8',
    texto: 'Você consegue estudar sem distrações?',
    opcoes: ['Sim', 'Às vezes', 'Não'],
    pontos: { 'Sim': 10, 'Às vezes': 5, 'Não': 0 },
  },
  {
    id: 'q9',
    texto: 'Com que frequência você sente ansiedade, frustração ou tédio ao estudar?',
    opcoes: ['Nunca', 'Raramente', 'Às vezes', 'Com muita frequência'],
    pontos: { 'Nunca': 10, 'Raramente': 6, 'Às vezes': 3, 'Com muita frequência': 0, 'Muito frequente': 0 },
  },
  {
    id: 'q10',
    texto: 'O que mais te motiva a estudar?',
    opcoes: ['Prazer em aprender', 'Aprender de verdade', 'Orgulho da família', 'Passar de ano', 'Notas'],
    pontos: { 'Prazer em aprender': 10, 'Aprender de verdade': 8, 'Orgulho da família': 6, 'Passar de ano': 4, 'Notas': 2 },
  },
];

export function calcularPontuacao(respostas: Record<string, string | string[]>) {
  return DIAGNOSTICO_PERGUNTAS.reduce((total, pergunta) => {
    const resposta = respostas[pergunta.id];
    if (Array.isArray(resposta)) {
      return total + Math.max(0, ...resposta.map((opcao) => pergunta.pontos[opcao] ?? 0));
    }
    return total + (pergunta.pontos[resposta] ?? 0);
  }, 0);
}

export function classificarDiagnostico(pontuacao: number) {
  if (pontuacao >= 70) return 'regulado';
  if (pontuacao >= 40) return 'parcialmente regulado';
  return 'pouco regulado';
}

export function buildResumoDiagnostico(classificacao: string) {
  if (classificacao === 'regulado') {
    return 'Com base no que você me contou, você já tem bons hábitos de estudo. Vamos montar um cronograma que aproveite essa base?';
  }
  if (classificacao === 'parcialmente regulado') {
    return 'Você já tem algumas estratégias que funcionam. Vamos fortalecer os pontos que precisam de atenção e montar seu cronograma?';
  }
  return 'Você ainda está desenvolvendo seus hábitos de estudo. Vamos montar um cronograma leve e eficiente para ajudar você a ganhar confiança.';
}

const RESUMOS_POR_PERGUNTA: Record<string, { forte: string; desenvolver: string }> = {
  q1: { forte: 'reflete sobre como estuda', desenvolver: 'refletir sobre a forma de estudar' },
  q2: { forte: 'conhece como aprende melhor', desenvolver: 'experimentar formas diferentes de aprender' },
  q3: { forte: 'confia na própria capacidade de aprender', desenvolver: 'fortalecer a confiança para aprender' },
  q4: { forte: 'já usa boas estratégias de estudo', desenvolver: 'experimentar revisão e exercícios' },
  q5: { forte: 'busca alternativas quando tem dúvidas', desenvolver: 'procurar outra explicação ou pedir ajuda' },
  q6: { forte: 'percebe quando aprendeu um conteúdo', desenvolver: 'verificar o aprendizado com exercícios' },
  q7: { forte: 'revisa conteúdos antigos', desenvolver: 'retomar conteúdos com revisões' },
  q8: { forte: 'consegue manter o foco', desenvolver: 'reduzir distrações durante o estudo' },
  q9: { forte: 'lida bem com a rotina de estudos', desenvolver: 'planejar pausas e cuidar do bem-estar' },
  q10: { forte: 'tem motivação para aprender', desenvolver: 'conectar os estudos a objetivos pessoais' },
};

export function resumirPontosDiagnostico(respostas: Record<string, string | string[]> = {}) {
  const avaliacao = DIAGNOSTICO_PERGUNTAS.flatMap((pergunta) => {
    const resposta = respostas[pergunta.id];
    if (!resposta) return [];

    const pontuacoes = (Array.isArray(resposta) ? resposta : [resposta])
      .map(opcao => pergunta.pontos[opcao])
      .filter((pontuacao): pontuacao is number => pontuacao !== undefined);
    if (pontuacoes.length === 0) return [];

    const pontuacao = Math.max(...pontuacoes);
    const pontuacaoMaxima = Math.max(...Object.values(pergunta.pontos));
    const resumo = RESUMOS_POR_PERGUNTA[pergunta.id];
    if (!resumo || pontuacaoMaxima === 0) return [];

    return [{ proporcao: pontuacao / pontuacaoMaxima, ...resumo }];
  });

  if (avaliacao.length < 2) return { pontosFortes: [], aDesenvolver: [] };

  const maiorProporcao = Math.max(...avaliacao.map(item => item.proporcao));
  const menorProporcao = Math.min(...avaliacao.map(item => item.proporcao));
  if (maiorProporcao === menorProporcao) return { pontosFortes: [], aDesenvolver: [] };

  const pontosFortes = avaliacao
    .filter(item => item.proporcao === maiorProporcao)
    .slice(0, 1)
    .map(item => item.forte);
  const aDesenvolver = avaliacao
    .filter(item => item.proporcao === menorProporcao)
    .slice(0, 1)
    .map(item => item.desenvolver);

  return { pontosFortes, aDesenvolver };
}
