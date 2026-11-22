-- A primeira tentativa deve ser liberada imediatamente.
BEGIN;
ALTER TABLE caipo_private.login_tentativas ALTER COLUMN proxima_em SET DEFAULT '-infinity'::timestamptz;
NOTIFY pgrst, 'reload schema';
COMMIT;
