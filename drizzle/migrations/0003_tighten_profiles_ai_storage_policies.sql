DROP POLICY IF EXISTS "profiles readable by all" ON public.profiles;
CREATE POLICY "profiles readable when public or own" ON public.profiles FOR SELECT
USING (auth.uid() = id OR public_profile = true OR public_passport = true OR public.has_role(auth.uid(), 'admin')
  OR EXISTS (SELECT 1 FROM public.resource_access ra WHERE (ra.owner_user_id = auth.uid() AND ra.grantee_user_id = profiles.id) OR (ra.grantee_user_id = auth.uid() AND ra.owner_user_id = profiles.id)));

CREATE OR REPLACE FUNCTION public.search_profile_names(_q text)
RETURNS TABLE(id uuid, display_name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.display_name FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND length(trim(_q)) >= 2 AND p.id <> auth.uid()
    AND p.display_name ILIKE '%' || replace(replace(trim(_q),'%',''),'_','') || '%'
  LIMIT 8
$$;
REVOKE ALL ON FUNCTION public.search_profile_names(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.search_profile_names(text) TO authenticated;

DROP POLICY IF EXISTS "ai_prompts auth read" ON public.ai_prompts;
DROP POLICY IF EXISTS "ai_prompts auth insert" ON public.ai_prompts;
DROP POLICY IF EXISTS "ai_prompts auth update" ON public.ai_prompts;
DROP POLICY IF EXISTS "ai_prompts auth delete" ON public.ai_prompts;
CREATE POLICY "ai_prompts admin all" ON public.ai_prompts FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "ai_connections auth read" ON public.ai_connections;
DROP POLICY IF EXISTS "ai_connections auth insert" ON public.ai_connections;
DROP POLICY IF EXISTS "ai_connections auth update" ON public.ai_connections;
DROP POLICY IF EXISTS "ai_connections auth delete" ON public.ai_connections;
CREATE POLICY "ai_connections admin all" ON public.ai_connections FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "photos public read" ON storage.objects;
CREATE POLICY "photos owner or public read" ON storage.objects FOR SELECT
USING (bucket_id = 'travel-photos' AND (
  (storage.foldername(name))[1] = (select auth.uid()::text)
  OR EXISTS (SELECT 1 FROM public.photos p WHERE p.storage_path = storage.objects.name AND p.visibility = 'public')
  OR public.has_role(auth.uid(), 'admin')
));