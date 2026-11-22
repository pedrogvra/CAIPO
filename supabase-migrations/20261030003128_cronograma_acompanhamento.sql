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
  ELSIF p_status IN ('em_andamento','concluido') AND COALESCE(destino,p_data_original)<>p_hoje THEN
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
