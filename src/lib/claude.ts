// AI provider layer shared by AI search, the ingestion pipeline, translation and blog drafts.
// Two providers: OpenRouter (https://openrouter.ai, any model it lists) or the Anthropic API directly.
// The provider, key and model are set in Admin → 站点设置 → AI 接口 (stored in the Setting table); when
// nothing is saved there, OPENROUTER_API_KEY or ANTHROPIC_API_KEY from the environment is used.
// Callers check `aiEnabled()` and fall back to heuristics when no key is configured.
// No "server-only" import: the CLI scripts (npm run ingest / translate) load this module outside Next.js.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { prisma } from "./db";

export type AiProvider = "openrouter" | "anthropic";
export type AiSetting = { provider?: AiProvider; apiKey?: string; model?: string };
export type AiConfig = { provider: AiProvider; apiKey: string; model: string; source: "admin" | "env" };

export const DEFAULT_MODEL: Record<AiProvider, string> = {
  openrouter: "anthropic/claude-sonnet-5.5",
  anthropic: process.env.INGEST_MODEL || "claude-opus-5-5",
};
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

let cached: { at: number; cfg: AiConfig | null } | null = null;

/** Drops the cached config so the next call reads the new admin setting. */
export function resetAiConfig() {
  cached = null;
}

export async function getAiConfig(): Promise<AiConfig | null> {
  if (cached && Date.now() - cached.at < 30_000) return cached.cfg;
  const row = await prisma.setting.findUnique({ where: { key: "ai" } }).catch(() => null);
  const s = (row?.value ?? {}) as AiSetting;
  let cfg: AiConfig | null = null;
  if (s.apiKey) {
    const provider = s.provider === "anthropic" ? "anthropic" : "openrouter";
    cfg = { provider, apiKey: s.apiKey, model: s.model || DEFAULT_MODEL[provider], source: "admin" };
  } else if (process.env.OPENROUTER_API_KEY) {
    cfg = { provider: "openrouter", apiKey: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL || DEFAULT_MODEL.openrouter, source: "env" };
  } else if (process.env.ANTHROPIC_API_KEY) {
    cfg = { provider: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY, model: DEFAULT_MODEL.anthropic, source: "env" };
  }
  cached = { at: Date.now(), cfg };
  return cfg;
}

export async function aiEnabled() {
  return Boolean(await getAiConfig());
}

async function requireConfig(override?: AiConfig) {
  const cfg = override ?? (await getAiConfig());
  if (!cfg) throw new Error("未配置 AI 接口（后台 → 站点设置 → AI 接口）");
  return cfg;
}

const anthropicClients = new Map<string, Anthropic>();
function anthropic(apiKey: string) {
  let c = anthropicClients.get(apiKey);
  if (!c) anthropicClients.set(apiKey, (c = new Anthropic({ apiKey })));
  return c;
}

type StructuredOpts<T extends z.ZodType> = {
  schema: T;
  system: string;
  prompt: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
};

/** The JSON object inside a reply, tolerating ```json fences or a sentence around it. */
function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("AI 返回的内容不是有效的 JSON");
  }
}

async function openRouter(cfg: AiConfig, body: Record<string, unknown>) {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: cfg.model, ...body }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { error?: { message?: string; code?: number } } | null;
    const msg = j?.error?.message || res.statusText;
    const err = new Error(
      res.status === 401 ? "OpenRouter API Key 无效" : res.status === 402 ? "OpenRouter 账户余额不足，请充值" : `OpenRouter 错误（${res.status}）：${msg}`,
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res;
}

/**
 * One structured-output call: the reply is constrained to the zod schema's JSON Schema (where the model
 * supports it), then validated.
 */
export async function structured<T extends z.ZodType>(opts: StructuredOpts<T>, override?: AiConfig): Promise<z.infer<T>> {
  const cfg = await requireConfig(override);
  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-7" }) as Record<string, unknown>;
  delete jsonSchema.$schema;

  if (cfg.provider === "anthropic") {
    const res = await anthropic(cfg.apiKey).beta.messages.create({
      model: cfg.model,
      max_tokens: opts.maxTokens ?? 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema: jsonSchema } },
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming);
    if (res.stop_reason === "refusal") throw new Error("Model declined the request");
    if (res.stop_reason === "max_tokens") throw new Error("Output truncated (max_tokens)");
    const textOut = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return opts.schema.parse(JSON.parse(textOut));
  }

  // OpenRouter: ask for strict JSON-schema output; models without that feature get JSON mode plus the schema in the prompt
  const messages = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.prompt },
  ];
  const base = { messages, max_tokens: opts.maxTokens ?? 8000, temperature: 0.2 };
  let res: Response;
  try {
    res = await openRouter(cfg, {
      ...base,
      response_format: { type: "json_schema", json_schema: { name: "output", strict: true, schema: jsonSchema } },
      provider: { require_parameters: true },
    });
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 400 && status !== 404) throw e;
    res = await openRouter(cfg, {
      ...base,
      messages: [
        { role: "system", content: `${opts.system}\n\nReply with a single JSON object (no prose, no code fences) that matches this JSON Schema:\n${JSON.stringify(jsonSchema)}` },
        messages[1],
      ],
      response_format: { type: "json_object" },
    });
  }
  const j = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const choice = j.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("Output truncated (max_tokens)");
  return opts.schema.parse(parseJson(choice?.message?.content ?? ""));
}

/** Streams plain text deltas for a single-turn answer. */
export async function* streamText(opts: { system: string; prompt: string; effort?: "low" | "medium"; maxTokens?: number }) {
  const cfg = await requireConfig();
  if (cfg.provider === "anthropic") {
    const stream = anthropic(cfg.apiKey).beta.messages.stream({
      model: cfg.model,
      max_tokens: opts.maxTokens ?? 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      output_config: { effort: opts.effort ?? "low" },
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming);
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
    }
    return;
  }

  const res = await openRouter(cfg, {
    stream: true,
    max_tokens: opts.maxTokens ?? 4000,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.prompt },
    ],
  });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      // SSE: "data: {...}" lines; ": OPENROUTER PROCESSING" keep-alive comments are skipped
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const j = JSON.parse(data) as { choices?: { delta?: { content?: string } }[]; error?: { message?: string } };
        if (j.error) throw new Error(j.error.message || "OpenRouter stream error");
        const text = j.choices?.[0]?.delta?.content;
        if (text) yield text;
      } catch (e) {
        if (e instanceof SyntaxError) continue;
        throw e;
      }
    }
  }
}

/** Sends a tiny structured request with the given (unsaved) settings; used by the admin "测试连接" button. */
export async function testAi(cfg: AiConfig) {
  const t0 = Date.now();
  const out = await structured(
    {
      schema: z.object({ ok: z.boolean(), reply: z.string() }),
      system: "You are a connectivity check. Answer with ok=true and reply with a short greeting in Simplified Chinese (under 15 characters).",
      prompt: "ping",
      maxTokens: 200,
    },
    cfg,
  );
  return { ok: out.ok, reply: out.reply, ms: Date.now() - t0, provider: cfg.provider, model: cfg.model };
}
