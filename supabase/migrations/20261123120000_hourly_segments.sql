-- Hourly continuous segments, and the hourly rate typed on the booking.
-- Run this in the Supabase SQL editor if 20261123000000_init.sql was already applied.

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
