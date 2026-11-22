-- Flashcards particulares de cada conta. Esta migração não altera dados existentes.
BEGIN;

CREATE TABLE IF NOT EXISTS public.flashcards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  pergunta TEXT NOT NULL,
  resposta TEXT NOT NULL,
  materia TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT flashcards_pergunta_valida CHECK (
    char_length(pergunta) BETWEEN 1 AND 500
    AND pergunta !~ '^[[:space:]]|[[:space:]]$'
  ),
  CONSTRAINT flashcards_resposta_valida CHECK (
    char_length(resposta) BETWEEN 1 AND 2000
    AND resposta !~ '^[[:space:]]|[[:space:]]$'
  ),
  CONSTRAINT flashcards_materia_valida CHECK (
    char_length(materia) <= 80
    AND materia !~ '^[[:space:]]|[[:space:]]$'
  )
);

CREATE INDEX IF NOT EXISTS flashcards_usuario_id_id_idx
  ON public.flashcards (usuario_id, id);

ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.flashcards FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.flashcards TO authenticated, service_role;

DROP POLICY IF EXISTS flashcards_select_owner ON public.flashcards;
CREATE POLICY flashcards_select_owner ON public.flashcards
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS flashcards_insert_owner ON public.flashcards;
CREATE POLICY flashcards_insert_owner ON public.flashcards
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS flashcards_update_owner ON public.flashcards;
CREATE POLICY flashcards_update_owner ON public.flashcards
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS flashcards_delete_owner ON public.flashcards;
CREATE POLICY flashcards_delete_owner ON public.flashcards
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = usuario_id);

-- A exclusão da conta também deve confirmar o vínculo dos novos cartões.
-- Só consulta os catálogos, sem exigir acesso ao schema auth do service_role.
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
    ('public.cronograma_sessoes', 'cronograma_id', 'public.cronogramas', 'id', 'c'),
    ('public.materias', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.pomodoro_sessoes', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.pomodoro_sessoes', 'materia_id', 'public.materias', 'id', 'n'),
    ('public.pomodoro_config', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.ofensiva', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.historico_diario', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.conversas_caipo', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.frequencia_historico', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.frequencia_perguntas_usadas', 'usuario_id', 'public.usuarios', 'id', 'c'),
    ('public.flashcards', 'usuario_id', 'public.usuarios', 'id', 'c')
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
