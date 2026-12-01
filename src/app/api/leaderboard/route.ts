import { jsonError } from "@/lib/identity";
import { ensureSchema, getDb } from "@/lib/turso";

async function getModeLeaderboard(mode: "prompt" | "manual") {
  const result = await getDb().execute({
    sql: `WITH ranked_attempts AS (
            SELECT p.user_id, p.display_name, r.title AS room_title, r.visibility,
              s.build_mode, s.score, s.raw_score, s.deduction, s.updated_at,
              ROW_NUMBER() OVER (
                PARTITION BY p.user_id, s.build_mode
                ORDER BY s.score DESC, s.updated_at DESC
              ) AS player_rank
            FROM submissions s
            JOIN rooms r ON r.id = s.room_id
            JOIN room_players p ON p.room_id = s.room_id AND p.user_id = s.user_id
            WHERE r.status = 'finished'
              AND p.role = 'student'
              AND p.seat_number IS NOT NULL
              AND s.score IS NOT NULL
              AND s.build_mode = ?
          )
          SELECT user_id, display_name,
            CASE WHEN visibility = 'private' THEN 'Private room' ELSE room_title END AS room_title,
            visibility, build_mode, score, raw_score, deduction, updated_at
          FROM ranked_attempts
          WHERE player_rank = 1
          ORDER BY score DESC, updated_at DESC
          LIMIT 10`,
    args: [mode],
  });

  return result.rows.map((row) => ({
    user_id: String(row.user_id),
    display_name: String(row.display_name),
    room_title: String(row.room_title),
    visibility: row.visibility === "private" ? "private" : "public",
    build_mode: mode,
    score: Number(row.score),
    raw_score: Number(row.raw_score ?? row.score),
    deduction: Number(row.deduction ?? 0),
    updated_at: Number(row.updated_at),
  }));
}

export async function GET() {
  try {
    await ensureSchema();
    const [prompt, manual] = await Promise.all([
      getModeLeaderboard("prompt"),
      getModeLeaderboard("manual"),
    ]);
    return Response.json({ leaderboards: { prompt, manual } });
  } catch (error) {
    console.error("Load global leaderboards failed:", error);
    return jsonError("Unable to load the leaderboards right now.", 500);
  }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
