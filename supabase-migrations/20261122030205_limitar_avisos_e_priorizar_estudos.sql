BEGIN;
ALTER TABLE caipo_private.push_envios ADD COLUMN IF NOT EXISTS semana_prioridade DATE;
CREATE INDEX IF NOT EXISTS caipo_push_envios_prioridade_idx
  ON caipo_private.push_envios (endpoint, semana_prioridade) WHERE semana_prioridade IS NOT NULL;

-- The date bucket allows one focus notice and one planning notice per local day.
-- A priority review shares the planning bucket and can carry over to another evening.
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
  ), eventos AS (
    SELECT d.endpoint, 'foco-dia:' || (d.foco_em AT TIME ZONE d.fuso)::date AS evento,
      'foco'::TEXT AS tipo, ''::TEXT AS mensagem, d.foco_em AS prioridade, NULL::date AS semana_prioridade
    FROM public.caipo_push_dispositivos AS d
    WHERE d.foco_em > p_agora - INTERVAL '10 minutes' AND d.foco_em <= p_agora
    UNION ALL
    SELECT h.endpoint, 'planejamento-dia:' || d.agora_local::date,
      'cronograma', 'Às ' || left(h.hora, 5) || ' começa sua sessão de ' || left(h.materia, 70) || '.', h.inicio, NULL::date
    FROM horarios AS h JOIN dispositivos AS d USING (endpoint)
    WHERE h.inicio > p_agora AND h.inicio <= p_agora + INTERVAL '10 minutes'
    UNION ALL
    SELECT d.endpoint, 'planejamento-dia:' || d.agora_local::date, 'prioridade',
      left(m.nome, 65) || CASE m.sessoes WHEN 0 THEN ' está sem sessões de estudo no cronograma.'
        ELSE ' tem só uma sessão de estudo no cronograma.' END,
      p_agora, date_trunc('week', d.agora_local)::date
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
  ), candidatos AS MATERIALIZED (
    SELECT DISTINCT ON (e.endpoint, e.evento) e.* FROM eventos AS e
    LEFT JOIN caipo_private.push_envios AS r ON r.endpoint = e.endpoint AND r.evento = e.evento
    WHERE r.endpoint IS NULL OR (NOT r.entregue AND r.tentativa_em <= p_agora - INTERVAL '90 seconds')
    ORDER BY e.endpoint, e.evento, e.prioridade
  ), reservados AS (
    INSERT INTO caipo_private.push_envios AS r (endpoint, evento, tentativa_em, semana_prioridade)
    SELECT c.endpoint, c.evento, p_agora, c.semana_prioridade FROM candidatos AS c ORDER BY c.prioridade LIMIT 100
    ON CONFLICT (endpoint, evento) DO UPDATE SET tentativa_em = EXCLUDED.tentativa_em,
      semana_prioridade = EXCLUDED.semana_prioridade
    WHERE NOT r.entregue AND r.tentativa_em <= EXCLUDED.tentativa_em - INTERVAL '90 seconds'
    RETURNING r.endpoint, r.evento
  )
  SELECT r.endpoint, d.auth, d.p256dh, r.evento, c.tipo, c.mensagem
  FROM reservados AS r JOIN candidatos AS c USING (endpoint, evento)
  JOIN public.caipo_push_dispositivos AS d USING (endpoint)
$$;

SELECT cron.schedule('caipo-push-limpar-recibos', '27 4 * * *', $job$
  DELETE FROM caipo_private.push_envios WHERE tentativa_em < now() - INTERVAL '8 days';
$job$);
NOTIFY pgrst, 'reload schema';
COMMIT;
