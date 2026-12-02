-- ES Podcast Studio Bookings
-- Schema, overlap rule, studio-hour checks, and row level security.
-- Run this entire file in the Supabase SQL editor (or via the Supabase CLI).

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- The exclusion constraint needs the btree_gist operator classes during creation.
SET search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'access' CHECK (role IN ('admin', 'access'))
);

CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  email text,
  company text,
  gstin text,
  notes text,
  rate_2cam numeric(12, 2),
  rate_3cam numeric(12, 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT clients_rates_nonneg CHECK (
    (rate_2cam IS NULL OR rate_2cam >= 0)
    AND (rate_3cam IS NULL OR rate_3cam >= 0)
  ),
  CONSTRAINT clients_name_not_blank CHECK (length(btrim(name)) > 0)
);

CREATE TABLE public.settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  open_time time NOT NULL DEFAULT '10:00',
  close_time time NOT NULL DEFAULT '22:00',
  default_rate numeric(12, 2) NOT NULL DEFAULT 2000,
  rate_3cam numeric(12, 2) NOT NULL DEFAULT 3000,
  podcast_editing_price numeric(12, 2) NOT NULL DEFAULT 3000,
  gst_percent numeric(5, 2) NOT NULL DEFAULT 18,
  CONSTRAINT settings_hours_order CHECK (close_time > open_time),
  CONSTRAINT settings_amounts_nonneg CHECK (
    default_rate >= 0
    AND rate_3cam >= 0
    AND podcast_editing_price >= 0
    AND gst_percent >= 0
    AND gst_percent <= 100
  )
);

CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients (id) ON DELETE RESTRICT,
  booking_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'completed', 'cancelled')),
  price_mode text NOT NULL DEFAULT 'fixed' CHECK (price_mode IN ('fixed', 'manual')),
  manual_price_note text,
  gst_applied boolean NOT NULL DEFAULT false,
  gst_percent numeric(5, 2) NOT NULL DEFAULT 18,
  late_night_applied boolean NOT NULL DEFAULT false,
  late_night_charge numeric(12, 2) NOT NULL DEFAULT 0,
  editing_type text NOT NULL DEFAULT 'none' CHECK (editing_type IN ('none', 'podcast', 'other')),
  editing_price numeric(12, 2) NOT NULL DEFAULT 0,
  discount numeric(12, 2) NOT NULL DEFAULT 0,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  gst_amount numeric(12, 2) NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  notes text,
  cancel_reason text,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Date is part of the timestamp, so two bookings on different days never share a span.
  time_span tsrange GENERATED ALWAYS AS (
    tsrange(
      (booking_date + start_time)::timestamp,
      (booking_date + end_time)::timestamp,
      '[)'
    )
  ) STORED,
  CONSTRAINT bookings_time_order CHECK (end_time > start_time),
  CONSTRAINT bookings_gst_range CHECK (gst_percent >= 0 AND gst_percent <= 100),
  CONSTRAINT bookings_amounts_nonneg CHECK (
    late_night_charge >= 0
    AND editing_price >= 0
    AND discount >= 0
    AND subtotal >= 0
    AND gst_amount >= 0
    AND total >= 0
  ),
  CONSTRAINT bookings_totals_match CHECK (
    gst_amount = CASE
      WHEN gst_applied THEN round(subtotal * gst_percent / 100, 2)
      ELSE 0
    END
    AND total = subtotal + gst_amount
  )
);

-- Active bookings on the same date cannot overlap. Cancelled rows are ignored.
-- Adjacent slots are allowed: [10:00, 12:00) does not overlap [12:00, 14:00).
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (
    booking_date WITH =,
    time_span WITH &&
  )
  WHERE (status <> 'cancelled');

CREATE TABLE public.booking_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  start_time time NOT NULL,
  end_time time NOT NULL,
  shoot_type text NOT NULL CHECK (shoot_type IN ('podcast', 'solo', 'board')),
  camera_setup text CHECK (camera_setup IS NULL OR camera_setup IN ('2cam', '3cam')),
  rate_per_hour numeric(12, 2) NOT NULL,
  amount numeric(12, 2) NOT NULL,
  CONSTRAINT segments_time_order CHECK (end_time > start_time),
  CONSTRAINT segments_amounts_nonneg CHECK (rate_per_hour >= 0 AND amount >= 0)
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE RESTRICT,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  type text NOT NULL CHECK (type IN ('advance', 'payment', 'refund')),
  mode text NOT NULL CHECK (mode IN ('upi', 'cash', 'bank', 'cheque', 'card', 'other')),
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  reference text,
  note text,
  recorded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  action text NOT NULL,
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX bookings_date_idx ON public.bookings (booking_date);
CREATE INDEX bookings_client_idx ON public.bookings (client_id);
CREATE INDEX bookings_status_idx ON public.bookings (status);
CREATE INDEX segments_booking_idx ON public.booking_segments (booking_id);
CREATE INDEX payments_booking_idx ON public.payments (booking_id);
CREATE INDEX payments_paid_on_idx ON public.payments (paid_on);
CREATE INDEX clients_name_idx ON public.clients (name);
CREATE INDEX audit_booking_idx ON public.audit_log (booking_id);
CREATE INDEX audit_created_idx ON public.audit_log (created_at DESC);

INSERT INTO public.settings (
  id, open_time, close_time, default_rate, rate_3cam, podcast_editing_price, gst_percent
) VALUES (
  1, '10:00', '22:00', 2000, 3000, 3000, 18
);

-- ---------------------------------------------------------------------------
-- Role helpers. SECURITY DEFINER so policies can read profiles without recursion.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'access')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- ---------------------------------------------------------------------------
-- Profiles stay in sync with Auth. A role can change only as the service role.
-- ---------------------------------------------------------------------------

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

  -- Role never comes from user_metadata. Callers can edit that JSON themselves.
  -- The service role sets admin or access after this row exists.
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

CREATE OR REPLACE FUNCTION public.handle_user_email_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.profile_sync', '1', true);
  UPDATE public.profiles
  SET email = NEW.email
  WHERE id = NEW.id;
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

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER on_auth_user_email_changed
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  WHEN (NEW.email IS DISTINCT FROM OLD.email)
  EXECUTE FUNCTION public.handle_user_email_change();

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

CREATE TRIGGER profiles_protect
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile();

CREATE TRIGGER profiles_protect_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_insert();

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_user_email_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_insert() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Booking rules: studio hours, cancellation identity, segment math.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_booking_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  open_t time;
  close_t time;
BEGIN
  SELECT open_time, close_time INTO open_t, close_t
  FROM public.settings
  WHERE id = 1;

  IF open_t IS NULL THEN
    RAISE EXCEPTION 'Studio settings are missing.';
  END IF;

  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'End time must be after start time.';
  END IF;

  IF NEW.start_time < open_t OR NEW.end_time > close_t THEN
    RAISE EXCEPTION 'Booking must be within studio hours (% to %).',
      to_char(open_t, 'HH24:MI'),
      to_char(close_t, 'HH24:MI');
  END IF;

  IF TG_OP = 'INSERT' AND NEW.created_by IS NULL THEN
    NEW.created_by := auth.uid();
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;

    IF OLD.status = 'cancelled' AND NEW.status IS DISTINCT FROM 'cancelled' THEN
      IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role' AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Only an admin can reopen a cancelled booking.';
      END IF;
      NEW.cancelled_at := NULL;
      NEW.cancelled_by := NULL;
      NEW.cancel_reason := NULL;
    END IF;
  END IF;

  IF NEW.status = 'cancelled' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'cancelled') THEN
    NEW.cancelled_at := now();
    NEW.cancelled_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_segment_rules()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  open_t time;
  close_t time;
BEGIN
  SELECT open_time, close_time INTO open_t, close_t
  FROM public.settings
  WHERE id = 1;

  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'Each segment must end after it starts.';
  END IF;

  IF NEW.start_time < open_t OR NEW.end_time > close_t THEN
    RAISE EXCEPTION 'Segments must be within studio hours (% to %).',
      to_char(open_t, 'HH24:MI'),
      to_char(close_t, 'HH24:MI');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.booking_segments AS other
    WHERE other.booking_id = NEW.booking_id
      AND other.id <> NEW.id
      AND tsrange((CURRENT_DATE + other.start_time)::timestamp, (CURRENT_DATE + other.end_time)::timestamp, '[)')
          && tsrange((CURRENT_DATE + NEW.start_time)::timestamp, (CURRENT_DATE + NEW.end_time)::timestamp, '[)')
  ) THEN
    RAISE EXCEPTION 'Segments on the same booking cannot overlap.';
  END IF;

  -- Amount always follows the stored hourly rate. save_booking snapshots the submitted rate.
  NEW.amount := round(
    (EXTRACT(EPOCH FROM (NEW.end_time - NEW.start_time)) / 3600.0) * NEW.rate_per_hour,
    2
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_booking_span()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  bid uuid := COALESCE(NEW.booking_id, OLD.booking_id);
  min_start time;
  max_end time;
BEGIN
  IF current_setting('app.internal_write', true) = '1' THEN
    RETURN NULL;
  END IF;

  SELECT min(start_time), max(end_time)
    INTO min_start, max_end
  FROM public.booking_segments
  WHERE booking_id = bid;

  IF min_start IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.bookings
  SET start_time = min_start,
      end_time = max_end
  WHERE id = bid
    AND (start_time IS DISTINCT FROM min_start OR end_time IS DISTINCT FROM max_end);

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.stamp_payment_actor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.recorded_by := auth.uid();
  ELSE
    NEW.recorded_by := OLD.recorded_by;
    NEW.created_at := OLD.created_at;
    NEW.booking_id := OLD.booking_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_settings_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'The settings row cannot be deleted.';
END;
$$;

CREATE OR REPLACE FUNCTION public.log_booking_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  action_name text;
BEGIN
  IF current_setting('app.internal_write', true) = '1' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    action_name := 'booking.created';
  ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    action_name := 'booking.cancelled';
  ELSIF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    action_name := 'booking.completed';
  ELSIF NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed' THEN
    action_name := 'booking.reopened';
  ELSE
    action_name := 'booking.updated';
  END IF;

  INSERT INTO public.audit_log (user_id, action, booking_id, details)
  VALUES (
    auth.uid(),
    action_name,
    NEW.id,
    jsonb_build_object(
      'status', NEW.status,
      'total', NEW.total,
      'booking_date', NEW.booking_date,
      'cancel_reason', NEW.cancel_reason,
      'cancelled_at', NEW.cancelled_at,
      'cancelled_by', NEW.cancelled_by,
      'advance_handling', NULLIF(current_setting('app.cancel_advance', true), '')
    )
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_payment_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  row_data public.payments;
  action_name text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := OLD;
    action_name := 'payment.deleted';
  ELSIF TG_OP = 'UPDATE' THEN
    row_data := NEW;
    action_name := 'payment.updated';
  ELSE
    row_data := NEW;
    action_name := 'payment.recorded';
  END IF;

  INSERT INTO public.audit_log (user_id, action, booking_id, details)
  VALUES (
    auth.uid(),
    action_name,
    row_data.booking_id,
    jsonb_build_object(
      'amount', row_data.amount,
      'type', row_data.type,
      'mode', row_data.mode,
      'paid_on', row_data.paid_on
    )
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- Direct inserts into audit_log are rejected. Callers must be inside save_booking,
-- which sets a transaction-local flag, or a security-definer trigger.
CREATE OR REPLACE FUNCTION public.write_audit(p_action text, p_booking uuid, p_details jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.allow_audit', true) IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'You do not have permission to write the audit log.' USING ERRCODE = '42501';
  END IF;

  IF auth.uid() IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You do not have permission to write the audit log.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_log (user_id, action, booking_id, details)
  VALUES (auth.uid(), p_action, p_booking, p_details);
END;
$$;

CREATE TRIGGER bookings_enforce_window
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_booking_window();

CREATE TRIGGER bookings_audit
  AFTER INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_booking_change();

CREATE TRIGGER segments_enforce
  BEFORE INSERT OR UPDATE ON public.booking_segments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_segment_rules();

CREATE TRIGGER segments_sync_span
  AFTER INSERT OR UPDATE OR DELETE ON public.booking_segments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_booking_span();

CREATE TRIGGER payments_stamp_actor
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.stamp_payment_actor();

CREATE TRIGGER payments_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.log_payment_change();

CREATE TRIGGER settings_no_delete
  BEFORE DELETE ON public.settings
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_settings_delete();

-- ---------------------------------------------------------------------------
-- Transactional booking save. Totals are computed here, not trusted from the client.
-- Keep the formula aligned with src/lib/pricing.js.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_booking(payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
  DECLARE
  seg record;
  v_id uuid := NULLIF(payload ->> 'id', '')::uuid;
  v_client uuid := NULLIF(payload ->> 'client_id', '')::uuid;
  v_date date := (payload ->> 'booking_date')::date;
  v_mode text := payload ->> 'price_mode';
  v_editing text := payload ->> 'editing_type';
  v_gst boolean := COALESCE((payload ->> 'gst_applied')::boolean, false);
  v_gst_percent numeric := COALESCE((payload ->> 'gst_percent')::numeric, 18);
  v_late boolean := COALESCE((payload ->> 'late_night_applied')::boolean, false);
  v_late_charge numeric := COALESCE((payload ->> 'late_night_charge')::numeric, 0);
  v_editing_price numeric := COALESCE((payload ->> 'editing_price')::numeric, 0);
  v_discount numeric := COALESCE((payload ->> 'discount')::numeric, 0);
  v_manual numeric := COALESCE((payload ->> 'manual_amount')::numeric, 0);
  v_note text := NULLIF(btrim(COALESCE(payload ->> 'manual_price_note', '')), '');
  v_notes text := NULLIF(btrim(COALESCE(payload ->> 'notes', '')), '');
  v_existing_status text := 'confirmed';
  v_start time;
  v_end time;
  v_default numeric;
  v_3cam numeric;
  v_segment_sum numeric := 0;
  v_editing_component numeric := 0;
  v_late_component numeric := 0;
  v_base numeric := 0;
  v_subtotal numeric := 0;
  v_gst_amount numeric := 0;
  v_total numeric := 0;
  v_is_new boolean := false;
  seg_camera text;
  seg_rate numeric;
  v_cursor time := NULL;
  v_seg_start time;
  v_seg_end time;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You do not have permission to save bookings.' USING ERRCODE = '42501';
  END IF;

  IF v_client IS NULL OR v_date IS NULL THEN
    RAISE EXCEPTION 'Choose a client and a date.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = v_client) THEN
    RAISE EXCEPTION 'That client no longer exists.';
  END IF;

  IF v_mode NOT IN ('fixed', 'manual') THEN
    RAISE EXCEPTION 'Invalid price mode.';
  END IF;

  IF v_mode = 'manual' AND v_note IS NULL THEN
    RAISE EXCEPTION 'A note is required when the price is manual.';
  END IF;

  IF v_editing NOT IN ('none', 'podcast', 'other') THEN
    RAISE EXCEPTION 'Invalid editing type.';
  END IF;

  IF jsonb_typeof(payload -> 'segments') <> 'array' OR jsonb_array_length(payload -> 'segments') < 1 THEN
    RAISE EXCEPTION 'Add at least one segment.';
  END IF;

  IF v_discount < 0 OR v_late_charge < 0 OR v_editing_price < 0 OR v_manual < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative.';
  END IF;

  IF v_gst_percent < 0 OR v_gst_percent > 100 THEN
    RAISE EXCEPTION 'GST percent must be between 0 and 100.';
  END IF;

  SELECT default_rate, rate_3cam
    INTO v_default, v_3cam
  FROM public.settings
  WHERE id = 1;

  IF v_default IS NULL THEN
    RAISE EXCEPTION 'Studio settings are missing.';
  END IF;

  SELECT
    min((item ->> 'start_time')::time),
    max((item ->> 'end_time')::time)
  INTO v_start, v_end
  FROM jsonb_array_elements(payload -> 'segments') AS item;

  IF EXTRACT(MINUTE FROM v_start) <> 0 OR EXTRACT(SECOND FROM v_start) <> 0
     OR EXTRACT(MINUTE FROM v_end) <> 0 OR EXTRACT(SECOND FROM v_end) <> 0 THEN
    RAISE EXCEPTION 'Booking times must be on the hour.';
  END IF;

  PERFORM set_config('app.internal_write', '1', true);

  IF v_id IS NULL THEN
    v_is_new := true;
    INSERT INTO public.bookings (
      client_id, booking_date, start_time, end_time, status, price_mode,
      manual_price_note, gst_applied, gst_percent, late_night_applied, late_night_charge,
      editing_type, editing_price, discount, subtotal, gst_amount, total, notes, created_by
    ) VALUES (
      v_client, v_date, v_start, v_end, 'confirmed', v_mode,
      CASE WHEN v_mode = 'manual' THEN v_note ELSE NULL END,
      v_gst, v_gst_percent, v_late, CASE WHEN v_late THEN v_late_charge ELSE 0 END,
      v_editing, CASE WHEN v_editing = 'none' THEN 0 ELSE v_editing_price END,
      v_discount, 0, 0, 0, v_notes, auth.uid()
    )
    RETURNING id INTO v_id;
  ELSE
    SELECT status INTO v_existing_status
    FROM public.bookings
    WHERE id = v_id;

    IF v_existing_status IS NULL THEN
      RAISE EXCEPTION 'Booking not found.';
    END IF;

    IF v_existing_status = 'cancelled' THEN
      RAISE EXCEPTION 'Cancelled bookings cannot be edited.';
    END IF;

    UPDATE public.bookings
    SET client_id = v_client,
        booking_date = v_date,
        start_time = v_start,
        end_time = v_end,
        price_mode = v_mode,
        manual_price_note = CASE WHEN v_mode = 'manual' THEN v_note ELSE NULL END,
        gst_applied = v_gst,
        gst_percent = v_gst_percent,
        late_night_applied = v_late,
        late_night_charge = CASE WHEN v_late THEN v_late_charge ELSE 0 END,
        editing_type = v_editing,
        editing_price = CASE WHEN v_editing = 'none' THEN 0 ELSE v_editing_price END,
        discount = v_discount,
        notes = v_notes
    WHERE id = v_id;

    DELETE FROM public.booking_segments WHERE booking_id = v_id;
  END IF;

  FOR seg IN
    SELECT value
    FROM jsonb_array_elements(payload -> 'segments') AS element(value)
    ORDER BY (value ->> 'start_time')::time
  LOOP
    IF (seg.value ->> 'shoot_type') NOT IN ('podcast', 'solo', 'board') THEN
      RAISE EXCEPTION 'Invalid shoot type.';
    END IF;

    v_seg_start := (seg.value ->> 'start_time')::time;
    v_seg_end := (seg.value ->> 'end_time')::time;

    IF v_seg_end <= v_seg_start THEN
      RAISE EXCEPTION 'Each segment must end after it starts.';
    END IF;

    IF EXTRACT(MINUTE FROM v_seg_start) <> 0 OR EXTRACT(SECOND FROM v_seg_start) <> 0
       OR EXTRACT(MINUTE FROM v_seg_end) <> 0 OR EXTRACT(SECOND FROM v_seg_end) <> 0 THEN
      RAISE EXCEPTION 'Segment times must be on the hour.';
    END IF;

    IF v_cursor IS NULL AND v_seg_start IS DISTINCT FROM v_start THEN
      RAISE EXCEPTION 'Segments must cover the whole booking without gaps.';
    END IF;

    IF v_cursor IS NOT NULL AND v_seg_start IS DISTINCT FROM v_cursor THEN
      RAISE EXCEPTION 'Segments must be continuous, with no gaps or overlaps.';
    END IF;

    v_cursor := v_seg_end;
    seg_camera := NULLIF(seg.value ->> 'camera_setup', '');

    IF (seg.value ->> 'shoot_type') = 'podcast' THEN
      IF seg_camera NOT IN ('2cam', '3cam') THEN
        RAISE EXCEPTION 'Podcast segments need a 2-camera or 3-camera setup.';
      END IF;
    ELSE
      seg_camera := NULL;
    END IF;

    IF NULLIF(seg.value ->> 'rate_per_hour', '') IS NOT NULL THEN
      seg_rate := (seg.value ->> 'rate_per_hour')::numeric;
    ELSE
      seg_rate := CASE
        WHEN seg_camera = '3cam' THEN v_3cam
        ELSE v_default
      END;
    END IF;

    IF seg_rate < 0 THEN
      RAISE EXCEPTION 'Hourly rates cannot be negative.';
    END IF;

    INSERT INTO public.booking_segments (
      booking_id, start_time, end_time, shoot_type, camera_setup, rate_per_hour, amount
    ) VALUES (
      v_id,
      v_seg_start,
      v_seg_end,
      seg.value ->> 'shoot_type',
      seg_camera,
      seg_rate,
      0
    );
  END LOOP;

  IF v_cursor IS DISTINCT FROM v_end THEN
    RAISE EXCEPTION 'Segments must cover the whole booking without gaps.';
  END IF;

  SELECT COALESCE(sum(amount), 0)
    INTO v_segment_sum
  FROM public.booking_segments
  WHERE booking_id = v_id;

  v_editing_component := CASE WHEN v_editing = 'none' THEN 0 ELSE v_editing_price END;
  v_late_component := CASE WHEN v_late THEN v_late_charge ELSE 0 END;
  v_base := CASE WHEN v_mode = 'manual' THEN v_manual ELSE v_segment_sum END;
  v_subtotal := round(v_base + v_editing_component + v_late_component - v_discount, 2);

  IF v_subtotal < 0 THEN
    RAISE EXCEPTION 'Discount is larger than the booking amount.';
  END IF;

  v_gst_amount := CASE
    WHEN v_gst THEN round(v_subtotal * v_gst_percent / 100, 2)
    ELSE 0
  END;
  v_total := round(v_subtotal + v_gst_amount, 2);

  UPDATE public.bookings
  SET subtotal = v_subtotal,
      gst_amount = v_gst_amount,
      total = v_total,
      editing_price = v_editing_component,
      late_night_charge = v_late_component
  WHERE id = v_id;

  IF NOT v_is_new THEN
    SELECT status INTO v_existing_status FROM public.bookings WHERE id = v_id;
  END IF;

  PERFORM set_config('app.internal_write', '0', true);
  PERFORM set_config('app.allow_audit', '1', true);

  PERFORM public.write_audit(
    CASE WHEN v_is_new THEN 'booking.created' ELSE 'booking.updated' END,
    v_id,
    jsonb_build_object(
      'status', v_existing_status,
      'total', v_total,
      'price_mode', v_mode,
      'booking_date', v_date
    )
  );

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_id uuid,
  p_reason text,
  p_advance text DEFAULT 'kept',
  p_refund numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_advance numeric := 0;
  v_refunded numeric := 0;
  v_mode text := 'other';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You do not have permission to cancel bookings.' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'A cancellation reason is required.';
  END IF;

  IF COALESCE(p_advance, 'kept') NOT IN ('kept', 'refunded') THEN
    RAISE EXCEPTION 'Choose whether the advance is kept or refunded.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bookings WHERE id = p_id AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'That booking was not found, or it is already cancelled.';
  END IF;

  IF p_advance = 'refunded' THEN
    SELECT COALESCE(sum(amount), 0) INTO v_advance
    FROM public.payments
    WHERE booking_id = p_id AND type = 'advance';

    SELECT COALESCE(sum(amount), 0) INTO v_refunded
    FROM public.payments
    WHERE booking_id = p_id AND type = 'refund';

    IF v_advance <= 0 THEN
      RAISE EXCEPTION 'This booking has no advance to refund.';
    END IF;

    IF p_refund IS NULL OR p_refund <= 0 THEN
      RAISE EXCEPTION 'Enter the refund amount.';
    END IF;

    IF p_refund > round(v_advance - v_refunded, 2) THEN
      RAISE EXCEPTION 'The refund is larger than the advance still held.';
    END IF;

    SELECT mode INTO v_mode
    FROM public.payments
    WHERE booking_id = p_id AND type = 'advance'
    ORDER BY paid_on DESC, created_at DESC
    LIMIT 1;
  END IF;

  PERFORM set_config('app.cancel_advance', COALESCE(p_advance, 'kept'), true);

  UPDATE public.bookings
  SET status = 'cancelled',
      cancel_reason = btrim(p_reason)
  WHERE id = p_id
    AND status <> 'cancelled';

  IF p_advance = 'refunded' THEN
    INSERT INTO public.payments (booking_id, amount, type, mode, paid_on, note)
    VALUES (
      p_id,
      round(p_refund, 2),
      'refund',
      COALESCE(v_mode, 'other'),
      CURRENT_DATE,
      'Advance refunded when the booking was cancelled'
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_booking_status(p_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You do not have permission to change this booking.' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('confirmed', 'completed') THEN
    RAISE EXCEPTION 'Use the cancel action to cancel a booking.';
  END IF;

  UPDATE public.bookings
  SET status = p_status
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.';
  END IF;
END;
$$;

-- Admin-only aggregates. Access staff can still read individual bookings and payments.
CREATE OR REPLACE FUNCTION public.dashboard_stats(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Dashboard totals are visible to admins only.' USING ERRCODE = '42501';
  END IF;

  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
    RAISE EXCEPTION 'Choose a valid date range.';
  END IF;

  SELECT jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'bookings', (
      SELECT count(*) FROM public.bookings
      WHERE booking_date BETWEEN p_from AND p_to
    ),
    'confirmed', (
      SELECT count(*) FROM public.bookings
      WHERE booking_date BETWEEN p_from AND p_to AND status = 'confirmed'
    ),
    'completed', (
      SELECT count(*) FROM public.bookings
      WHERE booking_date BETWEEN p_from AND p_to AND status = 'completed'
    ),
    'cancelled', (
      SELECT count(*) FROM public.bookings
      WHERE booking_date BETWEEN p_from AND p_to AND status = 'cancelled'
    ),
    'booked_value', (
      SELECT COALESCE(sum(total), 0) FROM public.bookings
      WHERE booking_date BETWEEN p_from AND p_to AND status <> 'cancelled'
    ),
    'collected', (
      SELECT COALESCE(sum(CASE WHEN type = 'refund' THEN -amount ELSE amount END), 0)
      FROM public.payments
      WHERE paid_on BETWEEN p_from AND p_to
    ),
    'outstanding', (
      SELECT COALESCE(sum(GREATEST(b.total - COALESCE(paid.net, 0), 0)), 0)
      FROM public.bookings AS b
      LEFT JOIN (
        SELECT
          booking_id,
          sum(CASE WHEN type = 'refund' THEN -amount ELSE amount END) AS net
        FROM public.payments
        GROUP BY booking_id
      ) AS paid ON paid.booking_id = b.id
      WHERE b.status <> 'cancelled'
    ),
    'days', (
      SELECT COALESCE(jsonb_agg(to_jsonb(day_row) ORDER BY day_row.day), '[]'::jsonb)
      FROM (
        SELECT
          series.day::date AS day,
          COALESCE((
            SELECT sum(CASE WHEN type = 'refund' THEN -amount ELSE amount END)
            FROM public.payments
            WHERE paid_on = series.day::date
          ), 0) AS collected,
          COALESCE((
            SELECT sum(total)
            FROM public.bookings
            WHERE booking_date = series.day::date
              AND status <> 'cancelled'
          ), 0) AS booked
        FROM generate_series(p_from, p_to, interval '1 day') AS series(day)
      ) AS day_row
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_audit(text, uuid, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.save_booking(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_booking(uuid, text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_booking_status(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dashboard_stats(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_booking(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, text, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_booking_status(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_stats(date, date) TO authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY clients_staff ON public.clients
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY bookings_select ON public.bookings
  FOR SELECT TO authenticated
  USING (public.is_staff());

CREATE POLICY bookings_insert ON public.bookings
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

CREATE POLICY bookings_update ON public.bookings
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY bookings_delete ON public.bookings
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY segments_staff ON public.booking_segments
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (public.is_staff());

CREATE POLICY payments_insert ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

CREATE POLICY payments_update ON public.payments
  FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

CREATE POLICY payments_delete ON public.payments
  FOR DELETE TO authenticated
  USING (public.is_admin());

CREATE POLICY settings_select ON public.settings
  FOR SELECT TO authenticated
  USING (public.is_staff());

CREATE POLICY settings_update ON public.settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY audit_select ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin());

REVOKE ALL ON TABLE public.profiles FROM anon;
REVOKE ALL ON TABLE public.clients FROM anon;
REVOKE ALL ON TABLE public.bookings FROM anon;
REVOKE ALL ON TABLE public.booking_segments FROM anon;
REVOKE ALL ON TABLE public.payments FROM anon;
REVOKE ALL ON TABLE public.settings FROM anon;
REVOKE ALL ON TABLE public.audit_log FROM anon;

GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.booking_segments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;
GRANT SELECT, UPDATE ON public.settings TO authenticated;
GRANT SELECT ON public.audit_log TO authenticated;

COMMENT ON CONSTRAINT bookings_no_overlap ON public.bookings IS
  'Non-cancelled bookings cannot overlap on the same date. Uses btree_gist equality on the date and a half-open tsrange.';
