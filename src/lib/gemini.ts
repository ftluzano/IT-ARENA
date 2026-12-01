type GeminiStreamChunk = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: unknown }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    message?: string;
  };
};

function parseGeminiFrame(frame: string): string[] {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("\n");
  if (!data || data === "[DONE]") return [];

  let chunk: GeminiStreamChunk;
  try {
    chunk = JSON.parse(data) as GeminiStreamChunk;
  } catch {
    throw new Error("Gemini sent an invalid streaming response.");
  }
  if (chunk.error?.message) throw new Error(chunk.error.message);
  if (chunk.promptFeedback?.blockReason) {
    throw new Error(`Gemini blocked the request (${chunk.promptFeedback.blockReason}).`);
  }

  const candidate = chunk.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error("Gemini stopped at its output limit.");
  }
  if (candidate?.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(candidate.finishReason)) {
    throw new Error(`Gemini stopped generation (${candidate.finishReason}).`);
  }

  return candidate?.content?.parts
    ?.map((part) => part.text)
    .filter((text): text is string => typeof text === "string") ?? [];
}

export async function streamWithGemini(prompt: string, signal?: AbortSignal): Promise<AsyncIterable<string>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY must be configured to use the Gemini fallback.");

  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192, temperature: 0.4 },
    }),
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    let message = `Gemini request failed (HTTP ${response.status}).`;
    try {
      const payload = await response.json() as { error?: { message?: string } };
      message = payload.error?.message || message;
    } catch {
      // Keep the HTTP status when the provider does not return JSON.
    }
    throw new Error(message);
  }
  if (!response.body) throw new Error("Gemini did not provide a response stream.");

  const body = response.body;
  async function* readText(): AsyncGenerator<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const separator = /\r?\n\r?\n/;
    let buffer = "";

    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });

        let boundary = separator.exec(buffer);
        while (boundary) {
          const frame = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          for (const text of parseGeminiFrame(frame)) yield text;
          boundary = separator.exec(buffer);
        }

        if (done) break;
      }

      if (buffer.trim()) {
        for (const text of parseGeminiFrame(buffer)) yield text;
      }
    } finally {
      reader.releaseLock();
    }
  }

  return { [Symbol.asyncIterator]: readText };
}
