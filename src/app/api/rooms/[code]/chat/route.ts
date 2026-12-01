import { getUserIdentity, jsonError } from "@/lib/identity";
import { asString, makeId } from "@/lib/room";
import { ensureSchema, getDb } from "@/lib/turso";

type RoomAndPlayer = {
  room_id: string;
  role: "host" | "student";
};

async function getMembership(code: string, userId: string): Promise<RoomAndPlayer | undefined> {
  const result = await getDb().execute({
    sql: `SELECT r.id AS room_id, p.role
          FROM rooms r JOIN room_players p ON p.room_id = r.id
          WHERE r.code = ? AND p.user_id = ?`,
    args: [code, userId],
  });
  return result.rows[0] as unknown as RoomAndPlayer | undefined;
}

export async function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to view room chat.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const membership = await getMembership(rawCode.toUpperCase(), identity.userId);
    if (!membership) return jsonError("Join the room to view its chat.", 403);

    const result = await getDb().execute({
      sql: `SELECT id, user_id, display_name, role, message, created_at
            FROM room_messages WHERE room_id = ? ORDER BY created_at DESC LIMIT 100`,
      args: [membership.room_id],
    });
    return Response.json({ messages: result.rows.reverse() });
  } catch (error) {
    console.error("Load room chat failed:", error);
    return jsonError("Unable to load room chat right now.", 500);
  }
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const identity = await getUserIdentity();
  if (!identity) return jsonError("Sign in to send a chat message.", 401);

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const membership = await getMembership(rawCode.toUpperCase(), identity.userId);
    if (!membership) return jsonError("Join the room to send a message.", 403);
    const body = await request.json();
    const message = asString(body.message).trim();
    if (!message || message.length > 500) return jsonError("Messages must be between 1 and 500 characters.");

    const chatMessage = {
      id: makeId(),
      user_id: identity.userId,
      display_name: identity.displayName,
      role: membership.role,
      message,
      created_at: Date.now(),
    };
    await getDb().execute({
      sql: `INSERT INTO room_messages (id, room_id, user_id, display_name, role, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        chatMessage.id,
        membership.room_id,
        chatMessage.user_id,
        chatMessage.display_name,
        chatMessage.role,
        chatMessage.message,
        chatMessage.created_at,
      ],
    });
    return Response.json({ message: chatMessage }, { status: 201 });
  } catch (error) {
    console.error("Send room chat failed:", error);
    if (error instanceof SyntaxError) return jsonError("Request body must be valid JSON.");
    return jsonError("Unable to send your message right now.", 500);
  }
}

export const runtime = "nodejs";
