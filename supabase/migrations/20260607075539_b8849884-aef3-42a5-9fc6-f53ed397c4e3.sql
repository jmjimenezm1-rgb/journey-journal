CREATE TYPE public.relevance AS ENUM ('imprescindible','muy_interesante','interesante','recomendable','otros');

ALTER TABLE public.trips ADD COLUMN relevance public.relevance NOT NULL DEFAULT 'otros';
ALTER TABLE public.cities ADD COLUMN relevance public.relevance NOT NULL DEFAULT 'otros';
ALTER TABLE public.restaurants ADD COLUMN relevance public.relevance NOT NULL DEFAULT 'otros';
ALTER TABLE public.hotels ADD COLUMN relevance public.relevance NOT NULL DEFAULT 'otros';
ALTER TABLE public.places ADD COLUMN relevance public.relevance NOT NULL DEFAULT 'otros';