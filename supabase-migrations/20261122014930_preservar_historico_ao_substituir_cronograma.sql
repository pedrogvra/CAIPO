BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.cronograma_sessoes
  ADD COLUMN IF NOT EXISTS usuario_id UUID,
  ADD COLUMN IF NOT EXISTS cronograma_origem_id UUID;

UPDATE public.cronograma_sessoes AS s
SET usuario_id = c.usuario_id, cronograma_origem_id = c.id
FROM public.cronogramas AS c
WHERE s.cronograma_id = c.id AND (s.usuario_id IS NULL OR s.cronograma_origem_id IS NULL);

ALTER TABLE public.cronograma_sessoes
  ALTER COLUMN usuario_id SET NOT NULL,
  ALTER COLUMN cronograma_origem_id SET NOT NULL,
  ALTER COLUMN cronograma_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS cronograma_sessoes_cronograma_id_fkey,
  DROP CONSTRAINT IF EXISTS caipo_cronograma_sessoes_cronograma_id_fkey,
  DROP CONSTRAINT IF EXISTS cronograma_sessoes_usuario_id_fkey,
  DROP CONSTRAINT IF EXISTS cronograma_sessoes_origem_check,
  ADD CONSTRAINT cronograma_sessoes_cronograma_id_fkey
    FOREIGN KEY (cronograma_id) REFERENCES public.cronogramas(id) ON DELETE SET NULL,
  ADD CONSTRAINT cronograma_sessoes_usuario_id_fkey
    FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE CASCADE,
  ADD CONSTRAINT cronograma_sessoes_origem_check
    CHECK (cronograma_id IS NULL OR cronograma_id = cronograma_origem_id);

ALTER TABLE public.cronograma_progresso
  ALTER COLUMN cronograma_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS cronograma_progresso_cronograma_id_fkey,
  ADD CONSTRAINT cronograma_progresso_cronograma_id_fkey
    FOREIGN KEY (cronograma_id) REFERENCES public.cronogramas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS cronograma_sessoes_usuario_origem_idx
  ON public.cronograma_sessoes (usuario_id, cronograma_origem_id);
CREATE INDEX IF NOT EXISTS cronograma_progresso_cronograma_idx
  ON public.cronograma_progresso (cronograma_id) WHERE cronograma_id IS NOT NULL;

-- Preenche a propriedade a partir do cronograma, inclusive para clientes antigos.
CREATE OR REPLACE FUNCTION public.caipo_vincular_sessao_ao_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $caipo_session_owner$
BEGIN
  SELECT c.usuario_id INTO NEW.usuario_id
  FROM public.cronogramas AS c
  WHERE c.id = NEW.cronograma_id;
  NEW.cronograma_origem_id := NEW.cronograma_id;
  RETURN NEW;
END;
$caipo_session_owner$;

REVOKE ALL ON FUNCTION public.caipo_vincular_sessao_ao_usuario() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_vincular_sessao_ao_usuario() TO service_role;

DROP TRIGGER IF EXISTS caipo_vincular_sessao_ao_usuario ON public.cronograma_sessoes;
CREATE TRIGGER caipo_vincular_sessao_ao_usuario
BEFORE INSERT ON public.cronograma_sessoes
FOR EACH ROW EXECUTE FUNCTION public.caipo_vincular_sessao_ao_usuario();

CREATE OR REPLACE FUNCTION public.caipo_exclusao_conta_pronta()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = ''
AS $caipo_account_ready$
  WITH vinculos(origem, coluna, destino, coluna_destino, acao) AS (VALUES
    ('public.usuarios', 'id', 'auth.users', 'id', 'c'),
    ('public.questionario_progresso', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.cronogramas', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.cronograma_sessoes', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.cronograma_sessoes', 'cronograma_id', 'public.cronogramas', 'id', 'n'),
    ('public.cronograma_progresso', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.cronograma_progresso', 'cronograma_id', 'public.cronogramas', 'id', 'n'),
    ('public.cronograma_progresso', 'sessao_id', 'public.cronograma_sessoes', 'id', 'c'),
    ('public.materias', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.pomodoro_sessoes', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.pomodoro_sessoes', 'materia_id', 'public.materias', 'id', 'n'),
    ('public.pomodoro_config', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.ofensiva', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.historico_diario', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.conversas_caipo', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.frequencia_historico', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.frequencia_perguntas_usadas', 'usuario_id', 'public.usuarios', 'id', 'c')
  )
  SELECT pg_catalog.bool_and(EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint chave
    JOIN pg_catalog.pg_class origem ON origem.oid = chave.conrelid
    JOIN pg_catalog.pg_namespace schema_origem ON schema_origem.oid = origem.relnamespace
    JOIN pg_catalog.pg_class destino ON destino.oid = chave.confrelid
    JOIN pg_catalog.pg_namespace schema_destino ON schema_destino.oid = destino.relnamespace
    WHERE chave.contype = 'f'
      AND pg_catalog.format('%I.%I', schema_origem.nspname, origem.relname) = vinculos.origem
      AND pg_catalog.format('%I.%I', schema_destino.nspname, destino.relname) = vinculos.destino
      AND chave.confdeltype::TEXT = vinculos.acao
      AND chave.conkey = ARRAY[(SELECT atributo.attnum FROM pg_catalog.pg_attribute atributo
        WHERE atributo.attrelid = chave.conrelid AND atributo.attname = vinculos.coluna AND NOT atributo.attisdropped)]
      AND chave.confkey = ARRAY[(SELECT atributo.attnum FROM pg_catalog.pg_attribute atributo
        WHERE atributo.attrelid = chave.confrelid AND atributo.attname = vinculos.coluna_destino AND NOT atributo.attisdropped)]
  )) FROM vinculos;
$caipo_account_ready$;

REVOKE ALL ON FUNCTION public.caipo_exclusao_conta_pronta() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_exclusao_conta_pronta() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
