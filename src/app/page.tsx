"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SignInButton, UserButton, useUser } from "@clerk/nextjs";
import { ArrowRight, BookOpen, Check, Crown, Gamepad2, Sparkles, Users } from "lucide-react";

const themePresets = ["Neo-brutalist", "Glassmorphism", "Retro terminal", "Minimal editorial"];

const inputClass = "w-full rounded-xl border border-white/[0.09] bg-[#0b0d16] px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/10";
const labelClass = "mb-2 block text-sm font-medium text-slate-300";

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useUser();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [theme, setTheme] = useState(themePresets[0]);
  const [mode, setMode] = useState<"prompt" | "manual" | "mixed">("prompt");
  const [maxPlayers, setMaxPlayers] = useState("12");
  const [durationSec, setDurationSec] = useState("300");
  const [promptLimit, setPromptLimit] = useState("5");
  const [lossPenalty, setLossPenalty] = useState("30");
  const [roomCode, setRoomCode] = useState("");
  const [joinMode, setJoinMode] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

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
        body: JSON.stringify({ title, brief, designTheme: theme, mode, maxPlayers, durationSec, promptLimit, lossPenalty }),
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

  async function joinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isSignedIn) {
      setError("Sign in first to join a room.");
      return;
    }
    const code = roomCode.trim().toUpperCase();
    if (code.length !== 6) {
      setError("Enter the six-character room code.");
      return;
    }
    setBusy("join");
    try {
      const response = await fetch(`/api/rooms/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", ...(joinMode ? { mode: joinMode } : {}) }),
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

  return (
    <main className="min-h-screen px-4 pb-14 pt-5 sm:px-7 sm:pt-8">
      <header className="mx-auto flex max-w-7xl items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-wide text-white">
          <span className="grid size-9 place-items-center rounded-xl bg-violet-500 text-white shadow-lg shadow-violet-950/50">
            <Gamepad2 size={19} />
          </span>
          PROMPT <span className="-ml-2 text-violet-300">ARENA</span>
        </Link>
        <div className="flex items-center gap-3">
          {isLoaded && isSignedIn ? (
            <>
              <span className="hidden text-sm text-slate-400 sm:inline">Hey, {user?.firstName || "builder"}</span>
              <UserButton />
            </>
          ) : isLoaded ? (
            <SignInButton mode="modal">
              <button className="rounded-full border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:border-violet-400/50 hover:bg-white/5">
                Sign in
              </button>
            </SignInButton>
          ) : <span className="size-8 animate-pulse rounded-full bg-white/10" />}
        </div>
      </header>

      <section className="mx-auto max-w-7xl pb-7 pt-10 text-center sm:pb-9 sm:pt-12">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-400/[0.07] px-3 py-1.5 text-[10px] font-medium tracking-[0.16em] text-violet-200">
          <Sparkles size={12} /> CLASSROOM BUILD ARENA
        </div>
        <h1 className="mx-auto max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-6xl">
          Build. <span className="bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-200 bg-clip-text text-transparent">Compete.</span> Win.
        </h1>
      </section>

      {error && <p role="alert" className="mx-auto mt-4 max-w-7xl rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">{error}</p>}

      <section className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[1.5fr_0.8fr]">
        <article className="rounded-3xl border border-white/[0.09] bg-gradient-to-b from-[#12141f] to-[#0e1019] p-5 shadow-2xl shadow-black/25 sm:p-8">
          <div className="mb-7 flex items-center justify-between gap-4 border-b border-white/[0.07] pb-5">
            <div>
              <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[0.08] text-violet-200"><Crown size={18} /></div>
              <h2 className="text-xl font-semibold tracking-tight text-white">Create a room</h2>
            </div>
            <span className="rounded-full border border-white/[0.09] bg-white/[0.025] px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">Host setup</span>
          </div>

          <form onSubmit={createRoom} className="space-y-6">
            <div>
              <label className={labelClass} htmlFor="room-title">Room name:</label>
              <input id="room-title" className={inputClass} required maxLength={80} placeholder="e.g. IT 204 · Friday build-off" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>

            <fieldset>
              <legend className={labelClass}>Game mode</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {([
                  ["prompt", "Prompt mode"],
                  ["manual", "Manual code"],
                  ["mixed", "Mixed arena"],
                ] as const).map(([value, name]) => (
                  <button type="button" aria-pressed={mode === value} key={value} onClick={() => setMode(value)} className={`flex min-h-12 items-center justify-between rounded-xl border px-3.5 text-left transition ${mode === value ? "border-violet-400/55 bg-violet-400/[0.08] shadow-[inset_0_0_0_1px_rgba(167,139,250,0.08)]" : "border-white/[0.08] bg-black/10 hover:border-white/20 hover:bg-white/[0.02]"}`}>
                    <span className={`text-sm font-medium ${mode === value ? "text-violet-100" : "text-slate-300"}`}>{name}</span>
                    {mode === value && <Check size={15} className="text-violet-200" />}
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label className={labelClass} htmlFor="project-brief">Project brief</label>
              <textarea id="project-brief" className={`${inputClass} min-h-32 resize-y leading-6`} required maxLength={2000} placeholder="Describe the app students should build…" value={brief} onChange={(event) => setBrief(event.target.value)} />
            </div>

            {mode !== "prompt" && (
              <div className="rounded-2xl border border-white/[0.07] bg-black/15 p-4">
                <label className={labelClass} htmlFor="design-theme">Design theme {mode === "mixed" && <span className="font-normal text-slate-500">(for manual builders)</span>}</label>
                <select id="design-theme" className={inputClass} value={theme} onChange={(event) => setTheme(event.target.value)}>
                  {themePresets.map((item) => <option key={item}>{item}</option>)}
                </select>
                <div className="mt-2 flex flex-wrap gap-2">
                  {themePresets.map((item) => <button key={item} type="button" onClick={() => setTheme(item)} className={`rounded-full border px-3 py-1 text-xs transition ${theme === item ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-100" : "border-white/[0.08] text-slate-400 hover:text-white"}`}>{item}</button>)}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-white/[0.07] bg-black/[0.12] p-4 sm:p-5">
              <p className="mb-4 text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500">Round settings</p>
              <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="max-players">Max players</label>
                <div className="relative">
                  <Users className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={15} />
                  <input id="max-players" type="number" min="2" max="50" required className={`${inputClass} pl-9`} value={maxPlayers} onChange={(event) => setMaxPlayers(event.target.value)} />
                </div>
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

            <div className="rounded-2xl border border-white/[0.07] bg-black/[0.12] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <label className={`${labelClass} mb-0`} htmlFor="loss-penalty">Loss deduction</label>
                <span className="rounded-lg border border-violet-300/15 bg-violet-300/[0.06] px-2.5 py-1 font-mono text-xs text-violet-100">{lossPenalty} pts</span>
              </div>
              <div className="flex items-center gap-3">
                <input id="loss-penalty" type="range" min="0" max="100" step="5" className="w-full" value={lossPenalty} onChange={(event) => setLossPenalty(event.target.value)} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">Applied to non-winners in each mode.</p>
            </div>

            {!isSignedIn && isLoaded && <p className="text-xs text-slate-500">Sign in to create a room and host your class.</p>}
            <button disabled={busy !== "" || !isLoaded} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-500 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-950/30 transition hover:bg-violet-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300 disabled:cursor-wait disabled:opacity-60">
              {busy === "create" ? "Creating room…" : "Create room"} <ArrowRight size={16} />
            </button>
          </form>
        </article>

        <aside className="flex flex-col gap-5">
          <article className="rounded-3xl border border-white/[0.09] bg-[#11131e]/90 p-5 shadow-2xl shadow-black/20 sm:p-7">
            <div className="mb-6">
              <div className="mb-3 grid size-10 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200"><BookOpen size={19} /></div>
              <h2 className="text-xl font-semibold text-white">Join a room</h2>
            </div>
            <form onSubmit={joinRoom} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="room-code">Six-character room code</label>
                <input id="room-code" className={`${inputClass} text-center font-mono text-lg font-bold tracking-[0.3em] uppercase`} maxLength={6} minLength={6} required placeholder="A7K2PX" value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
              </div>
              <div>
                <label className={labelClass} htmlFor="join-mode">Build mode</label>
                <select id="join-mode" className={inputClass} value={joinMode} onChange={(event) => setJoinMode(event.target.value)}>
                  <option value="">Auto-select</option>
                  <option value="prompt">Prompt mode</option>
                  <option value="manual">Manual code mode</option>
                </select>
              </div>
              <button disabled={busy !== "" || !isLoaded} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3.5 text-sm font-semibold text-white transition hover:border-cyan-300/30 hover:bg-cyan-300/[0.07] disabled:opacity-60">
                {busy === "join" ? "Joining room…" : "Enter room"} <ArrowRight size={16} />
              </button>
            </form>
          </article>

          <div className="hidden items-center justify-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-4 text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500 lg:flex">
            <span className="text-violet-200">Prompt</span><span className="text-slate-700">/</span><span className="text-cyan-100">Manual</span><span className="text-slate-700">/</span><span>Mixed</span>
          </div>
        </aside>
      </section>

    </main>
  );
}
