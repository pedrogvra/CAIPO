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
