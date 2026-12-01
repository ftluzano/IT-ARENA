import { getUserIdentity, jsonError } from "@/lib/identity";
import { asString, isBuildMode, makeId, type BuildMode } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

type RoomRow = {
  id: string;
  code: string;
  host_user_id: string;
  title: string;
  brief: string;
  design_theme: string;
  mode: "prompt" | "manual" | "mixed";
  max_players: number;
  duration_sec: number;
  prompt_limit: number;
  status: "lobby" | "active" | "judging" | "finished";
  started_at: number | null;
  ends_at: number | null;
  created_at: number;
};

async function findRoom(code: string): Promise<RoomRow | undefined> {
  const result = await getDb().execute({ sql: "SELECT * FROM rooms WHERE code = ?", args: [code] });
  return result.rows[0] as unknown as RoomRow | undefined;
}

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to view this room.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = rawCode.toUpperCase();
    let room = await findRoom(code);
    if (!room) return jsonError("Room not found.", 404);

    if (room.status === "active" && room.ends_at && Date.now() >= room.ends_at) {
      await getDb().execute({
        sql: "UPDATE rooms SET status = 'judging' WHERE id = ? AND status = 'active' AND ends_at <= ?",
        args: [room.id, Date.now()],
      });
      room = (await findRoom(code))!;
    }

    const [playersResult, submissionsResult] = await Promise.all([
      getDb().execute({ sql: "SELECT id, user_id, display_name, role, chosen_mode, prompts_used, joined_at FROM room_players WHERE room_id = ? ORDER BY joined_at", args: [room.id] }),
      getDb().execute({ sql: "SELECT user_id, build_mode, last_prompt, code_html, score, raw_score, deduction, feedback_json, updated_at FROM submissions WHERE room_id = ?", args: [room.id] }),
    ]);

    const players = playersResult.rows.map((row) => ({ ...row }));
    const submissions = submissionsResult.rows.map((row) => {
      const item = { ...row } as Record<string, unknown>;
      if (typeof item.feedback_json === "string") {
        try {
          item.feedback = JSON.parse(item.feedback_json);
        } catch (error) {
          console.error("Invalid submission feedback JSON:", error);
          item.feedback = null;
        }
      }
      delete item.feedback_json;
      return item;
    });

    return Response.json({
      room,
      players,
      submissions,
      currentPlayer: players.find((player) => player.user_id === identity.userId) ?? null,
    });
  } catch (error) {
    console.error("Get room failed:", error);
    return jsonError("Unable to load the room right now.", 500);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to update this room.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = rawCode.toUpperCase();
    const body = await request.json();
    const action = asString(body.action);
    const room = await findRoom(code);
    if (!room) return jsonError("Room not found.", 404);

    const db = getDb();
    if (action === "join") {
      if (room.status !== "lobby") return jsonError("This room is no longer accepting players.", 409);

      const existing = await db.execute({
        sql: "SELECT id, chosen_mode FROM room_players WHERE room_id = ? AND user_id = ?",
        args: [room.id, identity.userId],
      });
      if (existing.rows.length) return Response.json({ code });

      const playersResult = await db.execute({ sql: "SELECT COUNT(*) AS count FROM room_players WHERE room_id = ?", args: [room.id] });
      const playersCount = Number(playersResult.rows[0]?.count ?? 0);
      if (playersCount >= room.max_players) return jsonError("This room is full.", 409);

      const requestedMode = body.mode;
      const chosenMode: BuildMode = room.mode === "manual" ? "manual" : room.mode === "prompt" ? "prompt" : isBuildMode(requestedMode) ? requestedMode : "prompt";
      if (room.mode !== "mixed" && requestedMode && requestedMode !== room.mode) {
        return jsonError("That build mode is not available in this room.");
      }

      const joined = await db.execute({
        sql: `INSERT INTO room_players (id, room_id, user_id, display_name, role, chosen_mode, prompts_used, joined_at)
              SELECT ?, r.id, ?, ?, 'student', ?, 0, ?
              FROM rooms r
              WHERE r.id = ? AND r.status = 'lobby'
                AND (SELECT COUNT(*) FROM room_players WHERE room_id = r.id) < r.max_players
              ON CONFLICT(room_id, user_id) DO NOTHING`,
        args: [makeId(), identity.userId, identity.displayName, chosenMode, Date.now(), room.id],
      });
      if (!joined.rowsAffected) {
        const duplicate = await db.execute({
          sql: "SELECT id FROM room_players WHERE room_id = ? AND user_id = ?",
          args: [room.id, identity.userId],
        });
        if (!duplicate.rows.length) return jsonError("This room has started or is full.", 409);
      }
      return Response.json({ code });
    }

    if (action === "switch_mode") {
      if (room.status !== "lobby" || room.mode !== "mixed") return jsonError("Mode changes are only available in mixed-mode lobbies.", 409);
      const chosenMode = body.mode;
      if (!isBuildMode(chosenMode)) return jsonError("Choose prompt or manual mode.");
      const updated = await db.execute({
        sql: "UPDATE room_players SET chosen_mode = ? WHERE room_id = ? AND user_id = ?",
        args: [chosenMode, room.id, identity.userId],
      });
      if (!updated.rowsAffected) return jsonError("Join the room before switching modes.", 404);
      return Response.json({ ok: true });
    }

    if (action === "start") {
      if (room.host_user_id !== identity.userId) return jsonError("Only the host can start the game.", 403);
      if (room.status !== "lobby") return jsonError("This room has already started.", 409);
      const now = Date.now();
      const result = await db.execute({
        sql: "UPDATE rooms SET status = 'active', started_at = ?, ends_at = ? WHERE id = ? AND status = 'lobby'",
        args: [now, now + room.duration_sec * 1000, room.id],
      });
      if (!result.rowsAffected) return jsonError("The room could not be started.", 409);
      return Response.json({ ok: true });
    }

    return jsonError("Unsupported room action.");
  } catch (error) {
    console.error("Update room failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError("Unable to update the room right now.", 500);
  }
}

export const runtime = "nodejs";
