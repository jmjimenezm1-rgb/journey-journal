
CREATE TABLE public.ai_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  module TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_prompts TO authenticated;
GRANT ALL ON public.ai_prompts TO service_role;
ALTER TABLE public.ai_prompts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ai_prompts auth read" ON public.ai_prompts FOR SELECT TO authenticated USING (true);
CREATE POLICY "ai_prompts auth insert" ON public.ai_prompts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "ai_prompts auth update" ON public.ai_prompts FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "ai_prompts auth delete" ON public.ai_prompts FOR DELETE TO authenticated USING (true);

CREATE TABLE public.ai_connections (
  provider_id TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  api_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_connections TO authenticated;
GRANT ALL ON public.ai_connections TO service_role;
ALTER TABLE public.ai_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ai_connections auth read" ON public.ai_connections FOR SELECT TO authenticated USING (true);
CREATE POLICY "ai_connections auth insert" ON public.ai_connections FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "ai_connections auth update" ON public.ai_connections FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "ai_connections auth delete" ON public.ai_connections FOR DELETE TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER trg_ai_prompts_updated BEFORE UPDATE ON public.ai_prompts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_ai_connections_updated BEFORE UPDATE ON public.ai_connections
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
