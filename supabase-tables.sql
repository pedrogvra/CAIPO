-- Tabelas para o Supabase / PostgreSQL
-- ATENÇÃO: remove as tabelas legadas abaixo, incluindo todos os dados nelas.
DROP TABLE IF EXISTS questionario_opcoes;
DROP TABLE IF EXISTS questionario_respostas;
DROP TABLE IF EXISTS questionario_perguntas;
DROP TABLE IF EXISTS sessoes;
DROP TABLE IF EXISTS atividades_fixas;
DROP TABLE IF EXISTS configuracoes;
DROP TABLE IF EXISTS preferencias_sistema;

-- 1) Usuários
CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  foto_url TEXT,
  serie TEXT,
  objetivo TEXT,
  primeiro_acesso BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2) Progresso do questionário
CREATE TABLE IF NOT EXISTS questionario_progresso (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
  ultima_pergunta_id UUID,
  pontuacao_atual INTEGER DEFAULT 0,
  concluido BOOLEAN DEFAULT FALSE,
  respostas_json JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4) Cronograma
CREATE TABLE IF NOT EXISTS cronogramas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  horario_acordar TEXT,
  horario_dormir TEXT,
  dias_disponiveis JSONB,
  periodo_preferido TEXT,
  tempo_max_sem_pausa INTEGER DEFAULT 50,
  varias_materias_por_dia BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE cronogramas
  ADD COLUMN IF NOT EXISTS intervalo_entre_sessoes INTEGER NOT NULL DEFAULT 15;

CREATE TABLE IF NOT EXISTS cronograma_sessoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cronograma_id UUID NOT NULL REFERENCES cronogramas(id) ON DELETE CASCADE,
  materia TEXT NOT NULL,
  dia_semana INTEGER NOT NULL,
  horario_inicio TEXT NOT NULL,
  horario_fim TEXT NOT NULL,
  tipo TEXT DEFAULT 'estudo',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS materias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  peso_prioridade INTEGER DEFAULT 10,
  cor TEXT DEFAULT '#1E55A8',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5) Pomodoro
CREATE TABLE IF NOT EXISTS pomodoro_sessoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  materia_id UUID REFERENCES materias(id) ON DELETE SET NULL,
  materia_nome TEXT,
  duracao_planejada INTEGER NOT NULL,
  duracao_real INTEGER,
  status TEXT DEFAULT 'andamento',
  motivo_pausa TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS pomodoro_sessoes_usuario_status_created_idx
  ON pomodoro_sessoes (usuario_id, status, created_at);

CREATE OR REPLACE FUNCTION public.caipo_frequencia_sessoes_diarias(p_usuario_id UUID, p_time_zone TEXT)
RETURNS TABLE(data TEXT, tempo_total DOUBLE PRECISION, sessoes_concluidas DOUBLE PRECISION)
LANGUAGE SQL
STABLE
AS $$
  SELECT
    TO_CHAR((sessao.created_at AT TIME ZONE p_time_zone)::DATE, 'YYYY-MM-DD') AS data,
    SUM(COALESCE(NULLIF(sessao.duracao_real, 0), sessao.duracao_planejada, 0))::DOUBLE PRECISION AS tempo_total,
    COUNT(*)::DOUBLE PRECISION AS sessoes_concluidas
  FROM public.pomodoro_sessoes AS sessao
  WHERE sessao.usuario_id = p_usuario_id
    AND sessao.status = 'concluida'
  GROUP BY 1
  ORDER BY 1;
$$;

REVOKE ALL ON FUNCTION public.caipo_frequencia_sessoes_diarias(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.caipo_frequencia_sessoes_diarias(UUID, TEXT) TO service_role;

CREATE TABLE IF NOT EXISTS pomodoro_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
  tempo_foco INTEGER DEFAULT 25,
  tempo_pausa_curta INTEGER DEFAULT 5,
  tempo_pausa_longa INTEGER DEFAULT 15,
  sessoes_antes_pausa_longa INTEGER DEFAULT 4,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6) Progresso / Ofensiva
CREATE TABLE IF NOT EXISTS ofensiva (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  estudou BOOLEAN DEFAULT FALSE,
  streak_atual INTEGER DEFAULT 0,
  maior_streak INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS historico_diario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  humor TEXT,
  tempo_total INTEGER DEFAULT 0,
  sessoes_concluidas INTEGER DEFAULT 0,
  sessoes_interrompidas INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7) Conversas do Caipô
CREATE TABLE IF NOT EXISTS conversas_caipo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  mensagem_caipo TEXT NOT NULL,
  resposta_usuario TEXT,
  contexto TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10) Perguntas e histórico da frequência
CREATE TABLE IF NOT EXISTS frequencia_perguntas (
  id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  categoria TEXT NOT NULL,
  pilar_id INTEGER NOT NULL,
  pergunta TEXT NOT NULL,
  opcoes JSONB NOT NULL,
  respostas_caipo JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS frequencia_historico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pergunta_id INTEGER NOT NULL,
  opcao_indice INTEGER NOT NULL,
  resposta_usuario TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS frequencia_perguntas_usadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pergunta_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT frequencia_perguntas_usadas_usuario_pergunta_unique UNIQUE (usuario_id, pergunta_id)
);
-- These tables are accessed by authenticated Caipo routes through the server.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questionario_progresso ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cronogramas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cronograma_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pomodoro_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pomodoro_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ofensiva ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_diario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversas_caipo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frequencia_perguntas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frequencia_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frequencia_perguntas_usadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS usuarios_select_public ON public.usuarios;
DROP POLICY IF EXISTS usuarios_insert_public ON public.usuarios;
DROP POLICY IF EXISTS usuarios_update_owner ON public.usuarios;

REVOKE ALL PRIVILEGES ON TABLE
  public.usuarios, public.questionario_progresso, public.cronogramas,
  public.cronograma_sessoes, public.materias, public.pomodoro_sessoes,
  public.pomodoro_config, public.ofensiva, public.historico_diario,
  public.conversas_caipo, public.frequencia_perguntas,
  public.frequencia_historico, public.frequencia_perguntas_usadas
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.usuarios, public.questionario_progresso, public.cronogramas,
  public.cronograma_sessoes, public.materias, public.pomodoro_sessoes,
  public.pomodoro_config, public.ofensiva, public.historico_diario,
  public.conversas_caipo, public.frequencia_historico, public.frequencia_perguntas_usadas
TO service_role;

GRANT SELECT ON TABLE public.frequencia_perguntas TO service_role;

REVOKE ALL ON FUNCTION public.caipo_frequencia_sessoes_diarias(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_frequencia_sessoes_diarias(UUID, TEXT) TO service_role;

COMMIT;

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

-- Instalação de flashcards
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

-- Limite de 200 flashcards por conta, aplicado também a lotes e chamadas diretas.
-- Cartões existentes são preservados; contas acima do limite podem editar e excluir.
BEGIN;

CREATE OR REPLACE FUNCTION public.caipo_limitar_flashcards()
RETURNS TRIGGER
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $caipo_flashcards_limit$
DECLARE
  quantidade INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.usuario_id IS NOT DISTINCT FROM OLD.usuario_id THEN
    RETURN NEW;
  END IF;

  -- Uma trava transacional por proprietário serializa inserções concorrentes.
  -- VOLATILE obtém uma nova visão dos dados para o COUNT depois da espera,
  -- inclusive dos cartões anteriores do mesmo lote no PostgREST (READ COMMITTED).
  PERFORM pg_catalog.pg_advisory_xact_lock(1178811218, pg_catalog.hashtext(NEW.usuario_id::TEXT));

  SELECT pg_catalog.count(*) INTO quantidade
  FROM (
    SELECT 1 FROM public.flashcards
    WHERE usuario_id = NEW.usuario_id
    LIMIT 200
  ) AS cartoes_da_conta;

  IF quantidade >= 200 THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'FLASHCARD_LIMIT_REACHED';
  END IF;

  RETURN NEW;
END;
$caipo_flashcards_limit$;

REVOKE ALL ON FUNCTION public.caipo_limitar_flashcards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.caipo_limitar_flashcards() TO authenticated, service_role;

DROP TRIGGER IF EXISTS caipo_flashcards_limite_conta ON public.flashcards;
CREATE TRIGGER caipo_flashcards_limite_conta
  BEFORE INSERT OR UPDATE OF usuario_id ON public.flashcards
  FOR EACH ROW EXECUTE FUNCTION public.caipo_limitar_flashcards();

NOTIFY pgrst, 'reload schema';
COMMIT;

-- 50 cartões por conta, 10 por envio e 60 segundos entre criações concluídas.
-- Não apaga nem corta cartões existentes.
BEGIN;

CREATE TABLE IF NOT EXISTS public.flashcards_criacao (
  usuario_id UUID PRIMARY KEY REFERENCES public.usuarios(id) ON DELETE CASCADE,
  proxima_criacao_em TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.flashcards_criacao ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.flashcards_criacao FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.flashcards_criacao TO authenticated, service_role;
DROP POLICY IF EXISTS flashcards_criacao_select_owner ON public.flashcards_criacao;
CREATE POLICY flashcards_criacao_select_owner ON public.flashcards_criacao
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = usuario_id);

CREATE OR REPLACE FUNCTION public.caipo_limitar_flashcards()
RETURNS TRIGGER LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $quota$
DECLARE quantidade INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.usuario_id IS NOT DISTINCT FROM OLD.usuario_id THEN RETURN NEW; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1178811218, pg_catalog.hashtext(NEW.usuario_id::TEXT));
  SELECT pg_catalog.count(*) INTO quantidade FROM (
    SELECT 1 FROM public.flashcards WHERE usuario_id = NEW.usuario_id LIMIT 50
  ) AS cartoes_da_conta;
  IF quantidade >= 50 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FLASHCARD_LIMIT_REACHED'; END IF;
  RETURN NEW;
END;
$quota$;

-- Somente este gatilho escreve no controle de intervalo. Clientes não podem zerá-lo.
-- SECURITY DEFINER permite apenas a escrita interna na tabela protegida de intervalos.
CREATE OR REPLACE FUNCTION public.caipo_intervalo_flashcards()
RETURNS TRIGGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $intervalo$
DECLARE lote RECORD; proxima TIMESTAMPTZ; instante TIMESTAMPTZ; segundos INTEGER;
BEGIN
  FOR lote IN SELECT usuario_id, pg_catalog.count(*) AS quantidade FROM novos_flashcards GROUP BY usuario_id ORDER BY usuario_id LOOP
    IF (SELECT auth.uid()) IS NOT NULL AND (SELECT auth.uid()) IS DISTINCT FROM lote.usuario_id THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Flashcard owner mismatch';
    END IF;
    IF lote.quantidade > 10 THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FLASHCARD_BATCH_LIMIT_REACHED'; END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(1178811218, pg_catalog.hashtext(lote.usuario_id::TEXT));
    instante := pg_catalog.clock_timestamp();
    SELECT proxima_criacao_em INTO proxima FROM public.flashcards_criacao WHERE usuario_id = lote.usuario_id;
    IF proxima > instante THEN
      segundos := pg_catalog.ceil(EXTRACT(EPOCH FROM (proxima - instante)))::INTEGER;
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'FLASHCARD_COOLDOWN', DETAIL = segundos::TEXT;
    END IF;
    INSERT INTO public.flashcards_criacao(usuario_id, proxima_criacao_em)
      VALUES(lote.usuario_id, instante + INTERVAL '60 seconds')
      ON CONFLICT (usuario_id) DO UPDATE SET proxima_criacao_em = EXCLUDED.proxima_criacao_em;
  END LOOP;
  RETURN NULL;
END;
$intervalo$;
REVOKE ALL ON FUNCTION public.caipo_intervalo_flashcards() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS caipo_flashcards_intervalo ON public.flashcards;
CREATE TRIGGER caipo_flashcards_intervalo AFTER INSERT ON public.flashcards
  REFERENCING NEW TABLE AS novos_flashcards FOR EACH STATEMENT EXECUTE FUNCTION public.caipo_intervalo_flashcards();

-- NOT VALID preserva textos antigos; novas inserções e edições seguem os limites menores.
ALTER TABLE public.flashcards DROP CONSTRAINT IF EXISTS flashcards_texto_compacto;
ALTER TABLE public.flashcards ADD CONSTRAINT flashcards_texto_compacto
  CHECK (pg_catalog.char_length(pergunta) <= 200 AND pg_catalog.char_length(resposta) <= 600) NOT VALID;

INSERT INTO public.flashcards_criacao(usuario_id, proxima_criacao_em)
  SELECT usuario_id, pg_catalog.max(created_at) + INTERVAL '60 seconds' FROM public.flashcards
  GROUP BY usuario_id HAVING pg_catalog.max(created_at) > pg_catalog.now() - INTERVAL '60 seconds'
  ON CONFLICT (usuario_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Proteção persistente do login. A chave é um HMAC do e-mail, nunca o e-mail ou a senha.
BEGIN;
CREATE SCHEMA IF NOT EXISTS caipo_private;
REVOKE ALL ON SCHEMA caipo_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS caipo_private.login_tentativas (
  chave TEXT PRIMARY KEY CHECK (chave ~ '^[a-f0-9]{64}$'),
  falhas INTEGER NOT NULL DEFAULT 0 CHECK (falhas BETWEEN 0 AND 5),
  janela_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  proxima_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  bloqueado_ate TIMESTAMPTZ,
  tentativa UUID,
  pendente_ate TIMESTAMPTZ,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE caipo_private.login_tentativas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE caipo_private.login_tentativas FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS login_tentativas_atualizado_idx ON caipo_private.login_tentativas(atualizado_em);

-- RPC restrita ao servidor; acesso interno à tabela privada exige SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.caipo_login_tentativa(p_chave TEXT, p_acao TEXT, p_tentativa UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $login_limit$
DECLARE estado caipo_private.login_tentativas%ROWTYPE; instante TIMESTAMPTZ; espera INTEGER; finalizada BOOLEAN := FALSE;
BEGIN
  IF p_chave IS NULL OR p_chave !~ '^[a-f0-9]{64}$' OR p_acao IS NULL OR p_acao NOT IN ('reservar','falhou','sucesso','erro') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid login limit request';
  END IF;
  IF p_acao <> 'reservar' AND p_tentativa IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Attempt required';
  END IF;
  instante := pg_catalog.clock_timestamp();
  -- Limpa no máximo cem registros inativos por chamada; nenhum histórico de senhas é mantido.
  DELETE FROM caipo_private.login_tentativas WHERE chave IN (
    SELECT chave FROM caipo_private.login_tentativas
    WHERE atualizado_em < instante - INTERVAL '1 day'
    ORDER BY atualizado_em LIMIT 100 FOR UPDATE SKIP LOCKED
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(1128352076, pg_catalog.hashtext(p_chave));
  instante := pg_catalog.clock_timestamp();
  INSERT INTO caipo_private.login_tentativas(chave) VALUES(p_chave) ON CONFLICT DO NOTHING;
  SELECT * INTO estado FROM caipo_private.login_tentativas WHERE chave = p_chave FOR UPDATE;
  IF p_acao = 'reservar' THEN
    IF estado.bloqueado_ate > instante THEN
      espera := pg_catalog.ceil(EXTRACT(EPOCH FROM (estado.bloqueado_ate - instante)))::INTEGER;
      RETURN pg_catalog.jsonb_build_object('allowed',FALSE,'attempt_id',NULL,'retry_after',espera,'remaining',0,'blocked',TRUE,'finalized',FALSE);
    END IF;
    IF estado.bloqueado_ate IS NOT NULL OR estado.janela_em <= instante - INTERVAL '15 minutes' THEN
      estado.falhas := 0; estado.janela_em := instante; estado.bloqueado_ate := NULL;
    END IF;
    espera := GREATEST(0, pg_catalog.ceil(EXTRACT(EPOCH FROM (GREATEST(estado.proxima_em, estado.pendente_ate) - instante)))::INTEGER);
    IF espera > 0 THEN
      RETURN pg_catalog.jsonb_build_object('allowed',FALSE,'attempt_id',NULL,'retry_after',espera,'remaining',5-estado.falhas,'blocked',FALSE,'finalized',FALSE);
    END IF;
    estado.tentativa := pg_catalog.gen_random_uuid(); estado.pendente_ate := instante + INTERVAL '30 seconds'; estado.proxima_em := instante + INTERVAL '5 seconds';
  ELSE
    IF estado.tentativa IS DISTINCT FROM p_tentativa OR estado.pendente_ate <= instante THEN
      RETURN pg_catalog.jsonb_build_object('allowed',FALSE,'attempt_id',NULL,'retry_after',5,'remaining',5-estado.falhas,'blocked',FALSE,'finalized',FALSE);
    END IF;
    IF p_acao = 'falhou' THEN
      estado.falhas := LEAST(5, estado.falhas + 1);
      IF estado.falhas >= 5 THEN estado.bloqueado_ate := instante + INTERVAL '15 minutes'; END IF;
    ELSIF p_acao = 'sucesso' THEN
      estado.falhas := 0; estado.janela_em := instante; estado.bloqueado_ate := NULL;
    END IF;
    estado.tentativa := NULL; estado.pendente_ate := NULL; finalizada := TRUE;
  END IF;
  UPDATE caipo_private.login_tentativas SET falhas=estado.falhas, janela_em=estado.janela_em,
    proxima_em=estado.proxima_em, bloqueado_ate=estado.bloqueado_ate, tentativa=estado.tentativa,
    pendente_ate=estado.pendente_ate, atualizado_em=instante WHERE chave=p_chave;
  espera := GREATEST(0, pg_catalog.ceil(EXTRACT(EPOCH FROM (GREATEST(estado.proxima_em, estado.bloqueado_ate) - instante)))::INTEGER);
  RETURN pg_catalog.jsonb_build_object('allowed',p_acao='reservar','attempt_id',estado.tentativa,
    'retry_after',espera,'remaining',5-estado.falhas,'blocked',COALESCE(estado.bloqueado_ate > instante,FALSE),'finalized',finalizada);
END;
$login_limit$;
REVOKE ALL ON FUNCTION public.caipo_login_tentativa(TEXT,TEXT,UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_login_tentativa(TEXT,TEXT,UUID) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

-- A primeira tentativa deve ser liberada imediatamente.
BEGIN;
ALTER TABLE caipo_private.login_tentativas ALTER COLUMN proxima_em SET DEFAULT '-infinity'::timestamptz;
NOTIFY pgrst, 'reload schema';
COMMIT;

BEGIN;
ALTER TABLE caipo_private.login_tentativas ALTER COLUMN proxima_em SET DEFAULT pg_catalog.statement_timestamp();
NOTIFY pgrst, 'reload schema';
COMMIT;

BEGIN;
CREATE TABLE IF NOT EXISTS public.cronograma_progresso (
  usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  cronograma_id UUID NOT NULL REFERENCES public.cronogramas(id) ON DELETE CASCADE,
  sessao_id UUID NOT NULL REFERENCES public.cronograma_sessoes(id) ON DELETE CASCADE,
  data_original DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendente','em_andamento','concluido','reagendado')),
  data_agendada DATE,
  horario_inicio TEXT CHECK (horario_inicio ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  horario_fim TEXT CHECK (horario_fim ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(sessao_id,data_original),
  CHECK ((data_agendada IS NULL AND horario_inicio IS NULL AND horario_fim IS NULL)
    OR (data_agendada IS NOT NULL AND horario_inicio IS NOT NULL AND horario_fim IS NOT NULL AND horario_fim > horario_inicio))
);
CREATE INDEX IF NOT EXISTS cronograma_progresso_usuario_datas_idx ON public.cronograma_progresso(usuario_id,cronograma_id,data_original);
CREATE INDEX IF NOT EXISTS cronograma_progresso_agendada_idx ON public.cronograma_progresso(usuario_id,cronograma_id,data_agendada) WHERE data_agendada IS NOT NULL;
ALTER TABLE public.cronograma_progresso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cronograma_progresso FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.cronograma_progresso TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.cronograma_progresso TO service_role;
DROP POLICY IF EXISTS cronograma_progresso_select_owner ON public.cronograma_progresso;
CREATE POLICY cronograma_progresso_select_owner ON public.cronograma_progresso FOR SELECT TO authenticated USING ((SELECT auth.uid())=usuario_id);

-- Só o servidor autenticado pode alterar ocorrências; não modifica a semana modelo.
CREATE OR REPLACE FUNCTION public.caipo_salvar_progresso_cronograma(
  p_usuario_id UUID,p_sessao_id UUID,p_data_original DATE,p_status TEXT,p_hoje DATE,
  p_data_agendada DATE DEFAULT NULL,p_horario_inicio TEXT DEFAULT NULL,p_horario_fim TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $progresso$
DECLARE sessao RECORD; anterior public.cronograma_progresso%ROWTYPE; salvo public.cronograma_progresso%ROWTYPE;
  destino DATE; inicio TEXT; fim TEXT;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('pendente','em_andamento','concluido','reagendado') OR p_data_original IS NULL OR p_hoje IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1128352078,pg_catalog.hashtext(p_usuario_id::TEXT));
  SELECT s.*,c.usuario_id INTO sessao FROM public.cronograma_sessoes s JOIN public.cronogramas c ON c.id=s.cronograma_id
    WHERE s.id=p_sessao_id AND c.usuario_id=p_usuario_id AND c.updated_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_SESSAO_NAO_ENCONTRADA'; END IF;
  IF COALESCE(sessao.tipo,'estudo') NOT IN ('estudo','revisao') OR EXTRACT(DOW FROM p_data_original)::INTEGER<>sessao.dia_semana THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_DADOS_INVALIDOS';
  END IF;
  SELECT * INTO anterior FROM public.cronograma_progresso WHERE sessao_id=p_sessao_id AND data_original=p_data_original FOR UPDATE;
  -- Uma ocorrência começa no próprio dia; sessões já acompanhadas podem ser reagendadas ou concluídas depois.
  IF NOT FOUND AND p_data_original<>p_hoje THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_FORA_DO_DIA';
  END IF;
  destino:=anterior.data_agendada; inicio:=anterior.horario_inicio; fim:=anterior.horario_fim;
  IF p_status='reagendado' THEN
    IF p_data_agendada IS NULL OR p_data_agendada<p_hoje OR p_horario_inicio IS NULL OR p_horario_fim IS NULL
      OR p_horario_inicio !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR p_horario_fim !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR p_horario_fim<=p_horario_inicio THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_DADOS_INVALIDOS';
    END IF;
    destino:=p_data_agendada; inicio:=p_horario_inicio; fim:=p_horario_fim;
    IF EXISTS (
      SELECT 1 FROM public.cronograma_sessoes s
      LEFT JOIN public.cronograma_progresso p ON p.sessao_id=s.id AND p.data_original=destino
      WHERE s.cronograma_id=sessao.cronograma_id AND s.dia_semana=EXTRACT(DOW FROM destino)::INTEGER
        AND COALESCE(s.tipo,'estudo')<>'pausa' AND COALESCE(p.data_agendada,destino)=destino
        AND NOT(s.id=p_sessao_id AND p_data_original=destino)
        AND COALESCE(p.horario_inicio,s.horario_inicio)<fim AND COALESCE(p.horario_fim,s.horario_fim)>inicio
      UNION ALL
      SELECT 1 FROM public.cronograma_progresso p JOIN public.cronograma_sessoes s ON s.id=p.sessao_id
      WHERE p.usuario_id=p_usuario_id AND p.cronograma_id=sessao.cronograma_id AND p.data_agendada=destino AND p.data_original<>destino
        AND NOT(p.sessao_id=p_sessao_id AND p.data_original=p_data_original)
        AND p.horario_inicio<fim AND p.horario_fim>inicio
    ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_CONFLITO'; END IF;
  ELSIF p_status IN ('em_andamento','concluido') AND COALESCE(destino,p_data_original)<>p_hoje
    AND NOT (p_status='concluido' AND COALESCE(anterior.status,'') IN ('em_andamento','concluido') AND COALESCE(destino,p_data_original)<p_hoje) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_FORA_DO_DIA';
  END IF;
  IF p_status='em_andamento' AND anterior.status='concluido' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CRONOGRAMA_JA_CONCLUIDO';
  END IF;
  INSERT INTO public.cronograma_progresso(usuario_id,cronograma_id,sessao_id,data_original,status,data_agendada,horario_inicio,horario_fim,atualizado_em)
    VALUES(p_usuario_id,sessao.cronograma_id,p_sessao_id,p_data_original,p_status,destino,inicio,fim,pg_catalog.clock_timestamp())
    ON CONFLICT(sessao_id,data_original) DO UPDATE SET status=EXCLUDED.status,data_agendada=EXCLUDED.data_agendada,
      horario_inicio=EXCLUDED.horario_inicio,horario_fim=EXCLUDED.horario_fim,atualizado_em=EXCLUDED.atualizado_em
    RETURNING * INTO salvo;
  RETURN pg_catalog.to_jsonb(salvo);
END;
$progresso$;
REVOKE ALL ON FUNCTION public.caipo_salvar_progresso_cronograma(UUID,UUID,DATE,TEXT,DATE,DATE,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_salvar_progresso_cronograma(UUID,UUID,DATE,TEXT,DATE,DATE,TEXT,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;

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


BEGIN;

CREATE TABLE IF NOT EXISTS public.caipo_acompanhamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('rotina','diario','semanal')),
  periodo DATE NOT NULL,
  respostas JSONB NOT NULL CHECK (jsonb_typeof(respostas)='object'),
  sugestoes JSONB NOT NULL CHECK (jsonb_typeof(sugestoes)='array' AND jsonb_array_length(sugestoes)<=3),
  resumo TEXT NOT NULL CHECK (char_length(resumo) BETWEEN 1 AND 4000),
  decisoes JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(decisoes)='object'),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT caipo_acompanhamentos_usuario_tipo_periodo_key UNIQUE (usuario_id,tipo,periodo)
);
CREATE INDEX IF NOT EXISTS caipo_acompanhamentos_usuario_periodo_idx ON public.caipo_acompanhamentos(usuario_id,periodo);
ALTER TABLE public.caipo_acompanhamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.caipo_acompanhamentos FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.caipo_acompanhamentos TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.caipo_acompanhamentos TO service_role;
DROP POLICY IF EXISTS caipo_acompanhamentos_select_owner ON public.caipo_acompanhamentos;
CREATE POLICY caipo_acompanhamentos_select_owner ON public.caipo_acompanhamentos FOR SELECT TO authenticated
  USING ((SELECT auth.uid())=usuario_id);

-- Only validated server-generated suggestions are stored; browsers cannot submit actions.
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
  esperado := CASE WHEN p_tipo='semanal' THEN hoje-((EXTRACT(ISODOW FROM hoje)::INTEGER)-1) ELSE hoje END;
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
  decisao TEXT; campo TEXT; valor INTEGER; minimo INTEGER; maximo INTEGER;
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
  SELECT valor INTO sugestao FROM pg_catalog.jsonb_array_elements(relato.sugestoes) AS s(valor) WHERE valor->>'id'=p_sugestao_id;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_SUGESTAO_NAO_ENCONTRADA'; END IF;
  IF relato.decisoes ? p_sugestao_id THEN
    IF relato.decisoes->>p_sugestao_id=decisao THEN RETURN pg_catalog.to_jsonb(relato); END IF;
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_DECISAO_JA_REGISTRADA';
  END IF;
  esperado := CASE WHEN relato.tipo='semanal' THEN hoje-(EXTRACT(ISODOW FROM hoje)::INTEGER-1) ELSE hoje END;
  IF relato.periodo<>esperado THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_PERIODO_EXPIRADO'; END IF;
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
        valor := (depois->>campo)::INTEGER;
        IF valor NOT BETWEEN minimo AND maximo OR (antes->>campo)::INTEGER NOT BETWEEN minimo AND maximo THEN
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
        FOR item IN SELECT valor FROM pg_catalog.jsonb_array_elements(acao->'sessoes') AS s(valor) LOOP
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


BEGIN;

-- Qualify JSON aliases and use an unambiguous configuration variable.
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
  esperado := CASE WHEN relato.tipo='semanal' THEN hoje-(EXTRACT(ISODOW FROM hoje)::INTEGER-1) ELSE hoje END;
  IF relato.periodo<>esperado THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='CAIPO_PERIODO_EXPIRADO'; END IF;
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
REVOKE ALL ON FUNCTION public.caipo_decidir_acompanhamento(UUID,UUID,TEXT,BOOLEAN,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_decidir_acompanhamento(UUID,UUID,TEXT,BOOLEAN,TEXT) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
-- Convites e feedback semanal com recuperação na segunda-feira.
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

-- Recuperação semanal durante os dias úteis e lembretes posteriores.
BEGIN;

-- A weekly period starts on Saturday and stays answerable through Friday.
-- Postponing a reminder must not make its questionnaire expire on Tuesday.
CREATE OR REPLACE FUNCTION public.caipo_semana_feedback(p_hoje DATE)
RETURNS DATE LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=''
AS $semana$
  SELECT p_hoje-(EXTRACT(ISODOW FROM p_hoje)::INTEGER-1)
    -CASE WHEN EXTRACT(ISODOW FROM p_hoje)::INTEGER BETWEEN 1 AND 5 THEN 7 ELSE 0 END;
$semana$;
REVOKE ALL ON FUNCTION public.caipo_semana_feedback(DATE) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_semana_feedback(DATE) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;

-- Apresentação guiada do Caipo, com preferência por conta.
BEGIN;

ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS tutorial_status TEXT NOT NULL DEFAULT 'pendente';
DO $tutorial$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='public.usuarios'::regclass AND conname='usuarios_tutorial_status_check'
  ) THEN
    ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_tutorial_status_check
      CHECK (tutorial_status IN ('pendente','dispensado','concluido'));
  END IF;
END;
$tutorial$;
COMMENT ON COLUMN public.usuarios.tutorial_status IS 'First guided tour state; manual replay does not reset completed status.';

NOTIFY pgrst,'reload schema';
COMMIT;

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
