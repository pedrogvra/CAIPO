BEGIN;

-- Salvar a semana completa e substituir a anterior é uma única operação.
-- A trava é compartilhada com o acompanhamento de sessões do mesmo usuário.
CREATE OR REPLACE FUNCTION public.caipo_substituir_cronograma(
  p_usuario_id UUID,
  p_config JSONB,
  p_sessoes JSONB
) RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $substituicao$
DECLARE
  novo public.cronogramas%ROWTYPE;
  sessao JSONB;
  dias INTEGER[];
  dia INTEGER;
  tipo TEXT;
  acordar INTEGER;
  dormir INTEGER;
  inicio INTEGER;
  fim INTEGER;
  maximo INTEGER;
  intervalo INTEGER;
  possui_estudo BOOLEAN := FALSE;
BEGIN
  IF p_usuario_id IS NULL
    OR pg_catalog.jsonb_typeof(p_config) IS DISTINCT FROM 'object'
    OR pg_catalog.jsonb_typeof(p_sessoes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  IF pg_catalog.jsonb_array_length(p_sessoes) NOT BETWEEN 1 AND 2000
    OR p_config - ARRAY['nome','horario_acordar','horario_dormir','dias_disponiveis',
      'periodo_preferido','tempo_max_sem_pausa','intervalo_entre_sessoes','varias_materias_por_dia'] <> '{}'::JSONB
    OR pg_catalog.jsonb_typeof(p_config->'nome') IS DISTINCT FROM 'string'
    OR pg_catalog.char_length(pg_catalog.btrim(p_config->>'nome')) NOT BETWEEN 1 AND 100
    OR pg_catalog.jsonb_typeof(p_config->'horario_acordar') IS DISTINCT FROM 'string'
    OR pg_catalog.jsonb_typeof(p_config->'horario_dormir') IS DISTINCT FROM 'string'
    OR (p_config->>'horario_acordar') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR (p_config->>'horario_dormir') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    OR pg_catalog.jsonb_typeof(p_config->'dias_disponiveis') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(p_config->'periodo_preferido') IS DISTINCT FROM 'string'
    OR (p_config->>'periodo_preferido') NOT IN ('manha','tarde','noite')
    OR pg_catalog.jsonb_typeof(p_config->'tempo_max_sem_pausa') IS DISTINCT FROM 'number'
    OR (p_config->>'tempo_max_sem_pausa') !~ '^[0-9]{2}$'
    OR pg_catalog.jsonb_typeof(p_config->'intervalo_entre_sessoes') IS DISTINCT FROM 'number'
    OR (p_config->>'intervalo_entre_sessoes') NOT IN ('5','15')
    OR pg_catalog.jsonb_typeof(p_config->'varias_materias_por_dia') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  IF pg_catalog.jsonb_array_length(p_config->'dias_disponiveis') NOT BETWEEN 1 AND 7 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_config->'dias_disponiveis') AS d(valor)
    WHERE pg_catalog.jsonb_typeof(d.valor) IS DISTINCT FROM 'number' OR d.valor::TEXT !~ '^[0-6]$'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  SELECT pg_catalog.array_agg(d.valor::INTEGER) INTO dias
    FROM pg_catalog.jsonb_array_elements_text(p_config->'dias_disponiveis') AS d(valor);
  IF (SELECT pg_catalog.count(DISTINCT d) FROM pg_catalog.unnest(dias) AS d) <> pg_catalog.cardinality(dias) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  acordar := pg_catalog.split_part(p_config->>'horario_acordar',':',1)::INTEGER * 60
    + pg_catalog.split_part(p_config->>'horario_acordar',':',2)::INTEGER;
  dormir := pg_catalog.split_part(p_config->>'horario_dormir',':',1)::INTEGER * 60
    + pg_catalog.split_part(p_config->>'horario_dormir',':',2)::INTEGER;
  maximo := (p_config->>'tempo_max_sem_pausa')::INTEGER;
  intervalo := (p_config->>'intervalo_entre_sessoes')::INTEGER;
  IF dormir <= acordar OR maximo NOT BETWEEN 25 AND 90 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;

  FOR sessao IN SELECT valor FROM pg_catalog.jsonb_array_elements(p_sessoes) AS s(valor) LOOP
    IF pg_catalog.jsonb_typeof(sessao) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
    END IF;
    IF sessao - ARRAY['materia','dia_semana','horario_inicio','horario_fim','tipo'] <> '{}'::JSONB
      OR pg_catalog.jsonb_typeof(sessao->'materia') IS DISTINCT FROM 'string'
      OR pg_catalog.char_length(pg_catalog.btrim(sessao->>'materia')) NOT BETWEEN 1 AND 50
      OR pg_catalog.jsonb_typeof(sessao->'dia_semana') IS DISTINCT FROM 'number'
      OR (sessao->>'dia_semana') !~ '^[0-6]$'
      OR pg_catalog.jsonb_typeof(sessao->'horario_inicio') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(sessao->'horario_fim') IS DISTINCT FROM 'string'
      OR (sessao->>'horario_inicio') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      OR (sessao->>'horario_fim') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      OR pg_catalog.jsonb_typeof(sessao->'tipo') IS DISTINCT FROM 'string'
      OR (sessao->>'tipo') NOT IN ('estudo','revisao','pausa','atividade_fixa') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
    END IF;
    dia := (sessao->>'dia_semana')::INTEGER;
    tipo := sessao->>'tipo';
    inicio := pg_catalog.split_part(sessao->>'horario_inicio',':',1)::INTEGER * 60
      + pg_catalog.split_part(sessao->>'horario_inicio',':',2)::INTEGER;
    fim := pg_catalog.split_part(sessao->>'horario_fim',':',1)::INTEGER * 60
      + pg_catalog.split_part(sessao->>'horario_fim',':',2)::INTEGER;
    IF fim <= inicio OR (tipo <> 'atividade_fixa' AND NOT (dia = ANY(dias))) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
    END IF;
    IF tipo IN ('estudo','revisao') THEN
      possui_estudo := TRUE;
      IF inicio < acordar OR fim > dormir OR fim - inicio > maximo THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
      END IF;
    END IF;
  END LOOP;
  IF NOT possui_estudo THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT s.horario_inicio,
        pg_catalog.lag(s.horario_fim) OVER (PARTITION BY s.dia_semana ORDER BY s.horario_inicio,s.horario_fim) AS fim_anterior
      FROM pg_catalog.jsonb_to_recordset(p_sessoes)
        AS s(dia_semana INTEGER,horario_inicio TEXT,horario_fim TEXT)
    ) AS ordenadas WHERE horario_inicio < fim_anterior
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT s.horario_inicio,
        pg_catalog.lag(s.horario_fim) OVER (PARTITION BY s.dia_semana ORDER BY s.horario_inicio,s.horario_fim) AS fim_anterior
      FROM pg_catalog.jsonb_to_recordset(p_sessoes)
        AS s(dia_semana INTEGER,horario_inicio TEXT,horario_fim TEXT,tipo TEXT)
      WHERE s.tipo IN ('estudo','revisao')
    ) AS ordenadas
    WHERE EXTRACT(EPOCH FROM (horario_inicio::TIME - fim_anterior::TIME)) < intervalo * 60
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_DADOS_INVALIDOS';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(1128352078,pg_catalog.hashtext(p_usuario_id::TEXT));
  INSERT INTO public.cronogramas (
    usuario_id,nome,horario_acordar,horario_dormir,dias_disponiveis,periodo_preferido,
    tempo_max_sem_pausa,intervalo_entre_sessoes,varias_materias_por_dia,updated_at
  ) VALUES (
    p_usuario_id,pg_catalog.btrim(p_config->>'nome'),p_config->>'horario_acordar',p_config->>'horario_dormir',
    p_config->'dias_disponiveis',p_config->>'periodo_preferido',maximo,intervalo,
    (p_config->>'varias_materias_por_dia')::BOOLEAN,pg_catalog.statement_timestamp()
  ) RETURNING * INTO novo;

  INSERT INTO public.cronograma_sessoes (cronograma_id,materia,dia_semana,horario_inicio,horario_fim,tipo)
    SELECT novo.id,pg_catalog.btrim(s.materia),s.dia_semana,s.horario_inicio,s.horario_fim,s.tipo
    FROM pg_catalog.jsonb_to_recordset(p_sessoes)
      AS s(materia TEXT,dia_semana INTEGER,horario_inicio TEXT,horario_fim TEXT,tipo TEXT);

  -- As FKs removem também sessões e progresso de cada cronograma substituído.
  -- Inclui rascunhos legados: qualquer falha reverte a criação e a exclusão juntas.
  DELETE FROM public.cronogramas WHERE usuario_id = p_usuario_id AND id <> novo.id;
  IF EXISTS (SELECT 1 FROM public.cronogramas WHERE usuario_id = p_usuario_id AND id <> novo.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_SUBSTITUICAO_INCOMPLETA';
  END IF;
  RETURN pg_catalog.to_jsonb(novo);
END;
$substituicao$;

REVOKE ALL ON FUNCTION public.caipo_substituir_cronograma(UUID,JSONB,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_substituir_cronograma(UUID,JSONB,JSONB) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
