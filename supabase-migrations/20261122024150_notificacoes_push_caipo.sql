BEGIN;
CREATE SCHEMA IF NOT EXISTS caipo_private;

CREATE TABLE IF NOT EXISTS caipo_private.push_config (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  segredo TEXT NOT NULL DEFAULT (gen_random_uuid()::TEXT || gen_random_uuid()::TEXT),
  chave_publica TEXT,
  chave_privada TEXT
);
INSERT INTO caipo_private.push_config (id) VALUES (TRUE) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.caipo_push_dispositivos (
  endpoint TEXT PRIMARY KEY CHECK (
    length(endpoint) <= 2048 AND endpoint ~* '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com|([a-z0-9-]+[.])+notify[.]windows[.]com)/[^[:space:]]+$'
  ),
  usuario_id UUID NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE,
  auth TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  fuso TEXT NOT NULL,
  foco_em TIMESTAMPTZ,
  revisao BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS caipo_push_dispositivos_usuario_idx ON public.caipo_push_dispositivos (usuario_id);

CREATE TABLE IF NOT EXISTS caipo_private.push_envios (
  endpoint TEXT NOT NULL REFERENCES public.caipo_push_dispositivos(endpoint) ON DELETE CASCADE,
  evento TEXT NOT NULL,
  tentativa_em TIMESTAMPTZ NOT NULL,
  entregue BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (endpoint, evento)
);

ALTER TABLE caipo_private.push_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE caipo_private.push_envios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caipo_push_dispositivos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE caipo_private.push_config, caipo_private.push_envios, public.caipo_push_dispositivos FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA caipo_private TO service_role;
GRANT SELECT, UPDATE ON TABLE caipo_private.push_config TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE caipo_private.push_envios, public.caipo_push_dispositivos TO service_role;

CREATE OR REPLACE FUNCTION public.caipo_push_chave_publica()
RETURNS TEXT LANGUAGE SQL STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT chave_publica FROM caipo_private.push_config WHERE id $$;

CREATE OR REPLACE FUNCTION public.caipo_push_config(p_segredo TEXT)
RETURNS JSONB LANGUAGE SQL STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object('publicKey', chave_publica, 'privateKey', chave_privada)
  FROM caipo_private.push_config WHERE id AND segredo = p_segredo
$$;

CREATE OR REPLACE FUNCTION public.caipo_push_guardar_chaves(p_publica TEXT, p_privada TEXT)
RETURNS VOID LANGUAGE SQL VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
  UPDATE caipo_private.push_config SET chave_publica = p_publica, chave_privada = p_privada
  WHERE id AND chave_publica IS NULL
    AND p_publica ~ '^B[A-Za-z0-9_-]{86}$' AND p_privada ~ '^[A-Za-z0-9_-]{43}$'
$$;

CREATE OR REPLACE FUNCTION public.caipo_push_timer(p_usuario UUID, p_endpoint TEXT, p_foco_em TIMESTAMPTZ, p_revisao BIGINT)
RETURNS VOID LANGUAGE SQL VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
  UPDATE public.caipo_push_dispositivos SET foco_em = p_foco_em, revisao = p_revisao
  WHERE usuario_id = p_usuario AND endpoint = p_endpoint AND revisao < p_revisao
$$;

CREATE OR REPLACE FUNCTION public.caipo_push_pendentes(p_agora TIMESTAMPTZ DEFAULT now())
RETURNS TABLE (endpoint TEXT, auth TEXT, p256dh TEXT, evento TEXT, tipo TEXT, mensagem TEXT)
LANGUAGE SQL VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
  WITH horarios AS (
    SELECT d.endpoint, s.id AS sessao_id, s.materia, s.horario_inicio AS hora,
      dia.data_original, (dia.data_original + s.horario_inicio::TIME) AT TIME ZONE d.fuso AS inicio
    FROM public.caipo_push_dispositivos AS d
    CROSS JOIN LATERAL (
      SELECT c.id FROM public.cronogramas AS c
      WHERE c.usuario_id = d.usuario_id AND c.updated_at IS NOT NULL
      ORDER BY c.updated_at DESC, c.id LIMIT 1
    ) AS plano
    CROSS JOIN LATERAL (
      SELECT DISTINCT (instante AT TIME ZONE d.fuso)::DATE AS data_original
      FROM (VALUES (p_agora), (p_agora + INTERVAL '10 minutes')) AS valores(instante)
    ) AS dia
    JOIN public.cronograma_sessoes AS s ON s.cronograma_id = plano.id
      AND s.dia_semana = EXTRACT(DOW FROM dia.data_original)
      AND coalesce(s.tipo, 'estudo') IN ('estudo', 'revisao')
    LEFT JOIN public.cronograma_progresso AS p ON p.sessao_id = s.id AND p.data_original = dia.data_original
    WHERE coalesce(p.status, 'pendente') = 'pendente' AND p.data_agendada IS NULL
    UNION ALL
    SELECT d.endpoint, s.id, s.materia, p.horario_inicio, p.data_original,
      (p.data_agendada + p.horario_inicio::TIME) AT TIME ZONE d.fuso
    FROM public.caipo_push_dispositivos AS d
    JOIN public.cronograma_progresso AS p ON p.usuario_id = d.usuario_id AND p.status IN ('reagendado', 'pendente')
      AND p.data_agendada BETWEEN (p_agora AT TIME ZONE d.fuso)::DATE
        AND ((p_agora + INTERVAL '10 minutes') AT TIME ZONE d.fuso)::DATE
    JOIN public.cronograma_sessoes AS s ON s.id = p.sessao_id AND s.cronograma_id = p.cronograma_id
      AND coalesce(s.tipo, 'estudo') IN ('estudo', 'revisao')
  ), eventos AS (
    SELECT d.endpoint, 'foco:' || extract(epoch FROM d.foco_em)::TEXT AS evento,
      'foco'::TEXT AS tipo, ''::TEXT AS mensagem, d.foco_em AS prioridade
    FROM public.caipo_push_dispositivos AS d
    WHERE d.foco_em > p_agora - INTERVAL '10 minutes' AND d.foco_em <= p_agora
    UNION ALL
    SELECT h.endpoint, 'estudo:' || h.sessao_id || ':' || h.data_original || ':' || extract(epoch FROM h.inicio)::TEXT,
      'cronograma', 'Às ' || left(h.hora, 5) || ' começa sua sessão de ' || left(h.materia, 70) || '.', h.inicio
    FROM horarios AS h WHERE h.inicio > p_agora AND h.inicio <= p_agora + INTERVAL '10 minutes'
  ), candidatos AS MATERIALIZED (
    SELECT DISTINCT ON (e.endpoint, e.evento) e.* FROM eventos AS e
    LEFT JOIN caipo_private.push_envios AS r ON r.endpoint = e.endpoint AND r.evento = e.evento
    WHERE r.endpoint IS NULL OR (NOT r.entregue AND r.tentativa_em <= p_agora - INTERVAL '90 seconds')
    ORDER BY e.endpoint, e.evento, e.prioridade
  ), reservados AS (
    INSERT INTO caipo_private.push_envios AS r (endpoint, evento, tentativa_em)
    SELECT c.endpoint, c.evento, p_agora FROM candidatos AS c ORDER BY c.prioridade LIMIT 100
    ON CONFLICT (endpoint, evento) DO UPDATE SET tentativa_em = EXCLUDED.tentativa_em
    WHERE NOT r.entregue AND r.tentativa_em <= EXCLUDED.tentativa_em - INTERVAL '90 seconds'
    RETURNING r.endpoint, r.evento
  )
  SELECT r.endpoint, d.auth, d.p256dh, r.evento, c.tipo, c.mensagem
  FROM reservados AS r JOIN candidatos AS c USING (endpoint, evento)
  JOIN public.caipo_push_dispositivos AS d USING (endpoint)
$$;

CREATE OR REPLACE FUNCTION public.caipo_push_confirmar(p_endpoint TEXT, p_evento TEXT, p_expirado BOOLEAN)
RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF p_expirado THEN
    DELETE FROM public.caipo_push_dispositivos WHERE endpoint = p_endpoint;
  ELSE
    UPDATE caipo_private.push_envios SET entregue = TRUE WHERE endpoint = p_endpoint AND evento = p_evento;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.caipo_push_chave_publica(), public.caipo_push_config(TEXT),
  public.caipo_push_guardar_chaves(TEXT, TEXT), public.caipo_push_timer(UUID, TEXT, TIMESTAMPTZ, BIGINT),
  public.caipo_push_pendentes(TIMESTAMPTZ), public.caipo_push_confirmar(TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_push_chave_publica(), public.caipo_push_config(TEXT),
  public.caipo_push_guardar_chaves(TEXT, TEXT), public.caipo_push_timer(UUID, TEXT, TIMESTAMPTZ, BIGINT),
  public.caipo_push_pendentes(TIMESTAMPTZ), public.caipo_push_confirmar(TEXT, TEXT, BOOLEAN)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
