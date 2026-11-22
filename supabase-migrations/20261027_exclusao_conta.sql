-- Exclusão da conta: execute esta migração no SQL Editor do Supabase.
-- É aditiva e pode ser executada novamente. Não apaga contas nem tabelas.
-- A API só permite a exclusão depois que os vínculos abaixo estiverem prontos.
BEGIN;

DO $caipo_account_links$
DECLARE
  vinculo RECORD;
  chave RECORD;
  tabela_origem REGCLASS;
  tabela_destino REGCLASS;
  coluna_origem SMALLINT;
  coluna_destino SMALLINT;
  possui_vinculo BOOLEAN;
  possui_orfaos BOOLEAN;
BEGIN
  FOR vinculo IN
    SELECT * FROM (VALUES
      ('usuarios', 'id', 'auth', 'users', 'id', 'CASCADE', 'c'),
      ('questionario_progresso', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('cronogramas', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('cronograma_sessoes', 'cronograma_id', 'public', 'cronogramas', 'id', 'CASCADE', 'c'),
      ('materias', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('pomodoro_sessoes', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('pomodoro_sessoes', 'materia_id', 'public', 'materias', 'id', 'SET NULL', 'n'),
      ('pomodoro_config', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('ofensiva', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('historico_diario', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('conversas_caipo', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('frequencia_historico', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c'),
      ('frequencia_perguntas_usadas', 'usuario_id', 'public', 'usuarios', 'id', 'CASCADE', 'c')
    ) AS vinculos(tabela, coluna, schema_destino, tabela_destino, coluna_destino, acao, codigo_acao)
  LOOP
    tabela_origem := to_regclass(format('public.%I', vinculo.tabela));
    tabela_destino := to_regclass(format('%I.%I', vinculo.schema_destino, vinculo.tabela_destino));
    IF tabela_origem IS NULL OR tabela_destino IS NULL THEN
      RAISE EXCEPTION 'Tabela necessária para excluir contas não encontrada: public.% ou %.%.',
        vinculo.tabela, vinculo.schema_destino, vinculo.tabela_destino;
    END IF;

    SELECT attnum INTO coluna_origem FROM pg_catalog.pg_attribute
      WHERE attrelid = tabela_origem AND attname = vinculo.coluna AND NOT attisdropped;
    SELECT attnum INTO coluna_destino FROM pg_catalog.pg_attribute
      WHERE attrelid = tabela_destino AND attname = vinculo.coluna_destino AND NOT attisdropped;
    IF coluna_origem IS NULL OR coluna_destino IS NULL THEN
      RAISE EXCEPTION 'Coluna necessária para excluir contas não encontrada: %.%.', vinculo.tabela, vinculo.coluna;
    END IF;

    possui_vinculo := FALSE;
    FOR chave IN
      SELECT conname, confdeltype FROM pg_catalog.pg_constraint
      WHERE contype = 'f' AND conrelid = tabela_origem AND confrelid = tabela_destino
        AND conkey = ARRAY[coluna_origem] AND confkey = ARRAY[coluna_destino]
    LOOP
      IF chave.confdeltype::TEXT = vinculo.codigo_acao THEN
        possui_vinculo := TRUE;
      ELSE
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', vinculo.tabela, chave.conname);
      END IF;
    END LOOP;

    IF NOT possui_vinculo THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.%I (%I) ON DELETE %s NOT VALID',
        vinculo.tabela, 'caipo_' || vinculo.tabela || '_' || vinculo.coluna || '_fkey', vinculo.coluna,
        vinculo.schema_destino, vinculo.tabela_destino, vinculo.coluna_destino, vinculo.acao
      );
    END IF;

    -- NOT VALID preserva registros legados sem correspondente no Auth.
    -- Novos registros e exclusões já obedecem ao vínculo, mesmo antes de VALIDATE.
    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM public.%I origem WHERE origem.%I IS NOT NULL AND NOT EXISTS '
      || '(SELECT 1 FROM %I.%I destino WHERE destino.%I = origem.%I))',
      vinculo.tabela, vinculo.coluna, vinculo.schema_destino, vinculo.tabela_destino,
      vinculo.coluna_destino, vinculo.coluna
    ) INTO possui_orfaos;
    IF NOT possui_orfaos THEN
      FOR chave IN
        SELECT conname FROM pg_catalog.pg_constraint
        WHERE contype = 'f' AND conrelid = tabela_origem AND confrelid = tabela_destino
          AND conkey = ARRAY[coluna_origem] AND confkey = ARRAY[coluna_destino] AND NOT convalidated
      LOOP
        EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', vinculo.tabela, chave.conname);
      END LOOP;
    ELSE
      RAISE NOTICE 'Registros legados de public.%.% foram preservados; vínculo permanece NOT VALID.',
        vinculo.tabela, vinculo.coluna;
    END IF;
  END LOOP;
END;
$caipo_account_links$;

-- Consulta somente de catálogo; não recebe IDs nem executa exclusões.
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
