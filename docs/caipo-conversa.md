# Conversa guiada com o Caipo

A conversa da página Frequência usa escolhas com respostas próprias e próximos passos relacionados à escolha. Não usa reações aleatórias nem um serviço de IA. O questionário inicial foi preservado.

`src/services/caipo/conversa.ts` contém 39 perguntas base, seletores com matérias reais e quatro ramificações por matéria. Os temas incluem ruído, distrações, cansaço, dúvidas, exercícios, revisão, metas, rotina e descanso. Não há opção genérica “Outro”. Cada opção possui seu retorno e sua próxima pergunta.

Ao abrir, o chat consulta `/api/cronograma/dia` para considerar apenas estudos e revisões disponíveis naquele dia. Não inclui pausas, compromissos fixos, sessões transferidas para outra data ou ocorrências atrasadas na lista de matérias de hoje. Uma matéria só entra na lista de concluídas quando todos os seus blocos daquele dia estão concluídos. Ausência de cronograma, descanso planejado e sessões concluídas têm conversas diferentes.

Alterações no cronograma reiniciam a pergunta pendente com o contexto novo, preservando as mensagens daquele dia. Na virada do dia, a conversa recomeça sem as mensagens do dia anterior. Isso evita que um índice de matéria salvo passe a apontar para uma disciplina diferente. O botão Nova conversa também permite recomeçar no mesmo dia, após confirmação.

## Histórico local

O histórico fica no `localStorage`, na chave versionada `caipo:conversa:v1:<usuarioId>`. Não há gravação de respostas no servidor. O endpoint legado `/api/frequencia/conversa` não é chamado pela nova interface.

- Uma chave por conta; até 80 mensagens e 250 KiB. As mais antigas são removidas automaticamente em memória e no armazenamento. Históricos anteriores de 160 mensagens são reduzidos preservando as mais recentes.
- Registro validado e descartado se corrompido ou após 30 dias sem atualização.
- Fechar e reabrir, navegar ou recarregar no mesmo dia mantém a pergunta pendente e as respostas no mesmo navegador.
- Limpar dados do navegador ou mudar de aparelho não transfere o histórico.
- Se o armazenamento estiver bloqueado ou cheio, a conversa funciona em memória e avisa que não foi salva.
- Limpar conversa exige confirmação. A exclusão bem-sucedida da conta limpa sua chave local naquele navegador.
- Eventos de armazenamento atualizam outras abas da mesma conta. Quando disponível, Web Locks serializa respostas entre abas; a leitura da revisão salva também evita usar uma pergunta obsoleta.
- Cada mensagem nova guarda seu horário ISO e mostra a hora local, com um separador de data na conversa. Mensagens anteriores à atualização não recebem horários inventados.
- Ao escolher, a resposta do usuário entra com animação; após 700 ms aparece o retorno do Caipo. A próxima pergunta e suas opções aparecem 2,4 segundos depois, com indicador de digitação durante a espera. Mensagens futuras não ficam no DOM nem acessíveis antes de aparecerem. Conforme a solicitação explícita de movimento neste chat, suas animações continuam ativas mesmo quando o navegador informa `prefers-reduced-motion: reduce` (como ocorre no navegador integrado). As preferências dos demais componentes não são alteradas.
- A animação atua no balão inteiro (deslocamento, escala e opacidade durante 460 ms), com origem à esquerda para o Caipo e à direita para o usuário. Os três pontos de digitação saltam em onda, com fases diferentes, apenas enquanto uma mensagem está pendente. Os balões não encolhem quando o histórico cresce.
- O cabeçalho usa `/chat/caipo-wink-avatar.svg`, com o desenho de um olho fechado do arquivo `Caipo piscando.svg` fornecido pelo usuário. Os vetores e a expressão do arquivo são preservados; apenas o círculo branco e a área quadrada foram adicionados ao redor. O avatar mede 44 px no computador e 40 px no celular, sem deformação. A imagem só é montada com a conversa aberta.
- O turno completo é salvo antes da apresentação gradual. Fechar/recarregar não perde respostas; ao retomar, o turno aparece completo. Fechar, trocar o contexto, limpar a conversa ou receber uma atualização de outra aba cancela a apresentação pendente.
- Se a consulta do cronograma falhar, só se retoma um contexto salvo do mesmo dia; nunca se responde com o cronograma de ontem.

## Verificação

Testes em `caipo-conversa.test.ts` percorrem as ramificações dos contextos de estudo, descanso, ausência de plano e conclusão. `caipo-conversa-storage.test.ts` cobre limites, corrupção, isolamento, validade, indisponibilidade e falhas de armazenamento. `caipo-conversa-estado.test.ts` verifica contexto do cronograma, troca de dia/plano, retomada e continuidade do histórico.

A verificação no navegador usa APIs simuladas: respostas coerentes sobre ruído e matérias, descanso, retomada após fechar/recarregar, troca de conta, armazenamento bloqueado, ausência de gravações remotas e telas de computador/celular. Nenhum dado de usuário real é alterado nesses testes.
