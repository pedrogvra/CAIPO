# Rotina e feedback com o Caipo

Os questionários são oferecidos por convites discretos nas páginas autenticadas. O painel permanente de acompanhamento foi removido da página Frequência. Para consultar respostas e sugestões depois de fechar o convite, o botão existente **Ver meu feedback** oferece três acessos compactos dentro de seu modal. O questionário inicial é preservado. O novo domínio é independente do fluxo antigo de `flow.ts`.

- Rotina diária: 3 perguntas fechadas, uma resposta por dia local.
- Feedback diário: 5 perguntas fechadas, uma resposta por dia local.
- Feedback semanal: 7 perguntas fechadas, liberadas após sete dias da primeira sessão Pomodoro concluída. Um novo período abre no sábado e continua disponível até a sexta-feira seguinte. De segunda a sexta, as perguntas se referem à semana anterior, com o intervalo de datas explícito. Uma resposta no fim de semana vale para esse mesmo período nos dias úteis; não há avaliações duplicadas nem uma fila de semanas antigas.

Cada uma das 15 perguntas tem quatro formulações com opções fechadas equivalentes. Rotina e diário alternam por dia; semanal por semana, conservando a versão entre sábado e domingo. Recarregar a página não troca o formulário. Os identificadores semânticos permanecem estáveis: variar o texto não altera o significado de uma escolha nem sua recomendação.

## Convites sem interromper o estudo

O controlador global possui um único modal, aberto quando o usuário aceita um convite ou escolhe um questionário em **Ver meu feedback**. O convite não abre o formulário sozinho: pergunta se a pessoa quer responder e oferece **Responder** e **Agora não**.

- Rotina e feedback diário recebem convites automáticos em três dias variados por semana, com distribuição espaçada e estável por conta. Atualizar a página não sorteia novamente. Os formulários continuam disponíveis manualmente todos os dias.
- Ao entrar no app: aguarda oito segundos e prioriza o semanal pendente quando seu lembrete está liberado e já se passaram sete dias da primeira sessão Pomodoro concluída. Nos dias selecionados, pode oferecer a rotina ou, a partir das 18h, o diário.
- Ao concluir naturalmente um foco ou chegar às 18h em um dia selecionado: pode oferecer o diário ainda não respondido. Pausar, encerrar, reiniciar ou terminar um descanso não conta como conclusão de foco.
- **Agora não no diário:** encerra aquele convite, sem cobrar a resposta do dia perdido depois.
- **Agora não no semanal:** adia o lembrete por pelo menos dois dias locais. O mesmo período pendente pode voltar em outro dia, inclusive de segunda a sexta, até ser respondido. Não repete no dia do adiamento. Apresentar e ignorar o convite também agenda esse intervalo.
- Há intervalo global mínimo de 20 minutos e máximo de dois convites por dia. O lembrete semanal fica separado da lista diária e sobrevive ao fechamento do navegador; as preferências antigas são migradas sem repetir o convite já visto.

Os convites respeitam foco ativo/pausado, preparação do Pomodoro, diálogos abertos, tutorial e abas em segundo plano. Não aparecem nas páginas de autenticação, onboarding ou questionário inicial. Preferências de exibição usam um único registro pequeno por conta neste navegador, preservando a data do próximo lembrete semanal ao virar o dia; respostas e decisões continuam no banco. As respostas salvas também impedem novos convites do mesmo período.

Todas as escolhas são validadas no servidor. Não há texto livre, opção Outro, matérias inventadas nem geração por IA. As matérias são obtidas do cronograma atual. O modal permite conferir os resultados e atualizar propostas ainda pendentes quando o contexto mudar. As decisões anteriores são preservadas ao recalcular.

## Sugestões que podem ser aplicadas

Cada cartão apresenta o motivo e as mudanças exatas, com **Aceitar e aplicar** ou **Agora não**. Responder ao questionário não modifica configurações ou horários.

- **Pomodoro:** propor foco mais curto e/ou pausas maiores conforme cansaço, distrações e preferência informada. A configuração aceita é persistida e consumida pelo Pomodoro real. Ciclos em andamento ou pausados conservam sua duração; a nova configuração é usada em ciclos posteriores. Estudos vinculados ao cronograma continuam respeitando a duração daquela sessão.
- **Somente hoje:** encurtar para 25 minutos os blocos futuros de estudo/revisão com duração maior que 25 minutos. Não altera o início, a semana modelo ou qualquer ocorrência já acompanhada, iniciada, concluída ou reagendada. Usa o progresso da ocorrência de hoje.
- **Reforço semanal:** adicionar uma revisão de 25 minutos de uma matéria real escolhida pelo usuário, em dia disponível diferente do atual. O motor procura um espaço no período preferido, com margens para compromissos e estudos, incluindo reagendamentos. A revisão passa a fazer parte da semana modelo. Não duplica uma revisão existente da mesma matéria.

Dias de descanso e sessões concluídas são respeitados. Quando não há mudança necessária ou espaço seguro, o Caipo apresenta orientações e informa que nada foi alterado. Orientações sobre ruído, celular, prioridades e métodos de revisão são conselhos para o usuário; o sistema não afirma executar essas tarefas pessoais.

## Persistência e proteção

`GET/POST /api/caipo/acompanhamento` verifica autenticação, conclusão do diagnóstico, origem das mutações, fuso, opções permitidas e propriedade dos registros. O navegador envia respostas fechadas com o período exibido, ou o identificador da proposta e sua decisão; nunca os comandos de alteração. A validação do período impede transformar respostas preenchidas ontem em respostas de hoje caso o envio atravesse a meia-noite.

A tabela `caipo_acompanhamentos` possui chave única por usuário/tipo/período e retenção de 90 dias, com limpeza ao salvar. Leitura direta exige RLS por proprietário; escrita e execução das funções são exclusivas do servidor. A exclusão da conta remove seus acompanhamentos por cascata.

As funções `caipo_salvar_acompanhamento` e `caipo_decidir_acompanhamento` usam `SECURITY INVOKER`, `search_path` vazio e a mesma trava transacional do cronograma. Um aceite repetido não aplica novamente a mudança. Contexto, horário, período ou configuração desatualizados produzem conflito e exigem atualização da proposta. Uma falha em um lote desfaz o lote completo, sem aplicar parcialmente.

As migrations de acompanhamento são `20261101014335_caipo_acompanhamento.sql`, `20261101014441_caipo_acompanhamento_aliases.sql`, `20261102011505_caipo_acompanhamento_fim_semana.sql` e `20261102015737_caipo_feedback_semanal_lembretes.sql`, espelhadas nos scripts de instalação. A última amplia a recuperação do mesmo período de sábado até sexta. As funções do banco continuam rejeitando um período que não corresponda ao questionário atual.

## Verificação

- Suíte completa com 3.128 testes aprovados após os ajustes de lembretes e tutorial. A cadência dos convites possui 41 testes específicos, incluindo migração, dias selecionados e adiamento semanal. Os testes do motor, calendário e API cobrem o mesmo período de sábado até sexta.
- `scripts/verificar-caipo-acompanhamento.sql`: integração no banco com `BEGIN/ROLLBACK`, cobrindo consentimento, recusa, idempotência, encurtamento diário, revisão, contexto obsoleto, isolamento e rollback de lote. Inclui 14 datas para a janela semanal, virada de mês/ano e ano bissexto.
- `scripts/check-caipo-acompanhamento.cjs`: 20 verificações de integração passando pelo servidor local e Supabase reais nesta execução, incluindo os três questionários, escolhas fechadas, aplicação real, recusa, repetição do aceite, recálculo, preservação da semana modelo, leitura pelo Pomodoro, bloqueio de período obsoleto e período semanal recuperado na segunda. O número varia conforme a disponibilidade semanal do dia. Exige `CAIPO_TESTE_INTEGRACAO=1`, usa apenas contas temporárias bloqueadas, sem emails, e remove os próprios dados em `finally`.
- `scripts/check-caipo-convites-ui.cjs`: regressões do painel permanente ausente, sequência de ontem com frequência desativada, falha de leitura preservando dados, atualização após foco e acesso compacto em **Ver meu feedback**. O acesso semanal agora permanece liberado nos dias úteis.
- `scripts/check-caipo-lembretes-ui.cjs`: 17 verificações aprovadas com o controlador real e transporte simulado: Agora não no sábado, recarga sem insistência, retorno na segunda, terça adiada, retorno na quarta, período retrospectivo correto, supressão após respondido, diário em três dias variados, recusa e dia não selecionado sem cobrança, e acesso manual preservado. Sem erros JavaScript nem alterações em contas reais.
- 13 verificações adicionais no navegador do Pomodoro: término natural emite um único evento; pausa, cancelamento, descanso e recarga não geram convite indevido. Dados do dono e duração preservados. Sem erros JavaScript.

Nenhum usuário real foi alterado nos testes; as contas e respostas de teste foram removidas.
