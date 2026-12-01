"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { SignInButton, UserButton, useUser } from "@clerk/nextjs";
import { ArrowRight, Check, Code2, Globe2, LockKeyhole, Sparkles, Trophy, Users } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeProvider";
import devArenaLogo from "./images/dev1.png";

const themePresets = ["Neo-brutalist", "Glassmorphism", "Retro terminal", "Minimal editorial"];

const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/10";
const labelClass = "mb-2 block text-sm font-medium text-slate-700";

type RoomVisibility = "public" | "private";
type AvailableRoom = {
  id: string;
  code: string | null;
  title: string;
  mode: "prompt" | "manual" | "mixed";
  visibility: RoomVisibility;
  max_players: number;
  duration_sec: number;
  created_at: number;
  host_name: string | null;
  seated_count: number;
};

type GlobalLeaderboardEntry = {
  user_id: string;
  display_name: string;
  room_title: string;
  visibility: RoomVisibility;
  score: number;
  raw_score: number;
  deduction: number;
  updated_at: number;
};

type GlobalLeaderboards = {
  prompt: GlobalLeaderboardEntry[];
  manual: GlobalLeaderboardEntry[];
};

function GlobalLeaderboardCard({
  mode,
  entries,
  loading,
  error,
}: {
  mode: "prompt" | "manual";
  entries: GlobalLeaderboardEntry[];
  loading: boolean;
  error: string;
}) {
  const isPrompt = mode === "prompt";
  const Icon = isPrompt ? Sparkles : Code2;
  const title = isPrompt ? "Prompt mode" : "Manual code";

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <span className={`grid size-10 place-items-center rounded-xl ${isPrompt ? "bg-violet-50 text-violet-700" : "bg-cyan-50 text-cyan-700"}`}><Icon size={18} /></span>
        <div>
          <h3 className="text-base font-semibold text-slate-950">{title} leaderboard</h3>
          <p className="mt-0.5 text-xs text-slate-500">All-time personal bests across rooms</p>
        </div>
      </header>
      {error ? (
        <p role="status" className="px-5 py-6 text-sm text-rose-700 sm:px-6">{error}</p>
      ) : loading && entries.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500 sm:px-6">Loading rankings…</p>
      ) : entries.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500 sm:px-6">No scored builds yet. Rankings appear after a room finishes.</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {entries.map((entry, index) => (
            <li key={`${entry.user_id}-${mode}`} className="flex items-center gap-3 px-4 py-3.5 sm:px-6">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg font-mono text-xs font-semibold ${index === 0 ? "bg-amber-50 text-amber-700" : "bg-slate-50 text-slate-500"}`}>
                {index === 0 ? <Trophy size={14} /> : <span>{String(index + 1).padStart(2, "0")}</span>}
              </span>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                {entry.display_name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{entry.display_name}</p>
                <p className="truncate text-xs text-slate-500">{entry.room_title}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono text-base font-semibold text-slate-900">{entry.score}<span className="ml-1 text-[10px] font-medium text-slate-500">PTS</span></p>
                {entry.deduction > 0 && <p className="text-[10px] text-rose-600">−{entry.deduction} deduction</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <footer className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500 sm:px-6">
        Private-room scores are included; private room names are hidden.
      </footer>
    </article>
  );
}

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useUser();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [theme, setTheme] = useState(themePresets[0]);
  const [mode, setMode] = useState<"prompt" | "manual">("prompt");
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [maxPlayers, setMaxPlayers] = useState("12");
  const [durationSec, setDurationSec] = useState("300");
  const [promptLimit, setPromptLimit] = useState("5");
  const [lossPenalty, setLossPenalty] = useState("30");
  const [roomCode, setRoomCode] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [availableRooms, setAvailableRooms] = useState<AvailableRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const [leaderboards, setLeaderboards] = useState<GlobalLeaderboards>({ prompt: [], manual: [] });
  const [leaderboardsLoading, setLeaderboardsLoading] = useState(true);
  const [leaderboardsError, setLeaderboardsError] = useState("");

  useEffect(() => {
    let active = true;
    const loadRooms = async () => {
      try {
        const response = await fetch("/api/rooms", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load available rooms.");
        if (active) {
          setAvailableRooms(data.rooms as AvailableRoom[]);
          setRoomsError("");
        }
      } catch (reason) {
        if (active) setRoomsError(reason instanceof Error ? reason.message : "Unable to load available rooms.");
      } finally {
        if (active) setRoomsLoading(false);
      }
    };

    void loadRooms();
    const interval = window.setInterval(() => { void loadRooms(); }, 10_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadLeaderboards = async () => {
      try {
        const response = await fetch("/api/leaderboard", { cache: "no-store" });
        const result = await response.json() as { leaderboards?: GlobalLeaderboards; error?: string };
        if (!response.ok || !result.leaderboards) {
          throw new Error(result.error || "Unable to load the leaderboards.");
        }
        if (active) {
          setLeaderboards(result.leaderboards);
          setLeaderboardsError("");
        }
      } catch (reason) {
        if (active) setLeaderboardsError(reason instanceof Error ? reason.message : "Unable to load the leaderboards.");
      } finally {
        if (active) setLeaderboardsLoading(false);
      }
    };

    void loadLeaderboards();
    const interval = window.setInterval(() => { void loadLeaderboards(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isSignedIn) {
      setError("Sign in first to host a room.");
      return;
    }
    setBusy("create");
    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, brief, designTheme: theme, mode, visibility, maxPlayers, durationSec, promptLimit, lossPenalty }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create the room.");
      router.push(`/room/${data.code}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the room.");
    } finally {
      setBusy("");
    }
  }

  async function joinRoomByCode(rawCode: string) {
    setError("");
    if (!isSignedIn) {
      setError("Sign in first to join a room.");
      return;
    }
    const code = rawCode.trim().toUpperCase();
    if (code.length !== 6) {
      setError("Enter the six-character room code.");
      return;
    }
    setBusy("join");
    try {
      const response = await fetch(`/api/rooms/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not join this room.");
      router.push(`/room/${code}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not join this room.");
    } finally {
      setBusy("");
    }
  }

  async function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await joinRoomByCode(roomCode);
  }

  return (
    <main className="min-h-screen bg-[#f5f7fa] px-4 pb-14 pt-5 text-slate-900 sm:px-7 sm:pt-7">
      <header className="mx-auto flex max-w-7xl items-center justify-between border-b border-slate-200 pb-4">
        <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-slate-900">
          <Image src={devArenaLogo} alt="" width={36} height={36} className="size-9 shrink-0 rounded-full object-cover ring-1 ring-slate-900/10" />
          DevArena
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          {isLoaded && isSignedIn ? (
            <>
              <span className="hidden text-sm text-slate-500 sm:inline">{user?.firstName || "Account"}</span>
              <UserButton />
            </>
          ) : isLoaded ? (
            <SignInButton mode="modal">
              <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
                Sign in
              </button>
            </SignInButton>
          ) : <span className="size-8 animate-pulse rounded-full bg-slate-200" />}
        </div>
      </header>

      <section className="mx-auto max-w-7xl pb-8 pt-12 sm:pb-10 sm:pt-16">
        <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-[-0.035em] text-slate-950 sm:text-5xl">
          Build, <span className="text-blue-700">Compete,</span> Win.
        </h1>
        <p className="mt-3 text-base text-slate-600">A coding arena for the classroom.</p>
      </section>

      {error && <p role="alert" className="mx-auto mb-4 max-w-7xl rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      <section className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[1.5fr_0.8fr]">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:p-8">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-slate-950">Create a room</h2>
              <p className="mt-1 text-sm text-slate-500">Configure a new round.</p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Host</span>
          </div>

          <form onSubmit={createRoom} className="space-y-6">
            <div>
              <label className={labelClass} htmlFor="room-title">Room name:</label>
              <input id="room-title" className={inputClass} required maxLength={80} placeholder="e.g. IT 204 · Friday build-off" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>

            <fieldset>
              <legend className={labelClass}>Game mode</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ["prompt", "Prompt mode"],
                  ["manual", "Manual code"],
                ] as const).map(([value, name]) => (
                  <button type="button" aria-pressed={mode === value} key={value} onClick={() => setMode(value)} className={`flex min-h-11 items-center justify-between rounded-lg border px-3.5 text-left transition ${mode === value ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"}`}>
                    <span className="text-sm font-medium">{name}</span>
                    {mode === value && <Check size={15} className="text-blue-700" />}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className={labelClass}>Room access</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ["public", "Public", Globe2],
                  ["private", "Private", LockKeyhole],
                ] as const).map(([value, name, Icon]) => (
                  <button type="button" aria-pressed={visibility === value} key={value} onClick={() => setVisibility(value)} className={`flex min-h-11 items-center gap-2 rounded-lg border px-3.5 text-left transition ${visibility === value ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"}`}>
                    <Icon size={15} />
                    <span className="text-sm font-medium">{name}</span>
                    {visibility === value && <Check size={15} className="ml-auto text-blue-700" />}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Both room types appear in the list. Private rooms require the host’s room code to join.</p>
            </fieldset>

            <div>
              <label className={labelClass} htmlFor="project-brief">Project brief</label>
              <textarea id="project-brief" className={`${inputClass} min-h-32 resize-y leading-6`} required maxLength={2000} placeholder="Describe the app students should build…" value={brief} onChange={(event) => setBrief(event.target.value)} />
            </div>

            {mode === "manual" && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <label className={labelClass} htmlFor="design-theme">Design theme</label>
                <select id="design-theme" className={inputClass} value={theme} onChange={(event) => setTheme(event.target.value)}>
                  {themePresets.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Round settings</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClass} htmlFor="max-players">Max players</label>
                  <div className="relative">
                    <Users className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input id="max-players" type="number" min="2" max="1000" required className={`${inputClass} pl-9`} value={maxPlayers} onChange={(event) => setMaxPlayers(event.target.value)} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">2–1,000 participants, including the host.</p>
                </div>
                <div>
                  <label className={labelClass} htmlFor="duration">Round duration</label>
                  <select id="duration" className={inputClass} value={durationSec} onChange={(event) => setDurationSec(event.target.value)}>
                    <option value="180">3 minutes</option><option value="300">5 minutes</option><option value="600">10 minutes</option><option value="900">15 minutes</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="prompt-limit">Prompts per player</label>
                  <select id="prompt-limit" className={inputClass} value={promptLimit} onChange={(event) => setPromptLimit(event.target.value)}>
                    {Array.from({ length: 10 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {count === 1 ? "prompt" : "prompts"}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <label className={`${labelClass} mb-0`} htmlFor="loss-penalty">Loss deduction</label>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700">{lossPenalty} pts</span>
              </div>
              <div className="flex items-center gap-3">
                <input id="loss-penalty" type="range" min="0" max="100" step="5" className="w-full accent-blue-700" value={lossPenalty} onChange={(event) => setLossPenalty(event.target.value)} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Applied to non-winners in each mode.</p>
            </div>

            {!isSignedIn && isLoaded && <p className="text-xs text-slate-500">Sign in to host a room.</p>}
            <button disabled={busy !== "" || !isLoaded} className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-60">
              {busy === "create" ? "Creating room…" : "Create room"} <ArrowRight size={16} />
            </button>
          </form>
        </article>

        <aside className="flex flex-col gap-5">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight text-slate-950">Join a room</h2>
              <p className="mt-1 text-sm text-slate-500">Enter a private room code, or join a public room below.</p>
            </div>
            <form onSubmit={joinRoom} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="room-code">Six-character room code</label>
                <input id="room-code" className={`${inputClass} text-center font-mono text-lg font-bold tracking-[0.3em] uppercase`} maxLength={6} minLength={6} required placeholder="A7K2PX" value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
              </div>
              <button disabled={busy !== "" || !isLoaded} className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-60">
                {busy === "join" ? "Joining room…" : "Enter room"} <ArrowRight size={16} />
              </button>
            </form>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-950">Available rooms</h2>
                <p className="mt-1 text-xs text-slate-500">Open lobbies with seats remaining.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{availableRooms.length}</span>
            </div>
            {roomsError && <p role="status" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{roomsError}</p>}
            {roomsLoading && availableRooms.length === 0 ? (
              <p className="py-5 text-center text-sm text-slate-500">Finding rooms…</p>
            ) : availableRooms.length === 0 ? (
              <p className="py-5 text-center text-sm text-slate-500">No rooms are available right now.</p>
            ) : (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                {availableRooms.map((room) => {
                  const publicRoomCode = room.code;
                  return (
                    <div key={room.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{room.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">Hosted by {room.host_name || "Instructor"}</p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold ${room.visibility === "public" ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100" : "border-amber-300/25 bg-amber-300/10 text-amber-100"}`}>
                        {room.visibility === "public" ? "Public" : "Private"}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-500">
                        {room.mode === "manual" ? "Manual" : room.mode === "mixed" ? "Mixed (existing)" : "Prompt"} · {room.seated_count}/{room.max_players - 1} seats · {Math.round(room.duration_sec / 60)} min
                      </p>
                      {publicRoomCode ? (
                        <button type="button" disabled={busy !== "" || !isLoaded || !isSignedIn} onClick={() => void joinRoomByCode(publicRoomCode)} className="shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                          {busy === "join" ? "Joining…" : "Join room"}
                        </button>
                      ) : (
                        <span className="shrink-0 text-[10px] font-medium text-slate-500">Room code required</span>
                      )}
                    </div>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        </aside>
      </section>

      <section className="mx-auto mt-10 max-w-7xl">
        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">Hall of fame</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">All-time leaderboards</h2>
          <p className="mt-1 text-sm text-slate-500">Each student appears once per mode, ranked by their best final score.</p>
        </header>
        <div className="grid gap-5 lg:grid-cols-2">
          <GlobalLeaderboardCard mode="prompt" entries={leaderboards.prompt} loading={leaderboardsLoading} error={leaderboardsError} />
          <GlobalLeaderboardCard mode="manual" entries={leaderboards.manual} loading={leaderboardsLoading} error={leaderboardsError} />
        </div>
      </section>

    </main>
  );
}
