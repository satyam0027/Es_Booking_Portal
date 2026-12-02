-- Client rate cards, cancellation refunds, and a fuller audit of who cancelled.
-- Run this in the Supabase SQL editor if the earlier migrations are already applied.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS rate_2cam numeric(12, 2),
  ADD COLUMN IF NOT EXISTS rate_3cam numeric(12, 2);

ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_rates_nonneg;
ALTER TABLE public.clients
  ADD CONSTRAINT clients_rates_nonneg CHECK (
    (rate_2cam IS NULL OR rate_2cam >= 0)
    AND (rate_3cam IS NULL OR rate_3cam >= 0)
  );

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

DROP FUNCTION IF EXISTS public.cancel_booking(uuid, text);

REVOKE ALL ON FUNCTION public.cancel_booking(uuid, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, text, text, numeric) TO authenticated;
