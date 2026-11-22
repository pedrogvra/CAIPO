# Limites de flashcards

Cada conta pode manter **50 flashcards** e criar até **10 por envio**, com **60 segundos entre envios concluídos**. Perguntas aceitam até **200 caracteres** e respostas até **600**. Matérias continuam com até 80 caracteres.

A migração `supabase-migrations/20261028235404_flashcards_limites_intervalo.sql` atualiza a quota e adiciona o controle de intervalo, também presente nos dois scripts de instalação. A alteração já foi aplicada ao projeto Supabase conectado.

- O gatilho de quota usa trava transacional por proprietário e conta até 50 cartões no índice existente. Edições do mesmo proprietário não consomem vagas nem aguardam intervalo.
- O gatilho de criação executa uma vez por instrução, aceita até dez cartões e registra a próxima criação permitida. Todo o lote e seu intervalo são revertidos se qualquer validação falhar.
- A tabela `flashcards_criacao` guarda somente um registro por conta. RLS permite ler apenas o próprio registro, sem permissão para inserir, alterar ou excluir o controle. O gatilho interno escreve como `SECURITY DEFINER`, com `search_path` vazio e execução pública revogada.
- O mesmo bloqueio funciona com o servidor usando `service_role`, em várias abas e após recarregar. A API devolve HTTP 429 e `Retry-After` durante a espera. O formulário mantém os rascunhos e mostra a contagem regressiva.
- Excluir cartões libera vagas, mas não zera o intervalo. A exclusão da conta remove os cartões e o controle em cascata.
- Cartões antigos acima de 50 ou com textos maiores permanecem disponíveis para estudo e exclusão. Novas criações exigem vagas; edições devem respeitar os limites atuais. A restrição de texto `NOT VALID` evita apagar ou truncar conteúdo antigo.

## Verificação

21 verificações locais com PGlite cobriram quota, lote de dez, rejeição integral de onze, intervalo entre envios, regras de acesso, edição durante a espera, limites exatos de texto, preservação de conteúdo antigo e exclusão em cascata. A trava entre transações usa a visibilidade de funções `VOLATILE` em `READ COMMITTED`, como no PostgREST; o PGlite não simula duas conexões simultâneas.
