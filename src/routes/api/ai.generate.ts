import { createFileRoute } from "@tanstack/react-router";
import { generateText, tool, stepCountIs } from "ai";
import { z } from "zod";
import {
  createDirectAiProvider,
  createLovableAiGatewayProvider,
  resolveDirectProviderKeys,
  type DirectProviderId,
} from "@/lib/ai-manager/ai-gateway.server";

type ProviderId = "chatgpt" | "claude" | "gemini" | "copilot" | "firecrawl";

const PROVIDER_MODEL: Record<ProviderId, string | null> = {
  chatgpt: "openai/gpt-5-mini",
  claude: "anthropic/claude-sonnet-4-5",
  gemini: "google/gemini-3.1-flash-lite",
  copilot: "openai/gpt-5",
  firecrawl: null,
};

const BodySchema = z.object({
  prompt: z.string().min(1),
  providerChain: z.array(z.string()).min(1),
  keyCounts: z.record(z.string(), z.number()).optional(),
});

// ---------- Firecrawl helpers ----------
async function resolveFirecrawlKeys(): Promise<string[]> {
  const keys: string[] = [];
  const envKey = process.env.FIRECRAWL_API_KEY?.trim();
  if (envKey) keys.push(envKey);
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("ai_connections")
      .select("api_key,status")
      .eq("provider_id", "firecrawl")
      .eq("status", "active")
      .maybeSingle();
    const raw = (data?.api_key as string | undefined)?.trim();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const t = typeof item?.token === "string" ? item.token.trim() : "";
            if (t && !keys.includes(t)) keys.push(t);
          }
        } else if (!keys.includes(raw)) keys.push(raw);
      } catch {
        if (!keys.includes(raw)) keys.push(raw);
      }
    }
  } catch { /* ignore */ }
  return keys;
}

function isQuotaError(status: number, message: string): boolean {
  if (status === 402 || status === 429) return true;
  const m = (message || "").toLowerCase();
  return m.includes("insufficient") || m.includes("quota") || m.includes("rate limit") ||
    m.includes("payment required") || m.includes("credits");
}

class FirecrawlHttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const GENERATION_TIMEOUT_MS = 45_000;

class GenerationTimeoutError extends Error {
  constructor() {
    super(`Tiempo de espera agotado (${GENERATION_TIMEOUT_MS / 1000}s)`);
    this.name = "GenerationTimeoutError";
  }
}

async function generateWithTimeout<T>(
  parentSignal: AbortSignal,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, GENERATION_TIMEOUT_MS);
  const abort = () => controller.abort();
  if (parentSignal.aborted) controller.abort();
  else parentSignal.addEventListener("abort", abort, { once: true });
  try {
    return await fn(controller.signal);
  } catch (error) {
    if (timedOut && !parentSignal.aborted) throw new GenerationTimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", abort);
  }
}

async function rawFirecrawlSearch(
  opts: { query: string; limit?: number; tbs?: string; lang?: string; country?: string },
  key: string,
) {
  const body: Record<string, unknown> = { query: opts.query, limit: opts.limit ?? 5 };
  if (opts.tbs) body.tbs = opts.tbs;
  if (opts.lang) body.lang = opts.lang;
  if (opts.country) body.country = opts.country;
  body.scrapeOptions = { formats: ["markdown"], onlyMainContent: true };
  const res = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new FirecrawlHttpError(res.status, `Firecrawl ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as {
    data?: Array<{ url?: string; title?: string; description?: string; markdown?: string }>
      | { web?: Array<{ url?: string; title?: string; description?: string; markdown?: string }> };
  };
  const items = Array.isArray(json.data) ? json.data : json.data?.web ?? [];
  return items.slice(0, opts.limit ?? 5).map((r) => ({
    url: r.url, title: r.title, description: r.description, content: (r.markdown ?? "").slice(0, 4000),
  }));
}

async function rawFirecrawlScrape(url: string, key: string, waitFor?: number) {
  const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: false, maxAge: 0, waitFor: waitFor ?? 2500, timeout: 45000 }),
  });
  if (!res.ok) throw new FirecrawlHttpError(res.status, `Firecrawl scrape ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as {
    data?: { markdown?: string; metadata?: { title?: string; sourceURL?: string; statusCode?: number } };
    markdown?: string;
  };
  const md = json.data?.markdown ?? json.markdown ?? "";
  const trimmed = md.trim();
  return {
    url: json.data?.metadata?.sourceURL ?? url,
    title: json.data?.metadata?.title,
    statusCode: json.data?.metadata?.statusCode,
    contentLength: trimmed.length,
    empty: trimmed.length < 500,
    content: md.slice(0, 16000),
  };
}

async function rawFirecrawlMap(url: string, key: string, search?: string, limit = 50) {
  const body: Record<string, unknown> = { url, limit, includeSubdomains: false };
  if (search) body.search = search;
  const res = await fetch("https://api.firecrawl.dev/v2/map", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new FirecrawlHttpError(res.status, `Firecrawl map ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { links?: string[]; data?: { links?: string[] } };
  return { links: (json.links ?? json.data?.links ?? []).slice(0, limit) };
}

async function firecrawlCall<T>(
  exhausted: Set<number>, keys: string[], fn: (key: string) => Promise<T>,
): Promise<{ ok: true; data: T; keyIndex: number } | { ok: false; error: string }> {
  if (keys.length === 0) return { ok: false, error: "Firecrawl no está configurado." };
  let lastErr = "no_keys";
  for (let i = 0; i < keys.length; i++) {
    if (exhausted.has(i)) continue;
    try { return { ok: true, data: await fn(keys[i]), keyIndex: i }; }
    catch (e) {
      const err = e as { status?: number; message?: string };
      const status = err.status ?? 0;
      const msg = err.message ?? "error";
      lastErr = msg;
      if (isQuotaError(status, msg)) { exhausted.add(i); continue; }
      return { ok: false, error: msg };
    }
  }
  return { ok: false, error: `Todas las API keys de Firecrawl agotadas (${lastErr}).` };
}

// ---------- Route ----------
export const Route = createFileRoute("/api/ai/generate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gatewayKey = process.env.LOVABLE_API_KEY?.trim();

        let payload: z.infer<typeof BodySchema>;
        try { payload = BodySchema.parse(await request.json()); }
        catch (e) {
          return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "bad_request" }), { status: 400 });
        }

        const firecrawlKeys = await resolveFirecrawlKeys();
        const lovableGateway = gatewayKey ? createLovableAiGatewayProvider(gatewayKey) : null;
        const today = new Date().toISOString().slice(0, 10);
        const fcExhausted = new Set<number>();

        const system = `Eres un asistente con acceso a búsqueda y scraping web EN VIVO vía Firecrawl. Hoy es ${today}.

REGLAS:
1. Para datos externos usa web_search/web_map/web_scrape. No inventes.
2. Si un web_scrape devuelve empty:true reintenta con otra URL o waitFor mayor.
3. Idioma: español. Cierra con "Fuentes" listando URLs scrapeadas.`;

        const buildTools = () => ({
          web_search: tool({
            description: "Busca en la web en vivo (Firecrawl).",
            inputSchema: z.object({
              query: z.string(), limit: z.number().int().min(1).max(10).optional(),
              tbs: z.string().optional(), lang: z.string().optional(), country: z.string().optional(),
            }),
            execute: async (args) => {
              if (firecrawlKeys.length === 0) return { error: "Firecrawl no configurado." };
              const r = await firecrawlCall(fcExhausted, firecrawlKeys, (k) => rawFirecrawlSearch(args, k));
              return r.ok ? { results: r.data } : { error: r.error };
            },
          }),
          web_scrape: tool({
            description: "Scrape en vivo (Firecrawl).",
            inputSchema: z.object({ url: z.string().url(), waitFor: z.number().int().min(0).max(15000).optional() }),
            execute: async ({ url, waitFor }) => {
              if (firecrawlKeys.length === 0) return { error: "Firecrawl no configurado." };
              const r = await firecrawlCall(fcExhausted, firecrawlKeys, (k) => rawFirecrawlScrape(url, k, waitFor));
              return r.ok ? r.data : { error: r.error };
            },
          }),
          web_map: tool({
            description: "Descubre URLs (Firecrawl).",
            inputSchema: z.object({
              url: z.string().url(), search: z.string().optional(), limit: z.number().int().min(1).max(200).optional(),
            }),
            execute: async ({ url, search, limit }) => {
              if (firecrawlKeys.length === 0) return { error: "Firecrawl no configurado." };
              const r = await firecrawlCall(fcExhausted, firecrawlKeys, (k) => rawFirecrawlMap(url, k, search, limit ?? 50));
              return r.ok ? r.data : { error: r.error };
            },
          }),
        });

        // ---- SSE stream ----
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

            const LLM_IDS = ["chatgpt","claude","gemini","copilot"] as const;
            type LlmId = typeof LLM_IDS[number];
            const providerChain = payload.providerChain.filter((p): p is LlmId =>
              (LLM_IDS as readonly string[]).includes(p));

            const rotations: Array<Record<string, unknown>> = [];
            const errors: Array<{ provider: LlmId; keyIndex: number; error: string }> = [];
            let succeeded = false;
            let finalText = "";
            let usedProvider: LlmId | null = null;
            let usedKeyIndex = -1;

            const directModels: Record<DirectProviderId, string> = {
              chatgpt: "gpt-5-mini",
              claude: "claude-sonnet-4-5",
              gemini: "gemini-3.1-flash-lite",
              copilot: process.env.COPILOT_MODEL?.trim() ?? "gpt-5",
            };

            if (lovableGateway) {
              try {
                const result = await generateWithTimeout(request.signal, (signal) => generateText({
                  model: lovableGateway(PROVIDER_MODEL[providerChain[0] ?? "chatgpt"]!),
                  system,
                  prompt: payload.prompt,
                  stopWhen: stepCountIs(50),
                  tools: buildTools(),
                  abortSignal: signal,
                }));
                if (!result.text?.trim()) throw new Error("Respuesta vacía");
                finalText = result.text;
                usedProvider = providerChain[0] ?? "chatgpt";
                succeeded = true;
              } catch (err: unknown) {
                const e = err as { statusCode?: number; status?: number; message?: string; name?: string };
                if (e.name === "AbortError" || request.signal.aborted) {
                  send({ type: "error", message: "Cancelado por el usuario." });
                  controller.close();
                  return;
                }
                const status = e.statusCode ?? e.status ?? 0;
                const msg = e.message ?? "error";
                errors.push({
                  provider: providerChain[0] ?? "chatgpt",
                  keyIndex: -1,
                  error: `Lovable ${status || ""} ${msg}`.trim(),
                });
                rotations.push({
                  kind: "provider-rotate",
                  fromProvider: providerChain[0] ?? "chatgpt",
                  toProvider: providerChain[0] ?? "chatgpt",
                  fromKeyIndex: -1,
                  toKeyIndex: 0,
                  reason: `Lovable falló (${status || "error"}). Usando una alternativa directa.`,
                });
                send({
                  type: "rotation",
                  event: {
                    kind: "provider-rotate",
                    fromProvider: providerChain[0] ?? "chatgpt",
                    toProvider: providerChain[0] ?? "chatgpt",
                    fromKeyIndex: -1,
                    toKeyIndex: 0,
                    reason: `Lovable falló (${status || "error"}). Usando una alternativa directa.`,
                  },
                });
              }
            }

            outer:
            for (let pIdx = succeeded ? providerChain.length : 0; pIdx < providerChain.length; pIdx++) {
              const pid = providerChain[pIdx];
              const keys = await resolveDirectProviderKeys(pid);
              const keyCount = keys.length;
              if (keyCount === 0) continue;

              for (let kIdx = 0; kIdx < keyCount; kIdx++) {
                if (request.signal.aborted) {
                  send({ type: "error", message: "Cancelado por el usuario." });
                  controller.close();
                  return;
                }
                try {
                  const result = await generateWithTimeout(request.signal, (signal) => generateText({
                    model: createDirectAiProvider(pid, keys[kIdx])(directModels[pid]),
                    system,
                    prompt: payload.prompt,
                    stopWhen: stepCountIs(50),
                    tools: buildTools(),
                    abortSignal: signal,
                  }));
                  if (!result.text?.trim()) throw new Error("Respuesta vacía");
                  finalText = result.text;
                  usedProvider = pid;
                  usedKeyIndex = kIdx;
                  succeeded = true;
                  break outer;
                } catch (err: unknown) {
                  const e = err as { statusCode?: number; status?: number; message?: string; name?: string };
                  if (e.name === "AbortError" || request.signal.aborted) {
                    send({ type: "error", message: "Cancelado por el usuario." });
                    controller.close();
                    return;
                  }
                  const status = e.statusCode ?? e.status ?? 0;
                  const msg = e.message ?? "error";
                  errors.push({ provider: pid, keyIndex: kIdx, error: `${status || ""} ${msg}`.trim() });

                  if (true) {
                    // ¿Queda otra key en este mismo proveedor?
                    if (kIdx + 1 < keyCount) {
                      const ev = {
                        kind: "key-rotate",
                        fromProvider: pid, toProvider: pid,
                        fromKeyIndex: kIdx, toKeyIndex: kIdx + 1,
                        reason: `Límite alcanzado (${status || "quota"}). Rotando a key #${kIdx + 2} de ${pid}.`,
                      };
                      rotations.push(ev);
                      send({ type: "rotation", event: ev });
                      continue;
                    }
                    // Agotadas todas las keys del proveedor: rotar al siguiente proveedor.
                    if (pIdx + 1 < providerChain.length) {
                      const next = providerChain[pIdx + 1];
                      const ev = {
                        kind: "provider-rotate",
                        fromProvider: pid, toProvider: next,
                        fromKeyIndex: kIdx, toKeyIndex: 0,
                        reason: `Todas las keys de ${pid} agotadas. Rotando a ${next}.`,
                      };
                      rotations.push(ev);
                      send({ type: "rotation", event: ev });
                    }
                    break; // sale del bucle de keys, continúa con siguiente proveedor
                  }
                  // Error no relacionado con cuota → aborta cadena
                  send({ type: "error", message: `Error irrecuperable en ${pid}: ${msg}` });
                  controller.close();
                  return;
                }
              }
            }

            if (!succeeded) {
              const detail = errors.map((e) => `• ${e.provider}[k#${e.keyIndex + 1}]: ${e.error}`).join("\n");
              send({ type: "error", message: `Todos los proveedores/keys agotados:\n${detail}` });
              controller.close();
              return;
            }

            send({
              type: "done",
              text: finalText,
              providerUsed: usedProvider,
              keyUsedIndex: usedKeyIndex,
              rotations,
            });
            controller.close();
          },
          cancel() { /* client disconnected — nothing extra to clean up */ },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
          },
        });
      },
    },
  },
});
