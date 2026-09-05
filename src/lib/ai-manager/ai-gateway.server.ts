import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";

export type DirectProviderId = "chatgpt" | "claude" | "gemini" | "copilot";

export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    headers: { "Lovable-API-Key": apiKey },
  });
}

export function createDirectAiProvider(
  providerId: DirectProviderId,
  apiKey: string,
) {
  switch (providerId) {
    case "chatgpt":
      return createOpenAI({ apiKey });
    case "claude":
      return createAnthropic({ apiKey });
    case "gemini":
      return createGoogleGenerativeAI({ apiKey });
    case "copilot": {
      const baseURL = process.env.COPILOT_API_BASE_URL?.trim();
      if (!baseURL) {
        throw new Error("Copilot requiere COPILOT_API_BASE_URL.");
      }
      return createOpenAICompatible({ name: "copilot", apiKey, baseURL });
    }
  }
}

function parseKeysPayload(apiKey: string): string[] {
  try {
    const parsed = JSON.parse(apiKey);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item) => item && typeof item.token === "string")
        .map((item) => item.token.trim())
        .filter(Boolean);
    }
  } catch {
    // Compatibilidad con el formato antiguo de una sola key.
  }
  return apiKey.trim() ? [apiKey.trim()] : [];
}

export async function resolveDirectProviderKeys(
  providerId: DirectProviderId,
): Promise<string[]> {
  const { supabaseAdmin } = await import(
    "@/integrations/supabase/client.server"
  );
  const { data, error } = await supabaseAdmin
    .from("ai_connections")
    .select("api_key,status")
    .eq("provider_id", providerId)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data?.api_key) return [];
  return parseKeysPayload(data.api_key);
}
