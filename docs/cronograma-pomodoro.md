# Cronograma no Pomodoro

Ao iniciar um foco, o usuário escolhe uma sessão do cronograma do dia. Também pode abrir a lista em **Ver cronograma do dia** ou pelo botão **Estudar o cronograma de hoje**, na página Cronograma. Estudo livre continua disponível.

- O início só acontece depois de salvar **Em andamento** no servidor.
- O foco vinculado usa exatamente a diferença entre início e fim da sessão do cronograma (por exemplo, 08:00–08:50 = 50 minutos). Essa duração fica somente para leitura nos ajustes; não altera a preferência do estudo livre. Pausa, retomada, conclusão e histórico preservam a duração escolhida, inclusive em revisões menores que dez minutos e blocos maiores que duas horas.
- Campos manuais aceitam apenas números inteiros e no máximo os dígitos do limite: foco 10–120 minutos, pausa curta 5–30 e pausa longa 10–60. A configuração recebida é normalizada e a API recusa valores fora dos limites ou campos extras.
- Ao pausar, o cartão mostra **Pausado** no temporizador atual; o acompanhamento salvo volta a **Pendente** enquanto aguarda retomada. Retomar salva **Em andamento** antes de continuar a contagem. Encerrar sem completar o foco também salva **Pendente**, independentemente do sucesso do registro de histórico.
- As gravações de pausa, retomada e encerramento são ordenadas, para uma resposta lenta não sobrescrever a situação mais recente. O cartão só apresenta **Em andamento** quando a ocorrência está efetivamente em foco neste temporizador; registros antigos sem foco ativo aparecem como pendentes.
- Ao terminar um Pomodoro vinculado, o registro de foco é salvo, a ocorrência passa automaticamente para **Concluído** e a lista reaparece. A conclusão corresponde ao ciclo de Pomodoro finalizado. Não há seleção manual de status.
- **Reagendar** altera data e horários de uma única ocorrência. Conflitos com outros estudos ou compromissos são recusados. A semana modelo é preservada.
- O progresso pertence à combinação sessão/data original. Concluir hoje não conclui a próxima semana.
- Dias vazios oferecem descanso e estudo livre. Pausas e compromissos não são apresentados como matérias para concluir.
- Durante o foco a lista permite consulta; a troca de sessão exige encerrar o foco. Ao terminar o descanso, uma nova sessão aguarda escolha do usuário.
- Se um foco atravessar a meia-noite, a conclusão automática abre o dia em que ele começou.
- Estudos de dias anteriores que ficaram em andamento também aparecem na lista atual, com a data indicada, para reagendar e retomar o foco mesmo depois de recarregar a página.

## Persistência

`cronograma_progresso` guarda apenas ocorrências que receberam uma ação, sem copiar o cronograma a cada visita. Registros novos só podem corresponder ao dia atual; ocorrências já existentes mantêm seu acompanhamento e reagendamento. As datas são interpretadas no fuso do navegador, com o relógio do servidor.

A API `/api/cronograma/dia` exige a própria sessão autenticada. A função `caipo_salvar_progresso_cronograma` só pode ser executada pelo servidor, verifica propriedade e valida conflitos sob bloqueio por usuário. A tabela tem RLS de leitura do proprietário e exclusão em cascata com a conta e o cronograma. Alterações devem continuar usando essa função, em vez de gravar diretamente na tabela.

Migrações: `20261030003128_cronograma_acompanhamento.sql`, `20261030004700_cronograma_conclusao_dia_anterior.sql` e `20261030005010_cronograma_ocorrencias_validas.sql`. Os scripts completos de instalação também contêm a versão final.

## Verificação

Testes automatizados em `tests/cronograma-acompanhamento.test.ts` e `tests/cronograma-dia-api.test.ts` cobrem o modelo por data, isolamento semanal, reagendamento, autenticação, validação, conflitos e respostas de erro.

Na verificação de navegador, as APIs foram simuladas para não alterar dados de usuários: escolha/início, checklist, pausa/retomada, conclusão única, quatro ciclos e descanso longo, mudança de status, conflito/reagendamento, cancelamento com resposta lenta, dia vazio, recuperação de falha, virada da meia-noite e larguras 320/375/896/1440. As migrações foram exercitadas em PostgreSQL local isolado, incluindo permissões, RLS, cascatas e datas inválidas.
