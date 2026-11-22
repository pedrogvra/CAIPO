BEGIN;

ALTER TABLE caipo_private.push_envios ADD COLUMN IF NOT EXISTS periodo_convite DATE;
CREATE INDEX IF NOT EXISTS caipo_push_envios_convite_idx
  ON caipo_private.push_envios (endpoint, periodo_convite) WHERE periodo_convite IS NOT NULL;

-- Match diasConvitesDaSemana in the app so push and in-app prompts use the same study days.
CREATE OR REPLACE FUNCTION caipo_private.dia_convite_push(p_usuario UUID, p_dia DATE)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path = ''
AS $dia_convite$
DECLARE
  usuario TEXT := lower(p_usuario::text);
  hash BIGINT := 2166136261;
  dia INTEGER := EXTRACT(ISODOW FROM p_dia)::integer - 1;
  semana BIGINT := floor(((p_dia - dia) - DATE '1970-01-01')::numeric / 7)::bigint;
  deslocamento BIGINT;
BEGIN
  FOR i IN 1..length(usuario) LOOP
    hash := ((hash # ascii(substr(usuario, i, 1))::bigint) * 16777619) % 4294967296;
  END LOOP;
  deslocamento := (hash % 7 + semana % 7 + 7) % 7;
  RETURN (dia - deslocamento + 7) % 7 IN (0, 2, 4);
END;
$dia_convite$;
REVOKE ALL ON FUNCTION caipo_private.dia_convite_push(UUID, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION caipo_private.dia_convite_push(UUID, DATE) TO service_role;

-- Invitations share the existing planning receipt. An upcoming session can use that slot
-- for its check-in instead of sending a second notification.
CREATE OR REPLACE FUNCTION public.caipo_push_pendentes(p_agora TIMESTAMPTZ DEFAULT now())
RETURNS TABLE (endpoint TEXT, auth TEXT, p256dh TEXT, evento TEXT, tipo TEXT, mensagem TEXT)
LANGUAGE SQL VOLATILE SECURITY INVOKER SET search_path = ''
AS $$
  WITH dispositivos AS NOT MATERIALIZED (
    SELECT d.*, p_agora AT TIME ZONE d.fuso AS agora_local
    FROM public.caipo_push_dispositivos AS d
  ), horarios AS (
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
  ), proximos AS (
    SELECT h.* FROM horarios AS h
    WHERE h.inicio > p_agora AND h.inicio <= p_agora + INTERVAL '10 minutes'
  ), janelas_convites AS (
    SELECT d.endpoint, d.usuario_id, d.agora_local::date AS hoje,
      d.agora_local::time >= TIME '18:00' AND d.agora_local::time < TIME '19:00' AS fim_dia,
      public.caipo_semana_feedback(d.agora_local::date) AS semana_feedback,
      caipo_private.dia_convite_push(d.usuario_id, d.agora_local::date) AS dia_selecionado
    FROM dispositivos AS d
    WHERE (d.foco_em IS NULL OR d.foco_em <= p_agora)
      AND (
        (d.agora_local::time >= TIME '18:00' AND d.agora_local::time < TIME '19:00')
        OR EXISTS (SELECT 1 FROM proximos AS h WHERE h.endpoint = d.endpoint)
      )
      AND EXISTS (
        SELECT 1 FROM public.questionario_progresso AS p
        WHERE p.usuario_id = d.usuario_id
          AND (p.concluido IS TRUE OR CASE
            WHEN jsonb_typeof(p.respostas_json #> '{diagnostico_inicial,respostas}') = 'object'
            THEN (SELECT count(*) FROM jsonb_object_keys(p.respostas_json #> '{diagnostico_inicial,respostas}')) >= 10
            ELSE false END)
      )
  ), eventos AS (
    SELECT d.endpoint, 'foco-dia:' || (d.foco_em AT TIME ZONE d.fuso)::date AS evento,
      'foco'::TEXT AS tipo, ''::TEXT AS mensagem, d.foco_em AS prioridade, NULL::date AS semana_prioridade, NULL::date AS periodo_convite
    FROM public.caipo_push_dispositivos AS d
    WHERE d.foco_em > p_agora - INTERVAL '10 minutes' AND d.foco_em <= p_agora
    UNION ALL
    SELECT h.endpoint, 'planejamento-dia:' || d.agora_local::date,
      CASE WHEN c.dia_selecionado AND NOT EXISTS (
        SELECT 1 FROM public.caipo_acompanhamentos AS a
        WHERE a.usuario_id = c.usuario_id AND a.tipo = 'rotina' AND a.periodo = c.hoje
      ) THEN 'convite_rotina' ELSE 'cronograma' END,
      'Às ' || left(h.hora, 5) || ' começa sua sessão de ' || left(h.materia, 70) || '.',
      h.inicio, NULL::date, NULL::date
    FROM proximos AS h JOIN dispositivos AS d USING (endpoint)
    LEFT JOIN janelas_convites AS c USING (endpoint)
    UNION ALL
    SELECT d.endpoint, 'planejamento-dia:' || d.agora_local::date, 'prioridade',
      left(m.nome, 65) || CASE m.sessoes WHEN 0 THEN ' está sem sessões de estudo no cronograma.'
        ELSE ' tem só uma sessão de estudo no cronograma.' END,
      p_agora, date_trunc('week', d.agora_local)::date, NULL::date
    FROM dispositivos AS d
    CROSS JOIN LATERAL (
      SELECT c.id FROM public.cronogramas AS c
      WHERE c.usuario_id = d.usuario_id AND c.updated_at IS NOT NULL
      ORDER BY c.updated_at DESC, c.id LIMIT 1
    ) AS plano
    CROSS JOIN LATERAL (
      SELECT mat.nome, count(s.id) AS sessoes
      FROM public.materias AS mat
      LEFT JOIN public.cronograma_sessoes AS s ON s.cronograma_id = plano.id
        AND coalesce(s.tipo, 'estudo') = 'estudo' AND lower(btrim(s.materia)) = lower(btrim(mat.nome))
      WHERE mat.usuario_id = d.usuario_id AND mat.peso_prioridade >= 15
      GROUP BY mat.id, mat.nome, mat.peso_prioridade
      HAVING count(s.id) < 2
      ORDER BY mat.peso_prioridade DESC, count(s.id), mat.nome, mat.id
      LIMIT 1
    ) AS m
    WHERE d.agora_local::time >= TIME '18:00' AND d.agora_local::time < TIME '19:00'
      AND NOT EXISTS (
        SELECT 1 FROM caipo_private.push_envios AS r
        WHERE r.endpoint = d.endpoint AND r.semana_prioridade = date_trunc('week', d.agora_local)::date
          AND (r.entregue OR r.tentativa_em > p_agora - INTERVAL '90 seconds')
      )
    UNION ALL
    SELECT c.endpoint, 'planejamento-dia:' || c.hoje, 'convite_diario',
      '', p_agora, NULL::date, NULL::date
    FROM janelas_convites AS c
    WHERE c.fim_dia AND c.dia_selecionado
      AND EXISTS (
        SELECT 1 FROM public.historico_diario AS h
        WHERE h.usuario_id = c.usuario_id AND h.data = c.hoje::text AND h.sessoes_concluidas > 0
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.caipo_acompanhamentos AS a
        WHERE a.usuario_id = c.usuario_id AND a.tipo = 'diario' AND a.periodo = c.hoje
      )
    UNION ALL
    SELECT c.endpoint, 'planejamento-dia:' || c.hoje,
      CASE WHEN EXTRACT(ISODOW FROM c.hoje) IN (6, 7) THEN 'convite_semanal' ELSE 'convite_semanal_atrasado' END,
      '', p_agora, NULL::date, c.semana_feedback
    FROM janelas_convites AS c
    WHERE c.fim_dia
      AND EXISTS (
        SELECT 1 FROM public.historico_diario AS h
        WHERE h.usuario_id = c.usuario_id AND h.sessoes_concluidas > 0
          AND h.data BETWEEN c.semana_feedback::text AND least(c.hoje, c.semana_feedback + 6)::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.caipo_acompanhamentos AS a
        WHERE a.usuario_id = c.usuario_id AND a.tipo = 'semanal' AND a.periodo = c.semana_feedback
      )
      AND NOT EXISTS (
        SELECT 1 FROM caipo_private.push_envios AS r
        WHERE r.endpoint = c.endpoint AND r.periodo_convite = c.semana_feedback
          AND (r.entregue OR r.tentativa_em > p_agora - INTERVAL '90 seconds')
      )
  ), candidatos AS MATERIALIZED (
    SELECT DISTINCT ON (e.endpoint, e.evento) e.* FROM eventos AS e
    LEFT JOIN caipo_private.push_envios AS r ON r.endpoint = e.endpoint AND r.evento = e.evento
    WHERE r.endpoint IS NULL OR (NOT r.entregue AND r.tentativa_em <= p_agora - INTERVAL '90 seconds')
    ORDER BY e.endpoint, e.evento, e.prioridade, CASE e.tipo
      WHEN 'prioridade' THEN 0
      WHEN 'convite_semanal' THEN 1
      WHEN 'convite_semanal_atrasado' THEN 1
      ELSE 2 END
  ), reservados AS (
    INSERT INTO caipo_private.push_envios AS r (endpoint, evento, tentativa_em, semana_prioridade, periodo_convite)
    SELECT c.endpoint, c.evento, p_agora, c.semana_prioridade, c.periodo_convite
    FROM candidatos AS c ORDER BY c.prioridade LIMIT 100
    ON CONFLICT (endpoint, evento) DO UPDATE SET tentativa_em = EXCLUDED.tentativa_em,
      semana_prioridade = EXCLUDED.semana_prioridade, periodo_convite = EXCLUDED.periodo_convite
    WHERE NOT r.entregue AND r.tentativa_em <= EXCLUDED.tentativa_em - INTERVAL '90 seconds'
    RETURNING r.endpoint, r.evento
  )
  SELECT r.endpoint, d.auth, d.p256dh, r.evento, c.tipo, c.mensagem
  FROM reservados AS r JOIN candidatos AS c USING (endpoint, evento)
  JOIN public.caipo_push_dispositivos AS d USING (endpoint)
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
