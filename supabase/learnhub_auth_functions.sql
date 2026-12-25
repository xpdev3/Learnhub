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
-- NOTE (2026-12-25 signup fix): the RETURNING columns are cast ::text to match
-- the declared TABLE(...) result types. Without the casts, plpgsql raised
-- ERROR 42804 ("structure of query does not match function result type") on
-- every call — seeded logins worked, but no new user could ever register.
CREATE OR REPLACE FUNCTION public.learnhub_register_user(p_email text, p_full_name text, p_password text)
RETURNS TABLE(id bigint, email text, full_name text, role text, created_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions, pg_catalog
AS $$
BEGIN
  RETURN QUERY
  WITH ins AS (
    INSERT INTO public.users(email, password_hash, full_name, role)
    VALUES (lower(p_email), extensions.crypt(p_password, extensions.gen_salt('bf', 10)), p_full_name, 'ROLE_STUDENT')
    RETURNING users.id AS id, users.email::text AS email, users.full_name::text AS full_name,
              users.role::text AS role, users.created_at AS created_at
  )
  SELECT ins.id, ins.email, ins.full_name, ins.role, ins.created_at FROM ins;
END
$$;

REVOKE ALL ON FUNCTION public.learnhub_verify_password(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.learnhub_register_user(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.learnhub_verify_password(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.learnhub_register_user(text, text, text) TO service_role;

-- ============================================================================
-- Service-role table/sequence privileges (applied live 2026-12-25)
-- ============================================================================
-- The tables above were originally created with only `Dxtm` (truncate/
-- references/trigger/maintain) for service_role — no SELECT/INSERT/UPDATE/
-- DELETE. Login still worked (SECURITY DEFINER RPC above), but every direct
-- PostgREST query from the Edge Function (e.g. /auth/me, /courses) failed
-- with permission denied, leaving the SPA on an empty page after login.
-- The Edge Function accesses data as service_role server-side only, so:
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.users, public.courses, public.lessons, public.enrollments,
     public.lesson_progress, public.quizzes, public.questions, public.quiz_attempts
  TO service_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;
