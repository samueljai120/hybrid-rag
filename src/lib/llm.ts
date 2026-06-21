/** OpenRouter — fast model first, free fallbacks. (Shared slate pattern.) */
const DEFAULT_MODELS = [
  "openai/gpt-4o-mini",
  "openai/gpt-oss-120b:free",
  "google/gemma-4-31b-it:free",
];

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export async function chat(
  messages: ChatMessage[],
  opts: { temperature?: number } = {},
): Promise<{ content: string; model: string; tokens?: number }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set.");
  const models = process.env.OPENROUTER_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? DEFAULT_MODELS;
  let lastErr = "";
  for (const model of models) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://leumastudio.com",
          "X-Title": "Hybrid RAG",
        },
        body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0 }),
      });
      if (!res.ok) {
        lastErr = `${model}: ${res.status}`;
        continue;
      }
      const data = await res.json();
      const content: string | undefined = data?.choices?.[0]?.message?.content;
      if (content) return { content, model, tokens: data?.usage?.total_tokens };
      lastErr = `${model}: empty`;
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  throw new Error(`All models failed. Last: ${lastErr}`);
}
