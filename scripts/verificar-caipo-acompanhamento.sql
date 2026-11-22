-- Run as administrator after applying the migration. No real user's data is used.
-- All disposable Auth/profile fixtures and mutations are rolled back.
BEGIN;
DO $periodos$
DECLARE caso RECORD;
BEGIN
  FOR caso IN SELECT * FROM (VALUES
    ('2026-10-31'::DATE,'2026-10-26'::DATE),
    ('2026-11-01'::DATE,'2026-10-26'::DATE),
    ('2026-11-02'::DATE,'2026-10-26'::DATE),
    ('2026-11-03'::DATE,'2026-10-26'::DATE),('2026-11-04'::DATE,'2026-10-26'::DATE),
    ('2026-11-05'::DATE,'2026-10-26'::DATE),('2026-11-06'::DATE,'2026-10-26'::DATE),
    ('2026-11-07'::DATE,'2026-11-02'::DATE),
    ('2027-01-02'::DATE,'2026-12-28'::DATE),
    ('2027-01-03'::DATE,'2026-12-28'::DATE),
    ('2027-01-04'::DATE,'2026-12-28'::DATE),
    ('2024-03-02'::DATE,'2024-02-26'::DATE),
    ('2024-03-03'::DATE,'2024-02-26'::DATE),
    ('2024-03-04'::DATE,'2024-02-26'::DATE)
  ) AS datas(hoje,esperado) LOOP
    IF public.caipo_semana_feedback(caso.hoje) IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'TESTE: período semanal incorreto para %',caso.hoje;
    END IF;
  END LOOP;
END;
$periodos$;
DO $teste$
DECLARE
  a UUID:=gen_random_uuid(); b UUID:=gen_random_uuid(); tz TEXT;
  hoje DATE; amanha INTEGER; cfg JSONB; sessoes JSONB; plano JSONB; plano_b JSONB;
  sa UUID; sb1 UUID; sb2 UUID; rotina JSONB; diario JSONB; semanal JSONB; resultado JSONB;
  resposta3 JSONB:='{"humor":"cansado","energia":"baixa","obstaculo":"ruido"}';
  resposta5 JSONB:='{"foco":"ruim","dificuldade":"cansaco","ponto_positivo":"aprendi","melhorar":"pausas","resumo_dia":"cansativo"}';
  resposta7 JSONB:='{"avaliacao":"5","cronograma":"parcial","rendeu":"Fisica","atencao":"Fisica","obstaculo":"tempo","conquista":"constancia","mudar":"reforco"}';
  foco JSONB; leve JSONB; revisao JSONB; sugestoes JSONB; inicio_config TIMESTAMPTZ;
BEGIN
  tz:=CASE WHEN EXTRACT(HOUR FROM clock_timestamp() AT TIME ZONE 'UTC')>20 THEN 'Pacific/Honolulu' ELSE 'UTC' END;
  hoje:=(clock_timestamp() AT TIME ZONE tz)::DATE; amanha:=(EXTRACT(DOW FROM hoje)::INTEGER+1)%7;
  IF has_function_privilege('anon','public.caipo_semana_feedback(date)','EXECUTE')
    OR has_function_privilege('authenticated','public.caipo_semana_feedback(date)','EXECUTE')
    OR has_function_privilege('anon','public.caipo_decidir_acompanhamento(uuid,uuid,text,boolean,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.caipo_decidir_acompanhamento(uuid,uuid,text,boolean,text)','EXECUTE') THEN
    RAISE EXCEPTION 'TESTE: clientes não podem executar mutações diretamente';
  END IF;
  INSERT INTO auth.users(id) VALUES(a),(b);
  INSERT INTO public.usuarios(id,nome,email,senha_hash) VALUES
    (a,'Teste acompanhamento A','teste-caipo-acompanhamento-'||a||'@example.invalid','sem-login'),
    (b,'Teste acompanhamento B','teste-caipo-acompanhamento-'||b||'@example.invalid','sem-login');
  cfg:=jsonb_build_object('nome','Plano teste','horario_acordar','00:00','horario_dormir','23:59',
    'dias_disponiveis',jsonb_build_array(0,1,2,3,4,5,6),'periodo_preferido','manha',
    'tempo_max_sem_pausa',50,'intervalo_entre_sessoes',15,'varias_materias_por_dia',true);
  sessoes:=jsonb_build_array(jsonb_build_object('materia','Fisica','dia_semana',EXTRACT(DOW FROM hoje)::INTEGER,
    'horario_inicio','23:00','horario_fim','23:50','tipo','estudo'));
  plano:=public.caipo_substituir_cronograma(a,cfg,sessoes);
  SELECT id INTO sa FROM public.cronograma_sessoes WHERE cronograma_id=(plano->>'id')::UUID;
  foco:=jsonb_build_object('id','pomodoro','titulo','Foco curto','motivo','Cansaço','descricao','Foco 20, pausas 10 e 20.',
    'acao',jsonb_build_object('tipo','pomodoro','antes',jsonb_build_object('tempo_foco',25,'tempo_pausa_curta',5,'tempo_pausa_longa',15,'sessoes_antes_pausa_longa',4),
      'depois',jsonb_build_object('tempo_foco',20,'tempo_pausa_curta',10,'tempo_pausa_longa',20,'sessoes_antes_pausa_longa',4)));
  leve:=jsonb_build_object('id','hoje-leve','titulo','Só hoje','motivo','Cansaço','descricao','Fisica de 23:00 a 23:25 hoje.',
    'acao',jsonb_build_object('tipo','encurtar_hoje','cronograma_id',plano->>'id','cronograma_atualizado_em',plano->>'updated_at','data',hoje,
      'sessoes',jsonb_build_array(jsonb_build_object('sessao_id',sa,'horario_inicio','23:00','horario_fim','23:50','novo_fim','23:25'))));
  revisao:=jsonb_build_object('id','reforco','titulo','Revisão','motivo','Dúvidas','descricao','Revisão semanal de Fisica das 10:00 às 10:25 no próximo dia disponível.',
    'acao',jsonb_build_object('tipo','adicionar_revisao','cronograma_id',plano->>'id','cronograma_atualizado_em',plano->>'updated_at',
      'materia','Fisica','dia_semana',amanha,'horario_inicio','10:00','horario_fim','10:25'));
  sugestoes:=jsonb_build_array(foco,leve,revisao);
  rotina:=public.caipo_salvar_acompanhamento(a,'rotina',hoje,resposta3,sugestoes,'Sugestões prontas.',tz);
  IF EXISTS(SELECT 1 FROM public.pomodoro_config WHERE usuario_id=a)
    OR EXISTS(SELECT 1 FROM public.cronograma_progresso WHERE usuario_id=a)
    OR (SELECT count(*) FROM public.cronograma_sessoes WHERE cronograma_id=(plano->>'id')::UUID)<>1 THEN
    RAISE EXCEPTION 'TESTE: responder não pode aplicar alterações';
  END IF;
  resultado:=public.caipo_salvar_acompanhamento(a,'rotina',hoje,resposta3,'[]','Não sobrescrever.',tz);
  IF resultado IS DISTINCT FROM rotina THEN RAISE EXCEPTION 'TESTE: submissão repetida alterou o relato'; END IF;
  BEGIN
    PERFORM public.caipo_decidir_acompanhamento(b,(rotina->>'id')::UUID,'pomodoro',true,tz);
    RAISE EXCEPTION 'TESTE: outra conta obteve acesso';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'CAIPO_NAO_ENCONTRADO' THEN RAISE; END IF; END;
  resultado:=public.caipo_decidir_acompanhamento(a,(rotina->>'id')::UUID,'hoje-leve',false,tz);
  IF resultado->'decisoes'->>'hoje-leve'<>'recusada' OR EXISTS(SELECT 1 FROM public.cronograma_progresso WHERE usuario_id=a) THEN
    RAISE EXCEPTION 'TESTE: recusar alterou o cronograma';
  END IF;
  BEGIN
    PERFORM public.caipo_decidir_acompanhamento(a,(rotina->>'id')::UUID,'hoje-leve',true,tz);
    RAISE EXCEPTION 'TESTE: decisão já registrada foi modificada';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'CAIPO_DECISAO_JA_REGISTRADA' THEN RAISE; END IF; END;
  resultado:=public.caipo_decidir_acompanhamento(a,(rotina->>'id')::UUID,'pomodoro',true,tz);
  SELECT updated_at INTO inicio_config FROM public.pomodoro_config WHERE usuario_id=a;
  IF resultado->'decisoes'->>'pomodoro'<>'aplicada' OR NOT EXISTS(SELECT 1 FROM public.pomodoro_config
      WHERE usuario_id=a AND tempo_foco=20 AND tempo_pausa_curta=10 AND tempo_pausa_longa=20) THEN
    RAISE EXCEPTION 'TESTE: aceite não aplicou config';
  END IF;
  PERFORM public.caipo_decidir_acompanhamento(a,(rotina->>'id')::UUID,'pomodoro',true,tz);
  IF (SELECT updated_at FROM public.pomodoro_config WHERE usuario_id=a) IS DISTINCT FROM inicio_config THEN
    RAISE EXCEPTION 'TESTE: repetição do aceite não foi idempotente';
  END IF;
  resultado:=public.caipo_salvar_acompanhamento(a,'rotina',hoje,resposta3,jsonb_build_array(revisao),'Recalculado.',tz,true);
  IF resultado->'decisoes'->>'pomodoro'<>'aplicada' OR resultado->'decisoes'->>'hoje-leve'<>'recusada'
    OR jsonb_array_length(resultado->'sugestoes')<>3 THEN
    RAISE EXCEPTION 'TESTE: recalcular perdeu decisões';
  END IF;
  diario:=public.caipo_salvar_acompanhamento(a,'diario',hoje,resposta5,jsonb_build_array(leve),'Rotina de hoje.',tz);
  resultado:=public.caipo_decidir_acompanhamento(a,(diario->>'id')::UUID,'hoje-leve',true,tz);
  IF NOT EXISTS(SELECT 1 FROM public.cronograma_progresso WHERE usuario_id=a AND sessao_id=sa
      AND data_original=hoje AND data_agendada=hoje AND horario_fim='23:25')
    OR (SELECT horario_fim FROM public.cronograma_sessoes WHERE id=sa)<>'23:50' THEN
    RAISE EXCEPTION 'TESTE: o ajuste diário alterou a semana modelo';
  END IF;
  semanal:=public.caipo_salvar_acompanhamento(a,'semanal',public.caipo_semana_feedback(hoje),resposta7,jsonb_build_array(revisao),'Reforço da semana.',tz);
  resultado:=public.caipo_decidir_acompanhamento(a,(semanal->>'id')::UUID,'reforco',true,tz);
  IF (SELECT count(*) FROM public.cronograma_sessoes WHERE cronograma_id=(plano->>'id')::UUID AND tipo='revisao' AND dia_semana=amanha)<>1 THEN
    RAISE EXCEPTION 'TESTE: reforço não foi adicionado';
  END IF;
  PERFORM public.caipo_decidir_acompanhamento(a,(semanal->>'id')::UUID,'reforco',true,tz);
  IF (SELECT count(*) FROM public.cronograma_sessoes WHERE cronograma_id=(plano->>'id')::UUID AND tipo='revisao')<>1 THEN
    RAISE EXCEPTION 'TESTE: reforço duplicado';
  END IF;
  BEGIN
    PERFORM public.caipo_decidir_acompanhamento(a,(rotina->>'id')::UUID,'reforco',true,tz);
    RAISE EXCEPTION 'TESTE: snapshot antigo foi aplicado';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'CAIPO_CONTEXTO_ALTERADO' THEN RAISE; END IF; END;
  -- A second user proves that a later invalid item rolls back earlier batch changes.
  sessoes:=jsonb_build_array(
    jsonb_build_object('materia','A','dia_semana',EXTRACT(DOW FROM hoje)::INTEGER,'horario_inicio','21:00','horario_fim','21:50','tipo','estudo'),
    jsonb_build_object('materia','B','dia_semana',EXTRACT(DOW FROM hoje)::INTEGER,'horario_inicio','22:05','horario_fim','22:55','tipo','estudo'));
  plano_b:=public.caipo_substituir_cronograma(b,cfg,sessoes);
  SELECT id INTO sb1 FROM public.cronograma_sessoes WHERE cronograma_id=(plano_b->>'id')::UUID AND materia='A';
  SELECT id INTO sb2 FROM public.cronograma_sessoes WHERE cronograma_id=(plano_b->>'id')::UUID AND materia='B';
  leve:=jsonb_set(leve,'{acao}',jsonb_build_object('tipo','encurtar_hoje','cronograma_id',plano_b->>'id','cronograma_atualizado_em',plano_b->>'updated_at','data',hoje,
    'sessoes',jsonb_build_array(jsonb_build_object('sessao_id',sb1,'horario_inicio','21:00','horario_fim','21:50','novo_fim','21:25'),
      jsonb_build_object('sessao_id',sb2,'horario_inicio','22:05','horario_fim','22:55','novo_fim','22:30'))));
  rotina:=public.caipo_salvar_acompanhamento(b,'rotina',hoje,resposta3,jsonb_build_array(leve),'Lote seguro.',tz);
  INSERT INTO public.cronograma_progresso(usuario_id,cronograma_id,sessao_id,data_original,status)
    VALUES(b,(plano_b->>'id')::UUID,sb2,hoje,'concluido');
  BEGIN
    PERFORM public.caipo_decidir_acompanhamento(b,(rotina->>'id')::UUID,'hoje-leve',true,tz);
    RAISE EXCEPTION 'TESTE: sessão concluída foi ajustada';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'CAIPO_CONTEXTO_ALTERADO' THEN RAISE; END IF; END;
  IF EXISTS(SELECT 1 FROM public.cronograma_progresso WHERE sessao_id=sb1)
    OR (SELECT status FROM public.cronograma_progresso WHERE sessao_id=sb2)<>'concluido' THEN
    RAISE EXCEPTION 'TESTE: rollback do lote incompleto';
  END IF;
  BEGIN
    PERFORM public.caipo_salvar_acompanhamento(b,'diario',hoje-1,resposta5,'[]','Expirado.',tz);
    RAISE EXCEPTION 'TESTE: período antigo foi aceito';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'CAIPO_PERIODO_EXPIRADO' THEN RAISE; END IF; END;
END;
$teste$;
ROLLBACK;
SELECT jsonb_build_object('consentimento',true,'recusa_sem_efeito',true,'idempotencia',true,
  'mesmo_feedback_sabado_ate_sexta',true,'recuperacao_mes_ano_bissexto',true,
  'config_aplicada',true,'somente_hoje',true,'revisao_real',true,'contexto_obsoleto_bloqueado',true,
  'sessao_concluida_protegida',true,'rollback_de_lote',true,'isolamento_de_contas',true,
  'periodo_expirado_bloqueado',true,'dados_de_teste_persistidos',false) AS verificacao;
