BEGIN;

-- A weekly period starts on Saturday and stays answerable through Friday.
-- Postponing a reminder must not make its questionnaire expire on Tuesday.
CREATE OR REPLACE FUNCTION public.caipo_semana_feedback(p_hoje DATE)
RETURNS DATE LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=''
AS $semana$
  SELECT p_hoje-(EXTRACT(ISODOW FROM p_hoje)::INTEGER-1)
    -CASE WHEN EXTRACT(ISODOW FROM p_hoje)::INTEGER BETWEEN 1 AND 5 THEN 7 ELSE 0 END;
$semana$;
REVOKE ALL ON FUNCTION public.caipo_semana_feedback(DATE) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.caipo_semana_feedback(DATE) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
