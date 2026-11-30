-- Nome de usuário único para o acesso.
-- Não altera senha, permissão, veículo, financeiro nem o e-mail já gravado no Auth.
-- Executar no Supabase → SQL Editor → Run.

CREATE TABLE IF NOT EXISTS public.user_usernames (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  username text NOT NULL,
  contact_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS user_usernames_username_uidx
  ON public.user_usernames (username);

COMMENT ON TABLE public.user_usernames IS
  'Identificação de login. contact_email é só contato e recuperação; não autentica.';

ALTER TABLE public.user_usernames ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_usernames_select_own ON public.user_usernames;
CREATE POLICY user_usernames_select_own
  ON public.user_usernames
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT ON public.user_usernames TO authenticated;

CREATE OR REPLACE FUNCTION public._username_livre(p_username text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.user_usernames WHERE username = p_username
  );
$$;

DO $$
DECLARE
  rec record;
  base text;
  candidate text;
  n integer;
BEGIN
  FOR rec IN
    SELECT id, lower(email) AS email, raw_user_meta_data, created_at
    FROM auth.users
    WHERE coalesce(email, '') ~ '@gestor\.(invalid|local)$'
    ORDER BY created_at
  LOOP
    IF EXISTS (SELECT 1 FROM public.user_usernames WHERE user_id = rec.id) THEN
      CONTINUE;
    END IF;
    base := split_part(rec.email, '@', 1);
    IF base ~ '^[a-z0-9._-]{3,48}$' AND public._username_livre(base) THEN
      INSERT INTO public.user_usernames (user_id, username, contact_email)
      VALUES (rec.id, base, NULL)
      ON CONFLICT (user_id) DO NOTHING;
      UPDATE auth.users
      SET raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('username', base)
      WHERE id = rec.id;
    END IF;
  END LOOP;

  FOR rec IN
    SELECT id, lower(email) AS email, raw_user_meta_data, created_at
    FROM auth.users
    WHERE coalesce(email, '') !~ '@gestor\.(invalid|local)$'
      AND coalesce(email, '') <> ''
    ORDER BY created_at
  LOOP
    IF EXISTS (SELECT 1 FROM public.user_usernames WHERE user_id = rec.id) THEN
      CONTINUE;
    END IF;
    base := regexp_replace(split_part(rec.email, '@', 1), '[^a-z0-9._-]', '', 'g');
    base := regexp_replace(base, '\.+', '.', 'g');
    base := trim(both '.' from base);
    IF length(base) < 3 THEN
      base := 'usuario';
    END IF;
    base := left(base, 48);
    candidate := base;
    n := 2;
    WHILE NOT public._username_livre(candidate) LOOP
      candidate := left(base, 44) || '.' || n::text;
      n := n + 1;
      EXIT WHEN n > 50;
    END LOOP;
    IF public._username_livre(candidate) THEN
      INSERT INTO public.user_usernames (user_id, username, contact_email)
      VALUES (rec.id, candidate, rec.email)
      ON CONFLICT (user_id) DO NOTHING;
      UPDATE auth.users
      SET raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
        || jsonb_build_object('username', candidate, 'contact_email', rec.email)
      WHERE id = rec.id;
    END IF;
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public._username_livre(text);

NOTIFY pgrst, 'reload schema';

SELECT username, contact_email, user_id
FROM public.user_usernames
ORDER BY username;
