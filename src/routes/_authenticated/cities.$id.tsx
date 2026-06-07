import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Plus, Star, Trash2, Check, MapPin, Utensils, Hotel as HotelIcon, Landmark, Share2, Lock, Globe, Pencil, Globe2 } from "lucide-react";
import { toast } from "sonner";
import { ShareDialog } from "@/components/ShareDialog";
import { RELEVANCE_VALUES, RELEVANCE_LABEL_SINGULAR, groupByRelevance } from "@/lib/relevance";

export const Route = createFileRoute("/_authenticated/cities/$id")({
  head: () => ({ meta: [{ title: "Ciudad · Atlas" }] }),
  component: CityDetail,
});

const PLACE_CATS = ["monument","museum","viewpoint","park","beach","market","nightlife","shop","experience","other"] as const;
type PlaceCat = typeof PLACE_CATS[number];

function CityDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const { data: city } = useQuery({
    queryKey: ["city", id],
    queryFn: async () => {
      const { data } = await supabase.from("cities").select("*").eq("id", id).maybeSingle();
      return data;
    },
  });

  if (!city) return <p>Cargando…</p>;

  const toggleVisibility = async () => {
    const next = city.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("cities").update({ visibility: next }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success(next === "public" ? "Ciudad pública" : "Ciudad privada");
      qc.invalidateQueries({ queryKey: ["city", id] });
      qc.invalidateQueries({ queryKey: ["cities"] });
    }
  };

  const handleEdit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: String(fd.get("name") || "").slice(0, 120),
      country: String(fd.get("country") || "").slice(0, 80),
      description: String(fd.get("description") || "").slice(0, 2000) || null,
      best_season: String(fd.get("best_season") || "").slice(0, 80) || null,
      climate: String(fd.get("climate") || "").slice(0, 80) || null,
      language: String(fd.get("language") || "").slice(0, 80) || null,
      currency: String(fd.get("currency") || "").slice(0, 40) || null,
      cost_level: String(fd.get("cost_level") || "").slice(0, 40) || null,
      recommended_days: fd.get("recommended_days") ? Number(fd.get("recommended_days")) : null,
      relevance: ((fd.get("relevance") as string) || "otros") as any,
    };
    const { error } = await supabase.from("cities").update(payload).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Ciudad actualizada");
      qc.invalidateQueries({ queryKey: ["city", id] });
      qc.invalidateQueries({ queryKey: ["cities"] });
      qc.invalidateQueries({ queryKey: ["cities-map"] });
      setEditOpen(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("¿Eliminar esta ciudad y todo su contenido?")) return;
    const { error } = await supabase.from("cities").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Ciudad eliminada");
      qc.invalidateQueries({ queryKey: ["cities"] });
      window.location.href = "/cities";
    }
  };

  return (
    <div className="space-y-8">
      <Link to="/cities" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Volver a ciudades
      </Link>
      <div className="rounded-3xl border border-border bg-card p-8 shadow-soft">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-primary">{city.country}</p>
            <h1 className="mt-2 font-display text-4xl font-bold">{city.name}</h1>
            {city.description && <p className="mt-3 max-w-2xl text-foreground/80">{city.description}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/map" search={{ city: id } as any}>
                <Globe2 className="h-4 w-4" /> Ver en mapa
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
            <Button variant="outline" size="sm" onClick={toggleVisibility}>
              {city.visibility === "public" ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              {city.visibility === "public" ? "Pública" : "Privada"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 className="h-4 w-4" /> Compartir
            </Button>
            <Button variant="outline" size="sm" onClick={handleDelete} className="text-destructive">
              <Trash2 className="h-4 w-4" /> Eliminar
            </Button>
          </div>
        </div>
      </div>
      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        resourceType="city"
        resourceId={id}
        ownerUserId={city.user_id}
      />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl">Editar ciudad</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="e-name">Nombre</Label><Input id="e-name" name="name" required maxLength={120} defaultValue={city.name ?? ""} /></div>
              <div><Label htmlFor="e-country">País</Label><Input id="e-country" name="country" required maxLength={80} defaultValue={city.country ?? ""} /></div>
            </div>
            <div><Label htmlFor="e-description">Descripción</Label><Textarea id="e-description" name="description" rows={3} maxLength={2000} defaultValue={city.description ?? ""} /></div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div><Label htmlFor="e-best_season">Mejor época</Label><Input id="e-best_season" name="best_season" maxLength={80} defaultValue={city.best_season ?? ""} /></div>
              <div><Label htmlFor="e-climate">Clima</Label><Input id="e-climate" name="climate" maxLength={80} defaultValue={city.climate ?? ""} /></div>
              <div><Label htmlFor="e-language">Idioma</Label><Input id="e-language" name="language" maxLength={80} defaultValue={city.language ?? ""} /></div>
              <div><Label htmlFor="e-currency">Moneda</Label><Input id="e-currency" name="currency" maxLength={40} defaultValue={city.currency ?? ""} /></div>
              <div><Label htmlFor="e-cost_level">Coste</Label><Input id="e-cost_level" name="cost_level" maxLength={40} defaultValue={city.cost_level ?? ""} /></div>
              <div><Label htmlFor="e-recommended_days">Días recomendados</Label><Input id="e-recommended_days" name="recommended_days" type="number" min="1" max="365" defaultValue={city.recommended_days ?? ""} /></div>
            </div>
            <div>
              <Label htmlFor="e-relevance">Categoría</Label>
              <select id="e-relevance" name="relevance" defaultValue={(city as any).relevance ?? "otros"} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                {RELEVANCE_VALUES.map((v) => (
                  <option key={v} value={v}>{RELEVANCE_LABEL_SINGULAR[v]}</option>
                ))}
              </select>
            </div>
            <Button type="submit" className="w-full">Guardar cambios</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Tabs defaultValue="places">
        <TabsList>
          <TabsTrigger value="places"><Landmark className="h-4 w-4" /> Lugares</TabsTrigger>
          <TabsTrigger value="restaurants"><Utensils className="h-4 w-4" /> Restaurantes</TabsTrigger>
          <TabsTrigger value="hotels"><HotelIcon className="h-4 w-4" /> Hoteles</TabsTrigger>
        </TabsList>
        <TabsContent value="places" className="mt-6"><PlacesSection cityId={id} /></TabsContent>
        <TabsContent value="restaurants" className="mt-6"><RestaurantsSection cityId={id} /></TabsContent>
        <TabsContent value="hotels" className="mt-6"><HotelsSection cityId={id} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Rating({ value }: { value: number | null }) {
  if (!value) return null;
  return (
    <span className="flex items-center gap-0.5 text-amber-accent">
      {Array.from({ length: value }).map((_, i) => <Star key={i} className="h-3.5 w-3.5 fill-current" />)}
    </span>
  );
}

function useUserId() {
  const { data } = useQuery({
    queryKey: ["user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  return data;
}

function PlacesSection({ cityId }: { cityId: string }) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  const { data: items } = useQuery({
    queryKey: ["places", cityId],
    queryFn: async () => (await supabase.from("places").select("*").eq("city_id", cityId).order("created_at", { ascending: false })).data ?? [],
  });

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const payload = {
      user_id: userId, city_id: cityId,
      name: String(fd.get("name") || "").slice(0, 160),
      category: (String(fd.get("category") || "other") as PlaceCat),
      description: String(fd.get("description") || "").slice(0, 1000) || null,
      address: String(fd.get("address") || "").slice(0, 240) || null,
      lat: fd.get("lat") ? Number(fd.get("lat")) : null,
      lng: fd.get("lng") ? Number(fd.get("lng")) : null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      visited: fd.get("visited") === "on",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
    };
    const { error } = await supabase.from("places").insert(payload);
    if (error) toast.error(error.message);
    else { toast.success("Lugar añadido"); qc.invalidateQueries({ queryKey: ["places", cityId] }); qc.invalidateQueries({ queryKey: ["places-map"] }); setOpen(false); }
  };

  const del = async (pid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("places").delete().eq("id", pid);
    qc.invalidateQueries({ queryKey: ["places", cityId] });
  };

  const toggleVisited = async (p: any) => {
    await supabase.from("places").update({ visited: !p.visited }).eq("id", p.id);
    qc.invalidateQueries({ queryKey: ["places", cityId] });
    qc.invalidateQueries({ queryKey: ["places-map"] });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> Nuevo lugar</Button></DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>Nuevo lugar imprescindible</DialogTitle></DialogHeader>
            <form onSubmit={onSubmit} className="space-y-3">
              <div><Label>Nombre</Label><Input name="name" required maxLength={160} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Categoría</Label>
                  <select name="category" defaultValue="other" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                    {PLACE_CATS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div><Label>Valoración (0-5)</Label><Input name="rating" type="number" min={0} max={5} /></div>
              </div>
              <div><Label>Relevancia</Label>
                <select name="relevance" defaultValue="otros" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {RELEVANCE_VALUES.map((v) => <option key={v} value={v}>{RELEVANCE_LABEL_SINGULAR[v]}</option>)}
                </select>
              </div>
              <div><Label>Dirección</Label><Input name="address" maxLength={240} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Latitud</Label><Input name="lat" type="number" step="any" /></div>
                <div><Label>Longitud</Label><Input name="lng" type="number" step="any" /></div>
              </div>
              <div><Label>Descripción</Label><Textarea name="description" rows={3} maxLength={1000} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="visited" /> Ya visitado</label>
              <Button type="submit" className="w-full">Guardar</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groupByRelevance(items as any[]).map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((p: any) => (
                  <article key={p.id} className="rounded-xl border border-border bg-card p-5 shadow-soft">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-semibold">{p.name}</h3>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">{p.category}</p>
                      </div>
                      <Rating value={p.rating} />
                    </div>
                    {p.description && <p className="mt-2 text-sm text-foreground/80">{p.description}</p>}
                    {p.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{p.address}</p>}
                    <div className="mt-3 flex justify-between">
                      <Button size="sm" variant={p.visited ? "secondary" : "outline"} onClick={() => toggleVisited(p)}>
                        <Check className="h-3.5 w-3.5" /> {p.visited ? "Visitado" : "Marcar visitado"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => del(p.id)} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState text="Aún no hay lugares para esta ciudad." />}
    </div>
  );
}

function RestaurantsSection({ cityId }: { cityId: string }) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  const { data: items } = useQuery({
    queryKey: ["restaurants", cityId],
    queryFn: async () => (await supabase.from("restaurants").select("*").eq("city_id", cityId).order("created_at", { ascending: false })).data ?? [],
  });

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const payload = {
      user_id: userId, city_id: cityId,
      name: String(fd.get("name") || "").slice(0, 160),
      cuisine: String(fd.get("cuisine") || "").slice(0, 80) || null,
      price_level: String(fd.get("price_level") || "").slice(0, 20) || null,
      address: String(fd.get("address") || "").slice(0, 240) || null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      notes: String(fd.get("notes") || "").slice(0, 1000) || null,
      visited: fd.get("visited") === "on",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
    };
    const { error } = await supabase.from("restaurants").insert(payload);
    if (error) toast.error(error.message);
    else { toast.success("Restaurante añadido"); qc.invalidateQueries({ queryKey: ["restaurants", cityId] }); setOpen(false); }
  };

  const del = async (rid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("restaurants").delete().eq("id", rid);
    qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> Nuevo restaurante</Button></DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>Nuevo restaurante</DialogTitle></DialogHeader>
            <form onSubmit={onSubmit} className="space-y-3">
              <div><Label>Nombre</Label><Input name="name" required maxLength={160} /></div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label>Cocina</Label><Input name="cuisine" maxLength={80} placeholder="Italiana" /></div>
                <div><Label>Precio</Label><Input name="price_level" maxLength={20} placeholder="€€" /></div>
                <div><Label>Valoración</Label><Input name="rating" type="number" min={0} max={5} /></div>
              </div>
              <div><Label>Dirección</Label><Input name="address" maxLength={240} /></div>
              <div><Label>Relevancia</Label>
                <select name="relevance" defaultValue="otros" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {RELEVANCE_VALUES.map((v) => <option key={v} value={v}>{RELEVANCE_LABEL_SINGULAR[v]}</option>)}
                </select>
              </div>
              <div><Label>Notas</Label><Textarea name="notes" rows={3} maxLength={1000} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="visited" /> Ya visitado</label>
              <Button type="submit" className="w-full">Guardar</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groupByRelevance(items as any[]).map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((r: any) => (
                  <article key={r.id} className="rounded-xl border border-border bg-card p-5 shadow-soft">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-semibold">{r.name}</h3>
                        <p className="text-xs text-muted-foreground">{[r.cuisine, r.price_level].filter(Boolean).join(" · ")}</p>
                      </div>
                      <Rating value={r.rating} />
                    </div>
                    {r.notes && <p className="mt-2 text-sm text-foreground/80">{r.notes}</p>}
                    {r.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{r.address}</p>}
                    <div className="mt-3 flex justify-end">
                      <Button size="sm" variant="ghost" onClick={() => del(r.id)} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState text="Aún no hay restaurantes." />}
    </div>
  );
}

function HotelsSection({ cityId }: { cityId: string }) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  const { data: items } = useQuery({
    queryKey: ["hotels", cityId],
    queryFn: async () => (await supabase.from("hotels").select("*").eq("city_id", cityId).order("created_at", { ascending: false })).data ?? [],
  });

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const payload = {
      user_id: userId, city_id: cityId,
      name: String(fd.get("name") || "").slice(0, 160),
      address: String(fd.get("address") || "").slice(0, 240) || null,
      check_in: (fd.get("check_in") as string) || null,
      check_out: (fd.get("check_out") as string) || null,
      price: fd.get("price") ? Number(fd.get("price")) : null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      notes: String(fd.get("notes") || "").slice(0, 1000) || null,
      booking_url: String(fd.get("booking_url") || "").slice(0, 500) || null,
      relevance: ((fd.get("relevance") as string) || "otros") as any,
    };
    const { error } = await supabase.from("hotels").insert(payload);
    if (error) toast.error(error.message);
    else { toast.success("Hotel añadido"); qc.invalidateQueries({ queryKey: ["hotels", cityId] }); setOpen(false); }
  };

  const del = async (hid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("hotels").delete().eq("id", hid);
    qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> Nuevo hotel</Button></DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader><DialogTitle>Nuevo hotel</DialogTitle></DialogHeader>
            <form onSubmit={onSubmit} className="space-y-3">
              <div><Label>Nombre</Label><Input name="name" required maxLength={160} /></div>
              <div><Label>Dirección</Label><Input name="address" maxLength={240} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Check-in</Label><Input name="check_in" type="date" /></div>
                <div><Label>Check-out</Label><Input name="check_out" type="date" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Precio (€)</Label><Input name="price" type="number" step="0.01" /></div>
                <div><Label>Valoración</Label><Input name="rating" type="number" min={0} max={5} /></div>
              </div>
              <div><Label>Notas</Label><Textarea name="notes" rows={3} maxLength={1000} /></div>
              <div><Label>Relevancia</Label>
                <select name="relevance" defaultValue="otros" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {RELEVANCE_VALUES.map((v) => <option key={v} value={v}>{RELEVANCE_LABEL_SINGULAR[v]}</option>)}
                </select>
              </div>
              <div><Label>URL reserva</Label><Input name="booking_url" type="url" maxLength={500} /></div>
              <Button type="submit" className="w-full">Guardar</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groupByRelevance(items as any[]).map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((h: any) => (
                  <article key={h.id} className="rounded-xl border border-border bg-card p-5 shadow-soft">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-semibold">{h.name}</h3>
                        {h.check_in && <p className="text-xs text-muted-foreground">{h.check_in} → {h.check_out ?? "?"}</p>}
                      </div>
                      <Rating value={h.rating} />
                    </div>
                    {h.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{h.address}</p>}
                    {h.price && <p className="mt-2 text-sm font-medium">{h.price} €</p>}
                    {h.notes && <p className="mt-1 text-sm text-foreground/80">{h.notes}</p>}
                    <div className="mt-3 flex items-center justify-between">
                      {h.booking_url ? <a href={h.booking_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Ver reserva →</a> : <span />}
                      <Button size="sm" variant="ghost" onClick={() => del(h.id)} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyState text="Aún no hay hoteles." />}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">{text}</div>;
}