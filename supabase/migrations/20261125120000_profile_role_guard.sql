-- Roles are stored on profiles and changed only with the service-role key.
-- user_metadata is writable by the signed-in user, so it is never a source of role.
-- Run this in the Supabase SQL editor if the earlier migrations are already applied.
-- "Success. No rows returned" is expected.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') = 'anon' THEN
    RAISE EXCEPTION 'Public signup is disabled.';
  END IF;

  INSERT INTO public.profiles (id, name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''), split_part(NEW.email, '@', 1)),
    NEW.email,
    'access'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only an admin can change roles.';
  END IF;

  IF current_setting('app.profile_sync', true) = '1' THEN
    NEW.role := OLD.role;
    RETURN NEW;
  END IF;

  IF OLD.role = 'admin' AND NEW.role IS DISTINCT FROM 'admin' THEN
    IF (
      SELECT count(*)
      FROM public.profiles
      WHERE role = 'admin'
        AND id <> OLD.id
    ) < 1 THEN
      RAISE EXCEPTION 'At least one admin is required.';
    END IF;
  END IF;

  IF NEW.role NOT IN ('admin', 'access') THEN
    RAISE EXCEPTION 'Invalid role.';
  END IF;

  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
     AND current_setting('app.profile_sync', true) IS DISTINCT FROM '1'
     AND NOT public.is_admin() THEN
    NEW.email := OLD.email;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role' THEN
    NEW.role := 'access';
  END IF;

  IF NEW.role NOT IN ('admin', 'access') THEN
    NEW.role := 'access';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_insert ON public.profiles;
CREATE TRIGGER profiles_protect_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_insert();

DROP POLICY IF EXISTS profiles_update ON public.profiles;

REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_user_email_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_insert() FROM PUBLIC, anon, authenticated;
