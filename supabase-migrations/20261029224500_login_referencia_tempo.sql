BEGIN;
ALTER TABLE caipo_private.login_tentativas ALTER COLUMN proxima_em SET DEFAULT pg_catalog.statement_timestamp();
NOTIFY pgrst, 'reload schema';
COMMIT;
