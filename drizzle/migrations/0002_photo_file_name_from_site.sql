CREATE OR REPLACE FUNCTION public.set_photo_file_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _country text; _city text; _base text; _n int; _site text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.site_id IS DISTINCT FROM OLD.site_id OR NEW.site_type IS DISTINCT FROM OLD.site_type THEN
    IF NEW.site_id IS NULL THEN
      IF TG_OP = 'UPDATE' THEN NEW.site_name := NULL; END IF;
    ELSE
      _site := NULL;
      IF NEW.site_type = 'place' THEN SELECT name INTO _site FROM public.places WHERE id = NEW.site_id;
      ELSIF NEW.site_type = 'restaurant' THEN SELECT name INTO _site FROM public.restaurants WHERE id = NEW.site_id;
      ELSIF NEW.site_type = 'hotel' THEN SELECT name INTO _site FROM public.hotels WHERE id = NEW.site_id;
      END IF;
      IF _site IS NOT NULL THEN NEW.site_name := _site; END IF;
    END IF;
  END IF;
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

DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT p.id FROM public.photos p
    WHERE p.site_id IS NOT NULL AND (p.site_name IS DISTINCT FROM coalesce(
      (SELECT name FROM public.places WHERE id = p.site_id AND p.site_type='place'),
      (SELECT name FROM public.restaurants WHERE id = p.site_id AND p.site_type='restaurant'),
      (SELECT name FROM public.hotels WHERE id = p.site_id AND p.site_type='hotel'), p.site_name))
    ORDER BY p.created_at, p.id LOOP
    UPDATE public.photos SET site_type = site_type, file_name = NULL,
      site_name = coalesce(
        (SELECT name FROM public.places WHERE id = site_id AND site_type='place'),
        (SELECT name FROM public.restaurants WHERE id = site_id AND site_type='restaurant'),
        (SELECT name FROM public.hotels WHERE id = site_id AND site_type='hotel'), site_name)
    WHERE id = r.id;
  END LOOP;
END $$;