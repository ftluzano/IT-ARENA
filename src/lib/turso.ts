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
      const createRoomsTable = (tableName: string, ifNotExists = true) => `CREATE TABLE ${ifNotExists ? "IF NOT EXISTS " : ""}${tableName} (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE CHECK(length(code) = 6 AND code = upper(code)),
          host_user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          brief TEXT NOT NULL,
          design_theme TEXT NOT NULL,
          visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public', 'private')),
          mode TEXT NOT NULL CHECK(mode IN ('prompt', 'manual', 'mixed')),
          max_players INTEGER NOT NULL CHECK(max_players BETWEEN 2 AND 1000),
          duration_sec INTEGER NOT NULL CHECK(duration_sec IN (180, 300, 600, 900)),
          prompt_limit INTEGER NOT NULL CHECK(prompt_limit BETWEEN 1 AND 10),
          loss_penalty INTEGER NOT NULL DEFAULT 30 CHECK(loss_penalty BETWEEN 0 AND 100),
          status TEXT NOT NULL DEFAULT 'lobby' CHECK(status IN ('lobby', 'active', 'judging', 'finished')),
          started_at INTEGER,
          ends_at INTEGER,
          host_last_seen_at INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        )`;
      const roomPlayersTable = `CREATE TABLE IF NOT EXISTS room_players (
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
        )`;
      const submissionsTable = `CREATE TABLE IF NOT EXISTS submissions (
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
        )`;
      const roomMessagesTable = `CREATE TABLE IF NOT EXISTS room_messages (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('host', 'student')),
          message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 500),
          created_at INTEGER NOT NULL
        )`;
      const statements = [
        createRoomsTable("rooms"),
        roomPlayersTable,
        submissionsTable,
        roomMessagesTable,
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
      if (!existingSubmissionColumns.has("raw_score")) {
        await db.execute("ALTER TABLE submissions ADD COLUMN raw_score INTEGER");
      }
      if (!existingSubmissionColumns.has("deduction")) {
        await db.execute("ALTER TABLE submissions ADD COLUMN deduction INTEGER NOT NULL DEFAULT 0");
      }

      const roomDefinitionResult = await db.execute("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'rooms'");
      const roomDefinition = String(roomDefinitionResult.rows[0]?.sql ?? "");
      if (/max_players\s+between\s+2\s+and\s+50/i.test(roomDefinition)) {
        await db.batch([
          "CREATE TABLE room_players_capacity_stage AS SELECT * FROM room_players",
          "CREATE TABLE submissions_capacity_stage AS SELECT * FROM submissions",
          "CREATE TABLE room_messages_capacity_stage AS SELECT * FROM room_messages",
          "DROP TABLE room_players",
          "DROP TABLE submissions",
          "DROP TABLE room_messages",
          createRoomsTable("rooms_capacity_rebuild", false),
          `INSERT INTO rooms_capacity_rebuild (id, code, host_user_id, title, brief, design_theme, visibility, mode, max_players, duration_sec, prompt_limit, loss_penalty, status, started_at, ends_at, host_last_seen_at, created_at)
           SELECT id, code, host_user_id, title, brief, design_theme, visibility, mode, max_players, duration_sec, prompt_limit, loss_penalty, status, started_at, ends_at, host_last_seen_at, created_at
           FROM rooms`,
          "DROP TABLE rooms",
          "ALTER TABLE rooms_capacity_rebuild RENAME TO rooms",
          roomPlayersTable,
          submissionsTable,
          roomMessagesTable,
          "INSERT INTO room_players (id, room_id, user_id, display_name, avatar_url, role, chosen_mode, prompts_used, seat_number, joined_at) SELECT id, room_id, user_id, display_name, avatar_url, role, chosen_mode, prompts_used, seat_number, joined_at FROM room_players_capacity_stage",
          "INSERT INTO submissions (id, room_id, user_id, build_mode, last_prompt, code_html, score, raw_score, deduction, feedback_json, updated_at) SELECT id, room_id, user_id, build_mode, last_prompt, code_html, score, raw_score, deduction, feedback_json, updated_at FROM submissions_capacity_stage",
          "INSERT INTO room_messages (id, room_id, user_id, display_name, role, message, created_at) SELECT id, room_id, user_id, display_name, role, message, created_at FROM room_messages_capacity_stage",
          "DROP TABLE room_players_capacity_stage",
          "DROP TABLE submissions_capacity_stage",
          "DROP TABLE room_messages_capacity_stage",
        ], "write");
      }

      await db.execute("CREATE INDEX IF NOT EXISTS idx_rooms_host_last_seen ON rooms(host_last_seen_at)");
      await db.execute("CREATE INDEX IF NOT EXISTS idx_room_players_room ON room_players(room_id)");
      await db.execute("CREATE INDEX IF NOT EXISTS idx_submissions_room ON submissions(room_id)");
      await db.execute("CREATE INDEX IF NOT EXISTS idx_room_messages_room ON room_messages(room_id, created_at)");
      await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_room_players_room_seat ON room_players(room_id, seat_number) WHERE seat_number IS NOT NULL");
    })().catch((error: unknown) => {
      schemaPromise = undefined;
      throw error;
    });
  }
  return schemaPromise;
}
