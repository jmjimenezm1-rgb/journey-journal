ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS file_name text;

CREATE OR REPLACE FUNCTION public.photo_name_part(_v text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT nullif(trim(both '-' from regexp_replace(
    translate(lower(coalesce(_v,'')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', '-', 'g')), '')
$$;

CREATE OR REPLACE FUNCTION public.set_photo_file_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _country text; _city text; _base text; _n int;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.file_name IS NOT NULL
     AND NEW.country IS NOT DISTINCT FROM OLD.country
     AND NEW.city_name IS NOT DISTINCT FROM OLD.city_name
     AND NEW.site_name IS NOT DISTINCT FROM OLD.site_name
     AND NEW.city_id IS NOT DISTINCT FROM OLD.city_id THEN
    RETURN NEW;
  END IF;
  _country := NEW.country; _city := NEW.city_name;
  IF NEW.city_id IS NOT NULL AND (_country IS NULL OR _city IS NULL) THEN
    SELECT coalesce(_country, c.country), coalesce(_city, c.name) INTO _country, _city
    FROM public.cities c WHERE c.id = NEW.city_id;
  END IF;
  _base := concat_ws('_', public.photo_name_part(_country), public.photo_name_part(_city), public.photo_name_part(NEW.site_name));
  IF _base IS NULL OR _base = '' THEN _base := 'imagen'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(NEW.user_id::text || _base));
  SELECT coalesce(max(CASE WHEN p.file_name = _base THEN 1
                          ELSE substring(p.file_name from '_(\d+)$')::int END), 0) + 1
  INTO _n FROM public.photos p
  WHERE p.user_id = NEW.user_id AND p.id <> NEW.id
    AND (p.file_name = _base OR p.file_name ~ ('^' || _base || '_\d+$'));
  NEW.file_name := CASE WHEN _n = 1 THEN _base ELSE _base || '_' || _n END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_photos_file_name ON public.photos;
CREATE TRIGGER trg_photos_file_name BEFORE INSERT OR UPDATE ON public.photos
FOR EACH ROW EXECUTE FUNCTION public.set_photo_file_name();

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT id FROM public.photos WHERE file_name IS NULL ORDER BY created_at, id LOOP
    UPDATE public.photos SET file_name = NULL WHERE id = r.id;
  END LOOP;
END $$;