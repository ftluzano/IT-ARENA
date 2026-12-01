import { getUserIdentity, jsonError } from "@/lib/identity";
import { streamWithGemini } from "@/lib/gemini";
import { getRandomizedModels, streamWithOpenRouter } from "@/lib/openrouter";
import { asString, makeId } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

type RoomState = {
  id: string;
  brief: string;
  status: string;
  ends_at: number | null;
  prompt_limit: number;
};

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to generate a build.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = rawCode.toUpperCase();
    const body = await request.json();
    const prompt = asString(body.prompt).trim();
    if (!prompt || prompt.length > 3000) return jsonError("Enter a prompt of 1–3,000 characters.");

    const db = getDb();
    const roomResult = await db.execute({ sql: "SELECT id, brief, status, ends_at, prompt_limit FROM rooms WHERE code = ?", args: [code] });
    const room = roomResult.rows[0] as unknown as RoomState | undefined;
    if (!room) return jsonError("Room not found.", 404);
    if (room.status !== "active" || !room.ends_at || Date.now() >= room.ends_at) {
      return jsonError("The arena is not accepting prompts right now.", 409);
    }

    const playerResult = await db.execute({
      sql: "SELECT chosen_mode, prompts_used FROM room_players WHERE room_id = ? AND user_id = ? AND (role = 'host' OR seat_number IS NOT NULL)",
      args: [room.id, identity.userId],
    });
    const player = playerResult.rows[0];
    if (!player) return jsonError("Join the room before generating a build.", 403);
    if (player.chosen_mode !== "prompt") return jsonError("This player is in manual mode.", 403);
    if (Number(player.prompts_used) >= room.prompt_limit) return jsonError("You have used all your prompt tokens.", 429);

    const reservation = await db.execute({
      sql: "UPDATE room_players SET prompts_used = prompts_used + 1 WHERE room_id = ? AND user_id = ? AND prompts_used < ?",
      args: [room.id, identity.userId, room.prompt_limit],
    });
    if (!reservation.rowsAffected) return jsonError("You have used all your prompt tokens.", 429);

    let promptReserved = true;
    const releasePrompt = async () => {
      if (!promptReserved) return;
      await db.execute({
        sql: "UPDATE room_players SET prompts_used = prompts_used - 1 WHERE room_id = ? AND user_id = ? AND prompts_used > 0",
        args: [room.id, identity.userId],
      });
      promptReserved = false;
    };

    try {
      const encoder = new TextEncoder();
      let clientCancelled = false;
      const eventStream = new ReadableStream<Uint8Array>({
        start(controller) {
          let codeHtml = "";
          let buildSaved = false;
          const send = (event: Record<string, string | number>) => {
            if (!clientCancelled) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          };

          send({ type: "status", status: "Preparing your preview…" });
          void (async () => {
            try {
              const previousResult = await db.execute({
                sql: "SELECT code_html FROM submissions WHERE room_id = ? AND user_id = ?",
                args: [room.id, identity.userId],
              });
              const previousCode = asString(previousResult.rows[0]?.code_html);
              const messages = [{
                role: "user" as const,
                content: `Create or refine a single-file web app for this BSIT classroom project.

PROJECT BRIEF:
${room.brief}

STUDENT REQUEST:
${prompt}

${previousCode ? `EXISTING APP TO ITERATE ON:\n${previousCode.slice(0, 18000)}\n\nPreserve working features while implementing the request.` : ""}

Return ONLY a complete, self-contained HTML document. Include CSS inline and use Tailwind CSS from https://cdn.tailwindcss.com. Use vanilla JavaScript only when the requested features need it; omit JavaScript for static pages. Do not use other external libraries or markdown fences. Keep the page compact and responsive, with no unnecessary comments or duplicated markup, and target fewer than 2,000 output tokens. For a fast first preview, keep the head minimal, place visible semantic content at the start of the body, and put the Tailwind CDN script immediately before the closing body tag.`,
              }];

              const appendCompletion = async (
                providerName: string,
                createCompletion: (signal: AbortSignal) => Promise<AsyncIterable<string>>,
              ) => {
                const controller = new AbortController();
                const abortOnDisconnect = () => controller.abort(request.signal.reason);
                if (request.signal.aborted) {
                  abortOnDisconnect();
                } else {
                  request.signal.addEventListener("abort", abortOnDisconnect, { once: true });
                }

                let firstTokenTimer: ReturnType<typeof setTimeout> | undefined;
                const firstTokenTimeout = new Promise<never>((_, reject) => {
                  firstTokenTimer = setTimeout(() => {
                    const error = new Error(`${providerName} took too long to start generating.`);
                    controller.abort(error);
                    reject(error);
                  }, 10_000);
                });

                try {
                  const completion = await Promise.race([
                    createCompletion(controller.signal),
                    firstTokenTimeout,
                  ]);
                  const iterator = completion[Symbol.asyncIterator]();
                  let next = await Promise.race([iterator.next(), firstTokenTimeout]);
                  if (firstTokenTimer) clearTimeout(firstTokenTimer);

                  while (!next.done) {
                    const text = next.value;
                    if (text) {
                      codeHtml += text;
                      send({ type: "chunk", text });
                    }
                    next = await iterator.next();
                  }
                } finally {
                  if (firstTokenTimer) clearTimeout(firstTokenTimer);
                  request.signal.removeEventListener("abort", abortOnDisconnect);
                }
              };

              const generateWithOpenRouter = async () => {
                const models = getRandomizedModels();
                await appendCompletion("OpenRouter", (signal) => streamWithOpenRouter(messages, signal, {
                  model: models[0],
                  models: models.slice(1),
                  maxTokens: 3600,
                }));
                if (!/^<!doctype html|^<html/i.test(codeHtml.trim())) {
                  throw new Error("OpenRouter did not return a complete HTML document.");
                }
              };
              const generateWithGemini = async () => {
                await appendCompletion("Gemini", (signal) => streamWithGemini(messages[0].content, signal));
                if (!/^<!doctype html|^<html/i.test(codeHtml.trim())) {
                  throw new Error("Gemini did not return a complete HTML document.");
                }
              };
              const hasGemini = Boolean(process.env.GEMINI_API_KEY);
              const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);

              if (hasGemini) {
                send({ type: "status", status: "Starting Gemini build…" });
                try {
                  await generateWithGemini();
                } catch (geminiError) {
                  if (!hasOpenRouter || request.signal.aborted) throw geminiError;
                  console.error("Gemini generation failed; switching to OpenRouter:", geminiError);
                  codeHtml = "";
                  send({ type: "reset" });
                  send({ type: "status", status: "Gemini could not finish. Switching to OpenRouter…" });
                  await generateWithOpenRouter();
                }
              } else if (hasOpenRouter) {
                send({ type: "status", status: "Connecting to an AI builder…" });
                await generateWithOpenRouter();
              } else {
                throw new Error("Configure GEMINI_API_KEY or OPENROUTER_API_KEY to enable build generation.");
              }

              if (Date.now() >= room.ends_at!) throw new Error("The round ended before the build could be saved.");

              await db.execute({
                sql: `INSERT INTO submissions (id, room_id, user_id, build_mode, last_prompt, code_html, score, feedback_json, updated_at)
                      VALUES (?, ?, ?, 'prompt', ?, ?, NULL, NULL, ?)
                      ON CONFLICT(room_id, user_id) DO UPDATE SET
                        build_mode = 'prompt', last_prompt = excluded.last_prompt, code_html = excluded.code_html,
                        score = NULL, feedback_json = NULL, updated_at = excluded.updated_at`,
                args: [makeId(), room.id, identity.userId, prompt, codeHtml, Date.now()],
              });
              buildSaved = true;
              promptReserved = false;
              send({ type: "done", remaining: Math.max(0, room.prompt_limit - Number(player.prompts_used) - 1) });
            } catch (error) {
              console.error("Streaming build generation failed:", error);
              if (!buildSaved) {
                try {
                  await releasePrompt();
                } catch (releaseError) {
                  console.error("Failed to release reserved prompt token:", releaseError);
                }
              }
              send({ type: "error", error: error instanceof Error ? error.message : "Unable to generate your build." });
            } finally {
              if (!clientCancelled) controller.close();
            }
          })();
        },
        cancel() {
          clientCancelled = true;
        },
      });
      return new Response(eventStream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    } catch (error) {
      await releasePrompt();
      throw error;
    }
  } catch (error) {
    console.error("Generate build failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError(error instanceof Error ? error.message : "Unable to generate your build.", 500);
  }
}

export const runtime = "nodejs";
