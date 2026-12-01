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
