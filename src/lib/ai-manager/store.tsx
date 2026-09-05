import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";

export type AIProviderId = "chatgpt" | "claude" | "gemini" | "copilot" | "firecrawl";
export type ConnectionStatus = "active" | "pending" | "disconnected";

export interface AIProvider {
  id: AIProviderId;
  name: string;
  tagline: string;
  accent: string;
  kind?: "llm" | "search";
}

export const AI_PROVIDERS: AIProvider[] = [
  { id: "chatgpt", name: "ChatGPT", tagline: "OpenAI · GPT-4o", accent: "oklch(0.72 0.15 155)", kind: "llm" },
  { id: "claude", name: "Claude", tagline: "Anthropic · Sonnet", accent: "oklch(0.7 0.17 50)", kind: "llm" },
  { id: "gemini", name: "Gemini", tagline: "Google · 1.5 Pro", accent: "oklch(0.65 0.18 250)", kind: "llm" },
  { id: "copilot", name: "Copilot", tagline: "Microsoft · GPT-4", accent: "oklch(0.7 0.15 200)", kind: "llm" },
  { id: "firecrawl", name: "Firecrawl", tagline: "Búsqueda y scraping web en vivo", accent: "oklch(0.7 0.2 35)", kind: "search" },
];

export const PROVIDER_MODEL: Record<AIProviderId, string | null> = {
  chatgpt: "openai/gpt-5-mini",
  claude: "anthropic/claude-sonnet-4-5",
  gemini: "google/gemini-3-flash-preview",
  copilot: "openai/gpt-5",
  firecrawl: null,
};

/** Máximo de API keys por plataforma. */
export const PROVIDER_MAX_KEYS = 10;
/** Alias legacy (compat). */
export const FIRECRAWL_MAX_KEYS = PROVIDER_MAX_KEYS;

export interface ProviderKey {
  account: string;
  tokenMask: string;
}
/** Alias legacy. */
export type FirecrawlKey = ProviderKey;

export interface Connection {
  providerId: AIProviderId;
  status: ConnectionStatus;
  account: string;
  tokenMask: string;
  connectedAt: string;
  /** Lista de keys configuradas para este proveedor (hasta 10). */
  keys: ProviderKey[];
  /** Alias retrocompatible (mismo array que `keys`). */
  firecrawlKeys?: ProviderKey[];
}

export type RotationEvent = {
  kind: "key-rotate" | "provider-rotate";
  fromProvider: AIProviderId;
  toProvider: AIProviderId;
  fromKeyIndex?: number;
  toKeyIndex?: number;
  reason: string;
};

export interface QueryRecord {
  id: string;
  module: string;
  providerId: AIProviderId;
  prompt: string;
  response: string;
  status: "success" | "error" | "pending" | "cancelled";
  durationMs: number;
  createdAt: string;
  rotations?: RotationEvent[];
  providerUsed?: AIProviderId;
  keyUsedIndex?: number;
}

export interface PromptTemplate {
  id: string;
  title: string;
  module: string;
  body: string;
  updatedAt: string;
}

interface RunModuleInput {
  module: string;
  input: string;
  fallbackPrompt?: string;
  external?: boolean;
  providerId?: AIProviderId;
  params?: Record<string, string>;
  onRotation?: (ev: RotationEvent) => void;
  signal?: AbortSignal;
}

interface RunModuleResult extends QueryRecord {
  registered: boolean;
  promptId: string;
}

interface Ctx {
  connections: Connection[];
  activeProvider: AIProviderId | null;
  history: QueryRecord[];
  prompts: PromptTemplate[];
  loading: boolean;
  connect: (providerId: AIProviderId, account: string, token: string) => Promise<void>;
  addProviderKey: (providerId: AIProviderId, account: string, token: string) => Promise<void>;
  removeProviderKey: (providerId: AIProviderId, account: string) => Promise<void>;
  /** Aliases legacy. */
  addFirecrawlKey: (account: string, token: string) => Promise<void>;
  removeFirecrawlKey: (account: string) => Promise<void>;
  disconnect: (providerId: AIProviderId) => Promise<void>;
  setActiveProvider: (id: AIProviderId | null) => void;
  runQuery: (input: {
    module: string;
    prompt: string;
    providerId?: AIProviderId;
    onRotation?: (ev: RotationEvent) => void;
    signal?: AbortSignal;
  }) => Promise<QueryRecord>;
  cancelQuery: (id: string) => void;
  runModule: (input: RunModuleInput) => Promise<RunModuleResult>;
  upsertPrompt: (p: Omit<PromptTemplate, "id" | "updatedAt"> & { id?: string }) => Promise<PromptTemplate>;
  deletePrompt: (id: string) => Promise<void>;
  getPromptByModule: (module: string) => PromptTemplate | undefined;
}

const HISTORY_KEY = "ai-manager-history-v1";
const ACTIVE_KEY = "ai-manager-active-v1";

const AIContext = createContext<Ctx | null>(null);

function mask(token: string) {
  return token.length > 6 ? `${token.slice(0, 3)}••••${token.slice(-4)}` : "••••••";
}

/** Parsea `api_key` como JSON array o string plano (compat). */
function parseKeysPayload(apiKey: string): Array<{ account: string; token: string }> {
  try {
    const parsed = JSON.parse(apiKey);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x) => x && typeof x.token === "string" && x.token.trim())
        .map((x) => ({ account: String(x.account ?? "key"), token: String(x.token) }));
    }
  } catch {
    /* not JSON */
  }
  return apiKey.trim() ? [{ account: "primary", token: apiKey }] : [];
}

export function AIManagerProvider({ children }: { children: ReactNode }) {
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [history, setHistory] = useState<QueryRecord[]>([]);
  const [activeProvider, setActiveProviderState] = useState<AIProviderId | null>(null);
  const [loading, setLoading] = useState(true);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const h = localStorage.getItem(HISTORY_KEY);
        if (h) setHistory(JSON.parse(h));
        const a = localStorage.getItem(ACTIVE_KEY);
        if (a) setActiveProviderState(a as AIProviderId);
      } catch { /* ignore */ }
    }
    (async () => {
      const [pRes, cRes] = await Promise.all([
        supabase.from("ai_prompts").select("*").order("updated_at", { ascending: false }),
        supabase.from("ai_connections").select("*"),
      ]);
      if (pRes.data) {
        setPrompts(pRes.data.map((r) => ({
          id: r.id, title: r.title, module: r.module, body: r.body, updatedAt: r.updated_at,
        })));
      }
      if (cRes.data) {
        setConnections(cRes.data.map((r) => {
          const pid = r.provider_id as AIProviderId;
          const raw = parseKeysPayload(r.api_key);
          const keys: ProviderKey[] = raw.map((k) => ({ account: k.account, tokenMask: mask(k.token) }));
          return {
            providerId: pid,
            status: r.status as ConnectionStatus,
            account: keys[0]?.account ?? r.account,
            tokenMask: keys.length > 1 ? `${keys.length} keys` : mask(raw[0]?.token ?? ""),
            connectedAt: r.connected_at,
            keys,
            firecrawlKeys: pid === "firecrawl" ? keys : undefined,
          };
        }));
      }
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
  }, [history]);
  useEffect(() => {
    if (typeof window !== "undefined") {
      if (activeProvider) localStorage.setItem(ACTIVE_KEY, activeProvider);
      else localStorage.removeItem(ACTIVE_KEY);
    }
  }, [activeProvider]);

  const setActiveProvider = useCallback((id: AIProviderId | null) => setActiveProviderState(id), []);

  const fetchKeys = useCallback(async (providerId: AIProviderId): Promise<Array<{ account: string; token: string }>> => {
    const { data } = await supabase
      .from("ai_connections")
      .select("api_key")
      .eq("provider_id", providerId)
      .maybeSingle();
    if (!data?.api_key) return [];
    return parseKeysPayload(data.api_key);
  }, []);

  const persistKeys = useCallback(
    async (providerId: AIProviderId, keys: Array<{ account: string; token: string }>) => {
      if (keys.length === 0) {
        await supabase.from("ai_connections").delete().eq("provider_id", providerId);
        setConnections((cs) => cs.filter((c) => c.providerId !== providerId));
        if (activeProvider === providerId) setActiveProviderState(null);
        return;
      }
      const payload = JSON.stringify(keys);
      const { error } = await supabase.from("ai_connections").upsert({
        provider_id: providerId,
        account: keys[0].account,
        api_key: payload,
        status: "active",
        connected_at: new Date().toISOString(),
      });
      if (error) throw error;
      const masked: ProviderKey[] = keys.map((k) => ({ account: k.account, tokenMask: mask(k.token) }));
      setConnections((cs) => {
        const others = cs.filter((c) => c.providerId !== providerId);
        return [...others, {
          providerId,
          status: "active",
          account: keys[0].account,
          tokenMask: keys.length > 1 ? `${keys.length} keys` : mask(keys[0].token),
          connectedAt: new Date().toISOString(),
          keys: masked,
          firecrawlKeys: providerId === "firecrawl" ? masked : undefined,
        }];
      });
    },
    [activeProvider],
  );

  const connect = useCallback(async (providerId: AIProviderId, account: string, token: string) => {
    await persistKeys(providerId, [{ account: account || "primary", token }]);
    if (providerId !== "firecrawl") setActiveProviderState(providerId);
  }, [persistKeys]);

  const addProviderKey = useCallback(async (providerId: AIProviderId, account: string, token: string) => {
    const current = await fetchKeys(providerId);
    if (current.length >= PROVIDER_MAX_KEYS) {
      throw new Error(`Máximo ${PROVIDER_MAX_KEYS} API keys por plataforma.`);
    }
    if (current.some((k) => k.token === token)) {
      throw new Error("Esa API key ya está registrada.");
    }
    const label = account?.trim() || `key-${current.length + 1}`;
    if (current.some((k) => k.account === label)) {
      throw new Error("Ya existe una key con esa etiqueta.");
    }
    await persistKeys(providerId, [...current, { account: label, token }]);
  }, [fetchKeys, persistKeys]);

  const removeProviderKey = useCallback(async (providerId: AIProviderId, account: string) => {
    const current = await fetchKeys(providerId);
    await persistKeys(providerId, current.filter((k) => k.account !== account));
  }, [fetchKeys, persistKeys]);

  const disconnect = useCallback(async (providerId: AIProviderId) => {
    const { error } = await supabase.from("ai_connections").delete().eq("provider_id", providerId);
    if (error) throw error;
    setConnections((cs) => cs.filter((c) => c.providerId !== providerId));
    setActiveProviderState((cur) => (cur === providerId ? null : cur));
  }, []);

  const cancelQuery = useCallback((id: string) => {
    const c = controllersRef.current.get(id);
    if (c) {
      c.abort();
      controllersRef.current.delete(id);
    }
  }, []);

  const runQuery = useCallback<Ctx["runQuery"]>(async ({ module, prompt, providerId, onRotation, signal }) => {
    const id = `q_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const provider = providerId ?? activeProvider ?? "chatgpt";

    // Cadena de proveedores: seleccionado primero, luego el resto de LLMs activos.
    const activeLlmIds = connections
      .filter((c) => c.status === "active")
      .map((c) => c.providerId)
      .filter((pid) => PROVIDER_MODEL[pid]);
    const providerChain: AIProviderId[] = Array.from(new Set([
      provider,
      ...activeLlmIds.filter((pid) => pid !== provider),
    ])).filter((pid) => PROVIDER_MODEL[pid]);

    // Cuenta de keys por proveedor (para rotación intra-proveedor).
    const keyCounts: Record<string, number> = {};
    for (const pid of providerChain) {
      const conn = connections.find((c) => c.providerId === pid);
      keyCounts[pid] = Math.max(1, conn?.keys.length ?? 1);
    }

    const pending: QueryRecord = {
      id, module, providerId: provider, prompt, response: "", status: "pending",
      durationMs: 0, createdAt: new Date().toISOString(), rotations: [],
    };
    setHistory((h) => [pending, ...h].slice(0, 50));

    const controller = new AbortController();
    controllersRef.current.set(id, controller);
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", () => controller.abort(), { once: true });
    }

    const start = Date.now();
    const rotations: RotationEvent[] = [];
    let response = "";
    let status: QueryRecord["status"] = "success";
    let providerUsed: AIProviderId | undefined;
    let keyUsedIndex: number | undefined;

    try {
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, providerChain, keyCounts }),
        signal: controller.signal,
      });
      if (!res.body) throw new Error("Sin cuerpo de respuesta");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let finalText = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === "rotation") {
              const rot: RotationEvent = evt.event;
              rotations.push(rot);
              onRotation?.(rot);
            } else if (evt.type === "done") {
              finalText = evt.text ?? "";
              providerUsed = evt.providerUsed;
              keyUsedIndex = evt.keyUsedIndex;
            } else if (evt.type === "error") {
              throw new Error(evt.message || "Error del servidor");
            }
          } catch (e) {
            if (e instanceof Error && e.message !== "Unexpected end of JSON input") throw e;
          }
        }
      }
      response = finalText || "(sin respuesta)";
    } catch (err) {
      if (controller.signal.aborted) {
        status = "cancelled";
        response = "⏹ Llamada detenida por el usuario.";
      } else {
        status = "error";
        response = err instanceof Error ? err.message : "Error desconocido al consultar la IA.";
      }
    } finally {
      controllersRef.current.delete(id);
    }

    const finished: QueryRecord = {
      ...pending, response, status, durationMs: Date.now() - start,
      rotations, providerUsed, keyUsedIndex,
    };
    setHistory((h) => h.map((x) => (x.id === id ? finished : x)));
    return finished;
  }, [activeProvider, connections]);

  const upsertPrompt = useCallback<Ctx["upsertPrompt"]>(async (p) => {
    if (p.id) {
      const { data, error } = await supabase
        .from("ai_prompts")
        .update({ title: p.title, module: p.module, body: p.body })
        .eq("id", p.id)
        .select()
        .single();
      if (error) throw error;
      const next: PromptTemplate = {
        id: data.id, title: data.title, module: data.module, body: data.body, updatedAt: data.updated_at,
      };
      setPrompts((ps) => ps.map((x) => (x.id === next.id ? next : x)));
      return next;
    }
    const { data, error } = await supabase
      .from("ai_prompts")
      .upsert({ title: p.title, module: p.module, body: p.body }, { onConflict: "module" })
      .select()
      .single();
    if (error) throw error;
    const next: PromptTemplate = {
      id: data.id, title: data.title, module: data.module, body: data.body, updatedAt: data.updated_at,
    };
    setPrompts((ps) => [next, ...ps]);
    return next;
  }, []);

  const deletePrompt = useCallback(async (id: string) => {
    const { error } = await supabase.from("ai_prompts").delete().eq("id", id);
    if (error) throw error;
    setPrompts((ps) => ps.filter((p) => p.id !== id));
  }, []);

  const getPromptByModule = useCallback<Ctx["getPromptByModule"]>(
    (mod) => prompts.find((p) => p.module.toLowerCase() === mod.toLowerCase()),
    [prompts],
  );

  const runModule = useCallback<Ctx["runModule"]>(
    async ({ module, input, fallbackPrompt, external, providerId, params, onRotation, signal }) => {
      const existing = prompts.find((p) => p.module.toLowerCase() === module.toLowerCase());
      let promptTemplate: PromptTemplate;
      let registered = false;

      if (existing) {
        promptTemplate = existing;
      } else {
        const body = fallbackPrompt && fallbackPrompt.trim() ? fallbackPrompt : "{{input}}";
        promptTemplate = await upsertPrompt({ title: `Auto · ${module}`, module, body });
        registered = true;
      }

      const hasInputPlaceholder = /\{\{\s*input\s*\}\}/.test(promptTemplate.body);
      let filled = promptTemplate.body.replace(/\{\{\s*input\s*\}\}/g, input ?? "");
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          filled = filled.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, "g"), v);
        }
      }
      if (!hasInputPlaceholder && input && input.trim()) {
        filled = `${filled}\n\n---\nDatos de entrada proporcionados por el usuario (úsalos directamente, NO vuelvas a pedirlos):\n${input}\n\nEjecuta ahora la consulta completa y devuelve el resultado final solicitado.`;
      }
      const tag = external ? "Externa" : "Prueba";
      const record = await runQuery({
        module: `${tag} · ${module}`,
        prompt: filled,
        providerId,
        onRotation,
        signal,
      });
      return { ...record, registered, promptId: promptTemplate.id };
    },
    [prompts, runQuery, upsertPrompt],
  );

  const addFirecrawlKey = useCallback((account: string, token: string) => addProviderKey("firecrawl", account, token), [addProviderKey]);
  const removeFirecrawlKey = useCallback((account: string) => removeProviderKey("firecrawl", account), [removeProviderKey]);

  const value = useMemo<Ctx>(
    () => ({
      connections, activeProvider, history, prompts, loading,
      connect, addProviderKey, removeProviderKey, addFirecrawlKey, removeFirecrawlKey,
      disconnect, setActiveProvider, runQuery, cancelQuery, runModule,
      upsertPrompt, deletePrompt, getPromptByModule,
    }),
    [connections, activeProvider, history, prompts, loading, connect, addProviderKey, removeProviderKey, addFirecrawlKey, removeFirecrawlKey, disconnect, setActiveProvider, runQuery, cancelQuery, runModule, upsertPrompt, deletePrompt, getPromptByModule],
  );

  return <AIContext.Provider value={value}>{children}</AIContext.Provider>;
}

export function useAIManager() {
  const ctx = useContext(AIContext);
  if (!ctx) throw new Error("useAIManager must be used within AIManagerProvider");
  return ctx;
}

export function getProvider(id: AIProviderId) {
  return AI_PROVIDERS.find((p) => p.id === id)!;
}
