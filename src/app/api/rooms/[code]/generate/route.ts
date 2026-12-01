import { getUserIdentity, jsonError } from "@/lib/identity";
import { getGemini } from "@/lib/gemini";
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
      sql: "SELECT chosen_mode, prompts_used FROM room_players WHERE room_id = ? AND user_id = ?",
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

    try {
      const previousResult = await db.execute({
        sql: "SELECT code_html FROM submissions WHERE room_id = ? AND user_id = ?",
        args: [room.id, identity.userId],
      });
      const previousCode = asString(previousResult.rows[0]?.code_html);
      const response = await getGemini().models.generateContent({
        model: "gemini-3.1-flash",
        contents: [{
          role: "user",
          parts: [{
            text: `Create or refine a single-file web app for this BSIT classroom project.

PROJECT BRIEF:
${room.brief}

STUDENT REQUEST:
${prompt}

${previousCode ? `EXISTING APP TO ITERATE ON:\n${previousCode.slice(0, 18000)}\n\nPreserve working features while implementing the request.` : ""}

Return ONLY a complete, self-contained HTML document. Include all CSS and vanilla JavaScript inline. Use Tailwind CSS from https://cdn.tailwindcss.com. Do not use external libraries other than that CDN, do not use markdown fences, and make the result responsive and functional.`,
          }],
        }],
      });
      const codeHtml = response.text?.trim();
      if (!codeHtml || !/^<!doctype html|^<html/i.test(codeHtml)) {
        throw new Error("Gemini did not return a complete HTML document.");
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
      return Response.json({ codeHtml, remaining: Math.max(0, room.prompt_limit - Number(player.prompts_used) - 1) });
    } catch (error) {
      await db.execute({
        sql: "UPDATE room_players SET prompts_used = prompts_used - 1 WHERE room_id = ? AND user_id = ? AND prompts_used > 0",
        args: [room.id, identity.userId],
      });
      throw error;
    }
  } catch (error) {
    console.error("Generate build failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError(error instanceof Error ? error.message : "Unable to generate your build.", 500);
  }
}

export const runtime = "nodejs";
