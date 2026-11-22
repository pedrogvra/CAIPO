# Auditoria da substituição do cronograma

Revisão de 31/10/2026. Criação e edição usam o mesmo `POST /api/cronograma`.

## Resultado da inspeção do banco

No projeto Caipo, a consulta inicial encontrou 20 cronogramas, nenhum rascunho abandonado, nenhuma conta com vários cronogramas publicados e nenhum registro órfão de sessão ou progresso. O catálogo confirmou `ON DELETE CASCADE` de cronogramas para sessões e progresso, e de sessões para progresso.

Apesar de o banco estar limpo, o código anterior podia deixar registros antigos: publicava o novo cronograma por chamadas REST separadas e tratava erros de exclusão apenas como logs. Também ignorava rascunhos anteriores e permitia duas publicações simultâneas. Um teste antigo considerava correto retornar sucesso mesmo com falha na limpeza.

## Correção

O servidor chama `caipo_substituir_cronograma(p_usuario_id,p_config,p_sessoes)`. A função só pode ser executada pelo servidor (`service_role`), usa `SECURITY INVOKER` com `search_path` vazio e valida os dados recebidos. A autenticação e a conclusão do questionário continuam verificadas pela rota.

Uma trava transacional por usuário, compartilhada com a atualização de progresso, serializa gravações concorrentes. A função insere o novo cronograma e todas as sessões, remove todos os planos anteriores dessa conta (incluindo rascunhos) e confirma tudo na mesma transação. As sessões antigas mantêm o ID, o dono e o ID do cronograma de origem. O progresso mantém o vínculo com sua sessão, a data e o status. A troca desvincula o histórico do plano ativo. A exclusão da própria conta mantém a limpeza de todos os registros da conta. Qualquer erro desfaz a substituição, preservando o plano anterior.

O caminho de conexão direta ao Postgres também usa transação e a mesma trava. Não há alterações na geração da semana nem no formulário.

Desde 21/11/2026, o formulário envia as matérias selecionadas e as sessões na mesma requisição. A função `caipo_substituir_cronograma_com_materias` reutiliza a transação de substituição e atualiza a lista de matérias da conta antes de confirmar. Matérias escolhidas novamente conservam seu ID. Matérias omitidas e duplicatas antigas da mesma conta saem ao salvar. Em caso de falha, o plano e as matérias anteriores são preservados. Pomodoros realizados, frequência, ofensiva e histórico pessoal continuam preservados.

## Verificação

- `tests/cronograma-persistence.test.ts`: validação, autenticação, resposta da função, falhas com rollback, exclusão de planos/rascunhos, isolamento e trava na conexão direta.
- `scripts/check-cronograma-replacement.cjs` testa a preservação do histórico e quatro rodadas de gravações simultâneas. A verificação manual exige `CAIPO_TESTE_INTEGRACAO=1` e usa contas temporárias bloqueadas que são removidas em `finally`.
- O teste SQL isolado usa `BEGIN/ROLLBACK`, sem persistir as estruturas temporárias.

A migration aplicada no projeto é `20261101011749_cronograma_substituicao_atomica.sql`. O catálogo confirmou `SECURITY INVOKER`, `search_path` vazio e execução negada a `anon`/`authenticated`, liberada somente ao servidor.

Resultado: 2.718 testes automatizados aprovados, 16 verificações na integração REST (incluindo quatro rodadas simultâneas) e teste SQL com substituição completa, cascatas, sete entradas inválidas e rollback aprovado. TypeScript, ESLint e sincronização dos scripts SQL também passaram.

A consulta final confirmou os mesmos 20 cronogramas, zero duplicados, rascunhos, sessões órfãs ou progressos órfãos. Não restaram contas/perfis temporários. Nenhum cronograma de usuário real foi apagado durante os testes.
