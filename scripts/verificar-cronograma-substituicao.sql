-- Executar como administrador depois de aplicar a migration de substituição.
-- Todos os IDs e e-mails são exclusivos; o ROLLBACK final remove os dados de teste.
-- Não exclui usuários ou cronogramas preexistentes, nem altera triggers/permissões.
BEGIN;
DO $verificacao$
DECLARE
  usuario_a UUID := pg_catalog.gen_random_uuid();
  usuario_b UUID := pg_catalog.gen_random_uuid();
  inexistente UUID := pg_catalog.gen_random_uuid();
  config JSONB := '{"nome":"Auditoria inicial","horario_acordar":"06:00","horario_dormir":"23:00","dias_disponiveis":[1,2],"periodo_preferido":"manha","tempo_max_sem_pausa":50,"intervalo_entre_sessoes":15,"varias_materias_por_dia":true}';
  sessoes JSONB := '[{"materia":"Física","dia_semana":1,"horario_inicio":"08:00","horario_fim":"08:25","tipo":"estudo"},{"materia":"Redação","dia_semana":1,"horario_inicio":"08:40","horario_fim":"09:05","tipo":"revisao"}]';
  substitutas JSONB := '[{"materia":"Biologia","dia_semana":2,"horario_inicio":"10:00","horario_fim":"10:50","tipo":"estudo"}]';
  antigo UUID;
  rascunho UUID;
  outro_antigo UUID;
  plano_b UUID;
  novo UUID;
  revertido UUID;
  sessao_a UUID;
  sessao_b UUID;
  sessao_rascunho UUID;
  sessao_legada UUID;
  novo_registro JSONB;
  invalido JSONB;
  invalidos INTEGER := 0;
BEGIN
  IF pg_catalog.has_function_privilege('anon','public.caipo_substituir_cronograma(uuid,jsonb,jsonb)','EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated','public.caipo_substituir_cronograma(uuid,jsonb,jsonb)','EXECUTE')
    OR NOT pg_catalog.has_function_privilege('service_role','public.caipo_substituir_cronograma(uuid,jsonb,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'AUDITORIA: permissões da RPC incorretas';
  END IF;

  -- A tabela pública possui FK para o Auth no projeto real. Estes IDs sem
  -- credenciais existem somente nesta transação, que termina em ROLLBACK.
  INSERT INTO auth.users (id) VALUES (usuario_a),(usuario_b);
  INSERT INTO public.usuarios (id,nome,email,senha_hash) VALUES
    (usuario_a,'Auditoria cronograma A','audit-cronograma-'||usuario_a::TEXT||'@example.invalid','audit-no-login'),
    (usuario_b,'Auditoria cronograma B','audit-cronograma-'||usuario_b::TEXT||'@example.invalid','audit-no-login');

  antigo := (public.caipo_substituir_cronograma(usuario_a,config,sessoes)->>'id')::UUID;
  plano_b := (public.caipo_substituir_cronograma(usuario_b,config,sessoes)->>'id')::UUID;
  SELECT id INTO sessao_a FROM public.cronograma_sessoes WHERE cronograma_id=antigo ORDER BY id LIMIT 1;
  SELECT id INTO sessao_b FROM public.cronograma_sessoes WHERE cronograma_id=plano_b ORDER BY id LIMIT 1;
  INSERT INTO public.cronograma_progresso (usuario_id,cronograma_id,sessao_id,data_original,status) VALUES
    (usuario_a,antigo,sessao_a,CURRENT_DATE,'concluido'),
    (usuario_b,plano_b,sessao_b,CURRENT_DATE,'concluido');
  INSERT INTO public.pomodoro_sessoes (usuario_id,materia_nome,duracao_planejada,duracao_real,status)
    VALUES (usuario_a,'Histórico preservado',25,25,'concluida');
  INSERT INTO public.historico_diario (usuario_id,data,tempo_total,sessoes_concluidas)
    VALUES (usuario_a,CURRENT_DATE::TEXT,25,1);

  -- Simula resíduos antigos: outro publicado e um rascunho com suas dependências.
  INSERT INTO public.cronogramas (usuario_id,nome,updated_at)
    VALUES (usuario_a,'Rascunho de teste',NULL) RETURNING id INTO rascunho;
  INSERT INTO public.cronogramas (usuario_id,nome)
    VALUES (usuario_a,'Publicado legado de teste') RETURNING id INTO outro_antigo;
  INSERT INTO public.cronograma_sessoes (cronograma_id,materia,dia_semana,horario_inicio,horario_fim,tipo)
    VALUES (rascunho,'Rascunho',1,'08:00','08:25','estudo') RETURNING id INTO sessao_rascunho;
  INSERT INTO public.cronograma_sessoes (cronograma_id,materia,dia_semana,horario_inicio,horario_fim,tipo)
    VALUES (outro_antigo,'Legado',1,'08:00','08:25','estudo') RETURNING id INTO sessao_legada;
  INSERT INTO public.cronograma_progresso (usuario_id,cronograma_id,sessao_id,data_original,status) VALUES
    (usuario_a,rascunho,sessao_rascunho,CURRENT_DATE,'pendente'),
    (usuario_a,outro_antigo,sessao_legada,CURRENT_DATE,'pendente');

  novo_registro := public.caipo_substituir_cronograma_com_materias(
    usuario_a, config||'{"nome":"Auditoria substituída"}'::JSONB, substitutas,
    '[{"nome":"Biologia","peso_prioridade":10,"cor":"#1E55A8"}]'::JSONB
  );
  novo := (novo_registro->>'id')::UUID;
  IF novo_registro->>'usuario_id' <> usuario_a::TEXT OR novo_registro->>'updated_at' IS NULL
    OR novo_registro->>'nome' <> 'Auditoria substituída'
    OR (SELECT count(*) FROM public.cronogramas WHERE usuario_id=usuario_a) <> 1
    OR EXISTS (SELECT 1 FROM public.cronogramas WHERE id IN (antigo,rascunho,outro_antigo))
    OR EXISTS (SELECT 1 FROM public.cronograma_sessoes WHERE cronograma_id IN (antigo,rascunho,outro_antigo))
    OR EXISTS (SELECT 1 FROM public.cronograma_progresso WHERE cronograma_id IN (antigo,rascunho,outro_antigo))
    OR (SELECT count(*) FROM public.cronograma_sessoes
      WHERE usuario_id=usuario_a AND cronograma_id IS NULL AND cronograma_origem_id IN (antigo,rascunho,outro_antigo)) <> 4
    OR (SELECT count(*) FROM public.cronograma_progresso
      WHERE usuario_id=usuario_a AND cronograma_id IS NULL AND sessao_id IN (sessao_a,sessao_rascunho,sessao_legada)) <> 3
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_progresso
      WHERE sessao_id=sessao_a AND status='concluido' AND data_original=CURRENT_DATE)
    OR (SELECT count(*) FROM public.cronograma_sessoes WHERE cronograma_id=novo AND materia='Biologia') <> 1 THEN
    RAISE EXCEPTION 'AUDITORIA: substituição incompleta ou histórico não preservado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cronogramas WHERE id=plano_b AND usuario_id=usuario_b)
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_sessoes WHERE id=sessao_b AND cronograma_id=plano_b)
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_progresso WHERE sessao_id=sessao_b AND cronograma_id=plano_b)
    OR (SELECT count(*) FROM public.pomodoro_sessoes WHERE usuario_id=usuario_a) <> 1
    OR (SELECT count(*) FROM public.historico_diario WHERE usuario_id=usuario_a) <> 1 THEN
    RAISE EXCEPTION 'AUDITORIA: dados de outra conta ou histórico pessoal foram alterados';
  END IF;

  -- Cada erro deve preservar exatamente o cronograma anterior.
  FOR invalido IN SELECT valor FROM pg_catalog.jsonb_array_elements(pg_catalog.jsonb_build_array(
    '[]'::JSONB,'{}'::JSONB,
    '[{"materia":"Inválida","dia_semana":7,"horario_inicio":"08:00","horario_fim":"08:25","tipo":"estudo"}]'::JSONB,
    '[{"materia":"Inválida","dia_semana":1,"horario_inicio":"25:00","horario_fim":"25:25","tipo":"estudo"}]'::JSONB,
    '[{"materia":"Só pausa","dia_semana":1,"horario_inicio":"08:00","horario_fim":"08:25","tipo":"pausa"}]'::JSONB,
    '[{"materia":"Sobreposição A","dia_semana":1,"horario_inicio":"08:00","horario_fim":"08:25","tipo":"estudo"},{"materia":"Sobreposição B","dia_semana":1,"horario_inicio":"08:20","horario_fim":"08:45","tipo":"estudo"}]'::JSONB,
    '[{"materia":"Intervalo A","dia_semana":1,"horario_inicio":"08:00","horario_fim":"08:25","tipo":"estudo"},{"materia":"Intervalo B","dia_semana":1,"horario_inicio":"08:30","horario_fim":"08:55","tipo":"estudo"}]'::JSONB
  )) AS casos(valor) LOOP
    BEGIN
      PERFORM public.caipo_substituir_cronograma(usuario_a,config,invalido);
      RAISE EXCEPTION 'AUDITORIA: sessões inválidas foram aceitas';
    EXCEPTION WHEN SQLSTATE 'P0001' THEN
      IF SQLERRM <> 'CRONOGRAMA_DADOS_INVALIDOS' THEN RAISE; END IF;
      invalidos := invalidos + 1;
    END;
    IF (SELECT count(*) FROM public.cronogramas WHERE usuario_id=usuario_a) <> 1
      OR NOT EXISTS (SELECT 1 FROM public.cronogramas WHERE id=novo) THEN
      RAISE EXCEPTION 'AUDITORIA: um erro apagou o cronograma anterior';
    END IF;
  END LOOP;

  BEGIN
    PERFORM public.caipo_substituir_cronograma(inexistente,config,sessoes);
    RAISE EXCEPTION 'AUDITORIA: usuário inexistente aceito';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  -- Um erro externo após a operação reverte inclusive o arquivamento.
  SELECT id INTO sessao_a FROM public.cronograma_sessoes WHERE cronograma_id=novo LIMIT 1;
  INSERT INTO public.cronograma_progresso (usuario_id,cronograma_id,sessao_id,data_original,status)
    VALUES (usuario_a,novo,sessao_a,CURRENT_DATE,'concluido');
  BEGIN
    revertido := (public.caipo_substituir_cronograma(usuario_a,config,sessoes)->>'id')::UUID;
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='AUDITORIA_REVERTER_SUBTRANSACAO';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'AUDITORIA_REVERTER_SUBTRANSACAO' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.cronogramas WHERE usuario_id=usuario_a) <> 1
    OR NOT EXISTS (SELECT 1 FROM public.cronogramas WHERE id=novo)
    OR EXISTS (SELECT 1 FROM public.cronogramas WHERE id=revertido)
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_sessoes WHERE id=sessao_a AND cronograma_id=novo)
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_progresso WHERE sessao_id=sessao_a AND cronograma_id=novo) THEN
    RAISE EXCEPTION 'AUDITORIA: rollback não restaurou cronograma e dependências';
  END IF;

  IF NOT public.caipo_exclusao_conta_pronta() THEN
    RAISE EXCEPTION 'AUDITORIA: vínculos para excluir a conta incompletos';
  END IF;
  DELETE FROM auth.users WHERE id=usuario_a;
  IF EXISTS (SELECT 1 FROM public.cronograma_sessoes WHERE usuario_id=usuario_a)
    OR EXISTS (SELECT 1 FROM public.cronograma_progresso WHERE usuario_id=usuario_a)
    OR NOT EXISTS (SELECT 1 FROM public.cronograma_sessoes WHERE id=sessao_b AND usuario_id=usuario_b) THEN
    RAISE EXCEPTION 'AUDITORIA: exclusão da conta não removeu apenas seu próprio histórico';
  END IF;
  RAISE NOTICE 'CAIPO_AUDITORIA: %', pg_catalog.jsonb_build_object(
    'substituicao_completa',TRUE,'sessoes_e_progresso_preservados',TRUE,'rascunhos_removidos',TRUE,
    'isolamento_entre_contas',TRUE,'historico_pessoal_preservado',TRUE,
    'entradas_invalidas_recusadas',invalidos,'usuario_inexistente_recusado',TRUE,'rollback_completo',TRUE);
END;
$verificacao$;
ROLLBACK;
SELECT pg_catalog.jsonb_build_object(
  'substituicao_completa',TRUE,'sessoes_e_progresso_preservados',TRUE,
  'rascunhos_removidos',TRUE,'isolamento_entre_contas',TRUE,
  'historico_pessoal_preservado',TRUE,'entradas_invalidas_recusadas',7,
  'usuario_inexistente_recusado',TRUE,'rollback_completo',TRUE,
  'dados_de_teste_persistidos',FALSE
) AS auditoria;
