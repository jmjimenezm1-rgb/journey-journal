import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PublicCopyReviewDialog } from "@/components/PublicCopyReviewDialog";
import { copyPublicCity, copyPublicTrip, copySharedCity, copySharedTrip, findPublicCopyMatches, type PublicCopyMatch } from "@/lib/public-copy";
import { hasAiAccess } from "@/lib/ai-access";
import { toast } from "sonner";
import { ArrowRight, Bot, Camera, Copy, ImagePlus, Landmark, MapPin, Pencil, Plane, Route, Search, Share2, UserRound } from "lucide-react";

type CopyKind = "city" | "trip";
type PublicOption = { id: string; name: string; subtitle?: string | null };
const nodeClass = "relative z-10 flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground shadow-[0_8px_24px_rgba(0,0,0,.18)]";

export function GettingStartedFlow() {
  const navigate = useNavigate();
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [copyKind, setCopyKind] = useState<CopyKind | null>(null);
  const [copySearch, setCopySearch] = useState("");
  const [selectedPublic, setSelectedPublic] = useState<PublicOption | null>(null);
  const [matches, setMatches] = useState<PublicCopyMatch[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [sharedKind, setSharedKind] = useState<CopyKind | null>(null);
  const [sharedSelection, setSharedSelection] = useState("");
  const [sharedCopying, setSharedCopying] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState<PublicOption | null>(null);
  const [aiIntroOpen, setAiIntroOpen] = useState(false);
  const { data: currentUser } = useQuery({ queryKey: ["getting-started-current-user"], queryFn: async () => (await supabase.auth.getUser()).data.user });
  const { data: canUseAi = false } = useQuery({ queryKey: ["can-use-ai"], queryFn: hasAiAccess });
  const { data: ownPublishedIds = [] } = useQuery({
    queryKey: ["getting-started-own-published", currentUser?.id, copyKind],
    enabled: Boolean(currentUser) && copyKind !== null,
    queryFn: async () => {
      if (!currentUser || !copyKind) return [] as string[];
      const table = copyKind === "trip" ? "trips" : "cities";
      const { data, error } = await (supabase.from(table as any) as any).select("id").eq("user_id", currentUser.id).eq("visibility", "public");
      if (error) throw error;
      return (data ?? []).map((row: any) => row.id) as string[];
    },
  });

  const { data: publicTrips = [] } = useQuery({ queryKey: ["getting-started-public-trips"], enabled: copyKind === "trip", queryFn: async () => { const { data } = await supabase.from("trips").select("id,name,description,countries").eq("visibility", "public").order("created_at", { ascending: false }).limit(100); return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.description || (item.countries ?? []).join(" · ") })) as PublicOption[]; } });
  const { data: publicCities = [] } = useQuery({ queryKey: ["getting-started-public-cities"], enabled: copyKind === "city", queryFn: async () => { const { data } = await supabase.from("cities").select("id,name,country,description").eq("visibility", "public").order("name"); return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.country || item.description })) as PublicOption[]; } });
  const { data: myCities = [], isLoading: citiesLoading, error: citiesError } = useQuery({ queryKey: ["getting-started-my-cities"], enabled: true, refetchOnMount: "always", queryFn: async () => { const { data: { user }, error: userError } = await supabase.auth.getUser(); if (userError) throw userError; if (!user) return []; const { data, error } = await supabase.from("cities").select("id,name,country").eq("user_id", user.id).order("name"); if (error) throw error; return (data ?? []).map((item: any) => ({ id: item.id, name: item.name, subtitle: item.country })) as PublicOption[]; } });
  const publicOptions = (copyKind === "trip" ? publicTrips : publicCities).filter((item) => !ownPublishedIds.includes(item.id));
  const visibleOptions = useMemo(() => { const query = copySearch.trim().toLocaleLowerCase(); return query ? publicOptions.filter((item) => `${item.name} ${item.subtitle ?? ""}`.toLocaleLowerCase().includes(query)) : publicOptions; }, [copySearch, publicOptions]);
  const { data: sharedOptions = [], isLoading: sharedLoading } = useQuery({
    queryKey: ["getting-started-shared-options", sharedKind],
    enabled: sharedKind !== null,
    queryFn: async () => {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user || !sharedKind) return [] as PublicOption[];
      const resourceType = sharedKind === "trip" ? "trip" : "city";
      const { data: accessRows, error: accessError } = await supabase.from("resource_access").select("resource_id").eq("resource_type", resourceType).eq("grantee_user_id", user.id);
      if (accessError) throw accessError;
      const sharedIds = [...new Set((accessRows ?? []).map((row: any) => row.resource_id).filter(Boolean))];
      if (!sharedIds.length) return [] as PublicOption[];
      const table = sharedKind === "trip" ? "trips" : "cities";
      const select = sharedKind === "trip" ? "id,name,description,countries" : "id,name,country,description";
      const { data: sharedRows, error: sharedError } = await (supabase.from(table as any) as any).select(select).in("id", sharedIds);
      if (sharedError) throw sharedError;
      const copiedColumn = sharedKind === "trip" ? "copied_from_trip_id" : "copied_from_city_id";
      const { data: ownRows, error: ownError } = await (supabase.from(table as any) as any).select(`id,${copiedColumn}`).eq("user_id", user.id);
      if (ownError) throw ownError;
      const copiedSourceIds = new Set((ownRows ?? []).map((row: any) => row[copiedColumn]).filter(Boolean));
      return (sharedRows ?? []).filter((row: any) => !copiedSourceIds.has(row.id)).map((row: any) => ({
        id: row.id,
        name: row.name,
        subtitle: sharedKind === "trip" ? row.description || (row.countries ?? []).join(" · ") : row.country || row.description,
      })) as PublicOption[];
    },
  });

  const copyPublic = async (option: PublicOption, kind: CopyKind, newSourceIds = [option.id]) => { const { data: { user } } = await supabase.auth.getUser(); if (!user) return; const newId = kind === "trip" ? await copyPublicTrip(option.id, user.id, { newSourceIds }) : await copyPublicCity(option.id, user.id, { newSourceIds }); toast.success(kind === "trip" ? "Viaje copiado en tu perfil" : "Ciudad copiada en tu perfil"); setCopyKind(null); setReviewOpen(false); setSelectedPublic(null); await navigate({ to: kind === "trip" ? "/trips/$id" : "/cities/$id", params: { id: newId } as any }); };
  const choosePublic = async (option: PublicOption) => { if (!copyKind || copying) return; setCopying(true); setSelectedPublic(option); try { const { data: { user } } = await supabase.auth.getUser(); if (!user) return; const found = await findPublicCopyMatches({ kind: copyKind, id: option.id }, user.id); if (found.length) { setMatches(found); setReviewOpen(true); } else await copyPublic(option, copyKind); } catch (error: any) { toast.error(error?.message ?? "No se pudo copiar el contenido"); } finally { setCopying(false); } };
  const chooseShared = async () => {
    if (!sharedKind || !sharedSelection || sharedCopying) return;
    const option = sharedOptions.find((item) => item.id === sharedSelection);
    if (!option) return;
    setSharedCopying(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const newId = sharedKind === "trip"
        ? await copySharedTrip(option.id, user.id)
        : await copySharedCity(option.id, user.id);
      toast.success(sharedKind === "trip" ? "Viaje compartido añadido a tu perfil" : "Ciudad compartida añadida a tu perfil");
      setSharedKind(null);
      setSharedSelection("");
      await navigate({ to: sharedKind === "trip" ? "/trips/$id" : "/cities/$id", params: { id: newId } as any });
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo añadir el contenido compartido");
    } finally {
      setSharedCopying(false);
    }
  };
  const closeCopy = () => { setCopyKind(null); setCopySearch(""); setSelectedPublic(null); };
  const toggleStep = (step: number) => setExpandedStep((current) => current === step ? null : step);

  return <div className="space-y-10 pb-10">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Primeros pasos</p><h1 className="mt-2 font-display text-4xl font-bold md:text-5xl">Buenos días, viajero, arrancamos</h1><p className="mt-2 text-muted-foreground">Construye tu diario de viajes paso a paso.</p></div><Link to="/dashboard" search={{ allowEmpty: true } as any} aria-label="Ir al dashboard" title="Ir al dashboard" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-input bg-card text-primary shadow-soft transition hover:bg-secondary"><Search className="h-5 w-5" /></Link></header>
    <div className="relative flex flex-col gap-10 md:flex-row md:items-start md:gap-4"><div className="absolute left-10 top-10 h-[calc(100%-5rem)] w-0.5 bg-primary/20 md:left-10 md:right-10 md:top-[5.5rem] md:h-0.5 md:w-auto" />
      <TimelineStep title="Da de alta tu viaje" icon={<Plane className="h-9 w-9" />} expanded={expandedStep === 1} onToggle={() => toggleStep(1)}><div className="grid w-full gap-3"><ActionCard icon={<Pencil />} label="Registra tu viaje" onClick={() => void navigate({ to: "/trips", search: { new: true } as any })} /><ActionCard icon={<Copy />} label="Copia el viaje de un amigo" onClick={() => { setCopyKind("trip"); setCopySearch(""); }} /><ActionCard icon={<Share2 />} label="Añadir Viaje compartido" onClick={() => { setSharedKind("trip"); setSharedSelection(""); }} />{canUseAi && <ActionCard icon={<Bot />} label="Genera tu ruta con la IA" onClick={() => void navigate({ to: "/trip-generator" })} />}</div></TimelineStep>
      <TimelineStep title="Identifica las ciudades de tu ruta" icon={<MapPin className="h-9 w-9" />} expanded={expandedStep === 2} onToggle={() => toggleStep(2)}><div className="grid w-full gap-3"><ActionCard icon={<Pencil />} label="Registra una ciudad" onClick={() => void navigate({ to: "/cities", search: { new: true } as any })} /><ActionCard icon={<Copy />} label="Copia una ciudad pública" onClick={() => { setCopyKind("city"); setCopySearch(""); }} /><ActionCard icon={<Share2 />} label="Añadir Ciudad compartida" onClick={() => { setSharedKind("city"); setSharedSelection(""); }} /></div></TimelineStep>
      <TimelineStep title="Qué hay que ver" icon={<Landmark className="h-9 w-9" />} expanded={expandedStep === 3} onToggle={() => toggleStep(3)}><ActionCard icon={<MapPin />} label="Selecciona una ciudad y elige cómo añadir lugares" onClick={() => setCityPickerOpen(true)} /></TimelineStep>
      <TimelineStep title="Guarda tus imágenes" icon={<Camera className="h-9 w-9" />} expanded={expandedStep === 4} onToggle={() => toggleStep(4)}><div className="grid w-full gap-3"><ActionCard icon={<ImagePlus />} label="Sube fotografías" onClick={() => void navigate({ to: "/gallery", search: { upload: true } as any })} /><ActionCard icon={<InstagramIcon />} label="Añade posts de Instagram" onClick={() => void navigate({ to: "/gallery", search: { instagram: true } as any })} /></div></TimelineStep>
      <TimelineStep title="Añade tus datos" icon={<UserRound className="h-9 w-9" />} expanded={expandedStep === 5} onToggle={() => toggleStep(5)}><ActionCard icon={<UserRound />} label="Completa los datos de tu perfil" onClick={() => void navigate({ to: "/profile", search: { open: true } as any })} /></TimelineStep>
      <TimelineStep title="Consulta tu diario" icon={<Search className="h-9 w-9" />} expanded={expandedStep === 6} onToggle={() => toggleStep(6)}><ActionCard icon={<Search />} label="Abre tu dashboard" onClick={() => void navigate({ to: "/dashboard", search: { allowEmpty: true } as any })} /></TimelineStep>
    </div>

    <Dialog open={copyKind !== null} onOpenChange={(open) => { if (!open) closeCopy(); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{copyKind === "trip" ? "Copia un viaje público" : "Copia una ciudad pública"}</DialogTitle></DialogHeader><Input value={copySearch} onChange={(event) => setCopySearch(event.target.value)} placeholder="Buscar por nombre" /><div className="max-h-96 space-y-2 overflow-y-auto">{visibleOptions.map((option) => <button key={option.id} type="button" onClick={() => void choosePublic(option)} disabled={copying} className="flex w-full items-start gap-3 rounded-xl border border-border p-3 text-left hover:bg-secondary"><Copy className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><span className="block font-medium">{option.name}</span><span className="block text-sm text-muted-foreground">{option.subtitle}</span></span></button>)}{!visibleOptions.length && <p className="py-6 text-center text-sm text-muted-foreground">No hay elementos públicos que coincidan.</p>}</div></DialogContent></Dialog>
    <Dialog open={sharedKind !== null} onOpenChange={(open) => { if (!open) { setSharedKind(null); setSharedSelection(""); } }}><DialogContent><DialogHeader><DialogTitle>{sharedKind === "trip" ? "Añadir Viaje compartido" : "Añadir Ciudad compartida"}</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Selecciona un elemento compartido que todavía no hayas copiado.</p><select value={sharedSelection} onChange={(event) => setSharedSelection(event.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="">{sharedLoading ? "Cargando elementos..." : "Selecciona un elemento"}</option>{sharedOptions.map((option) => <option key={option.id} value={option.id}>{option.name}{option.subtitle ? ` · ${option.subtitle}` : ""}</option>)}</select>{!sharedLoading && !sharedOptions.length && <p className="text-sm text-muted-foreground">No tienes elementos compartidos pendientes de añadir.</p>}<div className="flex justify-end"><Button onClick={() => void chooseShared()} disabled={!sharedSelection || sharedCopying}>{sharedCopying ? "Añadiendo..." : "Añadir a mi perfil"}</Button></div></DialogContent></Dialog>
    <PublicCopyReviewDialog kind={copyKind ?? "city"} matches={matches} open={reviewOpen} loading={copying} onOpenChange={setReviewOpen} onConfirm={async (newSourceIds) => { if (selectedPublic && copyKind) await copyPublic(selectedPublic, copyKind, newSourceIds); }} />
    <Dialog open={cityPickerOpen} onOpenChange={(open) => { setCityPickerOpen(open); if (!open) setSelectedCity(null); }}><DialogContent><DialogHeader><DialogTitle>Elige una ciudad</DialogTitle></DialogHeader>{citiesLoading && <p className="text-sm text-muted-foreground">Cargando ciudades…</p>}{citiesError && <p className="text-sm text-destructive">No se pudieron cargar tus ciudades.</p>}<select value={selectedCity?.id ?? ""} onChange={(event) => setSelectedCity(myCities.find((city) => city.id === event.target.value) ?? null)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="">{citiesLoading ? "Cargando ciudades…" : "Selecciona una ciudad"}</option>{myCities.map((city) => <option key={city.id} value={city.id}>{city.name}{city.subtitle ? ` · ${city.subtitle}` : ""}</option>)}</select>{selectedCity && <div className="grid gap-2"><Button asChild variant="outline"><Link to="/cities/$id" params={{ id: selectedCity.id }} search={{ tab: "places", newPlace: true } as any}><Pencil className="h-4 w-4" /> Nuevo lugar</Link></Button>{canUseAi && <><Button variant="outline" onClick={() => { setCityPickerOpen(false); setAiIntroOpen(true); }}><Bot className="h-4 w-4" /> Usa la IA para registrar nuevos lugares Qué ver</Button><Button asChild variant="outline"><Link to="/cities/$id" params={{ id: selectedCity.id }} search={{ tab: "routes", aiRoute: true } as any}><Route className="h-4 w-4" /> Registra una Ruta completa de lugares</Link></Button></>}</div>}</DialogContent></Dialog>
    <Dialog open={aiIntroOpen} onOpenChange={setAiIntroOpen}><DialogContent><DialogHeader><DialogTitle>Consulta de IA</DialogTitle></DialogHeader><p className="text-sm leading-6 text-foreground/80">Vamos a utilizar las consultas de IA. Si pulsas la consulta “Qué ver” te devolverá los lugares principales a consultar en esta ciudad. La aplicación te ofrece la posibilidad de registrarlos todos para que queden asociados a tu plan de viaje en esa ciudad.</p><div className="flex justify-end"><Button onClick={() => { if (!selectedCity) return; setAiIntroOpen(false); void navigate({ to: "/consulta/$ciudad", params: { ciudad: `${selectedCity.name}, ${selectedCity.subtitle ?? ""}` }, search: { query: "que-ver" } as any }); }}>Adelante</Button></div></DialogContent></Dialog>
  </div>;
}

function TimelineStep({ title, icon, children, expanded, onToggle }: { title: string; icon: React.ReactNode; children: React.ReactNode; expanded: boolean; onToggle: () => void }) { return <section className="group relative min-w-0 flex-1"><div className="flex items-center gap-3 md:flex-col md:gap-2"><button type="button" onClick={onToggle} className={`${nodeClass} order-1 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-ring md:order-2`} aria-expanded={expanded} aria-label={title} title={title}>{icon}</button><h2 className="order-2 text-sm font-semibold tracking-tight text-foreground/80 md:order-1 md:min-h-10 md:text-center">{title}</h2></div><div className={`${expanded ? "block" : "hidden md:group-hover:block"} mt-4 w-full`}>{children}</div></section>; }
function ActionCard({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) { return <button type="button" onClick={onClick} className="group flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-soft transition hover:-translate-y-0.5 hover:border-primary hover:shadow-warm"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">{icon}</span><span className="text-xs font-medium leading-snug">{label}</span><ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" /></button>; }
function InstagramIcon() { return <span className="relative inline-flex"><Camera className="h-5 w-5" /><span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-pink-500" /></span>; }
