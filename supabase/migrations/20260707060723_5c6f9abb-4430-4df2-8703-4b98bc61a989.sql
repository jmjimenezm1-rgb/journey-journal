
-- Trigger to keep trips.presupuesto_estimado (and trips.budget as visible total) in sync with sum of trip_budget_items.amount_max
CREATE OR REPLACE FUNCTION public.recalc_trip_budget_totals(_trip_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _total numeric;
BEGIN
  SELECT COALESCE(SUM(COALESCE(amount_max, amount_min, 0)), 0)
  INTO _total
  FROM public.trip_budget_items
  WHERE trip_id = _trip_id;
  UPDATE public.trips
  SET presupuesto_estimado = _total,
      budget = _total,
      diferencia_presupuesto = COALESCE(presupuesto_usuario, 0) - _total,
      updated_at = now()
  WHERE id = _trip_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_recalc_trip_budget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recalc_trip_budget_totals(OLD.trip_id);
    RETURN OLD;
  ELSE
    PERFORM public.recalc_trip_budget_totals(NEW.trip_id);
    IF TG_OP = 'UPDATE' AND NEW.trip_id <> OLD.trip_id THEN
      PERFORM public.recalc_trip_budget_totals(OLD.trip_id);
    END IF;
    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trip_budget_items_recalc ON public.trip_budget_items;
CREATE TRIGGER trip_budget_items_recalc
AFTER INSERT OR UPDATE OR DELETE ON public.trip_budget_items
FOR EACH ROW EXECUTE FUNCTION public.trg_recalc_trip_budget();

-- Backfill totals for existing trips
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT trip_id FROM public.trip_budget_items LOOP
    PERFORM public.recalc_trip_budget_totals(r.trip_id);
  END LOOP;
END $$;
