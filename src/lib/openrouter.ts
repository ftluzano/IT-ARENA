type OpenRouterMessage = {
  role: "system" | "user";
  content: string;
};

type OpenRouterResponse = {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
  error?: {
    message?: string;
  };
};

type OpenRouterStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: unknown;
    };
    finish_reason?: string | null;
  }>;
  error?: {
    message?: string;
  };
};

const FREE_BUILDER_POOL = [
  "particle-ai/particle-1:free",
  "recursive/flint-v1.0:free",
  "nvidia/nemotron-3.5-lightning:free",
];

export function getRandomizedModels(): string[] {
  const override = process.env.OPENROUTER_BUILDER_MODELS;
  const overrideModels = override?.split(",").map((model) => model.trim()).filter(Boolean) ?? [];
  const configuredModels = overrideModels.length ? overrideModels : FREE_BUILDER_POOL;
  const invalidModels = configuredModels.filter((model) => model !== "openrouter/free" && !model.endsWith(":free"));
  if (invalidModels.length) {
    throw new Error(`OPENROUTER_BUILDER_MODELS only accepts :free model IDs. Invalid: ${invalidModels.join(", ")}`);
  }

  const models = [...new Set(configuredModels.filter((model) => model !== "openrouter/free"))];
  for (let index = models.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [models[index], models[swapIndex]] = [models[swapIndex], models[index]];
  }
  return [...models, "openrouter/free"];
}

function parseStreamFrame(frame: string): { text?: string; done?: boolean } {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!data) return {};
  if (data === "[DONE]") return { done: true };

  let chunk: OpenRouterStreamChunk;
  try {
    chunk = JSON.parse(data) as OpenRouterStreamChunk;
  } catch {
    throw new Error("OpenRouter sent an invalid streaming response.");
  }
  if (chunk.error?.message) throw new Error(chunk.error.message);
  const finishReason = chunk.choices?.[0]?.finish_reason;
  if (finishReason === "length") {
    throw new Error("The AI stopped at the output limit. Try a simpler build request.");
  }
  if (finishReason === "error") {
    throw new Error("The AI provider stopped the generation unexpectedly.");
  }

  const text = chunk.choices?.[0]?.delta?.content;
  return typeof text === "string" ? { text } : {};
}

export async function streamWithOpenRouter(
  messages: OpenRouterMessage[],
  signal?: AbortSignal,
  options: { model?: string; models?: string[]; maxTokens?: number } = {},
): Promise<AsyncIterable<string>> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY must be configured.");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-OpenRouter-Title": "DevArena",
    },
    body: JSON.stringify({
      model: options.model ?? "openrouter/free",
      ...(options.models?.length ? { models: options.models } : {}),
      messages,
      max_tokens: options.maxTokens ?? 2400,
      provider: { sort: "throughput" },
      stream: true,
    }),
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    const responseText = await response.text();
    let data: OpenRouterResponse;
    try {
      data = JSON.parse(responseText) as OpenRouterResponse;
    } catch {
      throw new Error(`OpenRouter request failed (HTTP ${response.status}).`);
    }
    throw new Error(data.error?.message || `OpenRouter request failed (HTTP ${response.status}).`);
  }

  if (!response.body) throw new Error("OpenRouter did not provide a response stream.");
  const body = response.body;

  async function* readText(): AsyncGenerator<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const separator = /\r?\n\r?\n/;
    let buffer = "";
    let completed = false;

    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });

        let boundary = separator.exec(buffer);
        while (boundary) {
          const frame = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          const parsed = parseStreamFrame(frame);
          if (parsed.done) {
            completed = true;
            return;
          }
          if (parsed.text) yield parsed.text;
          boundary = separator.exec(buffer);
        }

        if (done) break;
      }

      if (buffer.trim()) {
        const parsed = parseStreamFrame(buffer);
        if (parsed.text) yield parsed.text;
        if (parsed.done) completed = true;
      }
      if (!completed) throw new Error("OpenRouter ended the generation before it was complete.");
    } finally {
      reader.releaseLock();
    }
  }

  return { [Symbol.asyncIterator]: readText };
}

export async function generateWithOpenRouter(
  messages: OpenRouterMessage[],
  options: { jsonMode?: boolean } = {},
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY must be configured.");
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-OpenRouter-Title": "DevArena",
    },
    body: JSON.stringify({
      model: "openrouter/free",
      messages,
      provider: { sort: "throughput" },
      ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    cache: "no-store",
  });

  const responseText = await response.text();
  let data: OpenRouterResponse;
  try {
    data = JSON.parse(responseText) as OpenRouterResponse;
  } catch {
    throw new Error(`OpenRouter returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(data.error?.message || `OpenRouter request failed (HTTP ${response.status}).`);
  }

  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("OpenRouter returned an empty response.");
  }

  return content.trim();
}
