DROP POLICY IF EXISTS "public can read home media settings" ON public.home_media_settings;
CREATE POLICY "public can read home media settings" ON public.home_media_settings FOR SELECT TO anon, authenticated USING (id = true);

DROP POLICY IF EXISTS "public can read home featured content" ON public.home_featured_content;
CREATE POLICY "public can read published featured content" ON public.home_featured_content FOR SELECT TO anon, authenticated USING (
  (content_type = 'trip' AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id = content_id AND t.visibility = 'public'))
  OR (content_type = 'city' AND EXISTS (SELECT 1 FROM public.cities c WHERE c.id = content_id AND c.visibility = 'public'))
);

DROP POLICY IF EXISTS "public can read home media files" ON storage.objects;
CREATE POLICY "public can read selected home media files" ON storage.objects FOR SELECT TO anon, authenticated USING (
  bucket_id = 'home-media' AND (
    EXISTS (SELECT 1 FROM public.home_media m WHERE m.storage_path = storage.objects.name AND (m.show_on_home OR m.show_in_guide))
    OR public.has_role(auth.uid(), 'admin')
  )
);

DROP POLICY IF EXISTS "public can read likes" ON public.content_likes;
DROP POLICY IF EXISTS "public can create likes" ON public.content_likes;
DROP POLICY IF EXISTS "public can remove own session like" ON public.content_likes;
REVOKE ALL ON public.content_likes FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_like_state(_target_type text, _target_id uuid, _session_key text)
RETURNS TABLE(likes bigint, liked boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*), coalesce(bool_or(session_key = _session_key), false)
  FROM public.content_likes WHERE target_type = _target_type AND target_id = _target_id
$$;

CREATE OR REPLACE FUNCTION public.toggle_like(_target_type text, _target_id uuid, _session_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _session_key IS NULL OR length(_session_key) < 16 OR length(_session_key) > 128 THEN RAISE EXCEPTION 'invalid session'; END IF;
  IF length(_target_type) > 32 THEN RAISE EXCEPTION 'invalid target'; END IF;
  DELETE FROM public.content_likes WHERE target_type = _target_type AND target_id = _target_id AND session_key = _session_key;
  IF FOUND THEN RETURN false; END IF;
  INSERT INTO public.content_likes(target_type, target_id, session_key) VALUES (_target_type, _target_id, _session_key);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.popular_like_counts()
RETURNS TABLE(target_type text, target_id uuid, likes bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT target_type, target_id, count(*) FROM public.content_likes GROUP BY 1,2
$$;

GRANT EXECUTE ON FUNCTION public.get_like_state(text, uuid, text), public.toggle_like(text, uuid, text), public.popular_like_counts() TO anon, authenticated;