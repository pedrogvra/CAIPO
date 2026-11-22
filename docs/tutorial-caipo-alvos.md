# Alvos e demonstração do tutorial

O tutorial usa os controles reais como referência por `data-tutorial`. Os alvos principais são `inicio-resumo`, `cronograma-conteudo`, `cronograma-criar`, `cronograma-acoes`, `cronograma-pdf`, `pomodoro-painel`, `pomodoro-cronograma`, `flashcards-painel` e `frequencia-painel`. PDF só existe quando há cronograma salvo. Para botões de criação e ações, selecione o elemento visível no viewport, pois desktop e celular possuem apresentações diferentes.

As 26 explicações ficam agrupadas por aba: Início, Cronograma, Pomodoro, Flashcards, Frequência e Configurações. Cada passo possui `secao` e `expressao` para identificar o capítulo e variar o Caipo. Os textos são curtos e as mudanças de aba ocorrem apenas ao avançar para a próxima seção.

Alvos menores permitem explicar os recursos sem destacar a página inteira:

- Pomodoro: `pomodoro-relogio`, `pomodoro-modos`, `pomodoro-configuracoes`, `pomodoro-controles` e `pomodoro-cronograma`. O conteúdo diferencia foco, pausa curta, pausa longa, ajuste de minutos e duração da sessão vinculada ao cronograma.
- Flashcards: `flashcards-cabecalho`, `flashcards-criar`, `flashcards-biblioteca` e `flashcards-estudar`. Se ainda não existem cartões, o estudo usa a biblioteca vazia como referência. As explicações cobrem criação, tentativa de recordar antes de virar, metacognição, pontuação e revisão de erros.
- Frequência: `frequencia-resumo`, `frequencia-sequencia`, `frequencia-estatisticas`, `frequencia-feedback` e `frequencia-conversa`. Há explicações separadas para sequência, estatísticas semanais, perfil, acompanhamento por questionários e conversa.

Esses controles reais são apenas referências visuais durante o passeio. O tutorial não inicia o Pomodoro, não cria cartões e não envia respostas aos questionários. A única área editável é o formulário de demonstração do cronograma.

`TutorialExperimento` recebe `{ passoId: string }` e oferece duas práticas isoladas dentro do balão: em `pomodoro-descansos`, a pessoa alterna os exemplos de foco e pausas (25/5/15 minutos); em `flashcards-memoria`, vira um cartão de exemplo e avalia a própria resposta. O estado é local ao componente e não usa relógio, pontuação, cartões ou persistência reais. Os demais IDs não exibem prática adicional.

O formulário de demonstração oferece `wizard-disponibilidade`, `wizard-horarios`, `wizard-dias`, `wizard-atividades`, `wizard-materias`, `wizard-pesos` e `wizard-preferencias`. O overlay recebe `data-tutorial-demo="true"`.

Em `/cronograma`, `window` recebe `caipo:tutorial-comando` com `detail`:

- `{ acao: 'abrir-cronograma' }`: abre uma instância separada do wizard em demonstração. Não abre se já houver edição ou confirmação reais em andamento.
- `{ acao: 'etapa-cronograma', etapa: 1 | 2 | 3 | 4 }`: troca a etapa da demonstração aberta, sem exigir preenchimento.
- `{ acao: 'fechar-cronograma' }`: descarta apenas a demonstração.

Cada mudança emite `caipo:tutorial-cronograma` com `{ aberto: boolean, etapa: number }`; sair da rota também emite fechamento. Os botões internos de próximo/voltar em demonstração usam o mesmo estado controlado.

`CronogramaWizard` recebe `modoTutorial`, `etapaTutorial` e `onEtapaTutorialChange`. Os dados de exemplo ficam no estado local, sem receber o cronograma salvo. O botão final se chama **Encerrar demonstração**. Uma guarda anterior à geração e à persistência impede que o handler de finalização grave dados em modo tutorial. O formulário normal mantém as validações e o salvamento existentes.

Os testes em `tests/cronograma-tutorial.test.ts` percorrem o componente real, editam prioridades e encerram repetidamente com espiões que falham caso geração, gravação de matérias ou rede sejam acionadas.
