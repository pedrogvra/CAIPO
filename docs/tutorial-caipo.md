# Apresentação guiada do Caipo

O tutorial é oferecido na primeira visita às páginas do sistema depois de concluir o perfil inicial. Ele não substitui o diagnóstico nem aparece nas páginas de autenticação. A interface permanece visível atrás de uma camada preta translúcida, com Caipo vetorial, balão animado e destaque do elemento explicado.

**Já sei** mostra uma mensagem de boas-vindas e dispensa a apresentação. **Quero conhecer** inicia o passeio. O ícone **×** (nome acessível “Fechar tutorial”) e Escape pedem confirmação: **Continuar tutorial** retorna à mesma etapa e **Sair do tutorial** encerra. Abrir ou cancelar a confirmação não grava a preferência. O usuário pode voltar, avançar ou rever pelo botão **Rever tutorial** em Configurações. Em telas pequenas, a explicação do formulário pode ser recolhida para explorar os campos.

O percurso tem 26 explicações curtas, agrupadas por aba. Cobre dashboard, criação de cronograma, disponibilidade, atividades fixas, matérias e prioridades, pausas/revisões e PDF. Explica separadamente foco, pausas curtas e longas, configurações e duração vinculada ao cronograma. Nos flashcards, apresenta criação, recordação antes de virar, metacognição e revisão dos erros. Em Frequência, apresenta sequência, estatísticas, feedback, questionários e conversa com o Caipo. Termina em Configurações.

O Caipo aparece de corpo inteiro, com rostos vetoriais adaptados das artes originais. Os estados acolhedor, curioso, atento e celebrando mantêm os olhos abertos e não têm sobrancelhas tristes. A piscadinha só aparece ao clicar ou tocar no personagem; não há piscar automático nos SVGs nem etapas que escolhem o rosto piscando. A troca é direta, sem sobrepor olhos. O corpo é compartilhado pelos rostos; não há GIF rasterizado ampliado. Tem entrada, movimentos ao explicar, comemoração e piscadinha ao toque que não reinicia com toques repetidos. O balão usa a linguagem visual da conversa com o Caipo. O recorte de destaque não tem contorno amarelo.

Nas trocas de etapa, a fala só aparece depois da rota correta e da estabilização do alvo; durante a espera aparecem pontos animados. O usuário controla o avanço, sem temporizador de leitura. Título, texto e dica têm entradas curtas, e os controles permanecem acessíveis em telas de pouca altura. As prioridades são explicadas como pesos relativos, e o PDF só é apresentado como disponível depois da criação de um cronograma.

## Demonstração e interação

O criador de cronogramas usa uma instância separada do componente real em `modoTutorial`. Os exemplos ficam apenas na memória. A guarda desse modo antecede geração, gravação de matérias e qualquer POST de cronograma; finalizar a demonstração apenas a fecha. Ela não carrega nem substitui um cronograma real.

O botão destacado de criação abre essa demonstração; o balão também oferece um botão equivalente. Outros passos informativos destacam os controles sem permitir iniciar um foco, criar cartões ou acionar downloads por acidente. Ao sair ou mudar de rota, somente a instância de demonstração é fechada.

O balão inclui dois experimentos com estado exclusivamente local: alternar os períodos ilustrativos de 25/5/15 minutos e virar um cartão de exemplo, comparar a resposta e escolher Acertei/Quero revisar. Eles não iniciam o Pomodoro, não alteram configurações, não salvam cartões e não contam como estudo.

O passeio respeita foco ativo/pausado e outros diálogos. Sua própria janela impede a sobreposição dos convites de feedback. Mudanças de conta cancelam leituras e isolam a preferência. Tab permanece entre os controles do passeio e o alvo interativo; durante a confirmação, somente os controles do balão recebem foco. Escape cancela a confirmação se ela estiver aberta. Para movimento reduzido, entradas e reações ficam curtas e o movimento contínuo do personagem é limitado.

## Preferência por conta

`GET/PATCH /api/usuario/tutorial` usa o usuário autenticado e exige o perfil inicial concluído. A coluna `usuarios.tutorial_status` aceita somente `pendente`, `dispensado` ou `concluido`. O cliente não fornece o identificador de outra conta nem pode redefinir para pendente. Uma conclusão nunca é rebaixada ao sair de uma repetição.

O GET não grava nada. Falhar ao consultar não abre a introdução por suposição. Ao sair ou concluir, o navegador mantém um cache pequeno por conta; se o PATCH falhar, conserva a intenção de sincronizar na próxima entrada. Isso não é exibido como uma gravação remota bem-sucedida.

A migration `20261102190138_tutorial_caipo.sql` foi aplicada e espelhada nos dois scripts de instalação. Não há tabela de respostas do tutorial: apenas uma preferência por conta.

## Verificação

- Testes de API: autenticação, perfil pendente, estados fechados, origem, limite do corpo, propriedade, persistência confirmada, idempotência, corrida e falhas.
- Testes do modo demonstração: quatro etapas, edição local, fechamento e ausência de geração/gravações.
- Testes de cache e conteúdo: isolamento, recuperação de falha, percurso, explicação de prioridades e PDF condicional.
- `scripts/check-tutorial-caipo-api.cjs`: 15 verificações usando servidor e Supabase reais, com contas temporárias bloqueadas e remoção em `finally`. Exige `CAIPO_TESTE_INTEGRACAO=1` e não altera contas reais.
- `scripts/check-tutorial-caipo-ui.cjs`: 127 verificações aprovadas no navegador com rede simulada e componentes reais, sem erros de execução nem gravações de estudo. Inclui as 26 etapas em computador e celular, expressões e reações do mascote, práticas do Pomodoro e flashcards, confirmação de saída, repetição, teclado, restauração de foco após mudar de rota, preferência local em falha, isolamento entre contas e espera por um formulário real aberto. Layouts de 320, 375 e 1440 px, além de 896 × 320 na horizontal. O harness pré-compila as rotas do servidor de desenvolvimento para que recargas do Fast Refresh durante a compilação não interrompam a simulação.
- Nesta revisão, os testes de conteúdo/cache, demonstração, formulário normal e API do tutorial somam 66 aprovações. TypeScript e ESLint também passaram. A validação anterior da base completa tinha 3.128 aprovações.
- A conferência final de celular acrescentou 38 verificações aprovadas, esperando o término das entradas animadas antes das capturas. O cartão demonstrativo também foi conferido em 320 × 568, com explicação rolável e fechamento/navegação disponíveis.
- Ajuste dos rostos: 21 testes de conteúdo/cache e 103 verificações de navegador aprovados. O modo `CAIPO_QA_APENAS_MASCOTE=1` verifica a ausência de piscar automático por 12 segundos e nos cinco SVGs, rostos pré-carregados, uma única camada facial visível, a piscadinha apenas por clique, cliques repetidos e as expressões de todas as 26 etapas. TypeScript e ESLint aprovados.
