CREATE TABLE public.admin_notification_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  recipient_email text NOT NULL DEFAULT 'jmjimenezm1@gmail.com',
  notify_signups boolean NOT NULL DEFAULT true,
  notify_comments boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.admin_notification_settings TO authenticated;
GRANT ALL ON public.admin_notification_settings TO service_role;
ALTER TABLE public.admin_notification_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read notification settings" ON public.admin_notification_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins insert notification settings" ON public.admin_notification_settings FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update notification settings" ON public.admin_notification_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_admin_notification_settings_updated BEFORE UPDATE ON public.admin_notification_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
INSERT INTO public.admin_notification_settings (id) VALUES (true) ON CONFLICT DO NOTHING;