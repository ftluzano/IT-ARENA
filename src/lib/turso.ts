import { createClient, type Client } from "@libsql/client";

let client: Client | undefined;
let schemaPromise: Promise<void> | undefined;

export function getDb(): Client {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;
    if (!url || !authToken) {
      throw new Error("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be configured.");
    }
    client = createClient({ url, authToken });
  }
  return client;
}

export function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = getDb();
      const statements = [
        `CREATE TABLE IF NOT EXISTS rooms (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE CHECK(length(code) = 6 AND code = upper(code)),
          host_user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          brief TEXT NOT NULL,
          design_theme TEXT NOT NULL,
          visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public', 'private')),
          mode TEXT NOT NULL CHECK(mode IN ('prompt', 'manual', 'mixed')),
          max_players INTEGER NOT NULL CHECK(max_players BETWEEN 2 AND 50),
          duration_sec INTEGER NOT NULL CHECK(duration_sec IN (180, 300, 600, 900)),
          prompt_limit INTEGER NOT NULL CHECK(prompt_limit BETWEEN 1 AND 10),
          loss_penalty INTEGER NOT NULL DEFAULT 30 CHECK(loss_penalty BETWEEN 0 AND 100),
          status TEXT NOT NULL DEFAULT 'lobby' CHECK(status IN ('lobby', 'active', 'judging', 'finished')),
          started_at INTEGER,
          ends_at INTEGER,
          host_last_seen_at INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS room_players (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          avatar_url TEXT,
          role TEXT NOT NULL CHECK(role IN ('host', 'student')),
          chosen_mode TEXT NOT NULL CHECK(chosen_mode IN ('prompt', 'manual')),
          prompts_used INTEGER NOT NULL DEFAULT 0,
          seat_number INTEGER CHECK(seat_number IS NULL OR seat_number >= 1),
          joined_at INTEGER NOT NULL,
          UNIQUE(room_id, user_id)
        )`,
        `CREATE TABLE IF NOT EXISTS submissions (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          build_mode TEXT NOT NULL CHECK(build_mode IN ('prompt', 'manual')),
          last_prompt TEXT NOT NULL DEFAULT '',
          code_html TEXT NOT NULL DEFAULT '',
          score INTEGER,
          raw_score INTEGER,
          deduction INTEGER NOT NULL DEFAULT 0,
          feedback_json TEXT,
          updated_at INTEGER NOT NULL,
          UNIQUE(room_id, user_id)
        )`,
        `CREATE TABLE IF NOT EXISTS room_messages (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('host', 'student')),
          message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 500),
          created_at INTEGER NOT NULL
        )`,
        "CREATE INDEX IF NOT EXISTS idx_room_players_room ON room_players(room_id)",
        "CREATE INDEX IF NOT EXISTS idx_submissions_room ON submissions(room_id)",
        "CREATE INDEX IF NOT EXISTS idx_room_messages_room ON room_messages(room_id, created_at)",
      ];
      for (const sql of statements) await db.execute(sql);

      const [roomColumns, playerColumns, submissionColumns] = await Promise.all([
        db.execute("PRAGMA table_info(rooms)"),
        db.execute("PRAGMA table_info(room_players)"),
        db.execute("PRAGMA table_info(submissions)"),
      ]);
      const existingRoomColumns = new Set(roomColumns.rows.map((row) => String(row.name)));
      const existingPlayerColumns = new Set(playerColumns.rows.map((row) => String(row.name)));
      const existingSubmissionColumns = new Set(submissionColumns.rows.map((row) => String(row.name)));
      if (!existingRoomColumns.has("loss_penalty")) {
        await db.execute("ALTER TABLE rooms ADD COLUMN loss_penalty INTEGER NOT NULL DEFAULT 30 CHECK(loss_penalty BETWEEN 0 AND 100)");
      }
      if (!existingRoomColumns.has("visibility")) {
        await db.execute("ALTER TABLE rooms ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public', 'private'))");
      }
      if (!existingRoomColumns.has("host_last_seen_at")) {
        await db.execute("ALTER TABLE rooms ADD COLUMN host_last_seen_at INTEGER NOT NULL DEFAULT 0");
        await db.execute("UPDATE rooms SET host_last_seen_at = ? WHERE host_last_seen_at = 0", [Date.now()]);
      }
      await db.execute("CREATE INDEX IF NOT EXISTS idx_rooms_host_last_seen ON rooms(host_last_seen_at)");
      if (!existingPlayerColumns.has("avatar_url")) {
        await db.execute("ALTER TABLE room_players ADD COLUMN avatar_url TEXT");
      }
      if (!existingPlayerColumns.has("seat_number")) {
        await db.execute("ALTER TABLE room_players ADD COLUMN seat_number INTEGER CHECK(seat_number IS NULL OR seat_number >= 1)");
        await db.execute(`
          WITH ranked_students AS (
            SELECT p.id, ROW_NUMBER() OVER (PARTITION BY p.room_id ORDER BY p.joined_at, p.id) AS seat_number
            FROM room_players p
            JOIN rooms r ON r.id = p.room_id
            WHERE p.role = 'student' AND r.status IN ('active', 'judging', 'finished')
          )
          UPDATE room_players
          SET seat_number = (SELECT seat_number FROM ranked_students WHERE ranked_students.id = room_players.id)
          WHERE id IN (SELECT id FROM ranked_students)
        `);
      }
      await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_room_players_room_seat ON room_players(room_id, seat_number) WHERE seat_number IS NOT NULL");
      if (!existingSubmissionColumns.has("raw_score")) {
        await db.execute("ALTER TABLE submissions ADD COLUMN raw_score INTEGER");
      }
      if (!existingSubmissionColumns.has("deduction")) {
        await db.execute("ALTER TABLE submissions ADD COLUMN deduction INTEGER NOT NULL DEFAULT 0");
      }
    })().catch((error: unknown) => {
      schemaPromise = undefined;
      throw error;
    });
  }
  return schemaPromise;
}
