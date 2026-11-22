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
