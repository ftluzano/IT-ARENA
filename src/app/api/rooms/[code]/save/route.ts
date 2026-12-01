import { getUserIdentity, jsonError } from "@/lib/identity";
import { asString, makeId } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to save your build.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = rawCode.toUpperCase();
    const body = await request.json();
    const codeHtml = asString(body.codeHtml);
    if (!codeHtml || codeHtml.length > 100_000) return jsonError("HTML must be between 1 character and 100 KB.");

    const db = getDb();
    const result = await db.execute({ sql: "SELECT id, status, ends_at FROM rooms WHERE code = ?", args: [code] });
    const room = result.rows[0];
    if (!room) return jsonError("Room not found.", 404);
    if (room.status !== "active" || !room.ends_at || Date.now() >= Number(room.ends_at)) {
      return jsonError("The arena is not accepting saves right now.", 409);
    }
    const playerResult = await db.execute({
      sql: "SELECT chosen_mode FROM room_players WHERE room_id = ? AND user_id = ? AND (role = 'host' OR seat_number IS NOT NULL)",
      args: [room.id, identity.userId],
    });
    const player = playerResult.rows[0];
    if (!player) return jsonError("Join the room before saving a build.", 403);
    if (player.chosen_mode !== "manual") return jsonError("This player is in prompt mode.", 403);

    await db.execute({
      sql: `INSERT INTO submissions (id, room_id, user_id, build_mode, last_prompt, code_html, score, feedback_json, updated_at)
            VALUES (?, ?, ?, 'manual', '', ?, NULL, NULL, ?)
            ON CONFLICT(room_id, user_id) DO UPDATE SET
              build_mode = 'manual', code_html = excluded.code_html, score = NULL,
              feedback_json = NULL, updated_at = excluded.updated_at`,
      args: [makeId(), room.id, identity.userId, codeHtml, Date.now()],
    });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Save build failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError("Unable to save your build right now.", 500);
  }
}

export const runtime = "nodejs";
