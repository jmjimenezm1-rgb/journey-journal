import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HeicImage } from "@/components/HeicImage";
import { toast } from "sonner";
import {
  Clock,
  CalendarDays,
  Hourglass,
  MapPin,
  Globe2,
  Plane,
  Bus,
  Footprints,
  PersonStanding,
  Camera,
  Instagram,
  Landmark,
  UtensilsCrossed,
  BedDouble,
  Star,
  Plus,
  Minus,
} from "lucide-react";
import { PrintPdfButton } from "@/components/overview/PrintPdfButton";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";
import {
  cityDaysMap,
  countryDaysMap,
  daysLived,
  hoursFor,
  norm,
  TRANSPORT_ICON,
  TRANSPORT_LABEL,
  type ProfileLite,
  type ResidenceRecord,
} from "@/lib/profile-stats";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Perfil y estadísticas de viaje · Atlas" },
      {
        name: "description",
        content:
          "Gestiona tus datos personales y consulta tus indicadores: tiempo vivido, ciudades, países y kilómetros por medio de transporte.",
      },
      { property: "og:title", content: "Perfil y estadísticas de viaje · Atlas" },
      {
        property: "og:description",
        content: "Tus indicadores de viaje: tiempo vivido, ciudades, países y kilómetros.",
      },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    open: search.open === true || search.open === "true",
  }),
  component: ProfilePage,
});

const KM_FIELDS = [
  { key: "tren", field: "km_tren", label: "Km en tren" },
  { key: "autobus", field: "km_autobus", label: "Km en autobús" },
  { key: "coche", field: "km_coche", label: "Km en coche" },
  { key: "metro", field: "km_metro", label: "Km en metro" },
  { key: "barco", field: "km_barco", label: "Km en barco" },
  { key: "andando", field: "km_andando", label: "Km andando" },
  { key: "bicicleta", field: "km_bicicleta", label: "Km en bicicleta" },
] as const;

const PROFILE_PAGE_SIZE = 1000;

async function fetchAllProfilePlaces(userId: string) {
  const rows: any[] = [];
  for (let from = 0; ; from += PROFILE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("places")
      .select("id,name,city_id,relevance,rating,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .range(from, from + PROFILE_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PROFILE_PAGE_SIZE) break;
  }
  return rows;
}

async function fetchAllProfilePhotos(userId: string) {
  const rows: any[] = [];
  for (let from = 0; ; from += PROFILE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("photos")
      .select("id,storage_path,caption,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, from + PROFILE_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PROFILE_PAGE_SIZE) break;
  }
  return rows;
}

type Form = Record<string, string>;

type TransportRecord = {
  key: string;
  total_km: number;
  km_until_update: number;
  average_km: number;
  average_period: "daily" | "weekly" | "monthly";
  last_updated_at: string;
};

const emptyResidence = (form: Form): ResidenceRecord => ({
  city: form.birth_city,
  country: form.country,
  date_from: form.birth_date,
  date_to: "",
});

function advanceTransport(records: TransportRecord[], now = new Date(), resetDate = false) {
  return records.map((record) => {
    const last = new Date(record.last_updated_at || now.toISOString());
    const elapsedDays = Math.max(0, (now.getTime() - last.getTime()) / 86400000);
    const units =
      record.average_period === "weekly"
        ? elapsedDays / 7
        : record.average_period === "monthly"
          ? elapsedDays / 30.4375
          : elapsedDays;
    const total = Math.max(
      0,
      Math.trunc(Number(record.km_until_update || 0)) + Number(record.average_km || 0) * units,
    );
    return {
      ...record,
      total_km: total,
      ...(resetDate
        ? { km_until_update: Math.trunc(total), last_updated_at: now.toISOString() }
        : {}),
    };
  });
}

function ProfilePage() {
  const { open } = Route.useSearch();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userDataOpen, setUserDataOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [residenceRecords, setResidenceRecords] = useState<ResidenceRecord[]>([]);
  const [transportRecords, setTransportRecords] = useState<TransportRecord[]>([]);
  const [profilePhotos, setProfilePhotos] = useState<any[]>([]);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [form, setForm] = useState<Form>({
    display_name: "",
    bio: "",
    country: "",
    avatar_url: "",
    birth_date: "",
    birth_city: "",
    residence_city: "",
    residence_country: "",
    km_tren: "0",
    km_autobus: "0",
    km_coche: "0",
    km_metro: "0",
    km_barco: "0",
    km_andando: "0",
    km_bicicleta: "0",
    public_passport: "false",
    public_profile: "false",
  });

  const load = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    setEmail(user.email ?? "");
    try {
      setProfilePhotos(await fetchAllProfilePhotos(user.id));
    } catch (error) {
      console.error("No se pudieron cargar las fotos del perfil", error);
      setProfilePhotos([]);
    }
    const { data } = await supabase.from("profiles").select("id,display_name,bio,country,avatar_url,birth_date,birth_city,residence_city,residence_country,residence_records,transport_records,km_tren,km_autobus,km_coche,km_metro,km_barco,km_andando,km_bicicleta,public_passport,public_profile,created_at,updated_at").eq("id", user.id).maybeSingle();
    if (data) {
      const d = data as any;
      setForm((f) => {
        const next: Form = { ...f };
        for (const k of Object.keys(f))
          next[k] = d[k] == null ? (k.startsWith("km_") ? "0" : "") : String(d[k]);
        return next;
      });
      const storedResidences = Array.isArray(d.residence_records) ? d.residence_records : [];
      setResidenceRecords(
        storedResidences.length
          ? storedResidences
          : [
              emptyResidence({
                birth_city: String(d.birth_city ?? ""),
                country: String(d.country ?? d.residence_country ?? ""),
                birth_date: String(d.birth_date ?? ""),
              } as Form),
            ],
      );
      const storedTransport = Array.isArray(d.transport_records) ? d.transport_records : [];
      const initialTransport: TransportRecord[] = storedTransport.length
        ? storedTransport.map((record: any) => ({
            key: String(record.key),
            total_km: Number(record.total_km ?? record.km_until_update ?? 0) || 0,
            km_until_update: Math.trunc(
              Number(record.km_until_update ?? record.total_km ?? 0) || 0,
            ),
            average_km: Number(record.average_km ?? 0) || 0,
            average_period:
              record.average_period === "weekly" || record.average_period === "monthly"
                ? record.average_period
                : "daily",
            last_updated_at: String(record.last_updated_at ?? new Date().toISOString()),
          }))
        : KM_FIELDS.map((field) => ({
            key: field.key,
            total_km: Number(d[field.field] ?? 0) || 0,
            km_until_update: Number(d[field.field] ?? 0) || 0,
            average_km: 0,
            average_period: "daily" as const,
            last_updated_at: new Date().toISOString(),
          }));
      const advancedTransport = advanceTransport(initialTransport);
      setTransportRecords(advancedTransport);
      if (storedTransport.length) {
        void supabase
          .from("profiles")
          .update({
            transport_records: advancedTransport,
            ...Object.fromEntries(
              KM_FIELDS.map((field) => [
                field.field,
                advancedTransport.find((record) => record.key === field.key)?.total_km ?? 0,
              ]),
            ),
          } as any)
          .eq("id", user.id);
      }
    }
    setLoading(false);
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!open) return;
    setUserDataOpen(true);
    window.setTimeout(
      () =>
        document
          .getElementById("user-data")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      0,
    );
  }, [open]);

  const firstResidence = residenceRecords[0];
  const currentResidence =
    [...residenceRecords].reverse().find((record) => !record.date_to) ??
    residenceRecords[residenceRecords.length - 1];
  const lastTransportUpdate = transportRecords.reduce(
    (latest, record) => (record.last_updated_at > latest ? record.last_updated_at : latest),
    "",
  );
  const lastTransportUpdateLabel = lastTransportUpdate
    ? new Date(lastTransportUpdate).toLocaleDateString("es-ES")
    : "sin actualizar";
  const profile: ProfileLite = {
    birth_date: firstResidence?.date_from || form.birth_date || null,
    birth_city: firstResidence?.city || form.birth_city || null,
    residence_city: currentResidence?.city || form.residence_city || null,
    residence_country: currentResidence?.country || form.residence_country || null,
    residence_records: residenceRecords,
  };
  const selectedAvatarPhoto = profilePhotos.find(
    (photo) =>
      photo.storage_path &&
      supabase.storage.from("travel-photos").getPublicUrl(photo.storage_path).data.publicUrl ===
        form.avatar_url,
  );

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("No se ha podido identificar la sesión actual.");
      const basicPayload = {
        display_name: form.display_name.trim() || null,
        avatar_url: form.avatar_url || null,
        bio: form.bio || null,
        country: form.country || null,
        updated_at: new Date().toISOString(),
        public_passport: form.public_passport === "true",
        public_profile: form.public_profile === "true",
      };
      const { error: basicError } = await supabase
        .from("profiles")
        .update(basicPayload as any)
        .eq("id", user.id);
      if (basicError) throw basicError;
      const orderedResidences = residenceRecords.map((record) => ({
        ...record,
        date_to: record.date_to || null,
      }));
      const hasResidenceData = orderedResidences.some(
        (record) => record.city || record.country || record.date_from || record.date_to,
      );
      if (hasResidenceData) {
      if (
        !orderedResidences.length ||
        !orderedResidences[0].city ||
        !orderedResidences[0].country ||
        !orderedResidences[0].date_from
      ) {
        toast.error(
          "El primer registro de residencia debe incluir ciudad, país y fecha de nacimiento.",
        );
        setSaving(false);
        return;
      }
        for (let index = 0; index < orderedResidences.length; index += 1) {
          const record = orderedResidences[index];
          if (record.date_to && record.date_to < record.date_from) {
            throw new Error("La fecha hasta no puede ser anterior a la fecha desde.");
          }
          if (index > 0) {
            const previous = orderedResidences[index - 1];
            if (!previous.date_to) {
              throw new Error("Solo el último registro de residencia puede quedar abierto.");
            }
            const nextDay = new Date(`${previous.date_to}T00:00:00`);
            nextDay.setDate(nextDay.getDate() + 1);
            const expected = nextDay.toISOString().slice(0, 10);
            if (record.date_from !== expected) {
              throw new Error(`La fecha desde del registro ${index + 1} debe ser ${expected}.`);
            }
          }
        }
      }
      const materializedTransport = advanceTransport(transportRecords, new Date(), true);
      const payload: Record<string, unknown> = {
        display_name: form.display_name.trim() || null,
        bio: form.bio || null,
        country: form.country || null,
        avatar_url: form.avatar_url || null,
        residence_country: currentResidence?.country || form.residence_country || null,
        birth_date: firstResidence?.date_from || form.birth_date || null,
        birth_city: firstResidence?.city || form.birth_city || null,
        residence_city: currentResidence?.city || form.residence_city || null,
        residence_records: orderedResidences,
        transport_records: materializedTransport,
        updated_at: new Date().toISOString(),
        public_passport: form.public_passport === "true",
        public_profile: form.public_profile === "true",
      };
      for (const f of KM_FIELDS)
        payload[f.field] =
          materializedTransport.find((record) => record.key === f.key)?.total_km ??
          (Number(form[f.field] || 0) || 0);
      const { error } = await supabase.from("profiles").update(payload as any).eq("id", user.id);
      if (error) throw error;
      setResidenceRecords(orderedResidences);
      setTransportRecords(materializedTransport);
      setForm((current) => ({
        ...current,
        ...Object.fromEntries(
          KM_FIELDS.map((field) => [
            field.field,
            String(materializedTransport.find((record) => record.key === field.key)?.total_km ?? 0),
          ]),
        ),
      }));
      setForm((current) => ({
        ...current,
        display_name: form.display_name.trim(),
      }));
      toast.success("Perfil guardado");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron guardar los cambios.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-muted-foreground">Cargando…</p>;

  return (
    <div
      data-pdf-profile
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col space-y-6 px-2 sm:px-4 lg:space-y-10"
    >
      <div className="order-1">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Tu cuenta</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
          <h1 className="font-display text-3xl font-bold sm:text-4xl">
            Donde me ha llevado la vida
          </h1>
          <ProfileCounters />
        </div>
      </div>

      <div className="order-3">
        <ProfileDashboard
          profile={profile}
          kms={KM_FIELDS.map((f) => ({
            key: f.key,
            km:
              transportRecords.find((record) => record.key === f.key)?.total_km ??
              (Number(form[f.field] || 0) || 0),
          }))}
        />
      </div>

      <form
        id="user-data"
        data-pdf-avoid-break="profile-card"
        onSubmit={save}
        className="order-2 w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-8"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setUserDataOpen((open) => !open)}
            aria-expanded={userDataOpen}
            className="inline-flex min-w-0 flex-1 items-center gap-2 text-left font-display text-lg font-semibold hover:text-primary"
          >
            <span>Los datos de {form.display_name || email || "usuario"}</span>
            {userDataOpen ? (
              <Minus className="h-5 w-5 shrink-0 text-primary" />
            ) : (
              <Plus className="h-5 w-5 shrink-0 text-primary" />
            )}
          </button>
          <PrintPdfButton title="Donde me ha llevado la vida" />
        </div>
        {userDataOpen && (
          <div className="space-y-5 pt-5">
            <div className="flex items-center gap-5">
              <div className="h-20 w-20 overflow-hidden rounded-full bg-secondary">
                {selectedAvatarPhoto?.storage_path ? (
                  <HeicImage
                    storagePath={selectedAvatarPhoto.storage_path}
                    alt="Foto de perfil"
                    className="h-full w-full object-cover"
                    loading="eager"
                  />
                ) : form.avatar_url ? (
                  <img src={form.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-2xl text-primary">
                    {(form.display_name || email || "?")[0]?.toUpperCase()}
                  </div>
                )}
              </div>
              <div className="flex-1">
                <Label>Selecciona tu foto de perfil</Label>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-1 w-full justify-start"
                  onClick={() => setAvatarPickerOpen(true)}
                >
                  {selectedAvatarPhoto?.caption || "Elegir una fotografía de la galería"}
                </Button>
              </div>
            </div>
            <Dialog open={avatarPickerOpen} onOpenChange={setAvatarPickerOpen}>
              <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Selecciona tu foto de perfil</DialogTitle>
                </DialogHeader>
                {profilePhotos.length ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {profilePhotos.map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => {
                          const publicUrl = supabase.storage
                            .from("travel-photos")
                            .getPublicUrl(photo.storage_path).data.publicUrl;
                          setForm((current) => ({ ...current, avatar_url: publicUrl }));
                          setAvatarPickerOpen(false);
                        }}
                        className="group overflow-hidden rounded-xl border border-border bg-card text-left shadow-soft transition hover:border-primary hover:ring-2 hover:ring-primary/30"
                      >
                        <HeicImage
                          storagePath={photo.storage_path}
                          alt={photo.caption || "Fotografía"}
                          className="aspect-square w-full object-cover"
                        />
                        <span className="block truncate p-2 text-xs text-muted-foreground">
                          {photo.caption || "Fotografía"}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Todavía no tienes fotografías en tu galería.
                  </p>
                )}
              </DialogContent>
            </Dialog>
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <Label>Email</Label>
                <Input value={email} disabled />
              </div>
              <div>
                <Label htmlFor="display_name">Nombre</Label>
                <Input
                  id="display_name"
                  value={form.display_name}
                  onChange={set("display_name")}
                  maxLength={120}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="bio">Biografía</Label>
              <Textarea id="bio" value={form.bio} onChange={set("bio")} rows={4} maxLength={500} />
            </div>
            <div className="grid gap-3 rounded-xl border border-border/70 bg-secondary/20 p-4 text-sm md:grid-cols-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.public_passport === "true"}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      public_passport: String(event.target.checked),
                    }))
                  }
                />
                Hacer público mi pasaporte
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.public_profile === "true"}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      public_profile: String(event.target.checked),
                    }))
                  }
                />
                Hacer público mi perfil
              </label>
            </div>
            <section className="space-y-3 rounded-xl border border-border/70 bg-secondary/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold">Datos de residencia</h2>
                  <p className="text-xs text-muted-foreground">
                    El primer registro representa tu nacimiento. Los siguientes periodos deben ser
                    continuos.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const previous = residenceRecords[residenceRecords.length - 1];
                    if (!previous?.date_to) {
                      toast.error(
                        "Completa la fecha hasta del último registro antes de añadir otro.",
                      );
                      return;
                    }
                    const nextDay = new Date(`${previous.date_to}T00:00:00`);
                    nextDay.setDate(nextDay.getDate() + 1);
                    setResidenceRecords((records) => [
                      ...records,
                      {
                        city: "",
                        country: "",
                        date_from: nextDay.toISOString().slice(0, 10),
                        date_to: "",
                      },
                    ]);
                  }}
                >
                  + Añadir residencia
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="p-2">Ciudad</th>
                      <th className="p-2">País</th>
                      <th className="p-2">Fecha desde</th>
                      <th className="p-2">Fecha hasta</th>
                      <th className="p-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {residenceRecords.map((record, index) => (
                      <tr
                        key={`${index}-${record.date_from}`}
                        className="border-t border-border/50"
                      >
                        <td className="p-2">
                          <Input
                            value={record.city}
                            list="profile-city-options"
                            onChange={(event) =>
                              setResidenceRecords((records) =>
                                records.map((item, i) =>
                                  i === index ? { ...item, city: event.target.value } : item,
                                ),
                              )
                            }
                            placeholder={index === 0 ? "Ciudad de nacimiento" : "Ciudad"}
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            value={record.country}
                            onChange={(event) =>
                              setResidenceRecords((records) =>
                                records.map((item, i) =>
                                  i === index ? { ...item, country: event.target.value } : item,
                                ),
                              )
                            }
                            placeholder="País"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="date"
                            value={record.date_from}
                            disabled={index > 0}
                            onChange={(event) =>
                              setResidenceRecords((records) =>
                                records.map((item, i) =>
                                  i === index ? { ...item, date_from: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="date"
                            value={record.date_to ?? ""}
                            onChange={(event) =>
                              setResidenceRecords((records) =>
                                records.map((item, i) =>
                                  i === index ? { ...item, date_to: event.target.value } : item,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="p-2 text-right">
                          {index > 0 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setResidenceRecords((records) =>
                                  records.filter((_, i) => i !== index),
                                )
                              }
                            >
                              Eliminar
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="space-y-3 rounded-xl border border-border/70 bg-secondary/20 p-4">
              <div>
                <h2 className="font-display text-lg font-semibold">Datos de desplazamiento</h2>
                <p className="text-xs text-muted-foreground">
                  El total se actualiza con el promedio desde la última actualización.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="p-2">Registro</th>
                      <th className="p-2">Total</th>
                      <th className="p-2">
                        Km hasta la última actualización
                        <br />
                        <span className="font-normal normal-case">{lastTransportUpdateLabel}</span>
                      </th>
                      <th className="p-2">Km promedio</th>
                      <th className="p-2">Tipo de promedio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transportRecords.map((record, index) => {
                      const field = KM_FIELDS.find((item) => item.key === record.key);
                      return (
                        <tr key={record.key} className="border-t border-border/50">
                          <td className="p-2 font-medium">{field?.label ?? record.key}</td>
                          <td className="p-2 tabular-nums">
                            {Math.round(record.total_km).toLocaleString("es-ES")} km
                          </td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              inputMode="numeric"
                              value={record.km_until_update}
                              onChange={(event) =>
                                setTransportRecords((records) =>
                                  records.map((item, i) =>
                                    i === index
                                      ? {
                                          ...item,
                                          km_until_update: Math.trunc(
                                            Number(event.target.value) || 0,
                                          ),
                                          total_km: Math.trunc(Number(event.target.value) || 0),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min="0"
                              step="0.1"
                              value={record.average_km}
                              onChange={(event) =>
                                setTransportRecords((records) =>
                                  records.map((item, i) =>
                                    i === index
                                      ? { ...item, average_km: Number(event.target.value) || 0 }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="p-2">
                            <select
                              value={record.average_period}
                              onChange={(event) =>
                                setTransportRecords((records) =>
                                  records.map((item, i) =>
                                    i === index
                                      ? {
                                          ...item,
                                          average_period: event.target
                                            .value as TransportRecord["average_period"],
                                        }
                                      : item,
                                  ),
                                )
                              }
                              className="w-full rounded-md border border-input bg-background px-3 py-2"
                            >
                              <option value="daily">Diario</option>
                              <option value="weekly">Semanal</option>
                              <option value="monthly">Mensual</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            <div className="hidden">
              <p className="mb-2 text-sm font-medium">Kilómetros recorridos</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {KM_FIELDS.map((f) => (
                  <div key={f.field}>
                    <Label htmlFor={f.field}>{f.label}</Label>
                    <Input
                      id={f.field}
                      type="number"
                      min="0"
                      step="1"
                      value={form[f.field]}
                      onChange={set(f.field)}
                    />
                  </div>
                ))}
              </div>
            </div>
            <Button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="w-full shadow-warm"
            >
              {saving ? "Guardando…" : "Guardar cambios"}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}

function CityField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const { data: cities } = useQuery({
    queryKey: ["profile-city-options"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return [];
      return (
        (await supabase.from("cities").select("name,country").eq("user_id", user.id).order("name"))
          .data ?? []
      );
    },
  });
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        list={`${id}-options`}
        value={value}
        onChange={onChange}
        maxLength={120}
        placeholder="Elige o escribe una ciudad"
      />
      <datalist id={`${id}-options`}>
        {(cities ?? []).map((c: any) => (
          <option key={`${c.name}-${c.country}`} value={c.name}>
            {c.country ?? ""}
          </option>
        ))}
      </datalist>
    </div>
  );
}

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: any;
  children: React.ReactNode;
}) {
  return (
    <section className="w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
        <Icon className="h-4 w-4 text-primary" /> {title}
      </h2>
      {children}
    </section>
  );
}

function ProfileCounters() {
  const [active, setActive] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ["profile-header-counters"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return { trips: 0, cities: 0, countries: 0, places: 0, photos: 0, instagram: 0 };
      const [trips, cities, places, photos, instagram] = await Promise.all([
        supabase.from("trips").select("id,countries", { count: "exact" }).eq("user_id", user.id),
        supabase.from("cities").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase
          .from("places")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("relevance", "imprescindible")
          .eq("rating", 5),
        supabase.from("photos").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase
          .from("instagram_embeds")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),
      ]);
      const countries = new Set<string>();
      (trips.data ?? []).forEach((trip: any) =>
        (trip.countries ?? []).forEach((country: string) => {
          if (country?.trim()) countries.add(country.trim().toLocaleLowerCase());
        }),
      );
      return {
        trips: trips.count ?? 0,
        cities: cities.count ?? 0,
        places: places.count ?? 0,
        countries: countries.size,
        photos: photos.count ?? 0,
        instagram: instagram.count ?? 0,
      };
    },
  });

  const counters = [
    { id: "countries", label: "Países", value: data?.countries ?? 0, icon: Globe2 },
    { id: "trips", label: "Viajes", value: data?.trips ?? 0, icon: Plane },
    { id: "cities", label: "Ciudades", value: data?.cities ?? 0, icon: MapPin },
    { id: "places", label: "Lugares imprescindibles", value: data?.places ?? 0, icon: Landmark },
    { id: "photos", label: "Fotografías", value: data?.photos ?? 0, icon: Camera },
    { id: "instagram", label: "Instagram", value: data?.instagram ?? 0, icon: Instagram },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Resumen de viajes">
      {counters.map(({ id, label, value, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={`${label}: ${value}`}
          aria-expanded={active === id}
          onClick={() => setActive((current) => (current === id ? null : id))}
          className="group inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <Icon className="h-4 w-4 text-primary" />
          <span className="tabular-nums font-semibold text-foreground">{value}</span>
          <span className={`${active === id ? "inline" : "hidden sm:group-hover:inline"} text-xs`}>
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}

const COUNTRY_CODES: Record<string, string> = {
  españa: "ES",
  espana: "ES",
  portugal: "PT",
  francia: "FR",
  italia: "IT",
  alemania: "DE",
  "reino unido": "GB",
  inglaterra: "GB",
  irlanda: "IE",
  bélgica: "BE",
  belgica: "BE",
  "países bajos": "NL",
  "paises bajos": "NL",
  holanda: "NL",
  suiza: "CH",
  austria: "AT",
  grecia: "GR",
  turquía: "TR",
  turquia: "TR",
  marruecos: "MA",
  egipto: "EG",
  "estados unidos": "US",
  canadá: "CA",
  canada: "CA",
  méxico: "MX",
  mexico: "MX",
  brasil: "BR",
  argentina: "AR",
  chile: "CL",
  perú: "PE",
  peru: "PE",
  colombia: "CO",
  japón: "JP",
  japon: "JP",
  china: "CN",
  india: "IN",
  australia: "AU",
  tailandia: "TH",
  indonesia: "ID",
  vietnam: "VN",
  corea: "KR",
};

function countryFlag(country?: string | null) {
  const normalized = (country ?? "").trim().toLocaleLowerCase();
  const code = COUNTRY_CODES[normalized];
  if (!code) return "🌍";
  return String.fromCodePoint(...code.split("").map((c) => 127397 + c.charCodeAt(0)));
}

function EmptyLine({ text = "Sin datos todavía." }) {
  return <p className="text-sm text-muted-foreground">{text}</p>;
}

type SketchProps = {
  className?: string;
  strokeWidth?: number;
  "aria-hidden"?: boolean | "true" | "false";
};

function HoursFigure({ className, strokeWidth = 2, ...props }: SketchProps) {
  return (
    <svg
      viewBox="0 0 70 80"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      <circle cx="38" cy="11" r="8" />
      <path d="M37 19v27M37 27 25 36l-9-5M37 27l9 8M37 46v25M37 71H24M37 46l10 25" />
      <circle cx="15" cy="31" r="5" />
      <path d="M15 31l2-3M15 31h-3" />
    </svg>
  );
}

function Stopwatch({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <g
      className={className}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <circle cx="16" cy="61" r="12" />
      <path d="M16 49v-4M13 45h6M16 61l3-5M10 51l-2-2M22 51l2-2" />
    </g>
  );
}

function WalkingFigure({ className, strokeWidth = 2, ...props }: SketchProps) {
  return (
    <svg
      viewBox="0 0 92 80"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      <Stopwatch />
      <circle cx="61" cy="18" r="7" />
      <path d="M61 25v22M61 31 48 42l-8-1M61 31l12 10M61 47 49 61l-9 10M61 47l12 14 10 1" />
    </svg>
  );
}

function RunningFigure({ className, strokeWidth = 2, ...props }: SketchProps) {
  return (
    <svg
      viewBox="0 0 125 80"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      <Stopwatch />
      <path d="M38 26h9M35 35h14M38 44h9" opacity=".5" />
      <g transform="translate(24 0)">
        <circle cx="61" cy="18" r="7" />
        <path d="M61 25v22M61 31 48 42l-8-1M61 31l12 10M61 47 49 61l-9 10M61 47l12 14 10 1" />
      </g>
    </svg>
  );
}

export type ProfileDashboardData = {
  cities: any[];
  trips: any[];
  favs: any[];
  places: any[];
  rests: any[];
  hotels: any[];
  placeCities: any[];
  livedDays?: number;
  visitingDays?: number;
  userCount?: number;
};

export function ProfileDashboard({
  profile,
  kms,
  publicMode = false,
  publicData,
}: {
  profile: ProfileLite | null;
  kms: Array<{ key: string; km: number }>;
  publicMode?: boolean;
  publicData?: ProfileDashboardData;
}) {
  const lived = publicMode ? Math.max(0, Number(publicData?.livedDays ?? 0)) : daysLived(profile);
  const [now, setNow] = useState(() => Date.now());
  const [selectedSite, setSelectedSite] = useState<{
    id: string;
    type: "place" | "restaurant" | "hotel";
  } | null>(null);
  useEffect(() => {
    if (!profile?.birth_date) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [profile?.birth_date]);
  const livedMilliseconds = publicMode
    ? (lived ?? 0) * 86_400_000
    : profile?.birth_date
      ? Math.max(0, now - new Date(profile.birth_date).getTime())
      : 0;
  const livedHours = Math.floor(livedMilliseconds / 3_600_000);
  const livedMinutes = Math.floor((livedMilliseconds % 3_600_000) / 60_000);
  const livedSeconds = Math.floor((livedMilliseconds % 60_000) / 1_000);

  const { data: privateData } = useQuery<ProfileDashboardData>({
    queryKey: ["profile-dashboard"],
    enabled: !publicMode,
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user)
        return {
          cities: [],
          trips: [],
          favs: [],
          places: [],
          rests: [],
          hotels: [],
          placeCities: [],
        };
      const [cities, trips, favs, places, rests, hotels] = await Promise.all([
        supabase.from("cities").select("id,name,country,dias,relevance").eq("user_id", user.id),
        supabase
          .from("trips")
          .select("id,name,countries,veces_visitado,km_avion,relevance")
          .eq("user_id", user.id),
        supabase.from("user_favorites").select("target_type,target_id").eq("user_id", user.id),
        fetchAllProfilePlaces(user.id),
        supabase.from("restaurants").select("id,name,city_id,relevance").eq("user_id", user.id),
        supabase.from("hotels").select("id,name,city_id,relevance").eq("user_id", user.id),
      ]);
      const placeCityIds = [
        ...new Set(
          [
            ...(places ?? []).map((place: any) => place.city_id),
            ...(rests.data ?? []).map((restaurant: any) => restaurant.city_id),
            ...(hotels.data ?? []).map((hotel: any) => hotel.city_id),
          ].filter(Boolean),
        ),
      ];
      const { data: placeCities } = placeCityIds.length
        ? await supabase.from("cities").select("id,name,country").in("id", placeCityIds)
        : { data: [] };
      return {
        cities: (cities.data ?? []) as any[],
        trips: (trips.data ?? []) as any[],
        favs: (favs.data ?? []) as any[],
        places: (places ?? []) as any[],
        rests: (rests.data ?? []) as any[],
        hotels: (hotels.data ?? []) as any[],
        placeCities: (placeCities ?? []) as any[],
      };
    },
  });
  const data = publicMode ? publicData : privateData;
  const visitingDays = publicMode
    ? Math.max(0, Number(publicData?.visitingDays ?? 0) || 0)
    : (() => {
        const cities = (data?.cities ?? []) as any[];
        const daysByCity = cityDaysMap(
          cities.map((city) => ({
            id: city.id,
            name: city.name,
            country: city.country,
            dias: city.dias,
          })),
          profile,
        );
        const residenceCity = profile?.residence_city || profile?.birth_city;
        const residenceCountry = profile?.residence_country;
        const total = cities.reduce((sum, city) => sum + (daysByCity.get(city.id) ?? 0), 0);
        const residence = cities.reduce((sum, city) => {
          const sameCity = residenceCity && norm(city.name) === norm(residenceCity);
          const sameCountry = !residenceCountry || norm(city.country) === norm(residenceCountry);
          return sameCity && sameCountry ? sum + (daysByCity.get(city.id) ?? 0) : sum;
        }, 0);
        return Math.max(0, total - residence);
      })();

  const favSet = useMemo(
    () => new Set((data?.favs ?? []).map((f: any) => `${f.target_type}:${f.target_id}`)),
    [data],
  );
  const isTop = (type: string, r: any) =>
    publicMode
      ? r.relevance === "imprescindible" &&
        (["place", "restaurant", "hotel"].includes(type) ? Number(r.rating ?? 0) === 5 : true)
      : favSet.has(`${type}:${r.id}`) || r.relevance === "imprescindible";

  const cityRanking = useMemo(() => {
    const cities = (data?.cities ?? []) as any[];
    if (publicMode) {
      const grouped = new Map<string, any>();
      for (const city of cities) {
        const key = `${String(city.name ?? "")
          .trim()
          .toLocaleLowerCase()}|${String(city.country ?? "")
          .trim()
          .toLocaleLowerCase()}`;
        const current = grouped.get(key);
        if (current) current.days += Math.max(0, Number(city.dias ?? 0) || 0);
        else grouped.set(key, { ...city, days: Math.max(0, Number(city.dias ?? 0) || 0) });
      }
      return [...grouped.values()]
        .filter((city) => city.days > 0)
        .sort((a, b) => b.days - a.days)
        .slice(0, 5);
    }
    const m = cityDaysMap(
      cities.map((c) => ({ id: c.id, name: c.name, country: c.country, dias: c.dias })),
      profile,
    );
    return cities
      .map((c) => ({ ...c, days: m.get(c.id) ?? 0 }))
      .filter((c) => c.days > 0)
      .sort((a, b) => b.days - a.days)
      .slice(0, 5);
  }, [data, profile]);

  const countryRanking = useMemo(() => {
    const m = countryDaysMap(
      (data?.cities ?? []).map((c: any) => ({ name: c.name, country: c.country, dias: c.dias })),
      profile,
    );
    return [...m.entries()]
      .map(([country, days]) => ({ country, days }))
      .filter((r) => r.days > 0)
      .sort((a, b) => b.days - a.days)
      .slice(0, 5);
  }, [data, profile]);

  const mostTravelled = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of (data?.trips ?? []) as any[]) {
      for (const c of t.countries ?? []) {
        if (!c) continue;
        m.set(c, (m.get(c) ?? 0) + (Number(t.veces_visitado ?? 0) || 1));
      }
    }
    return [...m.entries()]
      .map(([country, times]) => ({ country, times }))
      .sort((a, b) => b.times - a.times)
      .slice(0, 5);
  }, [data]);

  const transports = useMemo(() => {
    const kmAvion = (data?.trips ?? []).reduce(
      (s: number, t: any) => s + (Number(t.km_avion ?? 0) || 0),
      0,
    );
    const rows = [{ key: "avion", km: kmAvion }, ...kms];
    return rows.filter((r) => r.km > 0).sort((a, b) => b.km - a.km);
  }, [data, kms]);
  const totalKm = transports.reduce((sum, transport) => sum + transport.km, 0);
  const worldRounds = totalKm / 40000;
  const walkingKm = kms.find((transport) => transport.key === "andando")?.km ?? 0;
  const walkingWorldRounds = walkingKm / 40000;
  const movementDays = useMemo(() => {
    const walkingKeys = new Set(["andando", "bicicleta"]);
    const walkingKm = transports
      .filter((transport) => walkingKeys.has(transport.key))
      .reduce((result, transport) => result + transport.km, 0);
    const travellingKm = transports
      .filter((transport) => !walkingKeys.has(transport.key))
      .reduce((result, transport) => result + transport.km, 0);
    const hours = transports.reduce(
      (result, transport) => result + hoursFor(transport.key, transport.km),
      0,
    );
    const walkingHours = transports
      .filter((transport) => walkingKeys.has(transport.key))
      .reduce((result, transport) => result + hoursFor(transport.key, transport.km), 0);
    return {
      travelling: Math.max(0, hours - walkingHours) / 24,
      walking: walkingHours / 24,
      travellingKm,
      walkingKm,
    };
  }, [transports]);

  const cityById = useMemo(
    () => new Map(((data?.cities ?? []) as any[]).map((c) => [c.id, c])),
    [data],
  );
  const cityKey = (name: unknown, country: unknown) =>
    `${String(name ?? "")
      .trim()
      .toLocaleLowerCase()}|${String(country ?? "")
      .trim()
      .toLocaleLowerCase()}`;
  const favoritePlaceByCity = useMemo(() => {
    const result = new Map<string, any>();
    const placeCitiesById = new Map(
      ((data?.placeCities ?? []) as any[]).map((city) => [city.id, city]),
    );
    const currentCityIdsByKey = new Map<string, string[]>();
    for (const city of (data?.cities ?? []) as any[]) {
      const key = cityKey(city.name, city.country);
      currentCityIdsByKey.set(key, [...(currentCityIdsByKey.get(key) ?? []), city.id]);
    }
    for (const place of (data?.places ?? []) as any[]) {
      if (
        place.relevance !== "imprescindible" ||
        (publicMode && Number(place.rating ?? 0) !== 5) ||
        !place.city_id
      )
        continue;
      const relatedCity = placeCitiesById.get(place.city_id);
      const targetCityIds = new Set<string>([place.city_id]);
      if (relatedCity) {
        for (const id of currentCityIdsByKey.get(cityKey(relatedCity.name, relatedCity.country)) ??
          [])
          targetCityIds.add(id);
      }
      for (const cityId of targetCityIds) {
        const current = result.get(cityId);
        if (!current || Number(place.rating ?? 0) > Number(current.rating ?? 0))
          result.set(cityId, place);
      }
    }
    return result;
  }, [data]);
  const topTrips = ((data?.trips ?? []) as any[])
    .filter((t) => isTop("trip", t))
    .sort(
      (a, b) =>
        String(a.countries?.[0] ?? "").localeCompare(String(b.countries?.[0] ?? ""), "es") ||
        String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
    );
  const topCities = ((data?.cities ?? []) as any[])
    .filter((c) => isTop("city", c))
    .sort(
      (a, b) =>
        String(a.country ?? "").localeCompare(String(b.country ?? ""), "es") ||
        String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
    );
  const topPlacesAll = ((data?.places ?? []) as any[]).filter(
    (p) => p.relevance === "imprescindible" && Number(p.rating ?? 0) === 5,
  );
  const topRestsAll = ((data?.rests ?? []) as any[]).filter((p) => isTop("restaurant", p));
  const topPlaces = topPlacesAll;
  const topRests = publicMode ? topRestsAll : topRestsAll.slice(0, 5);
  const topHotels = ((data?.hotels ?? []) as any[]).filter((p) => isTop("hotel", p));
  const cityPath = publicMode ? "/explore/cities/$id" : "/cities/$id";
  const tripPath = publicMode ? "/explore/trips/$id" : "/trips/$id";

  const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 0 });

  return (
    <div className="w-full min-w-0 space-y-4">
      <Card
        title={
          publicMode
            ? `Tiempo vivido por nuestros ${Number(publicData?.userCount ?? 0).toLocaleString("es-ES")} viajeros`
            : "Tiempo vivido"
        }
        icon={Hourglass}
      >
        {lived == null ? (
          <EmptyLine text="Registra tu fecha de nacimiento para ver este indicador." />
        ) : (
          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            {[
              {
                icon: Clock,
                drawing: HoursFigure,
                label: "Horas",
                value: fmt(livedHours),
                live: !publicMode,
              },
              { icon: CalendarDays, drawing: WalkingFigure, label: "Días", value: fmt(lived) },
              {
                icon: Hourglass,
                drawing: RunningFigure,
                label: "Años",
                value: (lived / 365.25).toFixed(1),
              },
            ].map((s) => (
              <div
                key={s.label}
                className="relative min-w-0 overflow-hidden rounded-xl border border-border/60 bg-secondary/40 p-3 sm:p-4"
              >
                <s.icon className="h-5 w-5 text-primary" />
                <p className="mt-2 break-words font-display text-xl font-bold tabular-nums sm:text-2xl">
                  {s.value}
                  {(s as { live?: boolean }).live && (
                    <span className="ml-2 text-base font-medium text-muted-foreground">
                      {String(livedMinutes).padStart(2, "0")}:
                      {String(livedSeconds).padStart(2, "0")}
                    </span>
                  )}
                </p>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{s.label}</p>
                <s.drawing
                  className={`pointer-events-none absolute bottom-2 right-3 h-14 w-14 text-primary/40 sm:h-16 sm:w-16 ${s.label === "A�os" ? "rotate-12 animate-pulse" : ""}`}
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Días en movimiento" icon={Plane}>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-secondary/40 p-4">
            <Landmark className="h-9 w-9 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display text-2xl font-bold tabular-nums">
                {fmt(visitingDays)}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  ({(visitingDays / 365.25).toLocaleString("es-ES", { maximumFractionDigits: 2 })}{" "}
                  años)
                </span>
              </p>
              <p className="text-sm text-muted-foreground">días visitando</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-secondary/40 p-4">
            <Bus className="h-9 w-9 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display text-2xl font-bold tabular-nums">
                {movementDays.travelling.toLocaleString("es-ES", { maximumFractionDigits: 1 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (
                  {(movementDays.travelling / 365.25).toLocaleString("es-ES", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  años)
                </span>
              </p>
              <p className="text-sm text-muted-foreground">días a bordo</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {fmt(movementDays.travellingKm)} km
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-secondary/40 p-4">
            <PersonStanding className="h-9 w-9 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display text-2xl font-bold tabular-nums">
                {movementDays.walking.toLocaleString("es-ES", { maximumFractionDigits: 1 })}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (
                  {(movementDays.walking / 365.25).toLocaleString("es-ES", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  años)
                </span>
              </p>
              <p className="text-sm text-muted-foreground">días paseando</p>
              <p className="mt-1 text-xs text-muted-foreground">{fmt(movementDays.walkingKm)} km</p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-2">
        <Card
          title={publicMode ? "Top 5 ciudades visitadas (años/días)" : "Top 5 ciudades vividas"}
          icon={MapPin}
        >
          {cityRanking.length ? (
            <ul className="space-y-1.5 text-sm">
              {cityRanking.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <Link
                    to={cityPath as any}
                    params={{ id: c.id } as any}
                    search={{ tab: undefined } as any}
                    className="flex min-w-0 items-center gap-1.5 truncate font-medium hover:text-primary"
                  >
                    <span aria-hidden="true">{countryFlag(c.country)}</span>
                    <span className="truncate">{c.name}</span>
                  </Link>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {(c.days / 365.25).toFixed(1)} años · {fmt(c.days)} días
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine />
          )}
        </Card>

        <Card
          title={publicMode ? "Top 5 países visitados (años/días)" : "Top 5 países vividos"}
          icon={Globe2}
        >
          {countryRanking.length ? (
            <ul className="space-y-1.5 text-sm">
              {countryRanking.map((c) => (
                <li key={c.country} className="flex items-center justify-between gap-3">
                  <CountryStatLink
                    country={c.country}
                    publicMode={publicMode}
                    search={{ tab: "cities" }}
                  >
                    <span aria-hidden="true">{countryFlag(c.country)}</span>
                    <span className="truncate">{c.country}</span>
                  </CountryStatLink>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {(c.days / 365.25).toFixed(1)} años · {fmt(c.days)} días
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine />
          )}
        </Card>

        <Card title="Países más visitados" icon={Plane}>
          {mostTravelled.length ? (
            <ul className="space-y-1.5 text-sm">
              {mostTravelled.map((c) => (
                <li key={c.country} className="flex items-center justify-between gap-3">
                  <CountryStatLink
                    country={c.country}
                    publicMode={publicMode}
                    search={{ tab: "trips" }}
                  >
                    <span aria-hidden="true">{countryFlag(c.country)}</span>
                    <span className="truncate">{c.country}</span>
                  </CountryStatLink>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {c.times} veces
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine />
          )}
        </Card>

        <Card title="Vueltas al mundo" icon={Globe2}>
          <div className="flex flex-wrap items-center gap-5">
            <div className="relative flex h-24 w-28 shrink-0 items-center justify-center">
              <span
                className="absolute h-20 w-28 rounded-[50%] border-2 border-dashed border-primary/45"
                style={{ transform: "rotate(-18deg)" }}
              />
              <Globe2 className="h-16 w-16 text-primary/75" strokeWidth={1.35} />
              <Plane className="absolute right-0 top-1/2 h-7 w-7 -translate-y-1/2 rotate-12 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-3xl font-bold tabular-nums">
                {worldRounds.toLocaleString("es-ES", { maximumFractionDigits: 2 })}
              </p>
              <p className="text-sm text-muted-foreground">vueltas al mundo</p>
              <p className="mt-1 text-xs text-muted-foreground">{fmt(totalKm)} km recorridos</p>
            </div>
            <div className="flex items-center gap-3 border-l border-border/60 pl-5">
              <Footprints className="h-10 w-10 shrink-0 text-primary/80" />
              <div className="min-w-0">
                <p className="font-display text-2xl font-bold tabular-nums">
                  {walkingWorldRounds.toLocaleString("es-ES", { maximumFractionDigits: 2 })}
                </p>
                <p className="text-sm text-muted-foreground">vueltas andando</p>
                <p className="mt-1 text-xs text-muted-foreground">{fmt(walkingKm)} km andando</p>
              </div>
            </div>
          </div>
        </Card>

        <Card title="Medios de transporte" icon={Plane}>
          {transports.length ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="py-1">Medio</th>
                  <th className="py-1 text-right">Km</th>
                  <th className="py-1 text-right">Horas</th>
                </tr>
              </thead>
              <tbody>
                {transports.map((t) => (
                  <tr key={t.key} className="border-t border-border/50">
                    <td className="py-1.5">
                      {TRANSPORT_ICON[t.key]} {TRANSPORT_LABEL[t.key]}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{fmt(t.km)}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {hoursFor(t.key, t.km).toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyLine text="Aún no hay kilómetros registrados." />
          )}
        </Card>

        <Card title="Viajes favoritos e imprescindibles" icon={Star}>
          {topTrips.length ? (
            <ul className="space-y-1.5 text-sm">
              {topTrips.map((t) => (
                <li key={t.id}>
                  <Link
                    to={tripPath as any}
                    params={{ id: t.id } as any}
                    className="flex min-w-0 items-center gap-1.5 truncate hover:text-primary"
                  >
                    <span aria-hidden="true">{countryFlag(t.countries?.[0])}</span>
                    <span className="truncate">{t.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine />
          )}
        </Card>

        <Card title="Ciudades favoritas e imprescindibles" icon={Star}>
          {topCities.length ? (
            <ul className="space-y-1.5 text-sm">
              {topCities.map((c) => (
                <li key={c.id}>
                  <Link
                    to={cityPath as any}
                    params={{ id: c.id } as any}
                    search={{ tab: undefined } as any}
                    className="flex min-w-0 items-center gap-1.5 truncate hover:text-primary"
                  >
                    <span aria-hidden="true">{countryFlag(c.country)}</span>
                    <span className="truncate">{c.name}</span>
                    {favoritePlaceByCity.get(c.id)?.name && (
                      <span className="truncate text-muted-foreground">
                        - {favoritePlaceByCity.get(c.id).name}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyLine />
          )}
        </Card>

        <Card title="Lugares favoritos" icon={Landmark}>
          <SiteList
            rows={topPlaces}
            cityById={cityById}
            publicMode={publicMode}
            onOpenSite={(id) => setSelectedSite({ id, type: "place" })}
          />
        </Card>

        <Card title="Restaurantes favoritos" icon={UtensilsCrossed}>
          <SiteList
            rows={topRests}
            cityById={cityById}
            publicMode={publicMode}
            onOpenSite={(id) => setSelectedSite({ id, type: "restaurant" })}
          />
        </Card>

        <Card title="Hoteles favoritos" icon={BedDouble}>
          <SiteList
            rows={topHotels}
            cityById={cityById}
            publicMode={publicMode}
            onOpenSite={(id) => setSelectedSite({ id, type: "hotel" })}
          />
        </Card>
      </div>
      {selectedSite && (
        <EssentialPlacesPage
          publicMode={publicMode}
          initialPlaceId={selectedSite.id}
          initialSiteType={selectedSite.type}
          onInitialClose={() => setSelectedSite(null)}
        />
      )}
    </div>
  );
}

function SiteList({
  rows,
  cityById,
  publicMode = false,
  onOpenSite,
}: {
  rows: any[];
  cityById: Map<string, any>;
  publicMode?: boolean;
  onOpenSite: (id: string) => void;
}) {
  if (!rows.length) return <EmptyLine />;
  const orderedRows = [...rows].sort((a, b) => {
    const cityA = a.city_id ? cityById.get(a.city_id) : null;
    const cityB = b.city_id ? cityById.get(b.city_id) : null;
    return (
      String(cityA?.country ?? a.country ?? "").localeCompare(
        String(cityB?.country ?? b.country ?? ""),
        "es",
      ) ||
      String(cityA?.name ?? "").localeCompare(String(cityB?.name ?? ""), "es") ||
      String(a.name ?? "").localeCompare(String(b.name ?? ""), "es")
    );
  });
  return (
    <ul className="space-y-1.5 text-sm">
      {orderedRows.map((r) => {
        const city = r.city_id ? cityById.get(r.city_id) : null;
        return (
          <li key={r.id} className="flex items-center justify-between gap-3">
            {r.city_id ? (
              <button
                type="button"
                onClick={() => onOpenSite(r.id)}
                className="flex min-w-0 items-center gap-1.5 truncate font-medium hover:text-primary"
              >
                <span aria-hidden="true">{countryFlag(city?.country)}</span>
                <span className="truncate">{r.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenSite(r.id)}
                className="flex min-w-0 items-center gap-1.5 truncate font-medium hover:text-primary"
              >
                <span aria-hidden="true">{countryFlag(r.country)}</span>
                <span className="truncate">{r.name}</span>
              </button>
            )}
            <span className="shrink-0 text-xs text-muted-foreground">{city?.name ?? ""}</span>
          </li>
        );
      })}
    </ul>
  );
}

function CountryStatLink({
  country,
  publicMode,
  search,
  children,
}: {
  country: string;
  publicMode: boolean;
  search: Record<string, unknown>;
  children: React.ReactNode;
}) {
  if (publicMode)
    return (
      <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">{children}</span>
    );
  return (
    <Link
      to="/countries/$country"
      params={{ country }}
      search={search as any}
      className="flex min-w-0 items-center gap-1.5 truncate font-medium hover:text-primary"
    >
      {children}
    </Link>
  );
}
