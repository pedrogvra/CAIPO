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
