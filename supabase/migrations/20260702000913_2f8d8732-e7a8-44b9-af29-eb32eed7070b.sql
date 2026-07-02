
DROP POLICY IF EXISTS "view accessible places" ON public.places;
CREATE POLICY "view accessible places" ON public.places FOR SELECT TO public
USING (
  visibility = 'public'::content_visibility
  OR EXISTS (SELECT 1 FROM public.cities c WHERE c.id = places.city_id AND c.visibility = 'public'::content_visibility)
  OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  OR (auth.uid() IS NOT NULL AND has_role(auth.uid(), 'admin'::app_role))
  OR EXISTS (SELECT 1 FROM resource_access ra WHERE ra.resource_type = 'place'::shareable_resource_type AND ra.resource_id = places.id AND ra.grantee_user_id = auth.uid())
);

DROP POLICY IF EXISTS "view accessible restaurants" ON public.restaurants;
CREATE POLICY "view accessible restaurants" ON public.restaurants FOR SELECT TO public
USING (
  visibility = 'public'::content_visibility
  OR EXISTS (SELECT 1 FROM public.cities c WHERE c.id = restaurants.city_id AND c.visibility = 'public'::content_visibility)
  OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  OR (auth.uid() IS NOT NULL AND has_role(auth.uid(), 'admin'::app_role))
  OR EXISTS (SELECT 1 FROM resource_access ra WHERE ra.resource_type = 'restaurant'::shareable_resource_type AND ra.resource_id = restaurants.id AND ra.grantee_user_id = auth.uid())
);

DROP POLICY IF EXISTS "view accessible hotels" ON public.hotels;
CREATE POLICY "view accessible hotels" ON public.hotels FOR SELECT TO public
USING (
  visibility = 'public'::content_visibility
  OR EXISTS (SELECT 1 FROM public.cities c WHERE c.id = hotels.city_id AND c.visibility = 'public'::content_visibility)
  OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  OR (auth.uid() IS NOT NULL AND has_role(auth.uid(), 'admin'::app_role))
  OR EXISTS (SELECT 1 FROM resource_access ra WHERE ra.resource_type = 'hotel'::shareable_resource_type AND ra.resource_id = hotels.id AND ra.grantee_user_id = auth.uid())
);
