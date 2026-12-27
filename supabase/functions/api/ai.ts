// AI providers: Groq first, NVIDIA if Groq has no key, is busy or fails. Both speak the OpenAI format.
import { env } from "./db.ts";
import type { Row } from "./py.ts";

const PROVIDERS = [
  { name: "groq", base: env("GROQ_BASE_URL") || "https://api.groq.com/openai/v1", key: env("GROQ_API_KEY"), vision: env("GROQ_VISION_MODEL") || "qwen/qwen3.8-27b", chat: env("GROQ_CHAT_MODEL") || "openai/gpt-oss-20b" },
  { name: "nvidia", base: env("NVIDIA_BASE_URL") || "https://integrate.api.nvidia.com/v1", key: env("NVIDIA_API_KEY"), vision: env("NVIDIA_VISION_MODEL") || "meta/llama-3.2-90b-vision-instruct", chat: env("NVIDIA_CHAT_MODEL") || "openai/gpt-oss-20b" },
];

/** The reply and who gave it, or null when no provider answered. */
export async function complete(messages: Row[], kind: "vision" | "chat", options: Row): Promise<{ text: string; provider: string } | null> {
  for (const p of PROVIDERS) {
    if (!p.key) continue;
    try {
      const res = await fetch(`${p.base}/chat/completions`, { method: "POST", headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: p[kind], messages, ...options }), signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const text = (await res.json()).choices[0].message.content;
      if (text?.trim()) return { text, provider: p.name };
    } catch (e) {
      console.warn(`AI provider ${p.name} failed: ${(e as Error).name}`);
    }
  }
  return null;
}
