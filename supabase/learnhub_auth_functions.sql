-- LearnHub — Supabase Auth Helper Functions for Edge Functions
-- ============================================================================
-- Applied to the live project (kcwpjnkthebaejuwxwge) as migration
-- `create_learnhub_auth_functions`. Kept here for reproducibility.
--
-- Why: Supabase Edge Functions (Deno) have no BCrypt library available by
-- default, so password verification/hashing stays in Postgres via pgcrypto
-- (installed into the `extensions` schema, Supabase's default for extensions).
-- Both functions are SECURITY DEFINER but EXECUTE is granted ONLY to
-- service_role, so they are not callable with the public anon key.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Returns the user row iff the email exists AND crypt(password, stored_hash)
-- matches the stored BCrypt hash. Empty result = invalid credentials.
CREATE OR REPLACE FUNCTION public.learnhub_verify_password(p_email text, p_password text)
RETURNS TABLE(id bigint, email text, full_name text, role text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions, pg_catalog
AS $$
  SELECT u.id, u.email, u.full_name, u.role, u.created_at
  FROM public.users u
  WHERE lower(u.email) = lower(p_email)
    AND extensions.crypt(p_password, u.password_hash::text) = u.password_hash::text
$$;

-- Registers a student with a BCrypt-hashed password (cost 10, same as Spring).
CREATE OR REPLACE FUNCTION public.learnhub_register_user(p_email text, p_full_name text, p_password text)
RETURNS TABLE(id bigint, email text, full_name text, role text, created_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  RETURN QUERY
  WITH ins AS (
    INSERT INTO public.users(email, password_hash, full_name, role)
    VALUES (lower(p_email), extensions.crypt(p_password, extensions.gen_salt('bf', 10)), p_full_name, 'ROLE_STUDENT')
    RETURNING users.id AS id, users.email AS email, users.full_name AS full_name,
              users.role AS role, users.created_at AS created_at
  )
  SELECT ins.id, ins.email, ins.full_name, ins.role, ins.created_at FROM ins;
END
$$;

REVOKE ALL ON FUNCTION public.learnhub_verify_password(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.learnhub_register_user(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.learnhub_verify_password(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.learnhub_register_user(text, text, text) TO service_role;
