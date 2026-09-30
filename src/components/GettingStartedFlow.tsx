import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PublicCopyReviewDialog } from "@/components/PublicCopyReviewDialog";
import { copyPublicCity, copyPublicTrip, findPublicCopyMatches, type PublicCopyMatch } from "@/lib/public-copy";
import { toast } from "sonner";
import { ArrowRight, Bot, Building2, Camera, Check, Copy, ImagePlus, Landmark, MapPin, Pencil, Plane, Route, Search, UserRound } from "lucide-react";

type CopyKind = "city" | "trip";
type PublicOption = { id: string; name: string; subtitle?: string | null };

const nodeClass = "relative z-10 flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground shadow-[0_8px_24px_rgba(0,0,0,.18)]";

export function GettingStartedFlow() {
  const navigate = useNavigate();
  const [copyKind, setCopyKind] = useState<CopyKind | null>(null);
  const [copySearch, setCopySearch] = useState("");
  const [selectedPublic, setSelectedPublic] = useState<PublicOption | null>(null);
  const [matches, setMatches] = useState<PublicCopyMatch[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState<PublicOption | null>(null);

  const { data: publicTrips = [] } = useQuery({
    queryKey: ["getting-started-public-trips"],
    queryFn: async () => {
      const { data } = await supabase.from("trips").select("id,name,description,countries").eq("visibility", "public").order("created_at", { ascending: false }).limit(100);
      return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.description || (item.countries ?? []).join(" · ") })) as PublicOption[];
    },
    enabled: copyKind === "trip",
  });
  const { data: publicCities = [] } = useQuery({
    queryKey: ["getting-started-public-cities"],
    queryFn: async () => {
      const { data } = await supabase.from("cities").select("id,name,country,description").eq("visibility", "public").order("name").limit(100);
      return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.country || item.description })) as PublicOption[];
    },
    enabled: copyKind === "city",
  });
  const { data: myCities = [] } = useQuery({
    queryKey: ["getting-started-my-cities"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      const { data } = await supabase.from("cities").select("id,name,country").eq("user_id", user.id).order("name");
      return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.country })) as PublicOption[];
    },
    enabled: cityPickerOpen,
  });

  const publicOptions = copyKind === "trip" ? publicTrips : publicCities;
  const visibleOptions = useMemo(() => {
    const query = copySearch.trim().toLocaleLowerCase();
    return query ? publicOptions.filter((item) => `${item.name} ${item.subtitle ?? ""}`.toLocaleLowerCase().includes(query)) : publicOptions;
  }, [copySearch, publicOptions]);

  const copyPublic = async (option: PublicOption, kind: CopyKind, newSourceIds = [option.id]) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const newId = kind === "trip" ? await copyPublicTrip(option.id, user.id, { newSourceIds }) : await copyPublicCity(option.id, user.id, { newSourceIds });
    toast.success(kind === "trip" ? "Viaje copiado en tu perfil" : "Ciudad copiada en tu perfil");
    setCopyKind(null);
    setReviewOpen(false);
    setSelectedPublic(null);
    await navigate({ to: kind === "trip" ? "/trips/$id" : "/cities/$id", params: { id: newId } as any });
  };

  const choosePublic = async (option: PublicOption) => {
    if (!copyKind || copying) return;
    setCopying(true);
    setSelectedPublic(option);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const found = await findPublicCopyMatches({ kind: copyKind, id: option.id }, user.id);
      if (found.length) {
        setMatches(found);
        setReviewOpen(true);
      } else {
        await copyPublic(option, copyKind);
      }
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo copiar el contenido");
    } finally {
      setCopying(false);
    }
  };

  const closeCopy = () => { setCopyKind(null); setCopySearch(""); setSelectedPublic(null); };

  return (
    <div className="space-y-10 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Primeros pasos</p>
          <h1 className="mt-2 font-display text-4xl font-bold md:text-5xl">Buenos días, viajero, arrancamos</h1>
          <p className="mt-2 text-muted-foreground">Construye tu diario de viajes paso a paso.</p>
        </div>
        <Link to="/dashboard" aria-label="Ir al dashboard" title="Ir al dashboard" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-input bg-card text-primary shadow-soft transition hover:bg-secondary"><Search className="h-5 w-5" /></Link>
      </header>

      <div className="relative space-y-12 md:space-y-0">
        <div className="absolute left-10 top-20 h-[calc(100%-9rem)] w-0.5 bg-primary/20 md:left-0 md:right-0 md:top-1/2 md:h-0.5 md:w-auto" />

        <TimelineStep number="1" title="Da de alta tu viaje" icon={<Plane className="h-9 w-9" />}>
          <div className="grid gap-3 md:grid-cols-3">
            <ActionCard icon={<Pencil />} label="Registra tus datos" onClick={() => void navigate({ to: "/trips" })} />
            <ActionCard icon={<Copy />} label="Copia los datos registrados por un amigo" onClick={() => { setCopyKind("trip"); setCopySearch(""); }} />
            <ActionCard icon={<Bot />} label="Genera tu ruta con la IA" onClick={() => void navigate({ to: "/trip-generator" })} />
          </div>
        </TimelineStep>

        <TimelineStep number="2" title="Identifica las ciudades de tu ruta" icon={<Building2 className="h-9 w-9" />}>
          <div className="flex flex-wrap items-center gap-3">
            <ActionCard icon={<Pencil />} label="Registra una ciudad" onClick={() => void navigate({ to: "/cities" })} />
            <ActionCard icon={<Copy />} label="Copia una ciudad pública" onClick={() => { setCopyKind("city"); setCopySearch(""); }} />
          </div>
        </TimelineStep>

        <TimelineStep number="3" title="Qué hay que ver" icon={<Landmark className="h-9 w-9" />}>
          <ActionCard icon={<MapPin />} label="Selecciona una ciudad y elige cómo añadir lugares" onClick={() => setCityPickerOpen(true)} />
        </TimelineStep>

        <TimelineStep number="4" title="Guarda tus imágenes" icon={<Camera className="h-9 w-9" />}>
          <div className="flex flex-wrap items-center gap-3">
            <ActionCard icon={<ImagePlus />} label="Sube fotografías" onClick={() => void navigate({ to: "/gallery", search: { upload: true } as any })} />
            <ActionCard icon={<InstagramIcon />} label="Añade posts de Instagram" onClick={() => void navigate({ to: "/gallery", search: { upload: true, instagram: true } as any })} />
          </div>
        </TimelineStep>

        <TimelineStep number="5" title="Añade tus datos" icon={<UserRound className="h-9 w-9" />}>
          <ActionCard icon={<UserRound />} label="Completa los datos de tu perfil" onClick={() => void navigate({ to: "/profile", search: { open: true } as any })} />
        </TimelineStep>
      </div>

      <Dialog open={copyKind !== null} onOpenChange={(open) => { if (!open) closeCopy(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{copyKind === "trip" ? "Copia un viaje público" : "Copia una ciudad pública"}</DialogTitle></DialogHeader>
          <Input value={copySearch} onChange={(event) => setCopySearch(event.target.value)} placeholder="Buscar por nombre" />
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {visibleOptions.map((option) => <button key={option.id} type="button" onClick={() => void choosePublic(option)} disabled={copying} className="flex w-full items-start gap-3 rounded-xl border border-border p-3 text-left hover:bg-secondary"><Copy className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><span className="block font-medium">{option.name}</span><span className="block text-sm text-muted-foreground">{option.subtitle}</span></span></button>)}
            {!visibleOptions.length && <p className="py-6 text-center text-sm text-muted-foreground">No hay elementos públicos que coincidan.</p>}
          </div>
        </DialogContent>
      </Dialog>

      <PublicCopyReviewDialog kind={copyKind ?? "city"} matches={matches} open={reviewOpen} loading={copying} onOpenChange={setReviewOpen} onConfirm={async (newSourceIds) => { if (selectedPublic && copyKind) await copyPublic(selectedPublic, copyKind, newSourceIds); }} />

      <Dialog open={cityPickerOpen} onOpenChange={setCityPickerOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Elige una ciudad</DialogTitle></DialogHeader>
          <div className="space-y-2">
            {myCities.map((city) => <button key={city.id} type="button" onClick={() => setSelectedCity(city)} className={`flex w-full items-center justify-between rounded-xl border p-3 text-left ${selectedCity?.id === city.id ? "border-primary bg-primary/5" : "border-border"}`}><span><span className="block font-medium">{city.name}</span><span className="text-sm text-muted-foreground">{city.subtitle}</span></span>{selectedCity?.id === city.id && <Check className="h-4 w-4 text-primary" />}</button>)}
            {!myCities.length && <p className="text-sm text-muted-foreground">Primero registra o copia una ciudad.</p>}
          </div>
          {selectedCity && <div className="grid gap-2 sm:grid-cols-3"><Button asChild variant="outline"><Link to="/cities/$id" params={{ id: selectedCity.id }} search={{ tab: "places", newPlace: true } as any}><Pencil className="h-4 w-4" /> Nueva alta</Link></Button><Button asChild variant="outline"><Link to="/consulta/$ciudad" params={{ ciudad: `${selectedCity.name}, ${selectedCity.subtitle ?? ""}` }} search={{ query: "que-ver" } as any}><Bot className="h-4 w-4" /> Alta con IA</Link></Button><Button asChild variant="outline"><Link to="/trip-generator" search={{ city: selectedCity.name } as any}><Route className="h-4 w-4" /> Alta ruta</Link></Button></div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TimelineStep({ number, title, icon, children }: { number: string; title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="relative grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-center"><div className="md:col-start-1 md:text-right"><h2 className="font-display text-2xl font-semibold">{title}</h2>{number === "1" ? <p className="mt-1 text-sm text-muted-foreground">Elige cómo comenzar tu viaje.</p> : null}</div><div className="md:col-start-2"><div className={nodeClass}>{icon}<span className="absolute -bottom-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full bg-ink text-xs font-bold text-cream">{number}</span></div></div><div className="md:col-start-3">{children}</div></section>;
}

function ActionCard({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-soft transition hover:-translate-y-0.5 hover:border-primary hover:shadow-warm"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">{icon}</span><span className="text-sm font-medium">{label}</span><ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" /></button>;
}

function InstagramIcon() {
  return <span className="relative inline-flex"><Camera className="h-5 w-5" /><span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-pink-500" /></span>;
}
