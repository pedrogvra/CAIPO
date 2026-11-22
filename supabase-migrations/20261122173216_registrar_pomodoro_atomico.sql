BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS caipo_historico_diario_usuario_data_idx
  ON public.historico_diario (usuario_id, data);
CREATE INDEX IF NOT EXISTS caipo_ofensiva_usuario_data_idx
  ON public.ofensiva (usuario_id, data);

CREATE OR REPLACE FUNCTION public.caipo_registrar_pomodoro(
  p_id UUID, p_usuario UUID, p_materia_id UUID, p_materia_nome TEXT,
  p_planejada INTEGER, p_real INTEGER, p_status TEXT, p_motivo TEXT, p_fuso TEXT
)
RETURNS JSONB
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = ''
AS $registro$
DECLARE
  v_sessao public.pomodoro_sessoes%ROWTYPE;
  v_dia DATE := (now() AT TIME ZONE p_fuso)::date;
  v_hoje TEXT := to_char(v_dia, 'YYYY-MM-DD');
  v_streak INTEGER;
  v_recorde INTEGER;
  v_minutos INTEGER := coalesce(nullif(p_real, 0), p_planejada);
BEGIN
  -- Serialize changes to the same account's day and streak across devices.
  PERFORM pg_advisory_xact_lock(hashtextextended('caipo:pomodoro:' || p_usuario::text, 0));

  INSERT INTO public.pomodoro_sessoes (
    id, usuario_id, materia_id, materia_nome, duracao_planejada, duracao_real, status, motivo_pausa
  ) VALUES (
    p_id, p_usuario,
    (SELECT m.id FROM public.materias AS m WHERE m.id = p_materia_id AND m.usuario_id = p_usuario),
    p_materia_nome, p_planejada, p_real, p_status, p_motivo
  ) ON CONFLICT (id) DO NOTHING
  RETURNING * INTO v_sessao;

  IF NOT FOUND THEN
    SELECT s.* INTO v_sessao FROM public.pomodoro_sessoes AS s
    WHERE s.id = p_id AND s.usuario_id = p_usuario;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Identificador de sessão indisponível.' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('sessao', to_jsonb(v_sessao), 'frequencia_ativa', v_sessao.status = 'concluida');
  END IF;

  IF p_status = 'concluida' THEN
    UPDATE public.historico_diario AS h
    SET tempo_total = coalesce(h.tempo_total, 0) + v_minutos,
        sessoes_concluidas = coalesce(h.sessoes_concluidas, 0) + 1
    WHERE h.id = (
      SELECT anterior.id FROM public.historico_diario AS anterior
      WHERE anterior.usuario_id = p_usuario AND anterior.data = v_hoje
      ORDER BY anterior.created_at, anterior.id LIMIT 1
    );
    IF NOT FOUND THEN
      INSERT INTO public.historico_diario (usuario_id, data, tempo_total, sessoes_concluidas)
      VALUES (p_usuario, v_hoje, v_minutos, 1);
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.ofensiva AS o WHERE o.usuario_id = p_usuario AND o.data = v_hoje AND o.estudou
    ) THEN
      SELECT 1 + coalesce(max(o.streak_atual) FILTER (
        WHERE o.data = to_char(v_dia - 1, 'YYYY-MM-DD') AND o.estudou
      ), 0), coalesce(max(o.maior_streak), 0)
      INTO v_streak, v_recorde
      FROM public.ofensiva AS o WHERE o.usuario_id = p_usuario;

      UPDATE public.ofensiva AS o
      SET estudou = true, streak_atual = v_streak, maior_streak = greatest(v_streak, v_recorde)
      WHERE o.usuario_id = p_usuario AND o.data = v_hoje;
      IF NOT FOUND THEN
        INSERT INTO public.ofensiva (usuario_id, data, estudou, streak_atual, maior_streak)
        VALUES (p_usuario, v_hoje, true, v_streak, greatest(v_streak, v_recorde));
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('sessao', to_jsonb(v_sessao), 'frequencia_ativa', p_status = 'concluida');
END;
$registro$;

REVOKE ALL ON FUNCTION public.caipo_registrar_pomodoro(UUID, UUID, UUID, TEXT, INTEGER, INTEGER, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_registrar_pomodoro(UUID, UUID, UUID, TEXT, INTEGER, INTEGER, TEXT, TEXT, TEXT)
  TO service_role;

ALTER FUNCTION public.caipo_frequencia_sessoes_diarias(UUID, TEXT) SET search_path = '';
NOTIFY pgrst, 'reload schema';
COMMIT;
