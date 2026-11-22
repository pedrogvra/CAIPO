BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule('caipo-push-minuto', '* * * * *', $job$
  SELECT net.http_post(
    url := 'https://seaesopfvfjacjagswfo.supabase.co/functions/v1/caipo-push',
    headers := jsonb_build_object('x-caipo-cron', segredo, 'Content-Type', 'application/json'),
    timeout_milliseconds := 55000
  )
  FROM caipo_private.push_config
  WHERE id AND (chave_publica IS NULL OR EXISTS (SELECT 1 FROM public.caipo_push_dispositivos));
$job$);

SELECT cron.schedule('caipo-push-limpar-recibos', '27 4 * * *', $job$
  DELETE FROM caipo_private.push_envios WHERE tentativa_em < now() - INTERVAL '2 days';
$job$);
COMMIT;
