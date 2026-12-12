import "server-only";

/** Minimal Gemini API client (generateContent, JSON output). */

const env = (k: string) => process.env[k]?.trim() || "";

export function geminiConfigured() {
  return Boolean(env("GEMINI_API_KEY"));
}

export function geminiModel() {
  return env("GEMINI_MODEL") || "gemini-3.8-flash";
}

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export async function generateJson(opts: { system: string; parts: GeminiPart[]; schema: unknown; maxOutputTokens?: number }) {
  const base = (env("GEMINI_API_BASE") || "https://generativelanguage.googleapis.com").replace(/\/$/, "");
  const res = await fetch(`${base}/v1beta/models/${encodeURIComponent(geminiModel())}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: opts.parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: opts.schema,
        maxOutputTokens: opts.maxOutputTokens ?? 4096,
      },
    }),
    signal: AbortSignal.timeout(40000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    error?: { message?: string };
  };
  if (!res.ok || json.error) throw new Error(`Gemini ${res.status}: ${json.error?.message ?? "request failed"}`);
  if (json.promptFeedback?.blockReason) throw new Error(`Gemini blocked the prompt: ${json.promptFeedback.blockReason}`);
  const text = (json.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (!text) throw new Error(`Gemini returned no text (${json.candidates?.[0]?.finishReason ?? "no candidate"})`);
  return text;
}
