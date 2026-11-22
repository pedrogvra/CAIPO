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
