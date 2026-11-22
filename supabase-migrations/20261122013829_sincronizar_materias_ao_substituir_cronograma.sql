BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS cronogramas_usuario_atualizacao_idx
  ON public.cronogramas (usuario_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS cronograma_sessoes_cronograma_idx
  ON public.cronograma_sessoes (cronograma_id);
CREATE INDEX IF NOT EXISTS materias_usuario_idx
  ON public.materias (usuario_id);

CREATE OR REPLACE FUNCTION public.caipo_substituir_cronograma_com_materias(
  p_usuario_id UUID,
  p_config JSONB,
  p_sessoes JSONB,
  p_materias JSONB
) RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $substituicao$
DECLARE
  novo JSONB;
BEGIN
  IF pg_catalog.jsonb_typeof(p_materias) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_MATERIAS_INVALIDAS';
  END IF;
  IF pg_catalog.jsonb_array_length(p_materias) NOT BETWEEN 1 AND 2000 OR EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_materias) AS m(valor)
    WHERE pg_catalog.jsonb_typeof(m.valor) IS DISTINCT FROM 'object'
      OR pg_catalog.jsonb_typeof(m.valor->'nome') IS DISTINCT FROM 'string'
      OR pg_catalog.char_length(pg_catalog.btrim(m.valor->>'nome')) NOT BETWEEN 1 AND 50
      OR pg_catalog.jsonb_typeof(m.valor->'cor') IS DISTINCT FROM 'string'
      OR (m.valor->>'cor') !~* '^#[0-9a-f]{6}$'
      OR pg_catalog.jsonb_typeof(m.valor->'peso_prioridade') IS DISTINCT FROM 'number'
      OR (m.valor->>'peso_prioridade') NOT IN ('5', '10', '15', '20', '25')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_MATERIAS_INVALIDAS';
  END IF;
  IF (
    SELECT pg_catalog.count(DISTINCT pg_catalog.lower(pg_catalog.btrim(m.valor->>'nome')))
    FROM pg_catalog.jsonb_array_elements(p_materias) AS m(valor)
  ) <> pg_catalog.jsonb_array_length(p_materias) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_MATERIAS_INVALIDAS';
  END IF;

  -- Reutiliza a validação e mantém a trava por usuário até o fim da transação.
  novo := public.caipo_substituir_cronograma(p_usuario_id, p_config, p_sessoes);
  IF EXISTS (
    WITH selecionadas AS (
      SELECT pg_catalog.lower(pg_catalog.btrim(m.nome)) AS chave
      FROM pg_catalog.jsonb_to_recordset(p_materias) AS m(nome TEXT)
    ), planejadas AS (
      SELECT pg_catalog.lower(pg_catalog.btrim(s.materia)) AS chave
      FROM pg_catalog.jsonb_to_recordset(p_sessoes) AS s(materia TEXT, tipo TEXT)
      WHERE s.tipo IN ('estudo', 'revisao')
    )
    (SELECT chave FROM selecionadas EXCEPT SELECT chave FROM planejadas)
    UNION ALL
    (SELECT chave FROM planejadas EXCEPT SELECT chave FROM selecionadas)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'CRONOGRAMA_MATERIAS_INVALIDAS';
  END IF;

  WITH selecionadas AS MATERIALIZED (
    SELECT pg_catalog.btrim(m.nome) AS nome,
      pg_catalog.lower(pg_catalog.btrim(m.nome)) AS chave,
      m.peso_prioridade, m.cor
    FROM pg_catalog.jsonb_to_recordset(p_materias) AS m(nome TEXT, peso_prioridade INTEGER, cor TEXT)
  ), mantidas AS MATERIALIZED (
    SELECT DISTINCT ON (s.chave) m.id, s.chave, s.nome, s.peso_prioridade, s.cor
    FROM public.materias AS m
    JOIN selecionadas AS s ON s.chave = pg_catalog.lower(pg_catalog.btrim(m.nome))
    WHERE m.usuario_id = p_usuario_id
    ORDER BY s.chave, m.created_at NULLS LAST, m.id
  ), removidas AS (
    DELETE FROM public.materias AS m
    WHERE m.usuario_id = p_usuario_id
      AND NOT EXISTS (SELECT 1 FROM mantidas AS s WHERE s.id = m.id)
  ), atualizadas AS (
    UPDATE public.materias AS m
    SET nome = s.nome, peso_prioridade = s.peso_prioridade, cor = s.cor
    FROM mantidas AS s
    WHERE m.usuario_id = p_usuario_id AND m.id = s.id
      AND (m.nome, m.peso_prioridade, m.cor) IS DISTINCT FROM (s.nome, s.peso_prioridade, s.cor)
  )
  INSERT INTO public.materias (usuario_id, nome, peso_prioridade, cor)
  SELECT p_usuario_id, s.nome, s.peso_prioridade, s.cor
  FROM selecionadas AS s
  WHERE NOT EXISTS (SELECT 1 FROM mantidas AS m WHERE m.chave = s.chave);

  RETURN novo;
END;
$substituicao$;

REVOKE ALL ON FUNCTION public.caipo_substituir_cronograma_com_materias(UUID, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_substituir_cronograma_com_materias(UUID, JSONB, JSONB, JSONB) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
