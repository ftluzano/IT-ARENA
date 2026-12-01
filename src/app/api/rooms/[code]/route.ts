import { getUserIdentity, jsonError } from "@/lib/identity";
import { asString, HOST_HEARTBEAT_INTERVAL_MS, HOST_PRESENCE_TIMEOUT_MS, isBuildMode, makeId, type BuildMode } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

type RoomRow = {
  id: string;
  code: string;
  host_user_id: string;
  title: string;
  brief: string;
  visibility: "public" | "private";
  mode: "prompt" | "manual" | "mixed";
  max_players: number;
  duration_sec: number;
  prompt_limit: number;
  status: "lobby" | "active" | "judging" | "finished";
  started_at: number | null;
  ends_at: number | null;
  host_last_seen_at: number;
  created_at: number;
};

async function findRoom(code: string): Promise<RoomRow | undefined> {
  const result = await getDb().execute({
    sql: `SELECT id, code, host_user_id, title, brief, visibility, mode, max_players,
                 duration_sec, prompt_limit, loss_penalty, status, started_at, ends_at,
                 host_last_seen_at, created_at
          FROM rooms WHERE code = ?`,
    args: [code],
  });
  return result.rows[0] as unknown as RoomRow | undefined;
}

async function keepRoomHostAlive(room: RoomRow, userId: string): Promise<RoomRow | undefined> {
  const now = Date.now();
  if (room.host_user_id === userId) {
    if (Number(room.host_last_seen_at) <= now - HOST_HEARTBEAT_INTERVAL_MS) {
      await getDb().execute({
        sql: "UPDATE rooms SET host_last_seen_at = ? WHERE id = ? AND host_user_id = ? AND host_last_seen_at <= ?",
        args: [now, room.id, userId, now - HOST_HEARTBEAT_INTERVAL_MS],
      });
    }
    return room;
  }

  const cutoff = now - HOST_PRESENCE_TIMEOUT_MS;
  if (Number(room.host_last_seen_at) > cutoff) return room;

  const deleted = await getDb().execute({
    sql: "DELETE FROM rooms WHERE id = ? AND host_last_seen_at <= ?",
    args: [room.id, cutoff],
  });
  return deleted.rowsAffected ? undefined : findRoom(room.code);
}

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to view this room.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = rawCode.toUpperCase();
    const foundRoom = await findRoom(code);
    if (!foundRoom) return jsonError("Room not found.", 404);
    let room = await keepRoomHostAlive(foundRoom, identity.userId);
    if (!room) return jsonError("This room is no longer available because the host left.", 404);

    await getDb().execute({
      sql: `UPDATE room_players SET display_name = ?, avatar_url = ?
            WHERE room_id = ? AND user_id = ?
              AND (display_name != ? OR avatar_url IS NOT ?)`,
      args: [identity.displayName, identity.avatarUrl, room.id, identity.userId, identity.displayName, identity.avatarUrl],
    });

    if (room.status === "active" && room.ends_at && Date.now() >= room.ends_at) {
      await getDb().execute({
        sql: "UPDATE rooms SET status = 'judging' WHERE id = ? AND status = 'active' AND ends_at <= ?",
        args: [room.id, Date.now()],
      });
      const updatedRoom = await findRoom(code);
      if (!updatedRoom) return jsonError("Room not found.", 404);
      room = updatedRoom;
    }

    if (new URL(request.url).searchParams.get("presence") === "1") {
      return Response.json({ room });
    }

    const [playersResult, submissionsResult] = await Promise.all([
      getDb().execute({ sql: "SELECT id, user_id, display_name, avatar_url, seat_number, role, chosen_mode, prompts_used, joined_at FROM room_players WHERE room_id = ? ORDER BY joined_at", args: [room.id] }),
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
    const foundRoom = await findRoom(code);
    if (!foundRoom) return jsonError("Room not found.", 404);
    const room = await keepRoomHostAlive(foundRoom, identity.userId);
    if (!room) return jsonError("This room is no longer available because the host left.", 404);

    const db = getDb();
    if (action === "leave") {
      if (room.host_user_id !== identity.userId) return jsonError("Only the host can close this room.", 403);
      const deleted = await db.execute({
        sql: "DELETE FROM rooms WHERE id = ? AND host_user_id = ?",
        args: [room.id, identity.userId],
      });
      if (!deleted.rowsAffected) return jsonError("The room has already been closed.", 404);
      return Response.json({ closed: true });
    }

    if (action === "join") {
      if (room.status !== "lobby") return jsonError("This room is no longer accepting players.", 409);

      const requestedMode = body.mode;
      const chosenMode: BuildMode = room.mode === "manual" ? "manual" : room.mode === "prompt" ? "prompt" : isBuildMode(requestedMode) ? requestedMode : "prompt";
      if (room.mode !== "mixed" && requestedMode && requestedMode !== room.mode) {
        return jsonError("That build mode is not available in this room.");
      }

      const joined = await db.execute({
        sql: `INSERT INTO room_players (id, room_id, user_id, display_name, avatar_url, role, chosen_mode, prompts_used, seat_number, joined_at)
              SELECT ?, r.id, ?, ?, ?, 'student', ?, 0, NULL, ?
              FROM rooms r
              WHERE r.id = ? AND r.status = 'lobby'
              ON CONFLICT(room_id, user_id) DO UPDATE SET
                display_name = excluded.display_name, avatar_url = excluded.avatar_url`,
        args: [makeId(), identity.userId, identity.displayName, identity.avatarUrl, chosenMode, Date.now(), room.id],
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

    if (action === "take_seat") {
      if (room.status !== "lobby") return jsonError("Seats can only be taken while the room is in the lobby.", 409);
      const seatNumber = Number(body.seatNumber);
      if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber >= room.max_players) {
        return jsonError(`Choose a seat from 1 to ${room.max_players - 1}.`);
      }

      const member = await db.execute({
        sql: "SELECT role FROM room_players WHERE room_id = ? AND user_id = ?",
        args: [room.id, identity.userId],
      });
      if (!member.rows.length) return jsonError("Join the room before taking a seat.", 403);
      if (member.rows[0].role !== "student") return jsonError("The host uses the instructor desk.", 403);

      const occupant = await db.execute({
        sql: "SELECT user_id FROM room_players WHERE room_id = ? AND seat_number = ?",
        args: [room.id, seatNumber],
      });
      if (occupant.rows.length && occupant.rows[0].user_id !== identity.userId) {
        return jsonError("That workstation is already occupied.", 409);
      }

      try {
        const seated = await db.execute({
          sql: `UPDATE room_players SET seat_number = ?, display_name = ?, avatar_url = ?
                WHERE room_id = ? AND user_id = ? AND role = 'student'
                  AND EXISTS (SELECT 1 FROM rooms WHERE id = ? AND status = 'lobby')`,
          args: [seatNumber, identity.displayName, identity.avatarUrl, room.id, identity.userId, room.id],
        });
        if (!seated.rowsAffected) return jsonError("The room has started or you are no longer in it.", 409);
      } catch (error) {
        if (error instanceof Error && error.message.includes("room_players.room_id, room_players.seat_number")) {
          return jsonError("That workstation was just taken by someone else. Choose another desk.", 409);
        }
        throw error;
      }
      return Response.json({ seatNumber });
    }

    if (action === "leave_seat") {
      if (room.status !== "lobby") return jsonError("Seats can only be left while the room is in the lobby.", 409);
      const left = await db.execute({
        sql: `UPDATE room_players SET seat_number = NULL
              WHERE room_id = ? AND user_id = ? AND role = 'student'
                AND EXISTS (SELECT 1 FROM rooms WHERE id = ? AND status = 'lobby')`,
        args: [room.id, identity.userId, room.id],
      });
      if (!left.rowsAffected) return jsonError("Join the room before leaving a seat.", 404);
      return Response.json({ ok: true });
    }

    if (action === "switch_mode") {
      if (room.status !== "lobby" || room.mode !== "mixed") return jsonError("Mode changes are only available in mixed-mode lobbies.", 409);
      const chosenMode = body.mode;
      if (!isBuildMode(chosenMode)) return jsonError("Choose prompt or manual mode.");
      const updated = await db.execute({
        sql: "UPDATE room_players SET chosen_mode = ? WHERE room_id = ? AND user_id = ? AND (role = 'host' OR seat_number IS NOT NULL)",
        args: [chosenMode, room.id, identity.userId],
      });
      if (!updated.rowsAffected) return jsonError("Take a seat before switching modes.", 404);
      return Response.json({ ok: true });
    }

    if (action === "start") {
      if (room.host_user_id !== identity.userId) return jsonError("Only the host can start the game.", 403);
      if (room.status !== "lobby") return jsonError("This room has already started.", 409);
      const now = Date.now();
      const result = await db.batch([
        {
          sql: `UPDATE rooms SET status = 'active', started_at = ?, ends_at = ?
                WHERE id = ? AND status = 'lobby'
                  AND EXISTS (SELECT 1 FROM room_players WHERE room_id = ? AND role = 'student' AND seat_number IS NOT NULL)`,
          args: [now, now + room.duration_sec * 1000, room.id, room.id],
        },
        {
          sql: `DELETE FROM room_players
                WHERE room_id = ? AND role = 'student' AND seat_number IS NULL
                  AND EXISTS (SELECT 1 FROM rooms WHERE id = ? AND status = 'active')`,
          args: [room.id, room.id],
        },
      ], "write");
      if (!result[0].rowsAffected) {
        const seated = await db.execute({
          sql: "SELECT COUNT(*) AS count FROM room_players WHERE room_id = ? AND role = 'student' AND seat_number IS NOT NULL",
          args: [room.id],
        });
        if (!Number(seated.rows[0]?.count ?? 0)) return jsonError("At least one student must take a seat before starting.", 409);
        return jsonError("The room could not be started.", 409);
      }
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
