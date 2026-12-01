import { getUserIdentity, jsonError } from "@/lib/identity";
import { asString, HOST_PRESENCE_TIMEOUT_MS, makeId, makeRoomCode, type BuildMode } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

const allowedModes: BuildMode[] = ["prompt", "manual"];
const allowedDurations = [180, 300, 600, 900];

export async function GET() {
  try {
    await ensureSchema();
    const db = getDb();
    const now = Date.now();
    await db.execute({
      sql: "DELETE FROM rooms WHERE host_last_seen_at IS NULL OR host_last_seen_at <= ?",
      args: [now - HOST_PRESENCE_TIMEOUT_MS],
    });
    const result = await db.execute(`
      SELECT r.id, r.code, r.title, r.mode, r.visibility, r.max_players, r.duration_sec, r.created_at,
        (SELECT display_name FROM room_players WHERE room_id = r.id AND role = 'host' LIMIT 1) AS host_name,
        (SELECT COUNT(*) FROM room_players WHERE room_id = r.id AND role = 'student' AND seat_number IS NOT NULL) AS seated_count
      FROM rooms r
      WHERE r.status = 'lobby'
        AND (SELECT COUNT(*) FROM room_players WHERE room_id = r.id AND role = 'student' AND seat_number IS NOT NULL) < r.max_players - 1
      ORDER BY r.created_at DESC
      LIMIT 30
    `);
    const rooms = result.rows.map((row) => ({
      ...row,
      code: String(row.visibility) === "public" ? String(row.code) : null,
    }));
    return Response.json({ rooms });
  } catch (error) {
    console.error("List available rooms failed:", error);
    return jsonError("Unable to load available rooms right now.", 500);
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to create a room.", 401);

  try {
    const body = await request.json();
    const title = asString(body.title).trim();
    const brief = asString(body.brief).trim();
    const designTheme = asString(body.designTheme).trim();
    const mode = body.mode as BuildMode;
    const visibility = asString(body.visibility || "private");
    const maxPlayers = Number(body.maxPlayers);
    const durationSec = Number(body.durationSec);
    const promptLimit = Number(body.promptLimit);
    const lossPenalty = Number(body.lossPenalty ?? 30);

    if (!title || title.length > 80) return jsonError("Room title is required (80 characters max).");
    if (!brief || brief.length > 2000) return jsonError("Project brief is required (2,000 characters max).");
    if (!allowedModes.includes(mode)) return jsonError("Choose a valid game mode.");
    if (visibility !== "public" && visibility !== "private") return jsonError("Choose public or private room access.");
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 1000) return jsonError("Max players must be between 2 and 1,000.");
    if (!allowedDurations.includes(durationSec)) return jsonError("Choose a valid round duration.");
    if (!Number.isInteger(promptLimit) || promptLimit < 1 || promptLimit > 10) return jsonError("Prompt limit must be between 1 and 10.");
    if (!Number.isInteger(lossPenalty) || lossPenalty < 0 || lossPenalty > 100) return jsonError("Loss deduction must be between 0 and 100 points.");

    await ensureSchema();
    const db = getDb();
    const id = makeId();
    const now = Date.now();
    let code = "";

    for (let attempt = 0; attempt < 5; attempt += 1) {
      code = makeRoomCode();
      try {
        await db.batch([
          {
            sql: `INSERT INTO rooms (id, code, host_user_id, title, brief, design_theme, visibility, mode, max_players, duration_sec, prompt_limit, loss_penalty, status, host_last_seen_at, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'lobby', ?, ?)`,
            args: [id, code, identity.userId, title, brief, designTheme, visibility, mode, maxPlayers, durationSec, promptLimit, lossPenalty, now, now],
          },
          {
            sql: `INSERT INTO room_players (id, room_id, user_id, display_name, avatar_url, role, chosen_mode, prompts_used, joined_at)
                  VALUES (?, ?, ?, ?, ?, 'host', ?, 0, ?)`,
            args: [makeId(), id, identity.userId, identity.displayName, identity.avatarUrl, mode === "manual" ? "manual" : "prompt", now],
          },
        ], "write");
        return Response.json({ code }, { status: 201 });
      } catch (error) {
        if (attempt === 4) throw error;
      }
    }

    return jsonError("Unable to allocate a room code. Please try again.", 503);
  } catch (error) {
    console.error("Create room failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError("Unable to create the room right now.", 500);
  }
}
