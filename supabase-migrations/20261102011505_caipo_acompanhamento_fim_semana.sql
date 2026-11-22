BEGIN;

-- A response on Monday still evaluates the preceding week. Outside this
-- Saturday/Sunday/Monday window there is no writable weekly period.
CREATE OR REPLACE FUNCTION public.caipo_semana_feedback(p_hoje DATE)
RETURNS DATE LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=''
AS $semana$
  SELECT CASE WHEN EXTRACT(ISODOW FROM p_hoje)::INTEGER IN (1,6,7)
    THEN p_hoje-(EXTRACT(ISODOW FROM p_hoje)::INTEGER-1)
      -CASE WHEN EXTRACT(ISODOW FROM p_hoje)::INTEGER=1 THEN 7 ELSE 0 END
    ELSE NULL END;
$semana$;
REVOKE ALL ON FUNCTION public.caipo_semana_feedback(DATE) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_semana_feedback(DATE) TO service_role;

CREATE OR REPLACE FUNCTION public.caipo_salvar_acompanhamento(
  p_usuario_id UUID,p_tipo TEXT,p_periodo DATE,p_respostas JSONB,p_sugestoes JSONB,
  p_resumo TEXT,p_time_zone TEXT,p_atualizar BOOLEAN DEFAULT FALSE
) RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $salvar$
DECLARE
  hoje DATE; esperado DATE; salvo public.caipo_acompanhamentos%ROWTYPE;
  sugestao JSONB; novas JSONB; preservadas JSONB;
BEGIN
  IF p_usuario_id IS NULL OR p_tipo IS NULL OR p_tipo NOT IN ('rotina','diario','semanal')
    OR p_atualizar IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_time_zone) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1128352078,pg_catalog.hashtext(p_usuario_id::TEXT));
  hoje := pg_catalog.timezone(p_time_zone,pg_catalog.clock_timestamp())::DATE;
  esperado := CASE WHEN p_tipo='semanal' THEN public.caipo_semana_feedback(hoje) ELSE hoje END;
  IF p_periodo IS DISTINCT FROM esperado THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_PERIODO_EXPIRADO';
  END IF;
  IF pg_catalog.jsonb_typeof(p_respostas) IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(p_sugestoes) IS DISTINCT FROM 'array'
    OR p_resumo IS NULL OR pg_catalog.char_length(p_resumo) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
  END IF;
  IF pg_catalog.jsonb_array_length(p_sugestoes)>3
    OR pg_catalog.octet_length(p_respostas::TEXT)>8192 OR pg_catalog.octet_length(p_sugestoes::TEXT)>200000
    OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(p_respostas)) NOT BETWEEN 3 AND 7
    OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_each(p_respostas) AS r(chave,valor)
      WHERE pg_catalog.char_length(chave)>40 OR pg_catalog.jsonb_typeof(valor)<>'string' OR pg_catalog.char_length(valor#>>'{}') NOT BETWEEN 1 AND 120)
    OR (SELECT count(DISTINCT s.valor->>'id') FROM pg_catalog.jsonb_array_elements(p_sugestoes) AS s(valor))<>pg_catalog.jsonb_array_length(p_sugestoes) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
  END IF;
  FOR sugestao IN SELECT valor FROM pg_catalog.jsonb_array_elements(p_sugestoes) AS s(valor) LOOP
    IF pg_catalog.jsonb_typeof(sugestao) IS DISTINCT FROM 'object'
      OR sugestao->>'id' IS NULL OR sugestao->>'id' NOT IN ('pomodoro','hoje-leve','reforco')
      OR pg_catalog.jsonb_typeof(sugestao->'titulo') IS DISTINCT FROM 'string'
      OR pg_catalog.char_length(sugestao->>'titulo') NOT BETWEEN 1 AND 200
      OR pg_catalog.jsonb_typeof(sugestao->'motivo') IS DISTINCT FROM 'string'
      OR pg_catalog.char_length(sugestao->>'motivo') NOT BETWEEN 1 AND 1500
      OR pg_catalog.jsonb_typeof(sugestao->'descricao') IS DISTINCT FROM 'string'
      OR pg_catalog.char_length(sugestao->>'descricao') NOT BETWEEN 1 AND 12000
      OR pg_catalog.jsonb_typeof(sugestao->'acao') IS DISTINCT FROM 'object'
      OR sugestao->'acao'->>'tipo' IS NULL
      OR sugestao->'acao'->>'tipo' NOT IN ('pomodoro','encurtar_hoje','adicionar_revisao') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
    END IF;
  END LOOP;
  DELETE FROM public.caipo_acompanhamentos WHERE usuario_id=p_usuario_id AND periodo<hoje-90;
  SELECT * INTO salvo FROM public.caipo_acompanhamentos WHERE usuario_id=p_usuario_id AND tipo=p_tipo AND periodo=p_periodo FOR UPDATE;
  IF FOUND THEN
    IF NOT p_atualizar THEN RETURN pg_catalog.to_jsonb(salvo); END IF;
    IF salvo.respostas IS DISTINCT FROM p_respostas THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_RESPOSTAS_DIVERGENTES';
    END IF;
    SELECT COALESCE(pg_catalog.jsonb_agg(s.valor ORDER BY s.ordem),'[]'::JSONB) INTO preservadas
      FROM pg_catalog.jsonb_array_elements(salvo.sugestoes) WITH ORDINALITY AS s(valor,ordem)
      WHERE salvo.decisoes ? (s.valor->>'id');
    SELECT COALESCE(pg_catalog.jsonb_agg(s.valor ORDER BY s.ordem),'[]'::JSONB) INTO novas
      FROM pg_catalog.jsonb_array_elements(p_sugestoes) WITH ORDINALITY AS s(valor,ordem)
      WHERE NOT (salvo.decisoes ? (s.valor->>'id'));
    UPDATE public.caipo_acompanhamentos SET sugestoes=preservadas||novas,resumo=p_resumo,atualizado_em=pg_catalog.clock_timestamp()
      WHERE id=salvo.id RETURNING * INTO salvo;
  ELSE
    IF p_atualizar THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_NAO_ENCONTRADO'; END IF;
    INSERT INTO public.caipo_acompanhamentos(usuario_id,tipo,periodo,respostas,sugestoes,resumo)
      VALUES(p_usuario_id,p_tipo,p_periodo,p_respostas,p_sugestoes,p_resumo) RETURNING * INTO salvo;
  END IF;
  RETURN pg_catalog.to_jsonb(salvo);
END;
$salvar$;

CREATE OR REPLACE FUNCTION public.caipo_decidir_acompanhamento(
  p_usuario_id UUID,p_id UUID,p_sugestao_id TEXT,p_aceitar BOOLEAN,p_time_zone TEXT
) RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $decidir$
DECLARE
  relato public.caipo_acompanhamentos%ROWTYPE; plano public.cronogramas%ROWTYPE;
  config public.pomodoro_config%ROWTYPE; sessao public.cronograma_sessoes%ROWTYPE;
  sugestao JSONB; acao JSONB; item JSONB; antes JSONB; depois JSONB; atual JSONB;
  instante TIMESTAMP; hoje DATE; esperado DATE; destino DATE; agora INTEGER;
  inicio INTEGER; fim INTEGER; novo_fim INTEGER; dia INTEGER; intervalo INTEGER;
  decisao TEXT; campo TEXT; valor_config INTEGER; minimo INTEGER; maximo INTEGER;
BEGIN
  IF p_usuario_id IS NULL OR p_id IS NULL OR p_aceitar IS NULL OR p_sugestao_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_time_zone) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
  END IF;
  decisao := CASE WHEN p_aceitar THEN 'aplicada' ELSE 'recusada' END;
  PERFORM pg_catalog.pg_advisory_xact_lock(1128352078,pg_catalog.hashtext(p_usuario_id::TEXT));
  instante := pg_catalog.timezone(p_time_zone,pg_catalog.clock_timestamp());
  hoje := instante::DATE; agora := EXTRACT(HOUR FROM instante)::INTEGER*60+EXTRACT(MINUTE FROM instante)::INTEGER;
  SELECT * INTO relato FROM public.caipo_acompanhamentos WHERE id=p_id AND usuario_id=p_usuario_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_NAO_ENCONTRADO'; END IF;
  SELECT s.valor INTO sugestao FROM pg_catalog.jsonb_array_elements(relato.sugestoes) AS s(valor) WHERE s.valor->>'id'=p_sugestao_id;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_SUGESTAO_NAO_ENCONTRADA'; END IF;
  IF relato.decisoes ? p_sugestao_id THEN
    IF relato.decisoes->>p_sugestao_id=decisao THEN RETURN pg_catalog.to_jsonb(relato); END IF;
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DECISAO_JA_REGISTRADA';
  END IF;
  esperado := CASE WHEN relato.tipo='semanal' THEN public.caipo_semana_feedback(hoje) ELSE hoje END;
  IF relato.periodo IS DISTINCT FROM esperado THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_PERIODO_EXPIRADO'; END IF;
  IF p_aceitar THEN
    acao := sugestao->'acao';
    IF acao->>'tipo'='pomodoro' THEN
      antes := acao->'antes'; depois := acao->'depois';
      IF pg_catalog.jsonb_typeof(antes) IS DISTINCT FROM 'object' OR pg_catalog.jsonb_typeof(depois) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
      END IF;
      IF (SELECT count(*) FROM pg_catalog.jsonb_object_keys(antes))<>4 OR (SELECT count(*) FROM pg_catalog.jsonb_object_keys(depois))<>4 THEN
        RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
      END IF;
      FOREACH campo IN ARRAY ARRAY['tempo_foco','tempo_pausa_curta','tempo_pausa_longa','sessoes_antes_pausa_longa'] LOOP
        minimo := CASE campo WHEN 'tempo_foco' THEN 10 WHEN 'tempo_pausa_curta' THEN 5 WHEN 'tempo_pausa_longa' THEN 10 ELSE 1 END;
        maximo := CASE campo WHEN 'tempo_foco' THEN 120 WHEN 'tempo_pausa_curta' THEN 30 WHEN 'tempo_pausa_longa' THEN 60 ELSE 12 END;
        IF pg_catalog.jsonb_typeof(antes->campo) IS DISTINCT FROM 'number' OR pg_catalog.jsonb_typeof(depois->campo) IS DISTINCT FROM 'number'
          OR antes->>campo !~ '^[0-9]{1,3}$' OR depois->>campo !~ '^[0-9]{1,3}$' THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
        END IF;
        valor_config := (depois->>campo)::INTEGER;
        IF valor_config NOT BETWEEN minimo AND maximo OR (antes->>campo)::INTEGER NOT BETWEEN minimo AND maximo THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
        END IF;
      END LOOP;
      SELECT * INTO config FROM public.pomodoro_config WHERE usuario_id=p_usuario_id FOR UPDATE;
      atual := pg_catalog.jsonb_build_object(
        'tempo_foco',GREATEST(10,LEAST(120,COALESCE(config.tempo_foco,25))),
        'tempo_pausa_curta',GREATEST(5,LEAST(30,COALESCE(config.tempo_pausa_curta,5))),
        'tempo_pausa_longa',GREATEST(10,LEAST(60,COALESCE(config.tempo_pausa_longa,15))),
        'sessoes_antes_pausa_longa',GREATEST(1,LEAST(12,COALESCE(config.sessoes_antes_pausa_longa,4))));
      IF atual IS DISTINCT FROM antes THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO'; END IF;
      INSERT INTO public.pomodoro_config(usuario_id,tempo_foco,tempo_pausa_curta,tempo_pausa_longa,sessoes_antes_pausa_longa,updated_at)
        VALUES(p_usuario_id,(depois->>'tempo_foco')::INTEGER,(depois->>'tempo_pausa_curta')::INTEGER,
          (depois->>'tempo_pausa_longa')::INTEGER,(depois->>'sessoes_antes_pausa_longa')::INTEGER,pg_catalog.clock_timestamp())
        ON CONFLICT(usuario_id) DO UPDATE SET tempo_foco=EXCLUDED.tempo_foco,tempo_pausa_curta=EXCLUDED.tempo_pausa_curta,
          tempo_pausa_longa=EXCLUDED.tempo_pausa_longa,sessoes_antes_pausa_longa=EXCLUDED.sessoes_antes_pausa_longa,updated_at=EXCLUDED.updated_at;
    ELSIF acao->>'tipo' IN ('encurtar_hoje','adicionar_revisao') THEN
      SELECT * INTO plano FROM public.cronogramas WHERE id=(acao->>'cronograma_id')::UUID AND usuario_id=p_usuario_id FOR UPDATE;
      IF NOT FOUND OR plano.updated_at IS NULL OR plano.updated_at IS DISTINCT FROM (acao->>'cronograma_atualizado_em')::TIMESTAMPTZ THEN
        RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO';
      END IF;
      IF acao->>'tipo'='encurtar_hoje' THEN
        IF (acao->>'data')::DATE IS DISTINCT FROM hoje OR pg_catalog.jsonb_typeof(acao->'sessoes') IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_PERIODO_EXPIRADO';
        END IF;
        IF pg_catalog.jsonb_array_length(acao->'sessoes') NOT BETWEEN 1 AND 2000 THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
        END IF;
        FOR item IN SELECT s.valor FROM pg_catalog.jsonb_array_elements(acao->'sessoes') AS s(valor) LOOP
          SELECT * INTO sessao FROM public.cronograma_sessoes WHERE id=(item->>'sessao_id')::UUID AND cronograma_id=plano.id FOR UPDATE;
          IF NOT FOUND OR COALESCE(sessao.tipo,'estudo') NOT IN ('estudo','revisao')
            OR sessao.dia_semana<>EXTRACT(DOW FROM hoje)::INTEGER
            OR sessao.horario_inicio IS DISTINCT FROM item->>'horario_inicio' OR sessao.horario_fim IS DISTINCT FROM item->>'horario_fim'
            OR EXISTS (SELECT 1 FROM public.cronograma_progresso p WHERE p.sessao_id=sessao.id AND (p.data_original=hoje OR p.data_agendada=hoje OR p.status='em_andamento')) THEN
            RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO';
          END IF;
          IF item->>'novo_fim' IS NULL OR item->>'novo_fim' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
            RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
          END IF;
          inicio := EXTRACT(EPOCH FROM sessao.horario_inicio::TIME)::INTEGER/60;
          fim := EXTRACT(EPOCH FROM sessao.horario_fim::TIME)::INTEGER/60;
          novo_fim := EXTRACT(EPOCH FROM (item->>'novo_fim')::TIME)::INTEGER/60;
          IF inicio<agora OR novo_fim<>inicio+25 OR novo_fim>=fim THEN
            RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO';
          END IF;
          INSERT INTO public.cronograma_progresso(usuario_id,cronograma_id,sessao_id,data_original,status,data_agendada,horario_inicio,horario_fim)
            VALUES(p_usuario_id,plano.id,sessao.id,hoje,'reagendado',hoje,sessao.horario_inicio,item->>'novo_fim');
        END LOOP;
      ELSE
        dia := (acao->>'dia_semana')::INTEGER;
        intervalo := COALESCE(plano.intervalo_entre_sessoes,15);
        IF dia IS NULL OR dia NOT BETWEEN 0 AND 6 OR dia=EXTRACT(DOW FROM hoje)::INTEGER
          OR NOT COALESCE(plano.dias_disponiveis @> pg_catalog.to_jsonb(ARRAY[dia]),FALSE)
          OR acao->>'horario_inicio' IS NULL OR acao->>'horario_fim' IS NULL
          OR acao->>'horario_inicio' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          OR acao->>'horario_fim' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          OR NOT EXISTS (SELECT 1 FROM public.cronograma_sessoes s WHERE s.cronograma_id=plano.id
            AND s.materia=acao->>'materia' AND COALESCE(s.tipo,'estudo') IN ('estudo','revisao'))
          OR (SELECT count(*) FROM public.cronograma_sessoes s WHERE s.cronograma_id=plano.id)>=2000 THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO';
        END IF;
        inicio := EXTRACT(EPOCH FROM (acao->>'horario_inicio')::TIME)::INTEGER/60;
        fim := EXTRACT(EPOCH FROM (acao->>'horario_fim')::TIME)::INTEGER/60;
        IF fim-inicio<>25 OR plano.horario_acordar IS NULL OR plano.horario_dormir IS NULL
          OR acao->>'horario_inicio'<plano.horario_acordar OR acao->>'horario_fim'>plano.horario_dormir THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONTEXTO_ALTERADO';
        END IF;
        IF EXISTS (SELECT 1 FROM public.cronograma_sessoes s WHERE s.cronograma_id=plano.id AND s.dia_semana=dia
          AND inicio<EXTRACT(EPOCH FROM s.horario_fim::TIME)/60+CASE WHEN COALESCE(s.tipo,'estudo') IN ('estudo','revisao') THEN intervalo WHEN s.tipo='atividade_fixa' THEN 15 ELSE 0 END
          AND fim>EXTRACT(EPOCH FROM s.horario_inicio::TIME)/60-CASE WHEN COALESCE(s.tipo,'estudo') IN ('estudo','revisao') THEN intervalo WHEN s.tipo='atividade_fixa' THEN 15 ELSE 0 END) THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONFLITO';
        END IF;
        destino := hoje+((dia-EXTRACT(DOW FROM hoje)::INTEGER+7)%7);
        IF EXISTS (SELECT 1 FROM public.cronograma_progresso p JOIN public.cronograma_sessoes s ON s.id=p.sessao_id
          WHERE p.usuario_id=p_usuario_id AND p.cronograma_id=plano.id AND COALESCE(p.data_agendada,p.data_original)=destino
          AND inicio<EXTRACT(EPOCH FROM COALESCE(p.horario_fim,s.horario_fim)::TIME)/60+intervalo
          AND fim>EXTRACT(EPOCH FROM COALESCE(p.horario_inicio,s.horario_inicio)::TIME)/60-intervalo) THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_CONFLITO';
        END IF;
        INSERT INTO public.cronograma_sessoes(cronograma_id,materia,dia_semana,horario_inicio,horario_fim,tipo)
          VALUES(plano.id,acao->>'materia',dia,acao->>'horario_inicio',acao->>'horario_fim','revisao');
        UPDATE public.cronogramas SET updated_at=pg_catalog.clock_timestamp() WHERE id=plano.id;
      END IF;
    ELSE
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DADOS_INVALIDOS';
    END IF;
  END IF;
  UPDATE public.caipo_acompanhamentos SET decisoes=decisoes||pg_catalog.jsonb_build_object(p_sugestao_id,decisao),atualizado_em=pg_catalog.clock_timestamp()
    WHERE id=relato.id RETURNING * INTO relato;
  RETURN pg_catalog.to_jsonb(relato);
END;
$decidir$;
REVOKE ALL ON FUNCTION public.caipo_salvar_acompanhamento(UUID,TEXT,DATE,JSONB,JSONB,TEXT,TEXT,BOOLEAN) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.caipo_decidir_acompanhamento(UUID,UUID,TEXT,BOOLEAN,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_salvar_acompanhamento(UUID,TEXT,DATE,JSONB,JSONB,TEXT,TEXT,BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.caipo_decidir_acompanhamento(UUID,UUID,TEXT,BOOLEAN,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
