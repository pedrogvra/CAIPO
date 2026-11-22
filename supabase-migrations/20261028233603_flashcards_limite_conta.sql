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
