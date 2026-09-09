import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { Cpu, Link2, MessageSquareText, Sparkles } from "lucide-react";
import { AIManagerProvider } from "@/lib/ai-manager/store";
import { ConnectionsPanel } from "@/components/ai-manager/ConnectionsPanel";
import { QueryEnginePanel } from "@/components/ai-manager/QueryEnginePanel";
import { PromptsPanel } from "@/components/ai-manager/PromptsPanel";

export const Route = createFileRoute("/_authenticated/ai-hub")({
  head: () => ({
    meta: [
      { title: "AI Hub · Atlas" },
      { name: "description", content: "Gestor central de conexiones, consultas y prompts de IA para tu app de viajes." },
    ],
  }),
  beforeLoad: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/" });
  },
  component: AiHubPage,
});

type Tab = "connections" | "engine" | "prompts";
const TABS: { id: Tab; label: string; icon: typeof Link2 }[] = [
  { id: "connections", label: "Conexiones", icon: Link2 },
  { id: "engine", label: "Motor / Pruebas", icon: Cpu },
  { id: "prompts", label: "Prompts", icon: MessageSquareText },
];

function AiHubPage() {
  const [tab, setTab] = useState<Tab>("connections");
  return (
    <AIManagerProvider>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="grid size-10 place-items-center rounded-xl text-primary-foreground"
              style={{ background: "var(--gradient-primary)" }}
            >
              <Sparkles className="size-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Módulo</p>
              <h1 className="font-display text-3xl font-bold leading-tight">AI Connector Hub</h1>
              <p className="text-sm text-muted-foreground">Conecta plataformas de IA, gestiona prompts y prueba consultas.</p>
            </div>
          </div>
          <div className="inline-flex rounded-xl bg-muted p-1">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  tab === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
        {tab === "connections" && <ConnectionsPanel />}
        {tab === "engine" && <QueryEnginePanel />}
        {tab === "prompts" && <PromptsPanel />}
      </div>
    </AIManagerProvider>
  );
}
